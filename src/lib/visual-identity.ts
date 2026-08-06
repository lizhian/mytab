import type { CSSProperties } from 'react'

export const GROUP_TONES = [
  { background: '#f8f5fb', label: '#eee7f6', accent: '#9b73bd' },
  { background: '#fbf8ef', label: '#f5e9c3', accent: '#c79624' },
  { background: '#f2f8fb', label: '#dfeff8', accent: '#328dcb' },
  { background: '#f3f9f5', label: '#dfeee4', accent: '#67a17b' },
  { background: '#fbf5f6', label: '#f3e3e6', accent: '#bd7584' },
  { background: '#f6f6f4', label: '#e9e9e6', accent: '#85847f' },
  { background: '#fff6f0', label: '#f9e4d5', accent: '#cd7d3b' },
  { background: '#f0f8f7', label: '#d7ece8', accent: '#287f75' },
  { background: '#f3f4fa', label: '#dfe3f3', accent: '#596daf' },
  { background: '#fcf3f2', label: '#f3ddda', accent: '#b85d52' },
  { background: '#f7f8ef', label: '#e8ebcf', accent: '#788832' },
] as const

const REPOSITORY_TYPE_TONES = GROUP_TONES.filter((tone) => tone.accent !== '#85847f')

export const FALLBACK_EMOJIS = [
  '🍇', '🍈', '🍉', '🍊', '🍋', '🍋‍🟩', '🍌', '🍍', '🥭', '🍎', '🍏', '🍐', '🍑',
  '🍒', '🍓', '🫐', '🥝', '🍅', '🫒', '🥥', '🥑', '🍆', '🥔', '🥕', '🌽', '🌶️',
  '🫑', '🥒', '🥬', '🥦', '🧄', '🧅', '🥜', '🫘', '🌰', '🫚', '🫛', '🍄‍🟫', '🫜',
  '🍞', '🥐', '🥖', '🫓', '🥨', '🥯', '🥞', '🧇', '🧀', '🍖', '🍗', '🥩', '🥓',
  '🍔', '🍟', '🍕', '🌭', '🥪', '🌮', '🌯', '🫔', '🥙', '🧆', '🥚', '🍳', '🥘',
  '🍲', '🫕', '🥣', '🥗', '🍿', '🧈', '🧂', '🥫', '🍝', '🍱', '🍘', '🍙', '🍚',
  '🍛', '🍜', '🍠', '🍢', '🍣', '🍤', '🍥', '🥮', '🍡', '🥟', '🥠', '🥡', '🍦',
  '🍧', '🍨', '🍩', '🍪', '🎂', '🍰', '🧁', '🥧', '🍫', '🍬', '🍭', '🍮', '🍯',
  '🍼', '🥛', '☕', '🫖', '🍵', '🍶', '🍾', '🍷', '🍸', '🍹', '🍺', '🍻', '🥂',
  '🥃', '🫗', '🥤', '🧋', '🧃', '🧉', '🥢', '🍽️', '🍴', '🥄', '🔪', '🫙', '🏺',
] as const

export function visualToneForKey(key: string) {
  return GROUP_TONES[stableToneIndex(key, GROUP_TONES.length)]
}

export function repositoryTypeToneForKey(key: string) {
  return REPOSITORY_TYPE_TONES[stableToneIndex(key, REPOSITORY_TYPE_TONES.length)]
}

function stableToneIndex(key: string, toneCount: number) {
  let hash = 0
  for (const character of key) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  }
  return hash % toneCount
}

export function groupToneStyle(groupId: string): CSSProperties {
  const tone = visualToneForKey(groupId)
  return {
    '--group-background': tone.background,
    '--group-label': tone.label,
    '--group-accent': tone.accent,
  } as CSSProperties
}

export function fallbackEmojiForKey(key: string) {
  let hash = 2_166_136_261
  for (const character of key) {
    hash ^= character.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16_777_619)
  }
  return FALLBACK_EMOJIS[(hash >>> 0) % FALLBACK_EMOJIS.length]
}
