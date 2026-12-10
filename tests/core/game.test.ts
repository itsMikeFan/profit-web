// Twin of Android GameTest.kt and LevelsTest.kt. The golden history is pinned on both platforms.
import { describe, expect, it } from 'vitest'
import { addDays, addWeeks } from '../../src/core/dates'
import { computeGame, type SessionFact } from '../../src/core/game'
import { Levels } from '../../src/core/levels'

const start = '2026-08-03' // a Monday
const s = (date: string, o: { sets?: number; finished?: boolean; seq?: number; hour?: number; noted?: boolean } = {}): SessionFact => ({
  date, sequence: o.seq ?? 1, startedAt: Date.parse(`${date}T${String(o.hour ?? 18).padStart(2, '0')}:00:00Z`),
  finishedAt: (o.finished ?? true) ? 1 : null, planId: null, weekNumber: null, workingSets: o.sets ?? 4, noted: o.noted ?? false,
})
const run = (sessions: SessionFact[], today: string, paused: string[] = [], weekdays = [1, 2, 4, 5]) =>
  computeGame({ sessions, today, pausedWeeks: new Set(paused), planWeekdays: new Set(weekdays), hourOf: (ms) => new Date(ms).getUTCHours() })
const week = (monday: string) => [0, 1, 3, 4].map((d) => s(addDays(monday, d)))

describe('Game', () => {
  it('a workout needs three working sets', () => {
    expect(run([s(start, { sets: 2 })], addDays(start, 1)).xp).toBe(0)
    expect(run([s(start, { sets: 3 })], addDays(start, 1)).xp).toBe(200)
  })
  it('today counts once finished; an unfinished past session counts anyway', () => {
    expect(run([s(start, { finished: false })], start).xp).toBe(0)
    expect(run([s(start)], start).xp).toBe(200)
    expect(run([s(start, { finished: false })], addDays(start, 1)).xp).toBe(200)
  })
  it('one workout per gym date', () => {
    const st = run([s(start), s(start, { seq: 2 })], addDays(start, 1))
    expect([st.xp, st.workouts]).toEqual([200, 1])
  })
  it('xp stops after six workouts a week', () => {
    expect(run([0, 1, 2, 3, 4, 5, 6].map((d) => s(addDays(start, d))), addDays(start, 7)).xp).toBe(700)
  })
  it('comeback after 21 days, not 20', () => {
    expect(run([s(start), s(addDays(start, 21))], addDays(start, 22)).events.some((e) => e.kind === 'comeback')).toBe(true)
    expect(run([s(start), s(addDays(start, 20))], addDays(start, 22)).events.some((e) => e.kind === 'comeback')).toBe(false)
  })
  it('one workout keeps the week', () => {
    const st = run([s(start), s(addDays(addWeeks(start, 1), 6))], addWeeks(start, 2))
    expect([st.streakWeeks, st.flameDays]).toEqual([2, 2])
  })
  it('a missed week without tokens ends the streak', () => {
    const st = run([s(start), s(addWeeks(start, 2))], addDays(addWeeks(start, 2), 1))
    expect([st.streakWeeks, st.flameDays, st.bestStreakWeeks]).toEqual([1, 1, 1])
  })
  it('a paused week keeps the streak without growing it', () => {
    const st = run([s(start), s(addWeeks(start, 2))], addDays(addWeeks(start, 2), 1), [addWeeks(start, 1)])
    expect(st.streakWeeks).toBe(2)
    expect(st.history.find(([w]) => w === addWeeks(start, 1))![1]).toBe('PAUSED')
  })
  it('four kept weeks earn a token that saves a missed week', () => {
    const st = run([...[0, 1, 2, 3].map((w) => s(addWeeks(start, w))), s(addWeeks(start, 5))], addDays(addWeeks(start, 5), 1))
    expect([st.streakWeeks, st.tokens]).toEqual([5, 0])
    expect(st.history.find(([w]) => w === addWeeks(start, 4))![1]).toBe('FROZEN')
  })
  it('tokens cap at two', () => {
    expect(run(Array.from({ length: 12 }, (_, w) => s(addWeeks(start, w))), addWeeks(start, 12)).tokens).toBe(2)
  })
  it('the current week is never judged', () => {
    const st = run([s(start)], addDays(addWeeks(start, 1), 5))
    expect([st.streakWeeks, st.flame, st.history.at(-1)![1]]).toEqual([1, 'UNLIT', 'CURRENT'])
  })
  it('flame blazes only when every plan day is done', () => {
    expect(run(week(start).slice(0, 3), addDays(start, 4)).flame).toBe('LIT')
    const all = run(week(start), addDays(start, 4))
    expect([all.flame, all.streakWeeks]).toEqual(['BLAZING', 1])
    expect(run([], start, [start]).flame).toBe('FROZEN')
  })
  it('dots show trained, planned and rest days', () => {
    expect(run([s(start)], addDays(start, 2)).weekDots).toEqual(['TRAINED', 'REST', 'REST', 'PLANNED', 'PLANNED', 'REST', 'REST'])
  })
  it('habit badges count times and notes', () => {
    const early = Array.from({ length: 10 }, (_, i) => s(addDays(start, i * 2), { hour: 7, noted: true }))
    const b = Object.fromEntries(run(early, addWeeks(start, 4)).badges.map((x) => [x.id, x.earned]))
    expect([b.early_bird, b.reflective, b.night_owl]).toEqual([true, true, false])
  })
  it('golden history', () => {
    const sessions = [
      ...[0, 1, 2, 3].flatMap((w) => week(addWeeks(start, w))),
      s(addWeeks(start, 4)), s(addDays(addWeeks(start, 4), 2)),
      ...week(addWeeks(start, 7)).slice(0, 3),
      ...[12, 13, 14, 15].flatMap((w) => week(addWeeks(start, w))),
    ]
    const st = run(sessions, addWeeks(start, 16), [addWeeks(start, 5)])
    expect([st.xp, st.level, st.xpInLevel, st.workouts, st.streakWeeks, st.flameDays, st.bestStreakWeeks, st.tokens, st.flame])
      .toEqual([4800, 11, 50, 37, 4, 16, 6, 1, 'UNLIT'])
    expect(new Set(st.badges.filter((b) => b.earned).map((b) => b.id)))
      .toEqual(new Set(['first_step', 'ten_down', 'full_week', 'month_strong', 'welcome_back', 'listened']))
  })
})

describe('Levels', () => {
  it('cost rises by 50 and caps at 1500', () => {
    expect([1, 2, 26, 80].map(Levels.costOf)).toEqual([250, 300, 1500, 1500])
  })
  it('level for matches the doc table', () => {
    expect([0, 249, 250, 4049, 4050, 13300, 57250].map(Levels.levelFor)).toEqual([1, 1, 2, 9, 10, 20, 50])
    expect(Levels.totalFor(10)).toBe(4050)
  })
  it('titles, rings and stars change at band edges', () => {
    expect([4, 5, 10, 50].map(Levels.titleFor)).toEqual(['rookie', 'regular', 'committed', 'legend'])
    expect([4, 5, 30, 50].map(Levels.ringFor)).toEqual([null, 'bronze', 'silver', 'gold'])
    expect([59, 70].map(Levels.starsFor)).toEqual([0, 2])
  })
  it('flame colours follow best streak', () => {
    expect(Levels.flamesFor(11)).toEqual(['orange'])
    expect(Levels.flamesFor(26)).toEqual(['orange', 'blue', 'violet'])
  })
})
