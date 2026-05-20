export type Bookmark = {
  id: string
  name: string
  url: string
  icon?: string
}

export type Group = {
  id: string
  name: string
  collapsed: boolean
  items: Bookmark[]
}

export type Space = {
  id: string
  name: string
  groups: Group[]
}

export type WorkspaceState = {
  activeSpaceId: string
  spaces: Space[]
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
