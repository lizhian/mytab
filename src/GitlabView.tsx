import clsx from 'clsx'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
} from 'lucide-react'
import { Fragment, useMemo, useState, useSyncExternalStore } from 'react'
import type {
  GitlabConfig,
  GitlabConfigDraft,
  GitlabProjectData,
} from './lib/gitlab'

type Sort = {
  field: 'name' | 'lastActivityAt'
  direction: 'asc' | 'desc'
}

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

export function GitlabProjectView({
  config,
  data,
  error,
  isLoading,
  onRefresh,
}: {
  config: GitlabConfig
  data: GitlabProjectData | null
  error: string | null
  isLoading: boolean
  onRefresh: () => void
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [sort, setSort] = useState<Sort>({ field: 'lastActivityAt', direction: 'desc' })
  const [expandedProjectIds, setExpandedProjectIds] = useState<Set<number>>(() => new Set())
  const now = useSyncExternalStore(subscribeToMinuteClock, getMinuteClock, getMinuteClock)

  const projects = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase()
    const filtered = normalizedQuery
      ? (data?.projects ?? []).filter((project) => (
          project.pathWithNamespace.toLocaleLowerCase().includes(normalizedQuery)
          || project.description?.toLocaleLowerCase().includes(normalizedQuery) === true
        ))
      : [...(data?.projects ?? [])]

    return filtered.sort((left, right) => {
      const comparison = sort.field === 'name'
        ? left.pathWithNamespace.localeCompare(right.pathWithNamespace, 'en', { sensitivity: 'base' })
        : compareDates(left.lastActivityAt, right.lastActivityAt)
      return sort.direction === 'asc' ? comparison : -comparison
    })
  }, [data, searchQuery, sort])
  const allProjects = data?.projects ?? []
  const expandedProjectCount = allProjects.reduce(
    (count, project) => count + (expandedProjectIds.has(project.id) ? 1 : 0),
    0,
  )

  const changeSort = (field: Sort['field']) => {
    setSort((current) => current.field === field
      ? { field, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { field, direction: field === 'name' ? 'asc' : 'desc' })
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden font-medium">
      <header className="scrollbar-thin shrink-0 overflow-x-auto overflow-y-hidden border-b border-black/6">
        <div className="flex min-w-[620px] items-center gap-2 px-4 py-2.5">
          <Server className="size-5 shrink-0 text-[var(--text-strong)]" aria-hidden="true" />
          <h2 title={config.name} className="max-w-40 shrink-0 truncate text-[14px] font-semibold text-[var(--text-strong)]">
            {config.name}
          </h2>
          <span className="shrink-0 rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[11px] text-[var(--muted)] [font-variant-numeric:tabular-nums]">
            {(data?.projects.length ?? 0).toLocaleString()} 个项目
          </span>

          <div
            className="relative ml-auto min-w-32 basis-40 grow-0 shrink-0 transition-[flex-grow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus-within:grow focus-within:shrink"
            role="search"
          >
            <label className="sr-only" htmlFor={`gitlab-project-search-${config.id}`}>搜索 GitLab 仓库</label>
            <input
              id={`gitlab-project-search-${config.id}`}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索仓库"
              className="h-8 w-full appearance-none rounded-md bg-transparent pl-3 pr-9 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] transition-[background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] focus:bg-[var(--panel)]"
            />
            <span className="pointer-events-none absolute right-0 top-0 inline-flex size-8 items-center justify-center text-[var(--muted)]">
              <Search className="size-3.5" aria-hidden="true" />
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label="收起所有 GitLab 仓库"
              title="收起所有"
              disabled={expandedProjectCount === 0}
              onClick={() => setExpandedProjectIds(new Set())}
              className="inline-flex size-8 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronsUp className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label="展开所有 GitLab 仓库"
              title="展开所有"
              disabled={allProjects.length === 0 || expandedProjectCount === allProjects.length}
              onClick={() => setExpandedProjectIds(new Set(allProjects.map((project) => project.id)))}
              className="inline-flex size-8 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronsDown className="size-3.5" />
            </button>
          </div>

          <button
            type="button"
            aria-label={`刷新 ${config.name} 项目`}
            title="刷新"
            disabled={isLoading}
            onClick={onRefresh}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-[var(--muted)] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 enabled:active:scale-[0.95] enabled:hover:bg-[var(--panel)] enabled:hover:text-[var(--text-strong)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <RefreshCw className={clsx('size-3.5', isLoading && 'animate-spin motion-reduce:animate-none')} />
          </button>
        </div>
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-auto px-4 pb-3 pt-3">
        <div aria-live="polite" className="sr-only">
          {isLoading ? '正在加载 GitLab 项目' : error ? `加载失败：${error}` : `已加载 ${projects.length} 个项目`}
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
            正在加载项目
          </div>
        ) : projects.length === 0 ? (
          <div className="flex min-h-[260px] items-center justify-center rounded-md border border-dashed border-black/10 bg-[var(--panel)] px-5 text-center text-[13px] text-[var(--muted)]">
            {searchQuery.trim() ? '没有匹配的仓库' : '暂无可见项目'}
          </div>
        ) : (
          <div className="min-w-[580px]">
            <table className="w-full table-fixed border-separate border-spacing-0 text-left">
              <colgroup>
                <col />
                <col className="w-[150px]" />
              </colgroup>
              <thead>
                <tr className="h-10 align-middle text-[13px] text-[var(--muted)]">
                  <SortHeader field="name" label="仓库名称" sort={sort} onSort={changeSort} />
                  <SortHeader align="right" field="lastActivityAt" label="最后活动时间" sort={sort} onSort={changeSort} />
                </tr>
              </thead>
              <tbody>
                {projects.map((project, index) => {
                  const isExpanded = expandedProjectIds.has(project.id)
                  const followsExpandedProject = index > 0
                    && expandedProjectIds.has(projects[index - 1].id)
                  const detailsId = `gitlab-project-details-${config.id}-${project.id}`
                  return (
                    <Fragment key={project.id}>
                      <tr className={clsx('group', followsExpandedProject && '[&>td]:border-t-0')}>
                        <td className="border-t border-black/6 py-2.5 pr-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <a
                              href={project.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-w-0 max-w-full shrink items-center gap-1.5 rounded-md text-[15px] font-medium text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
                            >
                              <span className="truncate">{project.pathWithNamespace}</span>
                              <ExternalLink className="size-3 shrink-0 text-[var(--muted)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100" />
                            </a>
                            <button
                              type="button"
                              aria-controls={detailsId}
                              aria-expanded={isExpanded}
                              aria-label={`${isExpanded ? '收起' : '展开'} ${project.pathWithNamespace} 仓库描述`}
                              title={isExpanded ? '收起仓库描述' : '展开仓库描述'}
                              onClick={() => setExpandedProjectIds((current) => {
                                const next = new Set(current)
                                if (next.has(project.id)) next.delete(project.id)
                                else next.add(project.id)
                                return next
                              })}
                              className="flex min-h-7 min-w-8 flex-1 items-center justify-end rounded-md text-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
                            >
                              <ChevronDown className={clsx('size-3.5 transition-transform duration-200', isExpanded && 'rotate-180')} />
                            </button>
                          </div>
                        </td>
                        <td className="whitespace-nowrap border-t border-black/6 py-2.5 text-right text-[13px] font-medium text-[var(--muted)]">
                          {project.lastActivityAt ? (
                            <time dateTime={project.lastActivityAt} title={formatExactTime(project.lastActivityAt)}>
                              {formatRelativeTime(project.lastActivityAt, now)}
                            </time>
                          ) : '-'}
                        </td>
                      </tr>
                      {isExpanded ? (
                        <tr id={detailsId}>
                          <td colSpan={2} className="border-y border-x border-black/6 bg-[var(--surface-muted)] px-4 py-3 text-[13px] leading-5 text-[var(--text-strong)]">
                            {project.description || '暂无仓库描述'}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function SortHeader({
  align = 'left',
  field,
  label,
  onSort,
  sort,
}: {
  align?: 'left' | 'right'
  field: Sort['field']
  label: string
  onSort: (field: Sort['field']) => void
  sort: Sort
}) {
  const isActive = sort.field === field
  return (
    <th scope="col" aria-sort={isActive ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'} className={clsx('h-10 align-middle', align === 'right' && 'text-right')}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className={clsx(
          'inline-flex h-10 items-center gap-1 rounded-md px-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35',
          align === 'right' && 'ml-auto',
          isActive ? 'text-[var(--text-strong)]' : 'hover:text-[var(--text-strong)]',
        )}
      >
        {label}
        {isActive
          ? sort.direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
          : <ArrowUpDown className="size-3 opacity-55" />}
      </button>
    </th>
  )
}

export function GitlabSettingsPanel({
  configs,
  onCancel,
  onDelete,
  onSave,
}: {
  configs: GitlabConfig[]
  onCancel?: () => void
  onDelete: (configId: string) => Promise<void>
  onSave: (draft: GitlabConfigDraft) => Promise<void>
}) {
  const [editingId, setEditingId] = useState<string | 'new' | null>(configs.length === 0 ? 'new' : null)
  const editingConfig = editingId && editingId !== 'new'
    ? configs.find((config) => config.id === editingId)
    : undefined
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const beginEdit = (config?: GitlabConfig) => {
    setEditingId(config?.id ?? 'new')
    setName(config?.name ?? '')
    setBaseUrl(config?.baseUrl ?? '')
    setToken('')
    setError(null)
  }
  const finishEditing = () => onCancel ? onCancel() : setEditingId(null)

  if (editingId) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setIsSubmitting(true)
          setError(null)
          onSave({ id: editingConfig?.id, name, baseUrl, token })
            .then(finishEditing)
            .catch((submitError: unknown) => setError(submitError instanceof Error ? submitError.message : '保存失败'))
            .finally(() => setIsSubmitting(false))
        }}
      >
        <label htmlFor="gitlab-config-name" className="block">
          <span className="mb-1 block text-[12px] text-[var(--muted)]">配置名称</span>
          <input
            id="gitlab-config-name"
            autoFocus
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            placeholder="例如：公司 GitLab"
            className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
        </label>
        <label htmlFor="gitlab-base-url" className="mt-3 block">
          <span className="mb-1 block text-[12px] text-[var(--muted)]">GitLab 基础地址</span>
          <input
            id="gitlab-base-url"
            type="url"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.currentTarget.value)}
            placeholder="https://gitlab.example.com"
            className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
        </label>
        <label htmlFor="gitlab-token" className="mt-3 block">
          <span className="mb-1 block text-[12px] text-[var(--muted)]">Personal access token</span>
          <input
            id="gitlab-token"
            type="password"
            autoComplete="off"
            value={token}
            onChange={(event) => setToken(event.currentTarget.value)}
            placeholder={editingConfig ? '留空表示不更改' : 'glpat-...'}
            className="w-full rounded-md bg-[var(--panel)] px-2.5 py-2 text-[13px] text-[var(--text-strong)] outline-none placeholder:text-[var(--muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
          />
        </label>
        {error ? <div role="alert" className="mt-2 text-[12px] leading-5 text-red-700">{error}</div> : null}
        <div className="mt-3 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => configs.length === 0 && onCancel ? onCancel() : setEditingId(null)}
            className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text-strong)]"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={!name.trim() || !baseUrl.trim() || (!editingConfig && !token.trim()) || isSubmitting}
            className="inline-flex min-h-8 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-medium text-white enabled:hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isSubmitting ? '验证中' : '验证并保存'}
          </button>
        </div>
      </form>
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-[var(--muted)]">{configs.length} 个实例</span>
        <button
          type="button"
          aria-label="新增 GitLab 配置"
          title="新增配置"
          onClick={() => beginEdit()}
          className="inline-flex size-8 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      <div className="mt-1 divide-y divide-black/6 border-y border-black/6">
        {configs.map((config) => (
          <div key={config.id} className="flex min-w-0 items-center gap-2 py-2">
            <Server className="size-3.5 shrink-0 text-[var(--muted)]" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium text-[var(--text-strong)]">{config.name}</div>
              <div className="truncate text-[11px] text-[var(--muted)]">{config.baseUrl}</div>
            </div>
            <button
              type="button"
              aria-label={`编辑 ${config.name}`}
              title="编辑"
              onClick={() => beginEdit(config)}
              className="inline-flex size-7 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35"
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={`删除 ${config.name}`}
              title="删除"
              onClick={() => {
                if (!window.confirm(`确定删除「${config.name}」吗？`)) return
                setIsSubmitting(true)
                setError(null)
                onDelete(config.id)
                  .catch((deleteError: unknown) => setError(deleteError instanceof Error ? deleteError.message : '删除失败'))
                  .finally(() => setIsSubmitting(false))
              }}
              disabled={isSubmitting}
              className="inline-flex size-7 items-center justify-center rounded-md text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-55"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
      {error ? <div role="alert" className="mt-2 text-[12px] leading-5 text-red-700">{error}</div> : null}
      {onCancel ? (
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={onCancel} className="inline-flex min-h-8 items-center rounded-md px-2.5 text-[13px] text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text-strong)]">
            完成
          </button>
        </div>
      ) : null}
    </div>
  )
}

function compareDates(left?: string, right?: string) {
  if (!left && !right) return 0
  if (!left) return -1
  if (!right) return 1
  return new Date(left).getTime() - new Date(right).getTime()
}

function formatExactTime(date: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date))
}

function formatRelativeTime(date: string, now: number) {
  const elapsedSeconds = Math.max(0, Math.floor((now - new Date(date).getTime()) / 1000))
  if (!Number.isFinite(elapsedSeconds)) return '-'
  if (elapsedSeconds < 60) return '刚刚'
  if (elapsedSeconds < 3_600) return `${Math.floor(elapsedSeconds / 60)}分前`
  if (elapsedSeconds < 86_400) return `${Math.floor(elapsedSeconds / 3_600)}小时前`
  if (elapsedSeconds < 2_592_000) return `${Math.floor(elapsedSeconds / 86_400)}天前`
  if (elapsedSeconds < 31_536_000) return `${Math.floor(elapsedSeconds / 2_592_000)}月前`
  return `${Math.floor(elapsedSeconds / 31_536_000)}年前`
}
