const isNamedMytab = (tab) => tab.title?.trim().toLowerCase() === 'mytab'

const closeOtherMytabPages = async (currentTab) => {
  if (typeof currentTab.id !== 'number' || typeof currentTab.windowId !== 'number') {
    return
  }

  const tabs = await chrome.tabs.query({ windowId: currentTab.windowId })
  const duplicateTabIds = tabs
    .filter((tab) => typeof tab.id === 'number' && tab.id !== currentTab.id && isNamedMytab(tab))
    .map((tab) => tab.id)

  if (duplicateTabIds.length > 0) {
    await chrome.tabs.remove(duplicateTabIds)
  }
}

chrome.tabs.onCreated.addListener((tab) => {
  if (!isNamedMytab(tab)) {
    return
  }

  void closeOtherMytabPages(tab)
})

chrome.tabs.onUpdated.addListener((_, changeInfo, tab) => {
  if (!changeInfo.title && !isNamedMytab(tab)) {
    return
  }

  if (isNamedMytab(tab)) {
    void closeOtherMytabPages(tab)
  }
})
