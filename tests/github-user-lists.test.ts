import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addGithubUserListToSnapshot,
  emptyGithubUserListSnapshot,
  getActiveGithubRepositoryTypes,
  getSelectedGithubRepositoryTypeKeys,
  isGithubUserListSnapshotFresh,
  loadGithubUserListCleanupPending,
  loadGithubUserListMigrationComplete,
  parseGithubUserListSnapshot,
  removeGithubUserListFromSnapshot,
  saveGithubUserListCleanupPending,
  setGithubRepositoryListsInSnapshot,
} from '../src/lib/github-user-lists.ts'

const list = (id: string, name: string) => ({
  id,
  name,
  isPrivate: true,
  createdAt: '2026-08-05T01:00:00.000Z',
  updatedAt: '2026-08-05T01:00:00.000Z',
})

test('user List snapshots sort by name and keep assignments by stable List ID', () => {
  let snapshot = emptyGithubUserListSnapshot('Viewer')
  snapshot = addGithubUserListToSnapshot(snapshot, list('list-b', 'Zebra'))
  snapshot = addGithubUserListToSnapshot(snapshot, list('list-a', 'Alpha'))
  snapshot = setGithubRepositoryListsInSnapshot(snapshot, 'repository', [list('list-a', 'Alpha')])

  assert.deepEqual(getActiveGithubRepositoryTypes(snapshot).map((type) => type.name), ['Alpha', 'Zebra'])
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(snapshot, 'viewer', 'repository'), ['list-a'])

  snapshot = addGithubUserListToSnapshot(snapshot, { ...list('list-a', 'Renamed'), updatedAt: '2026-08-06T01:00:00.000Z' })
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(snapshot, 'viewer', 'repository'), ['list-a'])
  assert.equal(snapshot.lists['list-a'].name, 'Renamed')
})

test('removing a List clears it from every repository assignment', () => {
  let snapshot = addGithubUserListToSnapshot(emptyGithubUserListSnapshot('viewer'), list('list-a', 'Alpha'))
  snapshot = setGithubRepositoryListsInSnapshot(snapshot, 'one', [list('list-a', 'Alpha')])
  snapshot = setGithubRepositoryListsInSnapshot(snapshot, 'two', [list('list-a', 'Alpha')])
  const removed = removeGithubUserListFromSnapshot(snapshot, 'list-a')

  assert.deepEqual(removed.lists, {})
  assert.deepEqual(removed.repositoryListIds, {})
})

test('snapshot freshness requires the same account and at most 60 seconds', () => {
  const snapshot = { ...emptyGithubUserListSnapshot('Viewer'), fetchedAt: 100_000 }
  assert.equal(isGithubUserListSnapshotFresh(snapshot, 'viewer', 160_000), true)
  assert.equal(isGithubUserListSnapshotFresh(snapshot, 'other', 110_000), false)
  assert.equal(isGithubUserListSnapshotFresh(snapshot, 'viewer', 160_001), false)
})

test('snapshot parser rejects assignments to unknown Lists', () => {
  assert.equal(parseGithubUserListSnapshot({
    schemaVersion: 1,
    login: 'viewer',
    fetchedAt: 1,
    lists: {},
    repositoryListIds: { repository: ['missing'] },
  }), null)
})

test('migration completion and pending S3 cleanup share a local-only marker', async () => {
  const storage: Record<string, unknown> = {}
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: {
      storage: {
        local: {
          get: async (key: string) => ({ [key]: storage[key] }),
          set: async (value: Record<string, unknown>) => Object.assign(storage, value),
        },
      },
    },
  })

  try {
    await saveGithubUserListCleanupPending(true)
    assert.equal(await loadGithubUserListMigrationComplete(), true)
    assert.equal(await loadGithubUserListCleanupPending(), true)
    await saveGithubUserListCleanupPending(false)
    assert.equal(await loadGithubUserListMigrationComplete(), true)
    assert.equal(await loadGithubUserListCleanupPending(), false)
  } finally {
    if (originalChrome) {
      Object.defineProperty(globalThis, 'chrome', originalChrome)
    } else {
      Reflect.deleteProperty(globalThis, 'chrome')
    }
  }
})
