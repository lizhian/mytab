import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import {
  clearEmailSettings,
  defaultEmailSettings,
  extractSafeEmailAnchor,
  fetchEmailDetail,
  fetchInboxEmails,
  isEmailConfigured,
  isEmailDetailHeaderCollapsed,
  loadEmailSettings,
  markEmailAsRead,
  markInboxEmailRead,
  MAX_INBOX_EMAILS,
  normalizeEmailBaseUrl,
  parseEmailSettings,
  pollUnreadEmailCount,
  reconcileInboxEmailsAfterRefresh,
  requestEmailHostPermission,
  resolveEmailDetailHeaderModeOnScroll,
  resolveEmailIframeScroller,
  resolveEmailSettingsDraft,
  safeEmailLinkUrl,
  saveEmailSettings,
  shouldResyncInboxAfterMarkRead,
  sortInboxEmails,
  toggleEmailDetailHeaderMode,
  validateEmailConfig,
  wrapEmailMessageSrcDoc,
  type EmailMessageDetail,
} from '../src/lib/email.ts'

const longEmailScroll = {
  scrollTop: 25,
  prevScrollTop: 0,
  scrollHeight: 500,
  clientHeight: 200,
  collapsibleHeight: 60,
}

test('Email detail header identifies collapsed modes', () => {
  assert.equal(isEmailDetailHeaderCollapsed('auto-expanded'), false)
  assert.equal(isEmailDetailHeaderCollapsed('auto-collapsed'), true)
  assert.equal(isEmailDetailHeaderCollapsed('manual-expanded'), false)
  assert.equal(isEmailDetailHeaderCollapsed('manual-collapsed'), true)
})

test('Email detail header auto-collapses while scrolling down in a long email', () => {
  for (const scrollTop of [24, 25]) {
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...longEmailScroll, scrollTop }), 'auto-collapsed')
  }
  for (const metrics of [{ scrollTop: 23 }, { prevScrollTop: 25 }, { prevScrollTop: 26 }]) {
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...longEmailScroll, ...metrics }), 'auto-expanded')
  }
})

test('Email detail header stays expanded when overflow is at or below the collapse buffer', () => {
  for (const scrollHeight of [283, 284]) {
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...longEmailScroll, scrollHeight }), 'auto-expanded')
  }
  assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...longEmailScroll, scrollHeight: 285 }), 'auto-collapsed')
})

test('Email detail header auto-expands when scrolling up to the top threshold or reaching zero', () => {
  for (const [scrollTop, prevScrollTop] of [[9, 25], [8, 8], [8, 7]]) {
    const metrics = { ...longEmailScroll, scrollTop, prevScrollTop }
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-collapsed', metrics), 'auto-collapsed')
  }
  for (const [scrollTop, prevScrollTop] of [[8, 9], [0, 25], [0, 0]]) {
    const metrics = { ...longEmailScroll, scrollTop, prevScrollTop }
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-collapsed', metrics), 'auto-expanded')
  }
})

test('Manually expanding the email detail header mid-scroll lasts until returning to the top', () => {
  const expanded = toggleEmailDetailHeaderMode('auto-collapsed', 9)
  assert.equal(expanded, 'manual-expanded')
  assert.equal(toggleEmailDetailHeaderMode('manual-collapsed', 9), 'manual-expanded')
  assert.equal(toggleEmailDetailHeaderMode(expanded, 9), 'manual-collapsed')

  const down = { ...longEmailScroll, prevScrollTop: 9 }
  assert.equal(resolveEmailDetailHeaderModeOnScroll(expanded, down), 'manual-expanded')
  const reset = resolveEmailDetailHeaderModeOnScroll(expanded, { ...longEmailScroll, scrollTop: 8, prevScrollTop: 25 })
  assert.equal(reset, 'auto-expanded')
  assert.equal(resolveEmailDetailHeaderModeOnScroll(reset, { ...longEmailScroll, prevScrollTop: 8 }), 'auto-collapsed')
})

test('Manually collapsing the email detail header persists across scrolls until toggled', () => {
  const collapsed = toggleEmailDetailHeaderMode('auto-expanded', 0)
  assert.equal(collapsed, 'manual-collapsed')
  assert.equal(resolveEmailDetailHeaderModeOnScroll(collapsed, longEmailScroll), 'manual-collapsed')
  const atTop = { ...longEmailScroll, scrollTop: 0, prevScrollTop: 25 }
  assert.equal(resolveEmailDetailHeaderModeOnScroll(collapsed, atTop), 'manual-collapsed')
  assert.equal(toggleEmailDetailHeaderMode(collapsed, 0), 'auto-expanded')
  assert.equal(toggleEmailDetailHeaderMode('auto-collapsed', 8), 'auto-expanded')
})

test('Email detail header treats invalid scroll metrics as zero', () => {
  for (const invalid of [-100, NaN, Infinity, -Infinity]) {
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-collapsed', { ...longEmailScroll, scrollTop: invalid }), 'auto-expanded')
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...longEmailScroll, prevScrollTop: invalid }), 'auto-collapsed')
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...longEmailScroll, scrollHeight: invalid }), 'auto-expanded')
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', {
      ...longEmailScroll, scrollHeight: 84, clientHeight: invalid,
    }), 'auto-expanded')
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...longEmailScroll, clientHeight: invalid }), 'auto-collapsed')
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', {
      ...longEmailScroll, scrollHeight: 224, collapsibleHeight: invalid,
    }), 'auto-expanded')
    assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', {
      ...longEmailScroll, scrollHeight: 225, collapsibleHeight: invalid,
    }), 'auto-collapsed')
    assert.equal(toggleEmailDetailHeaderMode('auto-collapsed', invalid), 'auto-expanded')
  }
})

test('Email detail header defers layout metric reads until auto-collapse is eligible', () => {
  let reads = 0
  const measureHeight = () => {
    reads += 1
    return 60
  }
  const measureScrollHeight = () => {
    reads += 1
    return 500
  }
  const measureClientHeight = () => {
    reads += 1
    return 200
  }
  const lazyMetrics = {
    ...longEmailScroll,
    scrollHeight: measureScrollHeight,
    clientHeight: measureClientHeight,
    collapsibleHeight: measureHeight,
  }

  resolveEmailDetailHeaderModeOnScroll('auto-collapsed', lazyMetrics)
  resolveEmailDetailHeaderModeOnScroll('manual-expanded', lazyMetrics)
  resolveEmailDetailHeaderModeOnScroll('manual-collapsed', lazyMetrics)
  resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...lazyMetrics, scrollTop: 23 })
  resolveEmailDetailHeaderModeOnScroll('auto-expanded', { ...lazyMetrics, prevScrollTop: 30 })
  assert.equal(reads, 0)

  assert.equal(resolveEmailDetailHeaderModeOnScroll('auto-expanded', lazyMetrics), 'auto-collapsed')
  assert.equal(reads, 3)
})

test('Email iframe scroller resolution keeps tracked inner scrollers across viewport growth and minor root scroll', () => {
  const root = { scrollTop: 0, scrollHeight: 300, clientHeight: 300 }
  const doc = { scrollingElement: root, documentElement: root, body: { scrollTop: 0, scrollHeight: 300, clientHeight: 300 } }

  assert.equal(resolveEmailIframeScroller(doc, doc), root)
  assert.equal(resolveEmailIframeScroller(root, doc), root)
  assert.equal(resolveEmailIframeScroller(doc.body, doc), root)

  const primaryInner = { scrollTop: 40, scrollHeight: 900, clientHeight: 200 }
  assert.equal(resolveEmailIframeScroller(primaryInner, doc), primaryInner)

  // After header collapse grows the iframe viewport from 300px to 364px, the tracked 200px scroller stays active.
  const expandedRoot = { scrollTop: 0, scrollHeight: 364, clientHeight: 364 }
  const expandedDoc = { scrollingElement: expandedRoot, documentElement: expandedRoot }
  primaryInner.scrollTop = 0
  assert.equal(resolveEmailIframeScroller(primaryInner, expandedDoc, primaryInner), primaryInner)

  // Minor root scroll (e.g., body padding) neither blocks first-time detection nor hijacks a dominant tracked scroller.
  const paddedScrolledRoot = { scrollTop: 10, scrollHeight: 332, clientHeight: 300 }
  const paddedDoc = { scrollingElement: paddedScrolledRoot, documentElement: paddedScrolledRoot }
  assert.equal(resolveEmailIframeScroller(primaryInner, paddedDoc), primaryInner)
  assert.equal(resolveEmailIframeScroller(paddedDoc, paddedDoc, primaryInner), null)

  const smallCodeBox = { scrollTop: 40, scrollHeight: 400, clientHeight: 150 }
  assert.equal(resolveEmailIframeScroller(smallCodeBox, doc), null)

  const horizontalTable = { scrollTop: 0, scrollHeight: 280, clientHeight: 280 }
  assert.equal(resolveEmailIframeScroller(horizontalTable, doc), null)

  const longRoot = { scrollTop: 0, scrollHeight: 2000, clientHeight: 300 }
  assert.equal(resolveEmailIframeScroller(primaryInner, { scrollingElement: longRoot }), null)
  assert.equal(resolveEmailIframeScroller(longRoot, { scrollingElement: longRoot }, primaryInner), longRoot)
})

const storageKey = 'mytab.emailSettings.v1'
const settings = {
  baseUrl: 'https://mail.example.com/inbox',
  apiKey: 'test-api-key-0123456789abcdef0123456789',
}
const draft = { baseUrl: ` ${settings.baseUrl}/API/v1/// `, apiKey: ` ${settings.apiKey} ` }
const message: EmailMessageDetail = {
  id: 'mail/1?part=#邮件',
  accountId: 'account-1',
  accountEmail: 'reader@example.com',
  subject: 'Example message',
  from: [{ name: 'Sender', address: 'sender@example.com' }],
  preview: 'Example preview',
  displayTime: '2026-08-05T00:00:00Z',
  folder: 'inbox',
  read: false,
  hasAttachments: true,
  labels: ['forwarded', 'verification_code', 'unsubscribe'],
  forwardedVia: 'forwarder@example.com',
  to: [{ address: 'reader@example.com' }],
  cc: [],
  attachments: [
    { id: 'attachment-1', filename: 'example.txt', contentType: 'text/plain', size: 100 },
    { id: null, filename: 'unknown.txt', contentType: 'text/plain', size: null },
  ],
  text: 'Example content',
  html: '<p>Example content</p>',
  verificationCode: '012345',
  unsubscribeUrl: 'https://mail.example.com/unsubscribe',
}

function mockChrome(t: TestContext, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  Object.defineProperty(globalThis, 'chrome', { configurable: true, value })
  t.after(() => {
    if (original) {
      Object.defineProperty(globalThis, 'chrome', original)
    } else {
      Reflect.deleteProperty(globalThis, 'chrome')
    }
  })
}

test('Email base URLs normalize API suffixes, enforce HTTPS outside loopback, and reject invalid components', () => {
  assert.equal(normalizeEmailBaseUrl(draft.baseUrl), settings.baseUrl)
  assert.equal(normalizeEmailBaseUrl('https://mail.example.com/api/v1'), 'https://mail.example.com')
  assert.equal(normalizeEmailBaseUrl('http://localhost:3000///'), 'http://localhost:3000')
  assert.equal(normalizeEmailBaseUrl('http://127.0.0.1:8080/api/v1'), 'http://127.0.0.1:8080')
  assert.equal(normalizeEmailBaseUrl('http://[::1]:3000/'), 'http://[::1]:3000')
  assert.equal(normalizeEmailBaseUrl(`${settings.baseUrl}/api/v10`), `${settings.baseUrl}/api/v10`)
  assert.throws(() => normalizeEmailBaseUrl('mail.example.com'), /请输入有效的 Email 基础链接/)
  assert.throws(() => normalizeEmailBaseUrl('ftp://mail.example.com'), /仅支持 HTTP 或 HTTPS/)
  assert.throws(() => normalizeEmailBaseUrl('http://mail.example.com:8080/'), /非本地 Email 基础链接仅支持 HTTPS/)
  for (const input of [
    'https://user@mail.example.com',
    'https://:password@mail.example.com',
    `${settings.baseUrl}?key=value`,
    `${settings.baseUrl}#anchor`,
    `${settings.baseUrl}?`,
    `${settings.baseUrl}#`,
  ]) {
    assert.throws(() => normalizeEmailBaseUrl(input), /不能包含账号、查询参数或片段/)
  }
})

test('Email settings parsing normalizes valid credentials and resets incomplete data', () => {
  assert.deepEqual(defaultEmailSettings(), { baseUrl: '', apiKey: '' })
  assert.equal(isEmailConfigured(draft), true)
  assert.equal(isEmailConfigured({ ...settings, baseUrl: '   ' }), false)
  assert.equal(isEmailConfigured({ ...settings, apiKey: '   ' }), false)
  assert.deepEqual(parseEmailSettings(draft), settings)
  for (const value of [null, [draft], { baseUrl: settings.baseUrl }, { ...settings, apiKey: 2 },
    { ...settings, apiKey: '  ' }, { ...settings, baseUrl: 'invalid' }]) {
    assert.deepEqual(parseEmailSettings(value), defaultEmailSettings())
  }
})

test('Email settings use extension-local storage and validate before writing', async (t) => {
  const storage = new Map<string, unknown>([[storageKey, draft], ['unrelated', true]])
  mockChrome(t, { storage: { local: {
    get: async (key: string) => ({ [key]: storage.get(key) }),
    set: async (values: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(values)) storage.set(key, value)
    },
    remove: async (key: string) => storage.delete(key),
  } } })

  assert.deepEqual(await loadEmailSettings(), settings)
  assert.deepEqual(await saveEmailSettings(draft), settings)
  assert.deepEqual(storage.get(storageKey), settings)
  await assert.rejects(saveEmailSettings({ ...draft, apiKey: ' ' }), /请输入 API Key/)
  await assert.rejects(saveEmailSettings({ ...draft, baseUrl: '' }), /请输入有效的 Email 基础链接/)
  assert.deepEqual(storage.get(storageKey), settings)
  await clearEmailSettings()
  assert.deepEqual([...storage], [['unrelated', true]])
  assert.deepEqual(await loadEmailSettings(), defaultEmailSettings())
})

test('Email settings and permissions handle missing extension APIs', async (t) => {
  mockChrome(t, undefined)
  assert.deepEqual(await loadEmailSettings(), defaultEmailSettings())
  await assert.rejects(saveEmailSettings(draft), /Email 配置仅支持浏览器扩展环境/)
  await clearEmailSettings()
  assert.equal(await requestEmailHostPermission(draft.baseUrl), true)
})

test('Email host permissions use the scheme and hostname and return the browser decision', async (t) => {
  let granted = true
  const origins: string[][] = []
  mockChrome(t, { permissions: {
    request: (request: { origins: string[] }, callback: (allowed: boolean) => void) => {
      origins.push(request.origins)
      callback(granted)
    },
  } })

  assert.equal(await requestEmailHostPermission(draft.baseUrl), true)
  granted = false
  assert.equal(await requestEmailHostPermission('http://localhost:3000/inbox'), false)
  await assert.rejects(requestEmailHostPermission('http://mail.example.com:8080/inbox'), /非本地 Email 基础链接仅支持 HTTPS/)
  await assert.rejects(requestEmailHostPermission('file:///inbox'), /仅支持 HTTP 或 HTTPS/)
  assert.deepEqual(origins, [['https://mail.example.com/*'], ['http://localhost/*']])
})

test('Email config verification sends a bearer-authenticated POST and validates successful responses', async (t) => {
  const signal = new AbortController().signal
  let response = Response.json({ ok: true })
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    assert.equal(input, `${settings.baseUrl}/api/v1/auth/verify`)
    assert.equal(init.method, 'POST')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.signal, signal)
    assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${settings.apiKey}`)
    return response
  })

  await validateEmailConfig(draft.baseUrl, draft.apiKey, signal)
  response = new Response(null, { status: 204 })
  await validateEmailConfig(draft.baseUrl, draft.apiKey, signal)
  for (const invalid of [Response.json({ ok: false }), Response.json({}), new Response('<html>')]) {
    response = invalid
    await assert.rejects(validateEmailConfig(draft.baseUrl, draft.apiKey, signal), /Email 验证响应格式无效/)
  }
})

test('Inbox sorts unread first, then by parsed time, time string, and descending ID', () => {
  const items = [
    { ...message, id: 'invalid-a', displayTime: 'not a date' },
    { ...message, id: 'read', read: true, displayTime: '2026-08-06T00:00:00Z' },
    { ...message, id: 'same-time-a' },
    { ...message, id: 'same-time-b' },
    { ...message, id: 'same-instant', displayTime: '2026-08-05T01:00:00+01:00' },
    { ...message, id: 'newest', displayTime: '2026-08-04T23:00:00-02:00' },
    { ...message, id: 'invalid-b', displayTime: 'unknown' },
    { ...message, id: 'invalid-c', displayTime: 'unknown' },
  ]
  const original = [...items]

  const sorted = sortInboxEmails(Object.freeze(items))
  assert.deepEqual(sorted.map(({ id }) => id), [
    'newest', 'same-instant', 'same-time-b', 'same-time-a', 'invalid-c', 'invalid-b', 'invalid-a', 'read',
  ])
  assert.deepEqual(items, original)
})

test('Unread count refreshes immediately and every ten seconds until stopped', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const counts: number[] = []
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (input) => {
    requests.push(new URL(String(input)).search)
    return Response.json({ total: requests.length === 1 ? 5 : 0 })
  })
  const stop = pollUnreadEmailCount(settings, (count) => counts.push(count))
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve))
  await flush()
  assert.deepEqual(requests, ['?view=unread&limit=1'])
  assert.deepEqual(counts, [5])
  t.mock.timers.tick(9999)
  assert.equal(requests.length, 1)
  t.mock.timers.tick(1)
  await flush()
  assert.deepEqual(counts, [5, 0])
  stop()
  t.mock.timers.tick(10000)
  assert.equal(requests.length, 2)
})

test('Inbox fetches one unread page and fills from all messages while keeping the first snapshot of each ID', async (t) => {
  const signal = new AbortController().signal
  const cursor = 'next+/= ?&'
  const requests: [string | null, string | null][] = []
  t.mock.method(Date, 'now', () => 123456)
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(String(input))
    assert.equal(`${url.origin}${url.pathname}`, `${settings.baseUrl}/api/v1/messages`)
    assert.equal(url.searchParams.get('limit'), '100')
    assert.equal(init.method, 'GET')
    assert.equal(init.signal, signal)
    assert.equal(new Headers(init.headers).get('Authorization'), `Bearer ${settings.apiKey}`)
    const view = url.searchParams.get('view')
    const requestCursor = url.searchParams.get('cursor')
    requests.push([view, requestCursor])
    assert.ok(requests.length <= 3)
    if (view === 'unread') {
      return Response.json({
        items: [{ ...message, labels: [...message.labels, 'future_label'] }, { ...message, subject: 'Duplicate' }],
        nextCursor: 'unused-unread-cursor',
        total: 9.8,
      })
    }
    const staleMessage = { ...message, subject: 'Stale', read: true }
    const readMessage = { ...message, id: 'read', read: true, displayTime: '2026-08-06T00:00:00Z' }
    return requestCursor === null
      ? Response.json({ items: [staleMessage, readMessage], nextCursor: cursor, total: 42 })
      : Response.json({
        items: [
          { ...readMessage, subject: 'Duplicate' },
          { ...message, id: 'mail-2', folder: 'junk', displayTime: '2026-08-05T01:00:00Z' },
        ],
        nextCursor: null,
        total: 42,
      })
  })

  const { items, unreadCount, fetchedAt } = await fetchInboxEmails(draft, signal)
  assert.deepEqual(requests, [['unread', null], ['all', null], ['all', cursor]])
  assert.deepEqual(items.map(({ id, subject, folder, labels, read }) => ({ id, subject, folder, labels, read })), [
    { id: 'mail-2', subject: message.subject, folder: 'junk', labels: message.labels, read: false },
    { id: message.id, subject: message.subject, folder: 'inbox', labels: message.labels, read: false },
    { id: 'read', subject: message.subject, folder: 'inbox', labels: message.labels, read: true },
  ])
  assert.equal(Object.hasOwn(items[0], 'text'), false)
  assert.equal(unreadCount, 9)
  assert.equal(fetchedAt, 123456)
})

test('A full unread page skips further requests and keeps the server unread total', async (t) => {
  const items = Array.from({ length: MAX_INBOX_EMAILS }, (_, index) => ({
    ...message, id: String(index).padStart(3, '0'),
  }))
  const fetch = t.mock.method(globalThis, 'fetch', async (input) => {
    assert.equal(input, `${settings.baseUrl}/api/v1/messages?view=unread&limit=100`)
    return Response.json({ items, nextCursor: 'more-unread', total: 137 })
  })

  const result = await fetchInboxEmails(settings)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(result.items.length, 100)
  assert.deepEqual(result.items.map(({ id }) => id), items.map(({ id }) => id).reverse())
  assert.equal(result.unreadCount, 137)
})

test('Inbox sorts before applying the cap and stops requesting pages once full', async (t) => {
  const unreadItems = [{ ...message, id: 'unread-1' }, { ...message, id: 'unread-2' }]
  const allItems = [
    { ...unreadItems[0], read: true },
    ...Array.from({ length: MAX_INBOX_EMAILS - 1 }, (_, index) => ({
      ...message, id: `read-${String(index).padStart(3, '0')}`, read: true,
    })),
  ]
  const fetch = t.mock.method(globalThis, 'fetch', async (input) => {
    const query = new URL(String(input)).searchParams
    assert.equal(query.has('cursor'), false)
    return query.get('view') === 'unread'
      ? Response.json({ items: unreadItems, nextCursor: null, total: -1.8 })
      : Response.json({ items: allItems, nextCursor: 'unused-all-cursor', total: 200 })
  })

  const result = await fetchInboxEmails(settings)
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(result.items.length, 100)
  assert.deepEqual(result.items.slice(0, 3).map(({ id }) => id), ['unread-2', 'unread-1', 'read-098'])
  assert.equal(result.items.at(-1)?.id, 'read-001')
  assert.equal(result.unreadCount, 2)
})

test('Inbox pagination follows more than 50 all-message pages and rejects repeated or empty cursors', async (t) => {
  let requestCount = 0
  let mode: 'repeat' | 'empty' | 'many' = 'repeat'
  t.mock.method(globalThis, 'fetch', async (input) => {
    if (new URL(String(input)).searchParams.get('view') === 'unread') {
      return Response.json({ items: [], nextCursor: null, total: 0 })
    }
    requestCount += 1
    if (mode === 'repeat') {
      return Response.json({ items: [], nextCursor: 'repeat', total: 0 })
    }
    if (mode === 'empty') {
      return Response.json({ items: [], nextCursor: '', total: 0 })
    }
    return Response.json({
      items: [{ ...message, id: `mail-${requestCount}` }],
      nextCursor: requestCount < 55 ? `cursor-${requestCount}` : null,
      total: 55,
    })
  })

  await assert.rejects(fetchInboxEmails(settings), /Email 邮件分页响应无效/)
  assert.equal(requestCount, 2)

  mode = 'empty'
  requestCount = 0
  await assert.rejects(fetchInboxEmails(settings), /Email 邮件分页响应无效/)
  assert.equal(requestCount, 1)

  mode = 'many'
  requestCount = 0
  const result = await fetchInboxEmails(settings)
  assert.equal(requestCount, 55)
  assert.equal(result.items.length, 55)
  assert.equal(result.unreadCount, 55)
})

test('Inbox validates the page and every summary in both views', async (t) => {
  const page = { items: [], nextCursor: null, total: -2.9 }
  let invalidView = 'unread'
  let payload: unknown = page
  t.mock.method(globalThis, 'fetch', async (input) => {
    const view = new URL(String(input)).searchParams.get('view')
    return Response.json(view === invalidView ? payload : page)
  })
  const result = await fetchInboxEmails(settings)
  assert.deepEqual(result.items, [])
  assert.equal(result.unreadCount, 0)

  for (const view of ['unread', 'all']) {
    invalidView = view
    for (const invalid of [[], { ...page, items: {} }, { ...page, nextCursor: 1 }, { ...page, total: '0' }]) {
      payload = invalid
      await assert.rejects(fetchInboxEmails(settings), /Email 邮件列表响应格式无效/)
    }
    for (const invalid of [{ id: null }, { from: [{ address: 'sender@example.com', name: false }] },
      { folder: 'archive' }, { read: 'false' }, { labels: [null] }, { forwardedVia: 1 }]) {
      payload = { ...page, items: [message, { ...message, ...invalid }] }
      await assert.rejects(fetchInboxEmails(settings), /Email 邮件摘要响应格式无效/)
    }
  }
})

test('Email detail and read requests encode the message ID and handle nullable fields', async (t) => {
  const path = `${settings.baseUrl}/api/v1/messages/mail%2F1%3Fpart%3D%23%E9%82%AE%E4%BB%B6`
  const signal = new AbortController().signal
  let detail = message
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    assert.equal(init.signal, signal)
    const headers = new Headers(init.headers)
    assert.equal(headers.get('Authorization'), `Bearer ${settings.apiKey}`)
    if (init.method === 'PATCH') {
      assert.equal(input, `${path}/read`)
      assert.equal(headers.get('Content-Type'), 'application/json')
      assert.equal(init.body, JSON.stringify({ read: true }))
      return Response.json({ ok: true, read: true })
    }
    assert.equal(init.method, 'GET')
    assert.equal(input, path)
    return Response.json(detail)
  })

  assert.deepEqual(await fetchEmailDetail(draft, message.id, signal), detail)
  detail = { ...message, html: null, verificationCode: null, unsubscribeUrl: null, forwardedVia: null }
  assert.deepEqual(await fetchEmailDetail(draft, message.id, signal), detail)
  await markEmailAsRead(draft, message.id, signal)
})

test('Email detail rejects malformed recipients, attachments, and content', async (t) => {
  let response: Response
  t.mock.method(globalThis, 'fetch', async () => response)
  for (const invalid of [{ to: [{}] }, { cc: null }, { attachments: [{ ...message.attachments[0], size: '100' }] },
    { attachments: [{ ...message.attachments[0], id: 1 }] }, { text: null }, { html: {} },
    { verificationCode: 12345 }, { unsubscribeUrl: false }]) {
    response = Response.json({ ...message, ...invalid })
    await assert.rejects(fetchEmailDetail(settings, message.id), /Email 邮件详情响应格式无效/)
  }
  response = new Response('{')
  await assert.rejects(fetchEmailDetail(settings, message.id), /Email 邮件详情响应格式无效/)
})

test('Mark email as read rejects non-JSON or unconfirmed 200 responses', async (t) => {
  let response: Response
  t.mock.method(globalThis, 'fetch', async () => response)
  for (const invalid of [
    new Response('<html>Sign in</html>', { status: 200 }),
    Response.json({ ok: true, read: false }),
    Response.json({ ok: false, read: true }),
    Response.json({}),
  ]) {
    response = invalid
    await assert.rejects(markEmailAsRead(settings, message.id), /Email 标记已读响应格式无效/)
  }
})

test('Email request errors carry HTTP status and API detail or status text', async (t) => {
  let response = Response.json({ error: { code: 'UNAUTHORIZED', message: 'Invalid API key' } }, { status: 401 })
  t.mock.method(globalThis, 'fetch', async () => response)
  await assert.rejects(validateEmailConfig(settings.baseUrl, settings.apiKey), /Email 请求失败：401 Invalid API key/)
  response = Response.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 })
  await assert.rejects(fetchInboxEmails(settings), /Email 请求失败：401 UNAUTHORIZED/)
  response = Response.json({ error: { message: 'Message missing' } }, { status: 404 })
  await assert.rejects(fetchEmailDetail(settings, message.id), /Email 请求失败：404 Message missing/)
  response = new Response('Bad gateway', { status: 502, statusText: 'Bad Gateway' })
  await assert.rejects(markEmailAsRead(settings, message.id), /Email 请求失败：502 Bad Gateway/)
})

test('Email requests propagate cancellation through subsequent pages', async (t) => {
  const controller = new AbortController()
  const reason = new Error('Cancelled')
  const fetch = t.mock.method(globalThis, 'fetch', async (input, init) => {
    init.signal.throwIfAborted()
    const query = new URL(String(input)).searchParams
    assert.equal(query.has('cursor'), false)
    if (query.get('view') === 'all') {
      controller.abort(reason)
    }
    return Response.json({ items: [], nextCursor: 'next', total: 0 })
  })

  await assert.rejects(fetchInboxEmails(settings, controller.signal), (error) => error === reason)
  assert.equal(fetch.mock.callCount(), 3)
})

test('Email settings draft reuses stored API key only for the same origin', () => {
  assert.deepEqual(
    resolveEmailSettingsDraft({ baseUrl: 'https://mail.example.com/v2/api/v1/', apiKey: '   ' }, settings),
    { baseUrl: 'https://mail.example.com/v2', apiKey: settings.apiKey },
  )
  assert.throws(
    () => resolveEmailSettingsDraft({ baseUrl: 'https://other.example.com/', apiKey: '   ' }, settings),
    /更换服务器地址时请重新输入 API Key/,
  )
  assert.deepEqual(
    resolveEmailSettingsDraft({ baseUrl: 'https://other.example.com/', apiKey: 'new-key' }, settings),
    { baseUrl: 'https://other.example.com', apiKey: 'new-key' },
  )
  assert.throws(
    () => resolveEmailSettingsDraft({ baseUrl: 'https://mail.example.com/', apiKey: '' }, defaultEmailSettings()),
    /请输入 API Key/,
  )
})

test('Marking an inbox email read keeps it, re-sorts it and decrements the server count once', () => {
  const target = { ...message, id: 'm3' }
  const unread = { ...message, id: 'm2' }
  const read = { ...message, id: 'm1', read: true, displayTime: '2026-08-06T00:00:00Z' }
  const data = { items: [target, unread, read], unreadCount: 123, fetchedAt: 100 }

  const marked = markInboxEmailRead(data, target.id)
  assert.deepEqual(marked, { items: [unread, read, { ...target, read: true }], unreadCount: 122, fetchedAt: 100 })
  assert.equal(markInboxEmailRead(marked, target.id), marked)
  assert.equal(markInboxEmailRead(data, 'missing'), data)
  assert.equal(markInboxEmailRead(null, target.id), null)
  assert.equal(markInboxEmailRead({ ...data, unreadCount: 1 }, target.id)?.unreadCount, 1)
  assert.deepEqual(data.items, [target, unread, read])
  assert.equal(target.read, false)
})

test('Inbox refresh reconciles only unread messages marked read after the refresh started', () => {
  const mostRecent = { ...message, id: 'm5' }
  const alsoMarked = { ...message, id: 'm4' }
  const sameSeq = { ...message, id: 'm3' }
  const earlierSeq = { ...message, id: 'm2' }
  const alreadyRead = { ...message, id: 'm1', read: true, displayTime: '2026-08-06T00:00:00Z' }
  const refreshed = {
    items: [mostRecent, alsoMarked, sameSeq, earlierSeq, alreadyRead],
    unreadCount: 123,
    fetchedAt: 100,
  }
  const readSeqs = new Map([['m5', 4], ['m4', 3], ['m3', 2], ['m2', 1], ['m1', 3], ['missing', 4]])

  const reconciled = reconcileInboxEmailsAfterRefresh(refreshed, readSeqs, 2)
  assert.deepEqual(reconciled, {
    items: [sameSeq, earlierSeq, alreadyRead, { ...mostRecent, read: true }, { ...alsoMarked, read: true }],
    unreadCount: 121,
    fetchedAt: 100,
  })
  assert.equal(reconcileInboxEmailsAfterRefresh(reconciled, readSeqs, 2), reconciled)
  assert.equal(reconcileInboxEmailsAfterRefresh(refreshed, readSeqs, 4), refreshed)
  assert.equal(reconcileInboxEmailsAfterRefresh(refreshed, new Map(), 2), refreshed)
  assert.equal(reconcileInboxEmailsAfterRefresh({ ...refreshed, unreadCount: 3 }, readSeqs, 2).unreadCount, 2)
  assert.deepEqual(refreshed.items, [mostRecent, alsoMarked, sameSeq, earlierSeq, alreadyRead])
  assert.equal(mostRecent.read, false)
  assert.equal(alsoMarked.read, false)
  assert.equal(shouldResyncInboxAfterMarkRead(null, 'm1', false), true)
  assert.equal(
    shouldResyncInboxAfterMarkRead(
      { items: [{ ...message, id: 'm1', read: false }], unreadCount: 5, fetchedAt: 1 },
      'm1',
      false,
    ),
    false,
  )
  // 100+ unread messages need a post-PATCH refresh so the next unread outside the cap can enter.
  assert.equal(
    shouldResyncInboxAfterMarkRead(
      { items: [{ ...message, id: 'm1', read: false }], unreadCount: 100, fetchedAt: 1 },
      'm1',
      false,
    ),
    true,
  )
  // A full 100-item list needs a post-PATCH refresh even with 1 unread so a newer read email can replace an old one.
  assert.equal(
    shouldResyncInboxAfterMarkRead(
      {
        items: Array.from({ length: 100 }, (_, i) => ({ ...message, id: `m${i + 1}`, read: i > 0 })),
        unreadCount: 1,
        fetchedAt: 1,
      },
      'm1',
      false,
    ),
    true,
  )
  // An in-flight refresh or a message displaced out of the 100-item slice also requires a forced resync.
  assert.equal(
    shouldResyncInboxAfterMarkRead(
      { items: [{ ...message, id: 'm1', read: false }], unreadCount: 5, fetchedAt: 1 },
      'm1',
      true,
    ),
    true,
  )
  assert.equal(
    shouldResyncInboxAfterMarkRead(
      { items: [{ ...message, id: 'm2', read: false }], unreadCount: 5, fetchedAt: 1 },
      'm1',
      false,
    ),
    true,
  )
})

test('Safe email anchor extraction works across realms and text nodes', () => {
  const anchor = {
    getAttribute: (name: string) => (name === 'data-safe-href' ? 'https://example.com/path' : null),
    textContent: '  Open   Link  ',
  }
  const crossRealmElement = {
    closest: (selector: string) => (selector === 'a[data-safe-href]' ? anchor : null),
  }
  const crossRealmTextNode = {
    parentElement: crossRealmElement,
  }
  assert.deepEqual(extractSafeEmailAnchor(crossRealmElement), {
    url: 'https://example.com/path',
    label: 'Open Link',
  })
  assert.deepEqual(extractSafeEmailAnchor(crossRealmTextNode), {
    url: 'https://example.com/path',
    label: 'Open Link',
  })
  assert.equal(
    extractSafeEmailAnchor({
      closest: () => ({ getAttribute: () => 'javascript:alert(1)', textContent: 'Bad' }),
    }),
    null,
  )
})

test('Email links accept only absolute HTTP, HTTPS, and mailto URLs', () => {
  assert.equal(safeEmailLinkUrl('HTTPS://MAIL.EXAMPLE.COM'), 'https://mail.example.com/')
  assert.equal(safeEmailLinkUrl('http://mail.example.com/help'), 'http://mail.example.com/help')
  assert.equal(safeEmailLinkUrl('mailto:reader@example.com'), 'mailto:reader@example.com')
  for (const link of ['//mail.example.com', '/relative', 'javascript:void(0)', 'data:text/plain,example',
    'file:///mail', 'ftp://mail.example.com', 'blob:https://mail.example.com/id', '']) {
    assert.equal(safeEmailLinkUrl(link), null)
  }
})

test('Email iframe srcdoc avoids collapsing table columns and squishing table images', () => {
  const bodyHtml = '<table><tr><th>Status</th></tr></table>'
  const blocked = wrapEmailMessageSrcDoc(bodyHtml, false)
  const allowed = wrapEmailMessageSrcDoc(bodyHtml, true)

  assert.match(blocked, /overflow-wrap:break-word/)
  assert.doesNotMatch(blocked, /overflow-wrap:anywhere/)
  assert.doesNotMatch(blocked, /img,table\{max-width:100%\}/)
  assert.doesNotMatch(blocked, /table\{max-width:100%\}/)
  assert.match(blocked, /:where\(img:not\(table img\)\)\{max-width:100%;height:auto\}/)
  assert.match(blocked, /<html style="[^"]*overflow:auto!important/)
  assert.match(blocked, /img-src data:;/)
  assert.match(allowed, /img-src data: http: https:;/)
  assert.ok(blocked.endsWith(`${bodyHtml}</body></html>`))
  assert.ok(allowed.endsWith(`${bodyHtml}</body></html>`))
})
