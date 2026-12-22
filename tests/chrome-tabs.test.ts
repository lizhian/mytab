import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getGroupTabsShortcut,
  getOrganizeTabsShortcut,
  GROUP_OPEN_TABS_COMMAND,
  groupOpenTabsByDomain,
  ORGANIZE_OPEN_TABS_COMMAND,
  organizeOpenTabsByDomain,
  subscribeToTabChanges,
} from '../src/lib/chrome-tabs.ts'

type MockTab = {
  id: number
  index: number
  windowId?: number
  groupId?: number
  pinned: boolean
  title: string
  url: string
}

type MockTabGroup = {
  id: number
  windowId: number
  title?: string
  color: `${chrome.tabGroups.Color}`
  collapsed: boolean
  shared: boolean
}

const withMockChrome = async (value: unknown, run: () => Promise<void> | void) => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  if (value === undefined) {
    Reflect.deleteProperty(globalThis, 'chrome')
  } else {
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value,
    })
  }

  try {
    await run()
  } finally {
    if (originalChrome) {
      Object.defineProperty(globalThis, 'chrome', originalChrome)
    } else {
      Reflect.deleteProperty(globalThis, 'chrome')
    }
  }
}

test('organizeOpenTabsByDomain supports background mode with windowId and lastFocusedWindow fallback', async () => {
  const extensionBase = 'chrome-extension://mytab-test/'
  const queries: chrome.tabs.QueryInfo[] = []
  let getCurrentCalls = 0
  let tabs: MockTab[] = [
    { id: 1, index: 0, pinned: true, title: 'Pinned Zeta', url: 'https://zeta.example/' },
    { id: 2, index: 1, pinned: true, title: 'Pinned Alpha', url: 'https://alpha.example/' },
    { id: 3, index: 2, pinned: false, title: 'Active Zeta', url: 'https://z.example/' },
    { id: 4, index: 3, pinned: false, title: 'Mytab', url: `${extensionBase}index.html` },
    { id: 5, index: 4, pinned: false, title: 'Settings', url: 'chrome://settings/' },
    { id: 6, index: 5, pinned: false, title: 'New Tab', url: 'chrome://newtab/' },
    { id: 7, index: 6, pinned: false, title: 'Alpha', url: 'https://a.example/' },
  ]

  const runtime = {
    lastError: undefined as { message: string } | undefined,
    getURL: (path: string) => `${extensionBase}${path}`,
  }

  await withMockChrome(
    {
      runtime,
      tabs: {
        query: (queryInfo: chrome.tabs.QueryInfo, callback: (result: MockTab[]) => void) => {
          queries.push(queryInfo)
          callback(tabs.map((tab) => ({ ...tab })))
        },
        getCurrent: (callback: (tab: MockTab | undefined) => void) => {
          getCurrentCalls += 1
          callback(tabs.find((tab) => tab.id === 3))
        },
        move: (tabId: number, moveProperties: { index: number }, callback: () => void) => {
          const movingTab = tabs.find((tab) => tab.id === tabId)
          if (movingTab) {
            const withoutTab = tabs
              .filter((tab) => tab.id !== tabId)
              .sort((left, right) => left.index - right.index)
            withoutTab.splice(moveProperties.index, 0, movingTab)
            tabs = withoutTab.map((tab, index) => ({ ...tab, index }))
          }
          callback()
        },
      },
    },
    async () => {
      const organized = await organizeOpenTabsByDomain({ windowId: 7, lastFocusedWindow: true })

      assert.deepEqual(queries, [{ windowId: 7 }, { windowId: 7 }])
      assert.equal(getCurrentCalls, 0)
      assert.deepEqual(
        tabs.map((tab) => tab.id),
        [2, 1, 7, 4, 5, 6, 3],
      )
      assert.deepEqual(
        organized.map((tab) => tab.id),
        [2, 1, 7, 3],
      )

      queries.length = 0
      await organizeOpenTabsByDomain({ lastFocusedWindow: true })
      assert.deepEqual(queries, [{ lastFocusedWindow: true }, { lastFocusedWindow: true }])
      assert.equal(getCurrentCalls, 0)
    },
  )
})

test('organizeOpenTabsByDomain deduplicates concurrent calls per window and recovers after completion or failure', async () => {
  const extensionBase = 'chrome-extension://mytab-test/'
  const tabsByWindow = new Map<number, MockTab[]>([
    [
      1,
      [
        { id: 1, index: 0, pinned: false, title: 'Zeta', url: 'https://zeta.example/' },
        { id: 2, index: 1, pinned: false, title: 'Alpha', url: 'https://alpha.example/' },
        { id: 99, index: 2, pinned: false, title: 'Mytab', url: `${extensionBase}index.html` },
      ],
    ],
    [
      2,
      [
        { id: 11, index: 0, pinned: false, title: 'Delta', url: 'https://delta.example/' },
        { id: 12, index: 1, pinned: false, title: 'Beta', url: 'https://beta.example/' },
      ],
    ],
  ])
  const moves: Array<{ tabId: number; index: number }> = []
  const queryCounts = new Map<number, number>()
  const pendingReleases: Array<() => void> = []
  const pausedTabs = new Set<number>([99, 12])
  let failNextMove = false

  const runtime = {
    lastError: undefined as { message: string } | undefined,
    getURL: (path: string) => `${extensionBase}${path}`,
  }

  await withMockChrome(
    {
      runtime,
      tabs: {
        query: (queryInfo: chrome.tabs.QueryInfo, callback: (result: MockTab[]) => void) => {
          const windowId = queryInfo.windowId ?? 1
          queryCounts.set(windowId, (queryCounts.get(windowId) ?? 0) + 1)
          const windowTabs = tabsByWindow.get(windowId) ?? []
          callback(windowTabs.map((tab) => ({ ...tab })))
        },
        getCurrent: (callback: (tab: MockTab) => void) => {
          callback({ id: 99, index: 2, pinned: false, title: 'Mytab', url: `${extensionBase}index.html` })
        },
        move: (tabId: number, moveProperties: { index: number }, callback: () => void) => {
          moves.push({ tabId, index: moveProperties.index })

          const completeMove = () => {
            if (failNextMove) {
              failNextMove = false
              runtime.lastError = { message: 'tab closed' }
              callback()
              runtime.lastError = undefined
              return
            }

            for (const [windowId, windowTabs] of tabsByWindow.entries()) {
              const movingTab = windowTabs.find((tab) => tab.id === tabId)
              if (movingTab) {
                const withoutTab = windowTabs
                  .filter((tab) => tab.id !== tabId)
                  .sort((left, right) => left.index - right.index)
                withoutTab.splice(moveProperties.index, 0, movingTab)
                tabsByWindow.set(
                  windowId,
                  withoutTab.map((tab, index) => ({ ...tab, index })),
                )
                break
              }
            }
            callback()
          }

          if (pausedTabs.delete(tabId)) {
            pendingReleases.push(completeMove)
            return
          }

          completeMove()
        },
      },
    },
    async () => {
      const firstWin1 = organizeOpenTabsByDomain({ windowId: 1 })
      const secondWin1 = organizeOpenTabsByDomain({ windowId: 1 })
      const win2 = organizeOpenTabsByDomain({ windowId: 2 })

      await new Promise<void>((resolve) => {
        setImmediate(resolve)
      })

      assert.equal(secondWin1, firstWin1)
      assert.notEqual(win2, firstWin1)
      assert.equal(queryCounts.get(1), 1)
      assert.equal(queryCounts.get(2), 1)
      assert.equal(pendingReleases.length, 2)

      while (pendingReleases.length > 0) {
        pendingReleases.shift()?.()
      }

      const [firstWin1Result, secondWin1Result, win2Result] = await Promise.all([
        firstWin1,
        secondWin1,
        win2,
      ])

      assert.deepEqual(firstWin1Result, secondWin1Result)
      assert.deepEqual(
        firstWin1Result.map((tab) => tab.url),
        ['https://alpha.example/', 'https://zeta.example/'],
      )
      assert.deepEqual(
        win2Result.map((tab) => tab.url),
        ['https://beta.example/', 'https://delta.example/'],
      )

      tabsByWindow.set(1, [
        { id: 1, index: 0, pinned: false, title: 'Zeta', url: 'https://zeta.example/' },
        { id: 2, index: 1, pinned: false, title: 'Alpha', url: 'https://alpha.example/' },
        { id: 99, index: 2, pinned: false, title: 'Mytab', url: `${extensionBase}index.html` },
      ])
      failNextMove = true
      await assert.rejects(() => organizeOpenTabsByDomain({ windowId: 1 }), /tab closed/)

      const retryResult = await organizeOpenTabsByDomain({ windowId: 1 })
      assert.deepEqual(
        retryResult.map((tab) => tab.url),
        ['https://alpha.example/', 'https://zeta.example/'],
      )
      assert.equal(moves.length, 9)
    },
  )
})

test('getOrganizeTabsShortcut resolves configured shortcuts and handles errors or missing APIs', async () => {
  await withMockChrome(undefined, async () => {
    assert.equal(await getOrganizeTabsShortcut(), '')
  })

  const runtime = { lastError: undefined as { message: string } | undefined }
  let commands: chrome.commands.Command[] = [
    { name: 'other', shortcut: 'Ctrl+K' },
    { name: ORGANIZE_OPEN_TABS_COMMAND, shortcut: ' ⌥⇧O ' },
  ]

  await withMockChrome(
    {
      runtime,
      commands: {
        getAll: (callback: (result: chrome.commands.Command[]) => void) => {
          callback(commands)
        },
      },
    },
    async () => {
      assert.equal(await getOrganizeTabsShortcut(), '⌥⇧O')

      commands = [{ name: ORGANIZE_OPEN_TABS_COMMAND, shortcut: '' }]
      assert.equal(await getOrganizeTabsShortcut(), '')

      runtime.lastError = { message: 'commands unavailable' }
      commands = [{ name: ORGANIZE_OPEN_TABS_COMMAND, shortcut: '⌥⇧O' }]
      assert.equal(await getOrganizeTabsShortcut(), '')
      runtime.lastError = undefined
    },
  )
})

test('subscribeToTabChanges debounces rapid onMoved bursts and cleans up timers and listeners', async () => {
  const createEvent = <T extends (...args: never[]) => void>() => {
    const listeners = new Set<T>()
    return {
      listeners,
      event: {
        addListener: (listener: T) => {
          listeners.add(listener)
        },
        removeListener: (listener: T) => {
          listeners.delete(listener)
        },
      },
    }
  }

  const onCreated = createEvent<() => void>()
  const onRemoved = createEvent<() => void>()
  const onActivated = createEvent<() => void>()
  const onMoved = createEvent<() => void>()
  const onUpdated = createEvent<
    (tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) => void
  >()

  await withMockChrome(
    {
      tabs: {
        onCreated: onCreated.event,
        onRemoved: onRemoved.event,
        onActivated: onActivated.event,
        onMoved: onMoved.event,
        onUpdated: onUpdated.event,
      },
    },
    async () => {
      let calls = 0
      const unsubscribe = subscribeToTabChanges(() => {
        calls += 1
      })

      for (const listener of onMoved.listeners) {
        listener()
        listener()
        listener()
      }
      assert.equal(calls, 0)

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 120)
      })
      assert.equal(calls, 1)

      for (const listener of onMoved.listeners) {
        listener()
      }
      unsubscribe()

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 120)
      })
      assert.equal(calls, 1)
      assert.equal(onCreated.listeners.size, 0)
      assert.equal(onRemoved.listeners.size, 0)
      assert.equal(onActivated.listeners.size, 0)
      assert.equal(onMoved.listeners.size, 0)
      assert.equal(onUpdated.listeners.size, 0)
    },
  )
})

test('organizeOpenTabsByDomain and groupOpenTabsByDomain preserve multi-part suffixes, IPv4, IPv6, and localhost as baseDomain', async () => {
  const extensionBase = 'chrome-extension://mytab-test/'
  let tabs: MockTab[] = [
    { id: 1, index: 0, windowId: 5, groupId: -1, pinned: false, title: 'Alpha A', url: 'https://a.alpha.com.cn/' },
    { id: 2, index: 1, windowId: 5, groupId: -1, pinned: false, title: 'Localhost', url: 'http://localhost:5173/' },
    { id: 3, index: 2, windowId: 5, groupId: -1, pinned: false, title: 'IPv4 B', url: 'http://192.168.1.10:3000/' },
    { id: 4, index: 3, windowId: 5, groupId: -1, pinned: false, title: 'Beta', url: 'https://beta.com.cn/' },
    { id: 5, index: 4, windowId: 5, groupId: -1, pinned: false, title: 'Alpha B', url: 'https://b.alpha.com.cn/' },
    { id: 6, index: 5, windowId: 5, groupId: -1, pinned: false, title: 'IPv4 A', url: 'http://10.0.1.10:8080/' },
    { id: 7, index: 6, windowId: 5, groupId: -1, pinned: false, title: 'BBC', url: 'https://www.bbc.co.uk/' },
    { id: 8, index: 7, windowId: 5, groupId: -1, pinned: false, title: 'IPv6', url: 'http://[::1]:8080/' },
    { id: 9, index: 8, windowId: 5, groupId: -1, pinned: false, title: 'Alpha C', url: 'https://c.alpha.com.cn/' },
    { id: 10, index: 9, windowId: 5, groupId: -1, pinned: false, title: 'CC A', url: 'https://a.foo.cc.cd/' },
    { id: 11, index: 10, windowId: 5, groupId: -1, pinned: false, title: 'CC B', url: 'https://b.foo.cc.cd/' },
    { id: 12, index: 11, windowId: 5, groupId: -1, pinned: false, title: 'CC C', url: 'https://c.foo.cc.cd/' },
    { id: 13, index: 12, windowId: 5, groupId: -1, pinned: false, title: 'US A', url: 'https://a.bar.us.si/' },
    { id: 14, index: 13, windowId: 5, groupId: -1, pinned: false, title: 'US B', url: 'https://b.bar.us.si/' },
    { id: 15, index: 14, windowId: 5, groupId: -1, pinned: false, title: 'US C', url: 'https://c.bar.us.si/' },
  ]
  const createdGroups: Array<{
    options: chrome.tabs.GroupOptions
    groupId: number
    update?: chrome.tabGroups.UpdateProperties
  }> = []
  let nextGroupId = 100

  await withMockChrome(
    {
      runtime: { getURL: (path: string) => `${extensionBase}${path}` },
      tabs: {
        query: (_queryInfo: chrome.tabs.QueryInfo, callback: (result: MockTab[]) => void) => {
          callback(tabs.map((tab) => ({ ...tab })))
        },
        move: (tabId: number, moveProperties: { index: number }, callback: () => void) => {
          const movingTab = tabs.find((tab) => tab.id === tabId)
          if (movingTab) {
            const withoutTab = tabs
              .filter((tab) => tab.id !== tabId)
              .sort((left, right) => left.index - right.index)
            withoutTab.splice(moveProperties.index, 0, movingTab)
            tabs = withoutTab.map((tab, index) => ({ ...tab, index }))
          }
          callback()
        },
        group: (options: chrome.tabs.GroupOptions, callback: (groupId: number) => void) => {
          const groupId = nextGroupId
          nextGroupId += 1
          createdGroups.push({ options, groupId })
          callback(groupId)
        },
      },
      tabGroups: {
        TAB_GROUP_ID_NONE: -1,
        query: (_queryInfo: chrome.tabGroups.QueryInfo, callback: (result: MockTabGroup[]) => void) => {
          callback([])
        },
        update: (
          groupId: number,
          updateProperties: chrome.tabGroups.UpdateProperties,
          callback: (group?: MockTabGroup) => void,
        ) => {
          const record = createdGroups.find((item) => item.groupId === groupId)
          if (record) {
            record.update = updateProperties
          }
          callback(undefined)
        },
      },
    },
    async () => {
      const grouped = await groupOpenTabsByDomain({ windowId: 5 })
      assert.equal(grouped.length, 15)
      assert.equal(createdGroups.length, 3)
      assert.deepEqual(createdGroups[0].options, {
        tabIds: [1, 5, 9],
        createProperties: { windowId: 5 },
      })
      assert.equal(createdGroups[0].update?.title, 'alpha.com.cn')
      assert.equal(createdGroups[0].update?.collapsed, false)
      assert.notEqual(createdGroups[0].update?.color, 'grey')
      assert.deepEqual(createdGroups[1].options, {
        tabIds: [10, 11, 12],
        createProperties: { windowId: 5 },
      })
      assert.equal(createdGroups[1].update?.title, 'foo.cc.cd')
      assert.deepEqual(createdGroups[2].options, {
        tabIds: [13, 14, 15],
        createProperties: { windowId: 5 },
      })
      assert.equal(createdGroups[2].update?.title, 'bar.us.si')

      await organizeOpenTabsByDomain({ windowId: 5 })
      assert.deepEqual(
        tabs.map((tab) => tab.id),
        [8, 6, 3, 1, 5, 9, 13, 14, 15, 7, 4, 10, 11, 12, 2],
      )
    },
  )
})

test('groupOpenTabsByDomain enforces threshold, deterministic colors, existing group merging, exclusions, and window isolation', async () => {
  const extensionBase = 'chrome-extension://mytab-test/'
  const tabsByWindow = new Map<number, MockTab[]>([
    [
      10,
      [
        { id: 1, index: 0, windowId: 10, groupId: -1, pinned: true, title: 'Pinned GH', url: 'https://github.com/pinned' },
        { id: 2, index: 1, windowId: 10, groupId: 50, pinned: false, title: 'Manual GH', url: 'https://github.com/manual' },
        { id: 3, index: 2, windowId: 10, groupId: 50, pinned: false, title: 'Manual Notion', url: 'https://notion.so/a' },
        { id: 4, index: 3, windowId: 10, groupId: -1, pinned: false, title: 'Docs GH', url: 'https://docs.github.com/1' },
        { id: 5, index: 4, windowId: 10, groupId: -1, pinned: false, title: 'Two A', url: 'https://two.example/1' },
        { id: 6, index: 5, windowId: 10, groupId: -1, pinned: false, title: 'Mytab', url: `${extensionBase}index.html` },
        { id: 7, index: 6, windowId: 10, groupId: -1, pinned: false, title: 'File 1', url: 'file:///tmp/a.html' },
        { id: 8, index: 7, windowId: 10, groupId: -1, pinned: false, title: 'File 2', url: 'file:///tmp/b.html' },
        { id: 9, index: 8, windowId: 10, groupId: -1, pinned: false, title: 'File 3', url: 'file:///tmp/c.html' },
        { id: 10, index: 9, windowId: 10, groupId: -1, pinned: false, title: 'Chrome', url: 'chrome://settings/' },
        { id: 11, index: 10, windowId: 10, groupId: 61, pinned: false, title: 'Existing Left', url: 'https://merge.example/old-left' },
        { id: 12, index: 11, windowId: 10, groupId: 62, pinned: false, title: 'Existing Right', url: 'https://merge.example/old-right' },
        { id: 13, index: 12, windowId: 10, groupId: -1, pinned: false, title: 'Merge New', url: 'https://sub.merge.example/new' },
        { id: 14, index: 13, windowId: 10, groupId: -1, pinned: false, title: 'Two B', url: 'https://two.example/2' },
        { id: 15, index: 14, windowId: 10, groupId: -1, pinned: false, title: 'Gist GH', url: 'https://gist.github.com/2' },
        { id: 16, index: 15, windowId: 10, groupId: -1, pinned: false, title: 'Root GH', url: 'https://github.com/3' },
        { id: 17, index: 16, windowId: 10, groupId: -1, pinned: false, title: 'Other', url: 'https://other.example/' },
      ],
    ],
    [
      20,
      [
        { id: 21, index: 0, windowId: 20, groupId: -1, pinned: false, title: 'Other Win', url: 'https://other.example/win2' },
      ],
    ],
  ])
  const groupsByWindow = new Map<number, MockTabGroup[]>([
    [
      10,
      [
        { id: 50, windowId: 10, title: '调研', color: 'grey', collapsed: true, shared: false },
        { id: 62, windowId: 10, title: 'merge.example', color: 'pink', collapsed: true, shared: false },
        { id: 61, windowId: 10, title: ' Merge.Example ', color: 'cyan', collapsed: true, shared: false },
      ],
    ],
    [
      20,
      [
        { id: 90, windowId: 20, title: 'other.example', color: 'red', collapsed: false, shared: false },
      ],
    ],
  ])
  const groupCalls: chrome.tabs.GroupOptions[] = []
  const updateCalls: Array<{ groupId: number; props: chrome.tabGroups.UpdateProperties }> = []
  const groupQueries: chrome.tabGroups.QueryInfo[] = []
  const tabQueries: chrome.tabs.QueryInfo[] = []
  let nextGroupId = 200

  await withMockChrome(
    {
      runtime: { getURL: (path: string) => `${extensionBase}${path}` },
      tabs: {
        query: (queryInfo: chrome.tabs.QueryInfo, callback: (result: MockTab[]) => void) => {
          tabQueries.push(queryInfo)
          const windowId = queryInfo.windowId ?? 10
          callback((tabsByWindow.get(windowId) ?? []).map((tab) => ({ ...tab })))
        },
        group: (options: chrome.tabs.GroupOptions, callback: (groupId: number) => void) => {
          groupCalls.push(options)
          const groupId = options.groupId ?? nextGroupId++
          callback(groupId)
        },
      },
      tabGroups: {
        TAB_GROUP_ID_NONE: -1,
        query: (queryInfo: chrome.tabGroups.QueryInfo, callback: (result: MockTabGroup[]) => void) => {
          groupQueries.push(queryInfo)
          const windowId = queryInfo.windowId ?? 0
          callback((groupsByWindow.get(windowId) ?? []).map((group) => ({ ...group })))
        },
        update: (
          groupId: number,
          props: chrome.tabGroups.UpdateProperties,
          callback: (group?: MockTabGroup) => void,
        ) => {
          updateCalls.push({ groupId, props })
          callback(undefined)
        },
      },
    },
    async () => {
      await groupOpenTabsByDomain({ lastFocusedWindow: true })

      assert.deepEqual(tabQueries[0], { lastFocusedWindow: true })
      assert.deepEqual(groupQueries, [{ windowId: 10 }])
      assert.deepEqual(groupCalls, [
        { tabIds: [4, 15, 16], createProperties: { windowId: 10 } },
        { groupId: 61, tabIds: [13] },
      ])
      assert.equal(updateCalls.length, 1)
      assert.equal(updateCalls[0].groupId, 200)
      assert.equal(updateCalls[0].props.title, 'github.com')
      assert.equal(updateCalls[0].props.collapsed, false)
      assert.notEqual(updateCalls[0].props.color, 'grey')

      const firstColor = updateCalls[0].props.color
      groupCalls.length = 0
      updateCalls.length = 0
      await groupOpenTabsByDomain({ windowId: 10 })
      assert.equal(updateCalls[0].props.color, firstColor)
      assert.ok(groupCalls.every((call) => !(call.groupId !== undefined && call.createProperties !== undefined)))
    },
  )
})

test('groupOpenTabsByDomain deduplicates concurrent calls per window, recovers after lastError, and falls back when tabGroups is unavailable', async () => {
  const extensionBase = 'chrome-extension://mytab-test/'
  const tabsByWindow = new Map<number, MockTab[]>([
    [
      1,
      [
        { id: 1, index: 0, windowId: 1, groupId: -1, pinned: false, title: 'A', url: 'https://a.example/1' },
        { id: 2, index: 1, windowId: 1, groupId: -1, pinned: false, title: 'B', url: 'https://a.example/2' },
        { id: 3, index: 2, windowId: 1, groupId: -1, pinned: false, title: 'C', url: 'https://a.example/3' },
      ],
    ],
    [
      2,
      [
        { id: 11, index: 0, windowId: 2, groupId: -1, pinned: false, title: 'A', url: 'https://b.example/1' },
        { id: 12, index: 1, windowId: 2, groupId: -1, pinned: false, title: 'B', url: 'https://b.example/2' },
        { id: 13, index: 2, windowId: 2, groupId: -1, pinned: false, title: 'C', url: 'https://b.example/3' },
      ],
    ],
  ])
  const pendingReleases: Array<() => void> = []
  const queryCounts = new Map<number, number>()
  let remainingPausedGroups = 2
  let failNextGroup = false
  let nextGroupId = 300

  const runtime = {
    lastError: undefined as { message: string } | undefined,
    getURL: (path: string) => `${extensionBase}${path}`,
  }

  await withMockChrome(
    {
      runtime,
      tabs: {
        query: (queryInfo: chrome.tabs.QueryInfo, callback: (result: MockTab[]) => void) => {
          const windowId = queryInfo.windowId ?? 1
          queryCounts.set(windowId, (queryCounts.get(windowId) ?? 0) + 1)
          callback((tabsByWindow.get(windowId) ?? []).map((tab) => ({ ...tab })))
        },
        group: (_options: chrome.tabs.GroupOptions, callback: (groupId: number) => void) => {
          const complete = () => {
            if (failNextGroup) {
              failNextGroup = false
              runtime.lastError = { message: 'group failed' }
              callback(-1)
              runtime.lastError = undefined
              return
            }

            callback(nextGroupId++)
          }

          if (remainingPausedGroups > 0) {
            remainingPausedGroups -= 1
            pendingReleases.push(complete)
            return
          }

          complete()
        },
      },
      tabGroups: {
        TAB_GROUP_ID_NONE: -1,
        query: (_queryInfo: chrome.tabGroups.QueryInfo, callback: (result: MockTabGroup[]) => void) => {
          callback([])
        },
        update: (
          _groupId: number,
          _props: chrome.tabGroups.UpdateProperties,
          callback: (group?: MockTabGroup) => void,
        ) => {
          callback(undefined)
        },
      },
    },
    async () => {
      const firstWin1 = groupOpenTabsByDomain({ windowId: 1 })
      const secondWin1 = groupOpenTabsByDomain({ windowId: 1 })
      const win2 = groupOpenTabsByDomain({ windowId: 2 })

      await new Promise<void>((resolve) => {
        setImmediate(resolve)
      })

      assert.equal(secondWin1, firstWin1)
      assert.notEqual(win2, firstWin1)
      assert.equal(queryCounts.get(1), 1)
      assert.equal(queryCounts.get(2), 1)
      assert.equal(pendingReleases.length, 2)

      while (pendingReleases.length > 0) {
        pendingReleases.shift()?.()
      }

      await Promise.all([firstWin1, secondWin1, win2])

      failNextGroup = true
      await assert.rejects(() => groupOpenTabsByDomain({ windowId: 1 }), /group failed/)

      const retryResult = await groupOpenTabsByDomain({ windowId: 1 })
      assert.equal(retryResult.length, 3)
    },
  )

  await withMockChrome(
    {
      runtime: { getURL: (path: string) => `${extensionBase}${path}` },
      tabs: {
        query: (_queryInfo: chrome.tabs.QueryInfo, callback: (result: MockTab[]) => void) => {
          callback((tabsByWindow.get(1) ?? []).map((tab) => ({ ...tab })))
        },
        getCurrent: (callback: (tab: MockTab | undefined) => void) => {
          callback(undefined)
        },
      },
    },
    async () => {
      const fallback = await groupOpenTabsByDomain()
      assert.deepEqual(
        fallback.map((tab) => tab.id),
        [1, 2, 3],
      )
    },
  )
})

test('getGroupTabsShortcut resolves configured shortcuts and handles errors or missing APIs', async () => {
  await withMockChrome(undefined, async () => {
    assert.equal(await getGroupTabsShortcut(), '')
  })

  const runtime = { lastError: undefined as { message: string } | undefined }
  let commands: chrome.commands.Command[] = [
    { name: ORGANIZE_OPEN_TABS_COMMAND, shortcut: '⌥⇧O' },
    { name: GROUP_OPEN_TABS_COMMAND, shortcut: ' ⌥⇧I ' },
  ]

  await withMockChrome(
    {
      runtime,
      commands: {
        getAll: (callback: (result: chrome.commands.Command[]) => void) => {
          callback(commands)
        },
      },
    },
    async () => {
      assert.equal(await getGroupTabsShortcut(), '⌥⇧I')

      commands = [{ name: GROUP_OPEN_TABS_COMMAND, shortcut: '' }]
      assert.equal(await getGroupTabsShortcut(), '')

      runtime.lastError = { message: 'commands unavailable' }
      commands = [{ name: GROUP_OPEN_TABS_COMMAND, shortcut: '⌥⇧I' }]
      assert.equal(await getGroupTabsShortcut(), '')
      runtime.lastError = undefined
    },
  )
})

test('groupOpenTabsByDomain toggles ungrouping all groups in the target window when no grouping changes occur', async () => {
  const extensionBase = 'chrome-extension://mytab-test/'
  const tabsByWindow = new Map<number, MockTab[]>([
    [
      1,
      [
        { id: 1, index: 0, windowId: 1, groupId: 50, pinned: false, title: 'Manual Collapsed', url: 'chrome://settings/' },
        { id: 2, index: 1, windowId: 1, groupId: 50, pinned: false, title: 'Manual Site', url: 'https://manual.example/' },
        { id: 3, index: 2, windowId: 1, groupId: -1, pinned: false, title: 'GH 1', url: 'https://github.com/1' },
        { id: 4, index: 3, windowId: 1, groupId: -1, pinned: false, title: 'GH 2', url: 'https://docs.github.com/2' },
        { id: 5, index: 4, windowId: 1, groupId: -1, pinned: false, title: 'GH 3', url: 'https://gist.github.com/3' },
        { id: 6, index: 5, windowId: 1, groupId: -1, pinned: false, title: 'Single A', url: 'https://solo.example/1' },
        { id: 7, index: 6, windowId: 1, groupId: -1, pinned: false, title: 'Single B', url: 'https://solo.example/2' },
      ],
    ],
    [
      2,
      [
        { id: 21, index: 0, windowId: 2, groupId: 90, pinned: false, title: 'Other Win', url: 'https://other.example/' },
      ],
    ],
  ])
  const groupsByWindow = new Map<number, MockTabGroup[]>([
    [
      1,
      [{ id: 50, windowId: 1, title: '调研', color: 'grey', collapsed: true, shared: false }],
    ],
    [
      2,
      [{ id: 90, windowId: 2, title: 'other.example', color: 'red', collapsed: false, shared: false }],
    ],
  ])
  const ungroupCalls: Array<number | number[]> = []
  let failNextUngroup = false
  let nextGroupId = 100

  const runtime = {
    lastError: undefined as { message: string } | undefined,
    getURL: (path: string) => `${extensionBase}${path}`,
  }

  await withMockChrome(
    {
      runtime,
      tabs: {
        query: (queryInfo: chrome.tabs.QueryInfo, callback: (result: MockTab[]) => void) => {
          const windowId = queryInfo.windowId ?? 1
          callback((tabsByWindow.get(windowId) ?? []).map((tab) => ({ ...tab })))
        },
        group: (options: chrome.tabs.GroupOptions, callback: (groupId: number) => void) => {
          const windowId = options.createProperties?.windowId ?? 1
          const groupId = options.groupId ?? nextGroupId++
          const tabIds = Array.isArray(options.tabIds)
            ? options.tabIds
            : options.tabIds !== undefined
              ? [options.tabIds]
              : []
          const windowTabs = tabsByWindow.get(windowId) ?? []
          for (const tab of windowTabs) {
            if (tabIds.includes(tab.id)) {
              tab.groupId = groupId
            }
          }
          if (options.groupId === undefined) {
            const groups = groupsByWindow.get(windowId) ?? []
            groups.push({ id: groupId, windowId, title: '', color: 'blue', collapsed: false, shared: false })
            groupsByWindow.set(windowId, groups)
          }
          callback(groupId)
        },
        ungroup: (tabIds: number | [number, ...number[]], callback: () => void) => {
          ungroupCalls.push(Array.isArray(tabIds) ? [...tabIds] : tabIds)
          if (failNextUngroup) {
            failNextUngroup = false
            runtime.lastError = { message: 'ungroup failed' }
            callback()
            runtime.lastError = undefined
            return
          }

          const idSet = new Set(Array.isArray(tabIds) ? tabIds : [tabIds])
          for (const [windowId, windowTabs] of tabsByWindow.entries()) {
            for (const tab of windowTabs) {
              if (idSet.has(tab.id)) {
                tab.groupId = -1
              }
            }
            const activeGroupIds = new Set(
              windowTabs.filter((tab) => (tab.groupId ?? -1) >= 0).map((tab) => tab.groupId),
            )
            groupsByWindow.set(
              windowId,
              (groupsByWindow.get(windowId) ?? []).filter((group) => activeGroupIds.has(group.id)),
            )
          }
          callback()
        },
      },
      tabGroups: {
        TAB_GROUP_ID_NONE: -1,
        query: (queryInfo: chrome.tabGroups.QueryInfo, callback: (result: MockTabGroup[]) => void) => {
          const windowId = queryInfo.windowId ?? 1
          callback((groupsByWindow.get(windowId) ?? []).map((group) => ({ ...group })))
        },
        update: (
          groupId: number,
          props: chrome.tabGroups.UpdateProperties,
          callback: (group?: MockTabGroup) => void,
        ) => {
          for (const groups of groupsByWindow.values()) {
            const target = groups.find((group) => group.id === groupId)
            if (target) {
              if (props.title !== undefined) {
                target.title = props.title
              }
              if (props.color !== undefined) {
                target.color = props.color
              }
              if (props.collapsed !== undefined) {
                target.collapsed = props.collapsed
              }
              break
            }
          }
          callback(undefined)
        },
      },
    },
    async () => {
      // 1st call: creates github.com group, does not ungroup
      await groupOpenTabsByDomain({ windowId: 1 })
      assert.deepEqual(ungroupCalls, [])
      assert.equal(groupsByWindow.get(1)?.length, 2)

      // Partial change: adding 1 ungrouped github.com tab merges into existing group without ungrouping
      tabsByWindow.get(1)?.push({
        id: 8,
        index: 7,
        windowId: 1,
        groupId: -1,
        pinned: false,
        title: 'GH 4',
        url: 'https://github.com/4',
      })
      await groupOpenTabsByDomain({ windowId: 1 })
      assert.deepEqual(ungroupCalls, [])
      assert.equal(tabsByWindow.get(1)?.find((tab) => tab.id === 8)?.groupId, 100)

      // Error recovery during ungroup releases lock and does not modify state
      failNextUngroup = true
      await assert.rejects(() => groupOpenTabsByDomain({ windowId: 1 }), /ungroup failed/)
      assert.equal(groupsByWindow.get(1)?.length, 2)

      // 2nd effective call with no grouping changes: ungroups ALL grouped tabs in window 1 only
      ungroupCalls.length = 0
      await groupOpenTabsByDomain({ windowId: 1 })
      assert.deepEqual(ungroupCalls, [[1, 2, 3, 4, 5, 8]])
      assert.equal(groupsByWindow.get(1)?.length, 0)
      assert.equal(groupsByWindow.get(2)?.length, 1)

      // 3rd call: re-groups github.com tabs again without calling ungroup
      ungroupCalls.length = 0
      await groupOpenTabsByDomain({ windowId: 1 })
      assert.deepEqual(ungroupCalls, [])
      assert.equal(groupsByWindow.get(1)?.length, 1)

      // Window with no groups and no eligible tabs does not call ungroup even though window 2 has groups
      tabsByWindow.set(3, [
        { id: 31, index: 0, windowId: 3, groupId: -1, pinned: false, title: 'One', url: 'https://one.example/' },
      ])
      ungroupCalls.length = 0
      await groupOpenTabsByDomain({ windowId: 3 })
      assert.deepEqual(ungroupCalls, [])
      assert.equal(groupsByWindow.get(2)?.length, 1)
    },
  )
})
