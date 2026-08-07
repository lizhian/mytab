import type { GithubRepository } from './github'

const GITHUB_STAR_HISTORY_STORAGE_KEY = 'mytab.githubStarHistory.v1'
const GITHUB_STAR_HISTORY_SCHEMA_VERSION = 1
const STAR_HISTORY_RETENTION_DAYS = 30

export type GithubStarSample = {
  starCount: number
  observedAt: string
}

export type GithubRepositoryStarHistory = {
  nameWithOwner: string
  samples: Record<string, GithubStarSample>
}

export type GithubStarHistory = {
  schemaVersion: 1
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

export async function loadGithubStarHistory(): Promise<GithubStarHistory> {
  if (!hasChromeStorage()) {
    return emptyGithubStarHistory()
  }

  try {
    const stored = await chrome.storage.local.get(GITHUB_STAR_HISTORY_STORAGE_KEY)
    return parseGithubStarHistory(stored[GITHUB_STAR_HISTORY_STORAGE_KEY])
  } catch {
    return emptyGithubStarHistory()
  }
}

export async function saveGithubStarHistory(history: GithubStarHistory) {
  if (!hasChromeStorage()) {
    return
  }

  await chrome.storage.local.set({
    [GITHUB_STAR_HISTORY_STORAGE_KEY]: history,
  })
}

export function recordGithubStarCounts(
  history: GithubStarHistory,
  login: string,
  repositories: GithubRepository[],
  observedAt = new Date(),
) {
  const next = cloneGithubStarHistory(history)
  const normalizedLogin = login.trim()
  const observedAtIso = observedAt.toISOString()
  const dateKey = toLocalDateKey(observedAt)

  if (!normalizedLogin) {
    return pruneGithubStarHistory(next, observedAt)
  }

  const account = next.accounts[normalizedLogin] ?? { repositories: {} }
  next.accounts[normalizedLogin] = account

  repositories.forEach((repository) => {
    if (!isNonNegativeInteger(repository.stargazerCount)) {
      return
    }

    const repositoryHistory = account.repositories[repository.id] ?? {
      nameWithOwner: repository.nameWithOwner,
      samples: {},
    }
    const currentSample = repositoryHistory.samples[dateKey]

    repositoryHistory.nameWithOwner = repository.nameWithOwner
    if (!currentSample || observedAtIso > currentSample.observedAt) {
      repositoryHistory.samples[dateKey] = {
        starCount: repository.stargazerCount,
        observedAt: observedAtIso,
      }
    }
    account.repositories[repository.id] = repositoryHistory
  })

  if (observedAtIso > next.updatedAt) {
    next.updatedAt = observedAtIso
  }

  return pruneGithubStarHistory(next, observedAt)
}

export function mergeGithubStarHistories(
  first: GithubStarHistory,
  second: GithubStarHistory,
  now = new Date(),
) {
  const merged = cloneGithubStarHistory(first)

  Object.entries(second.accounts).forEach(([login, secondAccount]) => {
    const account = merged.accounts[login] ?? { repositories: {} }
    merged.accounts[login] = account

    Object.entries(secondAccount.repositories).forEach(([repositoryId, secondRepository]) => {
      const firstRepository = account.repositories[repositoryId]
      if (!firstRepository) {
        account.repositories[repositoryId] = cloneRepositoryHistory(secondRepository)
        return
      }

      const firstLatestObservedAt = latestObservedAt(firstRepository)
      const secondLatestObservedAt = latestObservedAt(secondRepository)
      Object.entries(secondRepository.samples).forEach(([date, secondSample]) => {
        const firstSample = firstRepository.samples[date]
        if (!firstSample || secondSample.observedAt > firstSample.observedAt) {
          firstRepository.samples[date] = { ...secondSample }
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
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  cutoff.setDate(cutoff.getDate() - (STAR_HISTORY_RETENTION_DAYS - 1))
  const cutoffKey = toLocalDateKey(cutoff)

  Object.entries(next.accounts).forEach(([login, account]) => {
    Object.entries(account.repositories).forEach(([repositoryId, repository]) => {
      Object.keys(repository.samples).forEach((date) => {
        if (date < cutoffKey) {
          delete repository.samples[date]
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
  const samples = history.accounts[login]?.repositories[repositoryId]?.samples ?? {}
  return Object.entries(samples)
    .map(([date, sample]) => ({ date, ...sample }))
    .sort((first, second) => first.date.localeCompare(second.date))
}

export function calculateSevenDayStarChange(samples: Array<{ date: string; starCount: number }>) {
  if (samples.length === 0) {
    return undefined
  }

  const sorted = [...samples].sort((first, second) => first.date.localeCompare(second.date))
  const latest = sorted[sorted.length - 1]
  const latestDate = parseLocalDateKey(latest.date)
  latestDate.setDate(latestDate.getDate() - 7)
  const baselineDate = toLocalDateKey(latestDate)
  const baseline = [...sorted].reverse().find((sample) => sample.date <= baselineDate) ?? sorted[0]
  return latest.starCount - baseline.starCount
}

export function calculateThirtyDayStarChange(samples: Array<{ date: string; starCount: number }>) {
  if (samples.length === 0) {
    return undefined
  }

  const sorted = [...samples].sort((first, second) => first.date.localeCompare(second.date))
  return sorted[sorted.length - 1].starCount - sorted[0].starCount
}

export function calculateDailyStarIncrements(samples: Array<{ date: string; starCount: number }>) {
  const sorted = [...samples].sort((first, second) => first.date.localeCompare(second.date))

  return sorted.slice(1).flatMap((sample, index) => {
    const previous = sorted[index]
    const previousDate = parseLocalDateKey(sample.date)
    previousDate.setDate(previousDate.getDate() - 1)

    return previous.date === toLocalDateKey(previousDate)
      ? [{ date: sample.date, change: sample.starCount - previous.starCount }]
      : []
  })
}

export function calculateTodayStarChange(
  samples: Array<{ date: string; starCount: number }>,
  now = new Date(),
) {
  return calculateDailyStarIncrements(samples)
    .find((increment) => increment.date === toLocalDateKey(now))
    ?.change
}

export function parseGithubStarHistory(input: unknown): GithubStarHistory {
  if (!isRecord(input) || input.schemaVersion !== GITHUB_STAR_HISTORY_SCHEMA_VERSION) {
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
      Object.entries(repositoryInput.samples).forEach(([date, sampleInput]) => {
        if (
          !isLocalDateKey(date)
          || !isRecord(sampleInput)
          || !isNonNegativeInteger(sampleInput.starCount)
          || typeof sampleInput.observedAt !== 'string'
          || !isIsoDate(sampleInput.observedAt)
        ) {
          throw new Error('Star 趋势数据格式无效')
        }
        samples[date] = {
          starCount: sampleInput.starCount,
          observedAt: sampleInput.observedAt,
        }
      })

      repositories[repositoryId] = {
        nameWithOwner: repositoryInput.nameWithOwner,
        samples,
      }
    })

    accounts[login] = { repositories }
  })

  return {
    schemaVersion: GITHUB_STAR_HISTORY_SCHEMA_VERSION,
    updatedAt: input.updatedAt,
    accounts,
  }
}

export function toLocalDateKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function cloneGithubStarHistory(history: GithubStarHistory): GithubStarHistory {
  const accounts: GithubStarHistory['accounts'] = {}
  Object.entries(history.accounts).forEach(([login, account]) => {
    const repositories: Record<string, GithubRepositoryStarHistory> = {}
    Object.entries(account.repositories).forEach(([repositoryId, repository]) => {
      repositories[repositoryId] = cloneRepositoryHistory(repository)
    })
    accounts[login] = { repositories }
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
      Object.entries(repository.samples).map(([date, sample]) => [date, { ...sample }]),
    ),
  }
}

function latestObservedAt(repository: GithubRepositoryStarHistory) {
  return Object.values(repository.samples).reduce(
    (latest, sample) => sample.observedAt > latest ? sample.observedAt : latest,
    '',
  )
}

function parseLocalDateKey(input: string) {
  const [year, month, date] = input.split('-').map(Number)
  return new Date(year, month - 1, date)
}

function isLocalDateKey(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return false
  }

  return toLocalDateKey(parseLocalDateKey(input)) === input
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
  return typeof value === 'object' && value !== null
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}
