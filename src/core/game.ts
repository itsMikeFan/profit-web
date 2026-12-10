import { addDays, addWeeks, daysBetween, weekday, type IsoDate } from './dates'
import { Levels } from './levels'
import { Program } from './program'

/** XP, levels, weekly streak and badges, computed from workouts every time. A port of Android core/Game.kt. */
export const GameRules = {
  MIN_WORKING_SETS: 3, XP_WORKOUT: 100, XP_WEEK_KEPT: 100, XP_COMEBACK: 100, COMEBACK_DAYS: 21,
  MAX_XP_WORKOUTS_PER_WEEK: 6, WEEKS_PER_TOKEN: 4, MAX_TOKENS: 2, HISTORY_WEEKS: 26,
}

export interface SessionFact {
  date: IsoDate; sequence: number; startedAt: number; finishedAt: number | null
  planId: string | null; weekNumber: number | null; workingSets: number; noted: boolean
}

export interface GameInput {
  sessions: SessionFact[]
  today: IsoDate
  /** Mondays of paused weeks. */
  pausedWeeks?: Set<IsoDate>
  planId?: string | null
  planWeekdays?: Set<number>
  planWeeks?: number
  deloadWeeks?: Set<number>
  distinctExercises?: number
  /** Local hour of an epoch-ms time (tests pass UTC). */
  hourOf?: (ms: number) => number
}

export type WeekState = 'KEPT' | 'FROZEN' | 'PAUSED' | 'MISSED' | 'CURRENT'
export type DayDot = 'TRAINED' | 'PLANNED' | 'REST'
export type Flame = 'UNLIT' | 'LIT' | 'BLAZING' | 'FROZEN'
export interface XpEvent { date: IsoDate; kind: string; xp: number }
export interface BadgeProgress { id: string; progress: number; target: number; earned: boolean }

export interface GameState {
  xp: number; level: number; xpInLevel: number; xpForNext: number; title: string; workouts: number
  flameDays: number; streakWeeks: number; bestStreakWeeks: number; tokens: number; flame: Flame
  trainedThisWeek: number; weekDots: DayDot[]; history: [IsoDate, WeekState][]; badges: BadgeProgress[]; events: XpEvent[]
}

export function computeGame(input: GameInput): GameState {
  const today = input.today
  const paused = input.pausedWeeks ?? new Set<IsoDate>()
  const planWeekdays = input.planWeekdays ?? new Set<number>()
  const byDate = new Map<IsoDate, SessionFact>()
  input.sessions
    .filter((s) => s.workingSets >= GameRules.MIN_WORKING_SETS && s.date <= today && (s.finishedAt != null || s.date < today))
    .forEach((s) => { const o = byDate.get(s.date); if (!o || s.sequence < o.sequence) byDate.set(s.date, s) })
  const qualifying = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))

  const perWeek = new Map<IsoDate, SessionFact[]>()
  qualifying.forEach((s) => { const w = Program.weekStart(s.date); perWeek.set(w, [...(perWeek.get(w) ?? []), s]) })
  const events: XpEvent[] = []
  let previous: IsoDate | null = null
  for (const s of qualifying) {
    const index = perWeek.get(Program.weekStart(s.date))!.indexOf(s)
    if (index === 0) events.push({ date: s.date, kind: 'week_kept', xp: GameRules.XP_WEEK_KEPT })
    if (index < GameRules.MAX_XP_WORKOUTS_PER_WEEK) events.push({ date: s.date, kind: 'workout', xp: GameRules.XP_WORKOUT })
    if (previous && daysBetween(previous, s.date) >= GameRules.COMEBACK_DAYS) events.push({ date: s.date, kind: 'comeback', xp: GameRules.XP_COMEBACK })
    previous = s.date
  }
  const xp = events.reduce((t, e) => t + e.xp, 0)
  const level = Levels.levelFor(xp)

  const currentWeek = Program.weekStart(today)
  let flameDays = 0, streakWeeks = 0, bestStreak = 0, run = 0, tokens = 0
  const history: [IsoDate, WeekState][] = []
  if (qualifying.length > 0) {
    for (let week = Program.weekStart(qualifying[0].date); week < currentWeek; week = addWeeks(week, 1)) {
      const days = perWeek.get(week)?.length ?? 0
      const state: WeekState = paused.has(week) ? 'PAUSED' : days > 0 ? 'KEPT' : tokens > 0 ? 'FROZEN' : 'MISSED'
      if (state === 'KEPT') { streakWeeks++; run++; if (run % GameRules.WEEKS_PER_TOKEN === 0) tokens = Math.min(tokens + 1, GameRules.MAX_TOKENS) }
      else if (state === 'FROZEN') tokens--
      else if (state === 'MISSED') { streakWeeks = 0; flameDays = 0; run = 0 }
      flameDays += days
      bestStreak = Math.max(bestStreak, streakWeeks)
      history.push([week, state])
    }
  }
  const thisWeek = perWeek.get(currentWeek) ?? []
  flameDays += thisWeek.length
  if (thisWeek.length > 0 && !paused.has(currentWeek)) { streakWeeks++; bestStreak = Math.max(bestStreak, streakWeeks) }
  history.push([currentWeek, 'CURRENT'])

  const trained = new Set(thisWeek.map((s) => weekday(s.date)))
  const weekDots: DayDot[] = [1, 2, 3, 4, 5, 6, 7].map((d) =>
    trained.has(d) ? 'TRAINED' : planWeekdays.has(d) && addDays(currentWeek, d - 1) >= today ? 'PLANNED' : 'REST')
  const lastState = history.length >= 2 ? history[history.length - 2][1] : null
  const flame: Flame = paused.has(currentWeek) ? 'FROZEN'
    : thisWeek.length === 0 ? (lastState === 'FROZEN' || lastState === 'PAUSED' ? 'FROZEN' : 'UNLIT')
    : planWeekdays.size > 0 && thisWeek.length >= planWeekdays.size ? 'BLAZING' : 'LIT'

  return {
    xp, level, xpInLevel: xp - Levels.totalFor(level), xpForNext: Levels.costOf(level), title: Levels.titleFor(level),
    workouts: qualifying.length, flameDays, streakWeeks, bestStreakWeeks: bestStreak, tokens, flame,
    trainedThisWeek: thisWeek.length, weekDots, history: history.slice(-GameRules.HISTORY_WEEKS),
    badges: badges(input, qualifying, perWeek, events, bestStreak), events,
  }
}

function badges(input: GameInput, q: SessionFact[], perWeek: Map<IsoDate, SessionFact[]>, events: XpEvent[], bestStreak: number): BadgeProgress[] {
  const n = q.length
  const hour = input.hourOf ?? ((ms: number) => new Date(ms).getHours())
  const planDays = input.planWeekdays?.size ?? 0
  const planWeeks = input.planWeeks ?? 0
  const deload = input.deloadWeeks ?? new Set<number>()
  const inPlan = q.filter((s) => s.planId != null && s.planId === input.planId && s.weekNumber != null)
  const blockWeeks = new Set(inPlan.map((s) => s.weekNumber!).filter((w) => w >= 1 && w <= planWeeks)).size
  const paused = [...(input.pausedWeeks ?? [])]
  const listened = paused.some((p) => q.some((s) => s.date >= addWeeks(p, 1) && s.date < addWeeks(p, 5)))
  const bestWeek = Math.max(0, ...[...perWeek.values()].map((w) => w.length))
  const b = (id: string, progress: number, target: number): BadgeProgress => ({ id, progress: Math.min(progress, target), target, earned: progress >= target })
  const flag = (id: string, done: boolean) => b(id, done ? 1 : 0, 1)
  return [
    b('first_step', n, 1), b('ten_down', n, 10), b('fifty', n, 50), b('century', n, 100), b('club_250', n, 250), b('club_500', n, 500),
    planDays > 0 ? b('full_week', bestWeek, planDays) : flag('full_week', false),
    b('month_strong', bestStreak, 4), b('quarter', bestStreak, 12), b('half_year', bestStreak, 26), b('year_of_iron', bestStreak, 52),
    planWeeks > 0 ? b('block_done', blockWeeks, planWeeks) : flag('block_done', false),
    flag('second_round', planWeeks > 0 && inPlan.some((s) => s.weekNumber! > planWeeks)),
    flag('smart_recovery', inPlan.some((s) => deload.has(s.weekNumber!))),
    flag('listened', listened),
    flag('welcome_back', events.some((e) => e.kind === 'comeback')),
    b('reflective', q.filter((s) => s.noted).length, 10),
    b('early_bird', q.filter((s) => hour(s.startedAt) < 8).length, 10),
    b('night_owl', q.filter((s) => hour(s.startedAt) >= 21).length, 10),
    b('explorer', input.distinctExercises ?? 0, 25),
  ]
}
