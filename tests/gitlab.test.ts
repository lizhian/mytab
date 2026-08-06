import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearGitlabProjectCache,
  fetchGitlabProjects,
  loadGitlabProjectCaches,
  normalizeGitlabBaseUrl,
  parseGitlabConfigs,
  saveGitlabProjectCache,
  validateGitlabToken,
  type GitlabConfig,
} from '../src/lib/gitlab.ts'

const config: GitlabConfig = {
  id: 'company',
  name: 'Company',
  baseUrl: 'https://example.com/gitlab',
  token: 'secret-token',
}

const project = (id: number) => ({
  id,
  path_with_namespace: `group/project-${id}`,
  web_url: `https://example.com/gitlab/group/project-${id}`,
  description: id === 1 ? 'Project description' : null,
  last_activity_at: id === 1 ? '2026-08-05T00:00:00Z' : null,
})

test('GitLab base URLs normalize paths and reject unsupported values', () => {
  assert.equal(normalizeGitlabBaseUrl(' https://example.com/gitlab/// '), 'https://example.com/gitlab')
  assert.equal(normalizeGitlabBaseUrl('http://localhost:8080/'), 'http://localhost:8080')
  assert.throws(() => normalizeGitlabBaseUrl('ssh://example.com'), /仅支持 HTTP 或 HTTPS/)
  assert.throws(() => normalizeGitlabBaseUrl('https://example.com/?from=test'), /不能包含/)
})

test('GitLab config parsing keeps valid ordered configs and drops invalid entries', () => {
  assert.deepEqual(parseGitlabConfigs([
    { ...config, baseUrl: 'https://example.com/gitlab/' },
    { id: '', name: 'Broken', baseUrl: 'https://example.com', token: 'token' },
  ]), [config])
})

test('GitLab validation and project fetch use the private token and paginate all visible projects', async () => {
  const originalFetch = globalThis.fetch
  const requests: URL[] = []
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input))
    requests.push(url)
    assert.equal(new Headers(init?.headers).get('PRIVATE-TOKEN'), config.token)

    if (url.pathname.endsWith('/api/v4/user')) {
      return Response.json({ username: 'viewer' })
    }

    assert.equal(url.pathname, '/gitlab/api/v4/projects')
    assert.equal(url.searchParams.get('simple'), 'true')
    assert.equal(url.searchParams.get('per_page'), '100')
    assert.equal(url.searchParams.get('order_by'), 'last_activity_at')
    assert.equal(url.searchParams.get('sort'), 'desc')
    assert.equal(url.searchParams.has('membership'), false)
    assert.equal(url.searchParams.has('owned'), false)
    assert.equal(url.searchParams.has('starred'), false)

    return url.searchParams.get('page') === '1'
      ? Response.json([project(1)], { headers: { 'x-next-page': '2' } })
      : Response.json([project(2)])
  }

  try {
    await validateGitlabToken(config.baseUrl, config.token)
    const data = await fetchGitlabProjects(config)
    assert.equal(requests.length, 3)
    assert.deepEqual(data.projects, [
      {
        id: 1,
        pathWithNamespace: 'group/project-1',
        webUrl: 'https://example.com/gitlab/group/project-1',
        description: 'Project description',
        lastActivityAt: '2026-08-05T00:00:00Z',
      },
      {
        id: 2,
        pathWithNamespace: 'group/project-2',
        webUrl: 'https://example.com/gitlab/group/project-2',
        description: undefined,
        lastActivityAt: undefined,
      },
    ])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('GitLab errors include the API response message', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => Response.json({ message: '401 Unauthorized' }, { status: 401 })
  try {
    await assert.rejects(validateGitlabToken(config.baseUrl, config.token), /401 Unauthorized/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('GitLab project caches remain isolated by config id and can be removed independently', async () => {
  const storage: Record<string, unknown> = {}
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: {
      storage: {
        local: {
          get: async (key: string) => ({ [key]: storage[key] }),
          set: async (value: Record<string, unknown>) => Object.assign(storage, value),
          remove: async (key: string) => { delete storage[key] },
        },
      },
    },
  })

  try {
    await saveGitlabProjectCache({ configId: 'one', fetchedAt: 1, projects: [] })
    await saveGitlabProjectCache({ configId: 'two', fetchedAt: 2, projects: [] })
    assert.deepEqual(Object.keys(await loadGitlabProjectCaches()).sort(), ['one', 'two'])
    await clearGitlabProjectCache('one')
    assert.deepEqual(Object.keys(await loadGitlabProjectCaches()), ['two'])
  } finally {
    if (originalChrome) {
      Object.defineProperty(globalThis, 'chrome', originalChrome)
    } else {
      Reflect.deleteProperty(globalThis, 'chrome')
    }
  }
})
