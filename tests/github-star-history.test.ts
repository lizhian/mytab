import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateDailyStarIncrements,
  calculateThirtyDayStarChange,
  calculateSevenDayStarChange,
  calculateTodayStarChange,
  emptyGithubStarHistory,
  getGithubRepositoryStarSamples,
  mergeGithubStarHistories,
  pruneGithubStarHistory,
  recordGithubStarCounts,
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

test('same-day records keep the latest observation', () => {
  const first = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(10)],
    new Date('2026-08-05T01:00:00.000Z'),
  )
  const older = recordGithubStarCounts(
    first,
    'viewer',
    [repository(9)],
    new Date('2026-08-05T00:30:00.000Z'),
  )
  const latest = recordGithubStarCounts(
    older,
    'viewer',
    [repository(12)],
    new Date('2026-08-05T02:00:00.000Z'),
  )

  assert.equal(getGithubRepositoryStarSamples(latest, 'viewer', 'repository-id')[0]?.starCount, 12)
})

test('merging devices keeps all dates and the latest same-day value', () => {
  const first = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(10)],
    new Date('2026-08-04T01:00:00.000Z'),
  )
  const secondDay = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(11)],
    new Date('2026-08-05T01:00:00.000Z'),
  )
  const secondDayLatest = recordGithubStarCounts(
    secondDay,
    'viewer',
    [repository(13)],
    new Date('2026-08-05T02:00:00.000Z'),
  )

  const merged = mergeGithubStarHistories(first, secondDayLatest, new Date('2026-08-05T03:00:00.000Z'))
  assert.deepEqual(
    getGithubRepositoryStarSamples(merged, 'viewer', 'repository-id').map(({ starCount }) => starCount),
    [10, 13],
  )
})

test('history keeps exactly the latest 30 local calendar days', () => {
  const old = recordGithubStarCounts(
    emptyGithubStarHistory(),
    'viewer',
    [repository(8)],
    new Date(2026, 6, 31, 12),
  )
  const cutoff = recordGithubStarCounts(old, 'viewer', [repository(9)], new Date(2026, 7, 1, 12))
  const latest = recordGithubStarCounts(cutoff, 'viewer', [repository(10)], new Date(2026, 7, 30, 12))
  const pruned = pruneGithubStarHistory(latest, new Date(2026, 7, 30, 12))

  assert.deepEqual(
    getGithubRepositoryStarSamples(pruned, 'viewer', 'repository-id').map(({ date }) => date),
    ['2026-08-01', '2026-08-30'],
  )
})

test('seven-day change uses the earliest sample when history is shorter than seven days', () => {
  assert.equal(calculateSevenDayStarChange([
    { date: '2026-08-02', starCount: 100 },
    { date: '2026-08-05', starCount: 108 },
  ]), 8)
  assert.equal(calculateSevenDayStarChange([
    { date: '2026-08-05', starCount: 108 },
  ]), 0)
})

test('seven-day change supports positive and negative values', () => {
  assert.equal(calculateSevenDayStarChange([
    { date: '2026-07-28', starCount: 100 },
    { date: '2026-08-01', starCount: 105 },
    { date: '2026-08-05', starCount: 112 },
  ]), 12)
  assert.equal(calculateSevenDayStarChange([
    { date: '2026-07-28', starCount: 120 },
    { date: '2026-08-05', starCount: 112 },
  ]), -8)
})

test('thirty-day change uses the earliest retained sample', () => {
  assert.equal(calculateThirtyDayStarChange([
    { date: '2026-07-07', starCount: 100 },
    { date: '2026-07-20', starCount: 112 },
    { date: '2026-08-05', starCount: 130 },
  ]), 30)
  assert.equal(calculateThirtyDayStarChange([
    { date: '2026-08-05', starCount: 130 },
  ]), 0)
  assert.equal(calculateThirtyDayStarChange([]), undefined)
})

test('daily increments compare each sample with the previous calendar day', () => {
  assert.deepEqual(calculateDailyStarIncrements([
    { date: '2026-08-03', starCount: 103 },
    { date: '2026-08-01', starCount: 100 },
    { date: '2026-08-04', starCount: 101 },
  ]), [
    { date: '2026-08-04', change: -2 },
  ])
})

test('today change requires samples for both today and yesterday', () => {
  const now = new Date(2026, 7, 7, 12)

  assert.equal(calculateTodayStarChange([
    { date: '2026-08-06', starCount: 100 },
    { date: '2026-08-07', starCount: 104 },
  ], now), 4)
  assert.equal(calculateTodayStarChange([
    { date: '2026-08-05', starCount: 100 },
    { date: '2026-08-07', starCount: 104 },
  ], now), undefined)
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
