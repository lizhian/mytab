import { AlertCircle, ExternalLink, RefreshCw, X } from 'lucide-react'
import { useCallback, useEffect, useId, useRef } from 'react'
import type { ZentaoBug } from './lib/zentao'

export function ZentaoBugDetail({
  bug,
  error,
  iframeKey,
  isLoading,
  onClose,
  onRetry,
  srcDoc,
}: {
  bug: ZentaoBug | null
  error: string | null
  iframeKey: string | null
  isLoading: boolean
  onClose: () => void
  onRetry: () => void
  srcDoc: string | null
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const titleId = useId()
  const isOpen = bug !== null
  const isOpenRef = useRef(false)
  const frameCleanupRef = useRef<(() => void) | null>(null)
  const attachedFrameDocRef = useRef<Document | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    isOpenRef.current = isOpen
    const dialog = dialogRef.current
    if (!dialog) {
      return
    }
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal()
      }
      headingRef.current?.focus({ preventScroll: true })
    } else if (dialog.open) {
      dialog.close()
    }
  }, [isOpen])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) {
      return
    }

    let pressedOutside = false

    const handleClose = () => {
      dialog.returnValue = ''
      pressedOutside = false
      if (dialog.open || !isOpenRef.current) {
        return
      }
      onCloseRef.current()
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
      const handlePointerDown = (event: PointerEvent) => {
        pressedOutside = isOutside(event)
      }
      const handlePointerUp = (event: PointerEvent) => {
        const shouldClose = pressedOutside && isOutside(event)
        pressedOutside = false
        if (shouldClose) {
          dialog.close()
        }
      }
      const handlePointerCancel = () => {
        pressedOutside = false
      }
      dialog.addEventListener('pointerdown', handlePointerDown)
      dialog.addEventListener('pointerup', handlePointerUp)
      dialog.addEventListener('pointercancel', handlePointerCancel)
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', handlePointerDown)
        dialog.removeEventListener('pointerup', handlePointerUp)
        dialog.removeEventListener('pointercancel', handlePointerCancel)
      }
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      cleanupFallback?.()
    }
  }, [])

  useEffect(() => {
    return () => {
      frameCleanupRef.current?.()
      frameCleanupRef.current = null
      attachedFrameDocRef.current = null
    }
  }, [iframeKey, srcDoc])

  const attachFrameDocument = useCallback((frame: HTMLIFrameElement) => {
    const doc = frame.contentDocument
    if (!doc || attachedFrameDocRef.current === doc) {
      return
    }

    frameCleanupRef.current?.()
    frameCleanupRef.current = null
    attachedFrameDocRef.current = doc

    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) {
        return
      }
      const url = extractSafeZentaoHref(event.target)
      if (!url) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      window.open(url, '_blank', 'noopener,noreferrer')
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        if (dialogRef.current?.open) {
          dialogRef.current.close()
        } else {
          onCloseRef.current()
        }
        return
      }
      if (event.key === 'Enter' && !event.isComposing) {
        const url = extractSafeZentaoHref(event.target)
        if (!url) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        window.open(url, '_blank', 'noopener,noreferrer')
      }
    }

    doc.addEventListener('click', handleClick)
    doc.addEventListener('keydown', handleKeyDown)
    frameCleanupRef.current = () => {
      doc.removeEventListener('click', handleClick)
      doc.removeEventListener('keydown', handleKeyDown)
      if (attachedFrameDocRef.current === doc) {
        attachedFrameDocRef.current = null
      }
    }
  }, [])

  const bugTitle = bug ? (bug.title.trim() || '(无标题)') : ''

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={bug ? titleId : undefined}
      aria-label={bug ? undefined : '禅道 Bug 详情'}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto h-[min(86vh,900px)] max-h-none w-[min(980px,calc(100vw-2.5rem))] max-w-none flex-col overflow-hidden rounded-xl border border-black/10 bg-white p-0 text-[var(--text-strong)] shadow-[var(--card-shadow-strong)] backdrop:bg-black/30 open:flex"
    >
      {bug ? (
        <>
          <div className="@container scrollbar-thin max-h-[30%] shrink-0 overflow-y-auto overscroll-contain border-b border-black/8 bg-[var(--surface-muted)]/75 px-5 py-3">
            <div className="flex items-start gap-3">
              <h1
                id={titleId}
                ref={headingRef}
                tabIndex={-1}
                className="min-w-0 flex-1 pt-[3px] text-[14.5px] font-semibold leading-[22px] tracking-[-0.005em] text-[var(--text-strong)] [overflow-wrap:anywhere] outline-none select-text focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-muted)]"
              >
                <span className="mr-2 inline-flex shrink-0 items-center rounded border border-black/8 bg-white px-1.5 py-[1px] align-[0.06em] font-mono text-[11.5px] font-medium leading-[17px] text-[var(--muted)] shadow-[0_1px_1px_rgba(15,15,15,0.03)] [font-variant-numeric:tabular-nums]">
                  #{bug.id}
                </span>
                {bugTitle}
              </h1>

              <div className="flex shrink-0 items-center gap-1">
                <a
                  href={bug.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="在新标签页打开禅道原页面"
                  className="group inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-black/8 bg-white px-2 text-[12px] font-medium text-[var(--text)] shadow-[0_1px_1px_rgba(15,15,15,0.03)] transition-[background-color,border-color,color,transform] duration-150 hover:border-black/14 hover:bg-[var(--surface-muted)] hover:text-[var(--text-strong)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                >
                  <span className="hidden whitespace-nowrap @[280px]:inline">原页面</span>
                  <span className="sr-only">
                    <span className="@[280px]:hidden">原页面</span>
                    （新标签页打开 Bug #{bug.id}）
                  </span>
                  <ExternalLink className="size-3.5 text-[var(--muted)] transition-colors group-hover:text-[var(--text-strong)]" aria-hidden="true" />
                </a>
                <form method="dialog" className="flex shrink-0 items-center">
                  <button
                    type="submit"
                    aria-label="关闭 Bug 详情"
                    title="关闭详情 (Esc)"
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 hover:bg-black/[0.06] hover:text-[var(--text-strong)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>
          </div>

          <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
            {isLoading ? (
              <div
                role="status"
                aria-live="polite"
                className="flex h-full items-center justify-center p-4"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-black/6 bg-[var(--surface-muted)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--muted)]">
                  <RefreshCw className="size-3.5 animate-spin text-[var(--muted)] motion-reduce:animate-none" aria-hidden="true" />
                  <span>正在加载 Bug 详情…</span>
                </div>
              </div>
            ) : error ? (
              <div className="scrollbar-thin h-full overflow-y-auto overscroll-contain p-4">
                <div
                  role="alert"
                  className="flex max-w-2xl flex-wrap items-start justify-between gap-3 rounded-lg border border-red-200/80 bg-red-50/75 px-3.5 py-3 text-[13px] leading-[1.55] text-red-900"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <AlertCircle className="mt-[2px] size-4 shrink-0 text-red-600" aria-hidden="true" />
                    <div className="min-w-0 [overflow-wrap:anywhere]">{error}</div>
                  </div>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-red-200/90 bg-white px-2.5 text-[12px] font-medium text-red-700 shadow-[0_1px_1px_rgba(15,15,15,0.03)] transition-[background-color,border-color,transform] duration-150 hover:border-red-300 hover:bg-red-50 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  >
                    <RefreshCw className="size-3" aria-hidden="true" />
                    <span>重试</span>
                  </button>
                </div>
              </div>
            ) : srcDoc !== null ? (
              <iframe
                key={iframeKey ?? undefined}
                title={`Bug #${bug.id} ${bugTitle}`}
                sandbox="allow-same-origin"
                srcDoc={srcDoc}
                onLoad={(event) => {
                  attachFrameDocument(event.currentTarget)
                }}
                className="absolute inset-0 block h-full w-full border-0 bg-white"
              />
            ) : null}
          </div>
        </>
      ) : null}
    </dialog>
  )
}

function extractSafeZentaoHref(target: EventTarget | null): string | null {
  if (!target || typeof target !== 'object') {
    return null
  }
  type AnchorLike = {
    getAttribute?: (name: string) => string | null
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
  return parseSafeHttpUrl(anchor.getAttribute('data-safe-href') ?? '')
}

function parseSafeHttpUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  try {
    const url = new URL(trimmed)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
