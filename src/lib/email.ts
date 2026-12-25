const EMAIL_SETTINGS_KEY = 'mytab.emailSettings.v1'
const HIDE_SCROLL_THRESHOLD = 24
const SHOW_TOP_THRESHOLD = 8
const OVERFLOW_BUFFER = 24

export type EmailSettings = {
  baseUrl: string
  apiKey: string
}

export type EmailSettingsDraft = EmailSettings

export type EmailAddress = {
  name?: string
  address: string
}

export type EmailAttachment = {
  id: string | null
  filename: string
  contentType: string
  size: number | null
}

export type EmailLabel = 'forwarded' | 'verification_code' | 'unsubscribe'

export type EmailMessageSummary = {
  id: string
  accountId: string
  accountEmail: string
  subject: string
  from: EmailAddress[]
  preview: string
  displayTime: string
  folder: 'inbox' | 'junk'
  read: boolean
  hasAttachments: boolean
  labels: EmailLabel[]
  forwardedVia: string | null
}

export type EmailMessageDetail = EmailMessageSummary & {
  to: EmailAddress[]
  cc: EmailAddress[]
  attachments: EmailAttachment[]
  text: string
  html: string | null
  verificationCode: string | null
  unsubscribeUrl: string | null
}

export type EmailDetailHeaderMode =
  | 'auto-expanded'
  | 'auto-collapsed'
  | 'manual-expanded'
  | 'manual-collapsed'

export type EmailDetailScrollMetrics = {
  scrollTop: number
  prevScrollTop: number
  scrollHeight: number | (() => number)
  clientHeight: number | (() => number)
  collapsibleHeight: number | (() => number)
}

export type EmailScrollContainerLike = {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

function normalizeScrollMetric(value: number): number {
  return Math.max(0, Number.isFinite(value) ? value : 0)
}

function readScrollMetric(value: number | (() => number)): number {
  return normalizeScrollMetric(typeof value === 'function' ? value() : value)
}

function isScrollContainerLike(value: unknown): value is EmailScrollContainerLike {
  if (!isRecord(value)) {
    return false
  }
  return typeof value.scrollTop === 'number'
    && typeof value.scrollHeight === 'number'
    && typeof value.clientHeight === 'number'
}

export function resolveEmailIframeScroller(
  target: unknown,
  doc: {
    documentElement?: EmailScrollContainerLike | null
    body?: EmailScrollContainerLike | null
    scrollingElement?: EmailScrollContainerLike | null
  },
  trackedScroller?: EmailScrollContainerLike | null,
): EmailScrollContainerLike | null {
  const rootScroller = doc.scrollingElement ?? doc.documentElement ?? doc.body ?? null
  if (!rootScroller) {
    return null
  }
  if (trackedScroller && trackedScroller !== rootScroller && target === trackedScroller) {
    return trackedScroller
  }
  if (target === doc || target === rootScroller || target === doc.documentElement || target === doc.body) {
    if (trackedScroller && trackedScroller !== rootScroller) {
      const rootOverflow = normalizeScrollMetric(rootScroller.scrollHeight) - normalizeScrollMetric(rootScroller.clientHeight)
      const trackedOverflow = normalizeScrollMetric(trackedScroller.scrollHeight) - normalizeScrollMetric(trackedScroller.clientHeight)
      if (trackedOverflow > rootOverflow) {
        return null
      }
    }
    return rootScroller
  }
  if (!isScrollContainerLike(target)) {
    return null
  }
  const viewportHeight = normalizeScrollMetric(rootScroller.clientHeight)
  const rootOverflow = normalizeScrollMetric(rootScroller.scrollHeight) - viewportHeight
  const targetClientHeight = normalizeScrollMetric(target.clientHeight)
  const targetOverflow = normalizeScrollMetric(target.scrollHeight) - targetClientHeight
  if (
    viewportHeight <= 0
    || targetOverflow <= 0
    || targetClientHeight < viewportHeight * 0.6
    || targetOverflow <= rootOverflow
  ) {
    return null
  }
  return target
}

export function isEmailDetailHeaderCollapsed(mode: EmailDetailHeaderMode): boolean {
  return mode === 'auto-collapsed' || mode === 'manual-collapsed'
}

export function resolveEmailDetailHeaderModeOnScroll(
  mode: EmailDetailHeaderMode,
  metrics: EmailDetailScrollMetrics,
): EmailDetailHeaderMode {
  const scrollTop = normalizeScrollMetric(metrics.scrollTop)
  const prevScrollTop = normalizeScrollMetric(metrics.prevScrollTop)

  switch (mode) {
    case 'auto-expanded': {
      if (!(scrollTop > prevScrollTop && scrollTop >= HIDE_SCROLL_THRESHOLD)) {
        return mode
      }
      const overflow = readScrollMetric(metrics.scrollHeight) - readScrollMetric(metrics.clientHeight)
      const collapsibleHeight = readScrollMetric(metrics.collapsibleHeight)
      return overflow > collapsibleHeight + OVERFLOW_BUFFER
        ? 'auto-collapsed'
        : mode
    }
    case 'auto-collapsed':
      return scrollTop <= SHOW_TOP_THRESHOLD && (scrollTop < prevScrollTop || scrollTop === 0)
        ? 'auto-expanded'
        : mode
    case 'manual-expanded':
      return scrollTop <= SHOW_TOP_THRESHOLD ? 'auto-expanded' : mode
    case 'manual-collapsed':
      return mode
  }
}

export function toggleEmailDetailHeaderMode(mode: EmailDetailHeaderMode, scrollTop: number): EmailDetailHeaderMode {
  if (!isEmailDetailHeaderCollapsed(mode)) {
    return 'manual-collapsed'
  }
  return normalizeScrollMetric(scrollTop) <= SHOW_TOP_THRESHOLD ? 'auto-expanded' : 'manual-expanded'
}

export const MAX_INBOX_EMAILS = 100

export type InboxEmailsData = {
  items: EmailMessageSummary[]
  unreadCount: number
  fetchedAt: number
}

const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local

export const defaultEmailSettings = (): EmailSettings => ({ baseUrl: '', apiKey: '' })

export function isEmailConfigured(settings: EmailSettings): boolean {
  return Boolean(settings.baseUrl.trim() && settings.apiKey.trim())
}

export function normalizeEmailBaseUrl(input: string): string {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw new Error('请输入有效的 Email 基础链接')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Email 基础链接仅支持 HTTP 或 HTTPS')
  }
  if (url.protocol === 'http:' && !isLoopbackHostname(url.hostname)) {
    throw new Error('非本地 Email 基础链接仅支持 HTTPS')
  }
  if (url.username || url.password || /[?#]/.test(url.href)) {
    throw new Error('Email 基础链接不能包含账号、查询参数或片段')
  }

  const pathname = url.pathname.replace(/\/+$/, '').replace(/\/+api\/v1$/i, '')
  return `${url.origin}${pathname}`
}

export function parseEmailSettings(input: unknown): EmailSettings {
  if (
    !isRecord(input)
    || typeof input.baseUrl !== 'string'
    || typeof input.apiKey !== 'string'
    || !input.apiKey.trim()
  ) {
    return defaultEmailSettings()
  }

  try {
    return { baseUrl: normalizeEmailBaseUrl(input.baseUrl), apiKey: input.apiKey.trim() }
  } catch {
    return defaultEmailSettings()
  }
}

export async function loadEmailSettings(): Promise<EmailSettings> {
  if (!hasChromeStorage()) {
    return defaultEmailSettings()
  }

  try {
    const stored = await chrome.storage.local.get(EMAIL_SETTINGS_KEY)
    return parseEmailSettings(stored[EMAIL_SETTINGS_KEY])
  } catch {
    return defaultEmailSettings()
  }
}

export async function saveEmailSettings(draft: EmailSettingsDraft): Promise<EmailSettings> {
  if (!hasChromeStorage()) {
    throw new Error('Email 配置仅支持浏览器扩展环境')
  }

  const baseUrl = normalizeEmailBaseUrl(draft.baseUrl)
  const apiKey = draft.apiKey.trim()
  if (!apiKey) {
    throw new Error('请输入 API Key')
  }

  const settings = { baseUrl, apiKey }
  await chrome.storage.local.set({ [EMAIL_SETTINGS_KEY]: settings })
  return settings
}

export async function clearEmailSettings(): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.remove(EMAIL_SETTINGS_KEY)
  }
}

export async function requestEmailHostPermission(baseUrl: string): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    return true
  }

  const url = new URL(normalizeEmailBaseUrl(baseUrl))
  return new Promise<boolean>((resolve) => {
    chrome.permissions.request({ origins: [`${url.protocol}//${url.hostname}/*`] }, resolve)
  })
}

export async function validateEmailConfig(baseUrl: string, apiKey: string, signal?: AbortSignal): Promise<void> {
  const response = await emailRequest({ baseUrl, apiKey }, '/auth/verify', { method: 'POST', signal })
  if (response.status === 204 || response.status === 205) {
    return
  }

  const payload = await readEmailJson(response, 'Email 验证响应格式无效')
  if (!isRecord(payload) || payload.ok !== true) {
    throw new Error('Email 验证响应格式无效')
  }
}

export function resolveEmailSettingsDraft(draft: EmailSettingsDraft, current: EmailSettings): EmailSettings {
  const baseUrl = normalizeEmailBaseUrl(draft.baseUrl)
  const explicitApiKey = draft.apiKey.trim()
  if (explicitApiKey) {
    return { baseUrl, apiKey: explicitApiKey }
  }

  if (isEmailConfigured(current)) {
    const sameOrigin = new URL(baseUrl).origin === new URL(normalizeEmailBaseUrl(current.baseUrl)).origin
    if (sameOrigin) {
      return { baseUrl, apiKey: current.apiKey.trim() }
    }
    throw new Error('更换服务器地址时请重新输入 API Key')
  }

  throw new Error('请输入 API Key')
}

export function sortInboxEmails(items: readonly EmailMessageSummary[]): EmailMessageSummary[] {
  return [...items].sort((left, right) => {
    if (left.read !== right.read) {
      return left.read ? 1 : -1
    }

    const leftTime = Date.parse(left.displayTime)
    const rightTime = Date.parse(right.displayTime)
    const leftInvalid = Number.isNaN(leftTime)
    const rightInvalid = Number.isNaN(rightTime)
    if (leftInvalid !== rightInvalid) {
      return leftInvalid ? 1 : -1
    }
    if (!leftInvalid && leftTime !== rightTime) {
      return rightTime - leftTime
    }
    return right.displayTime.localeCompare(left.displayTime) || right.id.localeCompare(left.id)
  })
}

export function shouldResyncInboxAfterMarkRead(
  data: InboxEmailsData | null,
  messageId: string,
  hasInFlightRefresh: boolean,
): boolean {
  if (hasInFlightRefresh || !data) {
    return true
  }
  return data.items.length >= MAX_INBOX_EMAILS
    || data.unreadCount >= MAX_INBOX_EMAILS
    || !data.items.some((item) => item.id === messageId)
}

export function reconcileInboxEmailsAfterRefresh(
  data: InboxEmailsData,
  readSeqByMessageId: ReadonlyMap<string, number>,
  refreshStartSeq: number,
): InboxEmailsData {
  if (readSeqByMessageId.size === 0) {
    return data
  }

  let flippedCount = 0
  const nextItems = data.items.map((item) => {
    if (!item.read && (readSeqByMessageId.get(item.id) ?? 0) > refreshStartSeq) {
      flippedCount += 1
      return { ...item, read: true }
    }
    return item
  })
  if (flippedCount === 0) {
    return data
  }
  const unreadInItems = nextItems.filter((item) => !item.read).length
  return {
    ...data,
    items: sortInboxEmails(nextItems),
    unreadCount: Math.max(unreadInItems, data.unreadCount - flippedCount),
  }
}

export function markInboxEmailRead(data: InboxEmailsData | null, messageId: string): InboxEmailsData | null {
  if (!data) {
    return data
  }

  const index = data.items.findIndex((item) => item.id === messageId)
  if (index === -1 || data.items[index].read) {
    return data
  }
  const nextItems = [...data.items]
  nextItems[index] = { ...nextItems[index], read: true }
  const unreadInItems = nextItems.filter((item) => !item.read).length
  return {
    ...data,
    items: sortInboxEmails(nextItems),
    unreadCount: Math.max(unreadInItems, data.unreadCount - 1),
  }
}

export function extractSafeEmailAnchor(target: unknown): { url: string; label: string } | null {
  if (!target || typeof target !== 'object') {
    return null
  }
  type AnchorLike = {
    getAttribute?: (name: string) => string | null
    textContent?: string | null
  }
  type TargetLike = {
    closest?: (selector: string) => AnchorLike | null
    parentElement?: { closest?: (selector: string) => AnchorLike | null } | null
  }
  const node = target as TargetLike
  const element = typeof node.closest === 'function' ? node : node.parentElement
  const anchor = element?.closest?.('a[data-safe-href]')
  if (!anchor || typeof anchor.getAttribute !== 'function') {
    return null
  }
  const url = safeEmailLinkUrl(anchor.getAttribute('data-safe-href') ?? '')
  if (!url) {
    return null
  }
  const label = (anchor.textContent?.replace(/\s+/g, ' ').trim() || url).slice(0, 160)
  return { url, label }
}

export function pollUnreadEmailCount(settings: EmailSettings, onCount: (count: number) => void) {
  let pending: AbortController | undefined

  async function refresh() {
    pending?.abort()
    const controller = new AbortController()
    pending = controller
    try {
      const response = await emailRequest(settings, '/messages?view=unread&limit=1', {
        method: 'GET',
        signal: controller.signal,
      })
      const data = await readEmailJson(response, 'Email 未读数量响应格式无效')
      if (!controller.signal.aborted && isRecord(data) && typeof data.total === 'number' && Number.isFinite(data.total)) {
        onCount(Math.max(0, Math.trunc(data.total)))
      }
    } catch {
      // Keep the last known count until the next poll succeeds.
    }
  }

  void refresh()
  const timer = setInterval(refresh, 10_000)
  return () => {
    clearInterval(timer)
    pending?.abort()
  }
}

export async function fetchInboxEmails(settings: EmailSettings, signal?: AbortSignal): Promise<InboxEmailsData> {
  const itemsById = new Map<string, EmailMessageSummary>()
  const query = new URLSearchParams({ view: 'unread', limit: String(MAX_INBOX_EMAILS) })

  async function fetchPage() {
    const response = await emailRequest(settings, `/messages?${query}`, { method: 'GET', signal })
    const payload = await readEmailJson(response, 'Email 邮件列表响应格式无效')
    if (
      !isRecord(payload)
      || !Array.isArray(payload.items)
      || !isNullableString(payload.nextCursor)
      || typeof payload.total !== 'number'
      || !Number.isFinite(payload.total)
    ) {
      throw new Error('Email 邮件列表响应格式无效')
    }

    for (const input of payload.items) {
      const item = parseEmailMessageSummary(input)
      if (!itemsById.has(item.id)) {
        itemsById.set(item.id, item)
      }
    }
    return { total: payload.total, nextCursor: payload.nextCursor }
  }

  const unreadPage = await fetchPage()
  const unreadTotal = Math.max(0, Math.trunc(unreadPage.total))
  const cursors = new Set<string>()
  query.set('view', 'all')
  while (itemsById.size < MAX_INBOX_EMAILS) {
    const { nextCursor } = await fetchPage()
    if (itemsById.size >= MAX_INBOX_EMAILS || nextCursor === null) {
      break
    }
    if (!nextCursor || cursors.has(nextCursor)) {
      throw new Error('Email 邮件分页响应无效')
    }
    cursors.add(nextCursor)
    query.set('cursor', nextCursor)
  }

  const items = sortInboxEmails([...itemsById.values()]).slice(0, MAX_INBOX_EMAILS)
  const unreadInItems = items.filter((item) => !item.read).length
  return { items, unreadCount: Math.max(unreadTotal, unreadInItems), fetchedAt: Date.now() }
}

export async function fetchEmailDetail(
  settings: EmailSettings,
  messageId: string,
  signal?: AbortSignal,
): Promise<EmailMessageDetail> {
  const response = await emailRequest(settings, `/messages/${encodeURIComponent(messageId)}`, { method: 'GET', signal })
  const payload = await readEmailJson(response, 'Email 邮件详情响应格式无效')
  if (
    !isRecord(payload)
    || !Array.isArray(payload.to) || !payload.to.every(isEmailAddress)
    || !Array.isArray(payload.cc) || !payload.cc.every(isEmailAddress)
    || !Array.isArray(payload.attachments) || !payload.attachments.every(isEmailAttachment)
    || typeof payload.text !== 'string'
    || !isNullableString(payload.html)
    || !isNullableString(payload.verificationCode)
    || !isNullableString(payload.unsubscribeUrl)
  ) {
    throw new Error('Email 邮件详情响应格式无效')
  }

  return {
    ...parseEmailMessageSummary(payload),
    to: payload.to,
    cc: payload.cc,
    attachments: payload.attachments,
    text: payload.text,
    html: payload.html,
    verificationCode: payload.verificationCode,
    unsubscribeUrl: payload.unsubscribeUrl,
  }
}

export async function markEmailAsRead(settings: EmailSettings, messageId: string, signal?: AbortSignal): Promise<void> {
  const response = await emailRequest(settings, `/messages/${encodeURIComponent(messageId)}/read`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ read: true }),
    signal,
  })
  const payload = await readEmailJson(response, 'Email 标记已读响应格式无效')
  if (!isRecord(payload) || payload.ok !== true || payload.read !== true) {
    throw new Error('Email 标记已读响应格式无效')
  }
}

export function safeEmailLinkUrl(value: string): string | null {
  try {
    const url = new URL(value)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

export function wrapEmailMessageSrcDoc(bodyHtml: string, loadRemoteImages: boolean): string {
  const imageSources = loadRemoteImages ? 'data: http: https:' : 'data:'
  const csp = `default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src ${imageSources}; font-src 'none'; media-src 'none'; frame-src 'none'; child-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`
  return `<!doctype html><html style="position:static!important;overflow:auto!important;height:auto!important;min-height:100%!important"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><style>body{padding:16px 20px;color:#37352f;font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:14px;line-height:1.6;overflow-wrap:break-word}:where(img:not(table img)){max-width:100%;height:auto}pre{white-space:pre-wrap}a[data-safe-href]{color:#2383e2;text-decoration:underline;cursor:pointer}</style></head><body style="position:static!important;min-height:100%!important;height:auto!important;overflow:visible!important;box-sizing:border-box!important;margin:0!important">${bodyHtml}</body></html>`
}

async function emailRequest(settings: EmailSettings, path: string, init: RequestInit) {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${settings.apiKey.trim()}`)
  const response = await fetch(`${normalizeEmailBaseUrl(settings.baseUrl)}/api/v1${path}`, {
    ...init,
    cache: 'no-store',
    headers,
  })
  if (response.ok) {
    return response
  }

  let detail = response.statusText || (response.status === 401 ? 'UNAUTHORIZED' : '')
  try {
    const payload: unknown = await response.json()
    if (isRecord(payload) && isRecord(payload.error)) {
      const { message, code } = payload.error
      if (typeof message === 'string' && message.trim()) {
        detail = message
      } else if (response.status === 401 && typeof code === 'string' && code.trim()) {
        detail = code
      }
    }
  } catch {
    init.signal?.throwIfAborted()
  }
  throw new Error(`Email 请求失败：${response.status}${detail ? ` ${detail}` : ''}`)
}

async function readEmailJson(response: Response, message: string): Promise<unknown> {
  try {
    return await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(message, { cause: error })
    }
    throw error
  }
}

function parseEmailMessageSummary(input: unknown): EmailMessageSummary {
  if (
    !isRecord(input)
    || typeof input.id !== 'string'
    || typeof input.accountId !== 'string'
    || typeof input.accountEmail !== 'string'
    || typeof input.subject !== 'string'
    || !Array.isArray(input.from) || !input.from.every(isEmailAddress)
    || typeof input.preview !== 'string'
    || typeof input.displayTime !== 'string'
    || (input.folder !== 'inbox' && input.folder !== 'junk')
    || typeof input.read !== 'boolean'
    || typeof input.hasAttachments !== 'boolean'
    || !Array.isArray(input.labels) || !input.labels.every((label) => typeof label === 'string')
    || !isNullableString(input.forwardedVia)
  ) {
    throw new Error('Email 邮件摘要响应格式无效')
  }

  return {
    id: input.id,
    accountId: input.accountId,
    accountEmail: input.accountEmail,
    subject: input.subject,
    from: input.from,
    preview: input.preview,
    displayTime: input.displayTime,
    folder: input.folder,
    read: input.read,
    hasAttachments: input.hasAttachments,
    labels: input.labels.filter((label): label is EmailLabel =>
      label === 'forwarded' || label === 'verification_code' || label === 'unsubscribe',
    ),
    forwardedVia: input.forwardedVia,
  }
}

function isEmailAddress(value: unknown): value is EmailAddress {
  return isRecord(value)
    && (value.name === undefined || typeof value.name === 'string')
    && typeof value.address === 'string'
}

function isEmailAttachment(value: unknown): value is EmailAttachment {
  return isRecord(value)
    && isNullableString(value.id)
    && typeof value.filename === 'string'
    && typeof value.contentType === 'string'
    && (value.size === null || (typeof value.size === 'number' && Number.isFinite(value.size)))
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower === '[::1]' || lower === '::1') {
    return true
  }
  return /^127(?:\.\d{1,3}){3}$/.test(lower)
    && lower.split('.').every((part) => Number(part) <= 255)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
