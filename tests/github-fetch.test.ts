import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createGithubUserList,
  deleteGithubUserList,
  fetchGithubRepositories,
  fetchGithubUserLists,
  updateGithubUserListsForRepository,
  validateGithubToken,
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
    const data = await fetchGithubRepositories('test-token')
    assert.equal(data.starred[0].stargazerCount, 1234)
    assert.deepEqual(
      { aheadBy: data.owned[0].aheadBy, behindBy: data.owned[0].behindBy },
      { aheadBy: 2, behindBy: 5 },
    )
    assert.equal(data.owned[0].comparisonUnavailable, false)
    assert.equal(data.owned[1].comparisonUnavailable, true)
  } finally {
    globalThis.fetch = originalFetch
  }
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
