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
  Globe,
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
import type { Bookmark, BookmarkDraft, DropTarget, Group, Space, WorkspaceState } from './types'

type ActiveDragItem =
  | {
      type: 'browser-tab'
      tab: BrowserTab
    }
  | {
      type: 'saved-tab'
      bookmark: Bookmark
      groupId: string
      index: number
    }

function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>([])
  const [activeDragItem, setActiveDragItem] = useState<ActiveDragItem | null>(null)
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
    const data = event.active.data.current

    if (data?.type === 'browser-tab') {
      setActiveDragItem({
        type: 'browser-tab',
        tab: data.tab as BrowserTab,
      })
      return
    }

    if (data?.type === 'saved-tab') {
      setActiveDragItem({
        type: 'saved-tab',
        bookmark: data.bookmark as Bookmark,
        groupId: String(data.groupId),
        index: Number(data.index),
      })
      return
    }

    setActiveDragItem(null)
  }

  const onDragOver = (event: DragOverEvent) => {
    if (!activeSpace || !activeDragItem) {
      setDragTarget(null)
      return
    }

    setDragTarget(resolveDropTarget(activeSpace, event.over?.data.current))
  }

  const onDragEnd = async (event: DragEndEvent) => {
    if (!workspace || !activeSpace || !activeDragItem) {
      setActiveDragItem(null)
      setDragTarget(null)
      return
    }

    const target = resolveDropTarget(activeSpace, event.over?.data.current)

    if (target) {
      if (activeDragItem.type === 'browser-tab') {
        const bookmark = createBookmarkFromTab(activeDragItem.tab)
        const nextState = insertBookmark(workspace, activeSpace.id, target.groupId, target.index, bookmark)
        setWorkspace(nextState)

        try {
          await removeBrowserTab(activeDragItem.tab.id)
        } finally {
          const tabs = await getOpenTabs()
          setBrowserTabs(tabs)
        }
      } else {
        setWorkspace((current) => {
          if (!current) {
            return current
          }

          return moveSavedTab(current, activeSpace.id, activeDragItem, target)
        })
      }
    }

    setActiveDragItem(null)
    setDragTarget(null)
  }

  const onDragCancel = () => {
    setActiveDragItem(null)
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
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2.5">
              <h1 className="text-[15px] font-semibold tracking-[-0.012em] text-[var(--text-strong)]">
                空间
              </h1>
              <IconButton ariaLabel="新建空间" onClick={() => setSpaceComposerOpen(true)}>
                <Plus className="size-3.5" />
              </IconButton>
            </div>

            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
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
          </aside>

          <main id="main-content" className="h-screen min-h-0 overflow-hidden bg-[var(--surface)]">
            <div className="flex h-full min-h-0 flex-col overflow-hidden">
              <header className="shrink-0 border-b border-black/6 px-4 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <h2 className="truncate text-[20px] font-semibold tracking-[-0.012em] text-[var(--text-strong)] [text-wrap:balance]">
                      {activeSpace.name}
                    </h2>
                    <div className="rounded-full bg-[var(--panel)] px-2 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                      {activeSpace.groups.length} 组 / {countBookmarks(activeSpace)} 个标签
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGroupComposerOpen((value) => !value)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--panel)] px-2.5 text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] transition-[background-color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--surface-muted)]"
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

              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-3">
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
                        activeDragItem={activeDragItem}
                        dragTarget={dragTarget}
                        isAddingBookmark={bookmarkComposerGroupId === group.id}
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
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2.5">
              <h2 className="text-[15px] font-semibold tracking-[-0.012em] text-[var(--text-strong)]">
                当前标签
              </h2>
              <div className="flex items-center gap-2">
                <div className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-[var(--muted)] shadow-[var(--card-shadow)] [font-variant-numeric:tabular-nums]">
                  {browserTabCount}
                </div>
                <IconButton ariaLabel="刷新当前标签" onClick={() => void refreshOpenTabs()}>
                  <RefreshCw className="size-4" />
                </IconButton>
              </div>
            </div>

            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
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
        {activeDragItem ? (
          activeDragItem.type === 'browser-tab' ? (
            <DragPreviewCard tab={activeDragItem.tab} />
          ) : (
            <SavedTabDragPreviewCard bookmark={activeDragItem.bookmark} />
          )
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

type GroupSectionProps = {
  group: Group
  activeDragItem: ActiveDragItem | null
  dragTarget: DropTarget | null
  isAddingBookmark: boolean
  onAddBookmark: () => void
  onCancelBookmark: () => void
  onCreateBookmark: (draft: BookmarkDraft) => void
  onToggle: () => void
  onRemoveBookmark: (bookmarkId: string) => void
}

function GroupSection({
  group,
  activeDragItem,
  dragTarget,
  isAddingBookmark,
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

  const previewItems = buildPreviewItems(group, activeDragItem, dragTarget)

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
    data: { type: 'browser-tab', tab },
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
        'flex w-full min-h-[46px] items-center gap-2 rounded-md bg-white px-2 py-1.5 text-left shadow-[var(--card-shadow)] transition-[background-color,box-shadow,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 active:scale-[0.95] touch-manipulation',
        isDragging
          ? 'cursor-grabbing opacity-70 shadow-[var(--card-shadow-strong)]'
          : 'cursor-grab [@media(hover:hover)]:hover:bg-[var(--surface-muted)]',
      )}
      {...listeners}
      {...attributes}
    >
      <SiteIcon src={tab.favIconUrl} label={tab.title} />
      <div className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-[var(--text-strong)]">
        {tab.title}
      </div>
    </button>
  )
}

function DragPreviewCard({ tab }: BrowserTabCardProps) {
  return (
    <div className="flex min-h-[46px] w-[272px] items-center gap-2 rounded-md bg-white px-2 py-1.5 text-left shadow-[var(--card-shadow-strong)]">
      <SiteIcon src={tab.favIconUrl} label={tab.title} />
      <div className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-[var(--text-strong)]">{tab.title}</div>
    </div>
  )
}

function SavedTabDragPreviewCard({ bookmark }: { bookmark: Bookmark }) {
  return (
    <div className="flex min-h-[46px] w-[272px] items-center gap-2 rounded-md bg-white px-2 py-1.5 text-left shadow-[var(--card-shadow-strong)]">
      <SiteIcon src={bookmark.icon} label={bookmark.name} />
      <div className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-[var(--text-strong)]">
        {bookmark.name}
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
  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: `bookmark:${bookmark.id}`,
    data: {
      type: 'bookmark-target',
      groupId,
      index,
    },
  })

  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `saved-tab:${bookmark.id}`,
    data: {
      type: 'saved-tab',
      bookmark,
      groupId,
      index,
    },
  })

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined

  const setNodeRef = (node: HTMLElement | null) => {
    setDroppableNodeRef(node)
    setDraggableNodeRef(node)
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={clsx(
        'group relative transition-opacity duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
        isOver ? 'opacity-80' : '',
        isDragging ? 'opacity-35' : '',
      )}
      {...listeners}
      {...attributes}
    >
      <a
        href={bookmark.url}
        title={bookmark.name}
        className="flex min-h-[46px] items-center gap-2 rounded-md bg-white px-2 py-1.5 pr-7 text-left shadow-[var(--card-shadow)] outline outline-1 outline-black/5 transition-[box-shadow,outline-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:shadow-[var(--card-shadow-strong)] [@media(hover:hover)]:hover:outline-black/8"
      >
        <SiteIcon src={bookmark.icon} label={bookmark.name} />
        <span className="min-w-0 truncate text-[13px] font-medium leading-5 text-[var(--text-strong)]">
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
    <div className="min-h-[46px] rounded-md border border-dashed border-[var(--accent)]/35 bg-[var(--accent-soft)] p-1 shadow-[inset_0_0_0_1px_rgba(39,118,84,0.08)] transition-opacity duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="flex h-full items-center gap-2 rounded-[5px] bg-white/72 px-2 text-left">
        <SiteIcon src={bookmark.icon} label={bookmark.name} />
        <span className="min-w-0 truncate text-[13px] font-medium leading-5 text-[var(--text-strong)]">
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
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (!src || failedSrc === src) {
    return (
      <div
        className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[var(--panel)] text-[var(--muted)] outline outline-1 outline-black/6"
        aria-label={label}
      >
        <Globe className="size-3.5" />
      </div>
    )
  }

  return (
    <img
      src={src}
      alt=""
      width={28}
      height={28}
      className="size-7 shrink-0 rounded-md bg-[var(--panel)] object-cover p-1 outline outline-1 outline-black/6"
      loading="lazy"
      onError={() => setFailedSrc(src)}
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

function buildPreviewItems(
  group: Group,
  activeDragItem: ActiveDragItem | null,
  dragTarget: DropTarget | null,
) {
  if (!activeDragItem || !dragTarget) {
    return group.items
  }

  if (activeDragItem.type === 'browser-tab') {
    if (dragTarget.groupId !== group.id) {
      return group.items
    }

    return insertPreviewItem(group.items, createBookmarkFromTab(activeDragItem.tab), dragTarget.index)
  }

  const nextItems =
    group.id === activeDragItem.groupId
      ? group.items.filter((item) => item.id !== activeDragItem.bookmark.id)
      : group.items

  if (dragTarget.groupId !== group.id) {
    return nextItems
  }

  return insertPreviewItem(nextItems, activeDragItem.bookmark, getAdjustedDropIndex(activeDragItem, dragTarget))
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

function getAdjustedDropIndex(activeDragItem: ActiveDragItem, target: DropTarget) {
  if (
    activeDragItem.type === 'saved-tab' &&
    activeDragItem.groupId === target.groupId &&
    activeDragItem.index < target.index
  ) {
    return target.index - 1
  }

  return target.index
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

function moveSavedTab(
  workspace: WorkspaceState,
  spaceId: string,
  activeDragItem: Extract<ActiveDragItem, { type: 'saved-tab' }>,
  target: DropTarget,
) {
  const sourceSpace = workspace.spaces.find((space) => space.id === spaceId)
  const sourceGroup = sourceSpace?.groups.find((group) => group.id === activeDragItem.groupId)
  const sourceItem = sourceGroup?.items.find((item) => item.id === activeDragItem.bookmark.id)

  if (!sourceItem) {
    return workspace
  }

  const insertionIndex = Math.max(0, getAdjustedDropIndex(activeDragItem, target))

  if (activeDragItem.groupId === target.groupId && insertionIndex === activeDragItem.index) {
    return workspace
  }

  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => {
      if (space.id !== spaceId) {
        return space
      }

      const groupsWithoutSource = space.groups.map((group) =>
        group.id === activeDragItem.groupId
          ? {
              ...group,
              items: group.items.filter((item) => item.id !== activeDragItem.bookmark.id),
            }
          : group,
      )

      return {
        ...space,
        groups: groupsWithoutSource.map((group) => {
          if (group.id !== target.groupId) {
            return group
          }

          const nextItems = [...group.items]
          nextItems.splice(Math.min(insertionIndex, nextItems.length), 0, sourceItem)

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

function insertPreviewItem(items: Group['items'], bookmark: Bookmark, index: number) {
  const previewBookmark = {
    ...bookmark,
    id: '__preview__',
  }

  const nextItems = [...items]
  const insertionIndex = Math.max(0, Math.min(index, nextItems.length))
  nextItems.splice(insertionIndex, 0, previewBookmark)

  return nextItems
}

function countBookmarks(space: Space) {
  return space.groups.reduce((total, group) => total + group.items.length, 0)
}

export default App
