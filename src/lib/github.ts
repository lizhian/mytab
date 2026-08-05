const GITHUB_SETTINGS_KEY = 'mytab.github.v1'
const GITHUB_REPOSITORY_CACHE_KEY = 'mytab.githubRepositories.v1'
const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql'
const GITHUB_REST_URL = 'https://api.github.com'
const GITHUB_HOST_PERMISSION = 'https://api.github.com/*'
const GITHUB_API_VERSION = '2022-11-28'
const FORK_COMPARE_CONCURRENCY = 4

export type GithubSettings = {
  token: string
  login: string
}

export type GithubRepository = {
  id: string
  nameWithOwner: string
  url: string
  description?: string
  starredAt?: string
  lastCommitAt?: string
  stargazerCount?: number
  defaultBranchName?: string
  isPrivate: boolean
  isFork: boolean
  aheadBy?: number
  behindBy?: number
  comparisonUnavailable?: boolean
  parent?: {
    nameWithOwner: string
    url: string
    defaultBranchName?: string
  }
}

export type GithubRepositoryData = {
  login: string
  fetchedAt: number
  starred: GithubRepository[]
  owned: GithubRepository[]
}

type RepositoryNode = {
  id: string
  nameWithOwner: string
  url: string
  description: string | null
  stargazerCount: number
  isPrivate: boolean
  isFork: boolean
  parent: {
    nameWithOwner: string
    url: string
    defaultBranchRef: {
      name: string
    } | null
  } | null
  defaultBranchRef: {
    name: string
    target: {
      committedDate?: string
    }
  } | null
}

type PageInfo = {
  endCursor: string | null
  hasNextPage: boolean
}

type StarredRepositoriesResponse = {
  viewer: {
    login: string
    starredRepositories: {
      edges: Array<{
        starredAt: string
        node: RepositoryNode
      }>
      pageInfo: PageInfo
    }
  }
}

type OwnedRepositoriesResponse = {
  viewer: {
    login: string
    repositories: {
      nodes: RepositoryNode[]
      pageInfo: PageInfo
    }
  }
}

type CompareResponse = {
  ahead_by: number
  behind_by: number
}

const repositoryFields = `
  fragment GithubRepositoryFields on Repository {
    id
    nameWithOwner
    url
    description
    stargazerCount
    isPrivate
    isFork
    parent {
      nameWithOwner
      url
      defaultBranchRef {
        name
      }
    }
    defaultBranchRef {
      name
      target {
        ... on Commit {
          committedDate
        }
      }
    }
  }
`

const starredRepositoriesQuery = `
  query StarredRepositories($after: String) {
    viewer {
      login
      starredRepositories(
        first: 50
        after: $after
        orderBy: { field: STARRED_AT, direction: DESC }
      ) {
        edges {
          starredAt
          node {
            ...GithubRepositoryFields
          }
        }
        pageInfo {
          endCursor
          hasNextPage
        }
      }
    }
  }
  ${repositoryFields}
`

const ownedRepositoriesQuery = `
  query OwnedRepositories($after: String) {
    viewer {
      login
      repositories(
        first: 50
        after: $after
        ownerAffiliations: [OWNER]
        orderBy: { field: PUSHED_AT, direction: DESC }
      ) {
        nodes {
          ...GithubRepositoryFields
        }
        pageInfo {
          endCursor
          hasNextPage
        }
      }
    }
  }
  ${repositoryFields}
`

const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local

export const defaultGithubSettings = (): GithubSettings => ({ token: '', login: '' })

export async function loadGithubSettings(): Promise<GithubSettings> {
  if (!hasChromeStorage()) {
    return defaultGithubSettings()
  }

  const stored = (await chrome.storage.local.get(GITHUB_SETTINGS_KEY))[GITHUB_SETTINGS_KEY]
  if (!isRecord(stored)) {
    return defaultGithubSettings()
  }

  return {
    token: typeof stored.token === 'string' ? stored.token : '',
    login: typeof stored.login === 'string' ? stored.login : '',
  }
}

export async function saveGithubSettings(settings: GithubSettings) {
  if (!hasChromeStorage()) {
    throw new Error('Github 配置仅支持浏览器扩展环境')
  }

  await chrome.storage.local.set({
    [GITHUB_SETTINGS_KEY]: {
      token: settings.token.trim(),
      login: settings.login,
    },
  })
}

export async function clearGithubSettings() {
  if (!hasChromeStorage()) {
    return
  }

  await chrome.storage.local.remove(GITHUB_SETTINGS_KEY)
}

export async function loadGithubRepositoryCache(): Promise<GithubRepositoryData | null> {
  if (!hasChromeStorage()) {
    return null
  }

  try {
    const stored = (await chrome.storage.local.get(GITHUB_REPOSITORY_CACHE_KEY))[GITHUB_REPOSITORY_CACHE_KEY]
    if (!isRecord(stored) || typeof stored.login !== 'string' || typeof stored.fetchedAt !== 'number') {
      return null
    }

    const starred = parseCachedRepositories(stored.starred)
    const owned = parseCachedRepositories(stored.owned)
    if (!starred || !owned) {
      return null
    }

    return {
      login: stored.login,
      fetchedAt: stored.fetchedAt,
      starred,
      owned,
    }
  } catch {
    return null
  }
}

export async function saveGithubRepositoryCache(data: GithubRepositoryData) {
  if (!hasChromeStorage()) {
    return
  }

  await chrome.storage.local.set({ [GITHUB_REPOSITORY_CACHE_KEY]: data })
}

export async function clearGithubRepositoryCache() {
  if (!hasChromeStorage()) {
    return
  }

  await chrome.storage.local.remove(GITHUB_REPOSITORY_CACHE_KEY)
}

export async function requestGithubHostPermission() {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    return true
  }

  return new Promise<boolean>((resolve) => {
    chrome.permissions.request({ origins: [GITHUB_HOST_PERMISSION] }, (granted) => resolve(granted))
  })
}

export async function validateGithubToken(token: string) {
  const data = await githubGraphql<{ viewer: { login: string } }>(
    token,
    'query ValidateGithubToken { viewer { login } }',
  )
  return data.viewer.login
}

export async function fetchGithubRepositories(token: string): Promise<GithubRepositoryData> {
  const [starredResult, ownedResult] = await Promise.all([
    fetchAllStarredRepositories(token),
    fetchAllOwnedRepositories(token),
  ])
  const ownedRepositories = await addForkComparisons(token, ownedResult.repositories)

  return {
    login: starredResult.login || ownedResult.login,
    fetchedAt: Date.now(),
    starred: starredResult.repositories,
    owned: ownedRepositories,
  }
}

async function fetchAllStarredRepositories(token: string) {
  const repositories: GithubRepository[] = []
  let login: string
  let after: string | null = null

  do {
    const data: StarredRepositoriesResponse = await githubGraphql<StarredRepositoriesResponse>(
      token,
      starredRepositoriesQuery,
      { after },
    )
    const connection = data.viewer.starredRepositories
    login = data.viewer.login
    repositories.push(
      ...connection.edges.map((edge) => ({
        ...toGithubRepository(edge.node),
        starredAt: edge.starredAt,
      })),
    )
    after = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null
  } while (after)

  return { login, repositories }
}

async function fetchAllOwnedRepositories(token: string) {
  const repositories: GithubRepository[] = []
  let login: string
  let after: string | null = null

  do {
    const data: OwnedRepositoriesResponse = await githubGraphql<OwnedRepositoriesResponse>(
      token,
      ownedRepositoriesQuery,
      { after },
    )
    const connection = data.viewer.repositories
    login = data.viewer.login
    repositories.push(...connection.nodes.map(toGithubRepository))
    after = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null
  } while (after)

  return { login, repositories }
}

function toGithubRepository(repository: RepositoryNode): GithubRepository {
  return {
    id: repository.id,
    nameWithOwner: repository.nameWithOwner,
    url: repository.url,
    description: repository.description ?? undefined,
    lastCommitAt: repository.defaultBranchRef?.target.committedDate,
    stargazerCount: repository.stargazerCount,
    defaultBranchName: repository.defaultBranchRef?.name,
    isPrivate: repository.isPrivate,
    isFork: repository.isFork,
    parent: repository.parent
      ? {
          nameWithOwner: repository.parent.nameWithOwner,
          url: repository.parent.url,
          defaultBranchName: repository.parent.defaultBranchRef?.name,
        }
      : undefined,
  }
}

async function addForkComparisons(token: string, repositories: GithubRepository[]) {
  const nextRepositories = repositories.map((repository) => (
    repository.isFork && repository.parent
      ? { ...repository, comparisonUnavailable: true }
      : repository
  ))
  const candidateIndexes = nextRepositories
    .map((repository, index) => ({ repository, index }))
    .filter(({ repository }) => (
      repository.isFork
      && repository.parent?.defaultBranchName
      && repository.defaultBranchName
    ))
  let cursor = 0

  const worker = async () => {
    while (cursor < candidateIndexes.length) {
      const candidate = candidateIndexes[cursor]
      cursor += 1

      try {
        const comparison = await fetchForkComparison(token, candidate.repository)
        nextRepositories[candidate.index] = {
          ...candidate.repository,
          aheadBy: comparison.ahead_by,
          behindBy: comparison.behind_by,
          comparisonUnavailable: false,
        }
      } catch {
        nextRepositories[candidate.index] = {
          ...candidate.repository,
          comparisonUnavailable: true,
        }
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(FORK_COMPARE_CONCURRENCY, candidateIndexes.length) },
      () => worker(),
    ),
  )

  return nextRepositories
}

async function fetchForkComparison(token: string, repository: GithubRepository) {
  const parent = repository.parent
  if (!parent?.defaultBranchName || !repository.defaultBranchName) {
    throw new Error('缺少 Fork 比较分支')
  }

  const [parentOwner, parentName] = splitNameWithOwner(parent.nameWithOwner)
  const [forkOwner] = splitNameWithOwner(repository.nameWithOwner)
  const baseHead = `${parent.defaultBranchName}...${forkOwner}:${repository.defaultBranchName}`
  return githubRest<CompareResponse>(
    token,
    `/repos/${encodeURIComponent(parentOwner)}/${encodeURIComponent(parentName)}/compare/${encodeURIComponent(baseHead)}`,
  )
}

function splitNameWithOwner(nameWithOwner: string): [string, string] {
  const separator = nameWithOwner.indexOf('/')
  if (separator <= 0 || separator === nameWithOwner.length - 1) {
    throw new Error('Github 仓库名称无效')
  }

  return [nameWithOwner.slice(0, separator), nameWithOwner.slice(separator + 1)]
}

function parseCachedRepositories(input: unknown): GithubRepository[] | null {
  if (!Array.isArray(input)) {
    return null
  }

  const repositories = input.map(parseCachedRepository)
  return repositories.every((repository): repository is GithubRepository => repository !== null)
    ? repositories
    : null
}

function parseCachedRepository(input: unknown): GithubRepository | null {
  if (
    !isRecord(input)
    || typeof input.id !== 'string'
    || typeof input.nameWithOwner !== 'string'
    || typeof input.url !== 'string'
    || typeof input.isPrivate !== 'boolean'
    || typeof input.isFork !== 'boolean'
  ) {
    return null
  }

  const parent = isRecord(input.parent)
    && typeof input.parent.nameWithOwner === 'string'
    && typeof input.parent.url === 'string'
    ? {
        nameWithOwner: input.parent.nameWithOwner,
        url: input.parent.url,
        defaultBranchName:
          typeof input.parent.defaultBranchName === 'string' ? input.parent.defaultBranchName : undefined,
      }
    : undefined

  return {
    id: input.id,
    nameWithOwner: input.nameWithOwner,
    url: input.url,
    description: typeof input.description === 'string' ? input.description : undefined,
    starredAt: typeof input.starredAt === 'string' ? input.starredAt : undefined,
    lastCommitAt: typeof input.lastCommitAt === 'string' ? input.lastCommitAt : undefined,
    stargazerCount: isNonNegativeInteger(input.stargazerCount) ? input.stargazerCount : undefined,
    defaultBranchName:
      typeof input.defaultBranchName === 'string' ? input.defaultBranchName : undefined,
    isPrivate: input.isPrivate,
    isFork: input.isFork,
    aheadBy: isNonNegativeInteger(input.aheadBy) ? input.aheadBy : undefined,
    behindBy: isNonNegativeInteger(input.behindBy) ? input.behindBy : undefined,
    comparisonUnavailable: input.comparisonUnavailable === true ? true : undefined,
    parent,
  }
}

async function githubGraphql<T>(token: string, query: string, variables?: Record<string, unknown>) {
  const normalizedToken = token.trim()
  if (!normalizedToken) {
    throw new Error('请填写 Github Personal access token')
  }

  const request = () => fetch(GITHUB_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${normalizedToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  })
  let response = await request()
  if (response.status === 502) {
    response = await request()
  }
  const payload = await response.json().catch(() => null) as unknown

  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.message === 'string' ? payload.message : ''
    throw new Error(`Github 请求失败：${response.status}${message ? ` ${message}` : ''}`)
  }

  if (!isRecord(payload)) {
    throw new Error('Github 返回了无法识别的数据')
  }

  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const detail = payload.errors
      .map((error) => isRecord(error) && typeof error.message === 'string' ? error.message : '')
      .filter(Boolean)
      .join('；')
    throw new Error(detail || 'Github GraphQL 请求失败')
  }

  if (!('data' in payload) || !payload.data) {
    throw new Error('Github 返回的数据为空')
  }

  return payload.data as T
}

async function githubRest<T>(token: string, path: string) {
  const normalizedToken = token.trim()
  if (!normalizedToken) {
    throw new Error('请填写 Github Personal access token')
  }

  const response = await fetch(`${GITHUB_REST_URL}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${normalizedToken}`,
      'X-GitHub-Api-Version': GITHUB_API_VERSION,
    },
  })
  const payload = await response.json().catch(() => null) as unknown

  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.message === 'string' ? payload.message : ''
    throw new Error(`Github 请求失败：${response.status}${message ? ` ${message}` : ''}`)
  }

  if (!isRecord(payload)) {
    throw new Error('Github 返回了无法识别的数据')
  }

  return payload as T
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
