export type BrowserTab = {
  id: number
  title: string
  url: string
  favIconUrl?: string
}

const hasChromeTabs = () => typeof chrome !== 'undefined' && !!chrome.tabs

const isCollectableUrl = (url?: string) => {
  if (!url) {
    return false
  }

  return /^(https?:\/\/|file:\/\/)/i.test(url)
}

const queryTabs = async (): Promise<chrome.tabs.Tab[]> =>
  new Promise((resolve) => {
    if (!hasChromeTabs()) {
      resolve([])
      return
    }

    chrome.tabs.query({ currentWindow: true }, (tabs) => resolve(tabs))
  })

const getCurrentTabId = async (): Promise<number | undefined> =>
  new Promise((resolve) => {
    if (!hasChromeTabs()) {
      resolve(undefined)
      return
    }

    chrome.tabs.getCurrent((tab) => resolve(tab?.id))
  })

export async function getOpenTabs(): Promise<BrowserTab[]> {
  if (!hasChromeTabs()) {
    return []
  }

  const [tabs, currentTabId] = await Promise.all([queryTabs(), getCurrentTabId()])
  const extensionBase = chrome.runtime.getURL('')

  return tabs
    .filter(
      (tab) =>
        tab.id !== currentTabId &&
        isCollectableUrl(tab.url) &&
        !(tab.url?.startsWith(extensionBase) ?? false),
    )
    .map((tab) => ({
      id: tab.id as number,
      title: tab.title?.trim() || '未命名标签',
      url: tab.url as string,
      favIconUrl: tab.favIconUrl,
    }))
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
  chrome.tabs.onUpdated.addListener(handleUpdated)

  return () => {
    chrome.tabs.onCreated.removeListener(onChange)
    chrome.tabs.onRemoved.removeListener(onChange)
    chrome.tabs.onActivated.removeListener(onChange)
    chrome.tabs.onUpdated.removeListener(handleUpdated)
  }
}
