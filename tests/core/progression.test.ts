// Twin of Android ProgressionTest.kt and WorkoutTest.kt.
import { describe, expect, it } from 'vitest'
import { Progression, type PastSession } from '../../src/core/progression'
import { Workout } from '../../src/core/workout'

const s = (...sets: [number, number][]): PastSession => ({ sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })) })
const bw = (...reps: number[]) => s(...reps.map((r) => [0, r] as [number, number]))

describe('Progression', () => {
  it('no history asks to find a weight', () => {
    expect(Progression.suggest([], 8, 2.5, 'normal')).toMatchObject({ kind: 'NoHistory', weightKg: null })
  })
  it('all sets at top of range adds the increment', () => {
    expect(Progression.suggest([s([80, 8], [80, 8], [80, 9])], 8, 2.5, 'normal')).toMatchObject({ kind: 'Increase', weightKg: 82.5 })
  })
  it('otherwise same weight and beat last time', () => {
    expect(Progression.suggest([s([80, 8], [80, 7], [80, 6])], 8, 2.5, 'normal')).toMatchObject({ kind: 'Beat', weightKg: 80, repsToBeat: [8, 7, 6] })
  })
  it('learn and deload weeks keep the weight', () => {
    expect(Progression.suggest([s([80, 8], [80, 8])], 8, 2.5, 'learn')).toMatchObject({ kind: 'Learn', weightKg: 80 })
    expect(Progression.suggest([s([80, 8], [80, 8])], 8, 2.5, 'deload')).toMatchObject({ kind: 'Deload', weightKg: 80 })
  })
  it('stalled after three sessions without improvement', () => {
    const flat = [s([80, 6]), s([80, 6]), s([80, 5]), s([80, 6])]
    expect(Progression.stalled(flat)).toBe(true)
    expect(Progression.stalled([s([80, 7]), s([80, 6]), s([80, 6]), s([80, 6])])).toBe(false)
    expect(Progression.stalled(flat.slice(0, 3))).toBe(false)
  })
  it('bodyweight reps count as improvement', () => {
    expect(Progression.stalled([bw(6, 5), bw(5, 5), bw(5, 4), bw(4, 4)])).toBe(false)
    expect(Progression.stalled([bw(4, 3), bw(4, 4), bw(4, 4), bw(4, 4)])).toBe(true)
  })
})

describe('Workout', () => {
  const last = [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 7 }, { weightKg: 80, reps: 6 }]
  it('prefill prefers the row above, then last time, then rep min', () => {
    expect(Workout.prefill(1, { weightKg: 82.5, reps: 6 }, last, 5)).toEqual({ weightKg: 82.5, reps: 6 })
    expect(Workout.prefill(0, null, last, 5)).toEqual({ weightKg: 80, reps: 8 })
    expect(Workout.prefill(1, null, last, 5)).toEqual({ weightKg: 80, reps: 7 })
    expect(Workout.prefill(5, null, last, 5)).toEqual({ weightKg: 80, reps: 8 })
    expect(Workout.prefill(0, null, [], 5)).toEqual({ weightKg: 0, reps: 5 })
    expect(Workout.prefill(0, null, [], null)).toEqual({ weightKg: 0, reps: 8 })
  })
  it('stepper never goes negative and avoids float drift', () => {
    expect(Workout.step(80, 2.5, 1)).toBe(82.5)
    expect(Workout.step(1, 2.5, -1)).toBe(0)
    let w = 0
    for (let i = 0; i < 10; i++) w = Workout.step(w, 0.1, 1)
    expect(w).toBe(1)
  })
  it('e1rm uses Epley', () => {
    expect(Workout.e1rm(75, 10)).toBeCloseTo(100, 9)
    expect(Workout.e1rm(100, 0)).toBe(0)
  })
  it('formats', () => {
    expect([Workout.formatKg(80), Workout.formatKg(82.5), Workout.formatSeconds(65)]).toEqual(['80', '82.5', '1:05'])
    expect(Workout.formatSet(80, 5, false, 78)).toBe('80 × 5')
    expect(Workout.formatSet(0, 3, true, 78.4)).toBe('78.4 (BW) × 3')
    expect(Workout.formatSet(5, 3, true, 78.4)).toBe('83.4 (BW+5) × 3')
    expect(Workout.formatSet(0, 3, true, null)).toBe('BW × 3')
    expect(Workout.load(5, 78.45)).toBe(83.45)
  })
})
