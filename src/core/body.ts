import { addDays, type IsoDate } from './dates'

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
