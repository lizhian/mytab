import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addGithubRepositoryType,
  deleteGithubRepositoryType,
  emptyGithubRepositoryTypeState,
  getActiveGithubRepositoryTypes,
  getSelectedGithubRepositoryTypeKeys,
  setGithubRepositoryTypeAssignment,
} from '../src/lib/github-repository-types.ts'
import {
  applyGithubUserListMirrorPlan,
  buildGithubUserListMirrorPlan,
  emptyGithubUserListSnapshot,
  loadGithubUserListReverseMigrationComplete,
  mergeGithubUserListsIntoRepositoryTypes,
  parseGithubUserListSnapshot,
  saveGithubUserListReverseMigrationComplete,
} from '../src/lib/github-user-lists.ts'

const list = (id: string, name: string) => ({
  id,
  name,
  isPrivate: true,
  createdAt: '2026-08-05T01:00:00.000Z',
  updatedAt: '2026-08-05T01:00:00.000Z',
})
const repository = (id: string) => ({ id, nameWithOwner: `owner/${id}` })
const at = (minute: number) => new Date(`2026-08-05T01:${String(minute).padStart(2, '0')}:00.000Z`)

test('mirror plan selects 32 types by current account and current starred assignments', () => {
  let state = emptyGithubRepositoryTypeState()
  const starred = Array.from({ length: 35 }, (_, index) => repository(`repo-${index}`))
  for (let index = 0; index < 35; index += 1) {
    const name = `Type ${String(index).padStart(2, '0')}`
    state = addGithubRepositoryType(state, name, at(index))
    for (let assignment = index; assignment < 35; assignment += 1) {
      state = setGithubRepositoryTypeAssignment(
        state,
        'Viewer',
        starred[assignment],
        name.toLowerCase(),
        true,
        at(index),
      )
    }
  }
  state = setGithubRepositoryTypeAssignment(state, 'Other', starred[0], 'type 34', true, at(40))

  const plan = buildGithubUserListMirrorPlan(
    state,
    'viewer',
    starred.slice(0, 34),
    emptyGithubUserListSnapshot('viewer'),
  )
  assert.equal(plan.selectedTypes.length, 32)
  assert.deepEqual(plan.selectedTypes.slice(0, 3).map((type) => type.typeKey), ['type 00', 'type 01', 'type 02'])
  assert.equal(plan.selectedTypes.some((type) => type.typeKey === 'type 34'), false)
})

test('mirror plan reuses one normalized-name List and deletes duplicates and unselected Lists', () => {
  let state = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  state = addGithubRepositoryType(state, 'Tools', at(2))
  state = setGithubRepositoryTypeAssignment(state, 'Viewer', repository('one'), 'react', true, at(3))
  const snapshot = {
    ...emptyGithubUserListSnapshot('viewer'),
    lists: {
      'list-react-a': list('list-react-a', 'ＲＥＡＣＴ'),
      'list-react-b': list('list-react-b', 'react'),
      obsolete: list('obsolete', 'Obsolete'),
    },
    repositoryListIds: { one: ['list-react-b', 'obsolete'] },
  }

  const plan = buildGithubUserListMirrorPlan(state, 'viewer', [repository('one')], snapshot)
  assert.equal(plan.reusableListIdByTypeKey.react, 'list-react-a')
  assert.deepEqual(plan.deleteListIds, ['list-react-b', 'obsolete'])
  assert.deepEqual(plan.createTypes.map((type) => type.typeKey), ['tools'])
  assert.deepEqual(plan.repositoryTypeKeys, { one: ['react'] })
})

test('mirror execution deletes before creating and writes exact repository associations', async () => {
  const snapshot = {
    ...emptyGithubUserListSnapshot('viewer'),
    lists: {
      react: list('react', 'React'),
      obsolete: list('obsolete', 'Obsolete'),
    },
    repositoryListIds: {
      one: ['obsolete'],
      two: ['react'],
    },
  }
  const calls: string[] = []
  const result = await applyGithubUserListMirrorPlan({
    selectedTypes: [
      { typeKey: 'react', name: 'React', assignmentCount: 2 },
      { typeKey: 'tools', name: 'Tools', assignmentCount: 1 },
    ],
    reusableListIdByTypeKey: { react: 'react' },
    deleteListIds: ['obsolete'],
    createTypes: [{ typeKey: 'tools', name: 'Tools', assignmentCount: 1 }],
    repositoryTypeKeys: { one: ['react', 'tools'], two: ['react'] },
  }, snapshot, [repository('one'), repository('two')], {
    deleteList: async (listId) => { calls.push(`delete:${listId}`) },
    createList: async (name) => {
      calls.push(`create:${name}`)
      return { list: list('tools', name), usedPublicFallback: true }
    },
    updateRepositoryLists: async (repositoryId, listIds) => {
      calls.push(`update:${repositoryId}:${listIds.join(',')}`)
    },
  })

  assert.deepEqual(calls, ['delete:obsolete', 'create:Tools', 'update:one:react,tools'])
  assert.deepEqual(result, {
    createdListCount: 1,
    deletedListCount: 1,
    publicFallbackCount: 1,
    updatedRepositoryCount: 1,
  })
})

test('mirror execution skips all writes when the snapshot already matches', async () => {
  const snapshot = {
    ...emptyGithubUserListSnapshot('viewer'),
    lists: { react: list('react', 'React') },
    repositoryListIds: { one: ['react'] },
  }
  const calls: string[] = []
  const result = await applyGithubUserListMirrorPlan({
    selectedTypes: [{ typeKey: 'react', name: 'React', assignmentCount: 1 }],
    reusableListIdByTypeKey: { react: 'react' },
    deleteListIds: [],
    createTypes: [],
    repositoryTypeKeys: { one: ['react'] },
  }, snapshot, [repository('one')], {
    deleteList: async () => { calls.push('delete') },
    createList: async () => {
      calls.push('create')
      return { list: list('unused', 'Unused'), usedPublicFallback: false }
    },
    updateRepositoryLists: async () => { calls.push('update') },
  })

  assert.deepEqual(calls, [])
  assert.equal(result.updatedRepositoryCount, 0)
})

test('reverse migration merges duplicate names, current starred assignments, deleted types, and emoji preference', () => {
  let state = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  state = deleteGithubRepositoryType(state, 'react', at(2))
  state = addGithubRepositoryType(state, 'Local', at(3))
  const snapshot = {
    ...emptyGithubUserListSnapshot('Viewer'),
    lists: {
      one: list('one', 'React'),
      two: list('two', 'ＲＥＡＣＴ'),
      tools: list('tools', 'Tools'),
    },
    repositoryListIds: {
      starred: ['one', 'two', 'tools'],
      stale: ['tools'],
    },
  }

  const migrated = mergeGithubUserListsIntoRepositoryTypes(
    state,
    snapshot,
    [repository('starred')],
    true,
    at(4),
  )
  assert.deepEqual(getActiveGithubRepositoryTypes(migrated).map((type) => type.key), ['local', 'react', 'tools'])
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(migrated, 'viewer', 'starred'), ['react', 'tools'])
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(migrated, 'viewer', 'stale'), [])
  assert.equal(migrated.emojiEnabled.value, true)
})

test('reverse migration completion is stored independently for each login', async () => {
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
    assert.equal(await loadGithubUserListReverseMigrationComplete('Viewer'), false)
    await saveGithubUserListReverseMigrationComplete('Viewer')
    assert.equal(await loadGithubUserListReverseMigrationComplete('viewer'), true)
    assert.equal(await loadGithubUserListReverseMigrationComplete('other'), false)
    await saveGithubUserListReverseMigrationComplete('Other')
    assert.equal(await loadGithubUserListReverseMigrationComplete('other'), true)
  } finally {
    if (originalChrome) {
      Object.defineProperty(globalThis, 'chrome', originalChrome)
    } else {
      Reflect.deleteProperty(globalThis, 'chrome')
    }
  }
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
