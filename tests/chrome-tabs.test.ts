import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getOrganizeTabsShortcut,
  ORGANIZE_OPEN_TABS_COMMAND,
  organizeOpenTabsByDomain,
  subscribeToTabChanges,
} from '../src/lib/chrome-tabs.ts'

type MockTab = {
  id: number
  index: number
  pinned: boolean
  title: string
  url: string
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
