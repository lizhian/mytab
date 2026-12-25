export type BrowserTab = {
  id: number
  title: string
  url: string
  pinned: boolean
  favIconUrl?: string
}

type SortableChromeTab = {
  originalOrder: number
  tab: chrome.tabs.Tab
}

type DomainSortKey = {
  baseDomain: string
  secondLevelDomain: string
  thirdLevelDomain: string
  pathSegments: string[]
}

export const ORGANIZE_OPEN_TABS_COMMAND = 'organize-open-tabs'
export const GROUP_OPEN_TABS_COMMAND = 'group-open-tabs-by-domain'

export type OrganizeOpenTabsOptions = {
  windowId?: number
  lastFocusedWindow?: boolean
}

const TAB_MOVE_DEBOUNCE_MS = 80
const MIN_AUTO_GROUP_TAB_COUNT = 3
const AUTO_TAB_GROUP_COLORS: readonly `${chrome.tabGroups.Color}`[] = [
  'blue',
  'cyan',
  'green',
  'orange',
  'pink',
  'purple',
  'red',
  'yellow',
]
const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  'com.cn',
  'net.cn',
  'org.cn',
  'gov.cn',
  'edu.cn',
  'ac.cn',
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'me.uk',
  'net.uk',
  'co.jp',
  'ne.jp',
  'or.jp',
  'go.jp',
  'ac.jp',
  'ed.jp',
  'gr.jp',
  'com.hk',
  'org.hk',
  'edu.hk',
  'gov.hk',
  'net.hk',
  'com.tw',
  'org.tw',
  'edu.tw',
  'gov.tw',
  'net.tw',
  'com.mo',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'gov.au',
  'co.nz',
  'org.nz',
  'govt.nz',
  'ac.nz',
  'com.sg',
  'org.sg',
  'edu.sg',
  'gov.sg',
  'com.my',
  'org.my',
  'edu.my',
  'gov.my',
  'co.kr',
  'or.kr',
  'go.kr',
  'ac.kr',
  'co.in',
  'org.in',
  'gov.in',
  'ac.in',
  'co.id',
  'or.id',
  'ac.id',
  'go.id',
  'com.vn',
  'org.vn',
  'edu.vn',
  'gov.vn',
  'com.ph',
  'org.ph',
  'co.th',
  'or.th',
  'ac.th',
  'go.th',
  'com.br',
  'org.br',
  'gov.br',
  'edu.br',
  'com.mx',
  'org.mx',
  'gob.mx',
  'edu.mx',
  'com.ar',
  'com.co',
  'com.pe',
  'com.tr',
  'co.za',
  'co.il',
  'com.ua',
  'com.pl',
  'cc.cd',
  'us.si',
])

const hasChromeTabs = () => typeof chrome !== 'undefined' && !!chrome.tabs
const hasChromeTabGroups = () =>
  hasChromeTabs() && typeof chrome.tabs.group === 'function' && !!chrome.tabGroups
const canManageTabGroups = () =>
  hasChromeTabGroups() && typeof chrome.tabs.ungroup === 'function'
const hasChromeCommands = () => typeof chrome !== 'undefined' && !!chrome.commands
const organizeTabsInFlight = new Map<string, Promise<BrowserTab[]>>()
const groupTabsInFlight = new Map<string, Promise<BrowserTab[]>>()

const domainCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
})

const isCollectableUrl = (url?: string) => {
  if (!url) {
    return false
  }

  return /^(https?:\/\/|file:\/\/)/i.test(url)
}

const isHttpUrl = (url?: string) => Boolean(url && /^https?:\/\//i.test(url))

const isIpv6Hostname = (hostname: string) =>
  hostname.includes(':') || (hostname.startsWith('[') && hostname.endsWith(']'))

const isIpv4Hostname = (hostname: string) => {
  const octets = hostname.split('.')
  return (
    octets.length === 4 &&
    octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
  )
}

const isUngroupedTab = (tab: chrome.tabs.Tab) => {
  const noGroupId =
    typeof chrome !== 'undefined' && typeof chrome.tabGroups?.TAB_GROUP_ID_NONE === 'number'
      ? chrome.tabGroups.TAB_GROUP_ID_NONE
      : -1
  return typeof tab.groupId !== 'number' || tab.groupId === noGroupId || tab.groupId < 0
}

const getTabGroupColorForDomain = (domain: string): `${chrome.tabGroups.Color}` => {
  let hash = 2_166_136_261
  for (const character of domain) {
    hash ^= character.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16_777_619)
  }
  return AUTO_TAB_GROUP_COLORS[(hash >>> 0) % AUTO_TAB_GROUP_COLORS.length]
}

const getTabGroupTitleForDomain = (baseDomain: string) =>
  baseDomain.replace(/\.(?:com\.cn|com)$/i, '') || baseDomain

const resolveTabQuery = (options?: OrganizeOpenTabsOptions): chrome.tabs.QueryInfo => {
  if (typeof options?.windowId === 'number') {
    return { windowId: options.windowId }
  }

  if (options?.lastFocusedWindow) {
    return { lastFocusedWindow: true }
  }

  return { currentWindow: true }
}

const queryTabs = async (
  queryInfo: chrome.tabs.QueryInfo = { currentWindow: true },
): Promise<chrome.tabs.Tab[]> =>
  new Promise((resolve) => {
    if (!hasChromeTabs()) {
      resolve([])
      return
    }

    chrome.tabs.query(queryInfo, (tabs) => resolve(tabs))
  })

const getCurrentTabId = async (): Promise<number | undefined> =>
  new Promise((resolve) => {
    if (!hasChromeTabs()) {
      resolve(undefined)
      return
    }

    chrome.tabs.getCurrent((tab) => resolve(tab?.id))
  })

const getCurrentTab = async (): Promise<chrome.tabs.Tab | undefined> =>
  new Promise((resolve) => {
    if (!hasChromeTabs()) {
      resolve(undefined)
      return
    }

    chrome.tabs.getCurrent((tab) => resolve(tab))
  })

const moveChromeTab = async (tabId: number, index: number): Promise<void> =>
  new Promise((resolve, reject) => {
    chrome.tabs.move(tabId, { index }, () => {
      const error = chrome.runtime.lastError
      if (error) {
        reject(new Error(error.message))
        return
      }

      resolve()
    })
  })

const queryTabGroups = async (
  queryInfo: chrome.tabGroups.QueryInfo,
): Promise<chrome.tabGroups.TabGroup[]> =>
  new Promise((resolve, reject) => {
    chrome.tabGroups.query(queryInfo, (groups) => {
      const error = chrome.runtime?.lastError
      if (error) {
        reject(new Error(error.message))
        return
      }

      resolve(groups)
    })
  })

const groupChromeTabs = async (options: chrome.tabs.GroupOptions): Promise<number> =>
  new Promise((resolve, reject) => {
    chrome.tabs.group(options, (groupId) => {
      const error = chrome.runtime?.lastError
      if (error) {
        reject(new Error(error.message))
        return
      }

      resolve(groupId)
    })
  })

const updateChromeTabGroup = async (
  groupId: number,
  updateProperties: chrome.tabGroups.UpdateProperties,
): Promise<chrome.tabGroups.TabGroup | undefined> =>
  new Promise((resolve, reject) => {
    chrome.tabGroups.update(groupId, updateProperties, (group) => {
      const error = chrome.runtime?.lastError
      if (error) {
        reject(new Error(error.message))
        return
      }

      resolve(group)
    })
  })

const ungroupChromeTabs = async (tabIds: [number, ...number[]]): Promise<void> =>
  new Promise((resolve, reject) => {
    chrome.tabs.ungroup(tabIds, () => {
      const error = chrome.runtime?.lastError
      if (error) {
        reject(new Error(error.message))
        return
      }

      resolve()
    })
  })

const isCollectableTab = (tab: chrome.tabs.Tab, currentTabId: number | undefined, extensionBase: string) =>
  typeof tab.id === 'number' &&
  tab.id !== currentTabId &&
  isCollectableUrl(tab.url) &&
  !isMytabPage(tab, extensionBase)

const toBrowserTab = (tab: chrome.tabs.Tab): BrowserTab => ({
  id: tab.id as number,
  title: tab.title?.trim() || '未命名标签',
  url: tab.url as string,
  pinned: Boolean(tab.pinned),
  favIconUrl: tab.favIconUrl,
})

const isNewTabUrl = (url?: string) => url === 'chrome://newtab/'

export const isMytabPage = (tab: chrome.tabs.Tab, extensionBase: string) =>
  tab.url?.startsWith(extensionBase) ||
  tab.pendingUrl?.startsWith(extensionBase) ||
  isNewTabUrl(tab.url) ||
  isNewTabUrl(tab.pendingUrl)

const decodePathSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const getPathSegments = (parsedUrl: URL) =>
  parsedUrl.pathname.split('/').filter(Boolean).map(decodePathSegment)

const getDomainSortKey = (url: string): DomainSortKey => {
  try {
    const parsedUrl = new URL(url)
    const hostname = parsedUrl.hostname.toLowerCase().replace(/\.$/, '')
    const pathSegments = getPathSegments(parsedUrl)

    if (!hostname) {
      return {
        baseDomain: parsedUrl.protocol.replace(/:$/, '') || url.toLowerCase(),
        secondLevelDomain: '',
        thirdLevelDomain: '',
        pathSegments,
      }
    }

    if (isIpv6Hostname(hostname)) {
      return {
        baseDomain: hostname,
        secondLevelDomain: '',
        thirdLevelDomain: '',
        pathSegments,
      }
    }

    if (isIpv4Hostname(hostname)) {
      return {
        baseDomain: hostname.split('.').slice(0, 3).join('.'),
        secondLevelDomain: hostname,
        thirdLevelDomain: '',
        pathSegments,
      }
    }

    const parts = hostname.split('.').filter(Boolean)

    if (parts.length <= 1) {
      return {
        baseDomain: parts[0] ?? hostname,
        secondLevelDomain: '',
        thirdLevelDomain: '',
        pathSegments,
      }
    }

    const baseLabelCount =
      parts.length >= 3 && MULTI_PART_PUBLIC_SUFFIXES.has(parts.slice(-2).join('.')) ? 3 : 2

    return {
      baseDomain: parts.slice(-baseLabelCount).join('.'),
      secondLevelDomain:
        parts.length >= baseLabelCount + 1 ? parts.slice(-(baseLabelCount + 1)).join('.') : '',
      thirdLevelDomain:
        parts.length >= baseLabelCount + 2 ? parts.slice(-(baseLabelCount + 2)).join('.') : '',
      pathSegments,
    }
  } catch {
    return {
      baseDomain: url.toLowerCase(),
      secondLevelDomain: '',
      thirdLevelDomain: '',
      pathSegments: [],
    }
  }
}

const comparePathSegments = (left: string[], right: string[]) => {
  const sharedLength = Math.min(left.length, right.length)
  for (let index = 0; index < sharedLength; index += 1) {
    const difference = domainCollator.compare(left[index], right[index])
    if (difference !== 0) {
      return difference
    }
  }

  return left.length - right.length
}

const compareDomainSortKeys = (left: DomainSortKey, right: DomainSortKey) =>
  domainCollator.compare(left.baseDomain, right.baseDomain) ||
  domainCollator.compare(left.secondLevelDomain, right.secondLevelDomain) ||
  domainCollator.compare(left.thirdLevelDomain, right.thirdLevelDomain) ||
  comparePathSegments(left.pathSegments, right.pathSegments)

const sortTabsByDomain = (tabs: SortableChromeTab[]) =>
  [...tabs].sort((left, right) => {
    const leftUrl = left.tab.url ?? ''
    const rightUrl = right.tab.url ?? ''

    return (
      compareDomainSortKeys(getDomainSortKey(leftUrl), getDomainSortKey(rightUrl)) ||
      left.originalOrder - right.originalOrder
    )
  })

const organizeTabPartitionByDomain = (
  tabs: chrome.tabs.Tab[],
  currentTabId: number | undefined,
  extensionBase: string,
) => {
  const sortedCollectableTabs = sortTabsByDomain(
    tabs
      .filter((tab) => isCollectableTab(tab, currentTabId, extensionBase))
      .map((tab) => ({ originalOrder: tab.index, tab })),
  )
  let collectableIndex = 0

  return tabs.map((tab) => {
    if (!isCollectableTab(tab, currentTabId, extensionBase)) {
      return tab
    }

    const nextTab = sortedCollectableTabs[collectableIndex]?.tab ?? tab
    collectableIndex += 1

    return nextTab
  })
}

async function moveTabsToOrder(originalTabs: chrome.tabs.Tab[], orderedTabs: chrome.tabs.Tab[]) {
  const tabs = originalTabs.filter((tab) => typeof tab.id === 'number')
  if (tabs.length < 2) {
    return
  }

  const ordered = orderedTabs.filter((tab) => typeof tab.id === 'number')
  if (ordered.every((tab, index) => tab.id === tabs[index].id)) {
    return
  }

  const targetIndexes = tabs.map((tab) => tab.index).sort((left, right) => left - right)

  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const tabId = ordered[index].id
    if (typeof tabId === 'number') {
      await moveChromeTab(tabId, targetIndexes[index])
    }
  }
}

export async function getOpenTabs(
  queryInfo: chrome.tabs.QueryInfo = { currentWindow: true },
  excludeCurrentTab = true,
): Promise<BrowserTab[]> {
  if (!hasChromeTabs()) {
    return []
  }

  const [tabs, currentTabId] = await Promise.all([
    queryTabs(queryInfo),
    excludeCurrentTab ? getCurrentTabId() : Promise.resolve(undefined),
  ])
  const extensionBase = chrome.runtime.getURL('')

  return tabs
    .filter((tab) => isCollectableTab(tab, currentTabId, extensionBase))
    .sort((left, right) => left.index - right.index)
    .map(toBrowserTab)
}

export async function closeOtherMytabPages(): Promise<void> {
  if (!hasChromeTabs()) {
    return
  }

  const currentTab = await getCurrentTab()
  const extensionBase = chrome.runtime.getURL('')
  if (typeof currentTab?.id !== 'number' || !isMytabPage(currentTab, extensionBase)) {
    return
  }

  try {
    const tabs = await queryTabs()
    const duplicateTabIds = tabs
      .filter(
        (tab) =>
          typeof tab.id === 'number' &&
          tab.id !== currentTab.id &&
          isMytabPage(tab, extensionBase),
      )
      .map((tab) => tab.id as number)

    if (duplicateTabIds.length > 0) {
      await chrome.tabs.remove(duplicateTabIds)
    }
  } catch {
    return
  }
}

const getGroupedTabIds = (tabs: chrome.tabs.Tab[]): number[] =>
  tabs
    .filter((tab) => typeof tab.id === 'number' && !isUngroupedTab(tab))
    .map((tab) => tab.id as number)

const ungroupTabsIfAny = async (tabs: chrome.tabs.Tab[]): Promise<boolean> => {
  if (typeof chrome.tabs.ungroup !== 'function') {
    return false
  }

  const groupedTabIds = getGroupedTabIds(tabs)
  if (groupedTabIds.length === 0) {
    return false
  }

  await ungroupChromeTabs(groupedTabIds as [number, ...number[]])
  return true
}

const sortOpenTabsByDomain = async (
  tabs: chrome.tabs.Tab[],
  currentTabId: number | undefined,
  extensionBase: string,
): Promise<void> => {
  const sortedTabs = [...tabs].sort((left, right) => left.index - right.index)
  const pinnedTabs = sortedTabs.filter((tab) => tab.pinned)
  const unpinnedTabs = sortedTabs.filter((tab) => !tab.pinned)

  await moveTabsToOrder(
    pinnedTabs,
    organizeTabPartitionByDomain(pinnedTabs, currentTabId, extensionBase),
  )
  await moveTabsToOrder(
    unpinnedTabs,
    organizeTabPartitionByDomain(unpinnedTabs, currentTabId, extensionBase),
  )
}

const applyDomainTabGroups = async ({
  tabs,
  currentTabId,
  extensionBase,
  windowId,
  ungroupWhenUnchanged,
}: {
  tabs: chrome.tabs.Tab[]
  currentTabId: number | undefined
  extensionBase: string
  windowId?: number
  ungroupWhenUnchanged: boolean
}): Promise<void> => {
  const sortedTabs = [...tabs].sort((left, right) => left.index - right.index)
  if (sortedTabs.length === 0) {
    return
  }

  const targetWindowId =
    windowId ?? sortedTabs.find((tab) => typeof tab.windowId === 'number')?.windowId

  const leftmostIndexByGroupId = new Map<number, number>()
  for (const tab of sortedTabs) {
    if (
      typeof tab.groupId === 'number' &&
      !isUngroupedTab(tab) &&
      !leftmostIndexByGroupId.has(tab.groupId)
    ) {
      leftmostIndexByGroupId.set(tab.groupId, tab.index)
    }
  }

  const existingGroups =
    typeof targetWindowId === 'number' ? await queryTabGroups({ windowId: targetWindowId }) : []
  const sortedExistingGroups = [...existingGroups].sort((left, right) => {
    const leftIndex = leftmostIndexByGroupId.get(left.id) ?? Number.MAX_SAFE_INTEGER
    const rightIndex = leftmostIndexByGroupId.get(right.id) ?? Number.MAX_SAFE_INTEGER
    return leftIndex - rightIndex || left.id - right.id
  })
  const existingGroupByDomain = new Map<string, chrome.tabGroups.TabGroup>()
  for (const group of sortedExistingGroups) {
    const normalizedTitle = group.title?.trim().toLowerCase()
    if (normalizedTitle && !existingGroupByDomain.has(normalizedTitle)) {
      existingGroupByDomain.set(normalizedTitle, group)
    }
  }

  const tabIdsByDomain = new Map<string, number[]>()
  for (const tab of sortedTabs) {
    if (
      typeof tab.id !== 'number' ||
      tab.id === currentTabId ||
      tab.pinned ||
      !isUngroupedTab(tab) ||
      !isHttpUrl(tab.url) ||
      isMytabPage(tab, extensionBase)
    ) {
      continue
    }

    const { baseDomain } = getDomainSortKey(tab.url as string)
    if (!baseDomain) {
      continue
    }

    const domainTabIds = tabIdsByDomain.get(baseDomain)
    if (domainTabIds) {
      domainTabIds.push(tab.id)
    } else {
      tabIdsByDomain.set(baseDomain, [tab.id])
    }
  }

  let didGroupChange = false

  for (const [baseDomain, tabIds] of tabIdsByDomain) {
    if (tabIds.length === 0) {
      continue
    }

    const nonEmptyTabIds = tabIds as [number, ...number[]]
    const groupTitle = getTabGroupTitleForDomain(baseDomain)
    const existingGroup =
      existingGroupByDomain.get(groupTitle) ?? existingGroupByDomain.get(baseDomain)
    if (existingGroup) {
      await groupChromeTabs({
        groupId: existingGroup.id,
        tabIds: nonEmptyTabIds,
      })
      didGroupChange = true
      continue
    }

    if (tabIds.length < MIN_AUTO_GROUP_TAB_COUNT) {
      continue
    }

    const groupId = await groupChromeTabs(
      typeof targetWindowId === 'number'
        ? { tabIds: nonEmptyTabIds, createProperties: { windowId: targetWindowId } }
        : { tabIds: nonEmptyTabIds },
    )
    await updateChromeTabGroup(groupId, {
      title: groupTitle,
      color: getTabGroupColorForDomain(baseDomain),
      collapsed: false,
    })
    didGroupChange = true
  }

  if (ungroupWhenUnchanged && !didGroupChange) {
    await ungroupTabsIfAny(sortedTabs)
  }
}

export function organizeOpenTabsByDomain(options?: OrganizeOpenTabsOptions): Promise<BrowserTab[]> {
  if (!hasChromeTabs()) {
    return Promise.resolve([])
  }

  const inFlightKey =
    typeof options?.windowId === 'number'
      ? `window:${options.windowId}`
      : options?.lastFocusedWindow
        ? 'lastFocused'
        : 'current'
  const existing = organizeTabsInFlight.get(inFlightKey)
  if (existing) {
    return existing
  }

  const queryInfo = resolveTabQuery(options)
  const shouldExcludeCurrentTab = typeof options?.windowId !== 'number' && !options?.lastFocusedWindow

  const run = (async () => {
    const [tabs, currentTabId] = await Promise.all([
      queryTabs(queryInfo),
      shouldExcludeCurrentTab ? getCurrentTabId() : Promise.resolve(undefined),
    ])
    const extensionBase = chrome.runtime.getURL('')
    const sortedTabs = [...tabs].sort((left, right) => left.index - right.index)
    const hasExistingGroups = canManageTabGroups() && getGroupedTabIds(sortedTabs).length > 0

    if (!hasExistingGroups) {
      await sortOpenTabsByDomain(sortedTabs, currentTabId, extensionBase)
      return getOpenTabs(queryInfo, shouldExcludeCurrentTab)
    }

    const targetWindowId =
      options?.windowId ?? sortedTabs.find((tab) => typeof tab.windowId === 'number')?.windowId
    const windowQueryInfo =
      typeof targetWindowId === 'number' ? { windowId: targetWindowId } : queryInfo

    await ungroupTabsIfAny(sortedTabs)

    const tabsAfterUngroup = await queryTabs(windowQueryInfo)
    await sortOpenTabsByDomain(tabsAfterUngroup, currentTabId, extensionBase)

    const tabsAfterSort = await queryTabs(windowQueryInfo)
    await applyDomainTabGroups({
      tabs: tabsAfterSort,
      currentTabId,
      extensionBase,
      windowId: targetWindowId,
      ungroupWhenUnchanged: false,
    })

    return getOpenTabs(windowQueryInfo, shouldExcludeCurrentTab)
  })()

  const tracked = run.finally(() => {
    if (organizeTabsInFlight.get(inFlightKey) === tracked) {
      organizeTabsInFlight.delete(inFlightKey)
    }
  })
  organizeTabsInFlight.set(inFlightKey, tracked)
  return tracked
}

export function groupOpenTabsByDomain(options?: OrganizeOpenTabsOptions): Promise<BrowserTab[]> {
  if (!hasChromeTabs()) {
    return Promise.resolve([])
  }

  const inFlightKey =
    typeof options?.windowId === 'number'
      ? `window:${options.windowId}`
      : options?.lastFocusedWindow
        ? 'lastFocused'
        : 'current'
  const existing = groupTabsInFlight.get(inFlightKey)
  if (existing) {
    return existing
  }

  const queryInfo = resolveTabQuery(options)
  const shouldExcludeCurrentTab = typeof options?.windowId !== 'number' && !options?.lastFocusedWindow

  if (!hasChromeTabGroups()) {
    return getOpenTabs(queryInfo, shouldExcludeCurrentTab)
  }

  const run = (async () => {
    const [tabs, currentTabId] = await Promise.all([
      queryTabs(queryInfo),
      shouldExcludeCurrentTab ? getCurrentTabId() : Promise.resolve(undefined),
    ])
    if (tabs.length === 0) {
      return []
    }

    const extensionBase = chrome.runtime.getURL('')
    await applyDomainTabGroups({
      tabs,
      currentTabId,
      extensionBase,
      windowId: options?.windowId,
      ungroupWhenUnchanged: true,
    })

    return getOpenTabs(queryInfo, shouldExcludeCurrentTab)
  })()

  const tracked = run.finally(() => {
    if (groupTabsInFlight.get(inFlightKey) === tracked) {
      groupTabsInFlight.delete(inFlightKey)
    }
  })
  groupTabsInFlight.set(inFlightKey, tracked)
  return tracked
}

async function getCommandShortcut(commandName: string): Promise<string> {
  if (!hasChromeCommands()) {
    return ''
  }

  return new Promise((resolve) => {
    chrome.commands.getAll((commands) => {
      if (chrome.runtime?.lastError) {
        resolve('')
        return
      }

      const command = commands.find((item) => item.name === commandName)
      resolve(command?.shortcut?.trim() ?? '')
    })
  })
}

export function getOrganizeTabsShortcut(): Promise<string> {
  return getCommandShortcut(ORGANIZE_OPEN_TABS_COMMAND)
}

export function getGroupTabsShortcut(): Promise<string> {
  return getCommandShortcut(GROUP_OPEN_TABS_COMMAND)
}

export async function removeBrowserTab(tabId: number) {
  if (!hasChromeTabs()) {
    return
  }

  await chrome.tabs.remove(tabId)
}

export async function openUrlsInBackground(urls: string[]) {
  if (!hasChromeTabs()) {
    return
  }

  await Promise.allSettled(urls.map((url) => chrome.tabs.create({ url, active: false })))
}

export function subscribeToTabChanges(onChange: () => void) {
  if (!hasChromeTabs()) {
    return () => undefined
  }

  let moveTimer: ReturnType<typeof setTimeout> | null = null

  const scheduleMovedRefresh = () => {
    if (moveTimer !== null) {
      clearTimeout(moveTimer)
    }

    moveTimer = setTimeout(() => {
      moveTimer = null
      onChange()
    }, TAB_MOVE_DEBOUNCE_MS)
  }

  const handleUpdated = (
    _: number,
    changeInfo: chrome.tabs.OnUpdatedInfo,
    tab: chrome.tabs.Tab,
  ) => {
    if (changeInfo.title || changeInfo.url || changeInfo.favIconUrl || tab.status === 'complete') {
      onChange()
    }
  }

  chrome.tabs.onCreated.addListener(onChange)
  chrome.tabs.onRemoved.addListener(onChange)
  chrome.tabs.onActivated.addListener(onChange)
  chrome.tabs.onMoved.addListener(scheduleMovedRefresh)
  chrome.tabs.onUpdated.addListener(handleUpdated)

  return () => {
    if (moveTimer !== null) {
      clearTimeout(moveTimer)
      moveTimer = null
    }

    chrome.tabs.onCreated.removeListener(onChange)
    chrome.tabs.onRemoved.removeListener(onChange)
    chrome.tabs.onActivated.removeListener(onChange)
    chrome.tabs.onMoved.removeListener(scheduleMovedRefresh)
    chrome.tabs.onUpdated.removeListener(handleUpdated)
  }
}
