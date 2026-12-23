import assert from 'node:assert/strict'
import test from 'node:test'
import {
  loadUiSettings,
  saveUiSettings,
} from '../src/lib/persistence.ts'

test('UI settings persist the last active content and keep old settings compatible', async () => {
  const values = new Map<string, string>()
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    },
  })

  try {
    values.set('mytab.uiSettings.v1', JSON.stringify({
      fallbackEmoji: true,
      frequentSort: false,
    }))
    const legacySettings = await loadUiSettings()
    assert.equal(legacySettings.activeContent, 'workspace')
    assert.equal(legacySettings.zentaoAssignedToMeOnly, true)
    assert.equal(legacySettings.zentaoResolvedByMeOnly, false)
    assert.deepEqual(legacySettings.githubStarredSort, { field: 'starredAt', direction: 'desc' })

    await saveUiSettings({
      ...legacySettings,
      activeContent: 'github-stars',
      fallbackEmoji: true,
      frequentSort: false,
      githubStarredSort: { field: 'trend', direction: 'asc' },
    })
    const savedSettings = await loadUiSettings()
    assert.equal(savedSettings.activeContent, 'github-stars')
    assert.deepEqual(savedSettings.githubStarredSort, { field: 'trend', direction: 'asc' })

    await saveUiSettings({ ...savedSettings, activeContent: 'github-repos' })
    assert.equal((await loadUiSettings()).activeContent, 'github-repos')

    values.set('mytab.uiSettings.v1', JSON.stringify({ ...savedSettings, activeContent: 'github' }))
    assert.equal((await loadUiSettings()).activeContent, 'github-stars')

    await saveUiSettings({ ...savedSettings, activeContent: 'settings' })
    assert.equal((await loadUiSettings()).activeContent, 'settings')

    values.set('mytab.uiSettings.v1', JSON.stringify({
      ...savedSettings,
      activeContent: 'gmail',
    }))
    assert.equal((await loadUiSettings()).activeContent, 'workspace')

    await saveUiSettings({
      ...savedSettings,
      activeContent: 'gitlab',
      activeGitlabConfigId: 'company',
    })
    const gitlabSettings = await loadUiSettings()
    assert.equal(gitlabSettings.activeContent, 'gitlab')
    assert.equal(gitlabSettings.activeGitlabConfigId, 'company')

    const emailSettings = { ...gitlabSettings, activeContent: 'email' as const }
    await saveUiSettings(emailSettings)
    assert.deepEqual(await loadUiSettings(), emailSettings)

    await saveUiSettings({ ...savedSettings, activeContent: 'zentao', zentaoAssignedToMeOnly: false })
    const zentaoSettings = await loadUiSettings()
    assert.equal(zentaoSettings.activeContent, 'zentao')
    assert.equal(zentaoSettings.zentaoAssignedToMeOnly, false)
    await saveUiSettings({ ...zentaoSettings, zentaoResolvedByMeOnly: true })
    assert.deepEqual(await loadUiSettings(), { ...zentaoSettings, zentaoResolvedByMeOnly: true })
    await saveUiSettings({ ...zentaoSettings, zentaoAssignedToMeOnly: true })
    assert.equal((await loadUiSettings()).zentaoAssignedToMeOnly, true)
  } finally {
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', originalWindow)
    } else {
      Reflect.deleteProperty(globalThis, 'window')
    }
  }
})
