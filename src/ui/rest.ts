import { signal } from '@preact/signals'
import { restSound } from '../data/settings'

/**
 * The rest stopwatch. Stores when rest started, not a countdown: iOS pauses web apps in the background,
 * so the time shown after coming back is still right. Alerts only fire while the app is on screen.
 */
export interface Rest { startedAt: number; minSec: number | null; maxSec: number | null; sessionId: string }
const KEY = 'rest'
const load = (): Rest | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null } }
export const rest = signal<Rest | null>(load())
export const now = signal(Date.now())

let chimed = 0 // 1 after the min chime, 2 after the max chime
export function startRest(r: Rest) { rest.value = r; chimed = 0; localStorage.setItem(KEY, JSON.stringify(r)); unlockAudio() }
export function stopRest() { rest.value = null; localStorage.removeItem(KEY) }
/** Seconds rested so far, saved on the next set like Android. */
export const restSeconds = () => (rest.value ? Math.round((Date.now() - rest.value.startedAt) / 1000) : null)

setInterval(() => {
  now.value = Date.now()
  const r = rest.value
  if (!r || document.hidden) return
  const s = (now.value - r.startedAt) / 1000
  // After the app comes back from the background, don't play chimes that are long past.
  if (r.minSec != null && s >= r.minSec && chimed < 1) { chimed = 1; if (s < r.minSec + 5) alert(); }
  if (r.maxSec != null && s >= r.maxSec && chimed < 2) { chimed = 2; if (s < r.maxSec + 5) alert() }
}, 250)

let ctx: AudioContext | null = null
/** iOS only plays Web Audio after a tap, so the first Log set unlocks it. */
function unlockAudio() {
  if (!restSound.value) return
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
}
export const flash = signal(false)
function alert() {
  flash.value = true
  setTimeout(() => { flash.value = false }, 1200)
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
