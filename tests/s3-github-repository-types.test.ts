import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deleteLegacyGithubRepositoryTypes,
  fetchLegacyGithubRepositoryTypes,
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

const legacyState = {
  schemaVersion: 2,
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
  accounts: {},
}

test('legacy repository types are read without writing back to S3', async () => {
  const methods: string[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    methods.push(init?.method ?? 'GET')
    return Response.json(legacyState)
  }

  try {
    const state = await fetchLegacyGithubRepositoryTypes(config)
    assert.equal(state?.types.react.name, 'React')
    assert.deepEqual(methods, ['GET'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('legacy repository type cleanup deletes the independent S3 object and accepts 404', async () => {
  const methods: string[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    methods.push(init?.method ?? 'GET')
    return new Response(null, { status: 404 })
  }

  try {
    await deleteLegacyGithubRepositoryTypes(config)
    assert.deepEqual(methods, ['DELETE'])
  } finally {
    globalThis.fetch = originalFetch
  }
})
