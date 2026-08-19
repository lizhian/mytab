import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addGithubRepositoryType,
  emptyGithubRepositoryTypeState,
  getActiveGithubRepositoryTypes,
} from '../src/lib/github-repository-types.ts'
import {
  syncGithubRepositoryTypes,
  uploadGithubRepositoryTypeBackup,
  type S3SyncConfig,
} from '../src/lib/s3-sync.ts'

const config: S3SyncConfig = {
  endpoint: 'http://127.0.0.1:9000',
  region: 'us-east-1',
  bucket: 'mytab',
  prefix: '',
  accessKeyId: 'test-access-key',
  secretAccessKey: 'test-secret-key',
}

test('S3 repository type sync retries an ETag conflict and merges remote types', async () => {
  const local = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'Local', new Date('2026-08-05T01:00:00Z'))
  const remote = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'Remote', new Date('2026-08-05T02:00:00Z'))
  const calls: Array<{ url: string; method: string; headers: Headers }> = []
  const responses = [
    new Response(null, { status: 404 }),
    new Response(null, { status: 412 }),
    new Response(JSON.stringify(remote), { status: 200, headers: { etag: '"remote-etag"' } }),
    new Response(null, { status: 200 }),
  ]
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET', headers: new Headers(init?.headers) })
    const response = responses.shift()
    assert.ok(response)
    return response
  }

  try {
    const merged = await syncGithubRepositoryTypes(config, local)
    assert.deepEqual(getActiveGithubRepositoryTypes(merged).map((type) => type.name), ['Local', 'Remote'])
    assert.equal(calls.length, 4)
    assert.match(calls[0].url, /sync\/github-repository-types\.json$/)
    assert.equal(calls[1].headers.get('if-none-match'), '*')
    assert.equal(calls[3].headers.get('if-match'), '"remote-etag"')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('S3 repository type sync never overwrites malformed remote data', async () => {
  const local = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'Local', new Date('2026-08-05T01:00:00Z'))
  const methods: string[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    methods.push(init?.method ?? 'GET')
    return new Response('{invalid json', { status: 200, headers: { etag: '"remote-etag"' } })
  }

  try {
    await assert.rejects(syncGithubRepositoryTypes(config, local), /远端仓库类型数据格式无效/)
    assert.deepEqual(methods, ['GET'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('S3 repository type sync rewrites legacy assignments in compact form', async () => {
  const legacy = {
    schemaVersion: 1,
    updatedAt: '2026-08-05T03:00:00.000Z',
    emojiEnabled: { value: false, updatedAt: '2026-08-05T01:00:00.000Z' },
    types: {
      react: {
        name: 'React',
        createdAt: '2026-08-05T01:00:00.000Z',
        updatedAt: '2026-08-05T01:00:00.000Z',
        deleted: false,
      },
    },
    accounts: {
      viewer: {
        repositories: {
          repo: {
            nameWithOwner: 'owner/repo',
            updatedAt: '2026-08-05T02:00:00.000Z',
            assignments: {
              react: { selected: true, updatedAt: '2026-08-05T03:00:00.000Z' },
            },
          },
        },
      },
    },
  }
  const requests: RequestInit[] = []
  const responses = [
    new Response(JSON.stringify(legacy), { status: 200, headers: { etag: '"legacy-etag"' } }),
    new Response(null, { status: 200 }),
  ]
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    requests.push(init ?? {})
    const response = responses.shift()
    assert.ok(response)
    return response
  }

  try {
    const synced = await syncGithubRepositoryTypes(config, emptyGithubRepositoryTypeState())
    assert.equal(requests[1]?.method, 'PUT')
    assert.equal(new Headers(requests[1]?.headers).get('if-match'), '"legacy-etag"')
    const uploaded = JSON.parse(String(requests[1]?.body))
    assert.equal(uploaded.schemaVersion, 2)
    assert.deepEqual(uploaded.accounts.viewer.repositories.repo.assignments, ['react'])
    assert.deepEqual(synced.accounts.viewer.repositories.repo.assignments, ['react'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('S3 repository type backup writes a timestamped snapshot and removes expired backups', async () => {
  const state = addGithubRepositoryType(
    emptyGithubRepositoryTypeState(),
    'React',
    new Date('2026-08-19T01:00:00Z'),
  )
  const now = new Date(2026, 7, 19, 3, 4, 5)
  const oldKey = 'backup/github-repository-types/20260701/01/mytab-github-repository-types-20260701-010000.json'
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const originalFetch = globalThis.fetch
  const originalDOMParser = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser')
  Object.defineProperty(globalThis, 'DOMParser', {
    configurable: true,
    value: class {
      parseFromString() {
        return {
          getElementsByTagName: (name: string) => name === 'Key'
            ? [{ textContent: oldKey }]
            : [],
        }
      }
    },
  })
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    return new Response(init?.method === 'GET' ? '<ListBucketResult />' : null, { status: 200 })
  }

  try {
    const objectKey = await uploadGithubRepositoryTypeBackup(config, state, now)
    assert.equal(
      objectKey,
      'backup/github-repository-types/20260819/03/mytab-github-repository-types-20260819-030405.json',
    )
    assert.equal(calls[0].init?.method, 'PUT')
    assert.match(calls[0].url, /backup\/github-repository-types\/20260819\/03\/mytab-github-repository-types-20260819-030405\.json$/)
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), state)
    assert.equal(calls[1].init?.method, 'GET')
    assert.equal(calls[2].init?.method, 'DELETE')
    assert.match(calls[2].url, /backup\/github-repository-types\/20260701\/01\/mytab-github-repository-types-20260701-010000\.json$/)
    assert.equal(calls.some((call) => call.url.includes('/sync/github-repository-types.json')), false)
  } finally {
    globalThis.fetch = originalFetch
    if (originalDOMParser) {
      Object.defineProperty(globalThis, 'DOMParser', originalDOMParser)
    } else {
      Reflect.deleteProperty(globalThis, 'DOMParser')
    }
  }
})
