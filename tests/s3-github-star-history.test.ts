import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyGithubStarHistory,
  getGithubRepositoryStarSamples,
  recordGithubStarCounts,
} from '../src/lib/github-star-history.ts'
import type { GithubRepository } from '../src/lib/github.ts'
import { syncGithubStarHistory, type S3SyncConfig } from '../src/lib/s3-sync.ts'

const config: S3SyncConfig = {
  endpoint: 'http://127.0.0.1:9000',
  region: 'us-east-1',
  bucket: 'mytab',
  prefix: '',
  accessKeyId: 'test-access-key',
  secretAccessKey: 'test-secret-key',
}

const repository = (id: string, starCount: number): GithubRepository => ({
  id,
  nameWithOwner: `owner/${id}`,
  url: `https://github.com/owner/${id}`,
  stargazerCount: starCount,
  isPrivate: false,
  isFork: false,
})

test('S3 history sync retries an ETag conflict and merges the newer remote object', async () => {
  const now = new Date('2026-08-05T04:00:00.000Z')
  const local = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository('local', 10)],
    new Date('2026-08-05T01:00:00.000Z'),
  )
  const remote = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository('remote', 20)],
    new Date('2026-08-05T02:00:00.000Z'),
  )
  const calls: Array<{ method: string; headers: Headers }> = []
  const responses = [
    new Response(null, { status: 404 }),
    new Response(null, { status: 412 }),
    new Response(JSON.stringify(remote), { status: 200, headers: { etag: '"remote-etag"' } }),
    new Response(null, { status: 200 }),
  ]
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    calls.push({
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
    })
    const response = responses.shift()
    assert.ok(response)
    return response
  }

  try {
    const merged = await syncGithubStarHistory(config, local, now)
    assert.equal(getGithubRepositoryStarSamples(merged, 'viewer', 'local').length, 1)
    assert.equal(getGithubRepositoryStarSamples(merged, 'viewer', 'remote').length, 1)
    assert.equal(calls.length, 4)
    assert.equal(calls[1].headers.get('if-none-match'), '*')
    assert.equal(calls[3].headers.get('if-match'), '"remote-etag"')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('S3 history sync never overwrites malformed remote history', async () => {
  const local = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository('local', 10)],
    new Date('2026-08-05T01:00:00.000Z'),
  )
  const methods: string[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    methods.push(init?.method ?? 'GET')
    return new Response('{invalid json', {
      status: 200,
      headers: { etag: '"remote-etag"' },
    })
  }

  try {
    await assert.rejects(
      syncGithubStarHistory(config, local, new Date('2026-08-05T04:00:00.000Z')),
      /远端 Star 趋势数据格式无效/,
    )
    assert.deepEqual(methods, ['GET'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('S3 history sync rejects invalid v2 sample keys without writing', async (t) => {
  const malformed = {
    schemaVersion: 2,
    updatedAt: '2026-08-05T01:30:00.000Z',
    accounts: {
      viewer: {
        repositories: {
          remote: {
            nameWithOwner: 'owner/remote',
            samples: {
              '2026-08-05T02:00:00.000Z': { starCount: 20, observedAt: '2026-08-05T01:30:00.000Z' },
            },
          },
        },
      },
    },
  }
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(malformed, { headers: { etag: '"remote-etag"' } }))

  await assert.rejects(
    syncGithubStarHistory(config, emptyGithubStarHistory(), new Date('2026-08-05T04:00:00.000Z')),
    /Star 趋势数据格式无效/,
  )
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [, init] }) => init?.method), ['GET'])
})

for (const expired of [false, true]) {
  test(`S3 history sync rewrites v1 as v2 ${expired ? 'after all samples expire' : 'with recent samples'}`, async (t) => {
    const sample = { starCount: 20, observedAt: '2026-08-05T01:30:00.000Z' }
    const legacy = {
      schemaVersion: 1,
      updatedAt: sample.observedAt,
      accounts: {
        viewer: {
          repositories: {
            remote: {
              nameWithOwner: 'owner/remote',
              samples: { '2026-08-05': sample },
            },
          },
        },
      },
    }
    const responses = [
      Response.json(legacy, { headers: { etag: '"legacy-etag"' } }),
      new Response(null, { status: 200 }),
    ]
    const fetch = t.mock.method(globalThis, 'fetch', async () => {
      const response = responses.shift()
      assert.ok(response)
      return response
    })
    const now = new Date(expired ? '2026-08-06T01:30:00.001Z' : '2026-08-05T04:00:00.000Z')

    const synced = await syncGithubStarHistory(config, emptyGithubStarHistory(), now)
    const requests = fetch.mock.calls.map(({ arguments: [, init] }) => init)
    assert.deepEqual(requests.map((request) => request?.method), ['GET', 'PUT'])
    assert.equal(new Headers(requests[1]?.headers).get('if-match'), '"legacy-etag"')
    assert.deepEqual(JSON.parse(String(requests[1]?.body)), synced)
    assert.equal(synced.schemaVersion, 2)
    if (expired) {
      assert.deepEqual(synced.accounts, {})
    } else {
      assert.deepEqual(getGithubRepositoryStarSamples(synced, 'viewer', 'remote'), [
        { hour: '2026-08-05T01:00:00.000Z', ...sample },
      ])
    }

    responses.push(Response.json(synced, { headers: { etag: '"v2-etag"' } }))
    assert.deepEqual(await syncGithubStarHistory(config, synced, now), synced)
    assert.equal(fetch.mock.callCount(), 3)
  })
}

test('S3 history sync retries a v1 migration after a 409 and uses the latest ETag', async (t) => {
  const now = new Date('2026-08-05T04:00:00.000Z')
  const firstAt = '2026-08-05T01:00:00.000Z'
  const latestAt = '2026-08-05T02:00:00.000Z'
  const localAt = '2026-08-05T03:00:00.000Z'
  const legacy = {
    schemaVersion: 1,
    updatedAt: firstAt,
    accounts: {
      viewer: {
        repositories: {
          remote: {
            nameWithOwner: 'owner/remote',
            samples: { '2026-08-05': { starCount: 20, observedAt: firstAt } },
          },
        },
      },
    },
  }
  const latest = recordGithubStarCounts(emptyGithubStarHistory(), 'viewer', [repository('remote', 22)], new Date(latestAt))
  const local = recordGithubStarCounts(emptyGithubStarHistory(), 'viewer', [repository('remote', 25)], new Date(localAt))
  const responses = [
    Response.json(legacy, { headers: { etag: '"legacy-etag"' } }),
    new Response(null, { status: 409 }),
    Response.json(latest, { headers: { etag: '"latest-etag"' } }),
    new Response(null, { status: 200 }),
  ]
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    const response = responses.shift()
    assert.ok(response)
    return response
  })

  const merged = await syncGithubStarHistory(config, local, now)
  const requests = fetch.mock.calls.map(({ arguments: [, init] }) => init)
  assert.deepEqual(requests.map((request) => request?.method), ['GET', 'PUT', 'GET', 'PUT'])
  assert.equal(new Headers(requests[1]?.headers).get('if-match'), '"legacy-etag"')
  assert.equal(new Headers(requests[3]?.headers).get('if-match'), '"latest-etag"')
  assert.deepEqual(JSON.parse(String(requests[3]?.body)), merged)
  assert.equal(merged.schemaVersion, 2)
  assert.deepEqual(getGithubRepositoryStarSamples(merged, 'viewer', 'remote'), [
    { hour: firstAt, starCount: 20, observedAt: firstAt },
    { hour: latestAt, starCount: 22, observedAt: latestAt },
    { hour: localAt, starCount: 25, observedAt: localAt },
  ])
})
