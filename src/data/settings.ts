import { signal, effect, type Signal } from '@preact/signals'

/** App preferences in localStorage, mirroring Android's SharedPreferences. Survive a reload, travel in backups. */
function stored<T>(key: string, initial: T): Signal<T> {
  let value = initial
  try { const raw = localStorage.getItem(key); if (raw != null) value = JSON.parse(raw) } catch { /* corrupt value: keep the default */ }
  const s = signal<T>(value)
  effect(() => localStorage.setItem(key, JSON.stringify(s.value)))
  return s
}

/** "system" or a palette id; same ids as Android. */
export const theme = stored('theme', 'system')
/** null until decided on first launch: pending (show welcome), existing, done. */
export const onboarding = stored<string | null>('onboarding', null)
/** The quiz answers, in Android's backup shape. */
export const onboardingAnswers = stored<Record<string, unknown> | null>('onboardingAnswers', null)
/** Android's game settings object, kept whole so a backup round-trip loses nothing. Phase 5 shows it. */
export const game = stored<Record<string, unknown>>('game', { enabled: true })
export const keepAwake = stored('keepAwake', true)
export const restSound = stored('restSound', true)
export const units = stored<'kg' | 'lb'>('units', 'kg')
export const lastBackupAt = stored<number | null>('lastBackupAt', null)
