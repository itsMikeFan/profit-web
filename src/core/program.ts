import { addDays, addWeeks, daysBetween, localDate, weekday, type IsoDate } from './dates'

/** Pure program maths, a port of Android core/Program.kt. */
export const Program = {
  /** The "gym day": before [dayStartHour] (default 04:00) still counts as the previous date. */
  gymDate(now: Date, dayStartHour = 4): IsoDate {
    const d = localDate(now)
    return now.getHours() < dayStartHour ? addDays(d, -1) : d
  },

  /** 1-based week since the plan started. Keeps counting past the plan length. */
  weekNumber(start: IsoDate, today: IsoDate): number {
    return Math.max(1, Math.floor(daysBetween(start, today) / 7) + 1)
  },

  /** Position of [week] inside the repeating block: with 12 weeks, week 13 is block week 1 again. */
  blockWeek: (week: number, weeks: number) => (weeks < 1 ? week : ((week - 1) % weeks) + 1),

  /** Which run through the block [week] is in, from 1. */
  round: (week: number, weeks: number) => (weeks < 1 ? 1 : Math.floor((week - 1) / weeks) + 1),

  /** Monday of the week containing [date]. */
  weekStart: (date: IsoDate) => addDays(date, 1 - weekday(date)),

  /** The first scheduled day on or after [today] (within a week) and its date. */
  nextScheduled<T>(days: T[], today: IsoDate, wd: (t: T) => number): [T, IsoDate] | null {
    for (let offset = 0; offset <= 6; offset++) {
      const date = addDays(today, offset)
      const day = days.find((d) => wd(d) === weekday(date))
      if (day !== undefined) return [day, date]
    }
    return null
  },

  /** Plan days of the current program week whose date is behind [today] with no session yet, oldest first. */
  missed<T>(days: T[], start: IsoDate, today: IsoDate, wd: (t: T) => number, done: (t: T) => boolean): [T, IsoDate][] {
    const from = addWeeks(start, Program.weekNumber(start, today) - 1)
    const out: [T, IsoDate][] = []
    for (let offset = 0; offset < Math.max(0, daysBetween(from, today)); offset++) {
      const date = addDays(from, offset)
      days.filter((d) => wd(d) === weekday(date) && !done(d)).forEach((d) => out.push([d, date]))
    }
    return out
  },

  /** Deload weeks show half the sets, rounded up. */
  setsForWeek: (sets: number, setFactor: number) => Math.max(1, Math.ceil(sets * setFactor)),
}

export interface WeekRuleLike { weekFrom: number; weekTo: number; type: string }

/** The rule for program [week], repeating the block; "learn" weeks act as normal after the first round. */
export function forWeek<R extends WeekRuleLike>(rules: R[], week: number): R | null {
  if (rules.length === 0) return null
  const length = Math.max(...rules.map((r) => r.weekTo))
  const w = Program.blockWeek(week, length)
  const rule = rules.find((r) => w >= r.weekFrom && w <= r.weekTo) ?? null
  return rule && week > length && rule.type === 'learn' ? null : rule
}
