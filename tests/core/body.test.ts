import { describe, expect, it } from 'vitest'
import { Body, BodyPlan } from '../../src/core/body'
import { addDays, addWeeks } from '../../src/core/dates'

// Twin of Android BodyTest.kt.
const monday = '2026-11-30'
/** One weigh-in on the Wednesday of each of the weeks before [monday], oldest first. */
const weeks = (...kg: number[]) => kg.map((w, i) => [addDays(addWeeks(monday, -(kg.length - i)), 2), w] as [string, number])

describe('Body', () => {
  it('moving average uses the trailing week', () => {
    const ma = Body.movingAverage([[monday, 70], [addDays(monday, 3), 71], [addDays(monday, 8), 72]])
    expect(ma[1][1]).toBeCloseTo(70.5, 9)
    expect(ma[2][1]).toBeCloseTo(71.5, 9)
  })
  it('band grows per week', () => {
    const [lo, hi] = BodyPlan.band(monday, 69, addWeeks(monday, 2))
    expect(lo).toBeCloseTo(69.7, 9)
    expect(hi).toBeCloseTo(70, 9)
  })
  it('slow gain twice adds kcal', () => expect(BodyPlan.checkIn(weeks(69, 69.1, 69.2), monday, addWeeks(monday, -10)).kind).toBe('AddKcal'))
  it('fast gain twice removes kcal after week two', () => {
    expect(BodyPlan.checkIn(weeks(69, 69.7, 70.4), monday, addWeeks(monday, -10)).kind).toBe('RemoveKcal')
    expect(BodyPlan.checkIn(weeks(69, 69.7, 70.4), monday, addWeeks(monday, -3)).kind).toBe('OnTrack')
  })
  it('on track and missing weeks', () => {
    expect(BodyPlan.checkIn(weeks(69, 69.4, 69.8), monday, addWeeks(monday, -10)).kind).toBe('OnTrack')
    expect(BodyPlan.checkIn(weeks(69, 69.4), monday, monday).kind).toBe('NotEnoughData')
  })
})
