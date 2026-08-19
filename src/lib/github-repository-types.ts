import type { GithubRepository } from './github'

const STORAGE_KEY = 'mytab.githubRepositoryTypes.v2'
const LEGACY_STORAGE_KEY = 'mytab.githubRepositoryTypes.v1'
const SCHEMA_VERSION = 2
const EPOCH = new Date(0).toISOString()

export type GithubRepositoryTypeDefinition = {
  name: string
  createdAt: string
  updatedAt: string
  deleted: boolean
}

export type GithubRepositoryTypeState = {
  schemaVersion: 2
  updatedAt: string
  emojiEnabled: {
    value: boolean
    updatedAt: string
  }
  types: Record<string, GithubRepositoryTypeDefinition>
  accounts: Record<string, {
    repositories: Record<string, {
      nameWithOwner: string
      updatedAt: string
      assignments: string[]
    }>
  }>
}

export type GithubRepositoryTypeSummary = {
  activeTypeCount: number
  accountCount: number
  repositoryCount: number
  assignmentCount: number
}

export function emptyGithubRepositoryTypeState(): GithubRepositoryTypeState {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: EPOCH,
    emojiEnabled: { value: false, updatedAt: EPOCH },
    types: {},
    accounts: {},
  }
}

export async function loadGithubRepositoryTypeState() {
  if (!hasChromeStorage()) {
    return emptyGithubRepositoryTypeState()
  }
  try {
    const stored = await chrome.storage.local.get([STORAGE_KEY, LEGACY_STORAGE_KEY])
    const current = stored[STORAGE_KEY]
    const parsed = parseGithubRepositoryTypeState(current ?? stored[LEGACY_STORAGE_KEY])
    if (current === undefined && stored[LEGACY_STORAGE_KEY] !== undefined) {
      await chrome.storage.local.set({ [STORAGE_KEY]: parsed })
    }
    return parsed
  } catch {
    return emptyGithubRepositoryTypeState()
  }
}

export async function saveGithubRepositoryTypeState(state: GithubRepositoryTypeState) {
  if (!hasChromeStorage()) {
    return
  }
  await chrome.storage.local.set({ [STORAGE_KEY]: state })
}

export function normalizeGithubRepositoryTypeName(name: string) {
  return name.trim().normalize('NFKC').toLowerCase()
}

export function getActiveGithubRepositoryTypes(state: GithubRepositoryTypeState) {
  return Object.entries(state.types)
    .filter(([, type]) => !type.deleted)
    .map(([key, type]) => ({ key, ...type }))
    .sort((left, right) => left.key.localeCompare(right.key))
}

export function addGithubRepositoryType(
  state: GithubRepositoryTypeState,
  name: string,
  now = new Date(),
) {
  const displayName = name.trim().normalize('NFKC')
  const key = normalizeGithubRepositoryTypeName(displayName)
  if (!key) {
    throw new Error('请输入仓库类型名称')
  }
  if (state.types[key] && !state.types[key].deleted) {
    throw new Error('仓库类型已存在')
  }

  const timestamp = now.toISOString()
  const next = cloneState(state)
  next.types[key] = {
    name: displayName,
    createdAt: timestamp,
    updatedAt: timestamp,
    deleted: false,
  }
  next.updatedAt = latestTimestamp(next.updatedAt, timestamp)
  return orderedState(next)
}

export function deleteGithubRepositoryType(
  state: GithubRepositoryTypeState,
  typeKey: string,
  now = new Date(),
) {
  const currentType = state.types[typeKey]
  if (!currentType || currentType.deleted) {
    return state
  }

  const timestamp = now.toISOString()
  const next = cloneState(state)
  next.types[typeKey] = { ...currentType, deleted: true, updatedAt: timestamp }
  Object.values(next.accounts).forEach((account) => {
    Object.values(account.repositories).forEach((repository) => {
      if (repository.assignments.includes(typeKey)) {
        repository.assignments = repository.assignments.filter((assignment) => assignment !== typeKey)
        repository.updatedAt = timestamp
      }
    })
  })
  next.updatedAt = latestTimestamp(next.updatedAt, timestamp)
  return orderedState(next)
}

export function setGithubRepositoryTypeEmojiEnabled(
  state: GithubRepositoryTypeState,
  value: boolean,
  now = new Date(),
) {
  if (state.emojiEnabled.value === value) {
    return state
  }
  const timestamp = now.toISOString()
  const next = cloneState(state)
  next.emojiEnabled = { value, updatedAt: timestamp }
  next.updatedAt = latestTimestamp(next.updatedAt, timestamp)
  return orderedState(next)
}

export function setGithubRepositoryTypeAssignment(
  state: GithubRepositoryTypeState,
  login: string,
  repository: Pick<GithubRepository, 'id' | 'nameWithOwner'>,
  typeKey: string,
  selected: boolean,
  now = new Date(),
) {
  if (!state.types[typeKey] || state.types[typeKey].deleted) {
    throw new Error('仓库类型不存在')
  }
  const accountKey = normalizeLogin(login)
  if (!accountKey || !repository.id) {
    return state
  }

  const currentAssignments = state.accounts[accountKey]?.repositories[repository.id]?.assignments ?? []
  if (currentAssignments.includes(typeKey) === selected) {
    return state
  }

  const timestamp = now.toISOString()
  const next = cloneState(state)
  const account = next.accounts[accountKey] ?? { repositories: {} }
  next.accounts[accountKey] = account
  const repositoryState = account.repositories[repository.id] ?? {
    nameWithOwner: repository.nameWithOwner,
    updatedAt: timestamp,
    assignments: [],
  }
  account.repositories[repository.id] = repositoryState
  repositoryState.nameWithOwner = repository.nameWithOwner
  repositoryState.updatedAt = timestamp
  repositoryState.assignments = selected
    ? [...repositoryState.assignments, typeKey]
    : repositoryState.assignments.filter((assignment) => assignment !== typeKey)
  next.updatedAt = latestTimestamp(next.updatedAt, timestamp)
  return orderedState(next)
}

export function getSelectedGithubRepositoryTypeKeys(
  state: GithubRepositoryTypeState,
  login: string,
  repositoryId: string,
) {
  const assignments = state.accounts[normalizeLogin(login)]?.repositories[repositoryId]?.assignments ?? []
  return getActiveGithubRepositoryTypes(state)
    .filter((type) => assignments.includes(type.key))
    .map((type) => type.key)
}

export function countGithubRepositoryTypeAssignments(state: GithubRepositoryTypeState, typeKey: string) {
  return Object.values(state.accounts).reduce(
    (total, account) => total + Object.values(account.repositories).filter(
      (repository) => repository.assignments.includes(typeKey),
    ).length,
    0,
  )
}

export function prepareGithubRepositoryTypeImport(input: unknown, now = new Date()) {
  const state = parseGithubRepositoryTypeState(input)
  const timestamp = now.toISOString()
  state.updatedAt = timestamp
  state.emojiEnabled.updatedAt = timestamp
  Object.values(state.types).forEach((type) => {
    type.updatedAt = timestamp
  })
  Object.values(state.accounts).forEach((account) => {
    Object.values(account.repositories).forEach((repository) => {
      repository.updatedAt = timestamp
    })
  })
  return orderedState(state)
}

export function summarizeGithubRepositoryTypes(
  state: GithubRepositoryTypeState,
): GithubRepositoryTypeSummary {
  let repositoryCount = 0
  let assignmentCount = 0
  Object.values(state.accounts).forEach((account) => {
    Object.values(account.repositories).forEach((repository) => {
      if (repository.assignments.length > 0) {
        repositoryCount += 1
        assignmentCount += repository.assignments.length
      }
    })
  })
  return {
    activeTypeCount: getActiveGithubRepositoryTypes(state).length,
    accountCount: Object.keys(state.accounts).length,
    repositoryCount,
    assignmentCount,
  }
}

export function mergeGithubRepositoryTypeStates(
  first: GithubRepositoryTypeState,
  second: GithubRepositoryTypeState,
) {
  const merged = emptyGithubRepositoryTypeState()
  merged.updatedAt = latestTimestamp(first.updatedAt, second.updatedAt)
  merged.emojiEnabled = pickTimedBoolean(first.emojiEnabled, second.emojiEnabled, 'value')

  new Set([...Object.keys(first.types), ...Object.keys(second.types)]).forEach((key) => {
    const firstType = first.types[key]
    const secondType = second.types[key]
    if (!firstType) {
      merged.types[key] = { ...secondType }
    } else if (!secondType) {
      merged.types[key] = { ...firstType }
    } else {
      const chosen = pickLatest(firstType, secondType, (value) => value.deleted)
      merged.types[key] = {
        ...chosen,
        createdAt: firstType.createdAt < secondType.createdAt ? firstType.createdAt : secondType.createdAt,
      }
    }
  })

  new Set([...Object.keys(first.accounts), ...Object.keys(second.accounts)]).forEach((login) => {
    const firstAccount = first.accounts[login]
    const secondAccount = second.accounts[login]
    const repositories: GithubRepositoryTypeState['accounts'][string]['repositories'] = {}
    new Set([
      ...Object.keys(firstAccount?.repositories ?? {}),
      ...Object.keys(secondAccount?.repositories ?? {}),
    ]).forEach((repositoryId) => {
      const firstRepository = firstAccount?.repositories[repositoryId]
      const secondRepository = secondAccount?.repositories[repositoryId]
      if (!firstRepository) {
        repositories[repositoryId] = cloneRepository(secondRepository)
        return
      }
      if (!secondRepository) {
        repositories[repositoryId] = cloneRepository(firstRepository)
        return
      }

      if (firstRepository.updatedAt !== secondRepository.updatedAt) {
        repositories[repositoryId] = cloneRepository(
          firstRepository.updatedAt > secondRepository.updatedAt ? firstRepository : secondRepository,
        )
        return
      }

      const secondAssignments = new Set(secondRepository.assignments)
      repositories[repositoryId] = {
        nameWithOwner: secondRepository.nameWithOwner,
        updatedAt: firstRepository.updatedAt,
        assignments: firstRepository.assignments.filter((typeKey) => secondAssignments.has(typeKey)),
      }
    })
    merged.accounts[login] = { repositories }
  })

  return orderedState(merged)
}

export function parseGithubRepositoryTypeState(input: unknown): GithubRepositoryTypeState {
  if (
    !isRecord(input)
    || (input.schemaVersion !== 1 && input.schemaVersion !== SCHEMA_VERSION)
    || !isIsoDate(input.updatedAt)
  ) {
    throw new Error('仓库类型数据格式无效')
  }
  const sourceSchemaVersion = input.schemaVersion
  if (!isRecord(input.emojiEnabled) || typeof input.emojiEnabled.value !== 'boolean' || !isIsoDate(input.emojiEnabled.updatedAt)) {
    throw new Error('仓库类型数据格式无效')
  }
  if (!isRecord(input.types) || !isRecord(input.accounts)) {
    throw new Error('仓库类型数据格式无效')
  }

  const state = emptyGithubRepositoryTypeState()
  state.updatedAt = input.updatedAt
  state.emojiEnabled = { value: input.emojiEnabled.value, updatedAt: input.emojiEnabled.updatedAt }
  Object.entries(input.types).forEach(([key, value]) => {
    if (
      !key || !isRecord(value) || typeof value.name !== 'string'
      || normalizeGithubRepositoryTypeName(value.name) !== key
      || !isIsoDate(value.createdAt) || !isIsoDate(value.updatedAt) || typeof value.deleted !== 'boolean'
    ) {
      throw new Error('仓库类型数据格式无效')
    }
    state.types[key] = {
      name: value.name,
      createdAt: value.createdAt,
      updatedAt: value.updatedAt,
      deleted: value.deleted,
    }
  })

  Object.entries(input.accounts).forEach(([login, accountValue]) => {
    if (!login || !isRecord(accountValue) || !isRecord(accountValue.repositories)) {
      throw new Error('仓库类型数据格式无效')
    }
    const repositories: GithubRepositoryTypeState['accounts'][string]['repositories'] = {}
    Object.entries(accountValue.repositories).forEach(([repositoryId, repositoryValue]) => {
      if (
        !repositoryId || !isRecord(repositoryValue) || typeof repositoryValue.nameWithOwner !== 'string'
        || !isIsoDate(repositoryValue.updatedAt)
      ) {
        throw new Error('仓库类型数据格式无效')
      }

      let updatedAt = repositoryValue.updatedAt
      let assignments: string[]
      if (sourceSchemaVersion === SCHEMA_VERSION) {
        if (
          !Array.isArray(repositoryValue.assignments)
          || repositoryValue.assignments.some((typeKey) => typeof typeKey !== 'string' || !typeKey)
          || new Set(repositoryValue.assignments).size !== repositoryValue.assignments.length
        ) {
          throw new Error('仓库类型数据格式无效')
        }
        assignments = [...repositoryValue.assignments]
      } else {
        if (!isRecord(repositoryValue.assignments)) {
          throw new Error('仓库类型数据格式无效')
        }
        assignments = []
        Object.entries(repositoryValue.assignments).forEach(([typeKey, assignmentValue]) => {
          if (
            !typeKey || !isRecord(assignmentValue)
            || typeof assignmentValue.selected !== 'boolean'
            || !isIsoDate(assignmentValue.updatedAt)
          ) {
            throw new Error('仓库类型数据格式无效')
          }
          updatedAt = latestTimestamp(updatedAt, assignmentValue.updatedAt)
          if (assignmentValue.selected) {
            assignments.push(typeKey)
          }
        })
      }
      repositories[repositoryId] = {
        nameWithOwner: repositoryValue.nameWithOwner,
        updatedAt,
        assignments,
      }
    })
    state.accounts[login] = { repositories }
  })
  return orderedState(state)
}

function cloneState(state: GithubRepositoryTypeState) {
  return mergeGithubRepositoryTypeStates(emptyGithubRepositoryTypeState(), state)
}

function cloneRepository(repository: GithubRepositoryTypeState['accounts'][string]['repositories'][string]) {
  return {
    nameWithOwner: repository.nameWithOwner,
    updatedAt: repository.updatedAt,
    assignments: [...repository.assignments],
  }
}

function orderedState(state: GithubRepositoryTypeState) {
  state.types = Object.fromEntries(Object.entries(state.types).sort(([left], [right]) => left.localeCompare(right)))
  state.accounts = Object.fromEntries(Object.entries(state.accounts).sort(([left], [right]) => left.localeCompare(right)))
  Object.values(state.accounts).forEach((account) => {
    account.repositories = Object.fromEntries(Object.entries(account.repositories).sort(([left], [right]) => left.localeCompare(right)))
    Object.values(account.repositories).forEach((repository) => {
      repository.assignments = [...new Set(repository.assignments)]
        .filter((typeKey) => state.types[typeKey] && !state.types[typeKey].deleted)
        .sort((left, right) => left.localeCompare(right))
    })
  })
  return state
}

function pickTimedBoolean<T extends { updatedAt: string }>(first: T, second: T, key: keyof T) {
  return pickLatest(first, second, (value) => value[key] === false)
}

function pickLatest<T extends { updatedAt: string }>(first: T, second: T, tieWins: (value: T) => boolean) {
  if (first.updatedAt !== second.updatedAt) {
    return { ...(first.updatedAt > second.updatedAt ? first : second) }
  }
  if (tieWins(second) !== tieWins(first)) {
    return { ...(tieWins(second) ? second : first) }
  }
  return { ...second }
}

function latestTimestamp(first: string, second: string) {
  return first > second ? first : second
}

function normalizeLogin(login: string) {
  return login.trim().toLowerCase()
}

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && !!chrome.storage?.local
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
