import { addDays, addWeeks, daysBetween, type IsoDate } from './dates'
import { Program } from './program'

/** Body-weight maths, a port of the parts of Android core/Body.kt the web app uses. Points sorted by date. */
export type Point = [IsoDate, number]

export const Body = {
  /** Weight on [date]: last weigh-in on or before it, else the first one after; null with none. */
  weightOn: (points: Point[], date: IsoDate): number | null =>
    ([...points].reverse().find(([d]) => d <= date) ?? points[0])?.[1] ?? null,

  /** Trailing [days]-day average, one point per logged day. */
  movingAverage: (points: Point[], days = 7): Point[] =>
    points.map(([date]) => {
      const w = points.filter(([d]) => d <= date && d > addDays(date, -days)).map(([, kg]) => kg)
      return [date, w.reduce((a, b) => a + b, 0) / w.length]
    }),
}

/** Target gain band of a bulk, kg per week (Android Body.GAIN_MIN/MAX). */
const GAIN_MIN = 0.35, GAIN_MAX = 0.5

export type Advice = { kind: 'NotEnoughData' } | { kind: 'OnTrack' | 'AddKcal' | 'RemoveKcal'; gainPerWeek: number }

export const BodyPlan = {
  /** Target band (low, high) on [date] for a bulk that started at [startKg] on [start]. */
  band: (start: IsoDate, startKg: number, date: IsoDate): [number, number] => {
    const weeks = daysBetween(start, date) / 7
    return [startKg + GAIN_MIN * weeks, startKg + GAIN_MAX * weeks]
  },

  /**
   * Compares the last two complete weeks (Mon–Sun) before [today] with the week before each.
   * Under +0.25 kg/week twice → add kcal; over +0.6 twice → remove, except early in the bulk (water and glycogen).
   */
  checkIn(weights: Point[], today: IsoDate, bulkStart: IsoDate): Advice {
    const thisMonday = Program.weekStart(today)
    const avg: number[] = []
    for (const back of [1, 2, 3]) {
      const from = addWeeks(thisMonday, -back), to = addWeeks(from, 1)
      const w = weights.filter(([d]) => d >= from && d < to).map(([, kg]) => kg)
      if (w.length === 0) return { kind: 'NotEnoughData' }
      avg.push(w.reduce((a, b) => a + b, 0) / w.length)
    }
    const gainLast = avg[0] - avg[1], gainBefore = avg[1] - avg[2]
    const earlyBulk = Math.trunc(daysBetween(Program.weekStart(bulkStart), addWeeks(thisMonday, -2)) / 7) < 2
    if (gainLast < 0.25 && gainBefore < 0.25) return { kind: 'AddKcal', gainPerWeek: gainLast }
    if (gainLast > 0.6 && gainBefore > 0.6 && !earlyBulk) return { kind: 'RemoveKcal', gainPerWeek: gainLast }
    return { kind: 'OnTrack', gainPerWeek: gainLast }
  },
}
