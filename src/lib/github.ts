const GITHUB_SETTINGS_KEY = 'mytab.github.v1'
const LEGACY_REPOSITORY_CACHE_KEY = 'mytab.githubRepositories.v1'
const GITHUB_REPOSITORY_CACHE_KEYS = {
  starred: 'mytab.githubRepositories.starred.v1',
  owned: 'mytab.githubRepositories.owned.v1',
}
const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql'
const GITHUB_REST_URL = 'https://api.github.com'
const GITHUB_HOST_PERMISSION = 'https://api.github.com/*'
const GITHUB_API_VERSION = '2022-11-28'
const FORK_COMPARE_CONCURRENCY = 4
const USER_LIST_ITEMS_CONCURRENCY = 4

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

export type GithubViewMode = 'starred' | 'owned'

export type GithubRepositoryData = {
  login: string
  fetchedAt: number
  repositories: GithubRepository[]
}

export type GithubRefreshProgress = {
  repositories: {
    status: 'loading' | 'done'
    loaded: number
    total?: number
  }
  forks?: {
    status: 'loading' | 'done'
    completed: number
    total: number
    currentRepository?: string
  }
}

export type GithubUserList = {
  id: string
  name: string
  description?: string
  isPrivate: boolean
  createdAt: string
  updatedAt: string
}

export type GithubUserListData = {
  schemaVersion: 1
  login: string
  fetchedAt: number
  lists: Record<string, GithubUserList>
  repositoryListIds: Record<string, string[]>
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
      totalCount?: number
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
      totalCount?: number
      nodes: RepositoryNode[]
      pageInfo: PageInfo
    }
  }
}

type CompareResponse = {
  ahead_by: number
  behind_by: number
}

type UserListNode = {
  id: string
  name: string
  description: string | null
  isPrivate: boolean
  createdAt: string
  updatedAt: string
}

type UserListsResponse = {
  viewer: {
    login: string
    lists: {
      nodes: UserListNode[]
      pageInfo: PageInfo
    }
  }
}

type UserListItemsResponse = {
  node: null | {
    items: {
      nodes: Array<null | { id: string }>
      pageInfo: PageInfo
    }
  }
}

const userListFields = `
  fragment GithubUserListFields on UserList {
    id
    name
    description
    isPrivate
    createdAt
    updatedAt
  }
`

const userListsQuery = `
  query GithubUserLists($after: String) {
    viewer {
      login
      lists(first: 100, after: $after) {
        nodes {
          ...GithubUserListFields
        }
        pageInfo {
          endCursor
          hasNextPage
        }
      }
    }
  }
  ${userListFields}
`

const userListItemsQuery = `
  query GithubUserListItems($id: ID!, $after: String) {
    node(id: $id) {
      ... on UserList {
        items(first: 100, after: $after) {
          nodes {
            ... on Repository {
              id
            }
          }
          pageInfo {
            endCursor
            hasNextPage
          }
        }
      }
    }
  }
`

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
        first: 100
        after: $after
        orderBy: { field: STARRED_AT, direction: DESC }
      ) {
        totalCount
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
        first: 100
        after: $after
        ownerAffiliations: [OWNER]
        orderBy: { field: PUSHED_AT, direction: DESC }
      ) {
        totalCount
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

export async function loadGithubRepositoryCache(): Promise<Partial<Record<GithubViewMode, GithubRepositoryData>>> {
  if (!hasChromeStorage()) {
    return {}
  }

  try {
    const keys = GITHUB_REPOSITORY_CACHE_KEYS
    const stored = await chrome.storage.local.get([...Object.values(keys), LEGACY_REPOSITORY_CACHE_KEY])
    const legacy = stored[LEGACY_REPOSITORY_CACHE_KEY]
    const cache: Partial<Record<GithubViewMode, GithubRepositoryData>> = {}
    const migrated: Record<string, GithubRepositoryData> = {}
    for (const view of ['starred', 'owned'] as const) {
      const current = stored[keys[view]]
      const entry = current ?? legacy
      if (!isRecord(entry) || typeof entry.login !== 'string' || typeof entry.fetchedAt !== 'number') {
        continue
      }
      const repositories = parseCachedRepositories(current ? entry.repositories : entry[view])
      if (repositories) {
        cache[view] = { login: entry.login, fetchedAt: entry.fetchedAt, repositories }
        if (!current) {
          migrated[keys[view]] = cache[view]
        }
      }
    }
    if (legacy) {
      await chrome.storage.local.set(migrated)
        .then(() => chrome.storage.local.remove(LEGACY_REPOSITORY_CACHE_KEY))
        .catch(() => undefined)
    }
    return cache
  } catch {
    return {}
  }
}

export async function saveGithubRepositoryCache(view: GithubViewMode, data: GithubRepositoryData) {
  if (!hasChromeStorage()) {
    return
  }

  await chrome.storage.local.set({ [GITHUB_REPOSITORY_CACHE_KEYS[view]]: data })
}

export async function clearGithubRepositoryCache() {
  if (!hasChromeStorage()) {
    return
  }

  await chrome.storage.local.remove([...Object.values(GITHUB_REPOSITORY_CACHE_KEYS), LEGACY_REPOSITORY_CACHE_KEY])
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
    'query ValidateGithubToken { viewer { login lists(first: 1) { totalCount } } }',
  )
  return data.viewer.login
}

export async function fetchGithubRepositories(
  token: string,
  { view, onProgress }: {
    view: GithubViewMode
    onProgress?: (progress: GithubRefreshProgress) => void
  },
): Promise<GithubRepositoryData> {
  const reportPage = (repositories: GithubRefreshProgress['repositories']) => onProgress?.({ repositories })
  reportPage({ status: 'loading', loaded: 0 })
  if (view === 'starred') {
    const result = await fetchAllStarredRepositories(token, reportPage)
    return { ...result, fetchedAt: Date.now() }
  }

  const { login, repositories } = await fetchAllOwnedRepositories(token, reportPage)
  const compared = await addForkComparisons(token, repositories, (forks) => {
    onProgress?.({ repositories: { status: 'done', loaded: repositories.length }, forks })
  })
  return { login, fetchedAt: Date.now(), repositories: compared }
}

export async function fetchGithubUserLists(token: string): Promise<GithubUserListData> {
  const { lists, login } = await fetchGithubUserListDefinitions(token)

  const repositoryListIds: Record<string, string[]> = {}
  let cursor = 0
  const worker = async () => {
    while (cursor < lists.length) {
      const list = lists[cursor]
      cursor += 1
      const repositoryIds = await fetchGithubUserListRepositoryIds(token, list.id)
      repositoryIds.forEach((repositoryId) => {
        repositoryListIds[repositoryId] = [...(repositoryListIds[repositoryId] ?? []), list.id]
      })
    }
  }
  await Promise.all(Array.from(
    { length: Math.min(USER_LIST_ITEMS_CONCURRENCY, lists.length) },
    () => worker(),
  ))
  Object.values(repositoryListIds).forEach((listIds) => listIds.sort())

  return {
    schemaVersion: 1,
    login,
    fetchedAt: Date.now(),
    lists: Object.fromEntries(lists.map((list) => [list.id, list])),
    repositoryListIds,
  }
}

export async function createGithubUserList(token: string, name: string) {
  const normalizedName = name.trim().normalize('NFKC')
  if (!normalizedName) {
    throw new Error('请输入仓库类型名称')
  }

  try {
    return {
      list: await createGithubUserListWithVisibility(token, normalizedName, true),
      usedPublicFallback: false,
    }
  } catch (privateError) {
    const refreshed = await fetchGithubUserListDefinitions(token)
    const existing = refreshed.lists.filter(
      (list) => normalizeGithubUserListName(list.name) === normalizeGithubUserListName(normalizedName),
    )
    if (existing.length === 1) {
      return { list: existing[0], usedPublicFallback: false }
    }
    if (existing.length > 1) {
      throw new Error('Github 中存在多个同名 List，请先处理重名', { cause: privateError })
    }

    try {
      return {
        list: await createGithubUserListWithVisibility(token, normalizedName, false),
        usedPublicFallback: true,
      }
    } catch (publicError) {
      throw new Error(
        privateError instanceof Error ? privateError.message : 'Github List 创建失败',
        { cause: publicError },
      )
    }
  }
}

export async function deleteGithubUserList(token: string, listId: string) {
  await githubGraphql(token, `
    mutation DeleteGithubUserList($listId: ID!) {
      deleteUserList(input: { listId: $listId }) {
        user { login }
      }
    }
  `, { listId })
}

export async function updateGithubUserListsForRepository(
  token: string,
  repositoryId: string,
  listIds: string[],
) {
  const data = await githubGraphql<{
    updateUserListsForItem: { lists: UserListNode[] | null }
  }>(token, `
    mutation UpdateGithubUserListsForRepository($itemId: ID!, $listIds: [ID!]!) {
      updateUserListsForItem(input: { itemId: $itemId, listIds: $listIds }) {
        lists { ...GithubUserListFields }
      }
    }
    ${userListFields}
  `, { itemId: repositoryId, listIds: [...new Set(listIds)] })
  if (!data.updateUserListsForItem.lists) {
    throw new Error('Github 更新仓库 List 后未返回关联数据')
  }
  return data.updateUserListsForItem.lists.map(toGithubUserList)
}

export function normalizeGithubUserListName(name: string) {
  return name.trim().normalize('NFKC').toLocaleLowerCase()
}

async function fetchGithubUserListDefinitions(token: string) {
  const lists: GithubUserList[] = []
  let login: string
  let after: string | null = null
  do {
    const data: UserListsResponse = await githubGraphql<UserListsResponse>(token, userListsQuery, { after })
    login = data.viewer.login
    lists.push(...data.viewer.lists.nodes.map(toGithubUserList))
    after = data.viewer.lists.pageInfo.hasNextPage
      ? data.viewer.lists.pageInfo.endCursor
      : null
  } while (after)
  return { lists, login }
}

async function fetchGithubUserListRepositoryIds(token: string, listId: string) {
  const repositoryIds: string[] = []
  let after: string | null = null
  do {
    const data: UserListItemsResponse = await githubGraphql<UserListItemsResponse>(
      token,
      userListItemsQuery,
      { id: listId, after },
    )
    if (!data.node) {
      throw new Error('Github List 不存在')
    }
    repositoryIds.push(...data.node.items.nodes.flatMap((node) => node?.id ? [node.id] : []))
    after = data.node.items.pageInfo.hasNextPage ? data.node.items.pageInfo.endCursor : null
  } while (after)
  return repositoryIds
}

async function createGithubUserListWithVisibility(token: string, name: string, isPrivate: boolean) {
  const data = await githubGraphql<{
    createUserList: { list: UserListNode | null }
  }>(token, `
    mutation CreateGithubUserList($name: String!, $isPrivate: Boolean!) {
      createUserList(input: { name: $name, isPrivate: $isPrivate }) {
        list { ...GithubUserListFields }
      }
    }
    ${userListFields}
  `, { name, isPrivate })
  if (!data.createUserList.list) {
    throw new Error('Github 创建 List 后未返回数据')
  }
  return toGithubUserList(data.createUserList.list)
}

function toGithubUserList(list: UserListNode): GithubUserList {
  return {
    id: list.id,
    name: list.name,
    description: list.description ?? undefined,
    isPrivate: list.isPrivate,
    createdAt: list.createdAt,
    updatedAt: list.updatedAt,
  }
}

async function fetchAllStarredRepositories(
  token: string,
  onProgress: (progress: GithubRefreshProgress['repositories']) => void,
) {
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
    onProgress({
      status: connection.pageInfo.hasNextPage ? 'loading' : 'done',
      loaded: repositories.length,
      ...(typeof connection.totalCount === 'number' ? { total: connection.totalCount } : {}),
    })
  } while (after)

  return { login, repositories }
}

async function fetchAllOwnedRepositories(
  token: string,
  onProgress: (progress: GithubRefreshProgress['repositories']) => void,
) {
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
    onProgress({
      status: connection.pageInfo.hasNextPage ? 'loading' : 'done',
      loaded: repositories.length,
      ...(typeof connection.totalCount === 'number' ? { total: connection.totalCount } : {}),
    })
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

async function addForkComparisons(
  token: string,
  repositories: GithubRepository[],
  onProgress: (progress: NonNullable<GithubRefreshProgress['forks']>) => void,
) {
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
  const total = candidateIndexes.length
  if (total === 0) {
    onProgress({ status: 'done', completed: 0, total })
    return nextRepositories
  }

  let cursor = 0
  let completed = 0
  const inProgress = new Map<number, string>()
  const reportComparisonsInProgress = () => onProgress({
    status: 'loading',
    completed,
    total,
    currentRepository: inProgress.values().next().value,
  })

  const worker = async () => {
    while (cursor < total) {
      const candidate = candidateIndexes[cursor]
      cursor += 1
      inProgress.set(candidate.index, candidate.repository.nameWithOwner)
      reportComparisonsInProgress()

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
      } finally {
        inProgress.delete(candidate.index)
        completed += 1
        if (completed < total) {
          reportComparisonsInProgress()
        }
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(FORK_COMPARE_CONCURRENCY, total) },
      () => worker(),
    ),
  )

  onProgress({ status: 'done', completed: total, total, currentRepository: undefined })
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
