import { forWeek, Program } from '../core/program'
import type { IsoDate } from '../core/dates'
import { db, type Exercise, type Plan, type PlanDay, type PlannedExercise, type WeekRule } from './db'

export interface DayFull { day: PlanDay; slots: { planned: PlannedExercise; exercise: Exercise | undefined }[] }
export interface ActivePlan { plan: Plan; days: DayFull[]; rules: WeekRule[]; exercises: Map<string, Exercise> }

export async function activePlan(): Promise<ActivePlan | null> {
  const plan = (await db.Plan.toArray()).find((p) => p.isActive)
  if (!plan) return null
  const days = await db.PlanDay.where('planId').equals(plan.id).sortBy('position')
  const planned = await db.PlannedExercise.where('dayId').anyOf(days.map((d) => d.id)).toArray()
  const ids = [...new Set(planned.flatMap((p) => [p.exerciseId, ...p.alternatives]))]
  const exercises = new Map((await db.Exercise.bulkGet(ids)).filter(Boolean).map((e) => [e!.id, e!]))
  const rules = await db.WeekRule.where('planId').equals(plan.id).toArray()
  return {
    plan, rules, exercises,
    days: days.map((day) => ({
      day,
      slots: planned.filter((p) => p.dayId === day.id).sort((a, b) => a.position - b.position).map((p) => ({ planned: p, exercise: exercises.get(p.exerciseId) })),
    })),
  }
}

export const weekOf = (plan: Plan, date: IsoDate) => Program.weekNumber(plan.startDate, date)
export const ruleOf = (a: ActivePlan, week: number) => forWeek(a.rules, week)
