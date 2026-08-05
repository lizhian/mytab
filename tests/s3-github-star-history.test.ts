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
