import { useSyncExternalStore } from 'react'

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

export function useMinuteClock() {
  return useSyncExternalStore(subscribeToMinuteClock, getMinuteClock, getMinuteClock)
}

const exactTimeFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

export function formatExactTime(date: string): string {
  const timestamp = Date.parse(date)
  if (!Number.isFinite(timestamp)) {
    return date
  }
  return exactTimeFormatter.format(new Date(timestamp))
}

export function formatRelativeTime(date: string, now: number): string {
  const timestamp = Date.parse(date)
  if (!Number.isFinite(timestamp)) {
    return '-'
  }
  const elapsedSeconds = Math.max(0, Math.floor((now - timestamp) / 1000))
  if (elapsedSeconds < 60) return '刚刚'
  if (elapsedSeconds < 3_600) return `${Math.floor(elapsedSeconds / 60)}分前`
  if (elapsedSeconds < 86_400) return `${Math.floor(elapsedSeconds / 3_600)}小时前`
  if (elapsedSeconds < 2_592_000) return `${Math.floor(elapsedSeconds / 86_400)}天前`
  if (elapsedSeconds < 31_536_000) return `${Math.floor(elapsedSeconds / 2_592_000)}月前`
  return `${Math.floor(elapsedSeconds / 31_536_000)}年前`
}
