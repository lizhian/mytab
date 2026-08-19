import type { GithubRepository, GithubUserList } from './github'
import {
  addGithubRepositoryType,
  getActiveGithubRepositoryTypes,
  normalizeGithubRepositoryTypeName,
  setGithubRepositoryTypeAssignment,
  setGithubRepositoryTypeEmojiEnabled,
  type GithubRepositoryTypeState,
} from './github-repository-types.ts'

const SNAPSHOT_STORAGE_KEY = 'mytab.githubUserLists.v1'
const PREFERENCES_STORAGE_KEY = 'mytab.githubRepositoryTypePreferences.v1'
const REVERSE_MIGRATION_STORAGE_KEY = 'mytab.githubUserListsReverseMigration.v1'
const SCHEMA_VERSION = 1
export const GITHUB_USER_LIST_LIMIT = 32

export type GithubUserListSnapshot = {
  schemaVersion: 1
  login: string
  fetchedAt: number
  lists: Record<string, GithubUserList>
  repositoryListIds: Record<string, string[]>
}

export type GithubRepositoryTypePreferences = {
  schemaVersion: 1
  emojiEnabled: boolean
}

export type GithubUserListMirrorType = {
  typeKey: string
  name: string
  assignmentCount: number
}

export type GithubUserListMirrorPlan = {
  selectedTypes: GithubUserListMirrorType[]
  reusableListIdByTypeKey: Record<string, string>
  deleteListIds: string[]
  createTypes: GithubUserListMirrorType[]
  repositoryTypeKeys: Record<string, string[]>
}

export type GithubUserListMirrorOperations = {
  createList: (name: string) => Promise<{ list: GithubUserList; usedPublicFallback: boolean }>
  deleteList: (listId: string) => Promise<void>
  updateRepositoryLists: (repositoryId: string, listIds: string[]) => Promise<void>
}

export function emptyGithubUserListSnapshot(login = ''): GithubUserListSnapshot {
  return {
    schemaVersion: SCHEMA_VERSION,
    login,
    fetchedAt: 0,
    lists: {},
    repositoryListIds: {},
  }
}

export async function saveGithubUserListSnapshot(snapshot: GithubUserListSnapshot) {
  if (!hasChromeStorage()) {
    return
  }
  await chrome.storage.local.set({ [SNAPSHOT_STORAGE_KEY]: snapshot })
}

export async function clearGithubUserListSnapshot() {
  if (!hasChromeStorage()) {
    return
  }
  await chrome.storage.local.remove(SNAPSHOT_STORAGE_KEY)
}

export async function loadGithubRepositoryTypePreferences(): Promise<GithubRepositoryTypePreferences> {
  if (!hasChromeStorage()) {
    return { schemaVersion: SCHEMA_VERSION, emojiEnabled: false }
  }
  try {
    const stored = (await chrome.storage.local.get(PREFERENCES_STORAGE_KEY))[PREFERENCES_STORAGE_KEY]
    return isRecord(stored) && stored.schemaVersion === SCHEMA_VERSION && typeof stored.emojiEnabled === 'boolean'
      ? { schemaVersion: SCHEMA_VERSION, emojiEnabled: stored.emojiEnabled }
      : { schemaVersion: SCHEMA_VERSION, emojiEnabled: false }
  } catch {
    return { schemaVersion: SCHEMA_VERSION, emojiEnabled: false }
  }
}

export function buildGithubUserListMirrorPlan(
  state: GithubRepositoryTypeState,
  login: string,
  repositories: Pick<GithubRepository, 'id'>[],
  snapshot: GithubUserListSnapshot,
  limit = GITHUB_USER_LIST_LIMIT,
): GithubUserListMirrorPlan {
  const selectedTypes = selectGithubRepositoryTypesForLists(state, login, repositories, limit)
  const account = state.accounts[normalizeLogin(login)]
  const selectedTypeKeys = new Set(selectedTypes.map((type) => type.typeKey))
  const listsByName = new Map<string, GithubUserList[]>()
  Object.values(snapshot.lists).forEach((list) => {
    const key = normalizeGithubRepositoryTypeName(list.name)
    listsByName.set(key, [...(listsByName.get(key) ?? []), list])
  })
  listsByName.forEach((lists) => lists.sort((left, right) => left.id.localeCompare(right.id)))

  const reusableListIdByTypeKey: Record<string, string> = {}
  selectedTypes.forEach((type) => {
    const reusable = listsByName.get(type.typeKey)?.[0]
    if (reusable) {
      reusableListIdByTypeKey[type.typeKey] = reusable.id
    }
  })
  const reusableListIds = new Set(Object.values(reusableListIdByTypeKey))
  const deleteListIds = Object.keys(snapshot.lists)
    .filter((listId) => !reusableListIds.has(listId))
    .sort()
  const createTypes = selectedTypes.filter((type) => !reusableListIdByTypeKey[type.typeKey])
  const repositoryTypeKeys = Object.fromEntries(repositories.map((repository) => {
    const assignments = account?.repositories[repository.id]?.assignments ?? []
    return [repository.id, assignments.filter((typeKey) => selectedTypeKeys.has(typeKey)).sort()]
  }))

  return {
    selectedTypes,
    reusableListIdByTypeKey,
    deleteListIds,
    createTypes,
    repositoryTypeKeys,
  }
}

export function selectGithubRepositoryTypesForLists(
  state: GithubRepositoryTypeState,
  login: string,
  repositories: Pick<GithubRepository, 'id'>[],
  limit = GITHUB_USER_LIST_LIMIT,
) {
  const account = state.accounts[normalizeLogin(login)]
  const repositoryIds = new Set(repositories.map((repository) => repository.id))
  return getActiveGithubRepositoryTypes(state)
    .map((type) => ({
      typeKey: type.key,
      name: type.name,
      assignmentCount: Object.entries(account?.repositories ?? {}).filter(
        ([repositoryId, repository]) => repositoryIds.has(repositoryId)
          && repository.assignments.includes(type.key),
      ).length,
    }))
    .sort((left, right) => right.assignmentCount - left.assignmentCount
      || left.typeKey.localeCompare(right.typeKey))
    .slice(0, Math.max(0, limit))
}

export async function applyGithubUserListMirrorPlan(
  plan: GithubUserListMirrorPlan,
  snapshot: GithubUserListSnapshot,
  repositories: Pick<GithubRepository, 'id'>[],
  operations: GithubUserListMirrorOperations,
) {
  await runWithConcurrency(plan.deleteListIds, 3, operations.deleteList)

  const listIdByTypeKey = new Map(Object.entries(plan.reusableListIdByTypeKey))
  let publicFallbackCount = 0
  for (const type of plan.createTypes) {
    const created = await operations.createList(type.name)
    listIdByTypeKey.set(type.typeKey, created.list.id)
    publicFallbackCount += Number(created.usedPublicFallback)
  }

  const deletedListIds = new Set(plan.deleteListIds)
  let updatedRepositoryCount = 0
  await runWithConcurrency(repositories, 3, async (repository) => {
    const desiredListIds = (plan.repositoryTypeKeys[repository.id] ?? [])
      .flatMap((typeKey) => {
        const listId = listIdByTypeKey.get(typeKey)
        return listId ? [listId] : []
      })
      .sort()
    const currentListIds = (snapshot.repositoryListIds[repository.id] ?? [])
      .filter((listId) => !deletedListIds.has(listId))
      .sort()
    if (sameStringArray(currentListIds, desiredListIds)) {
      return
    }
    await operations.updateRepositoryLists(repository.id, desiredListIds)
    updatedRepositoryCount += 1
  })

  return {
    createdListCount: plan.createTypes.length,
    deletedListCount: plan.deleteListIds.length,
    publicFallbackCount,
    updatedRepositoryCount,
  }
}

export function mergeGithubUserListsIntoRepositoryTypes(
  state: GithubRepositoryTypeState,
  snapshot: GithubUserListSnapshot,
  repositories: Pick<GithubRepository, 'id' | 'nameWithOwner'>[],
  emojiEnabled: boolean,
  now = new Date(),
) {
  let next = state
  const listsByKey = new Map<string, GithubUserList[]>()
  Object.values(snapshot.lists).forEach((list) => {
    const key = normalizeGithubRepositoryTypeName(list.name)
    if (key) {
      listsByKey.set(key, [...(listsByKey.get(key) ?? []), list])
    }
  })

  listsByKey.forEach((lists, key) => {
    if (!next.types[key] || next.types[key].deleted) {
      next = addGithubRepositoryType(next, lists[0].name, now)
    }
  })

  const repositoryById = new Map(repositories.map((repository) => [repository.id, repository]))
  Object.entries(snapshot.repositoryListIds).forEach(([repositoryId, listIds]) => {
    const repository = repositoryById.get(repositoryId)
    if (!repository) {
      return
    }
    const typeKeys = new Set(listIds.flatMap((listId) => {
      const list = snapshot.lists[listId]
      return list ? [normalizeGithubRepositoryTypeName(list.name)] : []
    }))
    typeKeys.forEach((typeKey) => {
      if (typeKey) {
        next = setGithubRepositoryTypeAssignment(
          next,
          snapshot.login,
          repository,
          typeKey,
          true,
          now,
        )
      }
    })
  })

  return setGithubRepositoryTypeEmojiEnabled(next, emojiEnabled, now)
}

export async function loadGithubUserListReverseMigrationComplete(login: string) {
  const accountKey = normalizeLogin(login)
  if (!accountKey || !hasChromeStorage()) {
    return false
  }
  const stored = (await chrome.storage.local.get(REVERSE_MIGRATION_STORAGE_KEY))[REVERSE_MIGRATION_STORAGE_KEY]
  return isRecord(stored)
    && stored.schemaVersion === SCHEMA_VERSION
    && Array.isArray(stored.importedLogins)
    && stored.importedLogins.includes(accountKey)
}

export async function saveGithubUserListReverseMigrationComplete(login: string) {
  const accountKey = normalizeLogin(login)
  if (!accountKey || !hasChromeStorage()) {
    return
  }
  const stored = (await chrome.storage.local.get(REVERSE_MIGRATION_STORAGE_KEY))[REVERSE_MIGRATION_STORAGE_KEY]
  const importedLogins = isRecord(stored) && Array.isArray(stored.importedLogins)
    ? stored.importedLogins.filter((value): value is string => typeof value === 'string')
    : []
  await chrome.storage.local.set({
    [REVERSE_MIGRATION_STORAGE_KEY]: {
      schemaVersion: SCHEMA_VERSION,
      importedLogins: [...new Set([...importedLogins, accountKey])].sort(),
    },
  })
}

export function parseGithubUserListSnapshot(input: unknown): GithubUserListSnapshot | null {
  if (
    !isRecord(input)
    || input.schemaVersion !== SCHEMA_VERSION
    || typeof input.login !== 'string'
    || typeof input.fetchedAt !== 'number'
    || !isRecord(input.lists)
    || !isRecord(input.repositoryListIds)
  ) {
    return null
  }

  const lists: Record<string, GithubUserList> = {}
  for (const [id, value] of Object.entries(input.lists)) {
    const list = parseGithubUserList(value)
    if (!list || list.id !== id) {
      return null
    }
    lists[id] = list
  }

  const repositoryListIds: Record<string, string[]> = {}
  for (const [repositoryId, value] of Object.entries(input.repositoryListIds)) {
    if (
      !repositoryId
      || !Array.isArray(value)
      || value.some((listId) => typeof listId !== 'string' || !lists[listId])
    ) {
      return null
    }
    repositoryListIds[repositoryId] = [...new Set(value)].sort()
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    login: input.login,
    fetchedAt: input.fetchedAt,
    lists,
    repositoryListIds,
  }
}

function parseGithubUserList(input: unknown): GithubUserList | null {
  if (
    !isRecord(input)
    || typeof input.id !== 'string'
    || typeof input.name !== 'string'
    || typeof input.isPrivate !== 'boolean'
    || typeof input.createdAt !== 'string'
    || typeof input.updatedAt !== 'string'
  ) {
    return null
  }
  return {
    id: input.id,
    name: input.name,
    description: typeof input.description === 'string' ? input.description : undefined,
    isPrivate: input.isPrivate,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  }
}

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && !!chrome.storage?.local
}

function normalizeLogin(login: string) {
  return login.trim().toLowerCase()
}

async function runWithConcurrency<T>(
  values: T[],
  concurrency: number,
  operation: (value: T) => Promise<void>,
) {
  let cursor = 0
  const worker = async () => {
    while (cursor < values.length) {
      const value = values[cursor]
      cursor += 1
      await operation(value)
    }
  }
  await Promise.all(Array.from(
    { length: Math.min(Math.max(1, concurrency), values.length) },
    () => worker(),
  ))
}

function sameStringArray(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
