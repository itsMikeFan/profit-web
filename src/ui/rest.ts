import { signal } from '@preact/signals'
import { restSound } from '../data/settings'
import { haptic } from './m3'

/**
 * The rest stopwatch, a port of Android RestClock: starts on each logged set, Stop keeps the time for the
 * next set, the timer button toggles it. Stores when rest started, not a countdown: iOS pauses web apps in the
 * background, so the time shown after coming back is still right. "Rest done" only sounds while the app is open.
 */
export interface Rest {
  sessionId: string
  startedAt: number | null
  /** Rest measured by the last stop, saved on the next set logged. */
  pendingSeconds: number | null
  /** Rest guide of the card whose timer ran last, e.g. "2–3 min". */
  guide: string | null
  /** Seconds after which "rest done" sounds (the low end of the card's rest guide). */
  target: number | null
}
const KEY = 'rest'
const load = (): Rest | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null } }
export const rest = signal<Rest | null>(load())
export const now = signal(Date.now())
let alerted = false

function set(r: Rest | null) {
  rest.value = r
  if (r) localStorage.setItem(KEY, JSON.stringify(r)); else localStorage.removeItem(KEY)
}

/** The workout screen opened: rest state belongs to one open workout at a time. */
export function openRest(sessionId: string) {
  if (rest.value?.sessionId !== sessionId) set({ sessionId, startedAt: null, pendingSeconds: null, guide: null, target: null })
}
export function closeRest(sessionId: string) { if (rest.value?.sessionId === sessionId) set(null) }

export function startRest(guide: string | null, target: number | null) {
  const r = rest.value
  if (!r) return
  alerted = false
  unlockAudio()
  set({ ...r, startedAt: Date.now(), pendingSeconds: null, guide: guide ?? r.guide, target: target ?? r.target })
}

export function stopRest() {
  const r = rest.value
  if (!r?.startedAt) return
  set({ ...r, pendingSeconds: Math.floor((Date.now() - r.startedAt) / 1000), startedAt: null })
}

export const toggleRest = (guide: string | null, target: number | null) => (rest.value?.startedAt == null ? startRest(guide, target) : stopRest())

/** Rest to store on the set being logged; a running stopwatch is stopped and its time used. */
export function takeRest(): number | null {
  stopRest()
  const r = rest.value
  if (!r) return null
  const s = r.pendingSeconds
  set({ ...r, pendingSeconds: null })
  return s
}

setInterval(() => {
  now.value = Date.now()
  const r = rest.value
  if (!r?.startedAt || r.target == null || r.target <= 0 || alerted || document.hidden) return
  const s = (now.value - r.startedAt) / 1000
  if (s >= r.target) {
    alerted = true
    // After the app comes back from the background, don't play a chime that is long past.
    if (s < r.target + 5) restDone()
  }
}, 250)

let ctx: AudioContext | null = null
/** iOS only plays Web Audio after a tap, so the first logged set unlocks it. */
function unlockAudio() {
  if (!restSound.value) return
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
}
export const flash = signal(false)
function restDone() {
  flash.value = true
  setTimeout(() => { flash.value = false }, 1500)
  haptic()
  if (!restSound.value || !ctx) return
  ;[0, 0.18].forEach((delay, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain()
    o.frequency.value = i ? 1320 : 880
    g.gain.setValueAtTime(0.0001, ctx!.currentTime + delay)
    g.gain.exponentialRampToValueAtTime(0.4, ctx!.currentTime + delay + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx!.currentTime + delay + 0.25)
    o.connect(g).connect(ctx!.destination)
    o.start(ctx!.currentTime + delay); o.stop(ctx!.currentTime + delay + 0.3)
  })
}
