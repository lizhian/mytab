import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  clearZentaoSettings,
  defaultZentaoSettings,
  fetchZentaoBugs,
  fetchZentaoBugDetail,
  loadZentaoSettings,
  requestZentaoHostPermission,
  resolveZentaoSettingsDraft,
  saveZentaoSettings,
  selectZentaoBugs,
  ZentaoConnectionError,
} from '../src/lib/zentao.ts'
import { zentaoImageUrl, zentaoPreviewLink } from '../src/lib/zentao-detail.ts'

const draft = {
  baseUrl: 'http://example.test:8080/',
  account: 'alice',
  password: 'test#password',
  productIds: '55, 54，55',
}

const md5 = (value: string) => createHash('md5').update(value).digest('hex')

test('ZenTao settings normalize the installation path and multiple positive product IDs', () => {
  const settings = resolveZentaoSettingsDraft(draft, defaultZentaoSettings())
  assert.deepEqual(settings, {
    baseUrl: 'http://example.test:8080/zentao',
    account: 'alice',
    passwordHash: md5(draft.password),
    productIds: '55,54',
  })
  for (const productIds of ['', '0', '5.4', '54,invalid', '-1', '9007199254740992']) {
    assert.throws(() => resolveZentaoSettingsDraft({ ...draft, productIds }, settings), /产品 ID/)
  }
  for (const baseUrl of ['file:///a', 'https://user@host/', 'https://host/?q=1', 'https://host/#a']) {
    assert.throws(() => resolveZentaoSettingsDraft({ ...draft, baseUrl }, settings), /地址/)
  }
  const edit = { ...draft, baseUrl: settings.baseUrl + '/', password: '', productIds: '54' }
  assert.deepEqual(resolveZentaoSettingsDraft(edit, settings), { ...settings, productIds: '54' })
  for (const change of [{ account: 'bob' }, { baseUrl: 'https://elsewhere.test' }, { baseUrl: draft.baseUrl + 'other' }]) {
    assert.throws(() => resolveZentaoSettingsDraft({ ...edit, ...change }, settings), /密码/)
  }
})

const settings = resolveZentaoSettingsDraft(draft, defaultZentaoSettings())
const bug = {
  id: '101', product: '55', assignedTo: 'Alice', status: 'active', resolution: '',
  title: '打开报表', pri: '2', severity: '3', openedDate: '2026-01-02 12:00:00',
}

function success(data: unknown) {
  return Response.json({ status: 'success', data: JSON.stringify(data) })
}

function session() {
  return success({ sessionName: 'zentaosid', sessionID: 'session', rand: 123 })
}

test('ZenTao merges unresolved bugs across products and pages and identifies the authenticated assignee', async t => {
  const paths: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    paths.push(url.pathname)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    if (url.pathname.endsWith('api-getsessionid.json')) return session()
    assert.equal(url.search, '?zentaosid=session')
    if (url.pathname.endsWith('user-login.json')) {
      const form = new URLSearchParams(String(init.body))
      assert.equal(init.method, 'POST')
      assert.equal(form.get('account'), draft.account)
      assert.equal(form.get('password'), md5(md5(draft.password) + '123'))
      assert.equal(form.get('verifyRand'), '123')
      return Response.json({ status: 'success', user: { account: 'Alice' } })
    }
    const isFirst = url.pathname.endsWith('-1.json')
    const productID = url.pathname.includes('browse-55-') ? 55 : 54
    const bugs = productID === 54
      ? [{ ...bug, id: '102', product: '54' }]
      : isFirst
        ? [
            { ...bug, id: '105', assignedTo: 'other', title: '登录 http://&lt;管理平台IP&gt;:5601' },
            { ...bug, id: '104', assignedTo: '' },
            { ...bug, id: '103', assignedTo: 'unknown' },
            { ...bug, id: '107', status: 'resolved' },
            { ...bug, id: '106', resolution: 'fixed' },
          ]
        : [bug]
    return success({
      productID, browseType: 'unresolved', bugs,
      users: { Alice: '小艾', other: '小李', '': '请选择' },
      productName: productID === 54 ? '客户服务平台（企业版）' : '数据分析系统',
      pager: { pageID: isFirst ? '1' : '2', pageTotal: productID === 55 ? 2 : 1 },
    })
  })
  const bugs = await fetchZentaoBugs(settings)
  assert.deepEqual(bugs.map(item => item.id), [105, 104, 103, 102, 101])
  assert.equal(bugs[0].title, '登录 http://<管理平台IP>:5601')
  assert.deepEqual(bugs.map(item => item.assigneeName), ['小李', null, 'unknown', '小艾', '小艾'])
  const mine = bugs.filter(item => item.assignedToMe)
  assert.deepEqual(mine.map(item => item.id), [102, 101])
  assert.equal(mine[0].productName, '客户服务平台（企业版）')
  assert.deepEqual(mine[1], {
    id: 101, productId: 55, productName: '数据分析系统', title: bug.title, priority: 2, openedDate: bug.openedDate,
    assignedToMe: true, assigneeName: '小艾',
    url: 'http://example.test:8080/zentao/bug-view-101.html',
  })
  assert.deepEqual(paths, [
    '/zentao/api-getsessionid.json', '/zentao/user-login.json',
    '/zentao/bug-browse-55-0-unresolved-0-id_desc-0-1000-1.json',
    '/zentao/bug-browse-55-0-unresolved-0-id_desc-0-1000-2.json',
    '/zentao/bug-browse-54-0-unresolved-0-id_desc-0-1000-1.json',
  ])
})

test('ZenTao reports an unreachable intranet separately from an empty inbox', async t => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  await assert.rejects(fetchZentaoBugs(settings), ZentaoConnectionError)
})

test('ZenTao login errors and inaccessible products never look like an empty or complete inbox', async t => {
  const responses = [
    session(), Response.json({ status: 'failed', reason: 'sensitive' }),
    session(), Response.json({ status: 'success', user: { account: 'Alice' } }),
    success({ productID: 55, browseType: 'unresolved', bugs: [bug], pager: { pageID: 1, pageTotal: 1 } }),
    new Response('<html>login</html>'),
  ]
  t.mock.method(globalThis, 'fetch', async () => responses.shift())
  await assert.rejects(fetchZentaoBugs(settings), /禅道登录失败/)
  await assert.rejects(fetchZentaoBugs(settings), /产品 54/)
})

test('ZenTao distinguishes an empty inbox from an unexpected product or a repeated page', async t => {
  const empty = { productID: 55, browseType: 'unresolved', bugs: [], pager: { pageID: '1', pageTotal: 0 } }
  const first = { ...empty, bugs: [bug], pager: { pageID: '1', pageTotal: 2 } }
  const pages = [empty, { ...empty, productID: 54 }, first, first]
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('api-getsessionid')) return session()
    if (url.includes('user-login')) return Response.json({ status: 'success', user: { account: 'Alice' } })
    return success(pages.shift())
  })
  const single = { ...settings, productIds: '55' }
  assert.deepEqual(await fetchZentaoBugs(single), [])
  await assert.rejects(fetchZentaoBugs(single), /产品 55/)
  await assert.rejects(fetchZentaoBugs(single), /产品 55/)
})

test('ZenTao requests just the configured host and keeps credentials in local extension storage', async () => {
  const storage: Record<string, unknown> = {}
  const original = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: {
      permissions: {
        request: async ({ origins }: chrome.permissions.Permissions) => {
          assert.deepEqual(origins, ['http://example.test/*'])
          return false
        },
      },
      storage: { local: {
        get: async () => storage,
        set: async (values: Record<string, unknown>) => Object.assign(storage, values),
        remove: async (key: string) => { delete storage[key] },
      } },
    },
  })
  try {
    await assert.rejects(requestZentaoHostPermission(settings.baseUrl), /权限/)
    await saveZentaoSettings(settings)
    assert.ok(!JSON.stringify(storage).includes(draft.password))
    assert.deepEqual(await loadZentaoSettings(), settings)
    await clearZentaoSettings()
    assert.deepEqual(await loadZentaoSettings(), defaultZentaoSettings())
  } finally {
    if (original) Object.defineProperty(globalThis, 'chrome', original)
    else Reflect.deleteProperty(globalThis, 'chrome')
  }
})

test('ZenTao keeps the latest 500 unique resolutions across products and pages', async t => {
  const pages: string[] = []
  const resolved = {
    ...bug, assignedTo: 'other', resolvedBy: 'Alice', status: 'resolved',
    resolution: 'fixed', resolvedDate: '2026-03-01 12:00:00',
  }
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const path = new URL(input).pathname
    if (path.endsWith('api-getsessionid.json')) return session()
    if (path.endsWith('user-login.json')) return Response.json({ status: 'success', user: { account: 'Alice' } })
    pages.push(path)
    const productID = path.includes('browse-55-') ? 55 : 54
    const pageID = path.endsWith('-1.json') ? 1 : 2
    const bugs = productID === 54
      ? [{ ...resolved, product: '54', id: 1, status: 'closed', resolvedDate: '2026-03-02 08:00:00',
          title: '&quot;A&amp;B&quot; &#039;测试&#039; &amp;lt; <原文>' }]
      : pageID === 1
        ? [
            { ...resolved, id: 777, resolvedBy: 'other', assignedTo: 'Alice' },
            { ...resolved, id: 778, status: 'active' },
            { ...resolved, id: 600 },
            ...Array.from({ length: 497 }, (_, i) => ({ ...resolved, id: 600 - i })),
          ]
        : [103, 102, 101].map(id => ({ ...resolved, id, resolvedDate: '2026-02-01 08:00:00' }))
    return success({ productID, browseType: 'resolvedbyme', bugs, pager: { pageID, pageTotal: productID === 55 ? 3 : 1 } })
  })
  const bugs = await fetchZentaoBugs(settings, undefined, true)
  assert.deepEqual(pages, [
    '/zentao/bug-browse-55-0-resolvedbyme-0-resolvedDate_desc-0-500-1.json',
    '/zentao/bug-browse-55-0-resolvedbyme-0-resolvedDate_desc-0-500-2.json',
    '/zentao/bug-browse-54-0-resolvedbyme-0-resolvedDate_desc-0-500-1.json',
  ])
  assert.equal(bugs[0].resolvedDate, '2026-03-02 08:00:00')
  assert.equal(bugs[0].title, `"A&B" '测试' &lt; <原文>`)
  assert.deepEqual(bugs.map(item => item.id), [1, ...Array.from({ length: 499 }, (_, i) => 600 - i)])
})

test('ZenTao rejects incomplete resolution data instead of showing a misleading history', async t => {
  const resolved = { ...bug, status: 'resolved', resolvedBy: 'Alice', resolvedDate: '2026-01-02 10:00:00' }
  const entries = [{ ...resolved, resolvedBy: undefined }, { ...resolved, resolvedDate: 'invalid' }]
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('api-getsessionid')) return session()
    if (url.includes('user-login')) return Response.json({ status: 'success', user: { account: 'Alice' } })
    return success({ productID: 55, browseType: 'resolvedbyme', bugs: [entries.shift()], pager: { pageID: 1, pageTotal: 1 } })
  })
  const single = { ...settings, productIds: '55' }
  await assert.rejects(fetchZentaoBugs(single, undefined, true), /由我解决/)
  await assert.rejects(fetchZentaoBugs(single, undefined, true), /由我解决/)
})

test('ZenTao badge counts only unresolved bugs independently of the displayed history', () => {
  const mine = {
    id: 1, productId: 55, productName: '产品', assignedToMe: true, assigneeName: 'Alice',
    title: bug.title, priority: 2, openedDate: bug.openedDate, url: '/bug-view-1.html',
  }
  const unresolved = [mine, { ...mine, id: 2, assignedToMe: false }]
  const resolved = [{ ...mine, id: 3, resolvedDate: '2026-02-01 12:00:00' }]
  assert.deepEqual(selectZentaoBugs(unresolved, resolved, true, false), { visibleBugs: [mine], badgeCount: 1 })
  assert.deepEqual(selectZentaoBugs(unresolved, resolved, false, false), { visibleBugs: unresolved, badgeCount: 2 })
  assert.deepEqual(selectZentaoBugs(unresolved, resolved, false, true), { visibleBugs: resolved, badgeCount: 2 })
  assert.deepEqual(selectZentaoBugs(unresolved, null, false, true), { visibleBugs: null, badgeCount: 2 })
  assert.deepEqual(selectZentaoBugs(null, resolved, false, true), { visibleBugs: resolved, badgeCount: 0 })
  assert.deepEqual(selectZentaoBugs([], resolved, false, true), { visibleBugs: resolved, badgeCount: 0 })
})

test('ZenTao detail authenticates on demand and reports permission failures without exposing the session', async t => {
  const paths: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    paths.push(url.pathname + url.search)
    if (url.pathname.endsWith('api-getsessionid.json')) return session()
    if (url.pathname.endsWith('user-login.json')) return Response.json({ status: 'success', user: { account: 'Alice' } })
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    return new Response('sensitive', { status: 403 })
  })
  await assert.rejects(fetchZentaoBugDetail(settings, 101), /^Error: 无法读取禅道 Bug 详情（HTTP 403）$/)
  assert.deepEqual(paths, [
    '/zentao/api-getsessionid.json',
    '/zentao/user-login.json?zentaosid=session',
    '/zentao/bug-view-101.html?zentaosid=session',
  ])
})

test('ZenTao only authenticates image reads under the configured installation', () => {
  const page = settings.baseUrl + '/bug-view-101.html'
  const expected = settings.baseUrl + '/file-read-22.png'
  assert.equal(zentaoImageUrl('file-read-22.png?x=1#top', page), expected)
  assert.equal(zentaoImageUrl('/zentao/file-read-22.png', page), expected)
  for (const src of ['//other.test/zentao/file-read-22.png', '../file-read-22.png', 'bug-delete-22.html',
    'file-read-22.svg', 'file-read-22.png/../bug-delete-1.html', 'data:text/html,x', 'javascript:void(0)']) {
    assert.equal(zentaoImageUrl(src, page), null)
  }
})

test('ZenTao preview resolves relative links without copying session parameters', () => {
  const page = settings.baseUrl + '/bug-view-101.html'
  const query = new URLSearchParams({ zentaosid: 'secret' })
  const link = (href: string) => zentaoPreviewLink(href, page, query)?.href
  assert.equal(link('file-download-2.html?zentaosid=secret'), settings.baseUrl + '/file-download-2.html')
  assert.equal(link('bug-view-3.html'), settings.baseUrl + '/bug-view-3.html')
  assert.equal(link('https://example.org/?a=1&zentaosid=secret'), 'https://example.org/?a=1')
  for (const href of ['', '#tab', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pass@example.org']) {
    assert.equal(link(href), undefined)
  }
})
