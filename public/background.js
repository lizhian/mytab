const extensionBase = chrome.runtime.getURL('')
const isNewTabUrl = (url) => url === 'chrome://newtab/'
const isMytabPage = (tab) =>
  tab.url?.startsWith(extensionBase) ||
  tab.pendingUrl?.startsWith(extensionBase) ||
  isNewTabUrl(tab.url) ||
  isNewTabUrl(tab.pendingUrl)

const closeOtherMytabPages = async (currentTab) => {
  if (typeof currentTab.id !== 'number' || typeof currentTab.windowId !== 'number') {
    return
  }

  const tabs = await chrome.tabs.query({ windowId: currentTab.windowId })
  const duplicateTabIds = tabs
    .filter((tab) => typeof tab.id === 'number' && tab.id !== currentTab.id && isMytabPage(tab))
    .map((tab) => tab.id)

  if (duplicateTabIds.length > 0) {
    await chrome.tabs.remove(duplicateTabIds)
  }
}

chrome.tabs.onCreated.addListener((tab) => {
  if (!isMytabPage(tab)) {
    return
  }

  void closeOtherMytabPages(tab)
})

chrome.tabs.onUpdated.addListener((_, changeInfo, tab) => {
  if (!changeInfo.url && !isMytabPage(tab)) {
    return
  }

  if (isMytabPage(tab)) {
    void closeOtherMytabPages(tab)
  }
})
