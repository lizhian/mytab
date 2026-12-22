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
}

export const ORGANIZE_OPEN_TABS_COMMAND = 'organize-open-tabs'

export type OrganizeOpenTabsOptions = {
  windowId?: number
  lastFocusedWindow?: boolean
}

const TAB_MOVE_DEBOUNCE_MS = 80

const hasChromeTabs = () => typeof chrome !== 'undefined' && !!chrome.tabs
const hasChromeCommands = () => typeof chrome !== 'undefined' && !!chrome.commands
const organizeTabsInFlight = new Map<string, Promise<BrowserTab[]>>()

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

const getDomainSortKey = (url: string): DomainSortKey => {
  try {
    const parsedUrl = new URL(url)
    const hostname = parsedUrl.hostname.toLowerCase().replace(/\.$/, '')

    if (!hostname) {
      return {
        baseDomain: parsedUrl.protocol.replace(/:$/, '') || url.toLowerCase(),
        secondLevelDomain: '',
        thirdLevelDomain: '',
      }
    }

    const parts = hostname.split('.').filter(Boolean)

    if (parts.length <= 1) {
      return {
        baseDomain: parts[0] ?? hostname,
        secondLevelDomain: '',
        thirdLevelDomain: '',
      }
    }

    return {
      baseDomain: parts.slice(-2).join('.'),
      secondLevelDomain: parts.length >= 3 ? parts.slice(-3).join('.') : '',
      thirdLevelDomain: parts.length >= 4 ? parts.slice(-4).join('.') : '',
    }
  } catch {
    return {
      baseDomain: url.toLowerCase(),
      secondLevelDomain: '',
      thirdLevelDomain: '',
    }
  }
}

const compareDomainSortKeys = (left: DomainSortKey, right: DomainSortKey) =>
  domainCollator.compare(left.baseDomain, right.baseDomain) ||
  domainCollator.compare(left.secondLevelDomain, right.secondLevelDomain) ||
  domainCollator.compare(left.thirdLevelDomain, right.thirdLevelDomain)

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
    const sortedTabs = tabs.sort((left, right) => left.index - right.index)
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

    return getOpenTabs(queryInfo, shouldExcludeCurrentTab)
  })()

  const tracked = run.finally(() => {
    if (organizeTabsInFlight.get(inFlightKey) === tracked) {
      organizeTabsInFlight.delete(inFlightKey)
    }
  })
  organizeTabsInFlight.set(inFlightKey, tracked)
  return tracked
}

export async function getOrganizeTabsShortcut(): Promise<string> {
  if (!hasChromeCommands()) {
    return ''
  }

  return new Promise((resolve) => {
    chrome.commands.getAll((commands) => {
      if (chrome.runtime?.lastError) {
        resolve('')
        return
      }

      const command = commands.find((item) => item.name === ORGANIZE_OPEN_TABS_COMMAND)
      resolve(command?.shortcut?.trim() ?? '')
    })
  })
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
