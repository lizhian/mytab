import clsx from 'clsx'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  ExternalLink,
  GitBranch,
  GitFork,
  Plus,
  RefreshCw,
  Search,
  Smile,
  Star,
  Trash2,
} from 'lucide-react'
import {
  Fragment,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { SwitchIndicator } from './SwitchIndicator'
import type {
  GithubRefreshProgress,
  GithubRepository,
  GithubRepositoryData,
  GithubSettings,
} from './lib/github'
import {
  calculateDailyStarIncrements,
  calculateThirtyDayStarChange,
  calculateSevenDayStarChange,
  calculateTodayStarChange,
  getGithubRepositoryStarSamples,
  type GithubStarHistory,
} from './lib/github-star-history'
import {
  getActiveGithubRepositoryTypes,
  getSelectedGithubRepositoryTypeKeys,
  normalizeGithubRepositoryTypeName,
  type GithubRepositoryTypeState,
} from './lib/github-repository-types'
import { fallbackEmojiForKey, repositoryTypeToneForKey } from './lib/visual-identity'
import type { GithubStarredSort } from './lib/persistence'

type GithubViewMode = 'starred' | 'owned'
type SortDirection = 'asc' | 'desc'
type StarredSortField = 'name' | 'stargazerCount' | 'trend' | 'starredAt' | 'lastCommitAt'
type OwnedSortField = 'name' | 'lastCommitAt'

type OwnedSort = {
  field: OwnedSortField
  direction: SortDirection
}

type ActiveRepositoryType = ReturnType<typeof getActiveGithubRepositoryTypes>[number]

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
const STAR_HIGHLIGHT_COLOR = '#9a6f00'
const NEGATIVE_TREND_COLOR = '#d98282'
const REPOSITORY_DETAILS_ANIMATION_MS = 300

export function GithubRepositoryView({
  data,
  error,
  history,
  isLoading,
  onAddRepositoryType,
  onRepositoryTypeChange,
  onRefresh,
  onStarredSortChange,
  refreshProgress,
  repositoryTypes,
  starredSort,
  view,
}: {
  data: GithubRepositoryData | null
  error: string | null
  history: GithubStarHistory
  isLoading: boolean
  onAddRepositoryType: (repository: GithubRepository, name: string) => Promise<void>
  onRepositoryTypeChange: (repository: GithubRepository, typeKey: string, selected: boolean) => void
  onRefresh: () => void
  onStarredSortChange: (sort: GithubStarredSort) => void
  refreshProgress?: GithubRefreshProgress | null
  repositoryTypes: GithubRepositoryTypeState
  starredSort: GithubStarredSort
  view: GithubViewMode
}) {
  const isStarredView = view === 'starred'
  const viewTitle = isStarredView ? 'Github Stars' : 'Github Repos'
  const [ownedSort, setOwnedSort] = useState<OwnedSort>({ field: 'lastCommitAt', direction: 'desc' })
  const [expandedRepositoryIds, setExpandedRepositoryIds] = useState<Set<string>>(() => new Set())
  const [renderedRepositoryDetailIds, setRenderedRepositoryDetailIds] = useState<Set<string>>(() => new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const now = useSyncExternalStore(subscribeToMinuteClock, getMinuteClock, getMinuteClock)
  const starredTrendChanges = useMemo(() => (
    isStarredView
      ? new Map(
          (data?.starred ?? []).map((repository) => [
            repository.id,
            calculateSevenDayStarChange(
              getGithubRepositoryStarSamples(history, data?.login ?? '', repository.id),
            ),
          ]),
        )
      : new Map<string, number | undefined>()
  ), [data, history, isStarredView])
  const repositoryTypeSearchTextById = useMemo(() => {
    const login = data?.login.trim().toLowerCase() ?? ''
    const repositories = repositoryTypes.accounts[login]?.repositories ?? {}
    const activeTypeNames = new Map(
      Object.entries(repositoryTypes.types)
        .filter(([, type]) => !type.deleted)
        .map(([typeKey, type]) => [typeKey, type.name.toLocaleLowerCase()]),
    )

    return new Map(Object.entries(repositories).map(([repositoryId, repository]) => [
      repositoryId,
      repository.assignments
        .map((typeKey) => activeTypeNames.get(typeKey) ?? '')
        .filter(Boolean)
        .join(' '),
    ]))
  }, [data?.login, repositoryTypes])

  const repositories = useMemo(() => {
    if (!data) {
      return []
    }

    const sortedRepositories = isStarredView
      ? sortGithubRepositories(
          data.starred,
          starredSort.field,
          starredSort.direction,
          starredTrendChanges,
        )
      : sortGithubRepositories(data.owned, ownedSort.field, ownedSort.direction)

    const normalizedQuery = searchQuery.trim().toLowerCase()
    return normalizedQuery
      ? sortedRepositories.filter((repository) => repositoryMatchesSearch(
          repository,
          normalizedQuery,
          repositoryTypeSearchTextById.get(repository.id) ?? '',
        ))
      : sortedRepositories
  }, [data, isStarredView, ownedSort, repositoryTypeSearchTextById, searchQuery, starredSort, starredTrendChanges])
  const starredRepositories = data?.starred ?? []
  const totalRepositoryCount = isStarredView ? starredRepositories.length : (data?.owned.length ?? 0)
  const profileUrl = data?.login
    ? isStarredView
      ? `https://github.com/stars/${encodeURIComponent(data.login)}`
      : `https://github.com/${encodeURIComponent(data.login)}?tab=repositories`
    : ''
  const expandedRepositoryCount = isStarredView
    ? starredRepositories.reduce(
        (count, repository) => count + (expandedRepositoryIds.has(repository.id) ? 1 : 0),
        0,
      )
    : 0
  const handleRepositoryDetailsExited = useCallback((repositoryId: string) => {
    setRenderedRepositoryDetailIds((current) => {
      if (!current.has(repositoryId)) {
        return current
      }
      const next = new Set(current)
      next.delete(repositoryId)
      return next
    })
  }, [])

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden font-medium">
      <header className="scrollbar-thin shrink-0 overflow-x-auto overflow-y-hidden border-b border-black/6">
        <div className="flex min-w-[640px] items-center gap-2 px-4 py-2.5">
          {isStarredView ? (
            <Star className="size-5 shrink-0 text-[var(--text-strong)]" aria-hidden="true" />
          ) : (
            <GitBranch className="size-5 shrink-0 text-[var(--text-strong)]" aria-hidden="true" />
          )}
          <h2 className="shrink-0 truncate text-[14px] font-semibold text-[var(--text-strong)]">
            {viewTitle}
          </h2>
          <span className="shrink-0 rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
            {totalRepositoryCount.toLocaleString()} 个仓库
          </span>
          {data?.login ? (
            <a
              href={profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`打开 @${data.login} 的 ${viewTitle}`}
              className="max-w-32 shrink-0 truncate rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[11px] text-[var(--muted)] transition-colors hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
            >
              @{data.login}
            </a>
          ) : null}

          <form
            className="relative ml-auto min-w-32 basis-40 grow-0 shrink-0 transition-[flex-grow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-within:grow focus-within:shrink"
            role="search"
            action="https://github.com/search"
            method="get"
            target="_blank"
            rel="noopener noreferrer"
          >
            <label className="sr-only" htmlFor={`github-repository-search-${view}`}>搜索 {viewTitle}</label>
            <input
              id={`github-repository-search-${view}`}
              name="q"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索仓库"
              className="h-8 w-full appearance-none rounded-md bg-transparent pl-3 pr-9 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] transition-[background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus:bg-[var(--panel)]"
            />
            <input type="hidden" name="type" value="repositories" />
            <button
              type="submit"
              aria-label="在 Github 搜索仓库"
              title="在 Github 搜索"
              className="absolute right-0 top-0 inline-flex size-8 items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
            >
              <Search className="size-3.5" aria-hidden="true" />
            </button>
          </form>

          {isStarredView ? (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="收起所有关注仓库"
                title="收起所有"
                disabled={expandedRepositoryCount === 0}
                onClick={() => setExpandedRepositoryIds(new Set())}
                className="inline-flex size-8 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronsUp className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="展开所有关注仓库"
                title="展开所有"
                disabled={starredRepositories.length === 0 || expandedRepositoryCount === starredRepositories.length}
                onClick={() => {
                  const repositoryIds = new Set(starredRepositories.map((repository) => repository.id))
                  setRenderedRepositoryDetailIds(repositoryIds)
                  setExpandedRepositoryIds(repositoryIds)
                }}
                className="inline-flex size-8 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronsDown className="size-3.5" />
              </button>
            </div>
          ) : null}

          <button
            type="button"
            aria-label="刷新 Github 仓库"
            title={isLoading ? '正在刷新' : '刷新'}
            disabled={isLoading}
            onClick={onRefresh}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <RefreshCw className={clsx('size-3.5', isLoading ? 'animate-spin motion-reduce:animate-none' : '')} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-auto px-4 pb-3 pt-3">
        <div aria-live="polite" className="sr-only">
          {isLoading
            ? refreshProgress?.forks.status === 'loading'
              ? '正在对比 Fork 仓库'
              : refreshProgress?.forks.status === 'done'
                ? '仓库已获取，正在保存'
                : '正在加载 Github 仓库'
            : error
              ? `加载失败：${error}`
              : `已加载 ${repositories.length} 个仓库`}
        </div>

        {error ? (
          <div className="mb-3 flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] leading-5 text-red-800">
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
          <div className="flex min-h-[260px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] text-[13px] text-[var(--muted)]">
            <RefreshCw className="mr-2 size-4 animate-spin motion-reduce:animate-none" />
            正在加载仓库
          </div>
        ) : repositories.length === 0 ? (
          <div className="flex min-h-[260px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] px-5 text-center text-[13px] text-[var(--muted)]">
            {searchQuery.trim()
              ? '没有匹配的仓库'
              : isStarredView ? '暂无关注仓库' : '暂无本人拥有的仓库'}
          </div>
        ) : isStarredView ? (
          <StarredRepositoryTable
            history={history}
            expandedRepositoryIds={expandedRepositoryIds}
            renderedRepositoryDetailIds={renderedRepositoryDetailIds}
            login={data?.login ?? ''}
            onAddRepositoryType={onAddRepositoryType}
            onRepositoryDetailsExited={handleRepositoryDetailsExited}
            onRepositoryTypeChange={onRepositoryTypeChange}
            onToggleRepository={(repositoryId) => {
              if (!expandedRepositoryIds.has(repositoryId)) {
                setRenderedRepositoryDetailIds((current) => new Set(current).add(repositoryId))
              }
              setExpandedRepositoryIds((current) => {
                const next = new Set(current)
                if (next.has(repositoryId)) {
                  next.delete(repositoryId)
                } else {
                  next.add(repositoryId)
                }
                return next
              })
            }}
            repositories={repositories}
            repositoryTypes={repositoryTypes}
            sort={starredSort}
            trendChanges={starredTrendChanges}
            now={now}
            onSort={(field) => onStarredSortChange(nextSort(starredSort, field))}
          />
        ) : (
          <OwnedRepositoryTable
            repositories={repositories}
            sort={ownedSort}
            now={now}
            onSort={(field) => setOwnedSort((current) => nextSort(current, field))}
          />
        )}
      </div>

      {isLoading ? (
        <GithubRefreshStatusBar progress={refreshProgress ?? null} />
      ) : null}
    </div>
  )
}

function GithubRefreshStatusBar({
  progress,
}: {
  progress: GithubRefreshProgress | null
}) {
  const starred = progress?.starred ?? { status: 'loading' as const, loaded: 0 }
  const owned = progress?.owned ?? { status: 'loading' as const, loaded: 0 }
  const forks = progress?.forks ?? { status: 'pending' as const, completed: 0, total: 0 }

  const metrics = calculateGithubRefreshMetrics(starred, owned, forks)
  const percent = metrics
    ? Math.min(
        starred.status === 'done' && owned.status === 'done' && forks.status === 'done' ? 100 : 99,
        Math.round((metrics.value / metrics.max) * 100),
      )
    : null

  return (
    <div className="shrink-0 border-t border-black/6 bg-[var(--surface-muted)] px-4 py-2 text-[12px] text-[var(--text)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-strong)]">
          <RefreshCw className="size-3 shrink-0 animate-spin text-[var(--accent)] motion-reduce:animate-none" aria-hidden="true" />
          <span>刷新详情</span>
        </span>

        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 [font-variant-numeric:tabular-nums]">
          <GithubRefreshStageItem
            label="关注仓库"
            status={starred.status}
            detail={formatRepositoryCountProgress(starred.loaded, starred.total, starred.status)}
          />
          <GithubRefreshStageItem
            label="我的仓库"
            status={owned.status}
            detail={formatRepositoryCountProgress(owned.loaded, owned.total, owned.status)}
          />
          {forks.total > 0 || forks.status === 'loading' ? (
            <GithubRefreshStageItem
              label="Fork 对比"
              status={forks.status}
              detail={`${forks.completed.toLocaleString()}/${forks.total.toLocaleString()}`}
              extra={forks.status === 'loading' ? forks.currentRepository : undefined}
            />
          ) : null}
        </div>

        {percent !== null ? (
          <span className="ml-auto shrink-0 text-[11px] font-medium text-[var(--text)] [font-variant-numeric:tabular-nums]">
            {percent}%
          </span>
        ) : null}
      </div>

      <progress
        className="github-refresh-progress mt-1.5 block h-1 w-full"
        aria-label="Github 仓库刷新进度"
        max={metrics?.max}
        value={metrics?.value}
      />
    </div>
  )
}

function GithubRefreshStageItem({
  detail,
  extra,
  label,
  status,
}: {
  detail: string
  extra?: string
  label: string
  status: 'pending' | 'loading' | 'done'
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      {status === 'done' ? (
        <Check className="size-3 shrink-0 text-emerald-600" aria-hidden="true" />
      ) : (
        <span
          className={clsx(
            'size-1.5 shrink-0 rounded-full',
            status === 'loading' ? 'bg-[var(--accent)]' : 'bg-black/20',
          )}
          aria-hidden="true"
        />
      )}
      <span className={status === 'done' ? 'text-[var(--text)]' : 'text-[var(--text-strong)]'}>
        {label}
      </span>
      <span className="text-[var(--text)]">{detail}</span>
      {extra ? (
        <span
          title={extra}
          className="max-w-44 truncate rounded bg-[var(--panel)] px-1 py-0.5 text-[11px] text-[var(--text)]"
        >
          {extra}
        </span>
      ) : null}
    </span>
  )
}

function formatRepositoryCountProgress(
  loaded: number,
  total: number | undefined,
  status: 'loading' | 'done',
) {
  if (status === 'done') {
    return `${loaded.toLocaleString()}`
  }
  if (typeof total === 'number' && total > 0) {
    return `${loaded.toLocaleString()}/${total.toLocaleString()}`
  }
  if (loaded > 0) {
    return `${loaded.toLocaleString()}`
  }
  return '获取中…'
}

function calculateGithubRefreshMetrics(
  starred: GithubRefreshProgress['starred'],
  owned: GithubRefreshProgress['owned'],
  forks: GithubRefreshProgress['forks'],
) {
  if (forks.status === 'pending') {
    return null
  }

  const starredTotal = starred.status === 'done'
    ? Math.max(starred.loaded, starred.total ?? starred.loaded)
    : starred.total
  const ownedTotal = owned.status === 'done'
    ? Math.max(owned.loaded, owned.total ?? owned.loaded)
    : owned.total

  if (starredTotal === undefined || ownedTotal === undefined) {
    return null
  }

  const forkTotal = forks.total
  const forkCompleted = Math.min(forks.completed, forkTotal)
  const max = starredTotal + ownedTotal + forkTotal
  if (max <= 0) {
    return null
  }

  const rawValue = Math.min(starred.loaded, starredTotal) + Math.min(owned.loaded, ownedTotal) + forkCompleted
  const allDone = starred.status === 'done' && owned.status === 'done' && forks.status === 'done'
  return {
    max,
    value: allDone ? max : Math.min(rawValue, Math.max(0, max - 1)),
  }
}

function StarredRepositoryTable({
  expandedRepositoryIds,
  history,
  login,
  onAddRepositoryType,
  onRepositoryDetailsExited,
  now,
  onRepositoryTypeChange,
  onSort,
  onToggleRepository,
  repositories,
  renderedRepositoryDetailIds,
  repositoryTypes,
  sort,
  trendChanges,
}: {
  expandedRepositoryIds: ReadonlySet<string>
  history: GithubStarHistory
  login: string
  onAddRepositoryType: (repository: GithubRepository, name: string) => Promise<void>
  onRepositoryDetailsExited: (repositoryId: string) => void
  now: number
  onRepositoryTypeChange: (repository: GithubRepository, typeKey: string, selected: boolean) => void
  onSort: (field: StarredSortField) => void
  onToggleRepository: (repositoryId: string) => void
  repositories: GithubRepository[]
  renderedRepositoryDetailIds: ReadonlySet<string>
  repositoryTypes: GithubRepositoryTypeState
  sort: GithubStarredSort
  trendChanges: Map<string, number | undefined>
}) {
  const samplesByRepository = useMemo(() => new Map(
    repositories.map((repository) => [
      repository.id,
      getGithubRepositoryStarSamples(history, login, repository.id),
    ]),
  ), [history, login, repositories])
  const maximumPositiveTrend = repositories.reduce(
    (maximum, repository) => Math.max(maximum, trendChanges.get(repository.id) ?? 0),
    0,
  )
  const activeRepositoryTypes = useMemo(
    () => getActiveGithubRepositoryTypes(repositoryTypes),
    [repositoryTypes],
  )

  return (
    <div className="min-w-[660px]">
      <table className="w-full table-fixed border-separate border-spacing-0 text-left">
        <thead>
          <tr className="h-10 align-middle text-[13px] text-[var(--muted)]">
            <SortHeader className="w-auto" field="name" label="仓库名称" sort={sort} onSort={onSort} />
            <SortHeader align="center" className="w-[72px]" field="stargazerCount" label="Star" sort={sort} onSort={onSort} />
            <SortHeader align="center" className="w-[72px]" field="trend" label="趋势" sort={sort} onSort={onSort} />
            <SortHeader align="center" className="w-[72px]" field="starredAt" label="关注" sort={sort} onSort={onSort} />
            <SortHeader align="center" className="w-[72px]" field="lastCommitAt" label="提交" sort={sort} onSort={onSort} />
          </tr>
        </thead>
        <tbody>
          {repositories.map((repository, index) => {
            const samples = samplesByRepository.get(repository.id) ?? []
            const isExpanded = expandedRepositoryIds.has(repository.id)
            const followsExpandedRepository = index > 0
              && expandedRepositoryIds.has(repositories[index - 1].id)
            const detailsId = `github-repository-details-${repository.id}`
            const selectedTypeKeys = new Set(
              getSelectedGithubRepositoryTypeKeys(repositoryTypes, login, repository.id),
            )
            const selectedTypes = activeRepositoryTypes.filter((type) => selectedTypeKeys.has(type.key))

            return (
              <Fragment key={repository.id}>
                <tr className={clsx('group', followsExpandedRepository && '[&>td]:border-t-0')}>
                  <td className="border-t border-black/6 py-2.5 pr-3">
                    <div className="flex min-w-0 items-stretch gap-2">
                      <RepositoryLink repository={repository} />
                      <button
                        type="button"
                        aria-controls={detailsId}
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? '收起' : '展开'} ${repository.nameWithOwner} 仓库详情`}
                        title={isExpanded ? '收起仓库详情' : '展开仓库详情'}
                        onClick={() => onToggleRepository(repository.id)}
                        className="flex min-h-7 min-w-8 flex-1 items-center justify-end gap-1.5 rounded-md text-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
                      >
                        <RepositoryTypeSummary
                          emojiEnabled={repositoryTypes.emojiEnabled.value}
                          types={selectedTypes}
                        />
                        <ChevronDown
                          className={clsx(
                            'size-3.5 opacity-35 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:opacity-70',
                            isExpanded && 'rotate-180',
                          )}
                        />
                      </button>
                    </div>
                  </td>
                  <td className="whitespace-nowrap border-t border-black/6 py-2.5 text-center text-[13px] font-medium [font-variant-numeric:tabular-nums]">
                    <span
                      title={typeof repository.stargazerCount === 'number'
                        ? repository.stargazerCount.toLocaleString()
                        : undefined}
                      style={typeof repository.stargazerCount === 'number'
                        ? { color: getStarCountColor(repository.stargazerCount) }
                        : undefined}
                      className={typeof repository.stargazerCount === 'number' ? undefined : 'text-[var(--muted)]'}
                    >
                      {typeof repository.stargazerCount === 'number'
                        ? formatCompactMetric(repository.stargazerCount)
                        : '-'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap border-t border-black/6 py-2.5 text-center text-[13px] [font-variant-numeric:tabular-nums]">
                    <StarTrendValue
                      change={trendChanges.get(repository.id)}
                      maximumPositiveTrend={maximumPositiveTrend}
                    />
                  </td>
                  <td className="whitespace-nowrap border-t border-black/6 py-2.5 text-center text-[13px] font-medium text-[var(--muted)]">
                    <time dateTime={repository.starredAt} title={formatExactTime(repository.starredAt)}>
                      {formatRelativeTime(repository.starredAt, now)}
                    </time>
                  </td>
                  <td className="whitespace-nowrap border-t border-black/6 py-2.5 text-center text-[13px] font-medium text-[var(--muted)]">
                    <CommitTime date={repository.lastCommitAt} now={now} />
                  </td>
                </tr>
                {renderedRepositoryDetailIds.has(repository.id) ? (
                  <LazyRepositoryDetailsRow
                    detailsId={detailsId}
                    emojiEnabled={repositoryTypes.emojiEnabled.value}
                    isExpanded={isExpanded}
                    repository={repository}
                    repositoryTypes={activeRepositoryTypes}
                    samples={samples}
                    selectedTypeKeys={selectedTypeKeys}
                    onAddRepositoryType={onAddRepositoryType}
                    onExited={onRepositoryDetailsExited}
                    onRepositoryTypeChange={onRepositoryTypeChange}
                  />
                ) : null}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function LazyRepositoryDetailsRow({
  detailsId,
  emojiEnabled,
  isExpanded,
  onAddRepositoryType,
  onExited,
  onRepositoryTypeChange,
  repository,
  repositoryTypes,
  samples,
  selectedTypeKeys,
}: {
  detailsId: string
  emojiEnabled: boolean
  isExpanded: boolean
  onAddRepositoryType: (repository: GithubRepository, name: string) => Promise<void>
  onExited: (repositoryId: string) => void
  onRepositoryTypeChange: (repository: GithubRepository, typeKey: string, selected: boolean) => void
  repository: GithubRepository
  repositoryTypes: ActiveRepositoryType[]
  samples: StarTrendSample[]
  selectedTypeKeys: ReadonlySet<string>
}) {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    let firstFrame = 0
    let secondFrame = 0
    let unmountTimer = 0

    if (isExpanded) {
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => {
          setIsOpen(true)
        })
      })
    } else {
      unmountTimer = window.setTimeout(() => {
        onExited(repository.id)
      }, REPOSITORY_DETAILS_ANIMATION_MS)
    }

    return () => {
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(secondFrame)
      window.clearTimeout(unmountTimer)
    }
  }, [isExpanded, onExited, repository.id])

  const isVisuallyOpen = isExpanded && isOpen

  return (
    <tr id={detailsId} aria-hidden={!isVisuallyOpen}>
      <td
        colSpan={5}
        className={clsx(
          'border-x border-black/6 bg-[var(--surface-muted)] p-0',
          isVisuallyOpen && 'border-y',
        )}
      >
        <div
          inert={!isVisuallyOpen}
          className={clsx(
            'grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
            isVisuallyOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-60',
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <ExpandedRepositoryDetails
              emojiEnabled={emojiEnabled}
              repository={repository}
              repositoryTypes={repositoryTypes}
              samples={samples}
              selectedTypeKeys={selectedTypeKeys}
              onAddRepositoryType={onAddRepositoryType}
              onRepositoryTypeChange={onRepositoryTypeChange}
            />
          </div>
        </div>
      </td>
    </tr>
  )
}

function OwnedRepositoryTable({
  now,
  onSort,
  repositories,
  sort,
}: {
  now: number
  onSort: (field: OwnedSortField) => void
  repositories: GithubRepository[]
  sort: OwnedSort
}) {
  return (
    <div className="min-w-[680px]">
      <table className="w-full table-fixed border-separate border-spacing-0 text-left">
        <colgroup>
          <col className="w-[42%]" />
          <col />
          <col className="w-[72px]" />
          <col className="w-[72px]" />
        </colgroup>
        <thead>
          <tr className="h-10 align-middle text-[13px] text-[var(--muted)]">
            <SortHeader className="" field="name" label="仓库名称" sort={sort} onSort={onSort} />
            <th scope="col" className="h-10 px-1 align-middle font-medium">上游仓库</th>
            <th scope="col" className="h-10 px-1 text-center align-middle font-medium">类型</th>
            <SortHeader align="center" className="" field="lastCommitAt" label="提交" sort={sort} onSort={onSort} />
          </tr>
        </thead>
        <tbody>
          {repositories.map((repository) => (
            <tr key={repository.id}>
              <td className="border-t border-black/6 py-2.5 pr-3">
                <RepositoryLink
                  repository={repository}
                  label={repository.nameWithOwner.slice(repository.nameWithOwner.indexOf('/') + 1)}
                />
              </td>
              <td className="border-t border-black/6 py-2.5 pr-3 text-[12px]">
                {repository.isFork ? (
                  repository.parent ? (
                    <div className="flex min-w-0 items-center gap-2">
                      <a
                        href={repository.parent.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-w-0 items-center gap-1 text-[var(--muted)] transition-colors hover:text-[var(--text-strong)] focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
                      >
                        <GitFork className="size-3 shrink-0" />
                        <span className="truncate">{repository.parent.nameWithOwner}</span>
                      </a>
                      {typeof repository.behindBy === 'number' && typeof repository.aheadBy === 'number' ? (
                        repository.behindBy > 0 || repository.aheadBy > 0 ? (
                          <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] [font-variant-numeric:tabular-nums]">
                            {repository.behindBy > 0 ? (
                              <span
                                aria-label={`落后 ${repository.behindBy}`}
                                title={`落后 ${repository.behindBy}`}
                                className="inline-flex items-center gap-0.5 text-red-600"
                              >
                                <ArrowDown className="size-3" aria-hidden="true" />
                                {repository.behindBy}
                              </span>
                            ) : null}
                            {repository.aheadBy > 0 ? (
                              <span
                                aria-label={`领先 ${repository.aheadBy}`}
                                title={`领先 ${repository.aheadBy}`}
                                className="inline-flex items-center gap-0.5 text-emerald-600"
                              >
                                <ArrowUp className="size-3" aria-hidden="true" />
                                {repository.aheadBy}
                              </span>
                            ) : null}
                          </span>
                        ) : null
                      ) : (
                        <span className="shrink-0 whitespace-nowrap text-[11px] text-[var(--muted)]">
                          无法比较
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--muted)]">
                      <GitFork className="size-3" />
                      上游不可用
                    </span>
                  )
                ) : (
                  <span className="text-[var(--muted)]/60">-</span>
                )}
              </td>
              <td className="border-t border-black/6 py-2.5 text-center">
                <span className={clsx(
                  'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                  repository.isPrivate ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800',
                )}>
                  {repository.isPrivate ? '私有' : '公共'}
                </span>
              </td>
              <td className="whitespace-nowrap border-t border-black/6 py-2.5 text-center text-[12px] font-medium text-[var(--muted)]">
                <CommitTime date={repository.lastCommitAt} now={now} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type StarTrendSample = {
  date: string
  starCount: number
  observedAt: string
}

function RepositoryTypeChip({
  asButton = false,
  disabled = false,
  emojiEnabled,
  isSelected = true,
  onClick,
  type,
}: {
  asButton?: boolean
  disabled?: boolean
  emojiEnabled: boolean
  isSelected?: boolean
  onClick?: () => void
  type: ActiveRepositoryType
}) {
  const tone = repositoryTypeToneForKey(type.key)
  const content = (
    <>
      {emojiEnabled ? <span aria-hidden="true">{fallbackEmojiForKey(type.key)}</span> : null}
      <span className="truncate">{type.name}</span>
    </>
  )
  const style = isSelected ? { backgroundColor: tone.label, color: tone.accent } : undefined
  const className = clsx(
    'inline-flex h-6 max-w-40 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium',
    isSelected ? undefined : 'bg-[var(--nav-active)] text-[var(--muted)]',
  )

  return asButton ? (
    <button
      type="button"
      aria-pressed={isSelected}
      disabled={disabled}
      onClick={onClick}
      style={style}
      className={clsx(
        className,
        'transition-[background-color,color,transform] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 disabled:cursor-wait disabled:opacity-55',
      )}
    >
      {content}
    </button>
  ) : (
    <span style={style} className={className}>{content}</span>
  )
}

function RepositoryTypeSummary({
  emojiEnabled,
  types,
}: {
  emojiEnabled: boolean
  types: ActiveRepositoryType[]
}) {
  const containerRef = useRef<HTMLSpanElement | null>(null)
  const measureRef = useRef<HTMLSpanElement | null>(null)
  const [visibleCount, setVisibleCount] = useState(types.length)

  useLayoutEffect(() => {
    const container = containerRef.current
    const measure = measureRef.current
    if (!container || !measure) {
      return
    }

    const calculate = () => {
      const chipWidths = Array.from(measure.querySelectorAll<HTMLElement>('[data-type-chip]'))
        .map((chip) => chip.offsetWidth)
      const overflowWidth = measure.querySelector<HTMLElement>('[data-type-overflow]')?.offsetWidth ?? 0
      const gap = 4
      const allWidth = chipWidths.reduce((total, width) => total + width, 0)
        + Math.max(0, chipWidths.length - 1) * gap
      if (allWidth <= container.clientWidth) {
        setVisibleCount(types.length)
        return
      }

      let usedWidth = 0
      let nextVisibleCount = 0
      for (let index = 0; index < chipWidths.length; index += 1) {
        const nextWidth = usedWidth + (index > 0 ? gap : 0) + chipWidths[index]
        if (nextWidth + gap + overflowWidth > container.clientWidth) {
          break
        }
        usedWidth = nextWidth
        nextVisibleCount = index + 1
      }
      setVisibleCount(nextVisibleCount)
    }

    calculate()
    const observer = new ResizeObserver(calculate)
    observer.observe(container)
    return () => observer.disconnect()
  }, [emojiEnabled, types])

  if (types.length === 0) {
    return <span className="min-w-0 flex-1" />
  }

  const hiddenTypes = types.slice(visibleCount)
  return (
    <span ref={containerRef} className="relative min-w-0 flex-1 overflow-hidden">
      <span className="flex items-center justify-end gap-1 overflow-hidden">
        {types.slice(0, visibleCount).map((type) => (
          <RepositoryTypeChip key={type.key} emojiEnabled={emojiEnabled} type={type} />
        ))}
        {hiddenTypes.length > 0 ? (
          <span
            title={hiddenTypes.map((type) => type.name).join('、')}
            className="inline-flex h-6 shrink-0 items-center rounded-md bg-[var(--nav-active)] px-1.5 text-[12px] font-medium text-[var(--muted)]"
          >
            +{hiddenTypes.length}
          </span>
        ) : null}
      </span>
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 flex items-center gap-1 whitespace-nowrap"
      >
        {types.map((type) => (
          <span key={type.key} data-type-chip>
            <RepositoryTypeChip emojiEnabled={emojiEnabled} type={type} />
          </span>
        ))}
        <span
          data-type-overflow
          className="inline-flex h-6 items-center rounded-md bg-[var(--nav-active)] px-1.5 text-[12px] font-medium"
        >
          +{types.length}
        </span>
      </span>
    </span>
  )
}

function StarTrendValue({
  change,
  maximumPositiveTrend,
}: {
  change: number | undefined
  maximumPositiveTrend: number
}) {
  return (
    <span
      title={change === undefined ? undefined : change.toLocaleString()}
      style={change === undefined ? undefined : { color: getStarTrendColor(change, maximumPositiveTrend) }}
      className={change === undefined ? 'text-[var(--muted)]' : 'font-medium'}
    >
      {formatStarChange(change)}
    </span>
  )
}

function getStarCountColor(starCount: number) {
  if (starCount <= 100) {
    return 'var(--text)'
  }
  if (starCount >= 100_000) {
    return STAR_HIGHLIGHT_COLOR
  }
  const minimum = Math.log10(100)
  const maximum = Math.log10(100_000)
  const logarithmicProgress = (Math.log10(starCount) - minimum) / (maximum - minimum)
  return interpolateMetricColor(logarithmicProgress ** 1.5)
}

function getStarTrendColor(change: number, maximumPositiveTrend: number) {
  if (change < 0) {
    return NEGATIVE_TREND_COLOR
  }
  if (change === 0 || maximumPositiveTrend <= 0) {
    return 'var(--text)'
  }
  return interpolateMetricColor(change / maximumPositiveTrend)
}

function interpolateMetricColor(progress: number) {
  const highlightWeight = Math.max(0, Math.min(1, progress)) * 100
  if (highlightWeight === 100) {
    return STAR_HIGHLIGHT_COLOR
  }
  return `color-mix(in oklab, var(--text) ${(100 - highlightWeight).toFixed(2)}%, ${STAR_HIGHLIGHT_COLOR} ${highlightWeight.toFixed(2)}%)`
}

function ExpandedRepositoryDetails({
  emojiEnabled,
  onAddRepositoryType,
  onRepositoryTypeChange,
  repository,
  repositoryTypes,
  samples,
  selectedTypeKeys,
}: {
  emojiEnabled: boolean
  onAddRepositoryType: (repository: GithubRepository, name: string) => Promise<void>
  onRepositoryTypeChange: (repository: GithubRepository, typeKey: string, selected: boolean) => void
  repository: GithubRepository
  repositoryTypes: ActiveRepositoryType[]
  samples: StarTrendSample[]
  selectedTypeKeys: ReadonlySet<string>
}) {
  const [isRepositoryTypeSearchOpen, setIsRepositoryTypeSearchOpen] = useState(false)
  const [repositoryTypeSearchQuery, setRepositoryTypeSearchQuery] = useState('')
  const [isRepositoryTypeSubmitting, setIsRepositoryTypeSubmitting] = useState(false)
  const [repositoryTypeError, setRepositoryTypeError] = useState<string | null>(null)
  const repositoryTypeSearchInputRef = useRef<HTMLInputElement | null>(null)
  const latest = samples[samples.length - 1]
  const totalStarCount = repository.stargazerCount ?? latest?.starCount
  const thirtyDayChange = calculateThirtyDayStarChange(samples)
  const sevenDayChange = calculateSevenDayStarChange(samples)
  const todayChange = calculateTodayStarChange(samples)
  const orderedRepositoryTypes = [...repositoryTypes].sort((left, right) => {
    const selectedComparison = Number(selectedTypeKeys.has(right.key)) - Number(selectedTypeKeys.has(left.key))
    return selectedComparison || left.name.localeCompare(right.name, 'zh-CN', {
      numeric: true,
      sensitivity: 'base',
    })
  })
  const normalizedRepositoryTypeSearchQuery = normalizeGithubRepositoryTypeName(repositoryTypeSearchQuery)
  const visibleRepositoryTypes = normalizedRepositoryTypeSearchQuery
    ? orderedRepositoryTypes.filter((type) => (
        normalizeGithubRepositoryTypeName(type.name).includes(normalizedRepositoryTypeSearchQuery)
      ))
    : orderedRepositoryTypes
  const canCreateRepositoryType = Boolean(normalizedRepositoryTypeSearchQuery)
    && visibleRepositoryTypes.length === 0

  useEffect(() => {
    if (isRepositoryTypeSearchOpen) {
      repositoryTypeSearchInputRef.current?.focus()
    }
  }, [isRepositoryTypeSearchOpen])

  const closeRepositoryTypeSearch = () => {
    setIsRepositoryTypeSearchOpen(false)
    setRepositoryTypeSearchQuery('')
    setRepositoryTypeError(null)
  }

  const createRepositoryType = async () => {
    if (!canCreateRepositoryType || isRepositoryTypeSubmitting) {
      return
    }
    setIsRepositoryTypeSubmitting(true)
    setRepositoryTypeError(null)
    try {
      await onAddRepositoryType(repository, repositoryTypeSearchQuery)
      closeRepositoryTypeSearch()
    } catch (submitError) {
      setRepositoryTypeError(submitError instanceof Error ? submitError.message : '仓库类型添加失败')
    } finally {
      setIsRepositoryTypeSubmitting(false)
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_340px] text-left">
      <section className="min-w-0 px-4 py-3.5">
        <p className="text-[13px] font-medium leading-5 text-[var(--text-strong)]">
          {repository.description || '暂无仓库描述'}
        </p>
      </section>

      <section className="border-l border-black/6 px-4 py-3">
        <div className="grid grid-cols-4 gap-2">
          <RepositoryStarMetric align="left" label="Star" type="total" value={totalStarCount} />
          <RepositoryStarMetric align="center" label="30天" type="trend" value={thirtyDayChange} />
          <RepositoryStarMetric align="center" label="7天" type="trend" value={sevenDayChange} />
          <RepositoryStarMetric align="right" label="今天" type="trend" value={todayChange} />
        </div>
        <DeferredStarIncrementChart repository={repository} samples={samples} />
      </section>

      <div className="col-span-2 flex min-h-12 flex-wrap items-start gap-1.5 border-t border-black/6 px-4 py-3">
          {visibleRepositoryTypes.map((type) => {
            const isSelected = selectedTypeKeys.has(type.key)
            return (
              <RepositoryTypeChip
                key={type.key}
                asButton
                emojiEnabled={emojiEnabled}
                isSelected={isSelected}
                type={type}
                onClick={() => onRepositoryTypeChange(repository, type.key, !isSelected)}
              />
            )
          })}
        {isRepositoryTypeSearchOpen ? (
          <div className="flex w-32 min-w-0 flex-col">
            <form
              role="search"
              className="relative w-full"
              onSubmit={(event) => {
                event.preventDefault()
                void createRepositoryType()
              }}
            >
              <label className="sr-only" htmlFor={`github-repository-type-search-${repository.id}`}>
                搜索或新增仓库类型
              </label>
              <input
                ref={repositoryTypeSearchInputRef}
                id={`github-repository-type-search-${repository.id}`}
                type="search"
                role="searchbox"
                autoComplete="off"
                value={repositoryTypeSearchQuery}
                disabled={isRepositoryTypeSubmitting}
                aria-invalid={Boolean(repositoryTypeError)}
                aria-describedby={repositoryTypeError
                  ? `github-repository-type-error-${repository.id}`
                  : undefined}
                onChange={(event) => {
                  setRepositoryTypeSearchQuery(event.currentTarget.value)
                  setRepositoryTypeError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    closeRepositoryTypeSearch()
                  }
                }}
                placeholder="搜索或新增"
                className="h-6 w-full appearance-none rounded-md bg-transparent pl-2 pr-6 text-[12px] font-medium text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] transition-[background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus:bg-[var(--panel)] disabled:cursor-wait disabled:opacity-55"
              />
              {canCreateRepositoryType ? (
                <button
                  type="submit"
                  aria-label={`新增仓库类型 ${repositoryTypeSearchQuery.trim()}`}
                  title="新增仓库类型"
                  disabled={isRepositoryTypeSubmitting}
                  className="absolute right-0 top-0 inline-flex size-6 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] hover:bg-[var(--nav-hover)] hover:text-[var(--text-strong)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 disabled:cursor-wait disabled:opacity-55"
                >
                  {isRepositoryTypeSubmitting
                    ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    : <Plus className="size-3.5" aria-hidden="true" />}
                </button>
              ) : (
                <span className="pointer-events-none absolute right-0 top-0 inline-flex size-6 items-center justify-center text-[var(--muted)]">
                  <Search className="size-3.5" aria-hidden="true" />
                </span>
              )}
            </form>
            {repositoryTypeError ? (
              <span
                id={`github-repository-type-error-${repository.id}`}
                role="alert"
                className="px-2 pt-1 text-[11px] text-red-700"
              >
                {repositoryTypeError}
              </span>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            aria-label="搜索仓库类型"
            title="搜索仓库类型"
            onClick={() => setIsRepositoryTypeSearchOpen(true)}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-[color,transform] hover:text-[var(--text-strong)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
          >
            <Search className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}

function RepositoryStarMetric({
  align,
  label,
  type,
  value,
}: {
  align: 'left' | 'center' | 'right'
  label: string
  type: 'total' | 'trend'
  value: number | undefined
}) {
  const displayValue = type === 'trend' ? formatStarChange(value) : formatCompactMetric(value ?? 0)
  const exactValue = value === undefined
    ? undefined
    : type === 'trend' && value > 0 ? `+${value.toLocaleString()}` : value.toLocaleString()
  const color = value === undefined
    ? undefined
    : type === 'total' ? getStarCountColor(value) : getStarTrendColor(value, Math.max(0, value))

  return (
    <div className={clsx(
      'flex min-w-0 items-baseline gap-1.5',
      align === 'center' && 'justify-center',
      align === 'right' && 'justify-end',
    )}>
      <span className="shrink-0 text-[10px] font-medium text-[var(--muted)]">{label}</span>
      <span
        title={exactValue}
        style={color ? { color } : undefined}
        className={clsx(
          'min-w-0 truncate text-right text-[12px] font-semibold [font-variant-numeric:tabular-nums]',
          value === undefined && 'text-[var(--muted)]',
        )}
      >
        {value === undefined ? '--' : displayValue}
      </span>
    </div>
  )
}

function DeferredStarIncrementChart({
  repository,
  samples,
}: {
  repository: GithubRepository
  samples: StarTrendSample[]
}) {
  const [isReady, setIsReady] = useState(false)

  useEffect(() => {
    if (samples.length === 0) {
      return
    }

    let firstFrame = 0
    let secondFrame = 0
    let idleCallback = 0
    const renderChart = () => startTransition(() => setIsReady(true))

    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        idleCallback = window.requestIdleCallback(renderChart, { timeout: 300 })
      })
    })

    return () => {
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(secondFrame)
      if (idleCallback) {
        window.cancelIdleCallback(idleCallback)
      }
    }
  }, [samples.length])

  if (samples.length === 0) {
    return (
      <div className="flex h-[78px] items-center justify-center text-[11px] text-[var(--muted)]">
        暂无趋势数据
      </div>
    )
  }

  if (!isReady) {
    return <div aria-hidden="true" className="h-[98px]" />
  }

  const chart = buildStarIncrementChart(samples)
  if (!chart) {
    return (
      <div className="flex h-[98px] items-center justify-center text-[11px] text-[var(--muted)]">
        暂无增量数据
      </div>
    )
  }

  return (
    <>
      <svg
        role="img"
        aria-label={`${repository.nameWithOwner} 近 30 天 Star 每日增量`}
        viewBox="0 0 308 72"
        className="mt-2 h-[72px] w-full overflow-visible"
      >
        <line x1="36" y1="8" x2="36" y2="68" stroke="var(--nav-active)" strokeWidth="1" />
        <line x1="36" y1={chart.zeroY} x2="308" y2={chart.zeroY} stroke="var(--nav-active)" strokeWidth="1" />
        <line x1="32" y1="8" x2="36" y2="8" stroke="var(--muted)" strokeWidth="1" />
        <text
          x="30"
          y="11"
          textAnchor="end"
          fontSize="9"
          fontWeight="500"
          fill="var(--muted)"
        >
          {formatStarChange(chart.maximum)}
        </text>
        {chart.minimum < 0 && (
          <text
            x="30"
            y="68"
            textAnchor="end"
            fontSize="9"
            fontWeight="500"
            fill="var(--muted)"
          >
            {formatStarChange(chart.minimum)}
          </text>
        )}
        {chart.bars.map((bar) => (
          <rect
            key={bar.key}
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={bar.height}
            rx="1"
            fill={bar.change < 0 ? NEGATIVE_TREND_COLOR : 'var(--accent)'}
          >
            <title>{`${formatTrendDate(bar.key)} ${formatStarChange(bar.change)}`}</title>
          </rect>
        ))}
      </svg>
      <div className="mt-1 flex items-center justify-between pl-[36px] text-[10px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
        <span>{formatTrendDate(samples[0].date)}</span>
        <span>{formatTrendDate(samples[samples.length - 1].date)}</span>
      </div>
    </>
  )
}

function buildStarIncrementChart(samples: StarTrendSample[]) {
  const increments = calculateDailyStarIncrements(samples)
  if (increments.length === 0) {
    return null
  }

  const changes = increments.map((increment) => increment.change)
  const minimum = Math.min(0, ...changes)
  const maximum = Math.max(0, ...changes)
  const range = maximum - minimum || 1
  const latestDay = dateKeyToUtcDay(samples[samples.length - 1].date)
  const firstDay = latestDay - 29
  const left = 38
  const right = 308
  const top = 8
  const bottom = 68
  const width = right - left
  const height = bottom - top
  const zeroY = top + (maximum / range) * height
  const barWidth = 5
  const bars = increments.map((increment) => {
    const centerX = left + Math.max(0, Math.min(width, ((dateKeyToUtcDay(increment.date) - firstDay) / 29) * width))
    const valueY = top + ((maximum - increment.change) / range) * height
    return {
      key: increment.date,
      change: increment.change,
      x: centerX - barWidth / 2,
      y: Math.min(valueY, zeroY),
      width: barWidth,
      height: Math.max(1, Math.abs(valueY - zeroY)),
    }
  })

  return {
    bars,
    minimum,
    maximum,
    zeroY,
  }
}

function formatStarChange(change: number | undefined) {
  if (change === undefined) {
    return '--'
  }
  if (change > 0) {
    return `+${formatCompactMetric(change)}`
  }
  return formatCompactMetric(change)
}

function formatCompactMetric(value: number) {
  if (Math.abs(value) <= 1_000) {
    return value.toLocaleString()
  }

  const compact = (Math.abs(value) / 1_000).toFixed(1).replace(/\.0$/, '')
  return `${value < 0 ? '-' : ''}${compact}k`
}

function formatTrendDate(date: string) {
  const [, month, day] = date.split('-')
  return `${Number(month)}/${Number(day)}`
}

function dateKeyToUtcDay(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

function SortHeader<Field extends string>({
  align = 'left',
  className,
  field,
  label,
  onSort,
  sort,
}: {
  align?: 'left' | 'center' | 'right'
  className: string
  field: Field
  label: string
  onSort: (field: Field) => void
  sort: { field: string; direction: SortDirection }
}) {
  const isActive = sort.field === field
  const ariaSort = isActive ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={clsx(className, 'h-10 align-middle', align === 'center' && 'text-center', align === 'right' && 'text-right')}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className={clsx(
          'h-10 items-center gap-1 rounded-md px-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
          align === 'center' ? 'mx-auto flex' : align === 'right' ? 'ml-auto flex' : 'inline-flex',
          isActive ? 'text-[var(--text-strong)]' : 'hover:text-[var(--text-strong)]',
        )}
      >
        {label}
        {isActive ? (
          sort.direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
        ) : (
          <ArrowUpDown className="size-3 opacity-55" />
        )}
      </button>
    </th>
  )
}

function RepositoryLink({
  repository,
  label = repository.nameWithOwner,
}: {
  label?: string
  repository: GithubRepository
}) {
  return (
    <a
      href={repository.url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-w-0 max-w-full shrink items-center gap-1.5 rounded-md text-[15px] font-medium text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
    >
      <span className="truncate">{label}</span>
      <ExternalLink className="size-3 shrink-0 text-[var(--muted)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100" />
    </a>
  )
}

function CommitTime({ date, now }: { date?: string; now: number }) {
  if (!date) {
    return <span>暂无提交</span>
  }

  return (
    <time dateTime={date} title={formatExactTime(date)}>
      {formatRelativeTime(date, now)}
    </time>
  )
}

export function GithubSettingsPanel({
  onAddRepositoryType,
  onCancel,
  onDeleteRepositoryType,
  onEmojiEnabledChange,
  onRemove,
  onSave,
  repositoryTypes,
  settings,
}: {
  onAddRepositoryType: (name: string) => Promise<void>
  onCancel?: () => void
  onDeleteRepositoryType: (typeKey: string) => void
  onEmojiEnabledChange: (enabled: boolean) => Promise<void>
  onRemove: () => Promise<void>
  onSave: (token: string) => Promise<void>
  repositoryTypes: GithubRepositoryTypeState
  settings: GithubSettings
}) {
  const [token, setToken] = useState(settings.token)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [typeName, setTypeName] = useState('')
  const [typeError, setTypeError] = useState<string | null>(null)
  const [isTypeSubmitting, setIsTypeSubmitting] = useState(false)
  const isConfigured = Boolean(settings.token)
  const activeRepositoryTypes = useMemo(
    () => getActiveGithubRepositoryTypes(repositoryTypes),
    [repositoryTypes],
  )

  const submit = async () => {
    setIsSubmitting(true)
    setError(null)
    try {
      await onSave(token)
      onCancel?.()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '保存失败')
    } finally {
      setIsSubmitting(false)
    }
  }

  const addRepositoryType = async () => {
    setIsTypeSubmitting(true)
    setTypeError(null)
    try {
      await onAddRepositoryType(typeName)
      setTypeName('')
    } catch (submitError) {
      setTypeError(submitError instanceof Error ? submitError.message : '添加类型失败')
    } finally {
      setIsTypeSubmitting(false)
    }
  }

  return (
    <div className="space-y-2 font-medium">
      <div className="rounded-md bg-white p-3 shadow-[var(--card-shadow)]">
        {isConfigured ? (
          <div className="mb-3 flex items-center gap-2 rounded-md bg-[var(--surface-muted)] px-2.5 py-2 text-[12px] text-[var(--muted)]">
            <GitBranch className="size-3.5 shrink-0" />
            <span className="truncate">已连接 @{settings.login || 'Github 用户'}</span>
          </div>
        ) : null}

        <form
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <label htmlFor="github-token" className="block">
            <span className="mb-1 block text-[12px] font-medium text-[var(--muted)]">Personal access token</span>
            <input
              id="github-token"
              type="password"
              autoComplete="off"
              value={token}
              aria-describedby={error ? 'github-token-error' : undefined}
              aria-invalid={Boolean(error)}
              onChange={(event) => setToken(event.currentTarget.value)}
              placeholder="ghp_... 或 github_pat_..."
              className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:shadow-[inset_0_0_0_1px_rgba(39,118,84,0.22)]"
            />
          </label>

          {error ? (
            <div id="github-token-error" role="alert" className="mt-2 text-[12px] leading-5 text-red-700">
              {error}
            </div>
          ) : null}

          <div className="mt-3 flex items-center gap-1.5">
            {isConfigured ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  if (!window.confirm('确定移除 Github Token 吗？')) {
                    return
                  }
                  setIsSubmitting(true)
                  setError(null)
                  onRemove()
                    .then(() => onCancel?.())
                    .catch((removeError: unknown) => setError(removeError instanceof Error ? removeError.message : '移除失败'))
                    .finally(() => setIsSubmitting(false))
                }}
                className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-red-600 transition-[background-color,transform] active:scale-[0.95] enabled:hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-55"
              >
                移除 Token
              </button>
            ) : null}
            <div className="flex-1" />
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] transition-[background-color,color,transform] active:scale-[0.95] hover:bg-[var(--panel)] hover:text-[var(--text-strong)]"
              >
                取消
              </button>
            ) : null}
            <button
              type="submit"
              disabled={!token.trim() || isSubmitting}
              className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white transition-[filter,opacity,transform] active:scale-[0.95] enabled:hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {isSubmitting ? '验证中' : isConfigured ? '验证并替换' : '验证并保存'}
            </button>
          </div>
        </form>
      </div>

      <section className="rounded-md bg-white p-3 shadow-[var(--card-shadow)]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-[var(--text-strong)]">仓库类型</span>
          <button
            type="button"
            role="switch"
            aria-checked={repositoryTypes.emojiEnabled.value}
            disabled={isTypeSubmitting}
            onClick={() => {
              setIsTypeSubmitting(true)
              setTypeError(null)
              onEmojiEnabledChange(!repositoryTypes.emojiEnabled.value)
                .catch((changeError: unknown) => setTypeError(changeError instanceof Error ? changeError.message : '设置保存失败'))
                .finally(() => setIsTypeSubmitting(false))
            }}
            className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px] text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 disabled:opacity-55"
          >
            <Smile className="size-3.5" />
            <span>关联 emoji</span>
            <SwitchIndicator checked={repositoryTypes.emojiEnabled.value} />
          </button>
        </div>

        <form
          className="mt-2 flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            void addRepositoryType()
          }}
        >
          <label className="sr-only" htmlFor="github-repository-type-name">仓库类型名称</label>
          <input
            id="github-repository-type-name"
            value={typeName}
            onChange={(event) => setTypeName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || !typeName.trim() || isTypeSubmitting) {
                return
              }
              event.preventDefault()
              void addRepositoryType()
            }}
            placeholder="输入类型名称"
            className="min-w-0 flex-1 rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
          />
          <button
            type="submit"
            aria-label="添加仓库类型"
            title="添加类型"
            disabled={!typeName.trim() || isTypeSubmitting}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-white transition-[filter,opacity,transform] active:scale-[0.95] enabled:hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Plus className="size-3.5" />
          </button>
        </form>

        {typeError ? (
          <div role="alert" className="mt-2 text-[12px] leading-5 text-red-700">{typeError}</div>
        ) : null}

        {activeRepositoryTypes.length > 0 ? (
          <div className="mt-2 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto py-0.5">
            {activeRepositoryTypes.map((type) => {
              const tone = repositoryTypeToneForKey(type.key)
              return (
                <div
                  key={type.key}
                  style={{ backgroundColor: tone.label, color: tone.accent }}
                  className="inline-flex h-6 items-center rounded-md"
                >
                  <RepositoryTypeChip
                    emojiEnabled={repositoryTypes.emojiEnabled.value}
                    type={type}
                  />
                  <button
                    type="button"
                    aria-label={`删除仓库类型 ${type.name}`}
                    title="删除类型"
                    disabled={isTypeSubmitting}
                    onClick={() => onDeleteRepositoryType(type.key)}
                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-r-md text-current transition-colors hover:bg-black/5 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 disabled:opacity-55"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="mt-2 rounded-md border border-dashed border-black/8 px-3 py-2 text-center text-[12px] text-[var(--muted)]">
            暂无仓库类型
          </div>
        )}
      </section>
    </div>
  )
}

function nextSort<Field extends string>(
  current: { field: Field; direction: SortDirection },
  field: Field,
) {
  return {
    field,
    direction: current.field === field && current.direction === 'desc' ? 'asc' as const : 'desc' as const,
  }
}

function sortGithubRepositories(
  repositories: GithubRepository[],
  field: 'name' | 'stargazerCount' | 'trend' | 'starredAt' | 'lastCommitAt',
  direction: SortDirection,
  trendChanges?: ReadonlyMap<string, number | undefined>,
) {
  return [...repositories].sort((left, right) => {
    const leftValue = repositorySortValue(left, field, trendChanges)
    const rightValue = repositorySortValue(right, field, trendChanges)

    if (leftValue === undefined && rightValue === undefined) {
      return compareRepositoryNames(left, right)
    }
    if (leftValue === undefined) {
      return 1
    }
    if (rightValue === undefined) {
      return -1
    }

    const comparison = typeof leftValue === 'number' && typeof rightValue === 'number'
      ? leftValue - rightValue
      : String(leftValue).localeCompare(String(rightValue), 'en', { sensitivity: 'base' })
    return comparison === 0
      ? compareRepositoryNames(left, right)
      : direction === 'asc' ? comparison : -comparison
  })
}

function repositorySortValue(
  repository: GithubRepository,
  field: 'name' | 'stargazerCount' | 'trend' | 'starredAt' | 'lastCommitAt',
  trendChanges?: ReadonlyMap<string, number | undefined>,
) {
  if (field === 'name') {
    return repository.nameWithOwner
  }
  if (field === 'trend') {
    return trendChanges?.get(repository.id)
  }
  return repository[field]
}

function compareRepositoryNames(left: GithubRepository, right: GithubRepository) {
  return left.nameWithOwner.localeCompare(right.nameWithOwner, 'en', { sensitivity: 'base' })
}

function repositoryMatchesSearch(
  repository: GithubRepository,
  normalizedQuery: string,
  repositoryTypeSearchText: string,
) {
  return repository.nameWithOwner.toLowerCase().includes(normalizedQuery)
    || repository.description?.toLowerCase().includes(normalizedQuery) === true
    || repositoryTypeSearchText.includes(normalizedQuery)
}

function formatExactTime(date?: string) {
  if (!date) {
    return ''
  }
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date))
}

function formatRelativeTime(date: string | undefined, now: number) {
  if (!date) {
    return '-'
  }

  const elapsedSeconds = Math.max(0, Math.floor((now - new Date(date).getTime()) / 1000))
  if (!Number.isFinite(elapsedSeconds)) {
    return '-'
  }
  if (elapsedSeconds < 60) {
    return '刚刚'
  }
  if (elapsedSeconds < 3_600) {
    return `${Math.floor(elapsedSeconds / 60)}分前`
  }
  if (elapsedSeconds < 86_400) {
    return `${Math.floor(elapsedSeconds / 3_600)}小时前`
  }
  if (elapsedSeconds < 2_592_000) {
    return `${Math.floor(elapsedSeconds / 86_400)}天前`
  }
  if (elapsedSeconds < 31_536_000) {
    return `${Math.floor(elapsedSeconds / 2_592_000)}月前`
  }
  return `${Math.floor(elapsedSeconds / 31_536_000)}年前`
}
