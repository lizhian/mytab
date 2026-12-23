import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  pointerWithin,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import clsx from 'clsx'
import {
  ArrowDownWideNarrow,
  Bug,
  ChevronDown,
  CircleAlert,
  CloudDownload,
  CloudUpload,
  Download,
  ExternalLink,
  FolderPlus,
  GitBranch,
  Globe,
  GripVertical,
  Layers,
  ListFilter,
  ListTree,
  Mail,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  SaveAll,
  Server,
  Settings,
  Smile,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
  Search,
} from 'lucide-react'
import { createContext, forwardRef, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { EmailInboxView, EmailSettingsPanel } from './EmailView'
import { GithubRepositoryView, GithubSettingsPanel } from './GithubView'
import { GitlabProjectView, GitlabSettingsPanel } from './GitlabView'
import { SwitchIndicator } from './SwitchIndicator'
import { ZentaoBugView, ZentaoSettingsPanel } from './ZentaoView'
import {
  clearEmailSettings,
  defaultEmailSettings,
  fetchInboxEmails,
  isEmailConfigured,
  loadEmailSettings,
  markEmailAsRead,
  markInboxEmailRead,
  pollUnreadEmailCount,
  reconcileInboxEmailsAfterRefresh,
  requestEmailHostPermission,
  resolveEmailSettingsDraft,
  saveEmailSettings,
  shouldResyncInboxAfterMarkRead,
  validateEmailConfig,
  type EmailSettings,
  type EmailSettingsDraft,
  type InboxEmailsData,
} from './lib/email'
import {
  clearGithubSettings,
  clearGithubRepositoryCache,
  createGithubUserList,
  deleteGithubUserList,
  defaultGithubSettings,
  fetchGithubRepositories,
  fetchGithubUserLists,
  loadGithubRepositoryCache,
  loadGithubSettings,
  requestGithubHostPermission,
  saveGithubRepositoryCache,
  saveGithubSettings,
  updateGithubUserListsForRepository,
  validateGithubToken,
  type GithubRefreshProgress,
  type GithubRepositoryData,
  type GithubSettings,
} from './lib/github'
import {
  emptyGithubStarHistory,
  loadGithubStarHistory,
  mergeGithubStarHistories,
  recordGithubStarCounts,
  saveGithubStarHistory,
  type GithubStarHistory,
} from './lib/github-star-history'
import {
  addGithubRepositoryType,
  countGithubRepositoryTypeAssignments,
  deleteGithubRepositoryType,
  emptyGithubRepositoryTypeState,
  loadGithubRepositoryTypeState,
  mergeGithubRepositoryTypeStates,
  normalizeGithubRepositoryTypeName,
  prepareGithubRepositoryTypeImport,
  saveGithubRepositoryTypeState,
  setGithubRepositoryTypeAssignment,
  setGithubRepositoryTypeEmojiEnabled,
  summarizeGithubRepositoryTypes,
  type GithubRepositoryTypeSummary,
  type GithubRepositoryTypeState,
} from './lib/github-repository-types'
import {
  applyGithubUserListMirrorPlan,
  buildGithubUserListMirrorPlan,
  clearGithubUserListSnapshot,
  loadGithubRepositoryTypePreferences,
  loadGithubUserListReverseMigrationComplete,
  mergeGithubUserListsIntoRepositoryTypes,
  saveGithubUserListReverseMigrationComplete,
  saveGithubUserListSnapshot,
  selectGithubRepositoryTypesForLists,
  type GithubUserListMirrorType,
} from './lib/github-user-lists'
import {
  clearGitlabProjectCache,
  fetchGitlabProjects,
  gitlabConfigNamesMatch,
  loadGitlabConfigs,
  loadGitlabProjectCaches,
  normalizeGitlabBaseUrl,
  normalizeGitlabConfigName,
  requestGitlabHostPermission,
  saveGitlabConfigs,
  saveGitlabProjectCache,
  validateGitlabToken,
  type GitlabConfig,
  type GitlabConfigDraft,
  type GitlabProjectData,
} from './lib/gitlab'
import {
  getGroupTabsShortcut,
  getOpenTabs,
  getOrganizeTabsShortcut,
  groupOpenTabsByDomain,
  organizeOpenTabsByDomain,
  openUrlsInBackground,
  removeBrowserTab,
  subscribeToTabChanges,
  type BrowserTab,
} from './lib/chrome-tabs'
import {
  addBookmarkToGroup,
  addGroupToBookmarks,
  addSpaceToBookmarks,
  cacheBrowserTabFavicons,
  createBookmarkFromDraft,
  createBookmarkFromTab,
  defaultUiSettings,
  exportWorkspaceBackup,
  faviconFromUrl,
  hasBookmarkSync,
  importWorkspaceBackup,
  loadState,
  loadUiSettings,
  moveBookmarkNode,
  moveSpaceNode,
  removeBookmarkNode,
  removeBookmarkTreeNode,
  renameBookmarkNode,
  replaceSyncRootWithWorkspace,
  saveState,
  saveUiSettings,
  saveWorkspaceClickStats,
  subscribeToWorkspaceChanges,
  type UiSettings,
  type GithubStarredSort,
  updateBookmarkNodeFromDraft,
  updateBookmarkFromDraft,
} from './lib/persistence'
import {
  incrementWorkspaceBookmarkClicks,
  resetWorkspaceBookmarkClickStats,
  sortBookmarksByTotal,
} from './lib/click-stats'
import {
  applyRemoteWorkspaceBackup,
  defaultS3SyncSettings,
  describeS3SyncStatus,
  fetchRemoteWorkspaceBackup,
  hasS3SyncSupport,
  isCompleteS3Config,
  loadS3SyncSettings,
  requestS3HostPermission,
  saveS3SyncSettings,
  syncGithubRepositoryTypes,
  syncGithubStarHistory,
  testS3Config,
  uploadBackupOnly,
  uploadGithubRepositoryTypeBackup,
  uploadWorkspaceSnapshot,
  type S3SyncConfig,
  type S3SyncSettings,
} from './lib/s3-sync'
import {
  clearZentaoSettings,
  defaultZentaoSettings,
  fetchZentaoBugs,
  isZentaoConfigured,
  loadZentaoSettings,
  requestZentaoHostPermission,
  resolveZentaoSettingsDraft,
  saveZentaoSettings,
  selectZentaoBugs,
  ZentaoConnectionError,
  type ZentaoBug,
  type ZentaoSettings,
  type ZentaoSettingsDraft,
} from './lib/zentao'
import type {
  Bookmark,
  BookmarkDraft,
  Group,
  Space,
  WorkspaceState,
} from './types'
import { fallbackEmojiForKey, groupToneStyle } from './lib/visual-identity'

type GithubContentView = 'github-stars' | 'github-repos'

const isGithubContentView = (
  content: UiSettings['activeContent'],
): content is GithubContentView => content === 'github-stars' || content === 'github-repos'

type ActiveDragItem =
  | {
      type: 'space'
      space: Space
    }
  | {
      type: 'group'
      group: Group
    }
  | {
      type: 'browser-tab'
      tab: BrowserTab
    }
  | {
      type: 'saved-tab'
      bookmark: Bookmark
      groupId: string
    }

type WorkspaceDialog =
  | { type: 'create-space' }
  | { type: 'rename-space'; spaceId: string }
  | { type: 'create-group' }
  | { type: 'create-bookmark'; groupId: string }
  | { type: 'edit-bookmark'; groupId: string; bookmarkId: string }
  | { type: 'delete-bookmark'; groupId: string; bookmarkId: string }
  | { type: 'delete-github-repository-type'; typeKey: string }
  | { type: 'delete-space'; spaceId: string }
  | { type: 'delete-group'; groupId: string }
  | { type: 'sync-github-user-lists'; selectedTypes: GithubUserListMirrorType[] }
  | {
      type: 'import-github-repository-types'
      state: GithubRepositoryTypeState
      summary: GithubRepositoryTypeSummary
    }

const S3_AUTO_SYNC_INTERVAL_MS = 60_000

const FallbackEmojiContext = createContext(false)
const defaultFaviconFingerprintCache = new Map<string, Promise<number | null>>()

const dragDropAnimation: DropAnimation = {
  duration: 190,
  easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
  keyframes: ({ transform }) => [
    { transform: toDragTransform(transform.initial) },
    { transform: toDragTransform(transform.final) },
  ],
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0',
      },
    },
  }),
}

const dragCollisionDetection: CollisionDetection = (args) => {
  const activeType = args.active.data.current?.type
  const droppableContainers = args.droppableContainers.filter((container) =>
    isAllowedDropTarget(activeType, container.data.current?.type),
  )
  const collisionArgs = { ...args, droppableContainers }

  if (activeType === 'saved-tab' || activeType === 'browser-tab') {
    const pointerCollisions = pointerWithin(collisionArgs)
    const savedTabCollisions = pointerCollisions.filter(
      (collision) =>
        droppableContainers.find((container) => container.id === collision.id)?.data.current
          ?.type === 'saved-tab',
    )

    if (savedTabCollisions.length > 0) {
      return savedTabCollisions
    }

    return pointerCollisions
  }

  return closestCenter(collisionArgs)
}

function isAllowedDropTarget(activeType: unknown, targetType: unknown) {
  if (activeType === 'space') {
    return targetType === 'space'
  }

  if (activeType === 'group') {
    return targetType === 'group'
  }

  if (activeType === 'browser-tab' || activeType === 'saved-tab') {
    return targetType === 'saved-tab' || targetType === 'group-drop'
  }

  return false
}

function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>([])
  const [activeDragItem, setActiveDragItem] = useState<ActiveDragItem | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [spaceMenuOpenId, setSpaceMenuOpenId] = useState<string | null>(null)
  const [workspaceDialog, setWorkspaceDialog] = useState<WorkspaceDialog | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [s3SyncSettings, setS3SyncSettings] = useState<S3SyncSettings>(defaultS3SyncSettings)
  const [githubSettings, setGithubSettings] = useState<GithubSettings>(defaultGithubSettings)
  const [githubData, setGithubData] = useState<GithubRepositoryData | null>(null)
  const [githubStarHistory, setGithubStarHistory] = useState<GithubStarHistory>(emptyGithubStarHistory)
  const [githubRepositoryTypes, setGithubRepositoryTypes] = useState<GithubRepositoryTypeState>(emptyGithubRepositoryTypeState)
  const [isGithubListSyncing, setIsGithubListSyncing] = useState(false)
  const [isGithubRepositoryTypeImporting, setIsGithubRepositoryTypeImporting] = useState(false)
  const [githubError, setGithubError] = useState<string | null>(null)
  const [isGithubLoading, setIsGithubLoading] = useState(false)
  const [githubRefreshProgress, setGithubRefreshProgress] = useState<GithubRefreshProgress | null>(null)
  const [gitlabConfigs, setGitlabConfigs] = useState<GitlabConfig[]>([])
  const [gitlabDataByConfigId, setGitlabDataByConfigId] = useState<Record<string, GitlabProjectData>>({})
  const [gitlabErrorsByConfigId, setGitlabErrorsByConfigId] = useState<Record<string, string>>({})
  const [loadingGitlabConfigIds, setLoadingGitlabConfigIds] = useState<Set<string>>(() => new Set())
  const [emailSettings, setEmailSettings] = useState<EmailSettings>(defaultEmailSettings)
  const [emailUnreadCount, setEmailUnreadCount] = useState(0)
  const [emailData, setEmailData] = useState<InboxEmailsData | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [isEmailLoading, setIsEmailLoading] = useState(false)
  const [isEmailSettingsBusy, setIsEmailSettingsBusy] = useState(false)
  const [zentaoSettings, setZentaoSettings] = useState<ZentaoSettings>(defaultZentaoSettings)
  const [zentaoBugData, setZentaoBugData] = useState<{ bugs: ZentaoBug[]; resolvedByMeOnly: boolean } | null>(null)
  const [zentaoUnresolvedBugs, setZentaoUnresolvedBugs] = useState<ZentaoBug[] | null>(null)
  const [zentaoError, setZentaoError] = useState<{ message: string; resolvedByMeOnly: boolean } | null>(null)
  const [isZentaoLoading, setIsZentaoLoading] = useState(false)
  const [isZentaoSettingsBusy, setIsZentaoSettingsBusy] = useState(false)
  const [uiSettings, setUiSettings] = useState<UiSettings>(defaultUiSettings)
  const [s3Operation, setS3Operation] = useState<'backup' | 'github-types-backup' | 'pull' | 'push' | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [organizeTabsShortcut, setOrganizeTabsShortcut] = useState('')
  const [groupTabsShortcut, setGroupTabsShortcut] = useState('')
  const hasLoadedRef = useRef(false)
  const isS3SyncingRef = useRef(false)
  const githubRequestIdRef = useRef(0)
  const githubRefreshStartedRef = useRef(false)
  const githubRefreshPromiseRef = useRef<Promise<GithubRepositoryData | null> | null>(null)
  const suppressS3DirtyUntilRef = useRef(0)
  const workspaceRef = useRef<WorkspaceState | null>(null)
  const githubStarHistoryRef = useRef<GithubStarHistory>(emptyGithubStarHistory())
  const githubRepositoryTypesRef = useRef<GithubRepositoryTypeState>(emptyGithubRepositoryTypeState())
  const githubRepositoryTypePreferenceRef = useRef(false)
  const githubReverseMigrationPreparedRef = useRef('')
  const githubUserListSyncSourceRef = useRef<{
    state: GithubRepositoryTypeState
    login: string
    repositories: GithubRepositoryData['starred']
  } | null>(null)
  const gitlabConfigsRef = useRef<GitlabConfig[]>([])
  const gitlabRefreshStartedRef = useRef(new Set<string>())
  const gitlabRefreshPromisesRef = useRef(new Map<string, Promise<void>>())
  const gitlabRequestVersionsRef = useRef(new Map<string, number>())
  const emailSettingsRef = useRef<EmailSettings>(defaultEmailSettings())
  const emailDataRef = useRef<InboxEmailsData | null>(null)
  const emailRequestIdRef = useRef(0)
  const emailRefreshPromiseRef = useRef<Promise<void> | null>(null)
  const emailRefreshAbortRef = useRef<AbortController | null>(null)
  const emailMarkReadPromisesRef = useRef(new Map<string, Promise<void>>())
  const emailReadMutationSeqRef = useRef(0)
  const emailReadSeqByMessageIdRef = useRef(new Map<string, number>())
  const emailSettingsOpIdRef = useRef(0)
  const zentaoRefreshRef = useRef<{ controller: AbortController; resolvedByMeOnly: boolean } | null>(null)
  const zentaoRequestIdRef = useRef(0)
  const zentaoUnresolvedRefreshRef = useRef<AbortController | null>(null)
  const zentaoUnresolvedRequestIdRef = useRef(0)
  const zentaoSettingsOpIdRef = useRef(0)
  const zentaoResolvedByMeOnlyRef = useRef(defaultUiSettings.zentaoResolvedByMeOnly)
  const zentaoFetchSilentRef = useRef(true)
  const zentaoFilterSaveOpIdRef = useRef(0)
  const zentaoPersistedFilterOpIdRef = useRef(0)
  const zentaoPersistedFilterRef = useRef({
    zentaoAssignedToMeOnly: defaultUiSettings.zentaoAssignedToMeOnly,
    zentaoResolvedByMeOnly: defaultUiSettings.zentaoResolvedByMeOnly,
  })
  const backupFileInputRef = useRef<HTMLInputElement | null>(null)
  const githubRepositoryTypeFileInputRef = useRef<HTMLInputElement | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  )

  const reloadWorkspace = useCallback(async () => {
    try {
      const nextWorkspace = await loadState()
      setWorkspace(nextWorkspace)
      setWorkspaceError(null)
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : '工作台同步失败')
    }
  }, [])

  const updateS3SyncSettings = useCallback(async (nextSettings: S3SyncSettings) => {
    await saveS3SyncSettings(nextSettings)
    setS3SyncSettings(nextSettings)
  }, [])

  const showToast = useCallback((message: string) => {
    setToastMessage(message)
  }, [])

  const activeContent = uiSettings.activeContent
  const zentaoResolvedByMeOnly = uiSettings.zentaoResolvedByMeOnly
  const zentaoAssignedToMeOnly = !zentaoResolvedByMeOnly && uiSettings.zentaoAssignedToMeOnly
  const zentaoBugs = zentaoBugData?.resolvedByMeOnly === zentaoResolvedByMeOnly ? zentaoBugData.bugs : null
  const zentaoResolvedBugs = zentaoBugData?.resolvedByMeOnly ? zentaoBugData.bugs : null
  const { visibleBugs: visibleZentaoBugs, badgeCount: zentaoBadgeCount } = useMemo(
    () => selectZentaoBugs(zentaoUnresolvedBugs, zentaoResolvedBugs, zentaoAssignedToMeOnly, zentaoResolvedByMeOnly),
    [zentaoUnresolvedBugs, zentaoResolvedBugs, zentaoAssignedToMeOnly, zentaoResolvedByMeOnly],
  )
  const activeZentaoError = zentaoError?.resolvedByMeOnly === zentaoResolvedByMeOnly ? zentaoError.message : null
  const isGithubActive = isGithubContentView(activeContent)
  const updateActiveContent = useCallback((activeContent: UiSettings['activeContent']) => {
    setUiSettings((current) => {
      if (current.activeContent === activeContent) {
        return current
      }

      const nextSettings = { ...current, activeContent }
      void saveUiSettings(nextSettings).catch(() => showToast('默认空间保存失败'))
      return nextSettings
    })
  }, [showToast])

  const selectGitlabConfig = useCallback((configId: string) => {
    setUiSettings((current) => {
      const nextSettings = {
        ...current,
        activeContent: 'gitlab' as const,
        activeGitlabConfigId: configId,
      }
      void saveUiSettings(nextSettings).catch(() => showToast('GitLab 实例保存失败'))
      return nextSettings
    })
  }, [showToast])

  const loadGitlabProjectData = useCallback((config: GitlabConfig) => {
    const pending = gitlabRefreshPromisesRef.current.get(config.id)
    if (pending) {
      return pending
    }

    const requestVersion = (gitlabRequestVersionsRef.current.get(config.id) ?? 0) + 1
    gitlabRequestVersionsRef.current.set(config.id, requestVersion)
    gitlabRefreshStartedRef.current.add(config.id)
    setLoadingGitlabConfigIds((current) => new Set(current).add(config.id))
    setGitlabErrorsByConfigId((current) => {
      const next = { ...current }
      delete next[config.id]
      return next
    })

    const promise = (async () => {
      try {
        const data = await fetchGitlabProjects(config)
        const currentConfig = gitlabConfigsRef.current.find((candidate) => candidate.id === config.id)
        if (
          gitlabRequestVersionsRef.current.get(config.id) !== requestVersion
          || !currentConfig
          || currentConfig.baseUrl !== config.baseUrl
          || currentConfig.token !== config.token
        ) {
          return
        }
        setGitlabDataByConfigId((current) => ({ ...current, [config.id]: data }))
        void saveGitlabProjectCache(data).catch(() => undefined)
      } catch (error) {
        const currentConfig = gitlabConfigsRef.current.find((candidate) => candidate.id === config.id)
        if (
          gitlabRequestVersionsRef.current.get(config.id) === requestVersion
          && currentConfig?.baseUrl === config.baseUrl
          && currentConfig.token === config.token
        ) {
          setGitlabErrorsByConfigId((current) => ({
            ...current,
            [config.id]: error instanceof Error ? error.message : 'GitLab 项目加载失败',
          }))
        }
      } finally {
        if (gitlabRequestVersionsRef.current.get(config.id) === requestVersion) {
          setLoadingGitlabConfigIds((current) => {
            const next = new Set(current)
            next.delete(config.id)
            return next
          })
        }
      }
    })().finally(() => {
      if (gitlabRefreshPromisesRef.current.get(config.id) === promise) {
        gitlabRefreshPromisesRef.current.delete(config.id)
      }
    })
    gitlabRefreshPromisesRef.current.set(config.id, promise)
    return promise
  }, [])

  const handleSaveGitlabConfig = useCallback(async (draft: GitlabConfigDraft) => {
    const name = normalizeGitlabConfigName(draft.name)
    if (!name) {
      throw new Error('请输入配置名称')
    }
    if (gitlabConfigsRef.current.some((config) => (
      config.id !== draft.id && gitlabConfigNamesMatch(config.name, name)
    ))) {
      throw new Error('GitLab 配置名称已存在')
    }

    const existing = draft.id
      ? gitlabConfigsRef.current.find((config) => config.id === draft.id)
      : undefined
    if (draft.id && !existing) {
      throw new Error('GitLab 配置不存在')
    }
    const baseUrl = normalizeGitlabBaseUrl(draft.baseUrl)
    const token = draft.token.trim() || existing?.token || ''
    if (!token) {
      throw new Error('请输入 Personal access token')
    }

    const granted = await requestGitlabHostPermission(baseUrl)
    if (!granted) {
      throw new Error('未授予 GitLab API 访问权限')
    }
    await validateGitlabToken(baseUrl, token)

    const config: GitlabConfig = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      baseUrl,
      token,
    }
    const nextConfigs = existing
      ? gitlabConfigsRef.current.map((current) => current.id === config.id ? config : current)
      : [...gitlabConfigsRef.current, config]
    await saveGitlabConfigs(nextConfigs)

    const connectionChanged = existing
      && (existing.baseUrl !== config.baseUrl || existing.token !== config.token)
    if (connectionChanged) {
      await clearGitlabProjectCache(config.id)
      gitlabRefreshStartedRef.current.delete(config.id)
      gitlabRefreshPromisesRef.current.delete(config.id)
      setGitlabDataByConfigId((current) => {
        const next = { ...current }
        delete next[config.id]
        return next
      })
    }

    gitlabConfigsRef.current = nextConfigs
    setGitlabConfigs(nextConfigs)
    selectGitlabConfig(config.id)
    void loadGitlabProjectData(config)
  }, [loadGitlabProjectData, selectGitlabConfig])

  const handleDeleteGitlabConfig = useCallback(async (configId: string) => {
    const nextConfigs = gitlabConfigsRef.current.filter((config) => config.id !== configId)
    await Promise.all([saveGitlabConfigs(nextConfigs), clearGitlabProjectCache(configId)])
    gitlabConfigsRef.current = nextConfigs
    gitlabRefreshStartedRef.current.delete(configId)
    gitlabRefreshPromisesRef.current.delete(configId)
    gitlabRequestVersionsRef.current.set(
      configId,
      (gitlabRequestVersionsRef.current.get(configId) ?? 0) + 1,
    )
    setGitlabConfigs(nextConfigs)
    setGitlabDataByConfigId((current) => {
      const next = { ...current }
      delete next[configId]
      return next
    })
    setGitlabErrorsByConfigId((current) => {
      const next = { ...current }
      delete next[configId]
      return next
    })
    setUiSettings((current) => {
      if (current.activeGitlabConfigId !== configId) {
        return current
      }
      const nextSettings = {
        ...current,
        activeContent: current.activeContent === 'gitlab' ? 'workspace' as const : current.activeContent,
        activeGitlabConfigId: undefined,
      }
      void saveUiSettings(nextSettings).catch(() => showToast('默认空间保存失败'))
      return nextSettings
    })
  }, [showToast])

  const loadInboxEmailData = useCallback((settings: EmailSettings, options?: { force?: boolean }) => {
    if (!isEmailConfigured(settings)) {
      return Promise.resolve()
    }
    if (options?.force) {
      emailRefreshAbortRef.current?.abort()
      emailRefreshAbortRef.current = null
      emailRefreshPromiseRef.current = null
    } else if (emailRefreshPromiseRef.current) {
      return emailRefreshPromiseRef.current
    }

    const requestId = ++emailRequestIdRef.current
    const refreshStartSeq = emailReadMutationSeqRef.current
    const controller = new AbortController()
    emailRefreshAbortRef.current = controller
    setIsEmailLoading(true)
    setEmailError(null)
    const promise = (async () => {
      try {
        const data = await fetchInboxEmails(settings, controller.signal)
        if (emailRequestIdRef.current !== requestId || controller.signal.aborted) {
          return
        }
        const reconciled = reconcileInboxEmailsAfterRefresh(
          data,
          emailReadSeqByMessageIdRef.current,
          refreshStartSeq,
        )
        emailDataRef.current = reconciled
        setEmailData(reconciled)
        setEmailUnreadCount(reconciled.unreadCount)
      } catch (error) {
        if (emailRequestIdRef.current !== requestId || controller.signal.aborted) {
          return
        }
        setEmailError(error instanceof Error ? error.message : '邮件加载失败')
      } finally {
        if (emailRequestIdRef.current === requestId) {
          setIsEmailLoading(false)
        }
      }
    })().finally(() => {
      if (emailRefreshPromiseRef.current === promise) {
        emailRefreshPromiseRef.current = null
      }
      if (emailRefreshAbortRef.current === controller) {
        emailRefreshAbortRef.current = null
      }
    })
    emailRefreshPromiseRef.current = promise
    return promise
  }, [])

  const handleSaveEmailSettings = useCallback(async (draft: EmailSettingsDraft) => {
    const resolved = resolveEmailSettingsDraft(draft, emailSettingsRef.current)
    const opId = ++emailSettingsOpIdRef.current
    setIsEmailSettingsBusy(true)

    try {
      const granted = await requestEmailHostPermission(resolved.baseUrl)
      if (!granted) {
        throw new Error('未授予 Email API 访问权限')
      }
      await validateEmailConfig(resolved.baseUrl, resolved.apiKey)
      if (emailSettingsOpIdRef.current !== opId) {
        return
      }

      const saved = await saveEmailSettings(resolved)
      if (emailSettingsOpIdRef.current !== opId) {
        return
      }
      emailRequestIdRef.current += 1
      emailRefreshAbortRef.current?.abort()
      emailRefreshAbortRef.current = null
      emailRefreshPromiseRef.current = null
      emailMarkReadPromisesRef.current.clear()
      emailReadSeqByMessageIdRef.current.clear()
      emailSettingsRef.current = saved
      emailDataRef.current = null
      setEmailSettings(saved)
      setEmailData(null)
      setEmailUnreadCount(0)
      setEmailError(null)
      setIsEmailLoading(false)
      void loadInboxEmailData(saved)
    } finally {
      if (emailSettingsOpIdRef.current === opId) {
        setIsEmailSettingsBusy(false)
      }
    }
  }, [loadInboxEmailData])

  const handleRemoveEmailSettings = useCallback(async () => {
    const opId = ++emailSettingsOpIdRef.current
    setIsEmailSettingsBusy(true)
    try {
      await clearEmailSettings()
      if (emailSettingsOpIdRef.current !== opId) {
        return
      }
      emailRequestIdRef.current += 1
      emailRefreshAbortRef.current?.abort()
      emailRefreshAbortRef.current = null
      emailRefreshPromiseRef.current = null
      emailMarkReadPromisesRef.current.clear()
      emailReadSeqByMessageIdRef.current.clear()
      const empty = defaultEmailSettings()
      emailSettingsRef.current = empty
      emailDataRef.current = null
      setEmailSettings(empty)
      setEmailData(null)
      setEmailUnreadCount(0)
      setEmailError(null)
      setIsEmailLoading(false)
      setUiSettings((current) => {
        if (current.activeContent !== 'email') {
          return current
        }
        const nextSettings = { ...current, activeContent: 'workspace' as const }
        void saveUiSettings(nextSettings).catch(() => showToast('默认空间保存失败'))
        return nextSettings
      })
    } finally {
      if (emailSettingsOpIdRef.current === opId) {
        setIsEmailSettingsBusy(false)
      }
    }
  }, [showToast])

  const handleSelectEmail = useCallback(() => {
    updateActiveContent('email')
    void loadInboxEmailData(emailSettingsRef.current)
  }, [loadInboxEmailData, updateActiveContent])

  const abortZentaoUnresolvedRefresh = useCallback(() => {
    zentaoUnresolvedRequestIdRef.current += 1
    zentaoUnresolvedRefreshRef.current?.abort()
    zentaoUnresolvedRefreshRef.current = null
  }, [])

  const loadZentaoUnresolvedBugs = useCallback(async () => {
    if (!isZentaoConfigured(zentaoSettings) || zentaoUnresolvedRefreshRef.current) return
    const requestId = ++zentaoUnresolvedRequestIdRef.current
    const controller = new AbortController()
    zentaoUnresolvedRefreshRef.current = controller
    try {
      const bugs = await fetchZentaoBugs(zentaoSettings, controller.signal, false)
      if (!controller.signal.aborted && zentaoUnresolvedRequestIdRef.current === requestId) {
        setZentaoUnresolvedBugs(bugs)
      }
    } catch {
      // Keep the last unresolved badge count for the current settings when background refresh fails.
    } finally {
      if (zentaoUnresolvedRefreshRef.current === controller) {
        zentaoUnresolvedRefreshRef.current = null
      }
    }
  }, [zentaoSettings])

  const loadZentaoBugData = useCallback(async (silent = false) => {
    const resolvedByMeOnly = zentaoResolvedByMeOnly
    if (zentaoRefreshRef.current?.resolvedByMeOnly === resolvedByMeOnly) return
    zentaoRefreshRef.current?.controller.abort()
    if (!resolvedByMeOnly) {
      abortZentaoUnresolvedRefresh()
    }
    const requestId = ++zentaoRequestIdRef.current
    const controller = new AbortController()
    zentaoRefreshRef.current = { controller, resolvedByMeOnly }
    setIsZentaoLoading(true)
    setZentaoError(null)
    try {
      const bugs = await fetchZentaoBugs(zentaoSettings, controller.signal, resolvedByMeOnly)
      if (
        !controller.signal.aborted
        && zentaoRequestIdRef.current === requestId
        && zentaoResolvedByMeOnlyRef.current === resolvedByMeOnly
      ) {
        setZentaoBugData({ bugs, resolvedByMeOnly })
        if (!resolvedByMeOnly) {
          setZentaoUnresolvedBugs(bugs)
        }
      }
    } catch (error) {
      if (
        !controller.signal.aborted
        && zentaoRequestIdRef.current === requestId
        && zentaoResolvedByMeOnlyRef.current === resolvedByMeOnly
        && !silent
        && !(error instanceof ZentaoConnectionError)
      ) {
        setZentaoError({
          message: error instanceof Error ? error.message : '禅道 Bug 加载失败',
          resolvedByMeOnly,
        })
      }
    } finally {
      if (zentaoRefreshRef.current?.controller === controller) {
        zentaoRefreshRef.current = null
      }
      if (zentaoRequestIdRef.current === requestId) {
        setIsZentaoLoading(false)
      }
    }
  }, [abortZentaoUnresolvedRefresh, zentaoResolvedByMeOnly, zentaoSettings])

  const refreshZentaoData = useCallback((silent = false) => {
    void loadZentaoBugData(silent)
    if (zentaoResolvedByMeOnly) {
      void loadZentaoUnresolvedBugs()
    }
  }, [loadZentaoBugData, loadZentaoUnresolvedBugs, zentaoResolvedByMeOnly])

  const handleSaveZentaoSettings = useCallback(async (draft: ZentaoSettingsDraft) => {
    const resolved = resolveZentaoSettingsDraft(draft, zentaoSettings)
    const opId = ++zentaoSettingsOpIdRef.current
    setIsZentaoSettingsBusy(true)

    try {
      await requestZentaoHostPermission(resolved.baseUrl)
      if (zentaoSettingsOpIdRef.current !== opId) {
        return
      }
      const requestedResolvedByMeOnly = zentaoResolvedByMeOnlyRef.current
      const bugs = await fetchZentaoBugs(resolved, undefined, requestedResolvedByMeOnly)
      if (zentaoSettingsOpIdRef.current !== opId) {
        return
      }
      await saveZentaoSettings(resolved)
      if (zentaoSettingsOpIdRef.current !== opId) {
        return
      }
      zentaoRequestIdRef.current += 1
      zentaoRefreshRef.current?.controller.abort()
      zentaoRefreshRef.current = null
      abortZentaoUnresolvedRefresh()
      setZentaoSettings(resolved)
      setZentaoError(null)
      setZentaoUnresolvedBugs(requestedResolvedByMeOnly ? null : bugs)
      if (zentaoResolvedByMeOnlyRef.current === requestedResolvedByMeOnly) {
        setZentaoBugData({ bugs, resolvedByMeOnly: requestedResolvedByMeOnly })
        setIsZentaoLoading(false)
      } else {
        zentaoFetchSilentRef.current = false
        setZentaoBugData(null)
        setIsZentaoLoading(true)
      }
    } finally {
      if (zentaoSettingsOpIdRef.current === opId) {
        setIsZentaoSettingsBusy(false)
      }
    }
  }, [abortZentaoUnresolvedRefresh, zentaoSettings])

  const handleRemoveZentaoSettings = useCallback(async () => {
    const opId = ++zentaoSettingsOpIdRef.current
    setIsZentaoSettingsBusy(true)
    try {
      await clearZentaoSettings()
      if (zentaoSettingsOpIdRef.current !== opId) {
        return
      }
      zentaoRequestIdRef.current += 1
      zentaoRefreshRef.current?.controller.abort()
      zentaoRefreshRef.current = null
      abortZentaoUnresolvedRefresh()
      setZentaoSettings(defaultZentaoSettings())
      setZentaoBugData(null)
      setZentaoUnresolvedBugs(null)
      setZentaoError(null)
      setIsZentaoLoading(false)
      setUiSettings((current) => {
        if (current.activeContent !== 'zentao') {
          return current
        }
        const nextSettings = { ...current, activeContent: 'workspace' as const }
        void saveUiSettings(nextSettings).catch(() => showToast('默认空间保存失败'))
        return nextSettings
      })
    } finally {
      if (zentaoSettingsOpIdRef.current === opId) {
        setIsZentaoSettingsBusy(false)
      }
    }
  }, [abortZentaoUnresolvedRefresh, showToast])

  const handleSelectZentao = useCallback(() => {
    updateActiveContent('zentao')
    refreshZentaoData()
  }, [refreshZentaoData, updateActiveContent])

  const handleMarkEmailRead = useCallback(async (
    messageId: string,
    requestSettings: EmailSettings,
    alreadyRead = false,
  ) => {
    const expectedKey = `${requestSettings.baseUrl}\0${requestSettings.apiKey}`
    const currentKeyBefore = `${emailSettingsRef.current.baseUrl}\0${emailSettingsRef.current.apiKey}`
    if (!isEmailConfigured(requestSettings) || currentKeyBefore !== expectedKey) {
      return
    }

    const applyReadState = () => {
      const currentKeyAfter = `${emailSettingsRef.current.baseUrl}\0${emailSettingsRef.current.apiKey}`
      if (currentKeyAfter !== expectedKey) {
        return
      }
      const seq = ++emailReadMutationSeqRef.current
      emailReadSeqByMessageIdRef.current.set(messageId, seq)
      const needsResync = shouldResyncInboxAfterMarkRead(
        emailDataRef.current,
        messageId,
        emailRefreshPromiseRef.current !== null,
      )
      if (emailDataRef.current?.items.some((item) => item.id === messageId && !item.read)) {
        setEmailUnreadCount((count) => Math.max(0, count - 1))
      }
      setEmailData((current) => {
        const next = markInboxEmailRead(current, messageId)
        emailDataRef.current = next
        return next
      })
      if (needsResync) {
        void loadInboxEmailData(requestSettings, { force: true })
      }
    }

    if (alreadyRead) {
      applyReadState()
      return
    }

    const dedupeKey = `${expectedKey}\0${messageId}`
    const pending = emailMarkReadPromisesRef.current.get(dedupeKey)
    if (pending) {
      return pending
    }

    const promise = (async () => {
      await markEmailAsRead(requestSettings, messageId)
      applyReadState()
    })().finally(() => {
      if (emailMarkReadPromisesRef.current.get(dedupeKey) === promise) {
        emailMarkReadPromisesRef.current.delete(dedupeKey)
      }
    })
    emailMarkReadPromisesRef.current.set(dedupeKey, promise)
    return promise
  }, [loadInboxEmailData])

  const persistGithubStarHistory = useCallback(async (history: GithubStarHistory) => {
    githubStarHistoryRef.current = history
    setGithubStarHistory(history)
    const saved = await saveGithubStarHistory(history)
    const latest = mergeGithubStarHistories(saved, githubStarHistoryRef.current)
    githubStarHistoryRef.current = latest
    setGithubStarHistory(latest)
  }, [])

  const persistGithubRepositoryTypes = useCallback(async (state: GithubRepositoryTypeState) => {
    githubRepositoryTypesRef.current = state
    setGithubRepositoryTypes(state)
    await saveGithubRepositoryTypeState(state)
  }, [])

  const syncGithubMetadataWithS3 = useCallback(async (config: S3SyncConfig) => {
    const [syncedHistory, syncedTypes] = await Promise.all([
      syncGithubStarHistory(config, githubStarHistoryRef.current),
      syncGithubRepositoryTypes(config, githubRepositoryTypesRef.current),
    ])
    const mergedWithLatestLocal = mergeGithubStarHistories(
      syncedHistory,
      githubStarHistoryRef.current,
    )
    const mergedTypesWithLatestLocal = mergeGithubRepositoryTypeStates(
      syncedTypes,
      githubRepositoryTypesRef.current,
    )
    await Promise.all([
      persistGithubStarHistory(mergedWithLatestLocal),
      persistGithubRepositoryTypes(mergedTypesWithLatestLocal),
    ])
  }, [persistGithubRepositoryTypes, persistGithubStarHistory])

  const refreshGithubUserLists = useCallback(async (token: string) => {
    const snapshot = await fetchGithubUserLists(token)
    await saveGithubUserListSnapshot(snapshot)
    return snapshot
  }, [])

  const loadGithubRepositoryData = useCallback(async (token: string) => {
    if (!token.trim()) {
      return null
    }
    if (githubRefreshPromiseRef.current) {
      return githubRefreshPromiseRef.current
    }

    githubRefreshStartedRef.current = true
    const requestId = ++githubRequestIdRef.current
    let isRequestActive = true
    setIsGithubLoading(true)
    setGithubError(null)
    setGithubRefreshProgress({
      starred: { status: 'loading', loaded: 0 },
      owned: { status: 'loading', loaded: 0 },
      forks: { status: 'pending', completed: 0, total: 0 },
    })
    const promise = (async () => {
      try {
        const data = await fetchGithubRepositories(token, {
          onProgress: (progress) => {
            if (isRequestActive && githubRequestIdRef.current === requestId) {
              setGithubRefreshProgress(progress)
            }
          },
        })
        if (githubRequestIdRef.current !== requestId) {
          return null
        }
        setGithubData(data)
        setGithubSettings((current) => ({ ...current, login: data.login }))
        void saveGithubRepositoryCache(data).catch(() => undefined)
        const nextHistory = recordGithubStarCounts(
          githubStarHistoryRef.current,
          data.login,
          data.starred,
          new Date(data.fetchedAt),
          new Date(),
        )
        try {
          await persistGithubStarHistory(nextHistory)
        } catch {
          showToast('Star 趋势保存失败')
        }
        return data
      } catch (error) {
        if (githubRequestIdRef.current !== requestId) {
          return null
        }
        setGithubError(error instanceof Error ? error.message : 'Github 仓库加载失败')
        return null
      } finally {
        isRequestActive = false
        if (githubRequestIdRef.current === requestId) {
          setIsGithubLoading(false)
          setGithubRefreshProgress(null)
        }
      }
    })().finally(() => {
      if (githubRefreshPromiseRef.current === promise) {
        githubRefreshPromiseRef.current = null
      }
    })
    githubRefreshPromiseRef.current = promise
    return promise
  }, [persistGithubStarHistory, showToast])

  const handleSaveGithubSettings = useCallback(async (token: string) => {
    const granted = await requestGithubHostPermission()
    if (!granted) {
      throw new Error('未授予 Github API 访问权限')
    }

    const login = await validateGithubToken(token)
    const nextSettings = { token: token.trim(), login }
    await saveGithubSettings(nextSettings)
    await Promise.all([clearGithubRepositoryCache(), clearGithubUserListSnapshot()])
    githubRequestIdRef.current += 1
    githubRefreshPromiseRef.current = null
    githubReverseMigrationPreparedRef.current = ''
    githubRefreshStartedRef.current = false
    setGithubSettings(nextSettings)
    setGithubData(null)
    setGithubError(null)
    setGithubRefreshProgress(null)
    void loadGithubRepositoryData(nextSettings.token)
  }, [loadGithubRepositoryData])

  const handleRemoveGithubSettings = useCallback(async () => {
    await Promise.all([clearGithubSettings(), clearGithubRepositoryCache(), clearGithubUserListSnapshot()])
    githubRequestIdRef.current += 1
    githubRefreshPromiseRef.current = null
    githubRefreshStartedRef.current = false
    setGithubSettings(defaultGithubSettings())
    setGithubData(null)
    setGithubError(null)
    setIsGithubLoading(false)
    setGithubRefreshProgress(null)
    setUiSettings((current) => {
      if (!isGithubContentView(current.activeContent)) {
        return current
      }
      const nextSettings = { ...current, activeContent: 'workspace' as const }
      void saveUiSettings(nextSettings).catch(() => showToast('默认空间保存失败'))
      return nextSettings
    })
  }, [showToast])

  const handleSelectGithub = useCallback((target: GithubContentView) => {
    updateActiveContent(target)
    if (!githubRefreshStartedRef.current && !isGithubLoading) {
      void loadGithubRepositoryData(githubSettings.token)
    }
  }, [githubSettings.token, isGithubLoading, loadGithubRepositoryData, updateActiveContent])

  const handleAddGithubRepositoryType = useCallback(async (name: string) => {
    await persistGithubRepositoryTypes(addGithubRepositoryType(githubRepositoryTypesRef.current, name))
  }, [persistGithubRepositoryTypes])

  const handleAddAndAssignGithubRepositoryType = useCallback(async (
    repository: GithubRepositoryData['starred'][number],
    name: string,
  ) => {
    const now = new Date()
    const typeKey = normalizeGithubRepositoryTypeName(name)
    const withType = addGithubRepositoryType(githubRepositoryTypesRef.current, name, now)
    const withAssignment = setGithubRepositoryTypeAssignment(
      withType,
      githubSettings.login || githubData?.login || '',
      repository,
      typeKey,
      true,
      now,
    )
    await persistGithubRepositoryTypes(withAssignment)
  }, [githubData?.login, githubSettings.login, persistGithubRepositoryTypes])

  const handleDeleteGithubRepositoryType = useCallback(async (typeKey: string) => {
    try {
      await persistGithubRepositoryTypes(deleteGithubRepositoryType(githubRepositoryTypesRef.current, typeKey))
      setWorkspaceDialog(null)
    } catch {
      showToast('仓库类型删除失败')
    }
  }, [persistGithubRepositoryTypes, showToast])

  const handleGithubRepositoryTypeEmojiChange = useCallback(async (enabled: boolean) => {
    await persistGithubRepositoryTypes(setGithubRepositoryTypeEmojiEnabled(
      githubRepositoryTypesRef.current,
      enabled,
    ))
  }, [persistGithubRepositoryTypes])

  const handleGithubRepositoryTypeAssignment = useCallback(async (
    repository: GithubRepositoryData['starred'][number],
    typeKey: string,
    selected: boolean,
  ) => {
    try {
      await persistGithubRepositoryTypes(setGithubRepositoryTypeAssignment(
        githubRepositoryTypesRef.current,
        githubSettings.login || githubData?.login || '',
        repository,
        typeKey,
        selected,
      ))
    } catch {
      showToast('仓库类型关联保存失败')
    }
  }, [
    githubData?.login,
    githubSettings.login,
    persistGithubRepositoryTypes,
    showToast,
  ])

  const handleRequestGithubUserListSync = useCallback(async () => {
    if (isGithubListSyncing) {
      return
    }
    if (!githubSettings.token) {
      showToast('请先配置 Github Token')
      return
    }
    if (!await loadGithubUserListReverseMigrationComplete(githubSettings.login)) {
      showToast('Github Lists 首次导入尚未完成，请稍后重试')
      return
    }

    setIsGithubListSyncing(true)
    try {
      const data = await loadGithubRepositoryData(githubSettings.token)
      if (!data) {
        throw new Error('Github 仓库加载失败')
      }
      const state = githubRepositoryTypesRef.current
      const selectedTypes = selectGithubRepositoryTypesForLists(
        state,
        data.login,
        data.starred,
      )
      githubUserListSyncSourceRef.current = {
        state,
        login: data.login,
        repositories: data.starred,
      }
      setWorkspaceDialog({ type: 'sync-github-user-lists', selectedTypes })
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Github Lists 同步预览加载失败')
    } finally {
      setIsGithubListSyncing(false)
    }
  }, [
    githubSettings.login,
    githubSettings.token,
    isGithubListSyncing,
    loadGithubRepositoryData,
    showToast,
  ])

  const handleSyncGithubUserLists = useCallback(async () => {
    if (isGithubListSyncing) {
      return
    }
    if (!githubSettings.token) {
      showToast('请先配置 Github Token')
      return
    }
    const source = githubUserListSyncSourceRef.current
    if (!source) {
      showToast('Github Lists 同步预览已失效，请重新打开')
      setWorkspaceDialog(null)
      return
    }

    setIsGithubListSyncing(true)
    try {
      const snapshot = await refreshGithubUserLists(githubSettings.token)

      const plan = buildGithubUserListMirrorPlan(
        source.state,
        source.login,
        source.repositories,
        snapshot,
      )
      const result = await applyGithubUserListMirrorPlan(plan, snapshot, source.repositories, {
        createList: (name) => createGithubUserList(githubSettings.token, name),
        deleteList: (listId) => deleteGithubUserList(githubSettings.token, listId),
        updateRepositoryLists: async (repositoryId, listIds) => {
          await updateGithubUserListsForRepository(githubSettings.token, repositoryId, listIds)
        },
      })

      await refreshGithubUserLists(githubSettings.token)
      const fallbackMessage = result.publicFallbackCount > 0
        ? `，${result.publicFallbackCount} 个 List 使用公开可见性`
        : ''
      showToast(
        `Github Lists 同步完成：新增 ${result.createdListCount}，删除 ${result.deletedListCount}，更新 ${result.updatedRepositoryCount} 个仓库${fallbackMessage}`,
      )
      githubUserListSyncSourceRef.current = null
      setWorkspaceDialog(null)
    } catch (error) {
      await refreshGithubUserLists(githubSettings.token).catch(() => undefined)
      showToast(error instanceof Error ? `${error.message}，可重新同步` : 'Github Lists 同步失败，可重新同步')
    } finally {
      setIsGithubListSyncing(false)
    }
  }, [
    githubSettings.token,
    isGithubListSyncing,
    refreshGithubUserLists,
    showToast,
  ])

  const updateFallbackEmoji = useCallback((fallbackEmoji: boolean) => {
    const nextSettings = { ...uiSettings, fallbackEmoji }
    setUiSettings(nextSettings)
    void saveUiSettings(nextSettings).catch(() => {
      setUiSettings((current) => ({ ...current, fallbackEmoji: !fallbackEmoji }))
      showToast('回退emoji设置保存失败')
    })
  }, [showToast, uiSettings])

  const updateFrequentSort = useCallback((frequentSort: boolean) => {
    const nextSettings = { ...uiSettings, frequentSort }
    setUiSettings(nextSettings)
    void saveUiSettings(nextSettings).catch(() => {
      setUiSettings((current) => ({ ...current, frequentSort: !frequentSort }))
      showToast('常用排序设置保存失败')
    })
  }, [showToast, uiSettings])

  const updateZentaoFilter = useCallback((
    zentaoAssignedToMeOnly: boolean,
    zentaoResolvedByMeOnly: boolean,
  ) => {
    const nextAssigned = zentaoResolvedByMeOnly ? false : zentaoAssignedToMeOnly
    const nextResolved = zentaoResolvedByMeOnly
    const saveOpId = ++zentaoFilterSaveOpIdRef.current
    const modeChanged = zentaoResolvedByMeOnlyRef.current !== nextResolved
    zentaoResolvedByMeOnlyRef.current = nextResolved

    if (modeChanged) {
      zentaoFetchSilentRef.current = false
      zentaoRequestIdRef.current += 1
      zentaoRefreshRef.current?.controller.abort()
      zentaoRefreshRef.current = null
      if (!nextResolved) {
        abortZentaoUnresolvedRefresh()
      }
      setZentaoError(null)
      if (isZentaoConfigured(zentaoSettings)) {
        setIsZentaoLoading(zentaoBugData?.resolvedByMeOnly !== nextResolved)
      }
    }

    const nextSettings: UiSettings = {
      ...uiSettings,
      zentaoAssignedToMeOnly: nextAssigned,
      zentaoResolvedByMeOnly: nextResolved,
    }
    setUiSettings((current) => ({
      ...current,
      zentaoAssignedToMeOnly: nextAssigned,
      zentaoResolvedByMeOnly: nextResolved,
    }))
    void saveUiSettings(nextSettings).then(
      () => {
        if (saveOpId > zentaoPersistedFilterOpIdRef.current) {
          zentaoPersistedFilterOpIdRef.current = saveOpId
          zentaoPersistedFilterRef.current = {
            zentaoAssignedToMeOnly: nextAssigned,
            zentaoResolvedByMeOnly: nextResolved,
          }
        }
      },
      () => {
        if (zentaoFilterSaveOpIdRef.current !== saveOpId) {
          return
        }
        const persisted = zentaoPersistedFilterRef.current
        const rollbackModeChanged = zentaoResolvedByMeOnlyRef.current !== persisted.zentaoResolvedByMeOnly
        zentaoResolvedByMeOnlyRef.current = persisted.zentaoResolvedByMeOnly
        if (rollbackModeChanged) {
          zentaoFetchSilentRef.current = false
          zentaoRequestIdRef.current += 1
          zentaoRefreshRef.current?.controller.abort()
          zentaoRefreshRef.current = null
          if (!persisted.zentaoResolvedByMeOnly) {
            abortZentaoUnresolvedRefresh()
          }
          setZentaoError(null)
          setIsZentaoLoading(false)
        }
        setUiSettings((current) => ({
          ...current,
          zentaoAssignedToMeOnly: persisted.zentaoAssignedToMeOnly,
          zentaoResolvedByMeOnly: persisted.zentaoResolvedByMeOnly,
        }))
        showToast('禅道筛选设置保存失败')
      },
    )
  }, [abortZentaoUnresolvedRefresh, showToast, uiSettings, zentaoBugData, zentaoSettings])

  const updateZentaoAssignedToMeOnly = useCallback((checked: boolean) => {
    updateZentaoFilter(checked, false)
  }, [updateZentaoFilter])

  const updateZentaoResolvedByMeOnly = useCallback((checked: boolean) => {
    updateZentaoFilter(false, checked)
  }, [updateZentaoFilter])

  const updateGithubStarredSort = useCallback((githubStarredSort: GithubStarredSort) => {
    setUiSettings((current) => {
      const nextSettings = { ...current, githubStarredSort }
      void saveUiSettings(nextSettings).catch(() => showToast('Github 排序保存失败'))
      return nextSettings
    })
  }, [showToast])

  const markS3Dirty = useCallback(async () => {
    if (Date.now() < suppressS3DirtyUntilRef.current) {
      return
    }

    const settings = await loadS3SyncSettings()
    const nextSettings = {
      ...settings,
      dirty: true,
      localWorkspaceVersion: Date.now(),
    }
    await updateS3SyncSettings(nextSettings)
  }, [updateS3SyncSettings])

  const recordBookmarkOpens = useCallback((bookmarkIds: Iterable<string>) => {
    const currentWorkspace = workspaceRef.current
    if (!currentWorkspace) {
      return
    }

    const nextWorkspace = incrementWorkspaceBookmarkClicks(currentWorkspace, bookmarkIds)
    workspaceRef.current = nextWorkspace
    setWorkspace(nextWorkspace)
    void saveWorkspaceClickStats(nextWorkspace).catch(() => {
      showToast('点击次数保存失败')
    })
    void markS3Dirty()
  }, [markS3Dirty, showToast])

  const resetBookmarkClickStats = useCallback((bookmarkId: string) => {
    const currentWorkspace = workspaceRef.current
    if (!currentWorkspace || !window.confirm('确定将这个标签最近 30 天的点击次数归零吗？')) {
      return
    }

    const nextWorkspace = resetWorkspaceBookmarkClickStats(currentWorkspace, bookmarkId)
    workspaceRef.current = nextWorkspace
    setWorkspace(nextWorkspace)
    void saveWorkspaceClickStats(nextWorkspace).catch(() => {
      showToast('点击次数重置失败')
    })
    void markS3Dirty()
    showToast('标签点击次数已归零')
  }, [markS3Dirty, showToast])

  const pushLocalToS3 = useCallback(async () => {
    const currentWorkspace = workspaceRef.current
    if (!currentWorkspace || isS3SyncingRef.current || !hasS3SyncSupport()) {
      return
    }

    const settings = await loadS3SyncSettings()
    setS3SyncSettings(settings)

    if (!isCompleteS3Config(settings.config)) {
      await updateS3SyncSettings({
        ...settings,
        lastError: '请先完成 S3 配置',
      })
      return
    }

    isS3SyncingRef.current = true
    setS3Operation('push')

    try {
      await syncGithubMetadataWithS3(settings.config)
      const backup = await uploadWorkspaceSnapshot(settings.config, currentWorkspace)
      await updateS3SyncSettings({
        ...settings,
        dirty: false,
        localWorkspaceVersion: backup.version,
        lastUploadedVersion: backup.version,
        conflictRemoteVersion: undefined,
        lastSyncedAt: new Date().toISOString(),
        lastError: undefined,
      })
      showToast('同步成功：本地已覆盖远程')
    } catch (error) {
      await updateS3SyncSettings({
        ...settings,
        lastError: error instanceof Error ? error.message : '本地覆盖远程失败',
      })
    } finally {
      isS3SyncingRef.current = false
      setS3Operation(null)
    }
  }, [showToast, syncGithubMetadataWithS3, updateS3SyncSettings])

  const pullRemoteFromS3 = useCallback(async () => {
    if (isS3SyncingRef.current || !hasS3SyncSupport()) {
      return
    }

    const settings = await loadS3SyncSettings()
    setS3SyncSettings(settings)

    if (!isCompleteS3Config(settings.config)) {
      await updateS3SyncSettings({
        ...settings,
        lastError: '请先完成 S3 配置',
      })
      return
    }

    isS3SyncingRef.current = true
    setS3Operation('pull')

    try {
      const remoteBackup = await fetchRemoteWorkspaceBackup(settings.config)
      if (!remoteBackup) {
        throw new Error('远端同步快照不存在')
      }

      await syncGithubMetadataWithS3(settings.config)
      suppressS3DirtyUntilRef.current = Date.now() + 3000
      await applyRemoteWorkspaceBackup(remoteBackup)
      await reloadWorkspace()
      await updateS3SyncSettings({
        ...settings,
        dirty: false,
        localWorkspaceVersion: remoteBackup.version,
        lastAppliedRemoteVersion: remoteBackup.version,
        conflictRemoteVersion: undefined,
        lastSyncedAt: new Date().toISOString(),
        lastError: undefined,
      })
      showToast('同步成功：远程已覆盖本地')
    } catch (error) {
      await updateS3SyncSettings({
        ...settings,
        lastError: error instanceof Error ? error.message : '远程覆盖本地失败',
      })
    } finally {
      isS3SyncingRef.current = false
      setS3Operation(null)
    }
  }, [reloadWorkspace, showToast, syncGithubMetadataWithS3, updateS3SyncSettings])

  const performAutoS3Sync = useCallback(async () => {
    if (isS3SyncingRef.current || !hasS3SyncSupport()) {
      return
    }

    const settings = await loadS3SyncSettings()
    setS3SyncSettings(settings)

    if (!settings.enabled || !isCompleteS3Config(settings.config)) {
      return
    }

    isS3SyncingRef.current = true

    try {
      await syncGithubMetadataWithS3(settings.config)
      const remoteBackup = await fetchRemoteWorkspaceBackup(settings.config)

      if (!remoteBackup) {
        const currentWorkspace = await loadState()
        setS3Operation('push')
        const backup = await uploadWorkspaceSnapshot(settings.config, currentWorkspace)
        await updateS3SyncSettings({
          ...settings,
          dirty: false,
          localWorkspaceVersion: backup.version,
          lastUploadedVersion: backup.version,
          conflictRemoteVersion: undefined,
          lastSyncedAt: new Date().toISOString(),
          lastError: undefined,
        })
        showToast('自动同步成功：本地已覆盖远程')
        return
      }

      if (!settings.localWorkspaceVersion) {
        await updateS3SyncSettings({
          ...settings,
          conflictRemoteVersion: remoteBackup.version,
          lastError: '请先手动同步一次，建立自动同步基线',
        })
        return
      }

      if (remoteBackup.version > settings.localWorkspaceVersion) {
        setS3Operation('pull')
        suppressS3DirtyUntilRef.current = Date.now() + 3000
        await applyRemoteWorkspaceBackup(remoteBackup)
        await reloadWorkspace()
        await updateS3SyncSettings({
          ...settings,
          dirty: false,
          localWorkspaceVersion: remoteBackup.version,
          lastAppliedRemoteVersion: remoteBackup.version,
          conflictRemoteVersion: undefined,
          lastSyncedAt: new Date().toISOString(),
          lastError: undefined,
        })
        showToast('自动同步成功：远程已覆盖本地')
        return
      }

      if (settings.localWorkspaceVersion > remoteBackup.version) {
        const currentWorkspace = await loadState()
        setS3Operation('push')
        const backup = await uploadWorkspaceSnapshot(settings.config, currentWorkspace)
        await updateS3SyncSettings({
          ...settings,
          dirty: false,
          localWorkspaceVersion: backup.version,
          lastUploadedVersion: backup.version,
          conflictRemoteVersion: undefined,
          lastSyncedAt: new Date().toISOString(),
          lastError: undefined,
        })
        showToast('自动同步成功：本地已覆盖远程')
        return
      }

      await updateS3SyncSettings({
        ...settings,
        dirty: false,
        conflictRemoteVersion: undefined,
        lastSyncedAt: new Date().toISOString(),
        lastError: undefined,
      })
    } catch (error) {
      await updateS3SyncSettings({
        ...settings,
        lastError: error instanceof Error ? error.message : '自动同步失败',
      })
    } finally {
      isS3SyncingRef.current = false
      setS3Operation(null)
    }
  }, [reloadWorkspace, showToast, syncGithubMetadataWithS3, updateS3SyncSettings])

  const performS3Backup = useCallback(async () => {
    const currentWorkspace = workspaceRef.current
    if (!currentWorkspace || isS3SyncingRef.current || !hasS3SyncSupport()) {
      return
    }

    const settings = await loadS3SyncSettings()
    setS3SyncSettings(settings)

    if (!isCompleteS3Config(settings.config)) {
      await updateS3SyncSettings({
        ...settings,
        lastError: '请先完成 S3 配置',
      })
      return
    }

    isS3SyncingRef.current = true
    setS3Operation('backup')

    try {
      await uploadBackupOnly(settings.config, currentWorkspace)
      await updateS3SyncSettings({
        ...settings,
        lastBackedUpAt: new Date().toISOString(),
        lastError: undefined,
      })
      showToast('备份成功')
    } catch (error) {
      await updateS3SyncSettings({
        ...settings,
        lastError: error instanceof Error ? error.message : 'S3 备份失败',
      })
    } finally {
      isS3SyncingRef.current = false
      setS3Operation(null)
    }
  }, [showToast, updateS3SyncSettings])

  const performGithubRepositoryTypeS3Backup = useCallback(async () => {
    if (isS3SyncingRef.current || !hasS3SyncSupport()) {
      return
    }

    const settings = await loadS3SyncSettings()
    setS3SyncSettings(settings)
    if (!isCompleteS3Config(settings.config)) {
      await updateS3SyncSettings({
        ...settings,
        lastError: '请先完成 S3 配置',
      })
      return
    }

    isS3SyncingRef.current = true
    setS3Operation('github-types-backup')
    try {
      await uploadGithubRepositoryTypeBackup(
        settings.config,
        githubRepositoryTypesRef.current,
      )
      await updateS3SyncSettings({ ...settings, lastError: undefined })
      showToast('仓库类型已备份到 S3')
    } catch (error) {
      await updateS3SyncSettings({
        ...settings,
        lastError: error instanceof Error ? error.message : '仓库类型 S3 备份失败',
      })
    } finally {
      isS3SyncingRef.current = false
      setS3Operation(null)
    }
  }, [showToast, updateS3SyncSettings])

  useEffect(() => {
    let isMounted = true

    const bootstrap = async () => {
      try {
        const [savedState, liveTabs, savedS3SyncSettings, savedUiSettings, savedGithubSettings, cachedGithubData, savedGithubStarHistory, savedGithubRepositoryTypePreferences, savedGithubRepositoryTypes, savedGitlabConfigs, cachedGitlabData, savedEmailSettings, savedZentaoSettings] = await Promise.all([
          loadState(),
          getOpenTabs(),
          loadS3SyncSettings(),
          loadUiSettings(),
          loadGithubSettings(),
          loadGithubRepositoryCache(),
          loadGithubStarHistory(),
          loadGithubRepositoryTypePreferences(),
          loadGithubRepositoryTypeState(),
          loadGitlabConfigs(),
          loadGitlabProjectCaches(),
          loadEmailSettings(),
          loadZentaoSettings(),
        ])

        if (!isMounted) {
          return
        }

        setWorkspace(savedState)
        setBrowserTabs(liveTabs)
        setS3SyncSettings(savedS3SyncSettings)
        const hasSelectedGitlabConfig = savedGitlabConfigs.some(
          (config) => config.id === savedUiSettings.activeGitlabConfigId,
        )
        const nextUiSettings = (
          (isGithubContentView(savedUiSettings.activeContent) && !savedGithubSettings.token)
          || (savedUiSettings.activeContent === 'gitlab' && !hasSelectedGitlabConfig)
          || (savedUiSettings.activeContent === 'email' && !isEmailConfigured(savedEmailSettings))
          || (savedUiSettings.activeContent === 'zentao' && !isZentaoConfigured(savedZentaoSettings))
        )
          ? { ...savedUiSettings, activeContent: 'workspace' as const, activeGitlabConfigId: undefined }
          : savedUiSettings
        setUiSettings(nextUiSettings)
        const persistedZentaoResolvedByMeOnly = nextUiSettings.zentaoResolvedByMeOnly
        const persistedZentaoAssignedToMeOnly = !persistedZentaoResolvedByMeOnly && nextUiSettings.zentaoAssignedToMeOnly
        zentaoResolvedByMeOnlyRef.current = persistedZentaoResolvedByMeOnly
        zentaoPersistedFilterRef.current = {
          zentaoAssignedToMeOnly: persistedZentaoAssignedToMeOnly,
          zentaoResolvedByMeOnly: persistedZentaoResolvedByMeOnly,
        }
        setGithubSettings(savedGithubSettings)
        githubStarHistoryRef.current = savedGithubStarHistory
        setGithubStarHistory(savedGithubStarHistory)
        githubRepositoryTypesRef.current = savedGithubRepositoryTypes
        setGithubRepositoryTypes(savedGithubRepositoryTypes)
        githubRepositoryTypePreferenceRef.current = savedGithubRepositoryTypePreferences.emojiEnabled
        gitlabConfigsRef.current = savedGitlabConfigs
        setGitlabConfigs(savedGitlabConfigs)
        setGitlabDataByConfigId(Object.fromEntries(
          Object.entries(cachedGitlabData).filter(([configId]) => (
            savedGitlabConfigs.some((config) => config.id === configId)
          )),
        ))
        emailSettingsRef.current = savedEmailSettings
        setEmailSettings(savedEmailSettings)
        setZentaoSettings(savedZentaoSettings)
        if (
          savedGithubSettings.token
          && cachedGithubData
          && (!savedGithubSettings.login || cachedGithubData.login === savedGithubSettings.login)
        ) {
          setGithubData(cachedGithubData)
        }
        setWorkspaceError(null)
      } catch (error) {
        if (!isMounted) {
          return
        }

        setWorkspaceError(error instanceof Error ? error.message : '工作台载入失败')
      }
      hasLoadedRef.current = true
      setIsReady(true)
    }

    void bootstrap()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!isReady || !isGithubActive || !githubSettings.token) {
      return
    }
    void loadGithubRepositoryData(githubSettings.token)
  }, [
    githubSettings.token,
    isGithubActive,
    isReady,
    loadGithubRepositoryData,
  ])

  useEffect(() => {
    if (!isReady || uiSettings.activeContent !== 'gitlab' || !uiSettings.activeGitlabConfigId) {
      return
    }
    const config = gitlabConfigs.find((candidate) => candidate.id === uiSettings.activeGitlabConfigId)
    if (!config || gitlabRefreshStartedRef.current.has(config.id)) {
      return
    }
    void loadGitlabProjectData(config)
  }, [gitlabConfigs, isReady, loadGitlabProjectData, uiSettings.activeContent, uiSettings.activeGitlabConfigId])

  useEffect(() => () => {
    emailRefreshAbortRef.current?.abort()
  }, [])

  useEffect(() => {
    if (isReady && isEmailConfigured(emailSettings)) {
      return pollUnreadEmailCount(emailSettings, setEmailUnreadCount)
    }
  }, [emailSettings, isReady])

  useEffect(() => {
    if (!isReady || uiSettings.activeContent !== 'email' || !isEmailConfigured(emailSettings)) {
      return
    }
    void loadInboxEmailData(emailSettings)
  }, [emailSettings, isReady, loadInboxEmailData, uiSettings.activeContent])

  useEffect(() => {
    if (!isReady || !isZentaoConfigured(zentaoSettings)) return
    const timer = setInterval(() => refreshZentaoData(true), 60_000)
    return () => {
      clearInterval(timer)
      zentaoRefreshRef.current?.controller.abort()
      zentaoRefreshRef.current = null
      abortZentaoUnresolvedRefresh()
    }
  }, [abortZentaoUnresolvedRefresh, isReady, refreshZentaoData, zentaoSettings])

  useEffect(() => {
    if (isReady && isZentaoConfigured(zentaoSettings) && zentaoBugs === null) {
      const silent = zentaoFetchSilentRef.current
      zentaoFetchSilentRef.current = true
      void loadZentaoBugData(silent)
    }
  }, [isReady, loadZentaoBugData, zentaoBugs, zentaoSettings])

  useEffect(() => {
    if (isReady && isZentaoConfigured(zentaoSettings) && zentaoResolvedByMeOnly && zentaoUnresolvedBugs === null) {
      void loadZentaoUnresolvedBugs()
    }
  }, [isReady, loadZentaoUnresolvedBugs, zentaoResolvedByMeOnly, zentaoSettings, zentaoUnresolvedBugs])

  useEffect(() => {
    if (!workspace || !hasLoadedRef.current) {
      return
    }

    workspaceRef.current = workspace
    void saveState(workspace)
  }, [workspace])

  useEffect(() => {
    const login = githubSettings.login.trim().toLowerCase()
    if (
      !isReady
      || !login
      || !githubSettings.token
      || githubReverseMigrationPreparedRef.current === login
    ) {
      return
    }

    githubReverseMigrationPreparedRef.current = login
    void (async () => {
      try {
        if (await loadGithubUserListReverseMigrationComplete(login)) {
          return
        }
        const [data, snapshot] = await Promise.all([
          loadGithubRepositoryData(githubSettings.token),
          refreshGithubUserLists(githubSettings.token),
        ])
        if (!data) {
          throw new Error('Github 仓库加载失败')
        }
        const migrated = mergeGithubUserListsIntoRepositoryTypes(
          githubRepositoryTypesRef.current,
          snapshot,
          data.starred,
          githubRepositoryTypePreferenceRef.current,
        )
        await persistGithubRepositoryTypes(migrated)
        await saveGithubUserListReverseMigrationComplete(login)
        if (Object.keys(snapshot.lists).length > 0) {
          showToast('Github Lists 已合并回本地仓库类型')
        }
      } catch (error) {
        githubReverseMigrationPreparedRef.current = ''
        showToast(error instanceof Error ? error.message : 'Github Lists 导入失败')
      }
    })()
  }, [
    githubSettings.login,
    githubSettings.token,
    isReady,
    loadGithubRepositoryData,
    persistGithubRepositoryTypes,
    refreshGithubUserLists,
    showToast,
  ])

  useEffect(() => {
    if (!toastMessage) {
      return
    }

    const timer = window.setTimeout(() => {
      setToastMessage(null)
    }, 2600)

    return () => {
      window.clearTimeout(timer)
    }
  }, [toastMessage])

  useEffect(() => {
    const unsubscribe = subscribeToWorkspaceChanges(() => {
      void markS3Dirty()
      void reloadWorkspace()
    })

    return unsubscribe
  }, [markS3Dirty, reloadWorkspace])

  useEffect(() => {
    if (!s3SyncSettings.enabled || !isCompleteS3Config(s3SyncSettings.config)) {
      return
    }

    const timer = window.setInterval(() => {
      void performAutoS3Sync()
    }, S3_AUTO_SYNC_INTERVAL_MS)

    return () => {
      window.clearInterval(timer)
    }
  }, [performAutoS3Sync, s3SyncSettings.config, s3SyncSettings.enabled])

  useEffect(() => {
    const refreshTabs = async () => {
      const tabs = await getOpenTabs()
      const iconCacheChanged = await cacheBrowserTabFavicons(tabs)
      setBrowserTabs(tabs)
      if (iconCacheChanged) {
        await reloadWorkspace()
      }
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
  }, [reloadWorkspace])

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

      event.preventDefault()
      event.stopPropagation()
      setSpaceMenuOpenId(null)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown, true)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown, true)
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

  const activeGitlabConfig = useMemo(
    () => gitlabConfigs.find((config) => config.id === uiSettings.activeGitlabConfigId) ?? null,
    [gitlabConfigs, uiSettings.activeGitlabConfigId],
  )

  const filteredGroups = useMemo(() => {
    if (!activeSpace) {
      return []
    }

    const groups =
      uiSettings.frequentSort ?
        activeSpace.groups.map((group) => ({
          ...group,
          items: sortBookmarksByTotal(group.items),
        }))
      : activeSpace.groups
    const query = searchQuery.trim().toLowerCase()
    if (!query) {
      return groups
    }

    return groups
      .map((group) => {
        const matchedItems = group.items.filter((item) =>
          item.name.toLowerCase().includes(query),
        )
        return {
          ...group,
          items: matchedItems,
        }
      })
      .filter((group) => group.items.length > 0)
  }, [activeSpace, searchQuery, uiSettings.frequentSort])

  const browserTabCount = browserTabs.length
  const collectableBrowserTabCount = browserTabs.filter((tab) => !tab.pinned).length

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
      })
      return
    }

    if (data?.type === 'group') {
      setActiveDragItem({
        type: 'group',
        group: data.group as Group,
      })
      return
    }

    if (data?.type === 'saved-tab') {
      setActiveDragItem({
        type: 'saved-tab',
        bookmark: data.bookmark as Bookmark,
        groupId: String(data.groupId),
      })
      return
    }

    setActiveDragItem(null)
  }

  const onDragEnd = async (event: DragEndEvent) => {
    const activeData = event.active.data.current
    const overData = event.over?.data.current
    setActiveDragItem(null)

    if (!workspace || !activeData || !overData) {
      return
    }

    if (activeData.type === 'space' && overData.type === 'space') {
      const activeSpaceId = String(activeData.spaceId)
      const overSpaceId = String(overData.spaceId)
      const oldIndex = workspace.spaces.findIndex((space) => space.id === activeSpaceId)
      const newIndex = workspace.spaces.findIndex((space) => space.id === overSpaceId)

      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
        return
      }

      setWorkspace(moveSpaceToIndex(workspace, activeSpaceId, newIndex))

      if (hasBookmarkSync()) {
        await moveSpaceNode(activeSpaceId, getBookmarkApiSortIndex(oldIndex, newIndex))
        await reloadWorkspace()
      }
      return
    }

    if (!activeSpace) {
      return
    }

    if (activeData.type === 'group' && overData.type === 'group') {
      const activeGroupId = String(activeData.groupId)
      const overGroupId = String(overData.groupId)
      const oldIndex = activeSpace.groups.findIndex((group) => group.id === activeGroupId)
      const newIndex = activeSpace.groups.findIndex((group) => group.id === overGroupId)

      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
        return
      }

      setWorkspace(moveGroupToIndex(workspace, activeSpace.id, activeGroupId, newIndex))

      if (hasBookmarkSync()) {
        await moveBookmarkNode(
          activeGroupId,
          activeSpace.id,
          getBookmarkApiSortIndex(oldIndex, newIndex),
        )
        await reloadWorkspace()
      }
      return
    }

    if (activeData.type !== 'browser-tab' && activeData.type !== 'saved-tab') {
      return
    }

    const target = resolveSortableBookmarkTarget(activeSpace, overData)
    if (!target) {
      return
    }

    if (activeData.type === 'browser-tab') {
      const tab = activeData.tab as BrowserTab
      const bookmark = createBookmarkFromTab(tab)
      const nextWorkspace = insertBookmark(
        workspace,
        activeSpace.id,
        target.groupId,
        target.index,
        bookmark,
      )

      setWorkspace(nextWorkspace)

      try {
        if (hasBookmarkSync()) {
          await addBookmarkToGroup(target.groupId, bookmark, target.index)
          await saveState(expandGroupInWorkspace(nextWorkspace, activeSpace.id, target.groupId))
          await reloadWorkspace()
        }

        await removeBrowserTab(tab.id)
        showToast(`已收纳到「${getGroupName(activeSpace, target.groupId)}」`)
      } finally {
        setBrowserTabs(await getOpenTabs())
      }
      return
    }

    const bookmark = activeData.bookmark as Bookmark
    const sourceGroupId = String(activeData.groupId)
    const sourceGroup = activeSpace.groups.find((group) => group.id === sourceGroupId)
    const oldIndex = sourceGroup?.items.findIndex((item) => item.id === bookmark.id) ?? -1

    if (uiSettings.frequentSort && sourceGroupId === target.groupId) {
      return
    }

    const moved = sourceGroupId !== target.groupId || oldIndex !== target.index

    if (!moved || oldIndex === -1) {
      return
    }

    const nextWorkspace = moveSavedTabToIndex(
      workspace,
      activeSpace.id,
      bookmark.id,
      sourceGroupId,
      target.groupId,
      target.index,
    )
    setWorkspace(nextWorkspace)

    if (hasBookmarkSync()) {
      const bookmarkApiIndex =
        sourceGroupId === target.groupId
          ? getBookmarkApiSortIndex(oldIndex, target.index)
          : target.index
      await moveBookmarkNode(bookmark.id, target.groupId, bookmarkApiIndex)
      await saveState(expandGroupInWorkspace(nextWorkspace, activeSpace.id, target.groupId))
      await reloadWorkspace()
    }

    showToast(`已移动到「${getGroupName(activeSpace, target.groupId)}」`)
  }

  const onDragCancel = () => {
    setActiveDragItem(null)
  }

  const handleAddSpace = async (name: string) => {
    const trimmed = name.trim()
    if (!trimmed) {
      return
    }

    if (hasBookmarkSync()) {
      const spaceNode = await addSpaceToBookmarks(trimmed)
      await reloadWorkspace()
      setWorkspace((current) => (current ? { ...current, activeSpaceId: spaceNode.id } : current))
      setWorkspaceDialog(null)
      return
    }

    setWorkspace((current) => {
      if (!current) {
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

  const handleAddGroup = async (name: string) => {
    if (!activeSpace) {
      return
    }

    const trimmed = name.trim()
    if (!trimmed) {
      return
    }

    if (hasBookmarkSync()) {
      await addGroupToBookmarks(activeSpace.id, trimmed)
      await reloadWorkspace()
      setWorkspaceDialog(null)
      return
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

  const handleAddBookmark = async (groupId: string, draft: BookmarkDraft) => {
    if (!activeSpace) {
      return
    }

    try {
      const bookmark = createBookmarkFromDraft(draft)

      if (hasBookmarkSync()) {
        await addBookmarkToGroup(groupId, bookmark)
        await reloadWorkspace()
        setWorkspaceDialog(null)
        return
      }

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
    const tabsToCollect = browserTabs.filter((tab) => !tab.pinned)

    if (!workspace || !activeSpace || tabsToCollect.length === 0) {
      return
    }

    const group: Group = {
      id: crypto.randomUUID(),
      name: formatTimestampGroupName(new Date()),
      collapsed: false,
      items: tabsToCollect.map(createBookmarkFromTab),
    }

    if (hasBookmarkSync()) {
      const groupNode = await addGroupToBookmarks(activeSpace.id, group.name)

      for (const item of group.items) {
        await addBookmarkToGroup(groupNode.id, item)
      }

      try {
        await Promise.allSettled(tabsToCollect.map((tab) => removeBrowserTab(tab.id)))
      } finally {
        await reloadWorkspace()
        const tabs = await getOpenTabs()
        setBrowserTabs(tabs)
      }

      return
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

  const handleUpdateBookmark = async (
    sourceSpaceId: string,
    sourceGroupId: string,
    bookmarkId: string,
    draft: BookmarkDraft,
    targetSpaceId: string,
    targetGroupId: string,
  ) => {
    if (!workspace) {
      return
    }

    const sourceSpace = findSpace(workspace, sourceSpaceId)
    const targetSpace = findSpace(workspace, targetSpaceId)
    const bookmark = sourceSpace
      ? findBookmark(sourceSpace, sourceGroupId, bookmarkId)?.bookmark
      : null
    const targetGroup = targetSpace ? findGroup(targetSpace, targetGroupId) : null
    if (!bookmark || !targetGroup) {
      return
    }

    try {
      if (hasBookmarkSync()) {
        await updateBookmarkNodeFromDraft(bookmarkId, draft)
        if (sourceGroupId !== targetGroupId) {
          await moveBookmarkNode(bookmarkId, targetGroupId, targetGroup.items.length)
        }
        await reloadWorkspace()
        setWorkspaceDialog(null)
        return
      }

      const nextBookmark = updateBookmarkFromDraft(bookmark, draft)

      setWorkspace((current) => {
        if (!current) {
          return current
        }

        return updateAndRelocateBookmark(
          current,
          sourceSpaceId,
          sourceGroupId,
          targetSpaceId,
          targetGroupId,
          nextBookmark,
        )
      })

      setWorkspaceDialog(null)
    } catch {
      return
    }
  }

  const handleRemoveBookmark = async (groupId: string, bookmarkId: string) => {
    if (hasBookmarkSync()) {
      await removeBookmarkNode(bookmarkId)
      await reloadWorkspace()
      setWorkspaceDialog(null)
      return
    }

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

    setWorkspaceDialog(null)
  }

  const handleRenameGroup = async (groupId: string, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) {
      return
    }

    if (hasBookmarkSync()) {
      await renameBookmarkNode(groupId, trimmed)
      await reloadWorkspace()
      return
    }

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
                  group.id === groupId ? { ...group, name: trimmed } : group,
                ),
              }
            : space,
        ),
      }
    })
  }

  const handleDeleteGroup = async (groupId: string) => {
    if (hasBookmarkSync()) {
      await removeBookmarkTreeNode(groupId)
      await reloadWorkspace()
      setWorkspaceDialog(null)
      return
    }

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
                groups: space.groups.filter((group) => group.id !== groupId),
              }
            : space,
        ),
      }
    })

    setWorkspaceDialog(null)
  }

  const handleMoveGroupToSpace = async (groupId: string, targetSpaceId: string) => {
    if (hasBookmarkSync()) {
      const targetSpace = workspace?.spaces.find((space) => space.id === targetSpaceId)
      await moveBookmarkNode(groupId, targetSpaceId, targetSpace?.groups.length ?? 0)
      await reloadWorkspace()
      return
    }

    setWorkspace((current) => {
      if (!current) {
        return current
      }

      return moveGroupToSpace(current, current.activeSpaceId, groupId, targetSpaceId)
    })
  }

  const handleOpenGroup = (group: Group) => {
    recordBookmarkOpens(group.items.map((item) => item.id))
    void openUrlsInBackground(group.items.map((item) => item.url))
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

  const handleOrganizeOpenTabs = useCallback(async () => {
    try {
      const tabs = await organizeOpenTabsByDomain()
      setBrowserTabs(tabs)
    } catch {
      showToast('整理标签失败')
    }
  }, [showToast])

  const handleGroupOpenTabs = useCallback(async () => {
    try {
      const tabs = await groupOpenTabsByDomain()
      setBrowserTabs(tabs)
    } catch {
      showToast('分组/解散标签失败')
    }
  }, [showToast])

  useEffect(() => {
    let isMounted = true

    const refreshShortcuts = async () => {
      const [organizeShortcut, groupShortcut] = await Promise.all([
        getOrganizeTabsShortcut(),
        getGroupTabsShortcut(),
      ])
      if (isMounted) {
        setOrganizeTabsShortcut(organizeShortcut)
        setGroupTabsShortcut(groupShortcut)
      }
    }

    void refreshShortcuts()
    window.addEventListener('focus', refreshShortcuts)

    return () => {
      isMounted = false
      window.removeEventListener('focus', refreshShortcuts)
    }
  }, [])

  const handleRenameSpace = async (spaceId: string, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) {
      return
    }

    if (hasBookmarkSync()) {
      await renameBookmarkNode(spaceId, trimmed)
      await reloadWorkspace()
      setWorkspaceDialog(null)
      setSpaceMenuOpenId(null)
      return
    }

    setWorkspace((current) => {
      if (!current) {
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

  const handleDeleteSpace = async (spaceId: string) => {
    if (hasBookmarkSync()) {
      await removeBookmarkTreeNode(spaceId)
      await reloadWorkspace()
      setSpaceMenuOpenId(null)
      setWorkspaceDialog(null)
      return
    }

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

  const handleExportWorkspaceBackup = async () => {
    if (!workspace) {
      return
    }

    const normalizedWorkspace = await saveWorkspaceClickStats(workspace)
    workspaceRef.current = normalizedWorkspace
    setWorkspace(normalizedWorkspace)
    const backup = exportWorkspaceBackup(normalizedWorkspace)
    const blob = new Blob([`${JSON.stringify(backup, null, 2)}\n`], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')

    anchor.href = url
    anchor.download = `mytab-backup-${formatDateForFileName(new Date())}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const handleImportWorkspaceBackup = async (file: File | null) => {
    if (!file) {
      return
    }

    try {
      const text = await file.text()
      const nextWorkspace = importWorkspaceBackup(JSON.parse(text))
      const shouldImport = window.confirm(
        hasBookmarkSync() ?
          `导入后会清空 mytab 同步目录中的全部收藏夹项目，并导入 ${nextWorkspace.spaces.length} 个空间。确认继续吗？`
        : `导入后会替换当前全部空间。确认导入 ${nextWorkspace.spaces.length} 个空间吗？`,
      )

      if (!shouldImport) {
        return
      }

      if (hasBookmarkSync()) {
        await replaceSyncRootWithWorkspace(nextWorkspace)
        await reloadWorkspace()
      } else {
        setWorkspace(nextWorkspace)
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '导入失败')
    } finally {
      if (backupFileInputRef.current) {
        backupFileInputRef.current.value = ''
      }
    }
  }

  const handleExportGithubRepositoryTypes = () => {
    downloadJsonFile(
      githubRepositoryTypesRef.current,
      `mytab-github-repository-types-${formatDateForFileName(new Date())}.json`,
    )
  }

  const handleImportGithubRepositoryTypes = async (file: File | null) => {
    if (!file) {
      return
    }
    try {
      const importedState = prepareGithubRepositoryTypeImport(
        JSON.parse(await file.text()),
        new Date(),
      )
      setWorkspaceDialog({
        type: 'import-github-repository-types',
        state: importedState,
        summary: summarizeGithubRepositoryTypes(importedState),
      })
    } catch (error) {
      showToast(error instanceof Error ? error.message : '仓库类型导入失败')
    } finally {
      if (githubRepositoryTypeFileInputRef.current) {
        githubRepositoryTypeFileInputRef.current.value = ''
      }
    }
  }

  const confirmImportGithubRepositoryTypes = async (importedState: GithubRepositoryTypeState) => {
    if (isGithubRepositoryTypeImporting) {
      return
    }
    setIsGithubRepositoryTypeImporting(true)
    try {
      const merged = mergeGithubRepositoryTypeStates(
        githubRepositoryTypesRef.current,
        importedState,
      )
      await persistGithubRepositoryTypes(merged)
      setWorkspaceDialog(null)
      const summary = summarizeGithubRepositoryTypes(importedState)
      showToast(`已导入 ${summary.activeTypeCount} 个仓库类型`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : '仓库类型导入失败')
    } finally {
      setIsGithubRepositoryTypeImporting(false)
    }
  }

  const handleSaveS3SyncSettings = async (config: S3SyncConfig, enabled: boolean) => {
    try {
      const granted = await requestS3HostPermission(config)
      if (!granted) {
        throw new Error('未授予 S3 Endpoint 访问权限')
      }

      await testS3Config(config)
      await updateS3SyncSettings({
        ...s3SyncSettings,
        enabled,
        config,
        conflictRemoteVersion: undefined,
        lastError: undefined,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'S3 同步设置保存失败'
      await updateS3SyncSettings({
        ...s3SyncSettings,
        enabled: false,
        config,
        lastError: message,
      })
      throw new Error(message, { cause: error })
    }
  }

  if (!isReady || !workspace || !activeSpace) {
    if (isReady && workspaceError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--canvas)] px-6">
          <div className="max-w-sm rounded-md bg-[var(--surface)] p-4 text-sm shadow-[var(--card-shadow)]">
            <div className="font-medium text-[var(--text-strong)]">收藏夹同步不可用</div>
            <p className="mt-2 leading-5 text-[var(--muted)]">{workspaceError}</p>
            <button
              type="button"
              onClick={() => void reloadWorkspace()}
              className="mt-3 inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white"
            >
              重试
            </button>
          </div>
        </div>
      )
    }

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
    <FallbackEmojiContext.Provider value={uiSettings.fallbackEmoji}>
    <DndContext
      autoScroll={{ enabled: false, layoutShiftCompensation: false }}
      sensors={sensors}
      collisionDetection={dragCollisionDetection}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--surface)] focus:px-3 focus:py-2 focus:text-sm"
      >
        跳到内容
      </a>

      {toastMessage ? (
        <div className="fixed right-4 top-4 z-[90] rounded-md bg-[var(--text-strong)] px-3 py-2 text-[13px] font-medium text-white shadow-[var(--card-shadow-strong)]">
          {toastMessage}
        </div>
      ) : null}

      <div className="h-screen overflow-hidden bg-[var(--canvas)] text-[var(--text)]">
        <div className="grid h-screen min-w-[960px] grid-cols-[200px_1fr_260px] overflow-hidden">
          <aside className="flex h-screen min-h-0 flex-col overflow-hidden bg-[var(--sidebar)]">
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2">
              <h1 className="text-[14px] font-semibold text-[var(--text-strong)]">
                空间
              </h1>
              <div className="flex items-center gap-1">
                {s3SyncSettings.dirty ? (
                  <div
                    aria-label="有本机改动未同步"
                    className="group/dirty-sync relative inline-flex size-7 items-center justify-center rounded-md text-amber-700"
                  >
                    <CircleAlert className="size-3.5 text-amber-700" />
                    <div className="pointer-events-none absolute right-0 top-[calc(100%+0.375rem)] z-[80] whitespace-nowrap rounded-md bg-[var(--text-strong)] px-2 py-1 text-[12px] font-medium text-white opacity-0 shadow-[var(--card-shadow-strong)] transition-opacity duration-150 group-hover/dirty-sync:opacity-100 group-focus-within/dirty-sync:opacity-100">
                      有本机改动未同步
                    </div>
                  </div>
                ) : null}
                <PlainIconButton ariaLabel="新建空间" onClick={() => setWorkspaceDialog({ type: 'create-space' })}>
                  <Plus className="size-3.5" />
                </PlainIconButton>
                <button
                  type="button"
                  aria-label="设置"
                  aria-current={activeContent === 'settings' ? 'page' : undefined}
                  onClick={() => updateActiveContent('settings')}
                  className={clsx(
                    'inline-flex size-7 items-center justify-center rounded-md transition-[background-color,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                    activeContent === 'settings'
                      ? 'bg-[var(--nav-active)] text-[var(--text-strong)]'
                      : 'text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--text-strong)]',
                  )}
                >
                  <Settings className="size-3.5" />
                </button>
              </div>
              <input
                ref={backupFileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => void handleImportWorkspaceBackup(event.currentTarget.files?.[0] ?? null)}
              />
              <input
                ref={githubRepositoryTypeFileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => void handleImportGithubRepositoryTypes(event.currentTarget.files?.[0] ?? null)}
              />
            </div>

            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              {(workspace.unsupportedItemCount ?? 0) > 0 ? (
                <div className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[12px] leading-5 text-amber-900">
                  同步目录下有 {workspace.unsupportedItemCount} 个未同步项目，请移动到分组内。
                </div>
              ) : null}
              <div className="space-y-1">
                <SortableContext
                  items={workspace.spaces.map((space) => spaceSortableId(space.id))}
                  strategy={verticalListSortingStrategy}
                >
                  {workspace.spaces.map((space) => (
                    <SpaceCard
                      key={space.id}
                      isActive={activeContent === 'workspace' && workspace.activeSpaceId === space.id}
                      isDeletingDisabled={workspace.spaces.length <= 1}
                      isMenuOpen={spaceMenuOpenId === space.id}
                      onDelete={() => {
                        setSpaceMenuOpenId(null)
                        setWorkspaceDialog({ type: 'delete-space', spaceId: space.id })
                      }}
                      onOpenMenu={() =>
                        setSpaceMenuOpenId((current) => (current === space.id ? null : space.id))
                      }
                      onSelect={() => {
                        updateActiveContent('workspace')
                        setWorkspace((current) =>
                          current ? { ...current, activeSpaceId: space.id } : current,
                        )
                      }}
                      onStartRename={() => {
                        setSpaceMenuOpenId(null)
                        setWorkspaceDialog({ type: 'rename-space', spaceId: space.id })
                      }}
                      space={space}
                    />
                  ))}
                </SortableContext>
                {githubSettings.token || gitlabConfigs.length > 0 || isEmailConfigured(emailSettings) || isZentaoConfigured(zentaoSettings) ? (
                  <div className="mt-2 border-t border-black/6 pt-2">
                    {githubSettings.token ? (
                      <>
                        <button
                          type="button"
                          aria-current={activeContent === 'github-stars' ? 'page' : undefined}
                          onClick={() => handleSelectGithub('github-stars')}
                          className={clsx(
                            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] font-medium transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                            activeContent === 'github-stars'
                              ? 'bg-[var(--nav-active)] text-[var(--text-strong)]'
                              : 'text-[var(--muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)]',
                          )}
                        >
                          <Star className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Github Stars</span>
                        </button>
                        <button
                          type="button"
                          aria-current={activeContent === 'github-repos' ? 'page' : undefined}
                          onClick={() => handleSelectGithub('github-repos')}
                          className={clsx(
                            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] font-medium transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                            activeContent === 'github-repos'
                              ? 'bg-[var(--nav-active)] text-[var(--text-strong)]'
                              : 'text-[var(--muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)]',
                          )}
                        >
                          <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Github Repos</span>
                        </button>
                      </>
                    ) : null}
                    {gitlabConfigs.map((config) => {
                      const isActive = activeContent === 'gitlab' && activeGitlabConfig?.id === config.id
                      return (
                        <button
                          key={config.id}
                          type="button"
                          aria-current={isActive ? 'page' : undefined}
                          title={config.name}
                          onClick={() => {
                            selectGitlabConfig(config.id)
                            if (!gitlabRefreshStartedRef.current.has(config.id)) {
                              void loadGitlabProjectData(config)
                            }
                          }}
                          className={clsx(
                            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] font-medium transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                            isActive
                              ? 'bg-[var(--nav-active)] text-[var(--text-strong)]'
                              : 'text-[var(--muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)]',
                          )}
                        >
                          <Server className="size-3.5 shrink-0" />
                          <span className="truncate">{config.name}</span>
                        </button>
                      )
                    })}
                    {isEmailConfigured(emailSettings) ? (
                      <button
                        type="button"
                        aria-current={activeContent === 'email' ? 'page' : undefined}
                        onClick={handleSelectEmail}
                        className={clsx(
                          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] font-medium transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                          activeContent === 'email'
                            ? 'bg-[var(--nav-active)] text-[var(--text-strong)]'
                            : 'text-[var(--muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)]',
                        )}
                      >
                        <Mail className="size-3.5 shrink-0" />
                        <span className="truncate">Email</span>
                        {emailUnreadCount > 0 ? (
                          <span className="ml-auto shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[var(--accent)] [font-variant-numeric:tabular-nums]">
                            {emailUnreadCount > 99 ? '99+' : emailUnreadCount}
                          </span>
                        ) : null}
                      </button>
                    ) : null}
                    {isZentaoConfigured(zentaoSettings) ? (
                      <button
                        type="button"
                        aria-current={activeContent === 'zentao' ? 'page' : undefined}
                        onClick={handleSelectZentao}
                        className={clsx(
                          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] font-medium transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
                          activeContent === 'zentao'
                            ? 'bg-[var(--nav-active)] text-[var(--text-strong)]'
                            : 'text-[var(--muted)] hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)]',
                        )}
                      >
                        <Bug className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">禅道</span>
                        {zentaoBadgeCount > 0 ? (
                          <span className="ml-auto shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[var(--accent)] [font-variant-numeric:tabular-nums]">
                            {zentaoBadgeCount > 99 ? '99+' : zentaoBadgeCount}
                          </span>
                        ) : null}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </aside>

          <main id="main-content" className="h-screen min-h-0 overflow-hidden border-x border-black/7 bg-[var(--surface)]">
            {isGithubActive && githubSettings.token ? (
              <GithubRepositoryView
                key={activeContent}
                view={activeContent === 'github-repos' ? 'owned' : 'starred'}
                data={githubData}
                error={githubError}
                history={githubStarHistory}
                isLoading={isGithubLoading}
                refreshProgress={githubRefreshProgress}
                repositoryTypes={githubRepositoryTypes}
                starredSort={uiSettings.githubStarredSort}
                onAddRepositoryType={handleAddAndAssignGithubRepositoryType}
                onRepositoryTypeChange={(repository, typeKey, selected) => {
                  void handleGithubRepositoryTypeAssignment(repository, typeKey, selected)
                }}
                onStarredSortChange={updateGithubStarredSort}
                onRefresh={() => void loadGithubRepositoryData(githubSettings.token)}
              />
            ) : activeContent === 'gitlab' && activeGitlabConfig ? (
              <GitlabProjectView
                key={activeGitlabConfig.id}
                config={activeGitlabConfig}
                data={gitlabDataByConfigId[activeGitlabConfig.id] ?? null}
                error={gitlabErrorsByConfigId[activeGitlabConfig.id] ?? null}
                isLoading={loadingGitlabConfigIds.has(activeGitlabConfig.id)}
                onRefresh={() => void loadGitlabProjectData(activeGitlabConfig)}
              />
            ) : activeContent === 'email' && isEmailConfigured(emailSettings) ? (
              <EmailInboxView
                key={`${emailSettings.baseUrl}\0${emailSettings.apiKey}`}
                data={emailData}
                error={emailError}
                isLoading={isEmailLoading}
                onMarkRead={handleMarkEmailRead}
                onRefresh={() => void loadInboxEmailData(emailSettings)}
                settings={emailSettings}
              />
            ) : activeContent === 'zentao' && isZentaoConfigured(zentaoSettings) ? (
              <ZentaoBugView
                key={`${zentaoSettings.baseUrl}\0${zentaoSettings.account}\0${zentaoSettings.productIds}`}
                bugs={visibleZentaoBugs}
                assignedToMeOnly={zentaoAssignedToMeOnly}
                resolvedByMeOnly={zentaoResolvedByMeOnly}
                onAssignedToMeOnlyChange={updateZentaoAssignedToMeOnly}
                onResolvedByMeOnlyChange={updateZentaoResolvedByMeOnly}
                error={activeZentaoError}
                isLoading={isZentaoLoading}
                onRefresh={() => refreshZentaoData()}
                settings={zentaoSettings}
              />
            ) : activeContent === 'settings' ? (
              <SettingsView
                emailSettings={emailSettings}
                isEmailSettingsBusy={isEmailSettingsBusy}
                zentaoSettings={zentaoSettings}
                isZentaoSettingsBusy={isZentaoSettingsBusy}
                fallbackEmojiEnabled={uiSettings.fallbackEmoji}
                frequentSortEnabled={uiSettings.frequentSort}
                githubRepositoryTypes={githubRepositoryTypes}
                githubSettings={githubSettings}
                gitlabConfigs={gitlabConfigs}
                isGithubListSyncing={isGithubListSyncing}
                isS3Busy={s3Operation !== null}
                isS3Configured={isCompleteS3Config(s3SyncSettings.config)}
                onAddGithubRepositoryType={handleAddGithubRepositoryType}
                onDeleteGithubRepositoryType={(typeKey) =>
                  setWorkspaceDialog({ type: 'delete-github-repository-type', typeKey })}
                onDeleteGitlabConfig={handleDeleteGitlabConfig}
                onExport={handleExportWorkspaceBackup}
                onExportGithubRepositoryTypes={handleExportGithubRepositoryTypes}
                onFallbackEmojiChange={updateFallbackEmoji}
                onFrequentSortChange={updateFrequentSort}
                onGithubRepositoryTypeEmojiChange={handleGithubRepositoryTypeEmojiChange}
                onImport={() => backupFileInputRef.current?.click()}
                onImportGithubRepositoryTypes={() => githubRepositoryTypeFileInputRef.current?.click()}
                onPullRemoteFromS3={() => void pullRemoteFromS3()}
                onPushLocalToS3={() => void pushLocalToS3()}
                onRemoveEmailSettings={handleRemoveEmailSettings}
                onRemoveGithubSettings={handleRemoveGithubSettings}
                onRemoveZentaoSettings={handleRemoveZentaoSettings}
                onRunS3Backup={() => void performS3Backup()}
                onRunGithubRepositoryTypeS3Backup={() => void performGithubRepositoryTypeS3Backup()}
                onSaveEmailSettings={handleSaveEmailSettings}
                onSaveGithubSettings={handleSaveGithubSettings}
                onSaveGitlabConfig={handleSaveGitlabConfig}
                onSaveS3SyncSettings={handleSaveS3SyncSettings}
                onSaveZentaoSettings={handleSaveZentaoSettings}
                onSyncGithubLists={() => void handleRequestGithubUserListSync()}
                s3Operation={s3Operation}
                s3SyncSettings={s3SyncSettings}
              />
            ) : (
              <div className="flex h-full min-h-0 flex-col overflow-hidden">
              <header className="shrink-0 px-4 py-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <h2 className="truncate text-[18px] font-semibold text-[var(--text-strong)]">
                      {activeSpace.name}
                    </h2>
                    <div className="rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                      {searchQuery.trim() ? (
                        <>
                          {filteredGroups.length} 组 / {filteredGroups.reduce((acc, g) => acc + g.items.length, 0)} 个标签
                        </>
                      ) : (
                        <>
                          {activeSpace.groups.length} 组 / {countBookmarks(activeSpace)} 个标签
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex items-center">
                      <Search className="absolute left-2.5 size-3.5 text-[var(--muted)] pointer-events-none" />
                      <input
                        type="text"
                        placeholder="搜索标签..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="h-8 w-40 rounded-md bg-transparent pl-8 pr-7 text-[13px] text-[var(--text-strong)] placeholder-[var(--muted)] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus:w-52 focus:bg-[var(--panel)] focus:outline-none"
                      />
                      {searchQuery ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2 flex size-4 items-center justify-center rounded-full text-[var(--muted)] hover:bg-black/5 hover:text-[var(--text-strong)]"
                        >
                          <X className="size-2.5" />
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => setWorkspaceDialog({ type: 'create-group' })}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--text-strong)] px-2.5 text-[13px] font-medium text-white transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-black"
                    >
                      <FolderPlus className="size-3.5" />
                      新建分组
                    </button>
                  </div>
                </div>
              </header>

              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-3">
                {countUnsupportedItems(activeSpace) > 0 ? (
                  <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-5 text-amber-900">
                    有 {countUnsupportedItems(activeSpace)} 个收藏夹项目未同步。请把书签放入分组，或移除分组下的子文件夹。
                  </div>
                ) : null}
                {activeSpace.groups.length === 0 ? (
                  <div className="flex min-h-[260px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] px-5">
                    <div className="max-w-sm text-center">
                      <Sparkles className="mx-auto size-5 text-[var(--accent)]" />
                      <p className="mt-3 text-sm text-[var(--text-strong)]">先建一个分组，再把右侧标签拖进来</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">保持整理路径尽量短，收纳动作才会持续发生。</p>
                    </div>
                  </div>
                ) : filteredGroups.length === 0 ? (
                  <div className="flex min-h-[260px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] px-5">
                    <div className="max-w-sm text-center">
                      <ListFilter className="mx-auto size-5 text-[var(--muted)]" />
                      <p className="mt-3 text-sm text-[var(--text-strong)]">未找到匹配的标签</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">请尝试输入其他搜索词或清除筛选</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <SortableContext
                      items={filteredGroups.map((group) => groupSortableId(group.id))}
                      strategy={verticalListSortingStrategy}
                    >
                      {filteredGroups.map((group) => (
                        <GroupSection
                          key={group.id}
                          activeSpaceId={activeSpace.id}
                          group={group}
                          spaces={workspace.spaces}
                          onDelete={() => setWorkspaceDialog({ type: 'delete-group', groupId: group.id })}
                          onMoveToSpace={(targetSpaceId) => handleMoveGroupToSpace(group.id, targetSpaceId)}
                          onOpen={() => handleOpenGroup(group)}
                          onOpenBookmark={(bookmarkId) => recordBookmarkOpens([bookmarkId])}
                          onRename={(name) => handleRenameGroup(group.id, name)}
                          onToggle={() => toggleGroup(group.id)}
                          onEditBookmark={(bookmarkId) =>
                            setWorkspaceDialog({ type: 'edit-bookmark', groupId: group.id, bookmarkId })
                          }
                        />
                      ))}
                    </SortableContext>
                  </div>
                )}
              </div>
              </div>
            )}
          </main>

          <aside className="flex h-screen min-h-0 flex-col overflow-hidden bg-[var(--sidebar)]">
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2">
              <h2 className="text-[14px] font-semibold text-[var(--text-strong)]">
                当前标签
              </h2>
              <div className="flex items-center gap-2">
                <div className="px-1 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                  {browserTabCount}
                </div>
                <PlainIconButton
                  ariaLabel="保存当前标签"
                  disabled={collectableBrowserTabCount === 0}
                  onClick={() => void handleSaveCurrentTabs()}
                >
                  <SaveAll className="size-4" />
                </PlainIconButton>
                <PlainIconButton
                  ariaLabel="按域名分组/解散当前标签"
                  disabled={collectableBrowserTabCount === 0}
                  title={groupTabsShortcut ? `按域名分组/解散当前标签 (${groupTabsShortcut})` : '按域名分组/解散当前标签'}
                  onClick={() => void handleGroupOpenTabs()}
                >
                  <Layers className="size-4" />
                </PlainIconButton>
                <PlainIconButton
                  ariaLabel="整理当前标签"
                  disabled={browserTabs.length === 0}
                  title={organizeTabsShortcut ? `整理当前标签 (${organizeTabsShortcut})` : '整理当前标签'}
                  onClick={() => void handleOrganizeOpenTabs()}
                >
                  <ListFilter className="size-4" />
                </PlainIconButton>
              </div>
            </div>

            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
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

      <DragOverlay dropAnimation={dragDropAnimation}>
        {activeDragItem ? (
          activeDragItem.type === 'browser-tab' ? (
            <DragPreviewCard tab={activeDragItem.tab} />
          ) : activeDragItem.type === 'saved-tab' ? (
            <SavedTabDragPreviewCard bookmark={activeDragItem.bookmark} />
          ) : activeDragItem.type === 'group' ? (
            <GroupDragPreviewCard group={activeDragItem.group} />
          ) : (
            <SpaceDragPreviewCard space={activeDragItem.space} />
          )
        ) : null}
      </DragOverlay>

      {workspaceDialog ? (
        <WorkspaceDialogModal
          activeSpace={activeSpace}
          dialog={workspaceDialog}
          githubRepositoryTypes={githubRepositoryTypes}
          isGithubRepositoryTypeImporting={isGithubRepositoryTypeImporting}
          workspace={workspace}
          onAddBookmark={handleAddBookmark}
          onAddGroup={handleAddGroup}
          onAddSpace={handleAddSpace}
          onClose={() => {
            if (workspaceDialog.type === 'sync-github-user-lists' && isGithubListSyncing) {
              return
            }
            if (workspaceDialog.type === 'import-github-repository-types' && isGithubRepositoryTypeImporting) {
              return
            }
            if (workspaceDialog.type === 'sync-github-user-lists') {
              githubUserListSyncSourceRef.current = null
            }
            setWorkspaceDialog(null)
          }}
          onDeleteBookmark={handleRemoveBookmark}
          onRequestDeleteBookmark={(groupId, bookmarkId) =>
            setWorkspaceDialog({ type: 'delete-bookmark', groupId, bookmarkId })
          }
          onDeleteGroup={handleDeleteGroup}
          onDeleteSpace={handleDeleteSpace}
          onDeleteGithubRepositoryType={handleDeleteGithubRepositoryType}
          onImportGithubRepositoryTypes={(state) => void confirmImportGithubRepositoryTypes(state)}
          onResetBookmarkClickStats={resetBookmarkClickStats}
          onRenameSpace={handleRenameSpace}
          onSyncGithubUserLists={() => void handleSyncGithubUserLists()}
          onUpdateBookmark={handleUpdateBookmark}
          isGithubListSyncing={isGithubListSyncing}
        />
      ) : null}
    </DndContext>
    </FallbackEmojiContext.Provider>
  )
}

type GroupSectionProps = {
  activeSpaceId: string
  group: Group
  spaces: Space[]
  onDelete: () => void
  onMoveToSpace: (spaceId: string) => void
  onOpen: () => void
  onOpenBookmark: (bookmarkId: string) => void
  onRename: (name: string) => void
  onToggle: () => void
  onEditBookmark: (bookmarkId: string) => void
}

type SpaceCardProps = {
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
  isActive,
  isDeletingDisabled,
  isMenuOpen,
  onDelete,
  onOpenMenu,
  onSelect,
  onStartRename,
  space,
}: SpaceCardProps) {
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number } | null>(null)

  const {
    attributes,
    isDragging,
    isOver,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    id: spaceSortableId(space.id),
    data: {
      type: 'space',
      spaceId: space.id,
      space,
    },
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-space-menu-root={space.id}
      className={clsx(
        'group relative rounded-md transition-[opacity,background-color] duration-150 ease-out',
        isActive ? 'bg-[var(--nav-active)]' : '',
        !isActive ? '[@media(hover:hover)]:hover:bg-[var(--nav-hover)]' : '',
        isOver ? 'bg-[var(--nav-active)]' : '',
        isDragging ? 'z-20 opacity-25' : '',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        {...listeners}
        {...attributes}
        className={clsx(
          'flex w-[calc(100%-2rem)] cursor-grab touch-manipulation items-center rounded-md px-2 py-1.5 text-left transition-[background-color,color] duration-150 ease-out active:cursor-grabbing active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
          isActive
            ? 'text-[var(--text-strong)]'
            : 'text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--text-strong)]',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{space.name}</div>
        </div>
      </button>

      <div
        className="absolute right-1.5 top-1/2 z-30 flex -translate-y-1/2 items-center gap-1"
      >
        <button
          type="button"
          aria-label={`${space.name} 设置`}
          onClick={(event) => {
            event.stopPropagation()
            const rect = event.currentTarget.getBoundingClientRect()
            setMenuPosition({
              left: rect.right + 6,
              top: Math.min(Math.max(8, rect.top - 4), window.innerHeight - 132),
            })
            onOpenMenu()
          }}
          className={clsx(
            'inline-flex size-6 items-center justify-center rounded-md text-[var(--muted)] transition-[opacity,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 group-hover:opacity-100 [@media(hover:hover)]:hover:text-[var(--text-strong)]',
            isMenuOpen ? 'opacity-100' : 'opacity-0',
          )}
        >
          <MoreHorizontal className="size-3.5" />
        </button>
      </div>

      {isMenuOpen && menuPosition ? (
        <div
          style={{ left: menuPosition.left, top: menuPosition.top }}
          className="fixed z-50 w-[6.75rem] rounded-md bg-white p-1 shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6"
        >
          <MenuAction
            icon={<Pencil className="size-3.5" />}
            label="更改名称"
            onClick={() => onStartRename()}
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

function SettingsView({
  emailSettings,
  fallbackEmojiEnabled,
  frequentSortEnabled,
  githubRepositoryTypes,
  githubSettings,
  gitlabConfigs,
  isEmailSettingsBusy,
  isGithubListSyncing,
  isS3Busy,
  isS3Configured,
  isZentaoSettingsBusy,
  onAddGithubRepositoryType,
  onDeleteGithubRepositoryType,
  onDeleteGitlabConfig,
  onExport,
  onExportGithubRepositoryTypes,
  onFallbackEmojiChange,
  onFrequentSortChange,
  onGithubRepositoryTypeEmojiChange,
  onImport,
  onImportGithubRepositoryTypes,
  onPullRemoteFromS3,
  onPushLocalToS3,
  onRemoveEmailSettings,
  onRemoveGithubSettings,
  onRemoveZentaoSettings,
  onRunS3Backup,
  onRunGithubRepositoryTypeS3Backup,
  onSaveEmailSettings,
  onSaveGithubSettings,
  onSaveGitlabConfig,
  onSaveS3SyncSettings,
  onSaveZentaoSettings,
  onSyncGithubLists,
  s3Operation,
  s3SyncSettings,
  zentaoSettings,
}: {
  emailSettings: EmailSettings
  fallbackEmojiEnabled: boolean
  frequentSortEnabled: boolean
  githubRepositoryTypes: GithubRepositoryTypeState
  githubSettings: GithubSettings
  gitlabConfigs: GitlabConfig[]
  isEmailSettingsBusy: boolean
  isGithubListSyncing: boolean
  isS3Busy: boolean
  isS3Configured: boolean
  isZentaoSettingsBusy: boolean
  onAddGithubRepositoryType: (name: string) => Promise<void>
  onDeleteGithubRepositoryType: (typeKey: string) => void
  onDeleteGitlabConfig: (configId: string) => Promise<void>
  onExport: () => void
  onExportGithubRepositoryTypes: () => void
  onFallbackEmojiChange: (enabled: boolean) => void
  onFrequentSortChange: (enabled: boolean) => void
  onGithubRepositoryTypeEmojiChange: (enabled: boolean) => Promise<void>
  onImport: () => void
  onImportGithubRepositoryTypes: () => void
  onPullRemoteFromS3: () => void
  onPushLocalToS3: () => void
  onRemoveEmailSettings: () => Promise<void>
  onRemoveGithubSettings: () => Promise<void>
  onRemoveZentaoSettings: () => Promise<void>
  onRunS3Backup: () => void
  onRunGithubRepositoryTypeS3Backup: () => void
  onSaveEmailSettings: (draft: EmailSettingsDraft) => Promise<void>
  onSaveGithubSettings: (token: string) => Promise<void>
  onSaveGitlabConfig: (draft: GitlabConfigDraft) => Promise<void>
  onSaveS3SyncSettings: (config: S3SyncConfig, enabled: boolean) => Promise<void>
  onSaveZentaoSettings: (draft: ZentaoSettingsDraft) => Promise<void>
  onSyncGithubLists: () => void
  s3Operation: 'backup' | 'github-types-backup' | 'pull' | 'push' | null
  s3SyncSettings: S3SyncSettings
  zentaoSettings: ZentaoSettings
}) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="shrink-0 px-4 py-2">
        <div className="flex min-h-8 items-center gap-2.5">
          <h2 className="text-[18px] font-semibold text-[var(--text-strong)]">设置</h2>
          <div className="rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[11px] text-[var(--muted)]">
            6 组 / {16 + gitlabConfigs.length} 项
          </div>
        </div>
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        <div className="space-y-3">
          <SettingsSection count={4} title="S3 同步" toneKey="settings-s3">
            <div className="rounded-md bg-white p-3 shadow-[var(--card-shadow)]">
              <S3SyncSettingsPanel
                isBusy={isS3Busy}
                settings={s3SyncSettings}
                onSave={onSaveS3SyncSettings}
              />
            </div>
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
              <SettingsAction
                disabled={!isS3Configured || s3Operation !== null}
                icon={<CloudUpload className={clsx('size-4', s3Operation === 'push' ? 'animate-pulse motion-reduce:animate-none' : '')} />}
                label={s3Operation === 'push' ? '上传中' : '本地覆盖远程'}
                onClick={onPushLocalToS3}
              />
              <SettingsAction
                disabled={!isS3Configured || s3Operation !== null}
                icon={<CloudDownload className={clsx('size-4', s3Operation === 'pull' ? 'animate-pulse motion-reduce:animate-none' : '')} />}
                label={s3Operation === 'pull' ? '下载中' : '远程覆盖本地'}
                onClick={onPullRemoteFromS3}
              />
              <SettingsAction
                disabled={!isS3Configured || s3Operation !== null}
                icon={<SaveAll className={clsx('size-4', s3Operation === 'backup' ? 'animate-pulse motion-reduce:animate-none' : '')} />}
                label={s3Operation === 'backup' ? '备份中' : '备份'}
                onClick={onRunS3Backup}
              />
            </div>
          </SettingsSection>

          <SettingsSection count={6} title="Github" toneKey="settings-github">
            <GithubSettingsPanel
              key={githubSettings.token ? 'configured' : 'unconfigured'}
              repositoryTypes={githubRepositoryTypes}
              settings={githubSettings}
              onAddRepositoryType={onAddGithubRepositoryType}
              onDeleteRepositoryType={onDeleteGithubRepositoryType}
              onEmojiEnabledChange={onGithubRepositoryTypeEmojiChange}
              onRemove={onRemoveGithubSettings}
              onSave={onSaveGithubSettings}
            />
            <div className="mt-2 grid grid-cols-[minmax(0,0.75fr)_minmax(0,0.75fr)_minmax(160px,1.5fr)_minmax(0,0.75fr)] gap-2">
              <button
                type="button"
                disabled={isGithubListSyncing || s3Operation !== null}
                onClick={onImportGithubRepositoryTypes}
                className="btn btn-sm min-w-0 rounded-md border-0 bg-white text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Upload className="size-4 shrink-0" />
                导入
              </button>
              <button
                type="button"
                onClick={onExportGithubRepositoryTypes}
                className="btn btn-sm min-w-0 rounded-md border-0 bg-white text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] hover:bg-[var(--surface-muted)]"
              >
                <Download className="size-4 shrink-0" />
                导出
              </button>
              <button
                type="button"
                disabled={!githubSettings.token || isGithubListSyncing}
                onClick={onSyncGithubLists}
                className="btn btn-sm min-w-0 rounded-md border-0 bg-white text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <RefreshCw className={clsx('size-4 shrink-0', isGithubListSyncing && 'animate-spin motion-reduce:animate-none')} />
                {isGithubListSyncing ? '同步中' : '同步到 Github Lists'}
              </button>
              <button
                type="button"
                disabled={!isS3Configured || isGithubListSyncing || s3Operation !== null}
                onClick={onRunGithubRepositoryTypeS3Backup}
                className="btn btn-sm min-w-0 rounded-md border-0 bg-white text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <SaveAll className={clsx('size-4 shrink-0', s3Operation === 'github-types-backup' && 'animate-pulse motion-reduce:animate-none')} />
                {s3Operation === 'github-types-backup' ? '备份中' : '备份'}
              </button>
            </div>
          </SettingsSection>

          <SettingsSection count={gitlabConfigs.length} title="GitLab" toneKey="settings-gitlab">
            <div className="rounded-md bg-white p-3 shadow-[var(--card-shadow)]">
              <GitlabSettingsPanel
                configs={gitlabConfigs}
                onDelete={onDeleteGitlabConfig}
                onSave={onSaveGitlabConfig}
              />
            </div>
          </SettingsSection>

          <SettingsSection count={1} title="Email" toneKey="settings-email">
            <EmailSettingsPanel
              key={emailSettings.baseUrl || 'unconfigured'}
              isBusy={isEmailSettingsBusy}
              settings={emailSettings}
              onRemove={onRemoveEmailSettings}
              onSave={onSaveEmailSettings}
            />
          </SettingsSection>

          <SettingsSection count={1} title="禅道" toneKey="settings-zentao">
            <ZentaoSettingsPanel
              key={`${zentaoSettings.baseUrl}\0${zentaoSettings.account}\0${zentaoSettings.productIds}`}
              isBusy={isZentaoSettingsBusy}
              settings={zentaoSettings}
              onRemove={onRemoveZentaoSettings}
              onSave={onSaveZentaoSettings}
            />
          </SettingsSection>

          <SettingsSection count={4} title="其他" toneKey="settings-general">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-2">
              <SettingsToggle
                checked={fallbackEmojiEnabled}
                icon={<Smile className="size-4" />}
                label="回退 emoji"
                onChange={onFallbackEmojiChange}
              />
              <SettingsToggle
                checked={frequentSortEnabled}
                icon={<ArrowDownWideNarrow className="size-4" />}
                label="常用排序"
                onChange={onFrequentSortChange}
              />
              <SettingsAction icon={<Upload className="size-4" />} label="导入" onClick={onImport} />
              <SettingsAction icon={<Download className="size-4" />} label="导出" onClick={onExport} />
            </div>
          </SettingsSection>
        </div>
      </div>
    </div>
  )
}

function SettingsSection({
  children,
  count,
  title,
  toneKey,
}: {
  children: ReactNode
  count: number
  title: string
  toneKey: string
}) {
  return (
    <section
      style={groupToneStyle(toneKey)}
      className="rounded-md bg-[var(--group-background)] p-2.5"
    >
      <div className="-mx-2.5 -mt-2.5 mb-2 flex min-h-8 items-center rounded-t-md bg-[var(--group-background)] px-2.5 pb-1 pt-2.5 shadow-[0_1px_0_rgba(55,53,47,0.06)]">
        <div className="flex min-w-0 items-center gap-1 rounded-md bg-[var(--group-label)] px-1.5 py-0.5">
          <span className="size-2 shrink-0 rounded-full bg-[var(--group-accent)]" aria-hidden="true" />
          <h3 className="px-1 text-[15px] font-medium leading-5 text-[var(--text-strong)]">{title}</h3>
          <span className="px-1 py-0.5 text-[11px] text-[var(--group-accent)] [font-variant-numeric:tabular-nums]">{count}</span>
        </div>
      </div>
      {children}
    </section>
  )
}

function SettingsToggle({
  checked,
  icon,
  label,
  onChange,
}: {
  checked: boolean
  icon: ReactNode
  label: string
  onChange: (checked: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-10 w-full items-center justify-between gap-3 rounded-md bg-white px-3 text-left text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] transition-[box-shadow,transform] duration-200 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:shadow-[var(--card-shadow-strong)]"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-[var(--muted)]">{icon}</span>
        <span className="truncate">{label}</span>
      </span>
      <SwitchIndicator checked={checked} />
    </button>
  )
}

function SettingsAction({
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
      className="flex min-h-10 w-full items-center gap-2 rounded-md bg-white px-3 text-left text-[13px] font-medium text-[var(--text-strong)] shadow-[var(--card-shadow)] transition-[box-shadow,transform,opacity] duration-200 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:[@media(hover:hover)]:hover:shadow-[var(--card-shadow-strong)] disabled:cursor-not-allowed disabled:opacity-45"
    >
      <span className="shrink-0 text-[var(--muted)]">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  )
}

function GroupSection({
  activeSpaceId,
  group,
  spaces,
  onDelete,
  onMoveToSpace,
  onOpen,
  onOpenBookmark,
  onRename,
  onToggle,
  onEditBookmark,
}: GroupSectionProps) {
  const [isEditingName, setIsEditingName] = useState(false)

  const {
    attributes,
    isDragging,
    isOver: isGroupOver,
    listeners,
    setActivatorNodeRef,
    setNodeRef: setGroupNodeRef,
    transform,
    transition,
  } = useSortable({
    id: groupSortableId(group.id),
    data: {
      type: 'group',
      groupId: group.id,
      group,
    },
  })

  const { setNodeRef: setGroupDropNodeRef, isOver: isGroupDropOver } = useDroppable({
    id: groupDropId(group.id),
    data: {
      type: 'group-drop',
      groupId: group.id,
    },
  })
  const targetSpaces = spaces.filter((space) => space.id !== activeSpaceId)

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    ...groupToneStyle(group.id),
  }

  return (
    <section
      ref={setGroupNodeRef}
      style={style}
      className={clsx(
        'group/group-section relative rounded-md bg-[var(--group-background)] p-2.5 transition-[opacity,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
        isGroupOver ? 'shadow-[inset_0_0_0_1px_var(--group-accent)]' : '',
        isDragging ? 'z-10 opacity-25' : '',
      )}
    >
      <div
        className="sticky top-0 z-20 -mx-2.5 -mt-2.5 flex min-h-8 cursor-pointer touch-manipulation items-center justify-between gap-1.5 rounded-t-md bg-[var(--group-background)] px-2.5 pb-1 pt-2.5 text-left shadow-[0_1px_0_rgba(55,53,47,0.06)] transition-[background-color,color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--group-label)]"
        onClick={onToggle}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <button
            ref={setActivatorNodeRef}
            type="button"
            aria-label={`拖动 ${group.name}`}
            onClick={(event) => event.stopPropagation()}
            {...listeners}
            {...attributes}
            className="inline-flex size-5 shrink-0 cursor-grab touch-manipulation items-center justify-center rounded-md text-[var(--muted)] opacity-55 transition-[opacity,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:cursor-grabbing active:scale-[0.95] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 group-hover/group-section:opacity-100 [@media(hover:hover)]:hover:text-[var(--text-strong)]"
          >
            <GripVertical className="size-3" />
          </button>
          <ChevronDown
            className={clsx(
              'size-3.5 text-[var(--muted)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
              group.collapsed ? '-rotate-90' : 'rotate-0',
            )}
          />
          <div className="flex min-w-0 items-center gap-1 rounded-md bg-[var(--group-label)] px-1.5 py-0.5">
            <span className="size-2 shrink-0 rounded-full bg-[var(--group-accent)]" aria-hidden="true" />
            <GroupNameControl
              isEditing={isEditingName}
              name={group.name}
              onCancel={() => setIsEditingName(false)}
              onStartEditing={() => setIsEditingName(true)}
              onSubmit={(name) => {
                onRename(name)
                setIsEditingName(false)
              }}
            />
            <span className="px-1 py-0.5 text-[11px] text-[var(--group-accent)] [font-variant-numeric:tabular-nums]">
              {group.items.length}
            </span>
          </div>
        </div>

        <div
          className="flex shrink-0 items-center gap-0.5 opacity-0 transition-[opacity] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] group-focus-within/group-section:opacity-100 group-hover/group-section:opacity-100"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <GroupActionButton ariaLabel={`后台打开 ${group.name}`} disabled={group.items.length === 0} onClick={onOpen}>
            <ExternalLink className="size-3" />
          </GroupActionButton>
          <GroupActionButton ariaLabel={`删除 ${group.name}`} onClick={onDelete}>
            <Trash2 className="size-3" />
          </GroupActionButton>
          <GroupMoveMenu spaces={targetSpaces} groupName={group.name} onMoveToSpace={onMoveToSpace} />
        </div>
      </div>

      <div
        className={clsx(
          'grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
          group.collapsed ? 'grid-rows-[0fr] opacity-60' : 'mt-2 grid-rows-[1fr] opacity-100',
        )}
      >
        <div className={clsx('min-h-0', group.collapsed ? 'overflow-hidden' : 'overflow-visible')}>
          <div
            ref={setGroupDropNodeRef}
            className={clsx(
              'rounded-md transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
              isGroupDropOver ? 'bg-[var(--group-label)] shadow-[inset_0_0_0_1px_var(--group-accent)]' : '',
            )}
          >
            {group.items.length === 0 ? (
              <div className="flex min-h-[56px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] text-[12px] text-[var(--muted)]">
                把右侧标签拖到这里
              </div>
            ) : (
              <SortableContext
                items={group.items.map((item) => savedTabSortableId(item.id))}
                strategy={rectSortingStrategy}
              >
                <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2">
                  {group.items.map((item) => (
                    <BookmarkDropTargetCard
                      key={item.id}
                      bookmark={item}
                      groupId={group.id}
                      onEdit={() => onEditBookmark(item.id)}
                      onOpen={() => onOpenBookmark(item.id)}
                    />
                  ))}
                </div>
              </SortableContext>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function GroupNameControl({
  isEditing,
  name,
  onCancel,
  onStartEditing,
  onSubmit,
}: {
  isEditing: boolean
  name: string
  onCancel: () => void
  onStartEditing: () => void
  onSubmit: (name: string) => void
}) {
  if (isEditing) {
    return (
      <GroupNameEditor
        initialValue={name}
        onCancel={onCancel}
        onSubmit={onSubmit}
      />
    )
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onStartEditing()
      }}
      onPointerDown={(event) => event.stopPropagation()}
      className="min-w-0 truncate rounded-md px-1 text-left text-[15px] font-medium leading-5 text-[var(--text-strong)] transition-[background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-white/70"
    >
      {name}
    </button>
  )
}

function GroupNameEditor({
  initialValue,
  onCancel,
  onSubmit,
}: {
  initialValue: string
  onCancel: () => void
  onSubmit: (name: string) => void
}) {
  const [draft, setDraft] = useState(initialValue)
  const shouldSubmitOnBlurRef = useRef(true)

  return (
    <input
      autoFocus
      value={draft}
      onBlur={() => {
        if (shouldSubmitOnBlurRef.current) {
          onSubmit(draft)
        }
      }}
      onChange={(event) => setDraft(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation()

        if (event.key === 'Enter') {
          event.preventDefault()
          shouldSubmitOnBlurRef.current = false
          onSubmit(draft)
          return
        }

        if (event.key === 'Escape') {
          event.preventDefault()
          shouldSubmitOnBlurRef.current = false
          onCancel()
        }
      }}
      onPointerDown={(event) => event.stopPropagation()}
      className="h-9 min-w-0 flex-1 rounded-md bg-white px-2 text-[15px] font-medium leading-5 text-[var(--text-strong)] outline-none shadow-[inset_0_0_0_1px_rgba(39,118,84,0.2)]"
    />
  )
}

type GroupActionButtonProps = {
  ariaLabel: string
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}

const GroupActionButton = forwardRef<HTMLButtonElement, GroupActionButtonProps>(function GroupActionButton({
  ariaLabel,
  children,
  disabled = false,
  onClick,
}, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'inline-flex size-7 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
        disabled
          ? 'cursor-not-allowed opacity-35'
          : '[@media(hover:hover)]:hover:bg-white/80 [@media(hover:hover)]:hover:text-[var(--text-strong)]',
      )}
    >
      {children}
    </button>
  )
})

function GroupMoveMenu({
  groupName,
  spaces,
  onMoveToSpace,
}: {
  groupName: string
  spaces: Space[]
  onMoveToSpace: (spaceId: string) => void
}) {
  const hasTargets = spaces.length > 0
  const rootRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number } | null>(null)

  const openMenu = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) {
      return
    }

    setMenuPosition({
      left: Math.min(rect.right + 6, window.innerWidth - 152),
      top: Math.min(Math.max(8, rect.top), window.innerHeight - 96),
    })
  }

  const toggleMenu = () => {
    if (menuPosition) {
      setMenuPosition(null)
      return
    }

    openMenu()
  }

  useEffect(() => {
    if (!menuPosition) {
      return
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) {
        return
      }

      setMenuPosition(null)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuPosition(null)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuPosition])

  return (
    <div
      ref={rootRef}
      className="relative"
    >
      <GroupActionButton ref={buttonRef} ariaLabel={`移动 ${groupName}`} disabled={!hasTargets} onClick={toggleMenu}>
        <ListTree className="size-3.5" />
      </GroupActionButton>
      {hasTargets && menuPosition ? (
        <div
          data-group-move-menu={groupName}
          style={{ left: menuPosition.left, top: menuPosition.top }}
          className="fixed z-[70] w-[9rem] rounded-md bg-white p-1 shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6"
        >
          {spaces.map((space) => (
            <button
              key={space.id}
              type="button"
              onClick={() => {
                onMoveToSpace(space.id)
                setMenuPosition(null)
              }}
              className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[13px] text-[var(--text-strong)] transition-[background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] [@media(hover:hover)]:hover:bg-[var(--surface-muted)]"
            >
              <span className="min-w-0 flex-1 truncate">{space.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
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
        'flex w-full min-h-[34px] items-center gap-2 rounded-md px-2 py-1 text-left transition-[background-color,opacity] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 active:scale-[0.98] touch-manipulation',
        isDragging
          ? 'cursor-grabbing opacity-20 border border-dashed border-[var(--accent)] bg-transparent shadow-none'
          : 'cursor-grab [@media(hover:hover)]:hover:bg-[var(--nav-hover)]',
      )}
      {...listeners}
      {...attributes}
    >
      <SiteIcon
        src={tab.favIconUrl}
        fallbackSrc={faviconFromUrl(tab.url)}
        fallbackKey={tab.url}
        label={tab.title}
      />
      <div className="min-w-0 flex-1 truncate text-[13px] font-medium leading-4 text-[var(--text-strong)]">
        {tab.title}
      </div>
      {tab.pinned ? <Pin className="size-3 shrink-0 text-[var(--muted)]" aria-label="固定标签" /> : null}
    </button>
  )
}

function DragPreviewCard({ tab }: BrowserTabCardProps) {
  return (
    <div className="drag-preview-float flex min-h-[34px] w-[244px] items-center gap-2 rounded-md bg-white/88 backdrop-blur-md px-2 py-1 text-left shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6">
      <SiteIcon
        src={tab.favIconUrl}
        fallbackSrc={faviconFromUrl(tab.url)}
        fallbackKey={tab.url}
        label={tab.title}
      />
      <div className="min-w-0 flex-1 truncate text-[13px] font-medium leading-4 text-[var(--text-strong)]">{tab.title}</div>
    </div>
  )
}

function SavedTabDragPreviewCard({ bookmark }: { bookmark: Bookmark }) {
  return (
    <div className="drag-preview-float flex min-h-[34px] w-[244px] items-center gap-2 rounded-md bg-white/88 backdrop-blur-md px-2 py-1 text-left shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6">
      <SiteIcon
        src={bookmark.icon}
        fallbackSrc={faviconFromUrl(bookmark.url)}
        fallbackKey={bookmark.url}
        label={bookmark.name}
      />
      <div className="min-w-0 flex-1 truncate text-[13px] font-medium leading-4 text-[var(--text-strong)]">
        {bookmark.name}
      </div>
    </div>
  )
}

function SpaceDragPreviewCard({ space }: { space: Space }) {
  return (
    <div className="drag-preview-float w-[184px] rounded-md bg-white/88 backdrop-blur-md shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6">
      <div className="flex items-center rounded-md px-2.5 py-1.5 text-left text-[var(--text-strong)]">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{space.name}</div>
        </div>
      </div>
    </div>
  )
}

function GroupDragPreviewCard({ group }: { group: Group }) {
  return (
    <div className="drag-preview-float w-[320px] rounded-md bg-white/88 backdrop-blur-md px-2.5 py-2 shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6">
      <div className="flex items-center gap-2 text-left text-[var(--text-strong)]">
        <GripVertical className="size-3.5 shrink-0 text-[var(--muted)]" />
        <div className="min-w-0 flex-1 truncate text-[14px] font-medium leading-5">{group.name}</div>
        <div className="rounded-full bg-[var(--panel)] px-2 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
          {group.items.length}
        </div>
      </div>
    </div>
  )
}

type BookmarkDropTargetCardProps = {
  bookmark: Group['items'][number]
  groupId: string
  onEdit: () => void
  onOpen: () => void
}

function BookmarkDropTargetCard({
  bookmark,
  groupId,
  onEdit,
  onOpen,
}: BookmarkDropTargetCardProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)

  const {
    isDragging,
    isOver,
    listeners,
    setNodeRef: setSortableNodeRef,
    transform,
    transition,
  } = useSortable({
    id: savedTabSortableId(bookmark.id),
    data: {
      type: 'saved-tab',
      bookmarkId: bookmark.id,
      bookmark,
      groupId,
    },
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const setNodeRef = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node
      setSortableNodeRef(node)
    },
    [setSortableNodeRef],
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={clsx(
        'group relative flex min-h-[34px] cursor-grab touch-manipulation items-center rounded-md transition-[opacity,transform,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:cursor-grabbing',
        isOver ? 'opacity-85' : '',
        isDragging
          ? 'border border-dashed border-[var(--accent)] bg-transparent opacity-20 shadow-none'
          : 'bg-[var(--surface)] shadow-[var(--card-shadow)] [@media(hover:hover)]:hover:shadow-[0_2px_6px_rgba(15,15,15,0.10)]',
      )}
      {...listeners}
    >
      <a
        href={bookmark.url}
        title={bookmark.name}
        draggable={false}
        onAuxClick={(event) => {
          if (event.button === 1) {
            onOpen()
          }
        }}
        onClick={onOpen}
        className={clsx(
          'flex min-h-[34px] min-w-0 flex-1 items-center gap-1.5 rounded-md py-0.5 pl-1.5 pr-1.5 text-left transition-opacity duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
          isDragging ? 'pointer-events-none opacity-0' : '',
        )}
      >
        <SiteIcon
          src={bookmark.icon}
          fallbackSrc={faviconFromUrl(bookmark.url)}
          fallbackKey={bookmark.url}
          label={bookmark.name}
        />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-4 text-[var(--text-strong)]">
          {bookmark.name}
        </span>
      </a>

      {!isDragging ? (
        <div className="pointer-events-none absolute inset-y-0 right-1 z-20 flex items-center bg-[var(--surface)] pl-1 opacity-0 transition-opacity duration-200 group-focus-within:opacity-100 group-hover:opacity-100">
          <span
            title={`最近 30 天总点击数：${bookmark.total}`}
            className="inline-flex shrink-0 items-center justify-center px-1 text-[11px] font-medium text-[var(--muted)] [font-variant-numeric:tabular-nums]"
          >
            {formatCompactClickTotal(bookmark.total)}
          </span>
          <button
            type="button"
            aria-label={`${bookmark.name} 设置`}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onEdit()
            }}
            onPointerDown={(event) => event.stopPropagation()}
            className="pointer-events-auto inline-flex size-5 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-colors duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:text-[var(--text-strong)]"
          >
            <MoreHorizontal className="size-3" />
          </button>
        </div>
      ) : null}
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
  githubRepositoryTypes: GithubRepositoryTypeState
  isGithubListSyncing: boolean
  isGithubRepositoryTypeImporting: boolean
  workspace: WorkspaceState
  onAddBookmark: (groupId: string, draft: BookmarkDraft) => void
  onAddGroup: (name: string) => void
  onAddSpace: (name: string) => void
  onClose: () => void
  onDeleteBookmark: (groupId: string, bookmarkId: string) => void
  onRequestDeleteBookmark: (groupId: string, bookmarkId: string) => void
  onDeleteGroup: (groupId: string) => void
  onDeleteSpace: (spaceId: string) => void
  onDeleteGithubRepositoryType: (typeKey: string) => Promise<void>
  onImportGithubRepositoryTypes: (state: GithubRepositoryTypeState) => void
  onResetBookmarkClickStats: (bookmarkId: string) => void
  onRenameSpace: (spaceId: string, name: string) => void
  onSyncGithubUserLists: () => void
  onUpdateBookmark: (
    sourceSpaceId: string,
    sourceGroupId: string,
    bookmarkId: string,
    draft: BookmarkDraft,
    targetSpaceId: string,
    targetGroupId: string,
  ) => void
}

function DeleteConfirmation({
  description,
  message,
  onCancel,
  onDelete,
}: {
  description: string
  message: string
  onCancel: () => void
  onDelete: () => void
}) {
  return (
    <div>
      <p className="text-[13px] leading-5 text-[var(--text-strong)]">{message}</p>
      <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">{description}</p>
      <div className="mt-3 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
        >
          取消
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex min-h-8 items-center rounded-md bg-red-600 px-2.5 text-[13px] font-medium text-white transition-[transform,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:brightness-[1.03]"
        >
          删除
        </button>
      </div>
    </div>
  )
}

function GithubUserListSyncConfirmation({
  isSyncing,
  onCancel,
  onSync,
  selectedTypes,
}: {
  isSyncing: boolean
  onCancel: () => void
  onSync: () => void
  selectedTypes: GithubUserListMirrorType[]
}) {
  return (
    <div>
      <p className="text-[13px] leading-5 text-[var(--text-strong)]">
        将以下 {selectedTypes.length} 个仓库类型同步到当前账号的 Github Lists。
      </p>

      {selectedTypes.length > 0 ? (
        <ul className="scrollbar-thin mt-2 max-h-[320px] overflow-y-auto rounded-md border border-black/8 bg-[var(--surface-muted)] px-2">
          {selectedTypes.map((type, index) => (
            <li
              key={type.typeKey}
              className="flex min-h-9 items-center gap-2 border-b border-black/6 text-[12px] last:border-b-0"
            >
              <span className="w-5 shrink-0 text-right text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-strong)]" title={type.name}>
                {type.name}
              </span>
              <span className="shrink-0 text-[var(--muted)] [font-variant-numeric:tabular-nums]">
                {type.assignmentCount} 个仓库
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-2 rounded-md border border-dashed border-black/8 bg-[var(--surface-muted)] px-3 py-3 text-center text-[12px] text-[var(--muted)]">
          暂无可同步的仓库类型
        </div>
      )}

      <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
        Github Lists 中未列出的类型将被删除，仓库关联将以本地数据为准。
      </p>
      <div className="mt-3 flex items-center justify-end gap-1.5">
        <button
          type="button"
          disabled={isSyncing}
          onClick={onCancel}
          className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-55"
        >
          取消
        </button>
        <button
          type="button"
          disabled={isSyncing}
          onClick={onSync}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[transform,filter,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] enabled:hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-55"
        >
          {isSyncing ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" /> : null}
          {isSyncing ? '同步中' : '确认同步'}
        </button>
      </div>
    </div>
  )
}

function GithubRepositoryTypeImportConfirmation({
  isImporting,
  onCancel,
  onImport,
  summary,
}: {
  isImporting: boolean
  onCancel: () => void
  onImport: () => void
  summary: GithubRepositoryTypeSummary
}) {
  const metrics = [
    ['仓库类型', summary.activeTypeCount],
    ['账号', summary.accountCount],
    ['关联仓库', summary.repositoryCount],
    ['关联关系', summary.assignmentCount],
  ] as const

  return (
    <div>
      <p className="text-[13px] leading-5 text-[var(--text-strong)]">
        导入内容将覆盖本地同名类型和同一仓库的关联，本地独有数据会保留。
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {metrics.map(([label, value]) => (
          <div key={label} className="rounded-md bg-[var(--panel)] px-2.5 py-2 text-center">
            <div className="text-[15px] font-medium text-[var(--text-strong)] [font-variant-numeric:tabular-nums]">
              {value}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)]">{label}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
        导入数据的更新时间会重置为当前时间，后续仍按现有 S3 合并规则同步。
      </p>
      <div className="mt-3 flex items-center justify-end gap-1.5">
        <button
          type="button"
          disabled={isImporting}
          onClick={onCancel}
          className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-55"
        >
          取消
        </button>
        <button
          type="button"
          disabled={isImporting}
          onClick={onImport}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[transform,filter,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] enabled:hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-55"
        >
          {isImporting ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" /> : null}
          {isImporting ? '导入中' : '确认导入'}
        </button>
      </div>
    </div>
  )
}

function WorkspaceDialogModal({
  activeSpace,
  dialog,
  githubRepositoryTypes,
  isGithubListSyncing,
  isGithubRepositoryTypeImporting,
  workspace,
  onAddBookmark,
  onAddGroup,
  onAddSpace,
  onClose,
  onDeleteBookmark,
  onRequestDeleteBookmark,
  onDeleteGroup,
  onDeleteSpace,
  onDeleteGithubRepositoryType,
  onImportGithubRepositoryTypes,
  onResetBookmarkClickStats,
  onRenameSpace,
  onSyncGithubUserLists,
  onUpdateBookmark,
}: WorkspaceDialogModalProps) {
  const renameSpace = dialog.type === 'rename-space' ? findSpace(workspace, dialog.spaceId) : null
  const deleteSpace = dialog.type === 'delete-space' ? findSpace(workspace, dialog.spaceId) : null
  const deleteGroup = dialog.type === 'delete-group' ? findGroup(activeSpace, dialog.groupId) : null
  const deleteBookmark = dialog.type === 'delete-bookmark' ? findBookmark(activeSpace, dialog.groupId, dialog.bookmarkId) : null
  const deleteGithubRepositoryType = dialog.type === 'delete-github-repository-type'
    ? githubRepositoryTypes.types[dialog.typeKey]
    : null
  const editBookmark = dialog.type === 'edit-bookmark' ? findBookmark(activeSpace, dialog.groupId, dialog.bookmarkId) : null
  const bookmarkGroup = dialog.type === 'create-bookmark' ? findGroup(activeSpace, dialog.groupId) : null

  let title = '新建空间'
  let body: ReactNode = null

  if (dialog.type === 'create-space') {
    body = <NameComposer autoFocus placeholder="输入空间名称" submitLabel="创建" onCancel={onClose} onSubmit={onAddSpace} />
  }

  if (dialog.type === 'sync-github-user-lists') {
    title = '同步到 Github Lists'
    body = (
      <GithubUserListSyncConfirmation
        isSyncing={isGithubListSyncing}
        selectedTypes={dialog.selectedTypes}
        onCancel={onClose}
        onSync={onSyncGithubUserLists}
      />
    )
  }

  if (dialog.type === 'import-github-repository-types') {
    title = '导入仓库类型'
    body = (
      <GithubRepositoryTypeImportConfirmation
        isImporting={isGithubRepositoryTypeImporting}
        summary={dialog.summary}
        onCancel={onClose}
        onImport={() => onImportGithubRepositoryTypes(dialog.state)}
      />
    )
  }

  if (dialog.type === 'delete-github-repository-type' && deleteGithubRepositoryType) {
    const assignmentCount = countGithubRepositoryTypeAssignments(
      githubRepositoryTypes,
      dialog.typeKey,
    )
    title = '删除仓库类型'
    body = (
      <DeleteConfirmation
        message={`确定删除「${deleteGithubRepositoryType.name}」吗？`}
        description={assignmentCount > 0
          ? `这个类型已关联 ${assignmentCount} 个仓库，删除后会同时取消这些关联。`
          : '删除后可重新创建同名类型。'}
        onCancel={onClose}
        onDelete={() => {
          void onDeleteGithubRepositoryType(dialog.typeKey)
        }}
      />
    )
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

  if (dialog.type === 'edit-bookmark' && editBookmark) {
    title = '编辑标签'
    body = (
      <BookmarkComposer
        initialValue={{
          name: editBookmark.bookmark.name,
          url: editBookmark.bookmark.url,
        }}
        location={{
          spaces: workspace.spaces,
          spaceId: activeSpace.id,
          groupId: editBookmark.group.id,
        }}
        submitLabel="保存"
        onCancel={onClose}
        onDelete={() => onRequestDeleteBookmark(editBookmark.group.id, editBookmark.bookmark.id)}
        onSubmit={(draft, location) => {
          if (!location) {
            return
          }

          onUpdateBookmark(
            activeSpace.id,
            editBookmark.group.id,
            editBookmark.bookmark.id,
            draft,
            location.spaceId,
            location.groupId,
          )
        }}
      />
    )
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

  if (dialog.type === 'delete-bookmark' && deleteBookmark) {
    title = '删除标签'
    body = (
      <DeleteConfirmation
        message={`确定删除「${deleteBookmark.bookmark.name}」吗？`}
        description="只会删除保存的标签，不会关闭浏览器里已经打开的网页。"
        onCancel={onClose}
        onDelete={() => onDeleteBookmark(deleteBookmark.group.id, deleteBookmark.bookmark.id)}
      />
    )
  }

  if (dialog.type === 'delete-group' && deleteGroup) {
    title = '删除分组'
    body = (
      <div>
        <p className="text-[13px] leading-5 text-[var(--text-strong)]">确定删除「{deleteGroup.name}」吗？</p>
        <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">分组内的标签会一起删除。</p>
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
            onClick={() => onDeleteGroup(deleteGroup.id)}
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
      <div className="relative w-full max-w-[420px] rounded-md bg-white p-3 shadow-[var(--card-shadow-strong)] outline outline-1 outline-black/6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="truncate text-[14px] font-semibold text-[var(--text-strong)]">{title}</h3>
          <div className="flex shrink-0 items-center gap-1">
            {editBookmark ? (
              <>
                <span
                  title="最近 30 天总点击数"
                  className="inline-flex h-7 min-w-9 items-center justify-center rounded-md bg-[var(--panel)] px-2 text-[12px] font-medium text-[var(--text-strong)] [font-variant-numeric:tabular-nums]"
                >
                  {editBookmark.bookmark.total} 次
                </span>
                <button
                  type="button"
                  aria-label="点击次数归零"
                  title="点击次数归零"
                  disabled={editBookmark.bookmark.total === 0}
                  onClick={() => onResetBookmarkClickStats(editBookmark.bookmark.id)}
                  className="inline-flex size-7 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              </>
            ) : null}
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="inline-flex size-7 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
        {body}
      </div>
    </div>
  )
}

function S3SyncSettingsPanel({
  isBusy,
  settings,
  onCancel,
  onSave,
}: {
  isBusy: boolean
  settings: S3SyncSettings
  onCancel?: () => void
  onSave: (config: S3SyncConfig, enabled: boolean) => Promise<void>
}) {
  const [config, setConfig] = useState(settings.config)
  const [enabled, setEnabled] = useState(settings.enabled)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const updateConfig = (key: keyof S3SyncConfig, value: string) => {
    setConfig((current) => ({ ...current, [key]: value }))
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setIsSubmitting(true)
        setError(null)
        onSave(config, enabled)
          .then(() => onCancel?.())
          .catch((submitError: unknown) => {
            setError(submitError instanceof Error ? submitError.message : '保存失败')
          })
          .finally(() => setIsSubmitting(false))
      }}
    >
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <S3TextField
            label="Endpoint"
            value={config.endpoint}
            placeholder="https://s3.amazonaws.com"
            onChange={(value) => updateConfig('endpoint', value)}
          />
          <S3TextField
            label="Region"
            value={config.region}
            placeholder="us-east-1"
            onChange={(value) => updateConfig('region', value)}
          />
          <S3TextField
            label="Bucket"
            value={config.bucket}
            placeholder="my-bucket"
            onChange={(value) => updateConfig('bucket', value)}
          />
          <S3TextField
            label="Prefix"
            value={config.prefix}
            placeholder="mytab"
            onChange={(value) => updateConfig('prefix', value)}
          />
          <S3TextField
            label="Access Key"
            value={config.accessKeyId}
            placeholder="AKIA..."
            onChange={(value) => updateConfig('accessKeyId', value)}
          />
          <S3TextField
            label="Secret Key"
            type="password"
            value={config.secretAccessKey}
            placeholder="••••••••"
            onChange={(value) => updateConfig('secretAccessKey', value)}
          />
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => setEnabled((current) => !current)}
        className="mt-3 flex w-full items-center justify-between gap-3 rounded-md bg-[var(--surface-muted)] px-2.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
      >
        <span className="text-[13px] font-medium text-[var(--text-strong)]">自动同步</span>
        <SwitchIndicator checked={enabled} />
      </button>

      <div className="mt-3 rounded-md bg-[var(--surface-muted)] px-2.5 py-2 text-[12px] leading-5 text-[var(--muted)]">
        <div className="font-medium text-[var(--text-strong)]">{describeS3SyncStatus(settings)}</div>
        {settings.enabled ? <div>自动同步已开启，每 60 秒检查一次。</div> : null}
        {settings.enabled && settings.conflictRemoteVersion && !settings.localWorkspaceVersion ? (
          <div>请先手动选择一次本地覆盖远程或远程覆盖本地。</div>
        ) : null}
        {settings.dirty ? <div>有本机改动等待上传。</div> : null}
        {settings.lastError ? <div className="text-red-700">{settings.lastError}</div> : null}
        {error ? <div className="text-red-700">{error}</div> : null}
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
          >
            取消
          </button>
        ) : null}
        <button
          type="submit"
          disabled={isSubmitting || isBusy}
          className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[transform,filter,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-55 [@media(hover:hover)]:hover:brightness-[1.03]"
        >
          {isSubmitting ? '保存中' : '测试并保存'}
        </button>
      </div>
    </form>
  )
}

function S3TextField({
  label,
  onChange,
  placeholder,
  type = 'text',
  value,
}: {
  label: string
  onChange: (value: string) => void
  placeholder: string
  type?: 'password' | 'text'
  value: string
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-[var(--muted)]">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        placeholder={placeholder}
        className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:shadow-[inset_0_0_0_1px_rgba(39,118,84,0.22)]"
      />
    </label>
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
  initialValue,
  location,
  onCancel,
  onDelete,
  onSubmit,
  submitLabel = '添加',
}: {
  initialValue?: BookmarkDraft
  location?: {
    spaces: Space[]
    spaceId: string
    groupId: string
  }
  onCancel: () => void
  onDelete?: () => void
  onSubmit: (draft: BookmarkDraft, location?: { spaceId: string; groupId: string }) => void
  submitLabel?: string
}) {
  const [name, setName] = useState(initialValue?.name ?? '')
  const [url, setUrl] = useState(initialValue?.url ?? '')
  const [selectedSpaceId, setSelectedSpaceId] = useState(location?.spaceId ?? '')
  const [selectedGroupId, setSelectedGroupId] = useState(location?.groupId ?? '')
  const selectedSpace = location?.spaces.find((space) => space.id === selectedSpaceId)
  const hasSelectedGroup = selectedSpace?.groups.some((group) => group.id === selectedGroupId) ?? false

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (location && !hasSelectedGroup) {
          return
        }

        onSubmit(
          { name, url },
          location ? { spaceId: selectedSpaceId, groupId: selectedGroupId } : undefined,
        )
      }}
    >
      <div className="grid gap-2">
        <label className="grid gap-1">
          <span className="text-[12px] font-medium text-[var(--muted)]">名称</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="标签名称"
            className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:shadow-[inset_0_0_0_1px_rgba(39,118,84,0.22)]"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-[12px] font-medium text-[var(--muted)]">链接</span>
          <textarea
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com"
            rows={3}
            className="w-full resize-y rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] leading-5 text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:shadow-[inset_0_0_0_1px_rgba(39,118,84,0.22)]"
          />
        </label>
      </div>
      {location ? (
        <div className="mt-3 grid gap-2.5 border-t border-black/6 pt-3">
          <div className="grid gap-1.5">
            <div className="text-[12px] font-medium text-[var(--muted)]">空间</div>
            <div className="flex flex-wrap gap-1.5">
              {location.spaces.map((space) => {
                const isSelected = space.id === selectedSpaceId

                return (
                  <button
                    key={space.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedSpaceId(space.id)
                      setSelectedGroupId(
                        space.id === location.spaceId
                          ? location.groupId
                          : (space.groups[0]?.id ?? ''),
                      )
                    }}
                    className={clsx(
                      'min-h-7 rounded-md px-2 text-[12px] transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97]',
                      isSelected
                        ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)] shadow-[inset_0_0_0_1px_rgba(35,131,226,0.22)]'
                        : 'bg-[var(--panel)] text-[var(--text)] [@media(hover:hover)]:hover:text-[var(--text-strong)]',
                    )}
                  >
                    {space.name}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="grid gap-1.5">
            <div className="text-[12px] font-medium text-[var(--muted)]">便签组</div>
            {selectedSpace && selectedSpace.groups.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {selectedSpace.groups.map((group) => {
                  const isSelected = group.id === selectedGroupId

                  return (
                    <button
                      key={group.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedGroupId(group.id)}
                      className={clsx(
                        'min-h-7 rounded-md px-2 text-[12px] transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97]',
                        isSelected
                          ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)] shadow-[inset_0_0_0_1px_rgba(35,131,226,0.22)]'
                          : 'bg-[var(--panel)] text-[var(--text)] [@media(hover:hover)]:hover:text-[var(--text-strong)]',
                      )}
                    >
                      {group.name}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="text-[12px] leading-7 text-[var(--muted)]">该空间暂无便签组</div>
            )}
          </div>
        </div>
      ) : null}
      <div className="mt-2.5 flex items-center gap-1.5">
        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 text-[13px] text-red-600 transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:bg-red-50"
          >
            <Trash2 className="size-3.5" />
            删除
          </button>
        ) : null}
        <div className="flex-1" />
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] [@media(hover:hover)]:hover:bg-[var(--panel)] [@media(hover:hover)]:hover:text-[var(--text-strong)]"
        >
          取消
        </button>
        <button
          type="submit"
          disabled={location ? !hasSelectedGroup : false}
          className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[transform,filter,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-55 [@media(hover:hover)]:hover:brightness-[1.03]"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

function SiteIcon({
  src,
  fallbackSrc,
  fallbackKey,
  label,
}: {
  src?: string
  fallbackSrc?: string
  fallbackKey: string
  label: string
}) {
  const sourceKey = `${src ?? 'missing'}|${fallbackSrc ?? 'missing'}|${fallbackKey}`

  return (
    <SiteIconImage
      key={sourceKey}
      src={src}
      fallbackSrc={fallbackSrc}
      fallbackKey={fallbackKey}
      label={label}
    />
  )
}

function SiteIconImage({
  src,
  fallbackSrc,
  fallbackKey,
  label,
}: {
  src?: string
  fallbackSrc?: string
  fallbackKey: string
  label: string
}) {
  const fallbackEmojiEnabled = useContext(FallbackEmojiContext)
  const [failedSources, setFailedSources] = useState<string[]>([])
  const [defaultIconSources, setDefaultIconSources] = useState<string[]>([])
  const currentSrc = [src, fallbackSrc]
    .filter((source, index, sources): source is string =>
      Boolean(source) && sources.indexOf(source) === index,
    )
    .find((source) => !failedSources.includes(source))

  if (!currentSrc || (fallbackEmojiEnabled && defaultIconSources.includes(currentSrc))) {
    if (fallbackEmojiEnabled) {
      return (
        <div
          className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/75 text-[17px] leading-none"
          aria-label={`${label} 的回退图标`}
        >
          {fallbackEmojiForKey(fallbackKey)}
        </div>
      )
    }

    return (
      <div
        className="flex size-6 shrink-0 items-center justify-center rounded-md bg-[var(--panel)] text-[var(--muted)] outline outline-1 outline-black/6"
        aria-label={label}
      >
        <Globe className="size-3" />
      </div>
    )
  }

  return (
    <img
      key={`${currentSrc}|${fallbackEmojiEnabled ? 'check-default' : 'normal'}`}
      src={currentSrc}
      alt=""
      width={24}
      height={24}
      className="size-6 shrink-0 rounded-md object-contain"
      loading="lazy"
      onLoad={(event) => {
        if (!fallbackEmojiEnabled || !fallbackSrc) {
          return
        }

        void isDefaultFavicon(event.currentTarget, fallbackSrc).then((isDefault) => {
          if (!isDefault) {
            return
          }

          setDefaultIconSources((current) =>
            current.includes(currentSrc) ? current : [...current, currentSrc],
          )
        })
      }}
      onError={() => {
        setFailedSources((current) =>
          current.includes(currentSrc) ? current : [...current, currentSrc],
        )
      }}
    />
  )
}

function PlainIconButton({
  ariaLabel,
  children,
  disabled = false,
  onClick,
  title,
}: {
  ariaLabel: string
  children: ReactNode
  disabled?: boolean
  onClick: () => void
  title?: string
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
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

async function isDefaultFavicon(image: HTMLImageElement, source: string) {
  const referenceUrl = defaultFaviconReferenceUrl(source)
  if (!referenceUrl) {
    return false
  }

  const imageFingerprint = faviconPixelFingerprint(image)
  if (imageFingerprint === null) {
    return false
  }

  let referenceFingerprint = defaultFaviconFingerprintCache.get(referenceUrl)
  if (!referenceFingerprint) {
    referenceFingerprint = loadFaviconFingerprint(referenceUrl)
    defaultFaviconFingerprintCache.set(referenceUrl, referenceFingerprint)
  }

  return imageFingerprint === await referenceFingerprint
}

function defaultFaviconReferenceUrl(source: string) {
  try {
    const referenceUrl = new URL(source)
    const missingPageUrl = 'https://mytab-fallback-icon.invalid/'

    if (referenceUrl.searchParams.has('pageUrl')) {
      referenceUrl.searchParams.set('pageUrl', missingPageUrl)
      return referenceUrl.toString()
    }

    if (referenceUrl.searchParams.has('domain_url')) {
      referenceUrl.searchParams.set('domain_url', missingPageUrl)
      return referenceUrl.toString()
    }
  } catch {
    return null
  }

  return null
}

function loadFaviconFingerprint(source: string) {
  return new Promise<number | null>((resolve) => {
    const image = new Image()
    image.onload = () => resolve(faviconPixelFingerprint(image))
    image.onerror = () => resolve(null)
    image.src = source
  })
}

function faviconPixelFingerprint(image: CanvasImageSource) {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 32
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) {
      return null
    }

    context.clearRect(0, 0, 32, 32)
    context.drawImage(image, 0, 0, 32, 32)

    let hash = 2_166_136_261
    for (const value of context.getImageData(0, 0, 32, 32).data) {
      hash ^= value
      hash = Math.imul(hash, 16_777_619)
    }

    return hash >>> 0
  } catch {
    return null
  }
}

function formatDateForFileName(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function downloadJsonFile(value: unknown, fileName: string) {
  const blob = new Blob([`${JSON.stringify(value, null, 2)}\n`], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

function formatCompactClickTotal(total: number) {
  return total >= 1000 ? `${(total / 1000).toFixed(1)}k` : String(total)
}

function spaceSortableId(spaceId: string) {
  return `space:${spaceId}`
}

function groupSortableId(groupId: string) {
  return `group:${groupId}`
}

function savedTabSortableId(bookmarkId: string) {
  return `saved-tab:${bookmarkId}`
}

function groupDropId(groupId: string) {
  return `group-drop:${groupId}`
}

function getBookmarkApiSortIndex(sourceIndex: number, targetIndex: number) {
  return sourceIndex < targetIndex ? targetIndex + 1 : targetIndex
}

function resolveSortableBookmarkTarget(
  activeSpace: Space,
  data: Record<string, unknown> | undefined,
): { groupId: string; index: number } | null {
  if (!data) {
    return null
  }

  if (data.type === 'saved-tab') {
    const groupId = String(data.groupId)
    const bookmarkId = String(data.bookmarkId)
    const group = activeSpace.groups.find((entry) => entry.id === groupId)
    const index = group?.items.findIndex((item) => item.id === bookmarkId) ?? -1

    return index === -1 ? null : { groupId, index }
  }

  if (data.type === 'group-drop') {
    const groupId = String(data.groupId)
    const group = activeSpace.groups.find((entry) => entry.id === groupId)

    return group ? { groupId, index: group.items.length } : null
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

function updateAndRelocateBookmark(
  workspace: WorkspaceState,
  sourceSpaceId: string,
  sourceGroupId: string,
  targetSpaceId: string,
  targetGroupId: string,
  bookmark: Bookmark,
) {
  const locationChanged = sourceGroupId !== targetGroupId

  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => ({
      ...space,
      groups: space.groups.map((group) => {
        if (!locationChanged && space.id === sourceSpaceId && group.id === sourceGroupId) {
          return {
            ...group,
            items: group.items.map((item) => (item.id === bookmark.id ? bookmark : item)),
          }
        }

        if (space.id === sourceSpaceId && group.id === sourceGroupId) {
          return {
            ...group,
            items: group.items.filter((item) => item.id !== bookmark.id),
          }
        }

        if (space.id === targetSpaceId && group.id === targetGroupId) {
          return {
            ...group,
            collapsed: false,
            items: [...group.items, bookmark],
          }
        }

        return group
      }),
    })),
  }
}

function moveSavedTabToIndex(
  workspace: WorkspaceState,
  spaceId: string,
  bookmarkId: string,
  sourceGroupId: string,
  targetGroupId: string,
  targetIndex: number,
) {
  const sourceSpace = workspace.spaces.find((space) => space.id === spaceId)
  const sourceGroup = sourceSpace?.groups.find((group) => group.id === sourceGroupId)
  const sourceIndex = sourceGroup?.items.findIndex((item) => item.id === bookmarkId) ?? -1
  const sourceItem = sourceGroup?.items[sourceIndex]

  if (!sourceItem || sourceIndex === -1) {
    return workspace
  }

  if (sourceGroupId === targetGroupId && sourceIndex === targetIndex) {
    return workspace
  }

  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => {
      if (space.id !== spaceId) {
        return space
      }

      if (sourceGroupId === targetGroupId) {
        return {
          ...space,
          groups: space.groups.map((group) =>
            group.id === sourceGroupId
              ? {
                  ...group,
                  items: arrayMove(
                    group.items,
                    sourceIndex,
                    Math.max(0, Math.min(targetIndex, group.items.length - 1)),
                  ),
                }
              : group,
          ),
        }
      }

      const groupsWithoutSource = space.groups.map((group) =>
        group.id === sourceGroupId
          ? {
              ...group,
              items: group.items.filter((item) => item.id !== bookmarkId),
            }
          : group,
      )

      return {
        ...space,
        groups: groupsWithoutSource.map((group) => {
          if (group.id !== targetGroupId) {
            return group
          }

          const nextItems = [...group.items]
          nextItems.splice(Math.max(0, Math.min(targetIndex, nextItems.length)), 0, sourceItem)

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

function expandGroupInWorkspace(workspace: WorkspaceState, spaceId: string, groupId: string) {
  return {
    ...workspace,
    spaces: workspace.spaces.map((space) =>
      space.id === spaceId
        ? {
            ...space,
            groups: space.groups.map((group) =>
              group.id === groupId ? { ...group, collapsed: false } : group,
            ),
          }
        : space,
    ),
  }
}

function moveSpaceToIndex(
  workspace: WorkspaceState,
  spaceId: string,
  targetIndex: number,
) {
  const sourceIndex = workspace.spaces.findIndex((space) => space.id === spaceId)

  if (sourceIndex === -1 || sourceIndex === targetIndex) {
    return workspace
  }

  return {
    ...workspace,
    spaces: arrayMove(workspace.spaces, sourceIndex, targetIndex),
  }
}

function moveGroupToIndex(
  workspace: WorkspaceState,
  spaceId: string,
  groupId: string,
  targetIndex: number,
) {
  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => {
      if (space.id !== spaceId) {
        return space
      }

      const sourceIndex = space.groups.findIndex((group) => group.id === groupId)
      if (sourceIndex === -1 || sourceIndex === targetIndex) {
        return space
      }

      return {
        ...space,
        groups: arrayMove(space.groups, sourceIndex, targetIndex),
      }
    }),
  }
}

function moveGroupToSpace(
  workspace: WorkspaceState,
  sourceSpaceId: string,
  groupId: string,
  targetSpaceId: string,
) {
  if (sourceSpaceId === targetSpaceId) {
    return workspace
  }

  const sourceSpace = workspace.spaces.find((space) => space.id === sourceSpaceId)
  const groupToMove = sourceSpace?.groups.find((group) => group.id === groupId)

  if (!groupToMove) {
    return workspace
  }

  return {
    ...workspace,
    spaces: workspace.spaces.map((space) => {
      if (space.id === sourceSpaceId) {
        return {
          ...space,
          groups: space.groups.filter((group) => group.id !== groupId),
        }
      }

      if (space.id === targetSpaceId) {
        return {
          ...space,
          groups: [...space.groups, groupToMove],
        }
      }

      return space
    }),
  }
}

function getGroupName(space: Space, groupId: string) {
  return space.groups.find((group) => group.id === groupId)?.name ?? '分组'
}

function countBookmarks(space: Space) {
  return space.groups.reduce((total, group) => total + group.items.length, 0)
}

function countUnsupportedItems(space: Space) {
  return (
    (space.unsupportedItemCount ?? 0) +
    space.groups.reduce((total, group) => total + (group.unsupportedItemCount ?? 0), 0)
  )
}

function findSpace(workspace: WorkspaceState, spaceId: string) {
  return workspace.spaces.find((space) => space.id === spaceId) ?? null
}

function findGroup(space: Space, groupId: string) {
  return space.groups.find((group) => group.id === groupId) ?? null
}

function findBookmark(space: Space, groupId: string, bookmarkId: string) {
  const group = findGroup(space, groupId)
  const bookmark = group?.items.find((item) => item.id === bookmarkId) ?? null

  return group && bookmark ? { group, bookmark } : null
}

function toDragTransform(transform: { x: number; y: number; scaleX: number; scaleY: number }) {
  return `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scaleX}, ${transform.scaleY})`
}

export default App
