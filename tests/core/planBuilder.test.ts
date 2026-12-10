// Twin of Android PlanBuilderTest.kt, run against the synced seed files.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PlanBuilder, Quiz, Targets, type Answers, type Goal, type Library } from '../../src/core/planBuilder'
import { Body } from '../../src/core/body'

const lib: Library = JSON.parse(readFileSync('public/seed/templates.json', 'utf8'))
const program = JSON.parse(readFileSync('public/seed/program.json', 'utf8'))
const answers = (days: number, experience: number, equipment = Quiz.FULL_GYM, injuries: string[] = [], goal: Goal = 'Muscle'): Answers =>
  ({ goal, days, weekdays: Quiz.defaultWeekdays(Quiz.trainingDays(days, experience)), experience, equipment, injuries, about: null })
const allCombos = () => [2, 3, 4, 5, 6].flatMap((d) => [0, 1, 2].flatMap((e) => [Quiz.FULL_GYM, Quiz.HOME_GYM, Quiz.DUMBBELLS].map((q) => answers(d, e, q))))
const inRange = (v: number, [lo, hi]: number[]) => v >= lo && v <= hi

describe('PlanBuilder', () => {
  it('every template meets the evidence rules', () => {
    for (const t of lib.templates) {
      const v = PlanBuilder.weeklySets(lib, t.days.flatMap((d) => d.slots.map((s) => [s.pattern, s.sets] as [string, number])))
      const beginner = t.level === 'beginner'
      const big = t.key === 'fb2' ? [5, 8] : beginner ? [8, 14] : [10, 20]
      const small = t.key === 'fb2' || beginner ? [4, 12] : [6, 16]
      for (const m of ['chest', 'back', 'quads', 'hamstrings']) {
        expect(inRange(v[m] ?? 0, big), `${t.key} ${m}`).toBe(true)
        expect(t.days.filter((d) => d.slots.some((s) => (lib.patterns[s.pattern].muscles[m] ?? 0) >= 1)).length).toBeGreaterThanOrEqual(2)
      }
      for (const m of ['glutes', 'biceps', 'triceps', 'side_delts']) expect(inRange(v[m] ?? 0, small), `${t.key} ${m}`).toBe(true)
    }
  })
  it('the 4-day intermediate full-gym plan is the built-in plan', () => {
    const draft = PlanBuilder.build(lib, answers(4, 2))
    expect(draft.template.key).toBe('ul4_i')
    expect(draft.leftOut).toEqual([])
    const days = program.plan.days
    expect(draft.days.length).toBe(days.length)
    draft.days.forEach((d, i) => {
      expect([d.name, d.weekday]).toEqual([days[i].name, days[i].weekday])
      expect(d.slots.map((s) => [s.exercise, s.sets, s.repMin, s.repMax, s.rirMin, s.rirMax, s.restMinSec, s.restMaxSec, s.superset, s.note, s.alternatives]))
        .toEqual(days[i].exercises.map((x: any) => [x.exercise, x.sets, x.repMin, x.repMax, x.rirMin, x.rirMax, x.restMinSec, x.restMaxSec, x.superset, x.note, x.alternatives]))
    })
    expect(draft.rules.map((r) => [r.weekFrom, r.weekTo, r.type, r.setFactor]))
      .toEqual(program.plan.weekRules.map((r: any) => [r.weekFrom, r.weekTo, r.type, r.setFactor]))
  })
  it('picks only what the equipment and injuries allow', () => {
    for (const a of allCombos()) {
      for (const day of PlanBuilder.build(lib, a).days) {
        expect(new Set(day.slots.map((s) => s.exercise)).size).toBe(day.slots.length)
        for (const s of day.slots) {
          const tag = lib.tags[s.exercise]
          expect(tag.needs.every((n) => a.equipment.includes(n))).toBe(true)
          if (a.experience === 0) expect(tag.technical).toBe(false)
          s.alternatives.forEach((alt) => expect(lib.tags[alt].needs.every((n) => a.equipment.includes(n))).toBe(true))
        }
      }
    }
    const sore = PlanBuilder.build(lib, answers(3, 0, Quiz.DUMBBELLS, ['knee']))
    expect(sore.template.key).toBe('fb3_b')
    const picked = sore.days.flatMap((d) => d.slots).map((s) => s.exercise)
    expect(picked.some((p) => lib.tags[p].avoidIf.includes('knee'))).toBe(false)
    expect(picked).toContain('goblet_squat')
    expect(sore.leftOut.some((l) => l.pattern === 'knee_extension')).toBe(true)
  })
  it('beginners are capped at four days', () => {
    expect(Quiz.templateKey(6, 0)).toBe('ul4_b')
    expect(PlanBuilder.build(lib, answers(6, 0)).days.length).toBe(4)
    expect(Quiz.templateKey(6, 1)).toBe('ppl6')
  })
  it('goals change the dose', () => {
    const strong = PlanBuilder.build(lib, answers(3, 1, Quiz.FULL_GYM, [], 'Strength')).days[0].slots[0]
    expect([strong.repMin, strong.repMax, strong.rirMin, strong.restMinSec]).toEqual([4, 6, 2, 180])
    const muscle = PlanBuilder.build(lib, answers(3, 1)).days[0]
    const fit = PlanBuilder.build(lib, answers(3, 1, Quiz.FULL_GYM, [], 'Fitness')).days[0]
    const i = muscle.slots.findIndex((s) => s.pattern === 'lateral_raise')
    expect(fit.slots[i].sets).toBe(muscle.slots[i].sets - 1)
    expect(fit.slots[0].sets).toBe(muscle.slots[0].sets)
  })
  it('add-volume weeks only for experienced lifters', () => {
    expect(PlanBuilder.build(lib, answers(4, 2)).rules.some((r) => r.type === 'addVolume')).toBe(true)
    expect(PlanBuilder.build(lib, answers(4, 1)).rules.some((r) => r.type === 'addVolume')).toBe(false)
  })
  it('calorie targets follow the spec example', () => {
    const man = { male: true, age: 25, heightCm: 180, weightKg: 75, activity: 0 }
    expect(Targets.calc(man, 'Muscle', 4)).toEqual({ kcal: 3000, protein: 135, carbs: 428, fat: 83 })
    expect(Targets.calc(man, 'FatLoss', 4)).toMatchObject({ kcal: 2200, protein: 165 })
    expect(Targets.calc({ male: false, age: 40, heightCm: 150, weightKg: 90, activity: 0 }, 'FatLoss', 2).fat).toBe(54)
  })
})

describe('Body', () => {
  const monday = '2026-11-30'
  it('moving average uses the trailing week', () => {
    const ma = Body.movingAverage([[monday, 70], ['2026-12-03', 71], ['2026-12-08', 72]])
    expect(ma[1][1]).toBeCloseTo(70.5, 9)
    expect(ma[2][1]).toBeCloseTo(71.5, 9)
  })
  it('weight on uses the latest weigh-in, else the first', () => {
    const w: [string, number][] = [[monday, 78], ['2026-12-07', 79]]
    expect([Body.weightOn(w, '2026-11-27'), Body.weightOn(w, '2026-12-06'), Body.weightOn(w, '2026-12-30'), Body.weightOn([], monday)]).toEqual([78, 78, 79, null])
  })
})
