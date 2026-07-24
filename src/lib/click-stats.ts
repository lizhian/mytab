import type { Bookmark, WorkspaceState } from '../types'

const RETENTION_DAYS = 30

export type BookmarkClickStats = Pick<Bookmark, 'click' | 'total'>

export function normalizeBookmarkClickStats(
  click: unknown,
  now = new Date(),
): BookmarkClickStats {
  const todayKey = formatClickDateKey(now)
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  cutoff.setDate(cutoff.getDate() - (RETENTION_DAYS - 1))
  const cutoffKey = formatClickDateKey(cutoff)
  const normalizedClick: Record<string, number> = {}

  if (isRecord(click)) {
    for (const [dateKey, count] of Object.entries(click)) {
      if (
        /^\d{8}$/.test(dateKey) &&
        dateKey >= cutoffKey &&
        dateKey <= todayKey &&
        typeof count === 'number' &&
        Number.isFinite(count) &&
        count > 0
      ) {
        normalizedClick[dateKey] = Math.floor(count)
      }
    }
  }

  return {
    click: normalizedClick,
    total: Object.values(normalizedClick).reduce((sum, count) => sum + count, 0),
  }
}

export function normalizeWorkspaceClickStats(
  workspace: WorkspaceState,
  now = new Date(),
): WorkspaceState {
  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => ({
      ...space,
      groups: space.groups.map((group) => ({
        ...group,
        items: group.items.map((bookmark) => ({
          ...bookmark,
          ...normalizeBookmarkClickStats(bookmark.click, now),
        })),
      })),
    })),
  }
}

export function incrementWorkspaceBookmarkClicks(
  workspace: WorkspaceState,
  bookmarkIds: Iterable<string>,
  now = new Date(),
): WorkspaceState {
  const normalizedWorkspace = normalizeWorkspaceClickStats(workspace, now)
  const openedIds = new Set(bookmarkIds)
  const dateKey = formatClickDateKey(now)

  return {
    ...normalizedWorkspace,
    spaces: normalizedWorkspace.spaces.map((space) => ({
      ...space,
      groups: space.groups.map((group) => ({
        ...group,
        items: group.items.map((bookmark) => {
          if (!openedIds.has(bookmark.id)) {
            return bookmark
          }

          const stats = normalizeBookmarkClickStats(bookmark.click, now)
          const click = {
            ...stats.click,
            [dateKey]: (stats.click[dateKey] ?? 0) + 1,
          }

          return {
            ...bookmark,
            click,
            total: stats.total + 1,
          }
        }),
      })),
    })),
  }
}

export function resetWorkspaceBookmarkClickStats(
  workspace: WorkspaceState,
  bookmarkId: string,
): WorkspaceState {
  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => ({
      ...space,
      groups: space.groups.map((group) => ({
        ...group,
        items: group.items.map((bookmark) =>
          bookmark.id === bookmarkId
            ? {
                ...bookmark,
                click: {},
                total: 0,
              }
            : bookmark,
        ),
      })),
    })),
  }
}

export function sortBookmarksByTotal(bookmarks: Bookmark[]) {
  return bookmarks
    .map((bookmark, index) => ({ bookmark, index }))
    .sort((left, right) => right.bookmark.total - left.bookmark.total || left.index - right.index)
    .map(({ bookmark }) => bookmark)
}

function formatClickDateKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
