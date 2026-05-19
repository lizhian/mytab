import type { BookmarkDraft, Space, WorkspaceState } from '../types'
import type { BrowserTab } from './chrome-tabs'

const STORAGE_KEY = 'mytab.workspace.v1'

const defaultState = (): WorkspaceState => ({
  activeSpaceId: 'space-default',
  spaces: [
    {
      id: 'space-default',
      name: '工作台',
      groups: [
        {
          id: 'group-inbox',
          name: '待整理',
          collapsed: false,
          items: [],
        },
        {
          id: 'group-focus',
          name: '本周常用',
          collapsed: false,
          items: [],
        },
      ],
    },
  ],
})

const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local

const normalizeState = (input: WorkspaceState | null | undefined): WorkspaceState => {
  if (!input?.spaces?.length) {
    return defaultState()
  }

  const activeSpaceId =
    input.spaces.find((space) => space.id === input.activeSpaceId)?.id ?? input.spaces[0].id

  return {
    activeSpaceId,
    spaces: input.spaces.map((space) => ({
      ...space,
      groups: space.groups ?? [],
    })),
  }
}

export async function loadState(): Promise<WorkspaceState> {
  if (hasChromeStorage()) {
    const stored = await chrome.storage.local.get(STORAGE_KEY)
    return normalizeState(stored[STORAGE_KEY] as WorkspaceState | undefined)
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return normalizeState(raw ? (JSON.parse(raw) as WorkspaceState) : undefined)
  } catch {
    return defaultState()
  }
}

export async function saveState(state: WorkspaceState) {
  const nextState = normalizeState(state)

  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: nextState })
    return
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState))
}

export function createBookmarkFromTab(tab: BrowserTab) {
  return {
    id: crypto.randomUUID(),
    name: tab.title.trim() || deriveNameFromUrl(tab.url),
    url: tab.url,
    icon: tab.favIconUrl || faviconFromUrl(tab.url),
  }
}

export function createBookmarkFromDraft(draft: BookmarkDraft) {
  const url = normalizeUrl(draft.url)

  return {
    id: crypto.randomUUID(),
    name: draft.name.trim() || deriveNameFromUrl(url),
    url,
    icon: faviconFromUrl(url),
  }
}

export function countBookmarks(space: Space) {
  return space.groups.reduce((total, group) => total + group.items.length, 0)
}

function normalizeUrl(input: string) {
  const trimmed = input.trim()
  const url = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`

  return new URL(url).toString()
}

function deriveNameFromUrl(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return '新标签'
  }
}

function faviconFromUrl(url: string) {
  try {
    const normalized = new URL(url)
    return `https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(normalized.origin)}`
  } catch {
    return undefined
  }
}
