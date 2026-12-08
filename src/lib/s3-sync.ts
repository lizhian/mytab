import type { WorkspaceState } from '../types'
import {
  mergeGithubStarHistories,
  parseGithubStarHistory,
  pruneGithubStarHistory,
  type GithubStarHistory,
} from './github-star-history.ts'
import {
  mergeGithubRepositoryTypeStates,
  parseGithubRepositoryTypeState,
  type GithubRepositoryTypeState,
} from './github-repository-types.ts'
import {
  exportWorkspaceBackup,
  importWorkspaceBackup,
  replaceSyncRootWithWorkspace,
  saveWorkspaceClickStats,
} from './persistence.ts'

const S3_SYNC_SETTINGS_KEY = 'mytab.s3Sync.v1'
const SYNC_OBJECT_KEY = 'sync/workspace.json'
const GITHUB_STAR_HISTORY_OBJECT_KEY = 'sync/github-star-history.json'
const GITHUB_REPOSITORY_TYPES_OBJECT_KEY = 'sync/github-repository-types.json'
const GITHUB_REPOSITORY_TYPES_BACKUP_PREFIX = 'backup/github-repository-types'
const BACKUP_RETENTION_DAYS = 30
const STAR_HISTORY_SYNC_MAX_ATTEMPTS = 3

export type WorkspaceBackup = ReturnType<typeof exportWorkspaceBackup>

export type S3SyncConfig = {
  endpoint: string
  region: string
  bucket: string
  prefix: string
  accessKeyId: string
  secretAccessKey: string
}

export type S3SyncSettings = {
  enabled: boolean
  config: S3SyncConfig
  dirty: boolean
  localWorkspaceVersion?: number
  lastAppliedRemoteVersion?: number
  lastUploadedVersion?: number
  conflictRemoteVersion?: number
  lastSyncedAt?: string
  lastBackedUpAt?: string
  lastError?: string
}

const emptyConfig: S3SyncConfig = {
  endpoint: '',
  region: '',
  bucket: '',
  prefix: '',
  accessKeyId: '',
  secretAccessKey: '',
}

export const defaultS3SyncSettings = (): S3SyncSettings => ({
  enabled: false,
  config: emptyConfig,
  dirty: false,
})

export const hasS3SyncSupport = () =>
  typeof chrome !== 'undefined' && !!chrome.storage?.local && typeof fetch !== 'undefined' && !!crypto.subtle

export async function loadS3SyncSettings(): Promise<S3SyncSettings> {
  if (!hasS3SyncSupport()) {
    return defaultS3SyncSettings()
  }

  const stored = await chrome.storage.local.get(S3_SYNC_SETTINGS_KEY)
  return parseS3SyncSettings(stored[S3_SYNC_SETTINGS_KEY])
}

export async function saveS3SyncSettings(settings: S3SyncSettings) {
  if (!hasS3SyncSupport()) {
    return
  }

  await chrome.storage.local.set({ [S3_SYNC_SETTINGS_KEY]: normalizeS3SyncSettings(settings) })
}

export async function markS3SyncDirty() {
  const settings = await loadS3SyncSettings()
  await saveS3SyncSettings({
    ...settings,
    dirty: true,
  })
}

export async function requestS3HostPermission(config: S3SyncConfig) {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    return true
  }

  return new Promise<boolean>((resolve) => {
    chrome.permissions.request({
      origins: [toChromeHostPermissionPattern(config.endpoint)],
    }, (granted) => {
      resolve(granted)
    })
  })
}

export async function testS3Config(config: S3SyncConfig) {
  assertCompleteS3Config(config)
  const key = buildObjectKey(config.prefix, '.mytab-connection-test.json')
  const body = JSON.stringify({ ok: true, testedAt: new Date().toISOString() })

  await putObject(config, key, body, 'application/json')
  await deleteObject(config, key)
}

export async function fetchRemoteWorkspaceBackup(config: S3SyncConfig) {
  assertCompleteS3Config(config)
  const response = await signedFetch(config, 'GET', buildObjectKey(config.prefix, SYNC_OBJECT_KEY))

  if (response.status === 404) {
    return null
  }

  await assertOk(response, '读取远端同步快照失败')
  return parseRemoteBackup(await response.json())
}

export async function applyRemoteWorkspaceBackup(backup: WorkspaceBackup) {
  await replaceSyncRootWithWorkspace(importWorkspaceBackup(backup))
}

export async function uploadWorkspaceSnapshot(config: S3SyncConfig, workspace: WorkspaceState) {
  assertCompleteS3Config(config)
  const normalizedWorkspace = await saveWorkspaceClickStats(workspace)
  const backup = exportWorkspaceBackup(normalizedWorkspace)
  const body = `${JSON.stringify(backup, null, 2)}\n`

  await putObject(config, buildObjectKey(config.prefix, SYNC_OBJECT_KEY), body, 'application/json')
  await putObject(config, buildBackupObjectKey(config.prefix, backup), body, 'application/json')
  await cleanupExpiredBackups(config, new Date(backup.version))

  return backup
}

export async function uploadBackupOnly(config: S3SyncConfig, workspace: WorkspaceState) {
  assertCompleteS3Config(config)
  const normalizedWorkspace = await saveWorkspaceClickStats(workspace)
  const backup = exportWorkspaceBackup(normalizedWorkspace)
  const body = `${JSON.stringify(backup, null, 2)}\n`

  await putObject(config, buildBackupObjectKey(config.prefix, backup), body, 'application/json')
  await cleanupExpiredBackups(config, new Date(backup.version))

  return backup
}

export async function uploadGithubRepositoryTypeBackup(
  config: S3SyncConfig,
  state: GithubRepositoryTypeState,
  now = new Date(),
) {
  assertCompleteS3Config(config)
  const objectKey = buildGithubRepositoryTypeBackupObjectKey(config.prefix, now)
  await putObject(config, objectKey, `${JSON.stringify(state, null, 2)}\n`, 'application/json')
  await cleanupExpiredBackups(config, now)
  return objectKey
}

export async function syncGithubStarHistory(
  config: S3SyncConfig,
  localHistory: GithubStarHistory,
  now = new Date(),
) {
  assertCompleteS3Config(config)
  let candidate = pruneGithubStarHistory(localHistory, now)

  for (let attempt = 0; attempt < STAR_HISTORY_SYNC_MAX_ATTEMPTS; attempt += 1) {
    const remote = await fetchRemoteGithubStarHistory(config)
    const merged = remote
      ? mergeGithubStarHistories(remote.history, candidate, now)
      : candidate

    if (remote && !remote.needsMigration && JSON.stringify(remote.history) === JSON.stringify(merged)) {
      return merged
    }

    if (!remote && Object.keys(merged.accounts).length === 0) {
      return merged
    }

    const response = await signedFetch(
      config,
      'PUT',
      buildObjectKey(config.prefix, GITHUB_STAR_HISTORY_OBJECT_KEY),
      `${JSON.stringify(merged, null, 2)}\n`,
      'application/json',
      undefined,
      remote ? { 'if-match': remote.etag } : { 'if-none-match': '*' },
    )

    if (response.status === 412 || response.status === 409) {
      candidate = merged
      continue
    }

    await assertOk(response, '写入 Star 趋势数据失败')
    return merged
  }

  throw new Error('Star 趋势数据同步冲突，请稍后重试')
}

export async function syncGithubRepositoryTypes(
  config: S3SyncConfig,
  localState: GithubRepositoryTypeState,
) {
  assertCompleteS3Config(config)
  let candidate = localState

  for (let attempt = 0; attempt < STAR_HISTORY_SYNC_MAX_ATTEMPTS; attempt += 1) {
    const remote = await fetchRemoteGithubRepositoryTypes(config)
    const merged = remote
      ? mergeGithubRepositoryTypeStates(remote.state, candidate)
      : candidate

    if (remote && !remote.needsMigration && JSON.stringify(remote.state) === JSON.stringify(merged)) {
      return merged
    }

    const response = await signedFetch(
      config,
      'PUT',
      buildObjectKey(config.prefix, GITHUB_REPOSITORY_TYPES_OBJECT_KEY),
      `${JSON.stringify(merged, null, 2)}\n`,
      'application/json',
      undefined,
      remote ? { 'if-match': remote.etag } : { 'if-none-match': '*' },
    )

    if (response.status === 412) {
      candidate = merged
      continue
    }

    await assertOk(response, '写入仓库类型数据失败')
    return merged
  }

  throw new Error('仓库类型数据同步冲突，请稍后重试')
}

export function isCompleteS3Config(config: S3SyncConfig) {
  try {
    assertCompleteS3Config(config)
    return true
  } catch {
    return false
  }
}

export function describeS3SyncStatus(settings: S3SyncSettings) {
  if (!isCompleteS3Config(settings.config)) {
    return 'S3 未配置'
  }

  if (settings.enabled && settings.conflictRemoteVersion && !settings.localWorkspaceVersion) {
    return '等待首次手动同步'
  }

  if (settings.lastError) {
    return '同步失败'
  }

  if (settings.lastSyncedAt) {
    return `最近同步 ${formatStatusTime(new Date(settings.lastSyncedAt))}`
  }

  if (settings.lastBackedUpAt) {
    return `最近备份 ${formatStatusTime(new Date(settings.lastBackedUpAt))}`
  }

  if (settings.enabled) {
    return '自动同步已开启'
  }

  return 'S3 已配置'
}

async function cleanupExpiredBackups(config: S3SyncConfig, now: Date) {
  const cutoff = now.getTime() - BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000
  const objects = await listObjects(config, buildObjectKey(config.prefix, 'backup/'))

  await Promise.all(
    objects
      .filter((objectKey) => {
        const timestamp = parseBackupObjectTimestamp(stripPrefix(config.prefix, objectKey))
        return timestamp !== null && timestamp < cutoff
      })
      .map((objectKey) => deleteObject(config, objectKey)),
  )
}

async function listObjects(config: S3SyncConfig, prefix: string) {
  const keys: string[] = []
  let continuationToken: string | undefined

  do {
    const query = new URLSearchParams({
      'list-type': '2',
      prefix,
    })

    if (continuationToken) {
      query.set('continuation-token', continuationToken)
    }

    const response = await signedFetch(config, 'GET', '', undefined, undefined, query)
    await assertOk(response, '列出自动备份失败')

    const xml = new DOMParser().parseFromString(await response.text(), 'application/xml')
    keys.push(...Array.from(xml.getElementsByTagName('Key')).map((node) => node.textContent ?? ''))
    continuationToken = xml.getElementsByTagName('NextContinuationToken')[0]?.textContent ?? undefined
  } while (continuationToken)

  return keys.filter(Boolean)
}

async function putObject(config: S3SyncConfig, key: string, body: string, contentType: string) {
  const response = await signedFetch(config, 'PUT', key, body, contentType)
  await assertOk(response, '写入 S3 对象失败')
}

async function deleteObject(config: S3SyncConfig, key: string) {
  const response = await signedFetch(config, 'DELETE', key)
  await assertOk(response, '删除 S3 对象失败')
}

async function fetchRemoteGithubStarHistory(config: S3SyncConfig) {
  const response = await signedFetch(
    config,
    'GET',
    buildObjectKey(config.prefix, GITHUB_STAR_HISTORY_OBJECT_KEY),
  )

  if (response.status === 404) {
    return null
  }

  await assertOk(response, '读取 Star 趋势数据失败')
  const etag = response.headers.get('etag')
  if (!etag) {
    throw new Error('读取 Star 趋势数据失败：S3 未返回 ETag')
  }

  const input = await response.json().catch(() => {
    throw new Error('远端 Star 趋势数据格式无效')
  })

  return {
    etag,
    history: parseGithubStarHistory(input),
    needsMigration: isRecord(input) && input.schemaVersion !== 2,
  }
}

async function fetchRemoteGithubRepositoryTypes(config: S3SyncConfig) {
  const response = await signedFetch(
    config,
    'GET',
    buildObjectKey(config.prefix, GITHUB_REPOSITORY_TYPES_OBJECT_KEY),
  )

  if (response.status === 404) {
    return null
  }

  await assertOk(response, '读取仓库类型数据失败')
  const etag = response.headers.get('etag')
  if (!etag) {
    throw new Error('读取仓库类型数据失败：S3 未返回 ETag')
  }
  const input = await response.json().catch(() => {
    throw new Error('远端仓库类型数据格式无效')
  })

  return {
    etag,
    state: parseGithubRepositoryTypeState(input),
    needsMigration: isRecord(input) && input.schemaVersion !== 2,
  }
}

async function signedFetch(
  config: S3SyncConfig,
  method: string,
  key: string,
  body?: string,
  contentType?: string,
  query?: URLSearchParams,
  extraHeaders?: Record<string, string>,
) {
  const endpoint = new URL(config.endpoint)
  const canonicalKey = key ? key.split('/').map(encodeURIComponent).join('/') : ''
  const pathPrefix = endpoint.pathname.replace(/\/+$/, '')
  const pathname = `${pathPrefix}/${encodeURIComponent(config.bucket)}${canonicalKey ? `/${canonicalKey}` : ''}`
  const url = new URL(endpoint.origin)
  url.pathname = pathname
  const queryString = canonicalQueryString(query ?? new URLSearchParams())
  url.search = queryString

  const now = new Date()
  const amzDate = formatAmzDate(now)
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = await sha256Hex(body ?? '')
  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  }

  if (contentType) {
    headers['content-type'] = contentType
  }

  Object.entries(extraHeaders ?? {}).forEach(([name, value]) => {
    headers[name.toLowerCase()] = value.trim()
  })

  const signedHeaders = Object.keys(headers).sort().join(';')
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((name) => `${name}:${headers[name]}\n`)
    .join('')
  const canonicalRequest = [
    method,
    url.pathname,
    queryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')
  const credentialScope = `${dateStamp}/${config.region.trim()}/s3/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n')
  const signingKey = await getSigningKey(config.secretAccessKey.trim(), dateStamp, config.region.trim())
  const signature = await hmacHex(signingKey, stringToSign)

  return fetch(url.toString(), {
    method,
    headers: {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId.trim()}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body,
  })
}

async function assertOk(response: Response, message: string) {
  if (response.ok) {
    return
  }

  const detail = await response.text().catch(() => '')
  throw new Error(`${message}：${response.status}${detail ? ` ${detail.slice(0, 180)}` : ''}`)
}

function parseRemoteBackup(input: unknown): WorkspaceBackup {
  importWorkspaceBackup(input)
  return input as WorkspaceBackup
}

function assertCompleteS3Config(config: S3SyncConfig) {
  if (!config.endpoint.trim()) {
    throw new Error('请填写 S3 Endpoint')
  }

  const endpoint = new URL(config.endpoint)
  if (endpoint.protocol !== 'https:' && endpoint.hostname !== 'localhost' && endpoint.hostname !== '127.0.0.1') {
    throw new Error('S3 Endpoint 需要使用 HTTPS')
  }

  if (!config.region.trim()) {
    throw new Error('请填写 S3 Region')
  }

  if (!config.bucket.trim()) {
    throw new Error('请填写 S3 Bucket')
  }

  if (!config.accessKeyId.trim() || !config.secretAccessKey.trim()) {
    throw new Error('请填写 S3 Access Key 和 Secret Key')
  }
}

function toChromeHostPermissionPattern(endpoint: string) {
  const url = new URL(endpoint)
  return `${url.protocol}//${url.hostname}/*`
}

function buildObjectKey(prefix: string, key: string) {
  const normalizedPrefix = normalizePrefix(prefix)
  return normalizedPrefix ? `${normalizedPrefix}/${key}` : key
}

function buildBackupObjectKey(prefix: string, backup: WorkspaceBackup) {
  const date = new Date(backup.version)
  const day = formatDatePart(date)
  const hour = pad(date.getHours())
  return buildObjectKey(prefix, `backup/${day}/${hour}/mytab-backup-${day}-${formatTimePart(date)}-${formatBackupStats(backup)}.json`)
}

function buildGithubRepositoryTypeBackupObjectKey(prefix: string, date: Date) {
  const day = formatDatePart(date)
  const hour = pad(date.getHours())
  return buildObjectKey(
    prefix,
    `${GITHUB_REPOSITORY_TYPES_BACKUP_PREFIX}/${day}/${hour}/mytab-github-repository-types-${day}-${formatTimePart(date)}.json`,
  )
}

function parseBackupObjectTimestamp(objectKey: string) {
  const match = /^(?:backup|backup\/github-repository-types)\/(\d{8})\/(\d{2})\/(?:mytab-backup|mytab-github-repository-types)-\d{8}-(\d{6})(?:-\d+s\d+g\d+t)?\.json$/.exec(objectKey)
  if (!match) {
    return null
  }

  const [, day, hour, time] = match
  const year = Number(day.slice(0, 4))
  const month = Number(day.slice(4, 6)) - 1
  const date = Number(day.slice(6, 8))
  const minute = Number(time.slice(2, 4))
  const second = Number(time.slice(4, 6))

  return new Date(year, month, date, Number(hour), minute, second).getTime()
}

function formatBackupStats(backup: WorkspaceBackup) {
  const spaceCount = backup.space_list.length
  const groupCount = Object.values(backup.spaces).reduce((total, space) => total + space.groups.length, 0)
  const tabCount = Object.values(backup.spaces).reduce(
    (total, space) => total + space.groups.reduce((groupTotal, group) => groupTotal + group.tabs.length, 0),
    0,
  )

  return `${spaceCount}s${groupCount}g${tabCount}t`
}

function stripPrefix(prefix: string, objectKey: string) {
  const normalizedPrefix = normalizePrefix(prefix)
  if (!normalizedPrefix) {
    return objectKey
  }

  return objectKey.startsWith(`${normalizedPrefix}/`) ? objectKey.slice(normalizedPrefix.length + 1) : objectKey
}

function normalizePrefix(prefix: string) {
  return prefix.trim().replace(/^\/+|\/+$/g, '')
}

function parseS3SyncSettings(input: unknown): S3SyncSettings {
  if (!isRecord(input)) {
    return defaultS3SyncSettings()
  }

  return normalizeS3SyncSettings({
    enabled: input.enabled === true,
    config: parseS3SyncConfig(input.config),
    dirty: input.dirty === true,
    localWorkspaceVersion:
      typeof input.localWorkspaceVersion === 'number' ? input.localWorkspaceVersion : undefined,
    lastAppliedRemoteVersion:
      typeof input.lastAppliedRemoteVersion === 'number' ? input.lastAppliedRemoteVersion : undefined,
    lastUploadedVersion:
      typeof input.lastUploadedVersion === 'number' ? input.lastUploadedVersion : undefined,
    conflictRemoteVersion:
      typeof input.conflictRemoteVersion === 'number' ? input.conflictRemoteVersion : undefined,
    lastSyncedAt: typeof input.lastSyncedAt === 'string' ? input.lastSyncedAt : undefined,
    lastBackedUpAt: typeof input.lastBackedUpAt === 'string' ? input.lastBackedUpAt : undefined,
    lastError: typeof input.lastError === 'string' ? input.lastError : undefined,
  })
}

function normalizeS3SyncSettings(settings: S3SyncSettings): S3SyncSettings {
  return {
    enabled: settings.enabled,
    config: parseS3SyncConfig(settings.config),
    dirty: settings.dirty,
    localWorkspaceVersion: settings.localWorkspaceVersion,
    lastAppliedRemoteVersion: settings.lastAppliedRemoteVersion,
    lastUploadedVersion: settings.lastUploadedVersion,
    conflictRemoteVersion: settings.conflictRemoteVersion,
    lastSyncedAt: settings.lastSyncedAt,
    lastBackedUpAt: settings.lastBackedUpAt,
    lastError: settings.lastError,
  }
}

function parseS3SyncConfig(input: unknown): S3SyncConfig {
  if (!isRecord(input)) {
    return emptyConfig
  }

  return {
    endpoint: typeof input.endpoint === 'string' ? input.endpoint : '',
    region: typeof input.region === 'string' ? input.region : '',
    bucket: typeof input.bucket === 'string' ? input.bucket : '',
    prefix: typeof input.prefix === 'string' ? input.prefix : '',
    accessKeyId: typeof input.accessKeyId === 'string' ? input.accessKeyId : '',
    secretAccessKey: typeof input.secretAccessKey === 'string' ? input.secretAccessKey : '',
  }
}

async function getSigningKey(secretAccessKey: string, dateStamp: string, region: string) {
  const kDate = await hmacBytes(utf8(`AWS4${secretAccessKey}`), dateStamp)
  const kRegion = await hmacBytes(kDate, region)
  const kService = await hmacBytes(kRegion, 's3')
  return hmacBytes(kService, 'aws4_request')
}

async function hmacBytes(key: Uint8Array, message: string) {
  const cryptoKey = await crypto.subtle.importKey('raw', toArrayBuffer(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, toArrayBuffer(utf8(message))))
}

async function hmacHex(key: Uint8Array, message: string) {
  return bytesToHex(await hmacBytes(key, message))
}

async function sha256Hex(input: string) {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', toArrayBuffer(utf8(input)))))
}

function canonicalQueryString(searchParams: URLSearchParams) {
  return Array.from(searchParams.entries())
    .sort(([firstKey, firstValue], [secondKey, secondValue]) =>
      firstKey === secondKey ? firstValue.localeCompare(secondValue) : firstKey.localeCompare(secondKey),
    )
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}

function formatAmzDate(date: Date) {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
}

function formatDatePart(date: Date) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
}

function formatTimePart(date: Date) {
  return `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function formatStatusTime(date: Date) {
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function utf8(input: string) {
  return new TextEncoder().encode(input)
}

function toArrayBuffer(bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return buffer
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
