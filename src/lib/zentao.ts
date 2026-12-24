import { md5 } from 'js-md5'
import { buildZentaoPreview, ZentaoSessionExpired } from './zentao-detail.ts'

const RESOLVED_LIMIT = 500
const ZENTAO_SETTINGS_KEY = 'mytab.zentaoSettings.v1'

type ZentaoConnection = {
  baseUrl: string
  account: string
  productIds: string
}

export type ZentaoSettingsDraft = ZentaoConnection & { password: string }
export type ZentaoSettings = ZentaoConnection & { passwordHash: string }

export type ZentaoBug = {
  id: number
  productId: number
  productName: string
  assignedToMe: boolean
  assigneeName: string | null
  title: string
  priority: number
  openedDate: string
  resolvedDate?: string
  url: string
}

export const defaultZentaoSettings = (): ZentaoSettings => ({
  baseUrl: '', account: '', passwordHash: '', productIds: '',
})

export function isZentaoConfigured(settings: ZentaoSettings) {
  return Boolean(settings.baseUrl && settings.account && settings.passwordHash && settings.productIds)
}

export function normalizeZentaoBaseUrl(baseUrl: string) {
  if (!URL.canParse(baseUrl)) throw new Error('请输入有效的禅道服务地址')
  const url = new URL(baseUrl)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || /[?#]/.test(url.href)) {
    throw new Error('禅道地址仅支持不含账号、查询参数或片段的 HTTP 或 HTTPS 地址')
  }
  const path = url.pathname.replace(/\/+$/, '') || '/zentao'
  return url.origin + path
}

function normalizeConnection({ baseUrl, account, productIds }: ZentaoConnection) {
  if (!account.trim()) throw new Error('请输入禅道账号')
  const ids = productIds.trim().split(/[,，\s]+/)
  if (!ids.every(id => /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)))) {
    throw new Error('请输入正整数产品 ID，多个 ID 用逗号分隔')
  }
  return { baseUrl: normalizeZentaoBaseUrl(baseUrl), account: account.trim(), productIds: [...new Set(ids)].join(',') }
}

export function resolveZentaoSettingsDraft(draft: ZentaoSettingsDraft, current: ZentaoSettings): ZentaoSettings {
  const connection = normalizeConnection(draft)
  const sameLogin = connection.baseUrl === current.baseUrl && connection.account === current.account
  // ZenTao 11 uses this digest with a fresh random challenge on each login.
  const password = draft.password.trim()
  if (password) return { ...connection, passwordHash: md5(password) }
  if (sameLogin && current.passwordHash) return { ...connection, passwordHash: current.passwordHash }
  throw new Error('请输入禅道密码，更换地址或账号后需重新输入')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export async function loadZentaoSettings(): Promise<ZentaoSettings> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return defaultZentaoSettings()
  try {
    const stored = (await chrome.storage.local.get(ZENTAO_SETTINGS_KEY))[ZENTAO_SETTINGS_KEY]
    if (isRecord(stored) && typeof stored.baseUrl === 'string' && typeof stored.account === 'string'
      && typeof stored.productIds === 'string' && typeof stored.passwordHash === 'string'
      && /^[a-f0-9]{32}$/.test(stored.passwordHash)) {
      const { baseUrl, account, passwordHash, productIds } = stored
      return { ...normalizeConnection({ baseUrl, account, productIds }), passwordHash }
    }
  } catch {
    return defaultZentaoSettings()
  }
  return defaultZentaoSettings()
}

export async function saveZentaoSettings(settings: ZentaoSettings) {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    throw new Error('禅道配置仅支持浏览器扩展环境')
  }
  await chrome.storage.local.set({ [ZENTAO_SETTINGS_KEY]: settings })
}

export async function clearZentaoSettings() {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.remove(ZENTAO_SETTINGS_KEY)
  }
}

export async function requestZentaoHostPermission(baseUrl: string) {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    throw new Error('禅道配置仅支持浏览器扩展环境')
  }
  const { protocol, hostname } = new URL(baseUrl)
  const granted = await chrome.permissions.request({ origins: [`${protocol}//${hostname}/*`] })
  if (!granted) throw new Error('未授予禅道服务访问权限')
}

export class ZentaoConnectionError extends Error {}

async function requestResponse(url: string, error: string, signal?: AbortSignal, body?: URLSearchParams) {
  const timeout = AbortSignal.timeout(20_000)
  let response: Response
  try {
    response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      body,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
  } catch {
    throw new ZentaoConnectionError('无法连接禅道，请检查服务地址、网络和访问权限')
  }
  if (!response.ok) throw new Error(`${error}（HTTP ${response.status}）`)

  return response
}

async function request(url: string, error: string, signal?: AbortSignal, body?: URLSearchParams) {
  const response = await requestResponse(url, error, signal, body)
  // The legacy JSON API wraps session and browse results in a JSON-encoded string.
  try {
    const result: unknown = await response.json()
    if (isRecord(result) && result.status === 'success') {
      const data: unknown = typeof result.data === 'string' ? JSON.parse(result.data) : result.user
      if (isRecord(data)) return data
    }
  } catch {
    // Expired sessions can return an HTML login page. Never echo server data.
  }
  throw new Error(error)
}

async function login({ baseUrl, account, passwordHash }: ZentaoSettings, signal?: AbortSignal) {
  const sessionError = '无法获取禅道会话，请检查服务地址'
  const { sessionName, sessionID, rand } = await request(`${baseUrl}/api-getsessionid.json`, sessionError, signal)
  if (typeof sessionName !== 'string' || !sessionName || typeof sessionID !== 'string' || !sessionID
    || typeof rand !== 'number') throw new Error(sessionError)

  const query = new URLSearchParams({ [sessionName]: sessionID })
  const loginError = '禅道登录失败，请检查账号和密码'
  const user = await request(`${baseUrl}/user-login.json?${query}`, loginError, signal, new URLSearchParams({
    account, password: md5(passwordHash + rand), verifyRand: String(rand),
  }))
  if (typeof user.account !== 'string' || !user.account) throw new Error(loginError)
  return { query, account: user.account }
}

function decodeZentaoTitle(title: string) {
  // Decode one layer of HTML escaping, keeping literal entity text intact.
  return title.replaceAll('&lt;', '<').replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"').replace(/&(?:apos|#0?39|#x27);/g, "'")
    .replaceAll('&amp;', '&')
}

export async function fetchZentaoBugs(
  settings: ZentaoSettings, signal?: AbortSignal, resolvedByMeOnly = false,
): Promise<ZentaoBug[]> {
  const { query, account } = await login(settings, signal)
  const bugs = new Map<number, ZentaoBug>()
  const browseType = resolvedByMeOnly ? 'resolvedbyme' : 'unresolved'
  const order = resolvedByMeOnly ? 'resolvedDate_desc' : 'id_desc'
  const pageSize = resolvedByMeOnly ? RESOLVED_LIMIT : 1000
  for (const product of settings.productIds.split(',')) {
    const previousSize = bugs.size
    const error = `无法读取禅道产品 ${product} 的${resolvedByMeOnly ? '由我解决' : '未解决'} Bug，请检查产品 ID 和访问权限`
    const browse = `${settings.baseUrl}/bug-browse-${product}-0-${browseType}-0-${order}-0-${pageSize}`
    let pages = 1
    for (let page = 1; page <= pages; page++) {
      const data = await request(`${browse}-${page}.json?${query}`, error, signal)
      if (String(data.productID) !== product || data.browseType !== browseType
        || !Array.isArray(data.bugs) || !isRecord(data.pager)
        || Number(data.pager.pageID) !== page) throw new Error(error)
      pages = Number(data.pager.pageTotal)
      if (!Number.isSafeInteger(pages) || pages < 0) throw new Error(error)
      const productName = typeof data.productName === 'string' ? data.productName.trim() : ''
      const users = isRecord(data.users) ? data.users : {}

      for (const bug of data.bugs) {
        if (!isRecord(bug) || String(bug.product) !== product || typeof bug.assignedTo !== 'string'
          || typeof bug.status !== 'string') throw new Error(error)
        let resolvedDate: string | undefined
        if (resolvedByMeOnly) {
          if (bug.status !== 'resolved' && bug.status !== 'closed') continue
          if (typeof bug.resolvedBy !== 'string') throw new Error(error)
          if (bug.resolvedBy !== account) continue
          if (typeof bug.resolvedDate !== 'string'
            || !Number.isFinite(Date.parse(bug.resolvedDate.replace(' ', 'T')))) throw new Error(error)
          resolvedDate = bug.resolvedDate
        } else if (bug.status !== 'active' || bug.resolution) continue
        const name = bug.assignedTo && users[bug.assignedTo]
        const id = Number(bug.id)
        const priority = Number(bug.pri)
        if (!Number.isSafeInteger(id) || id < 1 || typeof bug.title !== 'string'
          || !Number.isInteger(priority)
          || typeof bug.openedDate !== 'string') throw new Error(error)
        bugs.set(id, {
          id, productId: Number(product), productName, title: decodeZentaoTitle(bug.title), priority, openedDate: bug.openedDate,
          ...(resolvedDate && { resolvedDate }),
          assignedToMe: bug.assignedTo === account,
          assigneeName: (typeof name === 'string' && name.trim()) || bug.assignedTo || null,
          url: `${settings.baseUrl}/bug-view-${id}.html`,
        })
      }
      // Later pages of this product cannot enter the global top 500.
      if (resolvedByMeOnly && bugs.size - previousSize >= RESOLVED_LIMIT) break
    }
  }
  const result = [...bugs.values()]
  if (!resolvedByMeOnly) return result.sort((a, b) => b.id - a.id)
  return result.sort((a, b) => b.resolvedDate!.localeCompare(a.resolvedDate!) || b.id - a.id)
    .slice(0, RESOLVED_LIMIT)
}

export function selectZentaoBugs(
  unresolved: ZentaoBug[] | null,
  resolved: ZentaoBug[] | null,
  assignedToMeOnly: boolean,
  resolvedByMeOnly: boolean,
) {
  const pending = assignedToMeOnly && unresolved ? unresolved.filter(bug => bug.assignedToMe) : unresolved
  return {
    visibleBugs: resolvedByMeOnly ? resolved : pending,
    badgeCount: pending?.length ?? 0,
  }
}

export async function fetchZentaoBugDetail(settings: ZentaoSettings, bugId: number, signal?: AbortSignal) {
  try {
    return await loadZentaoBugDetail(settings, bugId, signal)
  } catch (error) {
    if (!(error instanceof ZentaoSessionExpired)) throw error
    signal?.throwIfAborted()
    return loadZentaoBugDetail(settings, bugId, signal)
  }
}

async function loadZentaoBugDetail(settings: ZentaoSettings, bugId: number, signal?: AbortSignal) {
  const { query } = await login(settings, signal)
  const url = `${settings.baseUrl}/bug-view-${bugId}.html`
  const response = await requestResponse(`${url}?${query}`, '无法读取禅道 Bug 详情', signal)
  return buildZentaoPreview(await response.text(), url, query, async imageUrl => {
    const image = await requestResponse(`${imageUrl}?${query}`, '无法读取禅道截图', signal)
    const blob = await image.blob()
    if (!/^image\/(png|jpe?g|gif|webp|bmp|avif)$/i.test(blob.type)) throw new Error('截图格式不支持')
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  }, signal)
}
