import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import {
  clearGithubRepositoryCache,
  createGithubUserList,
  deleteGithubUserList,
  fetchGithubRepositories,
  fetchGithubUserLists,
  loadGithubRepositoryCache,
  saveGithubRepositoryCache,
  updateGithubUserListsForRepository,
  validateGithubToken,
  type GithubRefreshProgress,
} from '../src/lib/github.ts'

const repositoryNode = ({
  id,
  isFork = false,
  parent = null,
  stargazerCount = 0,
}: {
  id: string
  isFork?: boolean
  parent?: null | {
    nameWithOwner: string
    url: string
    defaultBranchRef: { name: string }
  }
  stargazerCount?: number
}) => ({
  id,
  nameWithOwner: `viewer/${id}`,
  url: `https://github.com/viewer/${id}`,
  description: null,
  stargazerCount,
  isPrivate: false,
  isFork,
  parent,
  defaultBranchRef: {
    name: 'main',
    target: { committedDate: '2026-08-05T00:00:00Z' },
  },
})

test('GitHub Repos finishes while Stars is still loading', async (t) => {
  const stars = Promise.withResolvers<void>()
  const pageInfo = { endCursor: null, hasNextPage: false }
  const fetch = t.mock.method(globalThis, 'fetch', async (_input: string, init?: RequestInit) => {
    const { query } = JSON.parse(String(init?.body))
    if (query.includes('query StarredRepositories')) {
      await stars.promise
      return Response.json({ data: { viewer: {
        login: 'viewer', starredRepositories: { edges: [], pageInfo },
      } } })
    }
    return Response.json({ data: { viewer: {
      login: 'viewer',
      repositories: { nodes: [repositoryNode({ id: 'owned' })], pageInfo },
    } } })
  })

  const pending = fetchGithubRepositories('test-token', { view: 'starred' })
  const repos = fetchGithubRepositories('test-token', { view: 'owned' })
  const result = await Promise.race([repos, setImmediate(null)])
  stars.resolve()
  await Promise.all([pending, repos])

  assert.ok(result, 'Repos was still waiting for Stars')
  assert.equal(result.repositories[0].id, 'owned')
  assert.equal(fetch.mock.callCount(), 2)
})

test('GitHub refresh parses Star totals and isolates individual Fork comparison failures', async () => {
  const starred = repositoryNode({
    id: 'starred',
    stargazerCount: 1234,
  })
  const parent = {
    nameWithOwner: 'upstream/project',
    url: 'https://github.com/upstream/project',
    defaultBranchRef: { name: 'main' },
  }
  const comparableFork = repositoryNode({
    id: 'fork-ok',
    isFork: true,
    parent,
  })
  const unavailableFork = repositoryNode({
    id: 'fork-failed',
    isFork: true,
    parent: {
      nameWithOwner: 'upstream/other-project',
      url: 'https://github.com/upstream/other-project',
      defaultBranchRef: { name: 'main' },
    },
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    if (url.endsWith('/graphql')) {
      const body = JSON.parse(String(init?.body)) as { query: string }
      assert.doesNotMatch(body.query, /repositoryTopics/)
      if (body.query.includes('starredRepositories')) {
        assert.match(body.query, /starredRepositories\(\s*first: 100/)
        return Response.json({
          data: {
            viewer: {
              login: 'viewer',
              starredRepositories: {
                edges: [{ starredAt: '2026-08-01T00:00:00Z', node: starred }],
                pageInfo: { endCursor: null, hasNextPage: false },
              },
            },
          },
        })
      }

      assert.match(body.query, /repositories\(\s*first: 100/)
      return Response.json({
        data: {
          viewer: {
            login: 'viewer',
            repositories: {
              nodes: [comparableFork, unavailableFork],
              pageInfo: { endCursor: null, hasNextPage: false },
            },
          },
        },
      })
    }

    if (url.includes('/upstream/project/')) {
      return Response.json({ ahead_by: 2, behind_by: 5 })
    }

    return Response.json({ message: 'comparison unavailable' }, { status: 404 })
  }

  try {
    const stars = await fetchGithubRepositories('test-token', { view: 'starred' })
    const { repositories } = await fetchGithubRepositories('test-token', { view: 'owned' })
    assert.equal(stars.repositories[0].stargazerCount, 1234)
    assert.deepEqual(
      { aheadBy: repositories[0].aheadBy, behindBy: repositories[0].behindBy },
      { aheadBy: 2, behindBy: 5 },
    )
    assert.equal(repositories[0].comparisonUnavailable, false)
    assert.equal(repositories[1].comparisonUnavailable, true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('GitHub refresh reports each page and counts successful and failed Fork comparisons', async (t) => {
  const starsProgress: GithubRefreshProgress[] = []
  const progress: GithubRefreshProgress[] = []
  const firstComparison = Promise.withResolvers<Response>()
  const secondComparison = Promise.withResolvers<Response>()
  const parent = {
    nameWithOwner: 'upstream/project',
    url: 'https://github.com/upstream/project',
    defaultBranchRef: { name: 'main' },
  }
  const fetch = t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    const url = String(input)
    if (!url.endsWith('/graphql')) {
      return url.includes('/upstream/project/')
        ? firstComparison.promise
        : secondComparison.promise
    }

    const { query, variables } = JSON.parse(String(init?.body)) as {
      query: string
      variables: { after: string | null }
    }
    assert.match(query, /\btotalCount\b/)
    const starred = query.includes('query StarredRepositories')
    const stage = starred ? 'starred' : 'owned'
    const secondPage = variables.after !== null
    if (secondPage) {
      assert.equal(variables.after, stage)
      assert.deepEqual((starred ? starsProgress : progress).at(-1)?.repositories, { status: 'loading', loaded: 1, total: 2 })
    }
    const pageInfo = { endCursor: secondPage ? null : stage, hasNextPage: !secondPage }
    const repositories = starred
      ? { starredRepositories: {
          totalCount: 2,
          edges: [{
            starredAt: '2026-08-01T00:00:00Z',
            node: repositoryNode({ id: secondPage ? 'star-two' : 'star-one' }),
          }],
          pageInfo,
        } }
      : { repositories: {
          totalCount: 2,
          nodes: [repositoryNode({
            id: secondPage ? 'fork-failed' : 'fork-ok',
            isFork: true,
            parent: secondPage ? { ...parent, nameWithOwner: 'upstream/other-project' } : parent,
          })],
          pageInfo,
        } }
    return Response.json({ data: { viewer: { login: 'viewer', ...repositories } } })
  })

  const refresh = fetchGithubRepositories('test-token', { view: 'owned', onProgress: (value) => progress.push(value) })
  const stars = fetchGithubRepositories('test-token', { view: 'starred', onProgress: (value) => starsProgress.push(value) })
  const initial = { repositories: { status: 'loading', loaded: 0 } }
  assert.deepEqual(progress, [initial])
  assert.deepEqual(starsProgress, [initial])

  const starsResult = await Promise.race([stars, setImmediate(null)])
  const requestsBeforeFirstCompletion = fetch.mock.callCount()
  const beforeFirstCompletion = progress.at(-1)?.forks
  firstComparison.resolve(Response.json({ ahead_by: 2, behind_by: 5 }))
  await setImmediate()
  const afterFirstCompletion = progress.at(-1)?.forks
  secondComparison.resolve(Response.json({ message: 'comparison unavailable' }, { status: 404 }))
  const data = await refresh

  assert.equal(requestsBeforeFirstCompletion, 6)
  assert.deepEqual(beforeFirstCompletion, {
    status: 'loading', completed: 0, total: 2, currentRepository: 'viewer/fork-ok',
  })
  assert.deepEqual(afterFirstCompletion, {
    status: 'loading', completed: 1, total: 2, currentRepository: 'viewer/fork-failed',
  })
  assert.deepEqual(data.repositories.map((repository) => repository.comparisonUnavailable), [false, true])
  assert.ok(starsResult, 'Stars was still waiting for Fork comparisons')
  assert.equal(starsResult.repositories.length, 2)
  assert.deepEqual(starsProgress, [
    initial,
    { repositories: { status: 'loading', loaded: 1, total: 2 } },
    { repositories: { status: 'done', loaded: 2, total: 2 } },
  ])
  assert.deepEqual(progress.slice(0, 3), starsProgress)
  const comparisons = progress.slice(3)
  assert.ok(comparisons.every(({ repositories }) => repositories.status === 'done'))
  assert.deepEqual(comparisons.map(({ forks }) => forks), [
    { status: 'loading', completed: 0, total: 2, currentRepository: 'viewer/fork-ok' },
    beforeFirstCompletion,
    afterFirstCompletion,
    { status: 'done', completed: 2, total: 2, currentRepository: undefined },
  ])
})

test('GitHub refresh keeps currentRepository while duplicate-named Fork comparisons remain in flight', async (t) => {
  const progress: GithubRefreshProgress[] = []
  const parent = { nameWithOwner: 'upstream/dup', url: 'https://github.com/upstream/dup', defaultBranchRef: { name: 'main' } }
  const duplicateFork = repositoryNode({ id: 'dup-fork', isFork: true, parent })
  const firstComparison = Promise.withResolvers<Response>()
  const secondComparison = Promise.withResolvers<Response>()
  let comparisonCalls = 0
  const pageInfo = { endCursor: null, hasNextPage: false }
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    if (String(input).endsWith('/graphql')) {
      return Response.json({ data: { viewer: {
        login: 'viewer', repositories: { totalCount: 2, nodes: [duplicateFork, duplicateFork], pageInfo },
      } } })
    }
    comparisonCalls += 1
    return comparisonCalls === 1 ? firstComparison.promise : secondComparison.promise
  })

  const refresh = fetchGithubRepositories('test-token', { view: 'owned', onProgress: (value) => progress.push(value) })
  await setImmediate()
  firstComparison.resolve(Response.json({ ahead_by: 1, behind_by: 0 }))
  await setImmediate()
  const afterFirst = progress.at(-1)?.forks
  secondComparison.resolve(Response.json({ ahead_by: 0, behind_by: 1 }))
  await refresh

  assert.deepEqual(afterFirst, {
    status: 'loading',
    completed: 1,
    total: 2,
    currentRepository: 'viewer/dup-fork',
  })
  assert.deepEqual(progress.at(-1)?.forks, {
    status: 'done',
    completed: 2,
    total: 2,
    currentRepository: undefined,
  })
})

test('GitHub refresh stops reporting progress after a pagination request fails', async (t) => {
  const progress: GithubRefreshProgress[] = []
  const ownedResponse = Promise.withResolvers<Response>()
  const fetch = t.mock.method(globalThis, 'fetch', async (_input: string, init?: RequestInit) => {
    const { query } = JSON.parse(String(init?.body)) as { query: string }
    return query.includes('query StarredRepositories')
      ? Response.json({ errors: [{ message: 'Starred pagination failed' }] })
      : ownedResponse.promise
  })

  const repos = fetchGithubRepositories('test-token', { view: 'owned' })
  await assert.rejects(
    fetchGithubRepositories('test-token', { view: 'starred', onProgress: (value) => progress.push(value) }),
    /Starred pagination failed/,
  )
  assert.equal(fetch.mock.callCount(), 2)
  const countAtRejection = progress.length
  ownedResponse.resolve(Response.json({ data: { viewer: {
    login: 'viewer',
    repositories: { nodes: [], pageInfo: { endCursor: null, hasNextPage: false } },
  } } }))
  assert.deepEqual((await repos).repositories, [])
  assert.equal(progress.length, countAtRejection)
})

test('GitHub refresh reports completion without totals or Fork comparisons', async (t) => {
  const progress: GithubRefreshProgress[] = []
  const pageInfo = { endCursor: null, hasNextPage: false }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { viewer: {
    login: 'viewer',
    repositories: { nodes: [], pageInfo },
  } } }))

  await fetchGithubRepositories('test-token', { view: 'owned', onProgress: (value) => progress.push(value) })

  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(progress.at(-1), {
    repositories: { status: 'done', loaded: 0 },
    forks: { status: 'done', completed: 0, total: 0 },
  })
})

test('GitHub caches load legacy lists and update each view independently', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  const stored: Record<string, unknown> = {
    'mytab.githubRepositories.v1': {
      login: 'viewer', fetchedAt: 1,
      starred: [repositoryNode({ id: 'star' })], owned: [repositoryNode({ id: 'repo' })],
    },
  }
  const local = {
    get: async (keys: string[]) => Object.fromEntries(keys.map((key) => [key, stored[key]])),
    set: async (items: Record<string, unknown>) => Object.assign(stored, items),
    remove: async (keys: string | string[]) => [keys].flat().forEach((key) => delete stored[key]),
  }
  Object.defineProperty(globalThis, 'chrome', { configurable: true, value: { storage: { local } } })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'chrome', original)
    else Reflect.deleteProperty(globalThis, 'chrome')
  })

  const write = t.mock.method(local, 'set')
  write.mock.mockImplementationOnce(async () => { throw new Error('Storage unavailable') })
  const legacy = await loadGithubRepositoryCache()
  assert.ok(stored['mytab.githubRepositories.v1'])
  assert.equal(legacy.owned?.repositories[0].id, 'repo')
  assert.equal(legacy.starred?.repositories[0].id, 'star')
  assert.deepEqual(await loadGithubRepositoryCache(), legacy)
  assert.equal(stored['mytab.githubRepositories.v1'], undefined)
  const empty = { login: 'viewer', fetchedAt: 2, repositories: [] }
  await saveGithubRepositoryCache('owned', empty)
  assert.deepEqual(await loadGithubRepositoryCache(), { starred: legacy.starred, owned: empty })
  const updated = { ...empty, fetchedAt: 3 }
  await saveGithubRepositoryCache('starred', updated)
  assert.deepEqual(await loadGithubRepositoryCache(), { starred: updated, owned: empty })
  await clearGithubRepositoryCache()
  assert.deepEqual(await loadGithubRepositoryCache(), {})
})

test('GitHub GraphQL retries one 502 response and returns the retry result', async () => {
  const originalFetch = globalThis.fetch
  let attempts = 0
  globalThis.fetch = async () => {
    attempts += 1
    return attempts === 1
      ? Response.json({ message: 'Bad Gateway' }, { status: 502 })
      : Response.json({ data: { viewer: { login: 'viewer' } } })
  }

  try {
    assert.equal(await validateGithubToken('test-token'), 'viewer')
    assert.equal(attempts, 2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('GitHub GraphQL stops after a second 502 response', async () => {
  const originalFetch = globalThis.fetch
  let attempts = 0
  globalThis.fetch = async () => {
    attempts += 1
    return Response.json({ message: 'Bad Gateway' }, { status: 502 })
  }

  try {
    await assert.rejects(
      validateGithubToken('test-token'),
      /Github 请求失败：502 Bad Gateway/,
    )
    assert.equal(attempts, 2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

const userList = (id: string, name: string) => ({
  id,
  name,
  description: null,
  isPrivate: true,
  createdAt: '2026-08-05T00:00:00Z',
  updatedAt: '2026-08-05T00:00:00Z',
})

test('GitHub Lists paginate definitions and items then build a repository reverse index', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as {
      query: string
      variables: { after?: string | null; id?: string }
    }
    if (body.query.includes('query GithubUserLists')) {
      assert.match(body.query, /lists\(first: 100/)
      const secondPage = body.variables.after === 'lists-next'
      return Response.json({ data: { viewer: {
        login: 'viewer',
        lists: {
          nodes: secondPage ? [userList('list-b', 'Beta')] : [userList('list-a', 'Alpha')],
          pageInfo: secondPage
            ? { endCursor: null, hasNextPage: false }
            : { endCursor: 'lists-next', hasNextPage: true },
        },
      } } })
    }

    assert.match(body.query, /items\(first: 100/)
    const secondItemPage = body.variables.after === 'items-next'
    if (body.variables.id === 'list-a') {
      return Response.json({ data: { node: { items: {
        nodes: secondItemPage ? [{ id: 'repo-two' }] : [{ id: 'repo-one' }],
        pageInfo: secondItemPage
          ? { endCursor: null, hasNextPage: false }
          : { endCursor: 'items-next', hasNextPage: true },
      } } } })
    }
    return Response.json({ data: { node: { items: {
      nodes: [{ id: 'repo-one' }],
      pageInfo: { endCursor: null, hasNextPage: false },
    } } } })
  }

  try {
    const data = await fetchGithubUserLists('test-token')
    assert.equal(data.login, 'viewer')
    assert.deepEqual(data.repositoryListIds['repo-one'], ['list-a', 'list-b'])
    assert.deepEqual(data.repositoryListIds['repo-two'], ['list-a'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('private List creation falls back to public after confirming no List was created', async () => {
  const originalFetch = globalThis.fetch
  const visibilities: boolean[] = []
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as {
      query: string
      variables: { isPrivate?: boolean }
    }
    if (body.query.includes('mutation CreateGithubUserList')) {
      visibilities.push(Boolean(body.variables.isPrivate))
      return body.variables.isPrivate
        ? Response.json({ errors: [{ message: 'private Lists are unavailable' }] })
        : Response.json({ data: { createUserList: { list: { ...userList('created', 'Tools'), isPrivate: false } } } })
    }
    return Response.json({ data: { viewer: {
      login: 'viewer',
      lists: { nodes: [], pageInfo: { endCursor: null, hasNextPage: false } },
    } } })
  }

  try {
    const result = await createGithubUserList('test-token', 'Tools')
    assert.equal(result.usedPublicFallback, true)
    assert.equal(result.list.isPrivate, false)
    assert.deepEqual(visibilities, [true, false])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('repository List updates submit the complete IDs and use returned Lists', async () => {
  const originalFetch = globalThis.fetch
  const requests: Array<{ query: string; variables: Record<string, unknown> }> = []
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> }
    requests.push(body)
    if (body.query.includes('deleteUserList')) {
      return Response.json({ data: { deleteUserList: { user: { login: 'viewer' } } } })
    }
    return Response.json({ data: { updateUserListsForItem: {
      lists: [userList('list-a', 'Alpha'), userList('list-b', 'Beta')],
    } } })
  }

  try {
    const lists = await updateGithubUserListsForRepository(
      'test-token',
      'repository',
      ['list-a', 'list-b', 'list-a'],
    )
    await deleteGithubUserList('test-token', 'list-a')
    assert.deepEqual(requests[0].variables.listIds, ['list-a', 'list-b'])
    assert.deepEqual(lists.map((list) => list.id), ['list-a', 'list-b'])
    assert.equal(requests[1].variables.listId, 'list-a')
  } finally {
    globalThis.fetch = originalFetch
  }
})
