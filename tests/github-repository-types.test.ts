import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addGithubRepositoryType,
  countGithubRepositoryTypeAssignments,
  deleteGithubRepositoryType,
  emptyGithubRepositoryTypeState,
  getActiveGithubRepositoryTypes,
  getSelectedGithubRepositoryTypeKeys,
  loadGithubRepositoryTypeState,
  mergeGithubRepositoryTypeStates,
  normalizeGithubRepositoryTypeName,
  parseGithubRepositoryTypeState,
  prepareGithubRepositoryTypeImport,
  setGithubRepositoryTypeAssignment,
  setGithubRepositoryTypeEmojiEnabled,
  summarizeGithubRepositoryTypes,
} from '../src/lib/github-repository-types.ts'
import {
  FALLBACK_EMOJIS,
  GROUP_TONES,
  fallbackEmojiForKey,
  repositoryTypeToneForKey,
  visualToneForKey,
} from '../src/lib/visual-identity.ts'

const repository = (id: string, nameWithOwner = `owner/${id}`) => ({ id, nameWithOwner })
const at = (hour: number) => new Date(`2026-08-05T${String(hour).padStart(2, '0')}:00:00.000Z`)

test('type names are normalized, case-insensitively unique, and use stable visuals', () => {
  const emptyState = emptyGithubRepositoryTypeState()
  assert.equal(emptyState.emojiEnabled.value, false)
  const state = addGithubRepositoryType(emptyState, '  React  ', at(1))
  assert.equal(normalizeGithubRepositoryTypeName('ＲＥＡＣＴ'), 'react')
  assert.equal(getActiveGithubRepositoryTypes(state)[0]?.name, 'React')
  assert.throws(() => addGithubRepositoryType(state, 'react', at(2)), /仓库类型已存在/)
  assert.equal(GROUP_TONES.length, 11)
  assert.deepEqual(visualToneForKey('react'), visualToneForKey('react'))
  assert.deepEqual(repositoryTypeToneForKey('react'), repositoryTypeToneForKey('react'))
  const repositoryTypeAccents = new Set(
    Array.from({ length: 100 }, (_, index) => repositoryTypeToneForKey(`type-${index}`).accent),
  )
  assert.equal(repositoryTypeAccents.size, 10)
  assert.equal(repositoryTypeAccents.has('#85847f'), false)
  assert.equal(fallbackEmojiForKey('react'), fallbackEmojiForKey('react'))
  assert.ok(FALLBACK_EMOJIS.includes(fallbackEmojiForKey('react')))

  const sortedState = addGithubRepositoryType(
    addGithubRepositoryType(state, 'Zebra', at(2)),
    'alpha',
    at(3),
  )
  assert.deepEqual(
    getActiveGithubRepositoryTypes(sortedState).map((type) => type.name),
    ['alpha', 'React', 'Zebra'],
  )
})

test('repositories support multiple types and deletion cascades across accounts', () => {
  let state = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  state = addGithubRepositoryType(state, 'Tools', at(2))
  state = setGithubRepositoryTypeAssignment(state, 'Viewer', repository('one'), 'react', true, at(3))
  state = setGithubRepositoryTypeAssignment(state, 'Viewer', repository('one'), 'tools', true, at(4))
  state = setGithubRepositoryTypeAssignment(state, 'Other', repository('two'), 'react', true, at(5))

  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(state, 'viewer', 'one'), ['react', 'tools'])
  assert.equal(countGithubRepositoryTypeAssignments(state, 'react'), 2)

  const deleted = deleteGithubRepositoryType(state, 'react', at(6))
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(deleted, 'viewer', 'one'), ['tools'])
  assert.equal(countGithubRepositoryTypeAssignments(deleted, 'react'), 0)
  assert.equal(deleted.types.react.deleted, true)
  assert.deepEqual(deleted.accounts.viewer.repositories.one.assignments, ['tools'])
  assert.deepEqual(deleted.accounts.other.repositories.two.assignments, [])
})

test('merge keeps independent accounts and resolves equal timestamps toward removal', () => {
  const base = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  const first = setGithubRepositoryTypeAssignment(base, 'Viewer', repository('same', 'owner/old'), 'react', true, at(2))
  const secondAccount = setGithubRepositoryTypeAssignment(base, 'Other', repository('other'), 'react', true, at(3))
  const mergedAccounts = mergeGithubRepositoryTypeStates(first, secondAccount)
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(mergedAccounts, 'viewer', 'same'), ['react'])
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(mergedAccounts, 'other', 'other'), ['react'])

  const deselected = setGithubRepositoryTypeAssignment(first, 'Viewer', repository('same', 'owner/new'), 'react', false, at(2))
  const deleted = deleteGithubRepositoryType(base, 'react', at(1))
  const conflict = mergeGithubRepositoryTypeStates(first, deselected)
  const deletedConflict = mergeGithubRepositoryTypeStates(base, deleted)
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(conflict, 'viewer', 'same'), [])
  assert.equal(conflict.accounts.viewer.repositories.same.nameWithOwner, 'owner/new')
  assert.equal(deletedConflict.types.react.deleted, true)

  const emojiOn = setGithubRepositoryTypeEmojiEnabled(base, true, at(4))
  const emojiOff = setGithubRepositoryTypeEmojiEnabled(emojiOn, false, at(4))
  assert.equal(mergeGithubRepositoryTypeStates(emojiOn, emojiOff).emojiEnabled.value, false)
})

test('repository assignments use compact arrays and newer repository state wins as a whole', () => {
  let base = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  base = addGithubRepositoryType(base, 'Tools', at(2))
  const older = setGithubRepositoryTypeAssignment(base, 'Viewer', repository('same'), 'react', true, at(3))
  const newer = setGithubRepositoryTypeAssignment(base, 'Viewer', repository('same'), 'tools', true, at(4))
  const merged = mergeGithubRepositoryTypeStates(older, newer)

  assert.deepEqual(merged.accounts.viewer.repositories.same.assignments, ['tools'])
  assert.equal(merged.accounts.viewer.repositories.same.updatedAt, at(4).toISOString())
  assert.equal(typeof merged.accounts.viewer.repositories.same.assignments[0], 'string')
})

test('legacy per-assignment timestamps migrate to a compact repository array', () => {
  const migrated = parseGithubRepositoryTypeState({
    schemaVersion: 1,
    updatedAt: at(4).toISOString(),
    emojiEnabled: { value: false, updatedAt: at(1).toISOString() },
    types: {
      react: {
        name: 'React',
        createdAt: at(1).toISOString(),
        updatedAt: at(1).toISOString(),
        deleted: false,
      },
    },
    accounts: {
      viewer: {
        repositories: {
          same: {
            nameWithOwner: 'owner/same',
            updatedAt: at(2).toISOString(),
            assignments: {
              react: { selected: true, updatedAt: at(3).toISOString() },
              removed: { selected: false, updatedAt: at(4).toISOString() },
            },
          },
        },
      },
    },
  })

  assert.equal(migrated.schemaVersion, 2)
  assert.deepEqual(migrated.accounts.viewer.repositories.same.assignments, ['react'])
  assert.equal(migrated.accounts.viewer.repositories.same.updatedAt, at(4).toISOString())
})

test('loading the legacy local key writes the compact v2 key', async () => {
  const legacy = {
    schemaVersion: 1,
    updatedAt: at(1).toISOString(),
    emojiEnabled: { value: false, updatedAt: at(1).toISOString() },
    types: {},
    accounts: {},
  }
  const writes: Record<string, unknown>[] = []
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: {
      storage: {
        local: {
          get: async () => ({ 'mytab.githubRepositoryTypes.v1': legacy }),
          set: async (value: Record<string, unknown>) => {
            writes.push(value)
          },
        },
      },
    },
  })

  try {
    const loaded = await loadGithubRepositoryTypeState()
    assert.equal(loaded.schemaVersion, 2)
    assert.equal(writes.length, 1)
    assert.equal(
      (writes[0]['mytab.githubRepositoryTypes.v2'] as { schemaVersion: number }).schemaVersion,
      2,
    )
  } finally {
    if (originalChrome) {
      Object.defineProperty(globalThis, 'chrome', originalChrome)
    } else {
      Reflect.deleteProperty(globalThis, 'chrome')
    }
  }
})

test('repository assignments survive a rename because they are keyed by repository id', () => {
  let state = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  state = setGithubRepositoryTypeAssignment(state, 'Viewer', repository('stable-id', 'owner/old'), 'react', true, at(2))
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(state, 'viewer', 'stable-id'), ['react'])
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(state, 'viewer', 'missing-id'), [])
})

test('import refreshes conflict timestamps and overrides matching data while keeping unique data', () => {
  let current = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(4))
  current = addGithubRepositoryType(current, 'Local', at(5))
  current = setGithubRepositoryTypeAssignment(current, 'Viewer', repository('same'), 'local', true, at(6))

  let imported = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  imported = addGithubRepositoryType(imported, 'Tools', at(2))
  imported = setGithubRepositoryTypeAssignment(imported, 'Viewer', repository('same'), 'react', true, at(2))
  imported = setGithubRepositoryTypeEmojiEnabled(imported, true, at(3))

  const importTime = at(10)
  const prepared = prepareGithubRepositoryTypeImport(imported, importTime)
  assert.equal(prepared.updatedAt, importTime.toISOString())
  assert.equal(prepared.emojiEnabled.updatedAt, importTime.toISOString())
  assert.ok(Object.values(prepared.types).every((type) => type.updatedAt === importTime.toISOString()))
  assert.ok(Object.values(prepared.accounts.viewer.repositories)
    .every((item) => item.updatedAt === importTime.toISOString()))

  const merged = mergeGithubRepositoryTypeStates(current, prepared)
  assert.deepEqual(getActiveGithubRepositoryTypes(merged).map((type) => type.key), ['local', 'react', 'tools'])
  assert.deepEqual(getSelectedGithubRepositoryTypeKeys(merged, 'viewer', 'same'), ['react'])
  assert.equal(merged.emojiEnabled.value, true)
})

test('repository type summary counts active types, accounts, assigned repositories, and assignments', () => {
  let state = addGithubRepositoryType(emptyGithubRepositoryTypeState(), 'React', at(1))
  state = addGithubRepositoryType(state, 'Tools', at(2))
  state = setGithubRepositoryTypeAssignment(state, 'Viewer', repository('one'), 'react', true, at(3))
  state = setGithubRepositoryTypeAssignment(state, 'Viewer', repository('one'), 'tools', true, at(4))
  state = setGithubRepositoryTypeAssignment(state, 'Other', repository('two'), 'react', true, at(5))

  assert.deepEqual(summarizeGithubRepositoryTypes(state), {
    activeTypeCount: 2,
    accountCount: 2,
    repositoryCount: 2,
    assignmentCount: 3,
  })
})
