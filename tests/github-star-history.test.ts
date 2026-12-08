import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import {
  calculateTwentyFourHourStarChange,
  emptyGithubStarHistory,
  getGithubRepositoryStarSamples,
  loadGithubStarHistory,
  mergeGithubStarHistories,
  parseGithubStarHistory,
  pruneGithubStarHistory,
  recordGithubStarCounts,
  saveGithubStarHistory,
} from '../src/lib/github-star-history.ts'
import type { GithubRepository } from '../src/lib/github.ts'

const repository = (
  starCount: number,
  nameWithOwner = 'owner/repository',
): GithubRepository => ({
  id: 'repository-id',
  nameWithOwner,
  url: 'https://github.com/owner/repository',
  stargazerCount: starCount,
  isPrivate: false,
  isFork: false,
})

const legacySamples = {
  '2026-08-05': { starCount: 12, observedAt: '2026-08-05T01:50:00.000Z' },
  '2026-08-04': { starCount: 10, observedAt: '2026-08-05T01:15:00.000Z' },
  '2026-08-03': { starCount: 8, observedAt: '2026-08-04T01:00:00.000Z' },
}

const legacyKey = 'mytab.githubStarHistory.v1'
const currentKey = 'mytab.githubStarHistory.v2'

function historyPayload(schemaVersion: number, samples: unknown) {
  return {
    schemaVersion,
    updatedAt: '2026-08-05T01:50:00.000Z',
    accounts: {
      viewer: {
        repositories: {
          'repository-id': {
            nameWithOwner: 'owner/repository',
            samples,
          },
        },
      },
    },
  }
}

function mockHistoryStorage(t: TestContext, stored: Record<string, unknown> = {}) {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome')
  const local = {
    get: async (keys: string[]) => {
      assert.deepEqual(keys, [currentKey, legacyKey])
      return { ...stored }
    },
    set: async (items: Record<string, unknown>) => {
      Object.assign(stored, items)
    },
    remove: async (key: string) => {
      delete stored[key]
    },
  }
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: { storage: { local } },
  })
  t.after(() => {
    if (originalChrome) {
      Object.defineProperty(globalThis, 'chrome', originalChrome)
    } else {
      Reflect.deleteProperty(globalThis, 'chrome')
    }
  })
  return { set: t.mock.method(local, 'set'), remove: t.mock.method(local, 'remove') }
}

test('records keep the latest observation in each UTC hour', () => {
  let history = emptyGithubStarHistory()
  for (const [starCount, observedAt] of [
    [10, '2026-08-05T01:15:00.000Z'],
    [12, '2026-08-05T01:50:00.000Z'],
    [9, '2026-08-05T01:10:00.000Z'],
    [99, '2026-08-05T01:50:00.000Z'],
    [13, '2026-08-05T10:01:00.000+08:00'],
  ] as const) {
    history = recordGithubStarCounts(history, 'viewer', [repository(starCount)], new Date(observedAt))
  }

  assert.deepEqual(getGithubRepositoryStarSamples(history, 'viewer', 'repository-id'), [
    { hour: '2026-08-05T01:00:00.000Z', starCount: 12, observedAt: '2026-08-05T01:50:00.000Z' },
    { hour: '2026-08-05T02:00:00.000Z', starCount: 13, observedAt: '2026-08-05T02:01:00.000Z' },
  ])
})

test('merging devices keeps distinct hours and the most recent count and repository name', () => {
  const first = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(10, 'owner/old-name')],
    new Date('2026-08-05T01:15:00.000Z'),
  )
  const second = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(8, 'owner/old-name')],
    new Date('2026-08-05T00:30:00.000Z'),
  )
  const renamed = recordGithubStarCounts(
    second,
    'viewer',
    [repository(13, 'owner/new-name')],
    new Date('2026-08-05T01:50:00.000Z'),
  )

  const now = new Date('2026-08-05T03:00:00.000Z')
  for (const merged of [
    mergeGithubStarHistories(first, renamed, now),
    mergeGithubStarHistories(renamed, first, now),
  ]) {
    assert.equal(merged.accounts.viewer.repositories['repository-id'].nameWithOwner, 'owner/new-name')
    assert.deepEqual(
      getGithubRepositoryStarSamples(merged, 'viewer', 'repository-id').map(({ starCount }) => starCount),
      [8, 13],
    )
  }
})

test('retention includes the exact 24-hour boundary and removes empty repositories and accounts', () => {
  const old = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(8), { ...repository(3), id: 'expired-repo' }],
    new Date('2026-08-04T00:59:59.999Z'),
  )
  const withExpiredAccount = recordGithubStarCounts(
    old,
    'another-viewer',
    [repository(5)],
    new Date('2026-08-04T00:59:59.999Z'),
  )
  const history = recordGithubStarCounts(
    withExpiredAccount,
    'viewer',
    [repository(9)],
    new Date('2026-08-04T01:00:00.000Z'),
  )
  const pruned = pruneGithubStarHistory(history, new Date('2026-08-05T01:00:00.000Z'))

  assert.deepEqual(Object.keys(pruned.accounts), ['viewer'])
  assert.deepEqual(Object.keys(pruned.accounts.viewer.repositories), ['repository-id'])
  assert.deepEqual(getGithubRepositoryStarSamples(pruned, 'viewer', 'repository-id'), [
    { hour: '2026-08-04T01:00:00.000Z', starCount: 9, observedAt: '2026-08-04T01:00:00.000Z' },
  ])
})

test('24-hour change requires two valid recent observations and measures increases and decreases', () => {
  const now = new Date('2026-08-05T04:00:00.000Z')
  const oldest = { starCount: 100, observedAt: '2026-08-05T01:00:00.000Z' }
  const latest = { starCount: 108, observedAt: '2026-08-05T03:00:00.000Z' }
  const expired = { starCount: 1, observedAt: '2026-08-04T03:59:59.999Z' }
  const invalid = { starCount: 1, observedAt: 'invalid' }
  const boundary = { starCount: 120, observedAt: '2026-08-04T04:00:00.000Z' }

  assert.equal(calculateTwentyFourHourStarChange([], now), undefined)
  assert.equal(calculateTwentyFourHourStarChange([latest], now), undefined)
  assert.equal(calculateTwentyFourHourStarChange([expired, latest, invalid], now), undefined)
  assert.equal(calculateTwentyFourHourStarChange([latest, expired, oldest, invalid], now), 8)
  assert.equal(calculateTwentyFourHourStarChange([latest, boundary, oldest], now), -12)
  assert.equal(calculateTwentyFourHourStarChange([oldest, { ...latest, starCount: 100 }], now), 0)
})

test('24-hour change includes both boundaries and excludes future observations without pruning them', () => {
  const now = new Date('2026-08-05T04:00:00.000Z')
  const boundary = { starCount: 10, observedAt: '2026-08-04T04:00:00.000Z' }
  const current = { starCount: 12, observedAt: now.toISOString() }
  const future = { starCount: 30, observedAt: '2026-08-05T04:00:00.001Z' }

  assert.equal(calculateTwentyFourHourStarChange([future, boundary, current], now), 2)
  assert.equal(calculateTwentyFourHourStarChange([future, boundary], now), undefined)
  const history = parseGithubStarHistory(historyPayload(2, { [current.observedAt]: future }))
  assert.deepEqual(pruneGithubStarHistory(history, now), history)
})

test('v1 parsing converts daily keys to UTC hours and resolves collisions by observation time', () => {
  const migrated = parseGithubStarHistory(historyPayload(1, legacySamples))

  assert.deepEqual(migrated, historyPayload(2, {
    '2026-08-04T01:00:00.000Z': legacySamples['2026-08-03'],
    '2026-08-05T01:00:00.000Z': legacySamples['2026-08-05'],
  }))
  assert.deepEqual(parseGithubStarHistory(migrated), migrated)
})

test('v1 accepts a valid UTC calendar date skipped in the local time zone', (t) => {
  const originalTz = process.env.TZ
  process.env.TZ = 'Pacific/Apia'
  t.after(() => {
    if (originalTz === undefined) {
      delete process.env.TZ
    } else {
      process.env.TZ = originalTz
    }
  })
  const sample = { starCount: 10, observedAt: '2011-12-30T12:30:00.000Z' }
  assert.deepEqual(
    parseGithubStarHistory(historyPayload(1, { '2011-12-30': sample })),
    historyPayload(2, { '2011-12-30T12:00:00.000Z': sample }),
  )
})

test('account and repository keys matching inherited properties round-trip and merge', () => {
  const empty = emptyGithubStarHistory()
  const now = new Date('2026-08-05T02:30:00.000Z')
  const hour = '2026-08-05T01:00:00.000Z'
  const sample = { starCount: 12, observedAt: '2026-08-05T01:30:00.000Z' }
  for (const key of ['constructor', 'toString', '__proto__']) {
    assert.deepEqual(getGithubRepositoryStarSamples(empty, key, key), [])
    const repo = { ...repository(15), id: key }
    const parsed = parseGithubStarHistory({
      ...empty,
      accounts: {
        [key]: {
          repositories: { [key]: { nameWithOwner: repo.nameWithOwner, samples: { [hour]: sample } } },
        },
      },
    })
    const recorded = recordGithubStarCounts(empty, key, [repo], now)
    const merged = mergeGithubStarHistories(
      mergeGithubStarHistories(empty, parsed, now), recorded, now,
    )
    assert.deepEqual(getGithubRepositoryStarSamples(merged, key, key), [
      { hour, ...sample },
      { hour: '2026-08-05T02:00:00.000Z', starCount: 15, observedAt: now.toISOString() },
    ])
    assert.deepEqual(JSON.parse(JSON.stringify(merged)), merged)
  }
})

test('parsing rejects invalid schemas, timestamps, and sample keys', () => {
  const sample = legacySamples['2026-08-05']
  for (const input of [
    historyPayload(3, {}),
    { ...historyPayload(2, {}), updatedAt: 'invalid' },
    { ...historyPayload(2, {}), accounts: [] },
    historyPayload(2, []),
    historyPayload(1, { '2026-02-30': sample }),
    historyPayload(2, { '2026-08-05': sample }),
    historyPayload(2, { '2026-08-05T01:01:00.000Z': sample }),
    historyPayload(2, { '2026-08-05T02:00:00.000Z': sample }),
    historyPayload(2, { '2026-08-05T01:00:00.000Z': { ...sample, observedAt: 'invalid' } }),
    historyPayload(2, { '2026-08-05T01:00:00.000Z': { ...sample, starCount: -1 } }),
  ]) {
    assert.throws(() => parseGithubStarHistory(input), { message: 'Star 趋势数据格式无效' })
  }
})

test('loading migrates and deletes v1, prefers v2, and writes expired samples out of v2', async (t) => {
  const stored: Record<string, unknown> = { [legacyKey]: historyPayload(1, legacySamples) }
  const { set } = mockHistoryStorage(t, stored)
  const now = new Date('2026-08-05T02:00:00.000Z')
  const migrated = await loadGithubStarHistory(now)
  assert.deepEqual(migrated, historyPayload(2, {
    '2026-08-05T01:00:00.000Z': legacySamples['2026-08-05'],
  }))
  assert.deepEqual(stored, { [currentKey]: migrated })

  stored[legacyKey] = historyPayload(1, {})
  assert.deepEqual(await loadGithubStarHistory(now), migrated)
  assert.deepEqual(stored, { [currentKey]: migrated })
  assert.equal(set.mock.callCount(), 1)

  const pruned = await loadGithubStarHistory(new Date('2026-08-06T02:00:00.000Z'))
  assert.deepEqual(pruned.accounts, {})
  assert.deepEqual(stored, { [currentKey]: pruned })
  assert.equal(set.mock.callCount(), 2)
})

test('loading keeps parsed history and preserves v1 when the migration write fails', async (t) => {
  const legacy = historyPayload(1, legacySamples)
  const stored: Record<string, unknown> = { [legacyKey]: legacy }
  const { set, remove } = mockHistoryStorage(t, stored)
  set.mock.mockImplementationOnce(async () => {
    throw new Error('storage write failed')
  })
  const now = new Date('2026-08-05T02:00:00.000Z')

  assert.deepEqual(await loadGithubStarHistory(now), historyPayload(2, {
    '2026-08-05T01:00:00.000Z': legacySamples['2026-08-05'],
  }))
  assert.deepEqual(stored, { [legacyKey]: legacy })
  assert.equal(remove.mock.callCount(), 0)
})

test('loading and saving use the same Web Lock', { skip: !globalThis.navigator?.locks }, async (t) => {
  const request = t.mock.method(navigator.locks, 'request')
  mockHistoryStorage(t)
  const empty = emptyGithubStarHistory()
  const now = new Date('2026-08-05T03:00:00.000Z')

  await Promise.all([loadGithubStarHistory(now), saveGithubStarHistory(empty, now)])

  assert.deepEqual(
    request.mock.calls.map(({ arguments: [name] }) => name),
    ['mytab.githubStarHistory', 'mytab.githubStarHistory'],
  )
})

for (const concurrent of [false, true]) {
  test(`${concurrent ? 'concurrent' : 'sequential'} saves merge both stale snapshots`, async (t) => {
    const stored: Record<string, unknown> = {}
    mockHistoryStorage(t, stored)
    if (concurrent) {
      Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
      t.after(() => Reflect.deleteProperty(navigator, 'locks'))
    }
    const now = new Date('2026-08-05T03:00:00.000Z')
    const firstAt = '2026-08-05T01:00:00.000Z'
    const secondAt = '2026-08-05T02:00:00.000Z'
    const first = recordGithubStarCounts(emptyGithubStarHistory(), 'viewer', [repository(10)], new Date(firstAt))
    const second = recordGithubStarCounts(emptyGithubStarHistory(), 'viewer', [repository(12)], new Date(secondAt))
    const firstSave = saveGithubStarHistory(first, now)
    if (!concurrent) {
      assert.deepEqual(await firstSave, first)
    }
    const [, merged] = await Promise.all([firstSave, saveGithubStarHistory(second, now)])

    assert.deepEqual(stored[currentKey], merged)
    assert.deepEqual(getGithubRepositoryStarSamples(merged, 'viewer', 'repository-id'), [
      { hour: firstAt, starCount: 10, observedAt: firstAt },
      { hour: secondAt, starCount: 12, observedAt: secondAt },
    ])
  })
}

test('the fallback queue continues after a failed save and v1 cleanup is best effort', async (t) => {
  Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
  t.after(() => Reflect.deleteProperty(navigator, 'locks'))
  const legacy = historyPayload(1, legacySamples)
  const stored: Record<string, unknown> = { [legacyKey]: legacy }
  const { set, remove } = mockHistoryStorage(t, stored)
  set.mock.mockImplementationOnce(async () => {
    throw new Error('storage write failed')
  })
  remove.mock.mockImplementationOnce(async () => {
    throw new Error('storage deletion failed')
  })
  const now = new Date('2026-08-05T02:30:00.000Z')
  const local = recordGithubStarCounts(emptyGithubStarHistory(), 'viewer', [repository(15)], now)
  const failed = saveGithubStarHistory(local, now)
  const saved = saveGithubStarHistory(local, now)
  await assert.rejects(failed, /storage write failed/)
  const merged = await saved

  assert.deepEqual(stored, { [currentKey]: merged, [legacyKey]: legacy })
  assert.deepEqual(
    getGithubRepositoryStarSamples(merged, 'viewer', 'repository-id').map(({ starCount }) => starCount),
    [12, 15],
  )
  assert.equal(remove.mock.callCount(), 1)
})

test('repository history survives a rename because it is keyed by repository id', () => {
  const first = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(10, 'owner/old-name')],
    new Date('2026-08-04T01:00:00.000Z'),
  )
  const renamed = recordGithubStarCounts(
    first,
    'viewer',
    [repository(11, 'owner/new-name')],
    new Date('2026-08-05T01:00:00.000Z'),
  )

  assert.equal(renamed.accounts.viewer.repositories['repository-id'].nameWithOwner, 'owner/new-name')
  assert.equal(getGithubRepositoryStarSamples(renamed, 'viewer', 'repository-id').length, 2)
})

test('same-hour conflict prefers observed non-future samples over future timestamps', () => {
  const now = new Date('2026-08-05T01:40:00.000Z')
  const valid = recordGithubStarCounts(
    recordGithubStarCounts(
      emptyGithubStarHistory(),
      'viewer',
      [repository(10)],
      new Date('2026-08-05T00:30:00.000Z'),
    ),
    'viewer',
    [repository(12)],
    new Date('2026-08-05T01:30:00.000Z'),
  )
  const future = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(99)],
    new Date('2026-08-05T01:50:00.000Z'),
  )

  const mergedValidFirst = mergeGithubStarHistories(valid, future, now)
  const mergedFutureFirst = mergeGithubStarHistories(future, valid, now)
  const recordedOverFuture = recordGithubStarCounts(future, 'viewer', [repository(13)], now, now)

  assert.equal(
    calculateTwentyFourHourStarChange(getGithubRepositoryStarSamples(mergedValidFirst, 'viewer', 'repository-id'), now),
    2,
  )
  assert.equal(
    calculateTwentyFourHourStarChange(getGithubRepositoryStarSamples(mergedFutureFirst, 'viewer', 'repository-id'), now),
    2,
  )
  assert.equal(getGithubRepositoryStarSamples(recordedOverFuture, 'viewer', 'repository-id')[0]?.starCount, 13)
})

test('invalid v2 storage falls back to valid v1 and writes v2 before removing v1', async (t) => {
  const now = new Date('2026-08-05T02:30:00.000Z')
  const freshLegacy = historyPayload(1, {
    '2026-08-05': { starCount: 12, observedAt: '2026-08-05T01:30:00.000Z' },
  })
  const storedNull: Record<string, unknown> = { [currentKey]: null, [legacyKey]: freshLegacy }
  mockHistoryStorage(t, storedNull)

  const loadedFromNull = await loadGithubStarHistory(now)
  assert.deepEqual(
    getGithubRepositoryStarSamples(loadedFromNull, 'viewer', 'repository-id').map(({ starCount }) => starCount),
    [12],
  )
  assert.deepEqual(storedNull, { [currentKey]: loadedFromNull })

  const storedCorrupt: Record<string, unknown> = { [currentKey]: { broken: true }, [legacyKey]: freshLegacy }
  mockHistoryStorage(t, storedCorrupt)

  const saved = await saveGithubStarHistory(
    recordGithubStarCounts(emptyGithubStarHistory(), 'viewer', [repository(15)], now),
    now,
  )
  assert.deepEqual(
    getGithubRepositoryStarSamples(saved, 'viewer', 'repository-id').map(({ starCount }) => starCount),
    [12, 15],
  )
  assert.deepEqual(storedCorrupt, { [currentKey]: saved })
})
