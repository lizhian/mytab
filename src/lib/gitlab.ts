const GITLAB_CONFIGS_KEY = 'mytab.gitlabConfigs.v1'
const GITLAB_PROJECT_CACHES_KEY = 'mytab.gitlabProjectCaches.v1'
const PROJECTS_PER_PAGE = 100
let cacheWriteQueue: Promise<void> = Promise.resolve()

export type GitlabConfig = {
  id: string
  name: string
  baseUrl: string
  token: string
}

export type GitlabConfigDraft = {
  id?: string
  name: string
  baseUrl: string
  token: string
}

export type GitlabProject = {
  id: number
  pathWithNamespace: string
  webUrl: string
  description?: string
  lastActivityAt?: string
}

export type GitlabProjectData = {
  configId: string
  fetchedAt: number
  projects: GitlabProject[]
}

export type GitlabProjectCaches = Record<string, GitlabProjectData>

const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local

export async function loadGitlabConfigs(): Promise<GitlabConfig[]> {
  if (!hasChromeStorage()) {
    return []
  }

  try {
    const stored = (await chrome.storage.local.get(GITLAB_CONFIGS_KEY))[GITLAB_CONFIGS_KEY]
    return parseGitlabConfigs(stored)
  } catch {
    return []
  }
}

export async function saveGitlabConfigs(configs: GitlabConfig[]) {
  if (!hasChromeStorage()) {
    throw new Error('GitLab 配置仅支持浏览器扩展环境')
  }
  await chrome.storage.local.set({ [GITLAB_CONFIGS_KEY]: configs })
}

export function parseGitlabConfigs(input: unknown): GitlabConfig[] {
  if (!Array.isArray(input)) {
    return []
  }

  return input.flatMap((value) => {
    if (
      !isRecord(value)
      || typeof value.id !== 'string'
      || typeof value.name !== 'string'
      || typeof value.baseUrl !== 'string'
      || typeof value.token !== 'string'
      || !value.id
      || !value.name.trim()
      || !value.token
    ) {
      return []
    }

    try {
      return [{
        id: value.id,
        name: value.name.trim(),
        baseUrl: normalizeGitlabBaseUrl(value.baseUrl),
        token: value.token,
      }]
    } catch {
      return []
    }
  })
}

export async function loadGitlabProjectCaches(): Promise<GitlabProjectCaches> {
  if (!hasChromeStorage()) {
    return {}
  }

  try {
    const stored = (await chrome.storage.local.get(GITLAB_PROJECT_CACHES_KEY))[GITLAB_PROJECT_CACHES_KEY]
    if (!isRecord(stored)) {
      return {}
    }

    return Object.fromEntries(Object.entries(stored).flatMap(([configId, value]) => {
      const data = parseGitlabProjectData(value)
      return data && data.configId === configId ? [[configId, data]] : []
    }))
  } catch {
    return {}
  }
}

export function saveGitlabProjectCache(data: GitlabProjectData) {
  if (!hasChromeStorage()) {
    return Promise.resolve()
  }

  return enqueueCacheWrite(async () => {
    const caches = await loadGitlabProjectCaches()
    await chrome.storage.local.set({
      [GITLAB_PROJECT_CACHES_KEY]: { ...caches, [data.configId]: data },
    })
  })
}

export function clearGitlabProjectCache(configId: string) {
  if (!hasChromeStorage()) {
    return Promise.resolve()
  }

  return enqueueCacheWrite(async () => {
    const caches = await loadGitlabProjectCaches()
    delete caches[configId]
    if (Object.keys(caches).length === 0) {
      await chrome.storage.local.remove(GITLAB_PROJECT_CACHES_KEY)
      return
    }
    await chrome.storage.local.set({ [GITLAB_PROJECT_CACHES_KEY]: caches })
  })
}

export function normalizeGitlabBaseUrl(input: string) {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw new Error('请输入有效的 GitLab 基础地址')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('GitLab 基础地址仅支持 HTTP 或 HTTPS')
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('GitLab 基础地址不能包含账号、查询参数或片段')
  }

  const pathname = url.pathname.replace(/\/+$/, '')
  return `${url.origin}${pathname}`
}

export function normalizeGitlabConfigName(input: string) {
  return input.trim().normalize('NFKC')
}

export function gitlabConfigNamesMatch(left: string, right: string) {
  return normalizeGitlabConfigName(left).toLocaleLowerCase()
    === normalizeGitlabConfigName(right).toLocaleLowerCase()
}

export async function requestGitlabHostPermission(baseUrl: string) {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    return true
  }

  const url = new URL(normalizeGitlabBaseUrl(baseUrl))
  return new Promise<boolean>((resolve) => {
    chrome.permissions.request(
      { origins: [`${url.protocol}//${url.hostname}/*`] },
      (granted) => resolve(granted),
    )
  })
}

export async function validateGitlabToken(baseUrl: string, token: string) {
  await gitlabRequest(baseUrl, token, '/api/v4/user')
}

export async function fetchGitlabProjects(config: GitlabConfig): Promise<GitlabProjectData> {
  const projects: GitlabProject[] = []
  let page = 1

  while (true) {
    const query = new URLSearchParams({
      simple: 'true',
      per_page: String(PROJECTS_PER_PAGE),
      order_by: 'last_activity_at',
      sort: 'desc',
      page: String(page),
    })
    const response = await gitlabRequest(
      config.baseUrl,
      config.token,
      `/api/v4/projects?${query.toString()}`,
    )
    const payload: unknown = await response.json()
    if (!Array.isArray(payload)) {
      throw new Error('GitLab 项目响应格式无效')
    }

    const pageProjects = payload.map(parseGitlabProject)
    projects.push(...pageProjects)

    const nextPage = response.headers.get('x-next-page')?.trim()
    if (nextPage) {
      const parsedNextPage = Number(nextPage)
      if (!Number.isInteger(parsedNextPage) || parsedNextPage <= page) {
        throw new Error('GitLab 项目分页响应无效')
      }
      page = parsedNextPage
    } else if (pageProjects.length === PROJECTS_PER_PAGE) {
      page += 1
    } else {
      break
    }
  }

  return {
    configId: config.id,
    fetchedAt: Date.now(),
    projects,
  }
}

async function gitlabRequest(baseUrl: string, token: string, path: string) {
  const response = await fetch(`${normalizeGitlabBaseUrl(baseUrl)}${path}`, {
    headers: { 'PRIVATE-TOKEN': token.trim() },
  })
  if (response.ok) {
    return response
  }

  let detail = response.statusText
  try {
    const payload: unknown = await response.json()
    if (isRecord(payload) && typeof payload.message === 'string') {
      detail = payload.message
    }
  } catch {
    // Keep the HTTP status text when GitLab does not return JSON.
  }
  throw new Error(`GitLab 请求失败：${response.status}${detail ? ` ${detail}` : ''}`)
}

function parseGitlabProject(input: unknown): GitlabProject {
  if (
    !isRecord(input)
    || typeof input.id !== 'number'
    || typeof input.path_with_namespace !== 'string'
    || typeof input.web_url !== 'string'
  ) {
    throw new Error('GitLab 项目响应格式无效')
  }

  return {
    id: input.id,
    pathWithNamespace: input.path_with_namespace,
    webUrl: input.web_url,
    description: typeof input.description === 'string' && input.description ? input.description : undefined,
    lastActivityAt:
      typeof input.last_activity_at === 'string' && Number.isFinite(Date.parse(input.last_activity_at))
        ? input.last_activity_at
        : undefined,
  }
}

function enqueueCacheWrite(operation: () => Promise<void>) {
  const task = cacheWriteQueue.catch(() => undefined).then(operation)
  cacheWriteQueue = task
  return task
}

function parseGitlabProjectData(input: unknown): GitlabProjectData | null {
  if (
    !isRecord(input)
    || typeof input.configId !== 'string'
    || typeof input.fetchedAt !== 'number'
    || !Array.isArray(input.projects)
  ) {
    return null
  }

  try {
    return {
      configId: input.configId,
      fetchedAt: input.fetchedAt,
      projects: input.projects.map((project) => {
        if (!isRecord(project)) {
          throw new Error('invalid project')
        }
        return parseGitlabProject({
          id: project.id,
          path_with_namespace: project.pathWithNamespace,
          web_url: project.webUrl,
          description: project.description,
          last_activity_at: project.lastActivityAt,
        })
      }),
    }
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
