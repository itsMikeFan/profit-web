import { useEffect } from 'preact/hooks'
import { keepAwake } from '../data/settings'

/** Keeps the screen on while [active] (an open workout), re-asking when the app returns from the background. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !keepAwake.value || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    const request = () => { if (!document.hidden) navigator.wakeLock.request('screen').then((l) => { lock = l }).catch(() => {}) }
    request()
    document.addEventListener('visibilitychange', request)
    return () => { document.removeEventListener('visibilitychange', request); void lock?.release() }
  }, [active, keepAwake.value])
}
