import type { GithubRepository } from './github'

const GITHUB_STAR_HISTORY_STORAGE_KEY = 'mytab.githubStarHistory.v2'
const LEGACY_GITHUB_STAR_HISTORY_STORAGE_KEY = 'mytab.githubStarHistory.v1'
const GITHUB_STAR_HISTORY_SCHEMA_VERSION = 2
const STAR_HISTORY_RETENTION_MS = 24 * 60 * 60 * 1000

let starHistoryStorageQueue = Promise.resolve()

export type GithubStarSample = {
  starCount: number
  observedAt: string
}

export type GithubRepositoryStarHistory = {
  nameWithOwner: string
  samples: Record<string, GithubStarSample>
}

export type GithubStarHistory = {
  schemaVersion: 2
  updatedAt: string
  accounts: Record<string, {
    repositories: Record<string, GithubRepositoryStarHistory>
  }>
}

export function emptyGithubStarHistory(): GithubStarHistory {
  return {
    schemaVersion: GITHUB_STAR_HISTORY_SCHEMA_VERSION,
    updatedAt: new Date(0).toISOString(),
    accounts: {},
  }
}

export async function loadGithubStarHistory(now = new Date()): Promise<GithubStarHistory> {
  if (!hasChromeStorage()) {
    return emptyGithubStarHistory()
  }

  try {
    return await withStarHistoryStorageLock(async () => {
      const { current, legacy } = await readStarHistoryStorage()
      const parsedCurrent = parseStoredStarHistory(current)
      const parsed = parsedCurrent ?? parseStoredStarHistory(legacy)
      if (!parsed) {
        return emptyGithubStarHistory()
      }

      const pruned = pruneGithubStarHistory(parsed, now)
      try {
        if (!parsedCurrent || JSON.stringify(parsed) !== JSON.stringify(pruned)) {
          await chrome.storage.local.set({ [GITHUB_STAR_HISTORY_STORAGE_KEY]: pruned })
        }
        if (legacy !== undefined) {
          await chrome.storage.local.remove?.(LEGACY_GITHUB_STAR_HISTORY_STORAGE_KEY)
        }
      } catch {
        // Keep valid history available if migration or cleanup fails.
      }
      return pruned
    })
  } catch {
    return emptyGithubStarHistory()
  }
}

export async function saveGithubStarHistory(
  history: GithubStarHistory,
  now = new Date(),
): Promise<GithubStarHistory> {
  if (!hasChromeStorage()) {
    return pruneGithubStarHistory(history, now)
  }

  return withStarHistoryStorageLock(async () => {
    const { current, legacy } = await readStarHistoryStorage()
    const existing = parseStoredStarHistory(current) ?? parseStoredStarHistory(legacy) ?? emptyGithubStarHistory()
    const merged = mergeGithubStarHistories(existing, history, now)
    await chrome.storage.local.set({ [GITHUB_STAR_HISTORY_STORAGE_KEY]: merged })
    if (legacy !== undefined) {
      try {
        await chrome.storage.local.remove?.(LEGACY_GITHUB_STAR_HISTORY_STORAGE_KEY)
      } catch {
        // The v2 write has already succeeded.
      }
    }
    return merged
  })
}

function withStarHistoryStorageLock<T>(operation: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks
  if (locks?.request) {
    return locks.request('mytab.githubStarHistory', operation)
  }

  // shortcut: the queue only serializes this context, use Web Locks for cross-context writes.
  const result = starHistoryStorageQueue.then(operation)
  starHistoryStorageQueue = result.then(() => undefined, () => undefined)
  return result
}

async function readStarHistoryStorage() {
  const stored = await chrome.storage.local.get([
    GITHUB_STAR_HISTORY_STORAGE_KEY,
    LEGACY_GITHUB_STAR_HISTORY_STORAGE_KEY,
  ])
  return {
    current: stored[GITHUB_STAR_HISTORY_STORAGE_KEY],
    legacy: stored[LEGACY_GITHUB_STAR_HISTORY_STORAGE_KEY],
  }
}

function shouldReplaceSample(
  current: GithubStarSample | undefined,
  candidateObservedAt: string,
  nowMs: number,
) {
  if (!current) {
    return true
  }
  const currentIsFuture = Date.parse(current.observedAt) > nowMs
  const candidateIsFuture = Date.parse(candidateObservedAt) > nowMs
  if (currentIsFuture !== candidateIsFuture) {
    return !candidateIsFuture
  }
  return candidateObservedAt > current.observedAt
}

function parseStoredStarHistory(input: unknown) {
  if (input === undefined) {
    return undefined
  }

  try {
    return parseGithubStarHistory(input)
  } catch {
    return undefined
  }
}

export function recordGithubStarCounts(
  history: GithubStarHistory,
  login: string,
  repositories: GithubRepository[],
  observedAt = new Date(),
  now?: Date,
) {
  const next = cloneGithubStarHistory(history)
  const normalizedLogin = login.trim()
  const observedAtIso = observedAt.toISOString()
  const hour = toUtcHourKey(observedAt)
  const pruneReference = now ?? observedAt

  if (!normalizedLogin) {
    return pruneGithubStarHistory(next, pruneReference)
  }

  const account = getOwnEntry(next.accounts, normalizedLogin) ?? { repositories: {} }
  setOwnEntry(next.accounts, normalizedLogin, account)

  repositories.forEach((repository) => {
    if (!isNonNegativeInteger(repository.stargazerCount)) {
      return
    }

    const repositoryHistory = getOwnEntry(account.repositories, repository.id) ?? {
      nameWithOwner: repository.nameWithOwner,
      samples: {},
    }
    const currentSample = getOwnEntry(repositoryHistory.samples, hour)

    repositoryHistory.nameWithOwner = repository.nameWithOwner
    const shouldReplace = now
      ? shouldReplaceSample(currentSample, observedAtIso, now.getTime())
      : !currentSample || observedAtIso > currentSample.observedAt
    if (shouldReplace) {
      setOwnEntry(repositoryHistory.samples, hour, {
        starCount: repository.stargazerCount,
        observedAt: observedAtIso,
      })
    }
    setOwnEntry(account.repositories, repository.id, repositoryHistory)
  })

  if (observedAtIso > next.updatedAt) {
    next.updatedAt = observedAtIso
  }

  return pruneGithubStarHistory(next, pruneReference)
}

export function mergeGithubStarHistories(
  first: GithubStarHistory,
  second: GithubStarHistory,
  now = new Date(),
) {
  const merged = cloneGithubStarHistory(first)
  const nowMs = now.getTime()

  Object.entries(second.accounts).forEach(([login, secondAccount]) => {
    const account = getOwnEntry(merged.accounts, login) ?? { repositories: {} }
    setOwnEntry(merged.accounts, login, account)

    Object.entries(secondAccount.repositories).forEach(([repositoryId, secondRepository]) => {
      const firstRepository = getOwnEntry(account.repositories, repositoryId)
      if (!firstRepository) {
        setOwnEntry(account.repositories, repositoryId, cloneRepositoryHistory(secondRepository))
        return
      }

      const firstLatestObservedAt = latestObservedAt(firstRepository)
      const secondLatestObservedAt = latestObservedAt(secondRepository)
      Object.entries(secondRepository.samples).forEach(([hour, secondSample]) => {
        const firstSample = getOwnEntry(firstRepository.samples, hour)
        if (shouldReplaceSample(firstSample, secondSample.observedAt, nowMs)) {
          setOwnEntry(firstRepository.samples, hour, { ...secondSample })
        }
      })

      if (secondLatestObservedAt > firstLatestObservedAt) {
        firstRepository.nameWithOwner = secondRepository.nameWithOwner
      }
    })
  })

  merged.updatedAt = first.updatedAt > second.updatedAt ? first.updatedAt : second.updatedAt
  return pruneGithubStarHistory(merged, now)
}

export function pruneGithubStarHistory(history: GithubStarHistory, now = new Date()) {
  const next = cloneGithubStarHistory(history)
  const cutoff = now.getTime() - STAR_HISTORY_RETENTION_MS

  Object.entries(next.accounts).forEach(([login, account]) => {
    Object.entries(account.repositories).forEach(([repositoryId, repository]) => {
      Object.entries(repository.samples).forEach(([hour, sample]) => {
        if (Date.parse(sample.observedAt) < cutoff) {
          delete repository.samples[hour]
        }
      })

      if (Object.keys(repository.samples).length === 0) {
        delete account.repositories[repositoryId]
      }
    })

    if (Object.keys(account.repositories).length === 0) {
      delete next.accounts[login]
    }
  })

  return next
}

export function getGithubRepositoryStarSamples(
  history: GithubStarHistory,
  login: string,
  repositoryId: string,
) {
  const account = getOwnEntry(history.accounts, login)
  const repository = account && getOwnEntry(account.repositories, repositoryId)
  const samples = repository?.samples ?? {}
  return Object.entries(samples)
    .map(([hour, sample]) => ({ hour, ...sample }))
    .sort((first, second) => first.hour.localeCompare(second.hour))
}

export function calculateTwentyFourHourStarChange(samples: GithubStarSample[], now = new Date()) {
  const nowMs = now.getTime()
  const cutoff = nowMs - STAR_HISTORY_RETENTION_MS
  const recent = samples
    .map(({ starCount, observedAt }) => ({ starCount, timestamp: Date.parse(observedAt) }))
    .filter(({ timestamp }) => timestamp >= cutoff && timestamp <= nowMs)
    .sort((first, second) => first.timestamp - second.timestamp)
  if (recent.length < 2) {
    return undefined
  }

  return recent[recent.length - 1].starCount - recent[0].starCount
}

export function parseGithubStarHistory(input: unknown): GithubStarHistory {
  if (!isRecord(input) || (input.schemaVersion !== 1 && input.schemaVersion !== GITHUB_STAR_HISTORY_SCHEMA_VERSION)) {
    throw new Error('Star 趋势数据格式无效')
  }

  if (typeof input.updatedAt !== 'string' || !isIsoDate(input.updatedAt) || !isRecord(input.accounts)) {
    throw new Error('Star 趋势数据格式无效')
  }

  const accounts: GithubStarHistory['accounts'] = {}
  Object.entries(input.accounts).forEach(([login, accountInput]) => {
    if (!login || !isRecord(accountInput) || !isRecord(accountInput.repositories)) {
      throw new Error('Star 趋势数据格式无效')
    }

    const repositories: Record<string, GithubRepositoryStarHistory> = {}
    Object.entries(accountInput.repositories).forEach(([repositoryId, repositoryInput]) => {
      if (
        !repositoryId
        || !isRecord(repositoryInput)
        || typeof repositoryInput.nameWithOwner !== 'string'
        || !isRecord(repositoryInput.samples)
      ) {
        throw new Error('Star 趋势数据格式无效')
      }

      const samples: Record<string, GithubStarSample> = {}
      Object.entries(repositoryInput.samples).forEach(([key, sampleInput]) => {
        if (
          !isRecord(sampleInput)
          || !isNonNegativeInteger(sampleInput.starCount)
          || typeof sampleInput.observedAt !== 'string'
          || !isIsoDate(sampleInput.observedAt)
        ) {
          throw new Error('Star 趋势数据格式无效')
        }
        const hour = toUtcHourKey(new Date(sampleInput.observedAt))
        const validKey = input.schemaVersion === 1
          ? isUtcDateKey(key)
          : key === hour && /^\d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z$/.test(key)
        if (!validKey) {
          throw new Error('Star 趋势数据格式无效')
        }

        const currentSample = getOwnEntry(samples, hour)
        if (!currentSample || sampleInput.observedAt > currentSample.observedAt) {
          setOwnEntry(samples, hour, {
            starCount: sampleInput.starCount,
            observedAt: sampleInput.observedAt,
          })
        }
      })

      setOwnEntry(repositories, repositoryId, {
        nameWithOwner: repositoryInput.nameWithOwner,
        samples,
      })
    })

    setOwnEntry(accounts, login, { repositories })
  })

  return {
    schemaVersion: GITHUB_STAR_HISTORY_SCHEMA_VERSION,
    updatedAt: input.updatedAt,
    accounts,
  }
}

export function toUtcHourKey(date: Date): string {
  const hour = new Date(date)
  hour.setUTCMinutes(0, 0, 0)
  return hour.toISOString()
}

function cloneGithubStarHistory(history: GithubStarHistory): GithubStarHistory {
  const accounts: GithubStarHistory['accounts'] = {}
  Object.entries(history.accounts).forEach(([login, account]) => {
    const repositories: Record<string, GithubRepositoryStarHistory> = {}
    Object.entries(account.repositories).forEach(([repositoryId, repository]) => {
      setOwnEntry(repositories, repositoryId, cloneRepositoryHistory(repository))
    })
    setOwnEntry(accounts, login, { repositories })
  })

  return {
    schemaVersion: GITHUB_STAR_HISTORY_SCHEMA_VERSION,
    updatedAt: history.updatedAt,
    accounts,
  }
}

function cloneRepositoryHistory(repository: GithubRepositoryStarHistory) {
  return {
    nameWithOwner: repository.nameWithOwner,
    samples: Object.fromEntries(
      Object.entries(repository.samples).map(([hour, sample]) => [hour, { ...sample }]),
    ),
  }
}

function latestObservedAt(repository: GithubRepositoryStarHistory) {
  return Object.values(repository.samples).reduce(
    (latest, sample) => sample.observedAt > latest ? sample.observedAt : latest,
    '',
  )
}

function getOwnEntry<T>(entries: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(entries, key) ? entries[key] : undefined
}

function setOwnEntry<T>(entries: Record<string, T>, key: string, value: T) {
  Object.defineProperty(entries, key, { value, enumerable: true, writable: true, configurable: true })
}

function isUtcDateKey(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return false
  }

  const [year, month, day] = input.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return year >= 1000 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function isIsoDate(input: string) {
  const date = new Date(input)
  return !Number.isNaN(date.getTime()) && date.toISOString() === input
}

function isNonNegativeInteger(input: unknown): input is number {
  return typeof input === 'number' && Number.isInteger(input) && input >= 0
}

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && !!chrome.storage?.local
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
