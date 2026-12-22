import {
  GROUP_OPEN_TABS_COMMAND,
  groupOpenTabsByDomain,
  isMytabPage,
  ORGANIZE_OPEN_TABS_COMMAND,
  organizeOpenTabsByDomain,
} from './lib/chrome-tabs'

const extensionBase = chrome.runtime.getURL('')

const closeOtherMytabPages = async (currentTab: chrome.tabs.Tab) => {
  if (typeof currentTab.id !== 'number' || typeof currentTab.windowId !== 'number') {
    return
  }

  const tabs = await chrome.tabs.query({ windowId: currentTab.windowId })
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
}

chrome.tabs.onCreated.addListener((tab) => {
  if (!isMytabPage(tab, extensionBase)) {
    return
  }

  void closeOtherMytabPages(tab).catch(() => undefined)
})

chrome.tabs.onUpdated.addListener((_, changeInfo, tab) => {
  if (!changeInfo.url && !isMytabPage(tab, extensionBase)) {
    return
  }

  if (isMytabPage(tab, extensionBase)) {
    void closeOtherMytabPages(tab).catch(() => undefined)
  }
})

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === ORGANIZE_OPEN_TABS_COMMAND) {
    void organizeOpenTabsByDomain({
      windowId: tab?.windowId,
      lastFocusedWindow: true,
    }).catch(() => undefined)
    return
  }

  if (command === GROUP_OPEN_TABS_COMMAND) {
    void groupOpenTabsByDomain({
      windowId: tab?.windowId,
      lastFocusedWindow: true,
    }).catch(() => undefined)
  }
})
