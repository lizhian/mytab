import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchGithubRepositories, validateGithubToken } from '../src/lib/github.ts'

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
        assert.match(body.query, /starredRepositories\(\s*first: 50/)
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

      assert.match(body.query, /repositories\(\s*first: 50/)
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
