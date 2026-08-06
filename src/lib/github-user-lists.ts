import type { GithubUserList } from './github'

const SNAPSHOT_STORAGE_KEY = 'mytab.githubUserLists.v1'
const PREFERENCES_STORAGE_KEY = 'mytab.githubRepositoryTypePreferences.v1'
const CLEANUP_STORAGE_KEY = 'mytab.githubUserListsMigration.v1'
const SCHEMA_VERSION = 1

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

export function emptyGithubUserListSnapshot(login = ''): GithubUserListSnapshot {
  return {
    schemaVersion: SCHEMA_VERSION,
    login,
    fetchedAt: 0,
    lists: {},
    repositoryListIds: {},
  }
}

export async function loadGithubUserListSnapshot() {
  if (!hasChromeStorage()) {
    return null
  }
  try {
    const stored = (await chrome.storage.local.get(SNAPSHOT_STORAGE_KEY))[SNAPSHOT_STORAGE_KEY]
    return parseGithubUserListSnapshot(stored)
  } catch {
    return null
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

export async function saveGithubRepositoryTypePreferences(preferences: GithubRepositoryTypePreferences) {
  if (!hasChromeStorage()) {
    return
  }
  await chrome.storage.local.set({ [PREFERENCES_STORAGE_KEY]: preferences })
}

export function getActiveGithubRepositoryTypes(snapshot: GithubUserListSnapshot) {
  return Object.values(snapshot.lists)
    .map((list) => ({ key: list.id, ...list }))
    .sort((left, right) => left.name.localeCompare(right.name, 'en', { sensitivity: 'base' }))
}

export function getSelectedGithubRepositoryTypeKeys(
  snapshot: GithubUserListSnapshot,
  _login: string,
  repositoryId: string,
) {
  return snapshot.repositoryListIds[repositoryId] ?? []
}

export function countGithubRepositoryTypeAssignments(snapshot: GithubUserListSnapshot, listId: string) {
  return Object.values(snapshot.repositoryListIds).filter((listIds) => listIds.includes(listId)).length
}

export function isGithubUserListSnapshotFresh(
  snapshot: GithubUserListSnapshot,
  login: string,
  now = Date.now(),
  maximumAge = 60_000,
) {
  return snapshot.login.toLowerCase() === login.trim().toLowerCase()
    && snapshot.fetchedAt > 0
    && now - snapshot.fetchedAt <= maximumAge
}

export function addGithubUserListToSnapshot(
  snapshot: GithubUserListSnapshot,
  list: GithubUserList,
) {
  return {
    ...snapshot,
    lists: { ...snapshot.lists, [list.id]: list },
  }
}

export function removeGithubUserListFromSnapshot(
  snapshot: GithubUserListSnapshot,
  listId: string,
) {
  const lists = { ...snapshot.lists }
  delete lists[listId]
  const repositoryListIds = Object.fromEntries(
    Object.entries(snapshot.repositoryListIds)
      .map(([repositoryId, listIds]) => [repositoryId, listIds.filter((id) => id !== listId)] as const)
      .filter(([, listIds]) => listIds.length > 0),
  )
  return { ...snapshot, lists, repositoryListIds }
}

export function setGithubRepositoryListsInSnapshot(
  snapshot: GithubUserListSnapshot,
  repositoryId: string,
  lists: GithubUserList[],
) {
  const nextLists = { ...snapshot.lists }
  lists.forEach((list) => {
    nextLists[list.id] = list
  })
  const repositoryListIds = { ...snapshot.repositoryListIds }
  const listIds = lists.map((list) => list.id).sort()
  if (listIds.length > 0) {
    repositoryListIds[repositoryId] = listIds
  } else {
    delete repositoryListIds[repositoryId]
  }
  return { ...snapshot, lists: nextLists, repositoryListIds }
}

export async function clearLegacyGithubRepositoryTypeStorage() {
  if (!hasChromeStorage()) {
    return
  }
  await chrome.storage.local.remove([
    'mytab.githubRepositoryTypes.v1',
    'mytab.githubRepositoryTypes.v2',
  ])
}

export async function loadGithubUserListCleanupPending() {
  if (!hasChromeStorage()) {
    return false
  }
  const stored = (await chrome.storage.local.get(CLEANUP_STORAGE_KEY))[CLEANUP_STORAGE_KEY]
  return isRecord(stored) && stored.s3CleanupPending === true
}

export async function loadGithubUserListMigrationComplete() {
  if (!hasChromeStorage()) {
    return false
  }
  const stored = (await chrome.storage.local.get(CLEANUP_STORAGE_KEY))[CLEANUP_STORAGE_KEY]
  return isRecord(stored) && stored.completed === true
}

export async function saveGithubUserListCleanupPending(pending: boolean) {
  if (!hasChromeStorage()) {
    return
  }
  await chrome.storage.local.set({
    [CLEANUP_STORAGE_KEY]: {
      schemaVersion: SCHEMA_VERSION,
      completed: true,
      s3CleanupPending: pending,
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
