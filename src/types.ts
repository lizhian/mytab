export type Bookmark = {
  id: string
  name: string
  url: string
  icon?: string
  click: Record<string, number>
  total: number
}

export type Group = {
  id: string
  name: string
  collapsed: boolean
  items: Bookmark[]
  unsupportedItemCount?: number
}

export type Space = {
  id: string
  name: string
  groups: Group[]
  unsupportedItemCount?: number
}

export type WorkspaceState = {
  activeSpaceId: string
  spaces: Space[]
  unsupportedItemCount?: number
}

export type SpaceDropTarget = {
  index: number
}

export type BookmarkDraft = {
  name: string
  url: string
}

export type DropTarget = {
  groupId: string
  index: number
}
