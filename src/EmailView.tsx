import clsx from 'clsx'
import {
  Check,
  ChevronUp,
  Copy,
  Image,
  Mail,
  MailCheck,
  Paperclip,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  extractSafeEmailAnchor,
  fetchEmailDetail,
  isEmailConfigured,
  isEmailDetailHeaderCollapsed,
  resolveEmailDetailHeaderModeOnScroll,
  resolveEmailIframeScroller,
  safeEmailLinkUrl,
  toggleEmailDetailHeaderMode,
  type EmailAddress,
  type EmailDetailHeaderMode,
  type EmailMessageDetail,
  type EmailMessageSummary,
  type EmailScrollContainerLike,
  type EmailSettings,
  type EmailSettingsDraft,
  type InboxEmailsData,
} from './lib/email'

let minuteClock = Date.now()
let minuteClockInterval: number | undefined
const minuteClockListeners = new Set<() => void>()

function subscribeToMinuteClock(listener: () => void) {
  minuteClockListeners.add(listener)
  if (minuteClockListeners.size === 1) {
    minuteClock = Date.now()
    minuteClockInterval = window.setInterval(() => {
      minuteClock = Date.now()
      minuteClockListeners.forEach((clockListener) => clockListener())
    }, 60_000)
  }

  return () => {
    minuteClockListeners.delete(listener)
    if (minuteClockListeners.size === 0 && minuteClockInterval !== undefined) {
      window.clearInterval(minuteClockInterval)
      minuteClockInterval = undefined
    }
  }
}

const getMinuteClock = () => minuteClock

type ReadSyncState = 'idle' | 'already-read' | 'marking' | 'marked' | 'error'

type PendingExternalLink = {
  url: string
  label: string
}

const DANGEROUS_HTML_TAGS = 'script, iframe, object, embed, form, base, meta, link, applet, audio, video, svg'
const exactTimeFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const DEFAULT_LIST_RATIO = 36
const MIN_LIST_RATIO = 15
const MAX_LIST_RATIO = 75
const KEYBOARD_SPLIT_STEP = 5

function clampListRatio(ratio: number): number {
  return Math.min(MAX_LIST_RATIO, Math.max(MIN_LIST_RATIO, Math.round(ratio * 10) / 10))
}

export function EmailInboxView({
  data,
  error,
  isLoading,
  onMarkRead,
  onRefresh,
  settings,
}: {
  data: InboxEmailsData | null
  error: string | null
  isLoading: boolean
  onMarkRead: (messageId: string, requestSettings: EmailSettings, alreadyRead?: boolean) => Promise<void>
  onRefresh: () => void
  settings: EmailSettings
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedSummary, setSelectedSummary] = useState<EmailMessageSummary | null>(null)
  const [detail, setDetail] = useState<EmailMessageDetail | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  const [readSyncState, setReadSyncState] = useState<ReadSyncState>('idle')
  const [readSyncError, setReadSyncError] = useState<string | null>(null)
  const [showRemoteImages, setShowRemoteImages] = useState(false)
  const [listRatio, setListRatio] = useState(DEFAULT_LIST_RATIO)
  const [isDraggingDivider, setIsDraggingDivider] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [pendingLink, setPendingLink] = useState<PendingExternalLink | null>(null)
  const [detailFocusNonce, setDetailFocusNonce] = useState(0)
  const [headerMetaMode, setHeaderMetaMode] = useState<EmailDetailHeaderMode>('auto-expanded')

  const searchInputId = useId()
  const listPaneId = useId()
  const detailMetaId = useId()
  const now = useSyncExternalStore(subscribeToMinuteClock, getMinuteClock, getMinuteClock)
  const detailRequestIdRef = useRef(0)
  const detailAbortRef = useRef<AbortController | null>(null)
  const frameCleanupRef = useRef<(() => void) | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  const pendingLinkRef = useRef<PendingExternalLink | null>(null)
  const headerMetaModeRef = useRef<EmailDetailHeaderMode>('auto-expanded')
  const detailScrollTopRef = useRef(0)
  const activeBodyScrollerRef = useRef<EmailScrollContainerLike | null>(null)
  const detailFrameRef = useRef<HTMLIFrameElement | null>(null)
  const attachedFrameDocRef = useRef<Document | null>(null)
  const detailHeaderRef = useRef<HTMLDivElement | null>(null)
  const detailMetaWrapperRef = useRef<HTMLDivElement | null>(null)
  const splitContainerRef = useRef<HTMLDivElement | null>(null)
  const dragOffsetYRef = useRef(0)
  const activePointerIdRef = useRef<number | null>(null)
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const rowButtonRefs = useRef(new Map<string, HTMLButtonElement>())
  const returnFocusTargetIdRef = useRef<string | null>(null)
  const shouldRestoreListFocusRef = useRef(false)
  const onMarkReadRef = useRef(onMarkRead)

  useEffect(() => {
    pendingLinkRef.current = pendingLink
  }, [pendingLink])

  useEffect(() => {
    onMarkReadRef.current = onMarkRead
  }, [onMarkRead])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      detailAbortRef.current?.abort()
      frameCleanupRef.current?.()
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const inboxItems = useMemo(() => data?.items ?? [], [data])
  const unreadCount = data?.unreadCount ?? 0

  const hasMultipleAccounts = useMemo(() => {
    const accounts = new Set(inboxItems.map((item) => item.accountEmail).filter(Boolean))
    return accounts.size > 1
  }, [inboxItems])

  const filteredMessages = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase()
    if (!normalizedQuery) {
      return inboxItems
    }

    return inboxItems.filter((message) => {
      const senderText = message.from
        .map((sender) => `${sender.name ?? ''} ${sender.address}`)
        .join(' ')
        .toLocaleLowerCase()
      return (
        message.subject.toLocaleLowerCase().includes(normalizedQuery)
        || message.preview.toLocaleLowerCase().includes(normalizedQuery)
        || message.accountEmail.toLocaleLowerCase().includes(normalizedQuery)
        || senderText.includes(normalizedQuery)
      )
    })
  }, [inboxItems, searchQuery])

  const filteredMessagesRef = useRef(filteredMessages)
  useEffect(() => {
    filteredMessagesRef.current = filteredMessages
  }, [filteredMessages])

  const triggerMarkAsRead = useCallback((messageId: string, requestId: number) => {
    if (detailRequestIdRef.current === requestId) {
      setReadSyncState('marking')
      setReadSyncError(null)
    }

    void onMarkReadRef.current(messageId, settings)
      .then(() => {
        if (!mountedRef.current || detailRequestIdRef.current !== requestId) {
          return
        }
        setReadSyncState('marked')
        setReadSyncError(null)
        setDetail((current) => (current && current.id === messageId ? { ...current, read: true } : current))
      })
      .catch((markError: unknown) => {
        if (!mountedRef.current || detailRequestIdRef.current !== requestId) {
          return
        }
        setReadSyncState('error')
        setReadSyncError(markError instanceof Error ? markError.message : '标记已读失败')
      })
  }, [settings])

  const resetDetailHeaderMeta = useCallback(() => {
    detailScrollTopRef.current = 0
    activeBodyScrollerRef.current = null
    headerMetaModeRef.current = 'auto-expanded'
    setHeaderMetaMode('auto-expanded')
  }, [])

  const measureReclaimedHeaderHeight = useCallback(() => {
    const meta = detailMetaWrapperRef.current
    if (!meta) {
      return 0
    }
    const metaHeight = meta.getBoundingClientRect().height
    const header = detailHeaderRef.current
    if (!header) {
      return metaHeight
    }
    return Math.max(0, header.clientHeight - Math.max(0, header.scrollHeight - metaHeight))
  }, [])

  const handleDetailBodyScroll = useCallback((scroller: EmailScrollContainerLike) => {
    const normalizedScrollTop = Math.max(0, Number.isFinite(scroller.scrollTop) ? scroller.scrollTop : 0)
    const prevScrollTop = activeBodyScrollerRef.current === scroller
      ? detailScrollTopRef.current
      : 0
    activeBodyScrollerRef.current = scroller
    detailScrollTopRef.current = normalizedScrollTop
    const nextMode = resolveEmailDetailHeaderModeOnScroll(headerMetaModeRef.current, {
      scrollTop: normalizedScrollTop,
      prevScrollTop,
      scrollHeight: () => scroller.scrollHeight,
      clientHeight: () => scroller.clientHeight,
      collapsibleHeight: measureReclaimedHeaderHeight,
    })
    if (nextMode !== headerMetaModeRef.current) {
      headerMetaModeRef.current = nextMode
      setHeaderMetaMode(nextMode)
    }
  }, [measureReclaimedHeaderHeight])

  const toggleHeaderMeta = useCallback(() => {
    const frameDoc = detailFrameRef.current?.contentDocument
    const liveScrollTop = activeBodyScrollerRef.current?.scrollTop
      ?? frameDoc?.scrollingElement?.scrollTop
      ?? frameDoc?.documentElement?.scrollTop
      ?? detailScrollTopRef.current
    const normalizedScrollTop = Math.max(0, Number.isFinite(liveScrollTop) ? liveScrollTop : 0)
    detailScrollTopRef.current = normalizedScrollTop
    const nextMode = toggleEmailDetailHeaderMode(headerMetaModeRef.current, normalizedScrollTop)
    headerMetaModeRef.current = nextMode
    setHeaderMetaMode(nextMode)
  }, [])

  const openMessage = useCallback((summary: EmailMessageSummary) => {
    detailAbortRef.current?.abort()
    frameCleanupRef.current?.()
    frameCleanupRef.current = null
    returnFocusTargetIdRef.current = summary.id
    resetDetailHeaderMeta()

    const controller = new AbortController()
    detailAbortRef.current = controller
    const requestId = ++detailRequestIdRef.current

    setSelectedSummary(summary)
    setDetail(null)
    setDetailError(null)
    setIsDetailLoading(true)
    setReadSyncState(summary.read ? 'already-read' : 'idle')
    setReadSyncError(null)
    setShowRemoteImages(false)
    setCopiedCode(false)
    setPendingLink(null)
    setDetailFocusNonce((current) => current + 1)

    void fetchEmailDetail(settings, summary.id, controller.signal)
      .then((loaded) => {
        if (!mountedRef.current || detailRequestIdRef.current !== requestId) {
          return
        }
        setDetail(loaded)
        setIsDetailLoading(false)
        if (loaded.read) {
          if (summary.read) {
            setReadSyncState('already-read')
          } else {
            setReadSyncState('marked')
            void onMarkReadRef.current(loaded.id, settings, true)
          }
        } else {
          triggerMarkAsRead(loaded.id, requestId)
        }
      })
      .catch((loadError: unknown) => {
        if (
          !mountedRef.current
          || detailRequestIdRef.current !== requestId
          || controller.signal.aborted
        ) {
          return
        }
        setIsDetailLoading(false)
        setDetailError(loadError instanceof Error ? loadError.message : '邮件详情加载失败')
      })
  }, [resetDetailHeaderMeta, settings, triggerMarkAsRead])

  const closeDetail = useCallback(() => {
    detailAbortRef.current?.abort()
    frameCleanupRef.current?.()
    frameCleanupRef.current = null
    detailRequestIdRef.current += 1
    shouldRestoreListFocusRef.current = true
    resetDetailHeaderMeta()
    setSelectedSummary(null)
    setDetail(null)
    setDetailError(null)
    setIsDetailLoading(false)
    setReadSyncState('idle')
    setReadSyncError(null)
    setShowRemoteImages(false)
    setCopiedCode(false)
    setPendingLink(null)
  }, [resetDetailHeaderMeta])

  const selectedMessageId = selectedSummary?.id ?? null

  useEffect(() => {
    if (selectedMessageId) {
      detailHeadingRef.current?.focus()
      return
    }
    if (!shouldRestoreListFocusRef.current) {
      return
    }
    shouldRestoreListFocusRef.current = false
    const targetId = returnFocusTargetIdRef.current
    const targetButton = targetId ? rowButtonRefs.current.get(targetId) : undefined
    if (targetButton) {
      targetButton.focus()
    } else {
      const firstRowId = filteredMessagesRef.current[0]?.id
      const firstButton = firstRowId ? rowButtonRefs.current.get(firstRowId) : undefined
      ;(firstButton ?? searchInputRef.current)?.focus()
    }
  }, [detailFocusNonce, selectedMessageId])

  const detailHtml = detail?.html?.trim() ? detail.html : null
  const hasRemoteImages = useMemo(
    () => (detailHtml ? hasRemoteImageReferences(detailHtml) : false),
    [detailHtml],
  )
  const iframeSrcDoc = useMemo(
    () => (detailHtml ? buildEmailMessageSrcDoc(detailHtml, showRemoteImages) : null),
    [detailHtml, showRemoteImages],
  )

  const attachFrameDocument = useCallback((frame: HTMLIFrameElement, allowAnyDocument: boolean): boolean => {
    const doc = frame.contentDocument
    if (!doc) {
      return false
    }
    // Wait for srcdoc commit before load fires so listeners do not bind to transient about:blank.
    if (!allowAnyDocument && doc.URL !== 'about:srcdoc') {
      return false
    }
    if (attachedFrameDocRef.current === doc) {
      return true
    }

    frameCleanupRef.current?.()
    frameCleanupRef.current = null
    attachedFrameDocRef.current = doc

    const handleClick = (event: MouseEvent) => {
      const link = extractSafeEmailAnchor(event.target)
      if (!link) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      setPendingLink(link)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return
      }
      if (event.key === 'Escape' && !pendingLinkRef.current) {
        event.preventDefault()
        closeDetail()
        return
      }
      if (event.key === 'Enter' || event.key === ' ') {
        const link = extractSafeEmailAnchor(event.target)
        if (!link) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        setPendingLink(link)
      }
    }

    const handleScroll = (event: Event) => {
      const scroller = resolveEmailIframeScroller(event.target, doc, activeBodyScrollerRef.current)
      if (!scroller) {
        return
      }
      handleDetailBodyScroll(scroller)
    }

    const initialScroller = doc.scrollingElement ?? doc.documentElement ?? doc.body ?? null
    activeBodyScrollerRef.current = initialScroller
    detailScrollTopRef.current = initialScroller ? Math.max(0, initialScroller.scrollTop) : 0

    doc.addEventListener('click', handleClick)
    doc.addEventListener('keydown', handleKeyDown)
    doc.addEventListener('scroll', handleScroll, { capture: true, passive: true })
    frameCleanupRef.current = () => {
      doc.removeEventListener('click', handleClick)
      doc.removeEventListener('keydown', handleKeyDown)
      doc.removeEventListener('scroll', handleScroll, true)
      if (attachedFrameDocRef.current === doc) {
        attachedFrameDocRef.current = null
      }
      activeBodyScrollerRef.current = null
    }
    return true
  }, [closeDetail, handleDetailBodyScroll])

  useEffect(() => {
    if (!iframeSrcDoc) {
      return
    }
    let rafId: number | null = null
    let intervalId: number | null = null
    let attempts = 0
    const stopPolling = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      if (intervalId !== null) {
        window.clearInterval(intervalId)
        intervalId = null
      }
    }
    const bindWhenReady = () => {
      const frame = detailFrameRef.current
      if (!frame || attachFrameDocument(frame, false)) {
        stopPolling()
        return
      }
      // Bind as soon as srcdoc DOM is available without waiting for slow remote images to fire load.
      if (++attempts < 60) {
        rafId = window.requestAnimationFrame(bindWhenReady)
      } else if (intervalId === null) {
        rafId = null
        intervalId = window.setInterval(bindWhenReady, 250)
      }
    }
    bindWhenReady()
    return () => {
      stopPolling()
      frameCleanupRef.current?.()
      frameCleanupRef.current = null
    }
  }, [attachFrameDocument, detail?.id, iframeSrcDoc, selectedSummary?.id, showRemoteImages])

  const updateListRatioFromPointer = useCallback((clientY: number) => {
    const container = splitContainerRef.current
    if (!container) {
      return
    }
    const rect = container.getBoundingClientRect()
    if (rect.height <= 0) {
      return
    }
    const nextRatio = ((clientY - dragOffsetYRef.current - rect.top) / rect.height) * 100
    setListRatio(clampListRatio(nextRatio))
  }, [])

  const copyVerificationCode = useCallback(async (code: string) => {
    if (!navigator.clipboard) {
      return
    }
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedCode(false), 1800)
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }, [])

  const activeMessage = selectedSummary ? (detail ?? selectedSummary) : null
  const activeSubject = activeMessage ? (activeMessage.subject.trim() || '(无主题)') : ''
  const isHeaderMetaCollapsed = isEmailDetailHeaderCollapsed(headerMetaMode)

  return (
    <div
      onKeyDown={(event) => {
        if (
          !selectedSummary
          || pendingLink
          || event.key !== 'Escape'
          || event.defaultPrevented
          || (event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable]'))
        ) {
          return
        }
        event.preventDefault()
        closeDetail()
      }}
      className="flex h-full min-h-0 flex-col overflow-hidden font-medium"
    >
      <header className="shrink-0 border-b border-black/6 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Mail className="size-5 shrink-0 text-[var(--text-strong)]" aria-hidden="true" />
          <h2 className="shrink-0 text-[14px] font-semibold text-[var(--text-strong)]">
            收件箱
          </h2>
          <span className="shrink-0 rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
            {unreadCount > 0
              ? `未读 ${unreadCount.toLocaleString()} · 显示 ${filteredMessages.length.toLocaleString()} 封`
              : `显示 ${filteredMessages.length.toLocaleString()} 封`}
          </span>

          <div
            className="relative ml-auto min-w-32 basis-44 grow-0 shrink-0 transition-[flex-grow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-within:grow focus-within:shrink"
            role="search"
          >
            <label className="sr-only" htmlFor={searchInputId}>搜索邮件</label>
            <input
              ref={searchInputRef}
              id={searchInputId}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索邮件"
              className="h-8 w-full appearance-none rounded-md bg-transparent pl-3 pr-9 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] transition-[background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus:bg-[var(--panel)]"
            />
            <span className="pointer-events-none absolute right-0 top-0 inline-flex size-8 items-center justify-center text-[var(--muted)]">
              <Search className="size-3.5" aria-hidden="true" />
            </span>
          </div>

          <button
            type="button"
            aria-label="刷新邮件"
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
        {isLoading
          ? '正在加载邮件'
          : error
            ? `加载失败：${error}`
            : searchQuery.trim()
              ? `匹配 ${filteredMessages.length} 封邮件，收件箱共 ${unreadCount} 封未读`
              : `当前显示 ${filteredMessages.length} 封邮件，收件箱共 ${unreadCount} 封未读`}
      </div>

      <div
        ref={splitContainerRef}
        className={clsx(
          'flex min-h-0 flex-1 flex-col overflow-hidden',
          isDraggingDivider && '[-webkit-user-select:none] select-none',
        )}
      >
        <section
          id={listPaneId}
          aria-label="邮件列表"
          style={{ height: `${listRatio}%` }}
          className="scrollbar-thin min-h-0 shrink-0 overflow-y-auto overscroll-contain px-4 py-2 [scrollbar-gutter:stable]"
        >
          {error ? (
            <div role="alert" className="mb-2 flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] leading-5 text-red-800">
              <span>{error}</span>
              <button
                type="button"
                onClick={onRefresh}
                className="shrink-0 rounded-md px-2 py-0.5 font-medium transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
              >
                重试
              </button>
            </div>
          ) : null}

          {!data && isLoading ? (
            <div className="flex h-full min-h-0 items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] text-[13px] text-[var(--muted)]">
              <RefreshCw className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              正在加载邮件
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="flex h-full min-h-0 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-black/10 bg-[var(--panel)] px-5 text-center text-[13px] text-[var(--muted)]">
              <MailCheck className="size-5 text-[var(--muted)]" aria-hidden="true" />
              <span>{searchQuery.trim() ? '没有匹配的邮件' : '暂无邮件'}</span>
            </div>
          ) : (
            <ul className="divide-y divide-black/6 border-y border-black/6">
              {filteredMessages.map((message) => {
                const sender = formatPrimarySender(message.from)
                const isSelected = selectedMessageId === message.id
                const isUnread = !message.read
                return (
                  <li key={message.id}>
                    <button
                      ref={(node) => {
                        if (node) rowButtonRefs.current.set(message.id, node)
                        else rowButtonRefs.current.delete(message.id)
                      }}
                      type="button"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => openMessage(message)}
                      className={clsx(
                        'group flex w-full flex-col gap-0.5 px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]/35',
                        isSelected
                          ? 'bg-[var(--nav-active)]'
                          : 'hover:bg-[var(--surface-muted)] focus-visible:bg-[var(--surface-muted)]',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {isUnread ? (
                          <>
                            <span className="size-2 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                            <span className="sr-only">未读</span>
                          </>
                        ) : (
                          <span className="size-2 shrink-0" aria-hidden="true" />
                        )}
                        <span
                          className={clsx(
                            'min-w-0 truncate text-[13px]',
                            isUnread ? 'font-semibold text-[var(--text-strong)]' : 'font-normal text-[var(--muted)]',
                          )}
                        >
                          {sender}
                        </span>
                        {hasMultipleAccounts ? (
                          <span className="max-w-44 shrink-0 truncate rounded bg-[var(--panel)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--muted)]">
                            {message.accountEmail}
                          </span>
                        ) : null}
                        {message.labels.includes('verification_code') ? (
                          <span className="shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                            验证码
                          </span>
                        ) : null}
                        {message.folder === 'junk' ? (
                          <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                            垃圾箱
                          </span>
                        ) : null}
                        {message.hasAttachments ? (
                          <Paperclip className="size-3.5 shrink-0 text-[var(--muted)]" aria-label="包含附件" />
                        ) : null}
                        <time
                          dateTime={message.displayTime}
                          title={formatExactTime(message.displayTime)}
                          className="ml-auto shrink-0 whitespace-nowrap text-[12px] font-normal text-[var(--muted)] [font-variant-numeric:tabular-nums]"
                        >
                          {formatRelativeTime(message.displayTime, now)}
                        </time>
                      </div>
                      <div className="flex min-w-0 items-baseline gap-2 pl-4">
                        <span
                          className={clsx(
                            'min-w-0 shrink truncate text-[13px] leading-5',
                            isUnread ? 'font-medium text-[var(--text-strong)]' : 'font-normal text-[var(--text)]',
                          )}
                        >
                          {message.subject.trim() || '(无主题)'}
                        </span>
                        {message.preview.trim() ? (
                          <span className="min-w-0 flex-1 truncate text-[12px] font-normal leading-5 text-[var(--muted)]">
                            {message.preview}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <div
          role="separator"
          tabIndex={0}
          aria-controls={listPaneId}
          aria-orientation="horizontal"
          aria-label="拖动调整邮件列表与详情高度，可使用上下方向键调整"
          aria-valuemin={MIN_LIST_RATIO}
          aria-valuemax={MAX_LIST_RATIO}
          aria-valuenow={Math.round(listRatio)}
          title="拖动调整高度（双击重置）"
          onPointerDown={(event) => {
            if (event.button !== 0 || activePointerIdRef.current !== null) {
              return
            }
            event.preventDefault()
            activePointerIdRef.current = event.pointerId
            dragOffsetYRef.current = event.clientY - event.currentTarget.getBoundingClientRect().top
            event.currentTarget.setPointerCapture(event.pointerId)
            setIsDraggingDivider(true)
          }}
          onPointerMove={(event) => {
            if (
              activePointerIdRef.current !== event.pointerId
              || !event.currentTarget.hasPointerCapture(event.pointerId)
            ) {
              return
            }
            updateListRatioFromPointer(event.clientY)
          }}
          onPointerUp={(event) => {
            if (activePointerIdRef.current !== event.pointerId) {
              return
            }
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId)
            }
            activePointerIdRef.current = null
            setIsDraggingDivider(false)
          }}
          onPointerCancel={(event) => {
            if (activePointerIdRef.current !== event.pointerId) {
              return
            }
            activePointerIdRef.current = null
            setIsDraggingDivider(false)
          }}
          onLostPointerCapture={(event) => {
            if (activePointerIdRef.current !== event.pointerId) {
              return
            }
            activePointerIdRef.current = null
            setIsDraggingDivider(false)
          }}
          onDoubleClick={() => setListRatio(DEFAULT_LIST_RATIO)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              setListRatio((current) => clampListRatio(current - KEYBOARD_SPLIT_STEP))
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              setListRatio((current) => clampListRatio(current + KEYBOARD_SPLIT_STEP))
            } else if (event.key === 'Home') {
              event.preventDefault()
              setListRatio(MIN_LIST_RATIO)
            } else if (event.key === 'End') {
              event.preventDefault()
              setListRatio(MAX_LIST_RATIO)
            }
          }}
          className={clsx(
            'group flex h-2.5 shrink-0 cursor-row-resize touch-none items-center justify-center border-y border-black/10 [-webkit-user-select:none] select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]/45',
            isDraggingDivider
              ? 'bg-[var(--accent-soft)]'
              : 'bg-[var(--surface-muted)] hover:bg-[var(--panel)]',
          )}
        >
          <span
            aria-hidden="true"
            className={clsx(
              'h-1 w-10 rounded-full transition-colors',
              isDraggingDivider
                ? 'bg-[var(--accent)]'
                : 'bg-black/20 group-hover:bg-black/35',
            )}
          />
        </div>

        <section
          aria-label="邮件详情"
          className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white"
        >
          {selectedSummary && activeMessage ? (
            <>
              <div
                ref={detailHeaderRef}
                className="scrollbar-thin max-h-[40%] shrink-0 overflow-y-auto overscroll-contain border-b border-black/6 bg-[var(--surface-muted)]/60 px-4 py-2.5"
              >
                <div className="flex items-start gap-2">
                  <h3
                    ref={detailHeadingRef}
                    tabIndex={-1}
                    className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-6 text-[var(--text-strong)] outline-none select-text"
                  >
                    {activeSubject}
                  </h3>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {detail?.verificationCode ? (
                      <button
                        type="button"
                        onClick={() => void copyVerificationCode(detail.verificationCode as string)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2 text-[12px] font-semibold text-[var(--accent)] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
                      >
                        <span className="[font-variant-numeric:tabular-nums]">验证码 {detail.verificationCode}</span>
                        {copiedCode ? <Check className="size-3" aria-hidden="true" /> : <Copy className="size-3" aria-hidden="true" />}
                      </button>
                    ) : null}

                    {readSyncState === 'marking' ? (
                      <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-[var(--panel)] px-2 text-[12px] text-[var(--muted)]">
                        <RefreshCw className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        正在标为已读
                      </span>
                    ) : readSyncState === 'marked' ? (
                      <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-2 text-[12px] text-emerald-700">
                        <Check className="size-3" aria-hidden="true" />
                        已标为已读
                      </span>
                    ) : readSyncState === 'already-read' ? (
                      <span className="inline-flex h-7 shrink-0 items-center rounded-md bg-[var(--panel)] px-2 text-[12px] text-[var(--muted)]">
                        已读
                      </span>
                    ) : readSyncState === 'error' ? (
                      <button
                        type="button"
                        onClick={() => detail && triggerMarkAsRead(detail.id, detailRequestIdRef.current)}
                        title={readSyncError ?? '标记已读失败'}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-red-50 px-2 text-[12px] text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                      >
                        <span>标已读失败，重试</span>
                      </button>
                    ) : null}

                    {hasRemoteImages ? (
                      <button
                        type="button"
                        onClick={() => {
                          resetDetailHeaderMeta()
                          setShowRemoteImages((current) => !current)
                        }}
                        className={clsx(
                          'inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                          showRemoteImages
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--panel)] text-[var(--muted)] hover:text-[var(--text-strong)]',
                        )}
                      >
                        <Image className="size-3.5" aria-hidden="true" />
                        <span>{showRemoteImages ? '隐藏远程图片' : '加载远程图片'}</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      aria-expanded={!isHeaderMetaCollapsed}
                      aria-controls={detailMetaId}
                      aria-label={isHeaderMetaCollapsed ? '展开邮件信息' : '收起邮件信息'}
                      title={isHeaderMetaCollapsed ? '展开邮件信息' : '收起邮件信息'}
                      onClick={toggleHeaderMeta}
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--panel)] hover:text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
                    >
                      <ChevronUp
                        className={clsx(
                          'size-3.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none',
                          isHeaderMetaCollapsed && 'rotate-180',
                        )}
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      aria-label="关闭邮件详情"
                      title="关闭详情 (Esc)"
                      onClick={closeDetail}
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--panel)] hover:text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div
                  ref={detailMetaWrapperRef}
                  id={detailMetaId}
                  aria-hidden={isHeaderMetaCollapsed}
                  inert={isHeaderMetaCollapsed}
                  className={clsx(
                    'grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none',
                    isHeaderMetaCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px] leading-5">
                      <dt className="text-[var(--muted)]">发件人</dt>
                      <dd className="min-w-0 break-words text-[var(--text-strong)] select-text">
                        {formatAddressList(activeMessage.from)}
                      </dd>
                      {detail && detail.to.length > 0 ? (
                        <>
                          <dt className="text-[var(--muted)]">收件人</dt>
                          <dd className="min-w-0 break-words text-[var(--text)] select-text">
                            {formatAddressList(detail.to)}
                          </dd>
                        </>
                      ) : null}
                      {detail && detail.cc.length > 0 ? (
                        <>
                          <dt className="text-[var(--muted)]">抄送</dt>
                          <dd className="min-w-0 break-words text-[var(--text)] select-text">
                            {formatAddressList(detail.cc)}
                          </dd>
                        </>
                      ) : null}
                      <dt className="text-[var(--muted)]">邮箱</dt>
                      <dd className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[var(--text)] select-text">
                        <span className="break-words">
                          {activeMessage.accountEmail}
                          {activeMessage.forwardedVia ? `（经 ${activeMessage.forwardedVia} 转发）` : ''}
                        </span>
                        <time
                          dateTime={activeMessage.displayTime}
                          className="text-[var(--muted)] [font-variant-numeric:tabular-nums]"
                        >
                          {formatExactTime(activeMessage.displayTime)}
                        </time>
                      </dd>
                    </dl>

                    {detail && detail.attachments.length > 0 ? (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-black/6 pt-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)]">
                          <Paperclip className="size-3" aria-hidden="true" />
                          附件
                        </span>
                        {detail.attachments.map((attachment, index) => (
                          <span
                            key={attachment.id ?? `${attachment.filename}-${index}`}
                            className="inline-flex max-w-64 items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] text-[var(--text-strong)] shadow-[var(--card-shadow)]"
                          >
                            <span className="truncate">{attachment.filename}</span>
                            {attachment.size !== null ? (
                              <span className="shrink-0 text-[var(--muted)]">{formatByteSize(attachment.size)}</span>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                {readSyncError ? (
                  <div role="alert" className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[12px] leading-5 text-red-800">
                    自动标记已读失败：{readSyncError}
                  </div>
                ) : null}
              </div>

              <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
                {isDetailLoading ? (
                  <div className="flex h-full items-center justify-center text-[13px] text-[var(--muted)]">
                    <RefreshCw className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    正在加载邮件正文
                  </div>
                ) : detailError ? (
                  <div className="scrollbar-thin h-full overflow-y-auto overscroll-contain p-4">
                    <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-5 text-red-800">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{detailError}</span>
                      <button
                        type="button"
                        onClick={() => openMessage(selectedSummary)}
                        className="shrink-0 rounded-md px-2 py-0.5 font-medium transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                      >
                        重试
                      </button>
                    </div>
                  </div>
                ) : iframeSrcDoc ? (
                  <iframe
                    ref={detailFrameRef}
                    key={`${detail?.id ?? selectedSummary.id}-${showRemoteImages ? 'img' : 'noimg'}`}
                    title={activeSubject}
                    sandbox="allow-same-origin"
                    srcDoc={iframeSrcDoc}
                    onLoad={(event) => {
                      attachFrameDocument(event.currentTarget, true)
                    }}
                    className={clsx(
                      'absolute inset-0 block h-full w-full border-0 bg-white',
                      isDraggingDivider && 'pointer-events-none',
                    )}
                  />
                ) : (
                  <div
                    key={detail?.id ?? selectedSummary.id}
                    onScroll={(event) => handleDetailBodyScroll(event.currentTarget)}
                    className="scrollbar-thin h-full overflow-y-auto overscroll-contain px-5 py-4 [scrollbar-gutter:stable]"
                  >
                    <pre className="m-0 whitespace-pre-wrap break-words font-sans text-[14px] font-normal leading-6 text-[var(--text-strong)] select-text">
                      {detail?.text?.trim() ? detail.text : '暂无正文内容'}
                    </pre>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-[var(--surface-muted)]/35 px-5 text-center text-[13px] text-[var(--muted)]">
              <Mail className="size-5 opacity-60" aria-hidden="true" />
              <span>选择上方邮件查看详情</span>
            </div>
          )}
        </section>
      </div>

      <EmailLinkConfirmDialog
        pendingLink={pendingLink}
        onClose={() => setPendingLink(null)}
      />
    </div>
  )
}

function EmailLinkConfirmDialog({
  onClose,
  pendingLink,
}: {
  onClose: () => void
  pendingLink: PendingExternalLink | null
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const titleId = useId()
  const pendingLinkRef = useRef(pendingLink)

  useEffect(() => {
    pendingLinkRef.current = pendingLink
  }, [pendingLink])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) {
      return
    }
    if (pendingLink) {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [pendingLink])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) {
      return
    }

    const handleClose = () => {
      const action = dialog.returnValue
      dialog.returnValue = ''
      const currentLink = pendingLinkRef.current
      if (action === 'open' && currentLink) {
        const safeUrl = safeEmailLinkUrl(currentLink.url)
        if (safeUrl) {
          window.open(safeUrl, '_blank', 'noopener,noreferrer')
        }
      }
      onClose()
    }

    dialog.addEventListener('close', handleClose)

    // Light-dismiss fallback when closedby="any" is unsupported.
    let cleanupFallback: (() => void) | undefined
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (event: PointerEvent) => {
        const rect = dialog.getBoundingClientRect()
        return (
          event.clientX < rect.left
          || event.clientX > rect.right
          || event.clientY < rect.top
          || event.clientY > rect.bottom
        )
      }
      let pressedOutside = false
      const handlePointerDown = (event: PointerEvent) => {
        pressedOutside = isOutside(event)
      }
      const handlePointerUp = (event: PointerEvent) => {
        if (pressedOutside && isOutside(event)) {
          dialog.close()
        }
      }
      dialog.addEventListener('pointerdown', handlePointerDown)
      dialog.addEventListener('pointerup', handlePointerUp)
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', handlePointerDown)
        dialog.removeEventListener('pointerup', handlePointerUp)
      }
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      cleanupFallback?.()
    }
  }, [onClose])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-lg border border-black/10 bg-white p-4 text-[var(--text-strong)] shadow-[var(--card-shadow-strong)] backdrop:bg-black/30"
    >
      <h1 id={titleId} className="text-[15px] font-semibold text-[var(--text-strong)]">
        打开外部链接
      </h1>
      <p className="mt-1.5 text-[13px] font-normal leading-5 text-[var(--muted)]">
        确认在新标签页打开邮件中的以下链接：
      </p>
      {pendingLink ? (
        <div className="mt-2.5 rounded-md bg-[var(--panel)] px-2.5 py-2 text-[12px] font-normal leading-5 text-[var(--text-strong)] break-all select-text">
          {pendingLink.url}
        </div>
      ) : null}
      <form method="dialog" className="mt-4 flex items-center justify-end gap-1.5">
        <button
          type="submit"
          value="cancel"
          autoFocus
          className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
        >
          取消
        </button>
        <button
          type="submit"
          value="open"
          className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-3 text-[13px] font-medium text-white hover:brightness-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
        >
          打开链接
        </button>
      </form>
    </dialog>
  )
}

export function EmailSettingsPanel({
  isBusy = false,
  onRemove,
  onSave,
  settings,
}: {
  isBusy?: boolean
  onRemove: () => Promise<void>
  onSave: (draft: EmailSettingsDraft) => Promise<void>
  settings: EmailSettings
}) {
  const isConfigured = isEmailConfigured(settings)
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl)
  const [apiKey, setApiKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isDisabled = isBusy || isSubmitting
  const originChanged = isConfigured && hasDifferentOrigin(baseUrl, settings.baseUrl)

  const submit = async () => {
    setIsSubmitting(true)
    setError(null)
    try {
      await onSave({ baseUrl, apiKey })
      setApiKey('')
    } catch (submitError: unknown) {
      setError(submitError instanceof Error ? submitError.message : '保存失败')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="rounded-md bg-white p-3 font-medium shadow-[var(--card-shadow)]">
      {isConfigured ? (
        <div className="mb-3 flex items-center gap-2 rounded-md bg-[var(--surface-muted)] px-2.5 py-2 text-[12px] text-[var(--muted)]">
          <Mail className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">已连接 {settings.baseUrl}</span>
        </div>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <label htmlFor="email-base-url" className="block">
          <span className="mb-1 block text-[12px] text-[var(--muted)]">基础链接</span>
          <input
            id="email-base-url"
            type="url"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.currentTarget.value)}
            placeholder="https://email.example.com"
            className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
        </label>

        <label htmlFor="email-api-key" className="mt-3 block">
          <span className="mb-1 block text-[12px] text-[var(--muted)]">API Key</span>
          <input
            id="email-api-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            aria-describedby={error ? 'email-settings-error' : undefined}
            aria-invalid={Boolean(error)}
            onChange={(event) => setApiKey(event.currentTarget.value)}
            placeholder={
              !isConfigured
                ? '输入 Bearer Token'
                : originChanged
                  ? '更换服务器后需重新输入 API Key'
                  : '留空表示不更改'
            }
            className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
        </label>

        {error ? (
          <div id="email-settings-error" role="alert" className="mt-2 text-[12px] leading-5 text-red-700">
            {error}
          </div>
        ) : null}

        <div className="mt-3 flex items-center gap-1.5">
          {isConfigured ? (
            <button
              type="button"
              disabled={isDisabled}
              onClick={() => {
                if (!window.confirm('确定移除 Email 配置吗？')) {
                  return
                }
                setIsSubmitting(true)
                setError(null)
                onRemove()
                  .then(() => {
                    setBaseUrl('')
                    setApiKey('')
                  })
                  .catch((removeError: unknown) => {
                    setError(removeError instanceof Error ? removeError.message : '移除失败')
                  })
                  .finally(() => setIsSubmitting(false))
              }}
              className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-red-600 transition-[background-color,transform] active:scale-[0.95] enabled:hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-55"
            >
              移除配置
            </button>
          ) : null}
          <div className="flex-1" />
          <button
            type="submit"
            disabled={!baseUrl.trim() || ((!isConfigured || originChanged) && !apiKey.trim()) || isDisabled}
            className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[filter,opacity,transform] active:scale-[0.95] enabled:hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isDisabled ? '验证中' : isConfigured ? '验证并更新' : '验证并保存'}
          </button>
        </div>
      </form>
    </div>
  )
}

function hasRemoteImageReferences(html: string): boolean {
  const template = document.createElement('template')
  template.innerHTML = html
  if (
    [...template.content.querySelectorAll('img')].some((image) => (
      /^(https?:)?\/\//i.test(image.getAttribute('data-remote-src') ?? image.getAttribute('src') ?? '')
    ))
  ) {
    return true
  }
  return [...template.content.querySelectorAll('style, [style]')].some((element) => (
    /url\(\s*["']?https?:\/\//i.test(
      element.tagName === 'STYLE' ? element.textContent ?? '' : element.getAttribute('style') ?? '',
    )
  ))
}

function prepareEmailBody(html: string, loadRemoteImages: boolean): string {
  const template = document.createElement('template')
  template.innerHTML = html

  // Defense-in-depth strip even though email2api sanitizes HTML server-side.
  for (const dangerous of template.content.querySelectorAll(DANGEROUS_HTML_TAGS)) {
    dangerous.remove()
  }

  for (const element of template.content.querySelectorAll('*')) {
    for (const attr of [...element.attributes]) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') || name === 'srcdoc' || name === 'xlink:href') {
        element.removeAttribute(attr.name)
      }
    }
  }

  for (const anchor of template.content.querySelectorAll('a')) {
    const url = safeEmailLinkUrl(anchor.getAttribute('data-safe-href') ?? anchor.getAttribute('href') ?? '')
    anchor.removeAttribute('href')
    anchor.removeAttribute('target')
    anchor.removeAttribute('rel')
    anchor.removeAttribute('data-safe-href')
    anchor.removeAttribute('role')
    anchor.removeAttribute('tabindex')
    if (url) {
      anchor.setAttribute('data-safe-href', url)
      anchor.setAttribute('role', 'link')
      anchor.setAttribute('tabindex', '0')
    }
  }

  for (const image of template.content.querySelectorAll('img')) {
    const remoteSrc = image.getAttribute('data-remote-src')
    const currentSrc = image.getAttribute('src')
    if (loadRemoteImages && remoteSrc && isHttpUrl(remoteSrc)) {
      image.setAttribute('src', remoteSrc)
    } else if (!loadRemoteImages && currentSrc && !currentSrc.startsWith('data:image/')) {
      image.removeAttribute('src')
    }
  }

  return template.innerHTML
}

function buildEmailMessageSrcDoc(html: string, loadRemoteImages: boolean): string {
  const imageSources = loadRemoteImages ? 'data: http: https:' : 'data:'
  const csp = `default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src ${imageSources}; font-src 'none'; media-src 'none'; frame-src 'none'; child-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`
  const body = prepareEmailBody(html, loadRemoteImages)
  return `<!doctype html><html style="position:static!important;overflow:auto!important;height:auto!important;min-height:100%!important"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><style>body{padding:16px 20px;color:#37352f;font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:14px;line-height:1.6;overflow-wrap:anywhere}img,table{max-width:100%}pre{white-space:pre-wrap}a[data-safe-href]{color:#2383e2;text-decoration:underline;cursor:pointer}</style></head><body style="position:static!important;min-height:100%!important;height:auto!important;overflow:visible!important;box-sizing:border-box!important;margin:0!important">${body}</body></html>`
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function formatPrimarySender(addresses: EmailAddress[]): string {
  const first = addresses[0]
  if (!first) {
    return '未知发件人'
  }
  return first.name?.trim() || first.address
}

function formatAddressList(addresses: EmailAddress[]): string {
  if (addresses.length === 0) {
    return '-'
  }
  return addresses
    .map((item) => (item.name?.trim() ? `${item.name.trim()} <${item.address}>` : item.address))
    .join(', ')
}

function hasDifferentOrigin(draftBaseUrl: string, currentBaseUrl: string): boolean {
  try {
    return new URL(draftBaseUrl.trim()).origin !== new URL(currentBaseUrl.trim()).origin
  } catch {
    return false
  }
}

function formatExactTime(date: string): string {
  const timestamp = Date.parse(date)
  if (!Number.isFinite(timestamp)) {
    return date
  }
  return exactTimeFormatter.format(new Date(timestamp))
}

function formatRelativeTime(date: string, now: number): string {
  const timestamp = Date.parse(date)
  if (!Number.isFinite(timestamp)) {
    return '-'
  }
  const elapsedSeconds = Math.max(0, Math.floor((now - timestamp) / 1000))
  if (elapsedSeconds < 60) return '刚刚'
  if (elapsedSeconds < 3_600) return `${Math.floor(elapsedSeconds / 60)}分前`
  if (elapsedSeconds < 86_400) return `${Math.floor(elapsedSeconds / 3_600)}小时前`
  if (elapsedSeconds < 2_592_000) return `${Math.floor(elapsedSeconds / 86_400)}天前`
  if (elapsedSeconds < 31_536_000) return `${Math.floor(elapsedSeconds / 2_592_000)}月前`
  return `${Math.floor(elapsedSeconds / 31_536_000)}年前`
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
