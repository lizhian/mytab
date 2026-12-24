import clsx from 'clsx'
import {
  Bug,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  fetchZentaoBugDetail,
  isZentaoConfigured,
  normalizeZentaoBaseUrl,
  type ZentaoBug,
  type ZentaoSettings,
  type ZentaoSettingsDraft,
} from './lib/zentao'
import { formatExactTime, formatRelativeTime, useMinuteClock } from './lib/inbox-time'
import { SwitchIndicator } from './SwitchIndicator'
import { ZentaoBugDetail } from './ZentaoDetail'

type BugPreviewState = {
  bug: ZentaoBug
  filterKey: string
  srcDoc: string | null
  error: string | null
  isLoading: boolean
  loadNonce: number
}

export function ZentaoBugView({
  assignedToMeOnly,
  bugs,
  error,
  isLoading,
  onAssignedToMeOnlyChange,
  onRefresh,
  onResolvedByMeOnlyChange,
  resolvedByMeOnly,
  settings,
}: {
  assignedToMeOnly: boolean
  bugs: ZentaoBug[] | null
  error: string | null
  isLoading: boolean
  onAssignedToMeOnlyChange: (checked: boolean) => void
  onRefresh: () => void
  onResolvedByMeOnlyChange: (checked: boolean) => void
  resolvedByMeOnly: boolean
  settings: ZentaoSettings
}) {
  const now = useMinuteClock()
  const filterKey = `${assignedToMeOnly ? 1 : 0}:${resolvedByMeOnly ? 1 : 0}`

  const [preview, setPreview] = useState<BugPreviewState | null>(null)

  const mountedRef = useRef(true)
  const detailAbortRef = useRef<AbortController | null>(null)
  const detailRequestIdRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      detailAbortRef.current?.abort()
      detailAbortRef.current = null
      detailRequestIdRef.current += 1
    }
  }, [])

  useEffect(() => {
    // Abort any in-flight detail fetch when filter changes so stale responses never flash.
    detailAbortRef.current?.abort()
    detailAbortRef.current = null
    detailRequestIdRef.current += 1
  }, [filterKey])

  const activePreview = preview && preview.filterKey === filterKey ? preview : null
  const activeBug = activePreview
    ? (bugs?.find((item) => item.id === activePreview.bug.id) ?? activePreview.bug)
    : null
  const selectedBugId = activeBug?.id ?? null

  const closePreview = useCallback(() => {
    detailAbortRef.current?.abort()
    detailAbortRef.current = null
    detailRequestIdRef.current += 1
    setPreview(null)
  }, [])

  const openBug = useCallback((bug: ZentaoBug) => {
    detailAbortRef.current?.abort()
    const controller = new AbortController()
    detailAbortRef.current = controller
    const requestId = ++detailRequestIdRef.current

    setPreview({
      bug,
      filterKey,
      srcDoc: null,
      error: null,
      isLoading: true,
      loadNonce: requestId,
    })

    void fetchZentaoBugDetail(settings, bug.id, controller.signal)
      .then((html) => {
        if (!mountedRef.current || detailRequestIdRef.current !== requestId || controller.signal.aborted) {
          return
        }
        setPreview((current) => (
          current && current.loadNonce === requestId
            ? { ...current, srcDoc: html, isLoading: false, error: null }
            : current
        ))
      })
      .catch((loadError: unknown) => {
        if (!mountedRef.current || detailRequestIdRef.current !== requestId || controller.signal.aborted) {
          return
        }
        setPreview((current) => (
          current && current.loadNonce === requestId
            ? {
                ...current,
                isLoading: false,
                error: loadError instanceof Error ? loadError.message : 'Bug 详情加载失败',
              }
            : current
        ))
      })
  }, [filterKey, settings])

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden font-medium">
      <header className="shrink-0 border-b border-black/6 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Bug className="size-5 shrink-0 text-[var(--text-strong)]" aria-hidden="true" />
          <h2 className="shrink-0 text-[14px] font-semibold text-[var(--text-strong)]">
            禅道 Bug
          </h2>
          <button
            type="button"
            role="switch"
            aria-checked={assignedToMeOnly}
            title={
              assignedToMeOnly
                ? `仅显示指派给 ${settings.account} 的未解决 Bug`
                : resolvedByMeOnly
                  ? `切换为仅显示指派给 ${settings.account} 的未解决 Bug`
                  : '显示全部未解决 Bug'
            }
            onClick={() => {
              closePreview()
              onAssignedToMeOnlyChange(!assignedToMeOnly)
            }}
            className={clsx(
              'inline-flex h-8 min-w-0 items-center gap-2 rounded-md px-2 text-[12px] transition-[background-color,color] duration-150 hover:bg-[var(--panel)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
              assignedToMeOnly
                ? 'text-[var(--text-strong)]'
                : 'text-[var(--muted)] hover:text-[var(--text-strong)]',
            )}
          >
            <span className="min-w-0 truncate">指派给 {settings.account}</span>
            <SwitchIndicator checked={assignedToMeOnly} />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={resolvedByMeOnly}
            title={
              resolvedByMeOnly
                ? `仅显示由 ${settings.account} 解决的 Bug`
                : `切换为仅显示由 ${settings.account} 解决的 Bug`
            }
            onClick={() => {
              closePreview()
              onResolvedByMeOnlyChange(!resolvedByMeOnly)
            }}
            className={clsx(
              'inline-flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-[12px] transition-[background-color,color] duration-150 hover:bg-[var(--panel)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
              resolvedByMeOnly
                ? 'text-[var(--text-strong)]'
                : 'text-[var(--muted)] hover:text-[var(--text-strong)]',
            )}
          >
            <span className="whitespace-nowrap">由我解决</span>
            <SwitchIndicator checked={resolvedByMeOnly} />
          </button>

          <span className="ml-auto shrink-0 rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
            {bugs === null
              ? (resolvedByMeOnly ? '已解决' : '未解决')
              : `${bugs.length.toLocaleString()} 条${resolvedByMeOnly ? '已解决' : '未解决'}`}
          </span>
          <button
            type="button"
            aria-label="刷新禅道 Bug"
            title="刷新"
            disabled={isLoading}
            onClick={onRefresh}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <RefreshCw className={clsx('size-3.5', isLoading && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div aria-live="polite" className="sr-only">
        {!isLoading && !error && bugs !== null
          ? resolvedByMeOnly
            ? `当前显示 ${bugs.length} 条由 ${settings.account} 解决的 Bug`
            : assignedToMeOnly
              ? `当前显示 ${bugs.length} 条指派给 ${settings.account} 的未解决 Bug`
              : `当前显示全部 ${bugs.length} 条未解决 Bug`
          : ''}
      </div>

      <section
        aria-label="禅道 Bug 列表"
        className="relative scrollbar-thin min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 [scrollbar-gutter:stable]"
      >
          {error ? (
            <div
              role="alert"
              className="mb-3 flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] leading-5 text-red-800"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
              <button
                type="button"
                onClick={onRefresh}
                className="shrink-0 rounded-md px-2 py-0.5 font-medium transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
              >
                重试
              </button>
            </div>
          ) : null}

          {bugs === null && !error ? (
            <div className="flex min-h-[260px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] text-[13px] text-[var(--muted)]">
              {isLoading && <RefreshCw className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {isLoading
                ? (resolvedByMeOnly ? '正在加载由我解决的 Bug' : '正在加载未解决 Bug')
                : '暂未获取到数据'}
            </div>
          ) : bugs !== null && bugs.length === 0 ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-black/10 bg-[var(--panel)] px-5 text-center text-[13px] text-[var(--muted)]">
              <CheckCircle2 className="size-5 text-[var(--muted)]" aria-hidden="true" />
              <span>
                {resolvedByMeOnly
                  ? '暂无由当前账号解决的 Bug'
                  : assignedToMeOnly
                    ? '暂无指派给当前账号的未解决 Bug'
                    : '暂无未解决 Bug'}
              </span>
            </div>
          ) : bugs !== null && bugs.length > 0 ? (
            <ul className="divide-y divide-black/6 border-y border-black/6">
              {bugs.map((bug) => {
                const priority = formatPriority(bug.priority)
                const rawTime = resolvedByMeOnly ? bug.resolvedDate : bug.openedDate
                const displayTime = rawTime?.trim().replace(' ', 'T') ?? ''
                const hasValidTime = Boolean(displayTime && Number.isFinite(Date.parse(displayTime)))
                const isSelected = selectedBugId === bug.id
                return (
                  <li
                    key={bug.id}
                    className={clsx(
                      'group flex items-stretch transition-colors duration-150',
                      isSelected
                        ? 'bg-[var(--nav-active)]'
                        : 'hover:bg-[var(--surface-muted)] focus-within:bg-[var(--surface-muted)]',
                    )}
                  >
                    <a
                      href={bug.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={(event) => {
                        if (
                          event.defaultPrevented
                          || event.button !== 0
                          || event.metaKey
                          || event.ctrlKey
                          || event.shiftKey
                          || event.altKey
                        ) {
                          return
                        }
                        event.preventDefault()
                        openBug(bug)
                      }}
                      className="flex min-w-0 flex-1 flex-col gap-1 py-2.5 pl-2.5 pr-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]/35"
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            title={priority.title}
                            className={clsx(
                              'shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none [font-variant-numeric:tabular-nums]',
                              priority.className,
                            )}
                          >
                            <span className="sr-only">优先级 </span>
                            {priority.label}
                          </span>
                          <span className="shrink-0 text-[12px] font-medium text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                            #{bug.id}
                          </span>
                          <span className="shrink-0 rounded bg-[var(--panel)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                            产品 #{bug.productId}
                          </span>
                          {bug.productName && (
                            <span className="min-w-0 text-[12px] font-normal text-[var(--muted)] [overflow-wrap:anywhere]">
                              {bug.productName}
                            </span>
                          )}
                          {!assignedToMeOnly && (
                            <span className="min-w-0 rounded bg-[var(--panel)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--muted)] [overflow-wrap:anywhere]">
                              {bug.assigneeName ? `指派给 ${bug.assigneeName}` : '未指派'}
                            </span>
                          )}
                        </div>
                        <div className="ml-auto flex shrink-0 items-center gap-1.5 text-[12px] font-normal leading-5 text-[var(--muted)]">
                          {hasValidTime ? (
                            <time
                              dateTime={displayTime}
                              title={
                                resolvedByMeOnly
                                  ? `解决于 ${formatExactTime(displayTime)}`
                                  : formatExactTime(displayTime)
                              }
                              className="whitespace-nowrap [font-variant-numeric:tabular-nums]"
                            >
                              {resolvedByMeOnly ? '解决于 ' : null}
                              {formatRelativeTime(displayTime, now)}
                            </time>
                          ) : (
                            <span className="whitespace-nowrap">-</span>
                          )}
                        </div>
                      </div>
                      <div className="min-w-0 [overflow-wrap:anywhere] text-[13px] font-medium leading-5 text-[var(--text-strong)]">
                        {bug.title.trim() || '(无标题)'}
                      </div>
                    </a>
                    <a
                      href={bug.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`在新标签页打开 Bug #${bug.id}`}
                      title="在新标签页打开"
                      className={clsx(
                        'my-1.5 mr-1.5 inline-flex size-7 shrink-0 items-center justify-center self-start rounded-md text-[var(--muted)] transition-[background-color,color,opacity] duration-150 hover:bg-[var(--panel)] hover:text-[var(--text-strong)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:none)]:opacity-75',
                        isSelected
                          ? 'opacity-80 hover:opacity-100'
                          : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
                      )}
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </li>
                )
              })}
            </ul>
          ) : null}
      </section>

      <ZentaoBugDetail
        bug={activeBug}
        error={activePreview?.error ?? null}
        iframeKey={activePreview && activeBug ? `${activeBug.id}-${activePreview.loadNonce}` : null}
        isLoading={activePreview?.isLoading ?? false}
        onClose={closePreview}
        onRetry={() => {
          if (activeBug) openBug(activeBug)
        }}
        srcDoc={activePreview?.srcDoc ?? null}
      />
    </div>
  )
}

const inputClass = 'w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25'

export function ZentaoSettingsPanel({
  isBusy = false,
  onRemove,
  onSave,
  settings,
}: {
  isBusy?: boolean
  onRemove: () => Promise<void>
  onSave: (draft: ZentaoSettingsDraft) => Promise<void>
  settings: ZentaoSettings
}) {
  const isConfigured = isZentaoConfigured(settings)
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl)
  const [account, setAccount] = useState(settings.account)
  const [password, setPassword] = useState('')
  const [productIds, setProductIds] = useState(settings.productIds)
  const [error, setError] = useState<string | null>(null)

  const idPrefix = useId()
  const baseUrlId = `${idPrefix}-base-url`
  const baseUrlHintId = `${idPrefix}-base-url-hint`
  const accountId = `${idPrefix}-account`
  const passwordId = `${idPrefix}-password`
  const passwordHintId = `${idPrefix}-password-hint`
  const productIdsId = `${idPrefix}-product-ids`
  const productIdsHintId = `${idPrefix}-product-ids-hint`
  const errorId = `${idPrefix}-error`

  const loginChanged = isConfigured && hasDifferentZentaoLogin(baseUrl, account, settings)

  const submit = async () => {
    setError(null)
    try {
      await onSave({ baseUrl, account, password, productIds })
      setPassword('')
    } catch (submitError: unknown) {
      setError(submitError instanceof Error ? submitError.message : '保存失败')
    }
  }

  return (
    <div className="rounded-md bg-white p-3 font-medium shadow-[var(--card-shadow)]">
      {isConfigured ? (
        <div className="mb-3 flex items-center gap-2 rounded-md bg-[var(--surface-muted)] px-2.5 py-2 text-[12px] text-[var(--muted)]">
          <Bug className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            已连接 {settings.baseUrl}（{settings.account} · 产品 {settings.productIds}）
          </span>
        </div>
      ) : null}

      <form
        noValidate
        onChange={() => setError(null)}
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div>
          <label htmlFor={baseUrlId} className="mb-1 block text-[12px] text-[var(--muted)]">
            服务地址
          </label>
          <input
            id={baseUrlId}
            disabled={isBusy}
            name="baseUrl"
            type="url"
            autoComplete="url"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={baseUrl}
            aria-describedby={baseUrlHintId}
            onChange={(event) => setBaseUrl(event.currentTarget.value)}
            placeholder="https://zentao.example.com/zentao"
            className={inputClass}
          />
          <p id={baseUrlHintId} className="mt-1 text-[11px] font-normal text-[var(--muted)]">
            仅填根地址时默认使用 /zentao/。
          </p>
        </div>

        <div className="mt-3">
          <label htmlFor={accountId} className="mb-1 block text-[12px] text-[var(--muted)]">
            账号
          </label>
          <input
            id={accountId}
            disabled={isBusy}
            name="account"
            type="text"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={account}
            onChange={(event) => setAccount(event.currentTarget.value)}
            placeholder="输入禅道账号"
            className={inputClass}
          />
        </div>

        <div className="mt-3">
          <label htmlFor={passwordId} className="mb-1 block text-[12px] text-[var(--muted)]">
            密码
          </label>
          <input
            id={passwordId}
            disabled={isBusy}
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            aria-describedby={passwordHintId}
            onChange={(event) => setPassword(event.currentTarget.value)}
            placeholder={
              !isConfigured
                ? '输入禅道密码'
                : loginChanged
                  ? '更换地址或账号后需重新输入密码'
                  : '留空表示不更改'
            }
            className={inputClass}
          />
          <p id={passwordHintId} className="mt-1 text-[11px] font-normal text-[var(--muted)]">
            仅在扩展本地保存可用于登录的密码摘要。
          </p>
        </div>

        <div className="mt-3">
          <label htmlFor={productIdsId} className="mb-1 block text-[12px] text-[var(--muted)]">
            产品 ID
          </label>
          <input
            id={productIdsId}
            disabled={isBusy}
            name="productIds"
            type="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={productIds}
            aria-describedby={productIdsHintId}
            onChange={(event) => setProductIds(event.currentTarget.value)}
            placeholder="例如 1, 2, 3"
            className={inputClass}
          />
          <p id={productIdsHintId} className="mt-1 text-[11px] font-normal text-[var(--muted)]">
            输入正整数产品 ID，多个产品用逗号分隔。
          </p>
        </div>

        {error ? (
          <div id={errorId} role="alert" className="mt-2 text-[12px] leading-5 text-red-700">
            {error}
          </div>
        ) : null}

        <div className="mt-3 flex items-center gap-1.5">
          {isConfigured ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                if (!window.confirm('确定移除禅道配置吗？')) {
                  return
                }
                setError(null)
                void onRemove().catch((removeError: unknown) => {
                  setError(removeError instanceof Error ? removeError.message : '移除失败')
                })
              }}
              className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-red-600 transition-[background-color,transform] active:scale-[0.95] enabled:hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-55"
            >
              移除配置
            </button>
          ) : null}
          <div className="flex-1" />
          <button
            type="submit"
            disabled={isBusy}
            className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[filter,opacity,transform] active:scale-[0.95] enabled:hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isBusy ? '验证中' : isConfigured ? '验证并更新' : '验证并保存'}
          </button>
        </div>
      </form>
    </div>
  )
}

function hasDifferentZentaoLogin(
  draftBaseUrl: string,
  draftAccount: string,
  current: ZentaoSettings,
): boolean {
  if (draftAccount.trim() !== current.account) {
    return true
  }
  try {
    return normalizeZentaoBaseUrl(draftBaseUrl) !== current.baseUrl
  } catch {
    return false
  }
}

function formatPriority(priority: number) {
  const label = priority > 0 ? `P${priority}` : 'P-'
  return {
    label,
    title: priority > 0 ? `优先级 ${label}` : '未设置优先级',
    className: priorityColors[priority] ?? 'bg-[var(--panel)] text-[var(--muted)]',
  }
}

const priorityColors: Record<number, string> = {
  1: 'bg-red-50 text-red-700',
  2: 'bg-amber-50 text-amber-700',
  3: 'bg-[var(--accent-soft)] text-[var(--accent)]',
}
