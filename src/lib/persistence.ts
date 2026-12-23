import type { Bookmark, BookmarkDraft, Space, WorkspaceState } from '../types'
import type { BrowserTab } from './chrome-tabs'
import {
  normalizeBookmarkClickStats,
  normalizeWorkspaceClickStats,
  type BookmarkClickStats,
} from './click-stats.ts'

const STORAGE_KEY = 'mytab.workspace.v1'
const SYNC_SETTINGS_KEY = 'mytab.bookmarkSync.v1'
const FAVICON_CACHE_KEY = 'mytab.faviconCache.v1'
const UI_SETTINGS_KEY = 'mytab.uiSettings.v1'
const CLICK_STATS_KEY = 'mytab.clickStats.v1'
const SYNC_ROOT_TITLE = 'mytab'

export type UiSettings = {
  activeContent: 'workspace' | 'github-stars' | 'github-repos' | 'gitlab' | 'email' | 'zentao' | 'settings'
  activeGitlabConfigId?: string
  fallbackEmoji: boolean
  frequentSort: boolean
  zentaoAssignedToMeOnly: boolean
  zentaoResolvedByMeOnly: boolean
  githubStarredSort: GithubStarredSort
}

export type GithubStarredSort = {
  field: 'name' | 'stargazerCount' | 'trend' | 'starredAt' | 'lastCommitAt'
  direction: 'asc' | 'desc'
}

export const defaultUiSettings: UiSettings = {
  activeContent: 'workspace',
  fallbackEmoji: false,
  frequentSort: false,
  zentaoAssignedToMeOnly: true,
  zentaoResolvedByMeOnly: false,
  githubStarredSort: { field: 'starredAt', direction: 'desc' },
}

type WorkspaceBackup = {
  version: number
  space_list: Array<{
    id: string
    name: string
  }>
  spaces: Record<
    string,
    {
      id: string
      name: string
      groups: Array<{
        id: string
        name: string
        tabs: Array<{
          id: string
          title: string
          url: string
          favIconUrl?: string
          click: Record<string, number>
          total: number
        }>
      }>
    }
  >
}

type BookmarkSyncSettings = {
  syncRootId?: string
  activeSpaceId?: string
  collapsedGroupIds?: string[]
  migrationCompletedAt?: string
}

type FaviconCache = Record<
  string,
  {
    url: string
    icon: string
  }
>

type BookmarkClickStatsMap = Record<string, BookmarkClickStats>

type SyncRootCandidate = {
  id: string
  label: string
  recommended: boolean
}

const defaultState = (): WorkspaceState => ({
  activeSpaceId: 'space-default',
  spaces: [
    {
      id: 'space-default',
      name: '工作台',
      groups: [
        {
          id: 'group-inbox',
          name: '待整理',
          collapsed: false,
          items: [],
        },
        {
          id: 'group-focus',
          name: '本周常用',
          collapsed: false,
          items: [],
        },
      ],
    },
  ],
})

const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local

const isExtensionStorageEnvironment = () => hasChromeStorage()

export async function loadUiSettings(): Promise<UiSettings> {
  try {
    const stored =
      hasChromeStorage() ?
        (await chrome.storage.local.get(UI_SETTINGS_KEY))[UI_SETTINGS_KEY]
      : JSON.parse(window.localStorage.getItem(UI_SETTINGS_KEY) ?? 'null')
    const storedContent = isRecord(stored) ? stored.activeContent : undefined
    const activeContent = storedContent === 'github' ? 'github-stars' : storedContent

    return {
      activeContent:
        activeContent === 'github-stars'
        || activeContent === 'github-repos'
        || activeContent === 'gitlab'
        || activeContent === 'email'
        || activeContent === 'zentao'
        || activeContent === 'settings'
          ? activeContent
          : 'workspace',
      activeGitlabConfigId:
        isRecord(stored) && typeof stored.activeGitlabConfigId === 'string'
          ? stored.activeGitlabConfigId
          : undefined,
      fallbackEmoji:
        isRecord(stored) && typeof stored.fallbackEmoji === 'boolean' ?
          stored.fallbackEmoji
        : defaultUiSettings.fallbackEmoji,
      frequentSort:
        isRecord(stored) && typeof stored.frequentSort === 'boolean' ?
          stored.frequentSort
        : defaultUiSettings.frequentSort,
      zentaoAssignedToMeOnly:
        isRecord(stored) && typeof stored.zentaoAssignedToMeOnly === 'boolean' ?
          stored.zentaoAssignedToMeOnly
        : defaultUiSettings.zentaoAssignedToMeOnly,
      zentaoResolvedByMeOnly: isRecord(stored) && stored.zentaoResolvedByMeOnly === true,
      githubStarredSort: parseGithubStarredSort(
        isRecord(stored) ? stored.githubStarredSort : undefined,
      ),
    }
  } catch {
    return defaultUiSettings
  }
}

export async function saveUiSettings(settings: UiSettings) {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [UI_SETTINGS_KEY]: settings })
    return
  }

  window.localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(settings))
}

function parseGithubStarredSort(input: unknown): GithubStarredSort {
  if (
    !isRecord(input)
    || typeof input.field !== 'string'
    || !['name', 'stargazerCount', 'trend', 'starredAt', 'lastCommitAt'].includes(input.field)
    || (input.direction !== 'asc' && input.direction !== 'desc')
  ) {
    return defaultUiSettings.githubStarredSort
  }

  return {
    field: input.field as GithubStarredSort['field'],
    direction: input.direction,
  }
}

async function loadBookmarkClickStats(): Promise<BookmarkClickStatsMap> {
  try {
    const stored =
      hasChromeStorage() ?
        (await chrome.storage.local.get(CLICK_STATS_KEY))[CLICK_STATS_KEY]
      : JSON.parse(window.localStorage.getItem(CLICK_STATS_KEY) ?? 'null')

    if (!isRecord(stored)) {
      return {}
    }

    return Object.fromEntries(
      Object.entries(stored).map(([bookmarkId, stats]) => [
        bookmarkId,
        normalizeBookmarkClickStats(isRecord(stats) ? stats.click : undefined),
      ]),
    )
  } catch {
    return {}
  }
}

async function saveBookmarkClickStats(stats: BookmarkClickStatsMap) {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [CLICK_STATS_KEY]: stats })
    return
  }

  window.localStorage.setItem(CLICK_STATS_KEY, JSON.stringify(stats))
}

export async function saveWorkspaceClickStats(workspace: WorkspaceState) {
  const normalizedWorkspace = normalizeWorkspaceClickStats(workspace)
  const stats = Object.fromEntries(
    normalizedWorkspace.spaces.flatMap((space) =>
      space.groups.flatMap((group) =>
        group.items.map((bookmark) => [
          bookmark.id,
          {
            click: bookmark.click,
            total: bookmark.total,
          },
        ]),
      ),
    ),
  )

  await saveBookmarkClickStats(stats)
  return normalizedWorkspace
}

export const hasBookmarkSync = () =>
  typeof chrome !== 'undefined' && !!chrome.bookmarks && !!chrome.storage?.local

const normalizeState = (input: WorkspaceState | null | undefined): WorkspaceState => {
  if (!input?.spaces?.length) {
    return defaultState()
  }

  const activeSpaceId =
    input.spaces.find((space) => space.id === input.activeSpaceId)?.id ?? input.spaces[0].id

  return {
    activeSpaceId,
    spaces: input.spaces.map((space) => ({
      ...space,
      groups: (space.groups ?? []).map((group) => ({
        ...group,
        items: (group.items ?? []).map((bookmark) => ({
          ...bookmark,
          ...normalizeBookmarkClickStats(bookmark.click),
        })),
      })),
    })),
  }
}

export async function loadState(): Promise<WorkspaceState> {
  if (hasBookmarkSync()) {
    return loadBookmarkState()
  }

  if (isExtensionStorageEnvironment()) {
    throw new Error('缺少 bookmarks 权限，无法使用收藏夹同步')
  }

  return loadLegacyState()
}

export async function saveState(state: WorkspaceState) {
  const nextState = normalizeState(state)

  if (hasBookmarkSync()) {
    await saveSyncSettings({
      ...(await loadSyncSettings()),
      activeSpaceId: nextState.activeSpaceId,
      collapsedGroupIds: nextState.spaces.flatMap((space) =>
        space.groups.filter((group) => group.collapsed).map((group) => group.id),
      ),
    })
    return
  }

  if (isExtensionStorageEnvironment()) {
    throw new Error('缺少 bookmarks 权限，无法保存收藏夹同步状态')
  }

  await saveLegacyState(nextState)
}

export async function addSpaceToBookmarks(name: string) {
  const rootId = await ensureSyncRootId()
  return createBookmarkNode({
    parentId: rootId,
    title: name,
  })
}

export async function addGroupToBookmarks(spaceId: string, name: string, index?: number) {
  return createBookmarkNode({
    parentId: spaceId,
    title: name,
    index,
  })
}

export async function addBookmarkToGroup(groupId: string, bookmark: Bookmark, index?: number) {
  const node = await createBookmarkNode({
    parentId: groupId,
    title: bookmark.name,
    url: bookmark.url,
    index,
  })

  const clickStats = await loadBookmarkClickStats()
  clickStats[node.id] = normalizeBookmarkClickStats(bookmark.click)
  await saveBookmarkClickStats(clickStats)
  await cacheBookmarkIcon(bookmark.url, bookmark.icon)

  return node
}

export async function renameBookmarkNode(id: string, name: string) {
  await updateBookmarkNode(id, { title: name })
}

export async function updateBookmarkNodeFromDraft(id: string, draft: BookmarkDraft) {
  const url = normalizeUrl(draft.url)
  await updateBookmarkNode(id, {
    title: draft.name.trim() || deriveNameFromUrl(url),
    url,
  })
}

export async function removeBookmarkNode(id: string) {
  await removeBookmark(id)
  const clickStats = await loadBookmarkClickStats()
  delete clickStats[id]
  await saveBookmarkClickStats(clickStats)
}

export async function removeBookmarkTreeNode(id: string) {
  await removeBookmarkTree(id)
}

export async function moveBookmarkNode(id: string, parentId: string, index: number) {
  await moveBookmark(id, {
    parentId,
    index: Math.max(0, index),
  })
}

export async function moveSpaceNode(id: string, index: number) {
  await moveBookmarkNode(id, await ensureSyncRootId(), index)
}

export async function replaceSyncRootWithWorkspace(state: WorkspaceState) {
  const rootId = await ensureSyncRootId()
  await clearBookmarkFolder(rootId)
  await saveFaviconCache({})
  await populateSyncRoot(rootId, normalizeState(state), true)
  await saveSyncSettings({
    ...(await loadSyncSettings()),
    activeSpaceId: undefined,
    collapsedGroupIds: [],
  })
}

export function subscribeToWorkspaceChanges(onChange: () => void) {
  if (!hasBookmarkSync()) {
    return () => undefined
  }

  let timer: number | undefined
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(onChange, 180)
  }

  chrome.bookmarks.onCreated.addListener(schedule)
  chrome.bookmarks.onRemoved.addListener(schedule)
  chrome.bookmarks.onChanged.addListener(schedule)
  chrome.bookmarks.onMoved.addListener(schedule)
  chrome.bookmarks.onChildrenReordered.addListener(schedule)

  return () => {
    window.clearTimeout(timer)
    chrome.bookmarks.onCreated.removeListener(schedule)
    chrome.bookmarks.onRemoved.removeListener(schedule)
    chrome.bookmarks.onChanged.removeListener(schedule)
    chrome.bookmarks.onMoved.removeListener(schedule)
    chrome.bookmarks.onChildrenReordered.removeListener(schedule)
  }
}

export function exportWorkspaceBackup(state: WorkspaceState): WorkspaceBackup {
  const normalizedState = normalizeWorkspaceClickStats(normalizeState(state))

  return {
    version: Date.now(),
    space_list: normalizedState.spaces.map((space) => ({
      id: space.id,
      name: space.name,
    })),
    spaces: Object.fromEntries(
      normalizedState.spaces.map((space) => [
        space.id,
        {
          id: space.id,
          name: space.name,
          groups: space.groups.map((group) => ({
            id: group.id,
            name: group.name,
            tabs: group.items.map((item) => ({
              id: item.id,
              title: item.name,
              url: item.url,
              ...(item.icon ? { favIconUrl: item.icon } : {}),
              click: item.click,
              total: item.total,
            })),
          })),
        },
      ]),
    ),
  }
}

export function importWorkspaceBackup(input: unknown): WorkspaceState {
  const backup = parseWorkspaceBackup(input)
  const spaces = backup.space_list.map((spaceRef) => {
    const space = backup.spaces[spaceRef.id]

    return {
      id: space.id,
      name: space.name,
      groups: space.groups.map((group) => ({
        id: group.id,
        name: group.name,
        collapsed: false,
        items: group.tabs.map((tab) => ({
          id: tab.id,
          name: tab.title,
          url: tab.url,
          icon: tab.favIconUrl || faviconFromUrl(tab.url),
          click: tab.click,
          total: tab.total,
        })),
      })),
    }
  })

  return normalizeState({
    activeSpaceId: spaces[0]?.id ?? '',
    spaces,
  })
}

export function createBookmarkFromTab(tab: BrowserTab): Bookmark {
  return {
    id: crypto.randomUUID(),
    name: tab.title.trim() || deriveNameFromUrl(tab.url),
    url: tab.url,
    icon: tab.favIconUrl || faviconFromUrl(tab.url),
    click: {},
    total: 0,
  }
}

export async function cacheBrowserTabFavicons(tabs: BrowserTab[]) {
  if (!hasChromeStorage()) {
    return false
  }

  const cache = await loadFaviconCache()
  const nextCache = { ...cache }
  const seenCacheKeys = new Set<string>()
  let changed = false

  for (const tab of tabs) {
    const cacheKey = faviconCacheKey(tab.url)
    const icon = tab.favIconUrl
    if (
      !cacheKey ||
      seenCacheKeys.has(cacheKey) ||
      !icon ||
      icon === faviconFromUrl(tab.url)
    ) {
      continue
    }

    seenCacheKeys.add(cacheKey)
    if (cache[cacheKey]?.icon === icon) {
      continue
    }

    nextCache[cacheKey] = {
      url: faviconPageUrl(tab.url) ?? tab.url,
      icon,
    }
    changed = true
  }

  if (changed) {
    await saveFaviconCache(nextCache)
  }

  return changed
}

export function createBookmarkFromDraft(draft: BookmarkDraft): Bookmark {
  const url = normalizeUrl(draft.url)

  return {
    id: crypto.randomUUID(),
    name: draft.name.trim() || deriveNameFromUrl(url),
    url,
    icon: faviconFromUrl(url),
    click: {},
    total: 0,
  }
}

export function updateBookmarkFromDraft(bookmark: Bookmark, draft: BookmarkDraft): Bookmark {
  const url = normalizeUrl(draft.url)

  return {
    ...bookmark,
    name: draft.name.trim() || deriveNameFromUrl(url),
    url,
    icon: faviconFromUrl(url),
  }
}

export function countBookmarks(space: Space) {
  return space.groups.reduce((total, group) => total + group.items.length, 0)
}

async function loadBookmarkState(): Promise<WorkspaceState> {
  const settings = await loadSyncSettings()
  const syncRootId = await resolveSyncRootId(settings)
  const root = await getBookmarkSubTree(syncRootId)
  const legacyState = await loadLegacyState()
  const hasLegacyData = workspaceHasUserData(legacyState)

  if (!root.children?.length) {
    if (hasLegacyData && !settings.migrationCompletedAt) {
      const shouldMigrate = window.confirm('检测到旧版本地工作台数据。是否迁移到书签栏中的 mytab 收藏夹？')

      if (shouldMigrate) {
        await populateSyncRoot(root.id, legacyState)
      } else {
        await populateSyncRoot(root.id, defaultState())
      }

      await saveSyncSettings({
        ...settings,
        syncRootId: root.id,
        migrationCompletedAt: new Date().toISOString(),
      })
    } else {
      await populateSyncRoot(root.id, defaultState())
    }

    return loadBookmarkStateFromRoot(
      await getBookmarkSubTree(root.id),
      await loadSyncSettings(),
      await loadFaviconCache(),
    )
  }

  if (!(root.children ?? []).some((node) => !node.url)) {
    await populateSyncRoot(root.id, defaultState())
    return loadBookmarkStateFromRoot(await getBookmarkSubTree(root.id), settings, await loadFaviconCache())
  }

  if (hasLegacyData && !settings.migrationCompletedAt) {
    const shouldReplace = window.confirm('mytab 收藏夹已有内容。是否用旧版本地工作台数据替换其中全部内容？')

    if (shouldReplace) {
      await clearBookmarkFolder(root.id)
      await populateSyncRoot(root.id, legacyState)
    }

    await saveSyncSettings({
      ...settings,
      syncRootId: root.id,
      migrationCompletedAt: new Date().toISOString(),
    })
    return loadBookmarkStateFromRoot(
      await getBookmarkSubTree(root.id),
      await loadSyncSettings(),
      await loadFaviconCache(),
    )
  }

  return loadBookmarkStateFromRoot(root, settings, await loadFaviconCache())
}

async function resolveSyncRootId(settings: BookmarkSyncSettings) {
  if (settings.syncRootId) {
    const existing = await getBookmarkNode(settings.syncRootId).catch(() => null)
    if (existing && !existing.url) {
      return existing.id
    }

    if (!window.confirm('mytab 同步目录已被删除。是否在书签栏第一个位置重新创建？')) {
      throw new Error('mytab 同步目录不可用')
    }
  }

  const candidates = await findSyncRootCandidates()
  const selectedId = selectSyncRootCandidate(candidates)
  const root =
    selectedId ?
      await getBookmarkNode(selectedId)
    : await createDefaultSyncRoot()

  await saveSyncSettings({
    ...settings,
    syncRootId: root.id,
  })

  return root.id
}

async function createDefaultSyncRoot() {
  const bookmarksBar = await getBookmarksBar()

  return createBookmarkNode({
    parentId: bookmarksBar.id,
    title: SYNC_ROOT_TITLE,
    index: 0,
  })
}

async function findSyncRootCandidates(): Promise<SyncRootCandidate[]> {
  const [tree, bookmarksBar] = await Promise.all([getBookmarkTree(), getBookmarksBar()])
  const candidates: SyncRootCandidate[] = []

  const visit = (node: chrome.bookmarks.BookmarkTreeNode, path: string[]) => {
    const nextPath = node.title ? [...path, node.title] : path

    if (!node.url && node.title === SYNC_ROOT_TITLE) {
      candidates.push({
        id: node.id,
        label: nextPath.join(' / ') || SYNC_ROOT_TITLE,
        recommended: node.parentId === bookmarksBar.id && node.index === 0,
      })
    }

    node.children?.forEach((child) => visit(child, nextPath))
  }

  tree.forEach((node) => visit(node, []))

  return candidates
}

function selectSyncRootCandidate(candidates: SyncRootCandidate[]) {
  if (candidates.length === 0) {
    return null
  }

  if (candidates.length === 1) {
    return candidates[0].id
  }

  const recommendedIndex = Math.max(0, candidates.findIndex((candidate) => candidate.recommended))
  const options = candidates
    .map((candidate, index) => `${index + 1}. ${candidate.label}${candidate.recommended ? '（推荐）' : ''}`)
    .join('\n')
  const answer = window.prompt(`找到多个 mytab 收藏夹。请输入要使用的编号：\n${options}`, String(recommendedIndex + 1))
  if (answer === null) {
    throw new Error('需要选择一个 mytab 同步目录')
  }

  const index = Number.parseInt(answer, 10) - 1
  if (!candidates[index]) {
    throw new Error('选择的 mytab 同步目录编号无效')
  }

  return candidates[index].id
}

async function loadBookmarkStateFromRoot(
  root: chrome.bookmarks.BookmarkTreeNode,
  settings: BookmarkSyncSettings,
  faviconCache: FaviconCache,
): Promise<WorkspaceState> {
  const clickStats = await loadBookmarkClickStats()
  const collapsedGroupIds = new Set(settings.collapsedGroupIds ?? [])
  const unsupportedItemCount = (root.children ?? []).filter((node) => !!node.url).length
  const spaces = (root.children ?? [])
    .filter((node) => !node.url)
    .map((spaceNode) => ({
      id: spaceNode.id,
      name: spaceNode.title || '未命名空间',
      unsupportedItemCount: countUnsupportedSpaceItems(spaceNode),
      groups: (spaceNode.children ?? [])
        .filter((node) => !node.url)
        .map((groupNode) => ({
          id: groupNode.id,
          name: groupNode.title || '未命名分组',
          collapsed: collapsedGroupIds.has(groupNode.id),
          unsupportedItemCount: countUnsupportedGroupItems(groupNode),
          items: (groupNode.children ?? [])
            .filter((node) => !!node.url)
            .map((bookmarkNode) => ({
              id: bookmarkNode.id,
              name: bookmarkNode.title || deriveNameFromUrl(bookmarkNode.url as string),
              url: bookmarkNode.url as string,
              icon: resolveBookmarkIcon(bookmarkNode, faviconCache),
              ...(clickStats[bookmarkNode.id] ?? { click: {}, total: 0 }),
            })),
        })),
    }))

  if (!spaces.length) {
    return defaultState()
  }

  const workspace = {
    activeSpaceId:
      spaces.find((space) => space.id === settings.activeSpaceId)?.id ?? spaces[0].id,
    spaces,
    unsupportedItemCount,
  }

  await saveWorkspaceClickStats(workspace)
  return workspace
}

function countUnsupportedSpaceItems(spaceNode: chrome.bookmarks.BookmarkTreeNode) {
  return (spaceNode.children ?? []).filter((node) => !!node.url).length
}

function countUnsupportedGroupItems(groupNode: chrome.bookmarks.BookmarkTreeNode) {
  return (groupNode.children ?? []).filter((node) => !node.url).length
}

async function populateSyncRoot(rootId: string, state: WorkspaceState, replaceClickStats = false) {
  const clickStats = replaceClickStats ? {} : await loadBookmarkClickStats()

  for (const space of normalizeState(state).spaces) {
    const spaceNode = await createBookmarkNode({
      parentId: rootId,
      title: space.name,
    })

    for (const group of space.groups) {
      const groupNode = await createBookmarkNode({
        parentId: spaceNode.id,
        title: group.name,
      })

      for (const item of group.items) {
        const bookmarkNode = await createBookmarkNode({
          parentId: groupNode.id,
          title: item.name,
          url: item.url,
        })
        clickStats[bookmarkNode.id] = normalizeBookmarkClickStats(item.click)
        await cacheBookmarkIcon(item.url, item.icon)
      }
    }
  }

  await saveBookmarkClickStats(clickStats)
}

async function clearBookmarkFolder(folderId: string) {
  const root = await getBookmarkSubTree(folderId)
  const children = [...(root.children ?? [])].sort((first, second) => (second.index ?? 0) - (first.index ?? 0))

  for (const child of children) {
    if (child.url) {
      await removeBookmark(child.id)
    } else {
      await removeBookmarkTree(child.id)
    }
  }
}

async function ensureSyncRootId() {
  const settings = await loadSyncSettings()
  return resolveSyncRootId(settings)
}

async function loadLegacyState(): Promise<WorkspaceState> {
  if (hasChromeStorage()) {
    const stored = await chrome.storage.local.get(STORAGE_KEY)
    return normalizeState(stored[STORAGE_KEY] as WorkspaceState | undefined)
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return normalizeState(raw ? (JSON.parse(raw) as WorkspaceState) : undefined)
  } catch {
    return defaultState()
  }
}

async function saveLegacyState(state: WorkspaceState) {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: state })
    return
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

function workspaceHasUserData(state: WorkspaceState) {
  const normalizedState = normalizeState(state)
  const defaultWorkspace = defaultState()

  if (normalizedState.spaces.some((space) => space.groups.some((group) => group.items.length > 0))) {
    return true
  }

  return JSON.stringify(normalizedState.spaces) !== JSON.stringify(defaultWorkspace.spaces)
}

async function loadSyncSettings(): Promise<BookmarkSyncSettings> {
  if (!hasChromeStorage()) {
    return {}
  }

  const stored = await chrome.storage.local.get(SYNC_SETTINGS_KEY)
  const settings = stored[SYNC_SETTINGS_KEY]

  if (!isRecord(settings)) {
    return {}
  }

  return {
    syncRootId: typeof settings.syncRootId === 'string' ? settings.syncRootId : undefined,
    activeSpaceId: typeof settings.activeSpaceId === 'string' ? settings.activeSpaceId : undefined,
    collapsedGroupIds:
      Array.isArray(settings.collapsedGroupIds) ?
        settings.collapsedGroupIds.filter((id): id is string => typeof id === 'string')
      : undefined,
    migrationCompletedAt:
      typeof settings.migrationCompletedAt === 'string' ? settings.migrationCompletedAt : undefined,
  }
}

async function saveSyncSettings(settings: BookmarkSyncSettings) {
  await chrome.storage.local.set({ [SYNC_SETTINGS_KEY]: settings })
}

function getBookmarkTree(): Promise<chrome.bookmarks.BookmarkTreeNode[]> {
  return new Promise((resolve) => {
    chrome.bookmarks.getTree((tree) => resolve(tree))
  })
}

async function getBookmarksBar() {
  const tree = await getBookmarkTree()
  const bookmarksBar = tree[0]?.children?.[0]

  if (!bookmarksBar) {
    throw new Error('无法找到书签栏')
  }

  return bookmarksBar
}

function getBookmarkNode(id: string): Promise<chrome.bookmarks.BookmarkTreeNode> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.get(id, (nodes) => {
      const error = chrome.runtime.lastError
      if (error || !nodes[0]) {
        reject(new Error(error?.message ?? '收藏夹节点不存在'))
        return
      }

      resolve(nodes[0])
    })
  })
}

function getBookmarkSubTree(id: string): Promise<chrome.bookmarks.BookmarkTreeNode> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getSubTree(id, (nodes) => {
      const error = chrome.runtime.lastError
      if (error || !nodes[0]) {
        reject(new Error(error?.message ?? '收藏夹目录不存在'))
        return
      }

      resolve(nodes[0])
    })
  })
}

function createBookmarkNode(
  bookmark: chrome.bookmarks.CreateDetails,
): Promise<chrome.bookmarks.BookmarkTreeNode> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.create(bookmark, (node) => {
      const error = chrome.runtime.lastError
      if (error || !node) {
        reject(new Error(error?.message ?? '创建收藏夹项目失败'))
        return
      }

      resolve(node)
    })
  })
}

function updateBookmarkNode(
  id: string,
  changes: { title?: string; url?: string },
): Promise<chrome.bookmarks.BookmarkTreeNode> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.update(id, changes, (node) => {
      const error = chrome.runtime.lastError
      if (error || !node) {
        reject(new Error(error?.message ?? '更新收藏夹项目失败'))
        return
      }

      resolve(node)
    })
  })
}

function removeBookmark(id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.remove(id, () => {
      const error = chrome.runtime.lastError
      if (error) {
        reject(new Error(error.message))
        return
      }

      resolve()
    })
  })
}

function removeBookmarkTree(id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.removeTree(id, () => {
      const error = chrome.runtime.lastError
      if (error) {
        reject(new Error(error.message))
        return
      }

      resolve()
    })
  })
}

function moveBookmark(
  id: string,
  destination: { parentId?: string; index?: number },
): Promise<chrome.bookmarks.BookmarkTreeNode> {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.move(id, destination, (node) => {
      const error = chrome.runtime.lastError
      if (error || !node) {
        reject(new Error(error?.message ?? '移动收藏夹项目失败'))
        return
      }

      resolve(node)
    })
  })
}

function normalizeUrl(input: string) {
  const trimmed = input.trim()
  const url = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`

  return new URL(url).toString()
}

function deriveNameFromUrl(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return '新标签'
  }
}

export function faviconFromUrl(url: string) {
  try {
    const normalized = new URL(url)

    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      const faviconUrl = new URL(chrome.runtime.getURL('_favicon/'))
      faviconUrl.searchParams.set('pageUrl', normalized.toString())
      faviconUrl.searchParams.set('size', '64')

      return faviconUrl.toString()
    }

    return `https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(normalized.origin)}`
  } catch {
    return undefined
  }
}

function faviconCacheKey(url: string) {
  try {
    const normalized = new URL(url)
    return normalized.host.toLowerCase() || normalized.protocol.toLowerCase()
  } catch {
    return undefined
  }
}

function faviconPageUrl(url: string) {
  try {
    const normalized = new URL(url)
    return normalized.origin === 'null' ? normalized.toString() : `${normalized.origin}/`
  } catch {
    return undefined
  }
}

async function loadFaviconCache(): Promise<FaviconCache> {
  if (!hasChromeStorage()) {
    return {}
  }

  const stored = await chrome.storage.local.get(FAVICON_CACHE_KEY)
  const cache = stored[FAVICON_CACHE_KEY]

  if (!isRecord(cache)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(cache).flatMap(([, entry]) => {
      if (!isRecord(entry) || typeof entry.url !== 'string' || typeof entry.icon !== 'string') {
        return []
      }

      const cacheKey = faviconCacheKey(entry.url)
      if (!cacheKey) {
        return []
      }

      return [[cacheKey, { url: faviconPageUrl(entry.url) ?? entry.url, icon: entry.icon }]]
    }),
  )
}

async function saveFaviconCache(cache: FaviconCache) {
  if (!hasChromeStorage()) {
    return
  }

  await chrome.storage.local.set({ [FAVICON_CACHE_KEY]: cache })
}

async function cacheBookmarkIcon(url: string, icon: string | undefined) {
  const cacheKey = faviconCacheKey(url)
  if (!cacheKey || !icon || icon === faviconFromUrl(url)) {
    return
  }

  const cache = await loadFaviconCache()
  await saveFaviconCache({
    ...cache,
    [cacheKey]: {
      url: faviconPageUrl(url) ?? url,
      icon,
    },
  })
}

function resolveBookmarkIcon(bookmarkNode: chrome.bookmarks.BookmarkTreeNode, faviconCache: FaviconCache) {
  const url = bookmarkNode.url
  if (!url) {
    return undefined
  }

  const cacheKey = faviconCacheKey(url)
  const cached = cacheKey ? faviconCache[cacheKey] : undefined
  if (cached) {
    return cached.icon
  }

  return faviconFromUrl(url)
}

function parseWorkspaceBackup(input: unknown): WorkspaceBackup {
  if (!isRecord(input)) {
    throw new Error('导入文件不是有效的工作区备份')
  }

  if (typeof input.version !== 'number') {
    throw new Error('导入文件缺少有效版本号')
  }

  if (!Array.isArray(input.space_list) || input.space_list.length === 0) {
    throw new Error('导入文件至少需要包含一个空间')
  }

  if (!isRecord(input.spaces)) {
    throw new Error('导入文件缺少空间内容')
  }

  const rawSpaces = input.spaces
  const spaceList = input.space_list.map((entry) => parseSpaceRef(entry))
  const spaces = Object.fromEntries(
    spaceList.map((spaceRef) => {
      const rawSpace = rawSpaces[spaceRef.id]
      if (!isRecord(rawSpace)) {
        throw new Error(`导入文件缺少空间「${spaceRef.name}」的内容`)
      }

      const space = parseBackupSpace(rawSpace)
      if (space.id !== spaceRef.id) {
        throw new Error(`导入文件中的空间「${spaceRef.name}」编号不一致`)
      }

      return [spaceRef.id, space]
    }),
  )

  return {
    version: input.version,
    space_list: spaceList,
    spaces,
  }
}

function parseSpaceRef(input: unknown) {
  if (!isRecord(input) || typeof input.id !== 'string' || typeof input.name !== 'string') {
    throw new Error('导入文件包含无效空间')
  }

  return {
    id: input.id,
    name: input.name,
  }
}

function parseBackupSpace(input: Record<string, unknown>) {
  if (typeof input.id !== 'string' || typeof input.name !== 'string' || !Array.isArray(input.groups)) {
    throw new Error('导入文件包含无效空间内容')
  }

  return {
    id: input.id,
    name: input.name,
    groups: input.groups.map((group) => parseBackupGroup(group)),
  }
}

function parseBackupGroup(input: unknown) {
  if (!isRecord(input) || typeof input.id !== 'string' || typeof input.name !== 'string' || !Array.isArray(input.tabs)) {
    throw new Error('导入文件包含无效分组')
  }

  return {
    id: input.id,
    name: input.name,
    tabs: input.tabs.map((tab) => parseBackupTab(tab)),
  }
}

function parseBackupTab(input: unknown) {
  if (!isRecord(input) || typeof input.id !== 'string' || typeof input.title !== 'string' || typeof input.url !== 'string') {
    throw new Error('导入文件包含无效标签')
  }

  const stats = normalizeBookmarkClickStats(input.click)

  return {
    id: input.id,
    title: input.title,
    url: input.url,
    favIconUrl: typeof input.favIconUrl === 'string' ? input.favIconUrl : undefined,
    click: stats.click,
    total: stats.total,
  }
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
