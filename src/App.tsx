import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import clsx from 'clsx'
import {
  ChevronDown,
  FolderPlus,
  LayoutPanelLeft,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import {
  getOpenTabs,
  removeBrowserTab,
  subscribeToTabChanges,
  type BrowserTab,
} from './lib/chrome-tabs'
import { createBookmarkFromDraft, createBookmarkFromTab, loadState, saveState } from './lib/persistence'
import type { BookmarkDraft, DropTarget, Group, Space, WorkspaceState } from './types'

function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>([])
  const [activeDragTab, setActiveDragTab] = useState<BrowserTab | null>(null)
  const [dragTarget, setDragTarget] = useState<DropTarget | null>(null)
  const [spaceComposerOpen, setSpaceComposerOpen] = useState(false)
  const [groupComposerOpen, setGroupComposerOpen] = useState(false)
  const [bookmarkComposerGroupId, setBookmarkComposerGroupId] = useState<string | null>(null)
  const [isReady, setIsReady] = useState(false)
  const hasLoadedRef = useRef(false)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  )

  useEffect(() => {
    let isMounted = true

    const bootstrap = async () => {
      const [savedState, liveTabs] = await Promise.all([loadState(), getOpenTabs()])

      if (!isMounted) {
        return
      }

      setWorkspace(savedState)
      setBrowserTabs(liveTabs)
      hasLoadedRef.current = true
      setIsReady(true)
    }

    void bootstrap()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!workspace || !hasLoadedRef.current) {
      return
    }

    void saveState(workspace)
  }, [workspace])

  useEffect(() => {
    const refreshTabs = async () => {
      const tabs = await getOpenTabs()
      setBrowserTabs(tabs)
    }

    void refreshTabs()

    const unsubscribe = subscribeToTabChanges(() => {
      void refreshTabs()
    })

    window.addEventListener('focus', refreshTabs)

    return () => {
      unsubscribe()
      window.removeEventListener('focus', refreshTabs)
    }
  }, [])

  const activeSpace = useMemo(() => {
    if (!workspace) {
      return null
    }

    return (
      workspace.spaces.find((space) => space.id === workspace.activeSpaceId) ??
      workspace.spaces[0] ??
      null
    )
  }, [workspace])

  const browserTabCount = browserTabs.length

  const onDragStart = (event: DragStartEvent) => {
    const tab = event.active.data.current?.tab as BrowserTab | undefined
    setActiveDragTab(tab ?? null)
  }

  const onDragOver = (event: DragOverEvent) => {
    if (!activeSpace || !activeDragTab) {
      setDragTarget(null)
      return
    }

    setDragTarget(resolveDropTarget(activeSpace, event.over?.data.current))
  }

  const onDragEnd = async (event: DragEndEvent) => {
    if (!workspace || !activeSpace || !activeDragTab) {
      setActiveDragTab(null)
      setDragTarget(null)
      return
    }

    const target = resolveDropTarget(activeSpace, event.over?.data.current)

    if (target) {
      const bookmark = createBookmarkFromTab(activeDragTab)
      const nextState = insertBookmark(workspace, activeSpace.id, target.groupId, target.index, bookmark)
      setWorkspace(nextState)

      try {
        await removeBrowserTab(activeDragTab.id)
      } finally {
        const tabs = await getOpenTabs()
        setBrowserTabs(tabs)
      }
    }

    setActiveDragTab(null)
    setDragTarget(null)
  }

  const onDragCancel = () => {
    setActiveDragTab(null)
    setDragTarget(null)
  }

  const handleAddSpace = (name: string) => {
    setWorkspace((current) => {
      if (!current) {
        return current
      }

      const trimmed = name.trim()
      if (!trimmed) {
        return current
      }

      const space: Space = {
        id: crypto.randomUUID(),
        name: trimmed,
        groups: [],
      }

      return {
        ...current,
        activeSpaceId: space.id,
        spaces: [...current.spaces, space],
      }
    })

    setSpaceComposerOpen(false)
  }

  const handleAddGroup = (name: string) => {
    if (!activeSpace) {
      return
    }

    setWorkspace((current) => {
      if (!current) {
        return current
      }

      const trimmed = name.trim()
      if (!trimmed) {
        return current
      }

      return {
        ...current,
        spaces: current.spaces.map((space) =>
          space.id === activeSpace.id
            ? {
                ...space,
                groups: [
                  ...space.groups,
                  {
                    id: crypto.randomUUID(),
                    name: trimmed,
                    collapsed: false,
                    items: [],
                  },
                ],
              }
            : space,
        ),
      }
    })

    setGroupComposerOpen(false)
  }

  const handleAddBookmark = (groupId: string, draft: BookmarkDraft) => {
    if (!activeSpace) {
      return
    }

    try {
      const bookmark = createBookmarkFromDraft(draft)
      setWorkspace((current) => {
        if (!current) {
          return current
        }

        return insertBookmark(current, activeSpace.id, groupId, Number.MAX_SAFE_INTEGER, bookmark)
      })
      setBookmarkComposerGroupId(null)
    } catch {
      return
    }
  }

  const handleRemoveBookmark = (groupId: string, bookmarkId: string) => {
    setWorkspace((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        spaces: current.spaces.map((space) =>
          space.id === current.activeSpaceId
            ? {
                ...space,
                groups: space.groups.map((group) =>
                  group.id === groupId
                    ? {
                        ...group,
                        items: group.items.filter((item) => item.id !== bookmarkId),
                      }
                    : group,
                ),
              }
            : space,
        ),
      }
    })
  }

  const toggleGroup = (groupId: string) => {
    setWorkspace((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        spaces: current.spaces.map((space) =>
          space.id === current.activeSpaceId
            ? {
                ...space,
                groups: space.groups.map((group) =>
                  group.id === groupId ? { ...group, collapsed: !group.collapsed } : group,
                ),
              }
            : space,
        ),
      }
    })
  }

  const refreshOpenTabs = async () => {
    const tabs = await getOpenTabs()
    setBrowserTabs(tabs)
  }

  if (!isReady || !workspace || !activeSpace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--canvas)] px-6">
        <div className="flex items-center gap-3 rounded-md bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)] shadow-[var(--card-shadow)]">
          <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" />
          正在载入工作台
        </div>
      </div>
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--surface)] focus:px-3 focus:py-2 focus:text-sm"
      >
        跳到内容
      </a>

      <div className="h-screen overflow-hidden bg-[var(--canvas)] text-[var(--text)]">
        <div className="grid h-screen min-w-[960px] grid-cols-[216px_minmax(0,1fr)_292px] overflow-hidden">
          <aside className="flex h-screen min-h-0 flex-col overflow-hidden border-r border-black/6 bg-[var(--sidebar)]">
            <div className="shrink-0 flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">mytab</p>
                <h1 className="mt-0.5 text-[18px] font-semibold tracking-[-0.012em] text-[var(--text-strong)] [text-wrap:balance]">
                  空间列表
                </h1>
              </div>
              <IconButton ariaLabel="新建空间" onClick={() => setSpaceComposerOpen(true)}>
                <Plus className="size-4" />
              </IconButton>
            </div>

            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
              <div className="space-y-1">
                {workspace.spaces.map((space) => (
                  <button
                    key={space.id}
                    type="button"
                    onClick={() =>
                      setWorkspace((current) =>
                        current ? { ...current, activeSpaceId: space.id } : current,
                      )
                    }
                    className={clsx(
                      'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-[background-color,color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                      workspace.activeSpaceId === space.id
                        ? 'bg-[var(--surface)] text-[var(--text-strong)] shadow-[var(--card-shadow)]'
                        : 'text-[var(--muted)] [@media(hover:hover)]:hover:bg-white/70 [@media(hover:hover)]:hover:text-[var(--text-strong)]',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium">{space.name}</div>
                      <div className="mt-0.5 text-xs text-[var(--muted)]">
                        {space.groups.length} 组 · {countBookmarks(space)} 个标签
                      </div>
                    </div>
                    <div className="rounded-full bg-black/4 px-2 py-0.5 text-[11px] [font-variant-numeric:tabular-nums]">
                      {countBookmarks(space)}
                    </div>
                  </button>
                ))}
              </div>

              {spaceComposerOpen ? (
                <div className="mt-3">
                  <NameComposer
                    autoFocus
                    placeholder="输入空间名称"
                    submitLabel="创建"
                    onCancel={() => setSpaceComposerOpen(false)}
                    onSubmit={handleAddSpace}
                  />
                </div>
              ) : null}
            </div>

            <div className="shrink-0 border-t border-black/6 px-4 py-3 text-xs text-[var(--muted)]">
              个人高频标签收纳
            </div>
          </aside>

          <main id="main-content" className="h-screen min-h-0 overflow-hidden bg-[var(--surface)]">
            <div className="flex h-full min-h-0 flex-col overflow-hidden">
              <header className="shrink-0 border-b border-black/6 px-5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                      <LayoutPanelLeft className="size-3.5" />
                      当前空间
                    </div>
                    <div className="mt-1.5 flex items-center gap-2.5">
                      <h2 className="truncate text-[22px] font-semibold tracking-[-0.012em] text-[var(--text-strong)] [text-wrap:balance]">
                        {activeSpace.name}
                      </h2>
                      <div className="rounded-full bg-[var(--panel)] px-2.5 py-0.5 text-xs text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                        {activeSpace.groups.length} 组 / {countBookmarks(activeSpace)} 个标签
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGroupComposerOpen((value) => !value)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--panel)] px-3 text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] transition-[background-color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--surface-muted)]"
                    >
                      <FolderPlus className="size-3.5" />
                      新建分组
                    </button>
                  </div>
                </div>

                {groupComposerOpen ? (
                  <div className="mt-3 max-w-sm">
                    <NameComposer
                      autoFocus
                      placeholder="例如：设计调研"
                      submitLabel="添加分组"
                      onCancel={() => setGroupComposerOpen(false)}
                      onSubmit={handleAddGroup}
                    />
                  </div>
                ) : null}
              </header>

              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">
                {activeSpace.groups.length === 0 ? (
                  <div className="flex min-h-[260px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] px-5">
                    <div className="max-w-sm text-center">
                      <Sparkles className="mx-auto size-5 text-[var(--accent)]" />
                      <p className="mt-3 text-sm text-[var(--text-strong)]">先建一个分组，再把右侧标签拖进来</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">保持整理路径尽量短，收纳动作才会持续发生。</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activeSpace.groups.map((group) => (
                      <GroupSection
                        key={group.id}
                        group={group}
                        isAddingBookmark={bookmarkComposerGroupId === group.id}
                        previewTab={dragTarget?.groupId === group.id ? activeDragTab : null}
                        previewIndex={dragTarget?.groupId === group.id ? dragTarget.index : null}
                        onAddBookmark={() => setBookmarkComposerGroupId(group.id)}
                        onCancelBookmark={() => setBookmarkComposerGroupId(null)}
                        onCreateBookmark={(draft) => handleAddBookmark(group.id, draft)}
                        onToggle={() => toggleGroup(group.id)}
                        onRemoveBookmark={(bookmarkId) => handleRemoveBookmark(group.id, bookmarkId)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </main>

          <aside className="flex h-screen min-h-0 flex-col overflow-hidden border-l border-black/6 bg-[var(--sidebar)]">
            <div className="shrink-0 flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">浏览器会话</p>
                <h2 className="mt-0.5 text-[18px] font-semibold tracking-[-0.012em] text-[var(--text-strong)]">
                  当前标签
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <div className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-[var(--muted)] shadow-[var(--card-shadow)] [font-variant-numeric:tabular-nums]">
                  {browserTabCount}
                </div>
                <IconButton ariaLabel="刷新当前标签" onClick={() => void refreshOpenTabs()}>
                  <RefreshCw className="size-4" />
                </IconButton>
              </div>
            </div>

            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-3 pb-4">
              {browserTabs.length === 0 ? (
                <div className="flex h-full min-h-[200px] items-center justify-center rounded-md border border-dashed border-black/10 bg-white/60 px-5 text-center text-sm text-[var(--muted)]">
                  当前窗口没有可收纳的网页标签
                </div>
              ) : (
                <div className="space-y-1.5">
                  {browserTabs.map((tab) => (
                    <BrowserTabCard key={tab.id} tab={tab} />
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {activeDragTab ? <DragPreviewCard tab={activeDragTab} /> : null}
      </DragOverlay>
    </DndContext>
  )
}

type GroupSectionProps = {
  group: Group
  isAddingBookmark: boolean
  previewTab: BrowserTab | null
  previewIndex: number | null
  onAddBookmark: () => void
  onCancelBookmark: () => void
  onCreateBookmark: (draft: BookmarkDraft) => void
  onToggle: () => void
  onRemoveBookmark: (bookmarkId: string) => void
}

function GroupSection({
  group,
  isAddingBookmark,
  previewTab,
  previewIndex,
  onAddBookmark,
  onCancelBookmark,
  onCreateBookmark,
  onToggle,
  onRemoveBookmark,
}: GroupSectionProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `group:${group.id}`,
    data: {
      type: 'group-target',
      groupId: group.id,
    },
  })

  const previewItems =
    previewTab && previewIndex !== null ? withPreviewCard(group, previewTab, previewIndex) : group.items

  return (
    <section className="border-b border-black/6 pb-4 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1 text-left text-[var(--text-strong)] transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:text-black"
        >
          <ChevronDown
            className={clsx(
              'size-4 text-[var(--muted)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
              group.collapsed ? '-rotate-90' : 'rotate-0',
            )}
          />
          <span className="text-[14px] font-semibold tracking-[-0.012em]">{group.name}</span>
          <span className="rounded-full bg-[var(--panel)] px-2 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
            {group.items.length}
          </span>
        </button>

        <button
          type="button"
          onClick={onAddBookmark}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
        >
          <Plus className="size-3.5" />
          新增标签
        </button>
      </div>

      <div
        className={clsx(
          'grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
          group.collapsed ? 'grid-rows-[0fr] opacity-60' : 'mt-3 grid-rows-[1fr] opacity-100',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          {isAddingBookmark ? (
            <div className="mb-3 max-w-xl">
              <BookmarkComposer onCancel={onCancelBookmark} onSubmit={onCreateBookmark} />
            </div>
          ) : null}

          <div
            ref={setNodeRef}
            className={clsx(
              'rounded-md p-1 transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
              isOver ? 'bg-[var(--panel)] shadow-[inset_0_0_0_1px_rgba(39,118,84,0.14)]' : '',
            )}
          >
            {previewItems.length === 0 ? (
              <div className="flex min-h-[68px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] text-sm text-[var(--muted)]">
                把右侧标签拖到这里
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
                {previewItems.map((item, index) =>
                  item.id === '__preview__' ? (
                    <PreviewBookmarkCard key={`${group.id}-preview-${index}`} bookmark={item} />
                  ) : (
                    <BookmarkDropTargetCard
                      key={item.id}
                      bookmark={item}
                      groupId={group.id}
                      index={index}
                      onRemove={() => onRemoveBookmark(item.id)}
                    />
                  ),
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

type BrowserTabCardProps = {
  tab: BrowserTab
}

function BrowserTabCard({ tab }: BrowserTabCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `tab:${tab.id}`,
    data: { tab },
  })

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${isDragging ? 1.01 : 1})`,
      }
    : undefined

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={style}
      className={clsx(
        'flex w-full min-h-[60px] items-start gap-2.5 rounded-md bg-white px-2.5 py-2.5 text-left shadow-[var(--card-shadow)] transition-[transform,box-shadow,opacity,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 active:scale-[0.95] touch-manipulation',
        isDragging
          ? 'cursor-grabbing opacity-70 shadow-[var(--card-shadow-strong)]'
          : 'cursor-grab [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-[var(--card-shadow-strong)]',
      )}
      {...listeners}
      {...attributes}
    >
      <SiteIcon src={tab.favIconUrl} label={tab.title} />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-[13px] font-medium leading-5 text-[var(--text-strong)]">{tab.title}</div>
        <div className="mt-1 truncate text-xs text-[var(--muted)]">{formatDomain(tab.url)}</div>
      </div>
    </button>
  )
}

function DragPreviewCard({ tab }: BrowserTabCardProps) {
  return (
    <div className="flex min-h-[60px] w-[272px] items-start gap-2.5 rounded-md bg-white px-2.5 py-2.5 text-left shadow-[var(--card-shadow-strong)]">
      <SiteIcon src={tab.favIconUrl} label={tab.title} />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-[13px] font-medium leading-5 text-[var(--text-strong)]">{tab.title}</div>
        <div className="mt-1 truncate text-xs text-[var(--muted)]">{formatDomain(tab.url)}</div>
      </div>
    </div>
  )
}

type BookmarkDropTargetCardProps = {
  bookmark: Group['items'][number]
  groupId: string
  index: number
  onRemove: () => void
}

function BookmarkDropTargetCard({ bookmark, groupId, index, onRemove }: BookmarkDropTargetCardProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `bookmark:${bookmark.id}`,
    data: {
      type: 'bookmark-target',
      groupId,
      index,
    },
  })

  return (
    <div
      ref={setNodeRef}
      className={clsx(
        'group relative transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
        isOver ? 'scale-[1.02]' : '',
      )}
    >
      <a
        href={bookmark.url}
        title={bookmark.name}
        className="flex min-h-[54px] items-center gap-2.5 rounded-md bg-white px-2.5 py-2 pr-8 text-left shadow-[var(--card-shadow)] outline outline-1 outline-black/6 transition-[transform,box-shadow,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-[var(--card-shadow-strong)]"
      >
        <SiteIcon src={bookmark.icon} label={bookmark.name} />
        <span className="line-clamp-2 min-w-0 text-[13px] font-medium leading-5 text-[var(--text-strong)]">
          {bookmark.name}
        </span>
      </a>

      <button
        type="button"
        aria-label={`删除 ${bookmark.name}`}
        onClick={onRemove}
        className="absolute right-1.5 top-1.5 inline-flex size-6 items-center justify-center rounded-md bg-[var(--surface)]/96 text-[var(--muted)] opacity-0 shadow-[var(--card-shadow)] transition-[opacity,transform,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 group-hover:opacity-100 [@media(hover:hover)]:hover:text-[var(--text-strong)]"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

function PreviewBookmarkCard({ bookmark }: { bookmark: Group['items'][number] }) {
  return (
    <div className="min-h-[54px] rounded-md border border-dashed border-[var(--accent)]/35 bg-[var(--accent-soft)] p-1.5 shadow-[inset_0_0_0_1px_rgba(39,118,84,0.08)] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="flex h-full items-center gap-2.5 rounded-[5px] bg-white/72 px-2 text-left">
        <SiteIcon src={bookmark.icon} label={bookmark.name} />
        <span className="line-clamp-2 min-w-0 text-[13px] font-medium leading-5 text-[var(--text-strong)]">
          {bookmark.name}
        </span>
      </div>
    </div>
  )
}

type ComposerProps = {
  autoFocus?: boolean
  onCancel: () => void
  onSubmit: (value: string) => void
  placeholder: string
  submitLabel: string
}

function NameComposer({ autoFocus = false, onCancel, onSubmit, placeholder, submitLabel }: ComposerProps) {
  const [value, setValue] = useState('')

  return (
    <form
      className="rounded-md bg-white p-2.5 shadow-[var(--card-shadow)]"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(value)
      }}
    >
      <input
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none ring-0 placeholder:text-[var(--muted)] focus-visible:shadow-[inset_0_0_0_1px_rgba(39,118,84,0.22)]"
      />
      <div className="mt-2.5 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
        >
          取消
        </button>
        <button
          type="submit"
          className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[transform,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:brightness-[1.03]"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

function BookmarkComposer({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void
  onSubmit: (draft: BookmarkDraft) => void
}) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')

  return (
    <form
      className="rounded-md bg-white p-2.5 shadow-[var(--card-shadow)]"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({ name, url })
      }}
    >
      <div className="grid grid-cols-[1fr_1.2fr] gap-2">
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="名称"
          className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:shadow-[inset_0_0_0_1px_rgba(39,118,84,0.22)]"
        />
        <input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com"
          className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:shadow-[inset_0_0_0_1px_rgba(39,118,84,0.22)]"
        />
      </div>
      <div className="mt-2.5 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
        >
          取消
        </button>
        <button
          type="submit"
          className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[transform,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:brightness-[1.03]"
        >
          添加
        </button>
      </div>
    </form>
  )
}

function SiteIcon({ src, label }: { src?: string; label: string }) {
  const fallback = label.trim().charAt(0).toUpperCase() || '•'

  if (!src) {
    return (
      <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[var(--panel)] text-xs font-semibold text-[var(--text-strong)] outline outline-1 outline-black/6">
        {fallback}
      </div>
    )
  }

  return (
    <img
      src={src}
      alt=""
      width={32}
      height={32}
      className="size-8 shrink-0 rounded-md bg-[var(--panel)] object-cover p-1.5 outline outline-1 outline-black/6"
      loading="lazy"
    />
  )
}

function IconButton({
  ariaLabel,
  children,
  onClick,
}: {
  ariaLabel: string
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-md bg-white text-[var(--muted)] shadow-[var(--card-shadow)] transition-[background-color,color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:text-[var(--text-strong)] [@media(hover:hover)]:hover:shadow-[var(--card-shadow-strong)]"
    >
      {children}
    </button>
  )
}

function resolveDropTarget(
  activeSpace: Space,
  data: Record<string, unknown> | undefined,
): DropTarget | null {
  if (!data) {
    return null
  }

  if (data.type === 'bookmark-target') {
    return {
      groupId: String(data.groupId),
      index: Number(data.index),
    }
  }

  if (data.type === 'group-target') {
    const groupId = String(data.groupId)
    const group = activeSpace.groups.find((entry) => entry.id === groupId)

    return {
      groupId,
      index: group?.items.length ?? 0,
    }
  }

  return null
}

function insertBookmark(
  workspace: WorkspaceState,
  spaceId: string,
  groupId: string,
  index: number,
  bookmark: Group['items'][number],
): WorkspaceState {
  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => {
      if (space.id !== spaceId) {
        return space
      }

      return {
        ...space,
        groups: space.groups.map((group) => {
          if (group.id !== groupId) {
            return group
          }

          const nextItems = [...group.items]
          const insertionIndex = Math.max(0, Math.min(index, nextItems.length))
          nextItems.splice(insertionIndex, 0, bookmark)

          return {
            ...group,
            collapsed: false,
            items: nextItems,
          }
        }),
      }
    }),
  }
}

function withPreviewCard(group: Group, tab: BrowserTab, previewIndex: number) {
  const previewBookmark = {
    ...createBookmarkFromTab(tab),
    id: '__preview__',
  }

  const nextItems = [...group.items]
  const insertionIndex = Math.max(0, Math.min(previewIndex, nextItems.length))
  nextItems.splice(insertionIndex, 0, previewBookmark)

  return nextItems
}

function countBookmarks(space: Space) {
  return space.groups.reduce((total, group) => total + group.items.length, 0)
}

function formatDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export default App
