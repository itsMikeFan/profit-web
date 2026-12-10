import { computed, signal } from '@preact/signals'
import { forWeek, Program } from '../core/program'
import { Levels } from '../core/levels'
import { addWeeks, weekday } from '../core/dates'
import { computeGame, type GameState, type SessionFact, type XpEvent } from '../core/game'
import { liveQuery } from 'dexie'
import { db } from './db'
import { game as stored } from './settings'
import { gymToday } from '../ui/today'

/** Android data/GameStore.kt GameSettings: what the user chose and what was already shown. XP itself is never stored. */
export interface GameSettings {
  enabled: boolean; pauses: string[]; highestLevel: number; celebratedLevel: number; bestStreakWeeks: number
  shownXp: number; seenBadges: string[]; flame: string; appIcon: string; introShown: boolean
}
const DEFAULTS: GameSettings = {
  enabled: true, pauses: [], highestLevel: 1, celebratedLevel: 1, bestStreakWeeks: 0, shownXp: 0, seenBadges: [], flame: 'orange', appIcon: 'default', introShown: false,
}

/** Unknown or broken fields fall back to the defaults (GameSettings.fromJson). */
export function gameFromJson(json: unknown): GameSettings {
  const j = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  const pick = <K extends keyof GameSettings>(k: K, ok: (v: unknown) => boolean) => (ok(j[k]) ? j[k] : DEFAULTS[k]) as GameSettings[K]
  const strings = (k: 'pauses' | 'seenBadges') => (Array.isArray(j[k]) ? (j[k] as unknown[]).filter((x): x is string => typeof x === 'string') : [])
  const int = (v: unknown) => Number.isInteger(v), bool = (v: unknown) => typeof v === 'boolean', str = (v: unknown) => typeof v === 'string'
  return {
    enabled: pick('enabled', bool), pauses: strings('pauses').filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    highestLevel: pick('highestLevel', int), celebratedLevel: pick('celebratedLevel', int), bestStreakWeeks: pick('bestStreakWeeks', int),
    shownXp: pick('shownXp', int), seenBadges: strings('seenBadges'), flame: pick('flame', str), appIcon: pick('appIcon', str), introShown: pick('introShown', bool),
  }
}

/** A backup merged into this install: union of pauses and seen badges, the higher of every counter. */
export function mergeGame(a: GameSettings, b: GameSettings): GameSettings {
  return {
    ...a,
    pauses: [...new Set([...a.pauses, ...b.pauses])].sort(),
    highestLevel: Math.max(a.highestLevel, b.highestLevel), celebratedLevel: Math.max(a.celebratedLevel, b.celebratedLevel),
    bestStreakWeeks: Math.max(a.bestStreakWeeks, b.bestStreakWeeks), shownXp: Math.max(a.shownXp, b.shownXp),
    seenBadges: [...new Set([...a.seenBadges, ...b.seenBadges])].sort(), introShown: a.introShown || b.introShown,
  }
}

export const gameSettings = computed(() => gameFromJson(stored.value))
export function updateGame(change: (g: GameSettings) => GameSettings) {
  const next = change(gameSettings.value)
  if (JSON.stringify(next) !== JSON.stringify(gameSettings.value)) stored.value = next as unknown as Record<string, unknown>
}

/** Every workout as the game sees it (SessionDao.gameFacts): working sets are non-warm-up sets with reps; weight is never read. */
async function gameInput() {
  const [sessions, cards, sets, plan] = await Promise.all([
    db.WorkoutSession.toArray(), db.SessionExercise.toArray(), db.SetEntry.toArray(), db.Plan.toArray().then((ps) => ps.find((p) => p.isActive) ?? null),
  ])
  const sessionOf = new Map(cards.map((c) => [c.id, c.sessionId]))
  const working = new Map<string, number>()
  const exercises = new Set<string>()
  for (const s of sets) if (s.type !== 'warmup' && s.reps > 0) {
    const sid = sessionOf.get(s.sessionExerciseId)
    if (sid) working.set(sid, (working.get(sid) ?? 0) + 1)
    exercises.add(s.exerciseId)
  }
  const facts: SessionFact[] = sessions.map((s) => ({
    date: s.date, sequence: s.sequence, startedAt: s.startedAt, finishedAt: s.finishedAt, planId: s.planId, weekNumber: s.weekNumber,
    workingSets: working.get(s.id) ?? 0, noted: s.notes != null,
  }))
  const days = plan ? await db.PlanDay.where('planId').equals(plan.id).toArray() : []
  const rules = plan ? await db.WeekRule.where('planId').equals(plan.id).toArray() : []
  const weeks = new Set(facts.filter((f) => f.planId === plan?.id).map((f) => f.weekNumber).filter((w): w is number => w != null))
  return {
    sessions: facts, planId: plan?.id ?? null, planWeekdays: new Set(days.map((d) => d.weekday)), planWeeks: plan?.weeks ?? 0,
    deloadWeeks: new Set([...weeks].filter((w) => forWeek(rules, w)?.type === 'deload')), distinctExercises: exercises.size,
  }
}

/** Levels and streaks, computed from every workout in the database, past ones included (GameViewModel.state). */
export const gameState = signal<GameState | null>(null)
let input: Awaited<ReturnType<typeof gameInput>> | null = null
function recompute() {
  if (!input) return
  const s = computeGame({ ...input, today: gymToday.value, pausedWeeks: new Set(gameSettings.value.pauses) })
  gameState.value = s
  updateGame((g) => ({ ...g, highestLevel: Math.max(g.highestLevel, s.level), bestStreakWeeks: Math.max(g.bestStreakWeeks, s.bestStreakWeeks) }))
}
liveQuery(gameInput).subscribe({ next: (i) => { input = i; recompute() }, error: (e) => console.error(e) })
let lastKey = ''
gymToday.subscribe(() => recompute())
gameSettings.subscribe((g) => { const k = g.pauses.join(); if (k !== lastKey) { lastKey = k; recompute() } })

/** What the dialog after a workout (or the first open) shows. */
export interface Celebration { intro: boolean; gained: number; events: XpEvent[]; newLevel: number | null; rewards: string[]; badges: string[] }

export const celebration = computed<Celebration | null>(() => {
  const s = gameState.value, g = gameSettings.value
  if (!s) return null
  // Switched off: keep up to date silently, so switching back on doesn't replay everything.
  if (!g.enabled) { queueMicrotask(() => dismissCelebration(s)); return null }
  const earned = s.badges.filter((b) => b.earned).map((b) => b.id)
  if (!g.introShown) {
    // A fresh install has nothing to show yet: mark the intro as seen at the start.
    if (s.workouts === 0) { queueMicrotask(() => dismissCelebration(s)); return null }
    return { intro: true, gained: s.xp, events: s.events, newLevel: s.level, rewards: Levels.rewards.filter(([l]) => l <= s.level).map(([, r]) => r), badges: earned }
  }
  if (s.xp < g.shownXp) { queueMicrotask(() => dismissCelebration(s)); return null } // a workout was deleted: nothing to celebrate
  const seen = new Set(g.seenBadges)
  const newBadges = earned.filter((b) => !seen.has(b))
  if (s.xp === g.shownXp && s.level <= g.celebratedLevel && newBadges.length === 0) return null
  // The newest events that make up the XP gained since the last dialog.
  let left = s.xp - g.shownXp
  const recent: XpEvent[] = []
  for (const e of [...s.events].reverse()) { if (left <= 0) break; recent.unshift(e); left -= e.xp }
  return {
    intro: false, gained: s.xp - g.shownXp, events: recent, newLevel: s.level > g.celebratedLevel ? s.level : null,
    rewards: Levels.rewards.filter(([l]) => l > g.celebratedLevel && l <= s.level).map(([, r]) => r), badges: newBadges,
  }
})

export function dismissCelebration(s: GameState | null = gameState.value) {
  if (!s) return
  updateGame((g) => ({
    ...g, introShown: true, shownXp: s.xp, celebratedLevel: Math.max(g.celebratedLevel, s.level),
    seenBadges: [...new Set([...g.seenBadges, ...s.badges.filter((b) => b.earned).map((b) => b.id)])].sort(),
  }))
}

/** Last week (until Wednesday, for sickness marked after the fact), this week and the next three. */
export function pausableWeeks(today: string): [string, string | null][] {
  const monday = Program.weekStart(today)
  return [
    ...(weekday(today) <= 3 ? [[addWeeks(monday, -1), 'Last week'] as [string, string]] : []),
    [monday, 'This week'], [addWeeks(monday, 1), 'Next week'], [addWeeks(monday, 2), null], [addWeeks(monday, 3), null],
  ]
}

export const TITLES: Record<string, string> = { rookie: 'Rookie', regular: 'Regular', committed: 'Committed', dedicated: 'Dedicated', veteran: 'Veteran', iron: 'Iron', legend: 'Legend' }
export const REWARDS: Record<string, string> = {
  ring_bronze: 'Bronze ring', theme_ember: 'Ember theme', icon_ember: 'Ember app icon', trophy_iron: 'Iron trophy', theme_aurora: 'Aurora theme',
  trophy_silver: 'Silver ring and trophy', theme_obsidian_gold: 'Obsidian Gold theme', trophy_gold: 'Gold ring, trophy and the Legend title',
}
export const FLAMES: Record<string, string> = { orange: 'Orange', blue: 'Blue', violet: 'Violet', white_gold: 'White-gold' }
export const EVENTS: Record<string, string> = { workout: 'Workout', week_kept: 'Week kept', comeback: 'Welcome back' }
export const BADGES: Record<string, [string, string]> = {
  first_step: ['First step', 'Your first workout'], ten_down: ['Ten down', '10 workouts'], fifty: ['Fifty', '50 workouts'], century: ['Century', '100 workouts'],
  club_250: ['250 club', '250 workouts'], club_500: ['500 club', '500 workouts'], full_week: ['Full week', 'Every plan day in one week'],
  month_strong: ['Month strong', '4-week streak'], quarter: ['Quarter', '12-week streak'], half_year: ['Half year', '26-week streak'],
  year_of_iron: ['Year of iron', '52-week streak'], block_done: ['Block done', "A workout in every week of your plan's block"],
  second_round: ['Second round', 'Start the block again'], smart_recovery: ['Smart recovery', 'Train in a deload week'],
  listened: ['Listened to your body', 'Back training within 4 weeks of a pause'], welcome_back: ['Welcome back', 'A workout after 3 weeks away'],
  reflective: ['Reflective', '10 workouts saved with a note'], early_bird: ['Early bird', '10 workouts started before 08:00'],
  night_owl: ['Night owl', '10 workouts started after 21:00'], explorer: ['Explorer', 'Sets on 25 different exercises'],
}
