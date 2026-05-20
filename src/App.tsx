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
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  SaveAll,
  Sparkles,
  Trash2,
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
import type {
  Bookmark,
  BookmarkDraft,
  DropTarget,
  Group,
  Space,
  SpaceDropTarget,
  WorkspaceState,
} from './types'

type ActiveDragItem =
  | {
      type: 'space'
      space: Space
      index: number
    }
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

type WorkspaceDialog =
  | { type: 'create-space' }
  | { type: 'rename-space'; spaceId: string }
  | { type: 'create-group' }
  | { type: 'create-bookmark'; groupId: string }
  | { type: 'delete-space'; spaceId: string }

function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>([])
  const [activeDragItem, setActiveDragItem] = useState<ActiveDragItem | null>(null)
  const [dragTarget, setDragTarget] = useState<DropTarget | null>(null)
  const [spaceMenuOpenId, setSpaceMenuOpenId] = useState<string | null>(null)
  const [workspaceDialog, setWorkspaceDialog] = useState<WorkspaceDialog | null>(null)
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

  useEffect(() => {
    if (!spaceMenuOpenId) {
      return
    }

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) {
        return
      }

      if (target.closest(`[data-space-menu-root="${spaceMenuOpenId}"]`)) {
        return
      }

      setSpaceMenuOpenId(null)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return
      }

      setSpaceMenuOpenId(null)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [spaceMenuOpenId])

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

    if (data?.type === 'space') {
      setActiveDragItem({
        type: 'space',
        space: data.space as Space,
        index: Number(data.index),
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
    if (!activeDragItem) {
      setDragTarget(null)
      return
    }

    if (activeDragItem.type === 'space' || !activeSpace) {
      setDragTarget(null)
      return
    }

    setDragTarget(resolveDropTarget(activeSpace, event.over?.data.current))
  }

  const onDragEnd = async (event: DragEndEvent) => {
    if (!workspace || !activeDragItem) {
      setActiveDragItem(null)
      setDragTarget(null)
      return
    }

    if (activeDragItem.type === 'space') {
      const target = resolveSpaceDropTarget(workspace, event.over?.data.current)

      if (target) {
        setWorkspace((current) => {
          if (!current) {
            return current
          }

          return moveSpace(current, activeDragItem, target)
        })
      }

      setActiveDragItem(null)
      setDragTarget(null)
      return
    }

    if (!activeSpace) {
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

    setWorkspaceDialog(null)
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

    setWorkspaceDialog(null)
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
      setWorkspaceDialog(null)
    } catch {
      return
    }
  }

  const handleSaveCurrentTabs = async () => {
    if (!workspace || !activeSpace || browserTabs.length === 0) {
      return
    }

    const tabsToCollect = browserTabs
    const group: Group = {
      id: crypto.randomUUID(),
      name: formatTimestampGroupName(new Date()),
      collapsed: false,
      items: tabsToCollect.map(createBookmarkFromTab),
    }

    setWorkspace((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        spaces: current.spaces.map((space) =>
          space.id === activeSpace.id
            ? {
                ...space,
                groups: [...space.groups, group],
              }
            : space,
        ),
      }
    })

    try {
      await Promise.allSettled(tabsToCollect.map((tab) => removeBrowserTab(tab.id)))
    } finally {
      const tabs = await getOpenTabs()
      setBrowserTabs(tabs)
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

  const handleRenameSpace = (spaceId: string, name: string) => {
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
          space.id === spaceId
            ? {
                ...space,
                name: trimmed,
              }
            : space,
        ),
      }
    })

    setWorkspaceDialog(null)
    setSpaceMenuOpenId(null)
  }

  const handleDeleteSpace = (spaceId: string) => {
    setWorkspace((current) => {
      if (!current || current.spaces.length <= 1) {
        return current
      }

      const currentIndex = current.spaces.findIndex((space) => space.id === spaceId)
      if (currentIndex === -1) {
        return current
      }

      const nextSpaces = current.spaces.filter((space) => space.id !== spaceId)
      const nextActiveSpaceId =
        current.activeSpaceId === spaceId
          ? nextSpaces[Math.max(0, currentIndex - 1)]?.id ?? nextSpaces[0].id
          : current.activeSpaceId

      return {
        ...current,
        activeSpaceId: nextActiveSpaceId,
        spaces: nextSpaces,
      }
    })

    setSpaceMenuOpenId(null)
    setWorkspaceDialog(null)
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
        <div className="grid h-screen min-w-[960px] grid-cols-[1fr_3fr_1fr] overflow-hidden">
          <aside className="flex h-screen min-h-0 flex-col overflow-hidden border-r border-black/6 bg-[var(--sidebar)]">
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2.5">
              <h1 className="text-[15px] font-semibold tracking-[-0.012em] text-[var(--text-strong)]">
                空间
              </h1>
              <IconButton ariaLabel="新建空间" onClick={() => setWorkspaceDialog({ type: 'create-space' })}>
                <Plus className="size-3.5" />
              </IconButton>
            </div>

            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              <div className="space-y-1">
                {workspace.spaces.map((space, index) => (
                  <SpaceCard
                    key={space.id}
                    index={index}
                    isActive={workspace.activeSpaceId === space.id}
                    isDeletingDisabled={workspace.spaces.length <= 1}
                    isMenuOpen={spaceMenuOpenId === space.id}
                    onDelete={() => {
                      setSpaceMenuOpenId(null)
                      setWorkspaceDialog({ type: 'delete-space', spaceId: space.id })
                    }}
                    onOpenMenu={() =>
                      setSpaceMenuOpenId((current) => (current === space.id ? null : space.id))
                    }
                    onSelect={() =>
                      setWorkspace((current) =>
                        current ? { ...current, activeSpaceId: space.id } : current,
                      )
                    }
                    onStartRename={() => {
                      setSpaceMenuOpenId(null)
                      setWorkspaceDialog({ type: 'rename-space', spaceId: space.id })
                    }}
                    space={space}
                  />
                ))}
              </div>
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
                      onClick={() => setWorkspaceDialog({ type: 'create-group' })}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--panel)] px-2.5 text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] transition-[background-color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--surface-muted)]"
                    >
                      <FolderPlus className="size-3.5" />
                      新建分组
                    </button>
                  </div>
                </div>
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
                        onAddBookmark={() => setWorkspaceDialog({ type: 'create-bookmark', groupId: group.id })}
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
                <PlainIconButton
                  ariaLabel="保存当前标签"
                  disabled={browserTabs.length === 0}
                  onClick={() => void handleSaveCurrentTabs()}
                >
                  <SaveAll className="size-4" />
                </PlainIconButton>
                <PlainIconButton ariaLabel="刷新当前标签" onClick={() => void refreshOpenTabs()}>
                  <RefreshCw className="size-4" />
                </PlainIconButton>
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
          ) : activeDragItem.type === 'saved-tab' ? (
            <SavedTabDragPreviewCard bookmark={activeDragItem.bookmark} />
          ) : (
            <SpaceDragPreviewCard space={activeDragItem.space} />
          )
        ) : null}
      </DragOverlay>

      {workspaceDialog ? (
        <WorkspaceDialogModal
          activeSpace={activeSpace}
          dialog={workspaceDialog}
          workspace={workspace}
          onAddBookmark={handleAddBookmark}
          onAddGroup={handleAddGroup}
          onAddSpace={handleAddSpace}
          onClose={() => setWorkspaceDialog(null)}
          onDeleteSpace={handleDeleteSpace}
          onRenameSpace={handleRenameSpace}
        />
      ) : null}
    </DndContext>
  )
}

type GroupSectionProps = {
  group: Group
  activeDragItem: ActiveDragItem | null
  dragTarget: DropTarget | null
  onAddBookmark: () => void
  onToggle: () => void
  onRemoveBookmark: (bookmarkId: string) => void
}

type SpaceCardProps = {
  index: number
  isActive: boolean
  isDeletingDisabled: boolean
  isMenuOpen: boolean
  onDelete: () => void
  onOpenMenu: () => void
  onSelect: () => void
  onStartRename: () => void
  space: Space
}

function SpaceCard({
  index,
  isActive,
  isDeletingDisabled,
  isMenuOpen,
  onDelete,
  onOpenMenu,
  onSelect,
  onStartRename,
  space,
}: SpaceCardProps) {
  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: `space:${space.id}`,
    data: {
      type: 'space-target',
      index,
    },
  })

  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `space-drag:${space.id}`,
    data: {
      type: 'space',
      space,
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
        'group relative rounded-md transition-[opacity,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
        isActive ? 'bg-[var(--surface)] shadow-[var(--card-shadow)]' : '',
        !isActive ? '[@media(hover:hover)]:hover:bg-white/70' : '',
        isOver ? 'bg-white/80 shadow-[var(--card-shadow)]' : '',
        isDragging ? 'opacity-40' : '',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        {...listeners}
        {...attributes}
        className={clsx(
          'flex w-[calc(100%-2rem)] cursor-grab touch-manipulation items-center rounded-md px-2.5 py-2 text-left transition-[background-color,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
          isActive
            ? 'text-[var(--text-strong)]'
            : 'text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--text-strong)]',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{space.name}</div>
        </div>
      </button>

      <div
        data-space-menu-root={space.id}
        className="absolute right-1.5 top-1/2 z-30 flex -translate-y-1/2 items-center gap-1"
      >
        <button
          type="button"
          aria-label={`${space.name} 设置`}
          onClick={(event) => {
            event.stopPropagation()
            onOpenMenu()
          }}
          className={clsx(
            'inline-flex size-6 items-center justify-center rounded-md bg-[var(--surface)]/96 text-[var(--muted)] shadow-[var(--card-shadow)] transition-[opacity,color,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 group-hover:opacity-100 [@media(hover:hover)]:hover:bg-white [@media(hover:hover)]:hover:text-[var(--text-strong)]',
            isMenuOpen ? 'opacity-100' : 'opacity-0',
          )}
        >
          <MoreHorizontal className="size-3.5" />
        </button>

        {isMenuOpen ? (
          <div className="absolute right-0 top-7 z-50 w-[7.25rem] rounded-md bg-white p-1 shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6">
            <MenuAction
              icon={<Pencil className="size-3.5" />}
              label="更改名称"
              onClick={() => onStartRename()}
            />
            <MenuAction
              disabled
              icon={<Globe className="size-3.5" />}
              label="导出空间"
              onClick={() => undefined}
            />
            <MenuAction
              disabled={isDeletingDisabled}
              icon={<Trash2 className="size-3.5" />}
              label="删除空间"
              onClick={() => onDelete()}
            />
          </div>
        ) : null}
      </div>

    </div>
  )
}

function MenuAction({
  disabled = false,
  icon,
  label,
  onClick,
}: {
  disabled?: boolean
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-[background-color,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
        disabled
          ? 'cursor-not-allowed text-[var(--muted)]/55'
          : 'text-[var(--text-strong)] [@media(hover:hover)]:hover:bg-[var(--surface-muted)]',
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

function GroupSection({
  group,
  activeDragItem,
  dragTarget,
  onAddBookmark,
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

function SpaceDragPreviewCard({ space }: { space: Space }) {
  return (
    <div className="w-[208px] rounded-md bg-white shadow-[var(--card-shadow-strong)]">
      <div className="flex items-center rounded-md px-2.5 py-2 text-left text-[var(--text-strong)]">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{space.name}</div>
        </div>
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
        className="flex min-h-[46px] items-center gap-2 rounded-md bg-white px-2 py-1.5 pr-7 text-left shadow-[var(--card-shadow)] outline outline-1 outline-black/5 transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--surface-muted)]"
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
  initialValue?: string
  onCancel: () => void
  onSubmit: (value: string) => void
  placeholder: string
  submitLabel: string
}

type WorkspaceDialogModalProps = {
  activeSpace: Space
  dialog: WorkspaceDialog
  workspace: WorkspaceState
  onAddBookmark: (groupId: string, draft: BookmarkDraft) => void
  onAddGroup: (name: string) => void
  onAddSpace: (name: string) => void
  onClose: () => void
  onDeleteSpace: (spaceId: string) => void
  onRenameSpace: (spaceId: string, name: string) => void
}

function WorkspaceDialogModal({
  activeSpace,
  dialog,
  workspace,
  onAddBookmark,
  onAddGroup,
  onAddSpace,
  onClose,
  onDeleteSpace,
  onRenameSpace,
}: WorkspaceDialogModalProps) {
  const renameSpace = dialog.type === 'rename-space' ? findSpace(workspace, dialog.spaceId) : null
  const deleteSpace = dialog.type === 'delete-space' ? findSpace(workspace, dialog.spaceId) : null
  const bookmarkGroup = dialog.type === 'create-bookmark' ? findGroup(activeSpace, dialog.groupId) : null

  let title = '新建空间'
  let body: ReactNode = null

  if (dialog.type === 'create-space') {
    body = <NameComposer autoFocus placeholder="输入空间名称" submitLabel="创建" onCancel={onClose} onSubmit={onAddSpace} />
  }

  if (dialog.type === 'rename-space' && renameSpace) {
    title = '更改名称'
    body = (
      <NameComposer
        autoFocus
        initialValue={renameSpace.name}
        placeholder="输入空间名称"
        submitLabel="保存"
        onCancel={onClose}
        onSubmit={(name) => onRenameSpace(renameSpace.id, name)}
      />
    )
  }

  if (dialog.type === 'create-group') {
    title = '新建分组'
    body = <NameComposer autoFocus placeholder="例如：设计调研" submitLabel="添加分组" onCancel={onClose} onSubmit={onAddGroup} />
  }

  if (dialog.type === 'create-bookmark' && bookmarkGroup) {
    title = '新增标签'
    body = <BookmarkComposer onCancel={onClose} onSubmit={(draft) => onAddBookmark(bookmarkGroup.id, draft)} />
  }

  if (dialog.type === 'delete-space' && deleteSpace) {
    title = '删除空间'
    body = (
      <div>
        <p className="text-[13px] leading-5 text-[var(--text-strong)]">确定删除「{deleteSpace.name}」吗？</p>
        <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">空间内的分组和标签会一起删除。</p>
        <div className="mt-3 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onDeleteSpace(deleteSpace.id)}
            className="inline-flex min-h-8 items-center rounded-md bg-red-600 px-2.5 text-[13px] font-medium text-white transition-[transform,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:brightness-[1.03]"
          >
            删除
          </button>
        </div>
      </div>
    )
  }

  if (!body) {
    return null
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/18 px-6" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 cursor-default" type="button" aria-label="关闭弹框" onClick={onClose} />
      <div className="relative w-full max-w-[360px] rounded-md bg-white p-3 shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="truncate text-[14px] font-semibold text-[var(--text-strong)]">{title}</h3>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="inline-flex size-7 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
          >
            <X className="size-3.5" />
          </button>
        </div>
        {body}
      </div>
    </div>
  )
}

function NameComposer({ autoFocus = false, initialValue = '', onCancel, onSubmit, placeholder, submitLabel }: ComposerProps) {
  const [value, setValue] = useState(initialValue)

  return (
    <form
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

function PlainIconButton({
  ariaLabel,
  children,
  disabled = false,
  onClick,
}: {
  ariaLabel: string
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'inline-flex size-7 items-center justify-center rounded-md text-[var(--muted)] transition-[color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
        disabled
          ? 'cursor-not-allowed opacity-40'
          : '[@media(hover:hover)]:hover:text-[var(--text-strong)]',
      )}
    >
      {children}
    </button>
  )
}

function formatTimestampGroupName(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${date.getFullYear()}年${pad(date.getMonth() + 1)}月${pad(date.getDate())}日${pad(date.getHours())}时${pad(date.getMinutes())}分${pad(date.getSeconds())}秒`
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

  if (activeDragItem.type !== 'saved-tab') {
    return group.items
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

function resolveSpaceDropTarget(
  workspace: WorkspaceState,
  data: Record<string, unknown> | undefined,
): SpaceDropTarget | null {
  if (!data) {
    return null
  }

  if (data.type !== 'space-target') {
    return null
  }

  const index = Number(data.index)
  return {
    index: Math.max(0, Math.min(index, workspace.spaces.length - 1)),
  }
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

function moveSpace(
  workspace: WorkspaceState,
  activeDragItem: Extract<ActiveDragItem, { type: 'space' }>,
  target: SpaceDropTarget,
) {
  const nextIndex =
    activeDragItem.index < target.index ? Math.max(0, target.index - 1) : target.index

  if (nextIndex === activeDragItem.index) {
    return workspace
  }

  const nextSpaces = [...workspace.spaces]
  const [movedSpace] = nextSpaces.splice(activeDragItem.index, 1)
  nextSpaces.splice(nextIndex, 0, movedSpace)

  return {
    ...workspace,
    spaces: nextSpaces,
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

function findSpace(workspace: WorkspaceState, spaceId: string) {
  return workspace.spaces.find((space) => space.id === spaceId) ?? null
}

function findGroup(space: Space, groupId: string) {
  return space.groups.find((group) => group.id === groupId) ?? null
}

export default App
