import { Program } from '../core/program'
import type { IsoDate } from '../core/dates'
import type { Library, Macros, PlanDraft } from '../core/planBuilder'
import { db, stamp, uuid, type Exercise, type PlannedExercise } from './db'

/** Seed files copied from the Android repo by scripts/sync-seed.mjs. Port of Android data/SeedLoader.kt. */
interface SeedExercise {
  key: string; name: string; datasetId: string | null; primaryMuscles: string[]; secondaryMuscles: string[]; equipment: string
  category: string; instructions: string[]; images: string[]; incrementKg: number; isBodyweight: boolean; isUnilateral: boolean
}
interface SeedSlot {
  exercise: string; replaces?: string; sets: number; repMin: number; repMax: number; rirMin: number; rirMax: number
  restMinSec: number; restMaxSec: number; alternatives: string[]; superset: string | null; note: string | null
}
export interface SeedProgram {
  exercises: SeedExercise[]
  plan: { key: string; name: string; weeks: number; warmup: string | null; days: { name: string; weekday: number; exercises: SeedSlot[] }[]
    weekRules: { weekFrom: number; weekTo: number; type: string; setFactor: number; rirOverride: string | null; message: string | null }[] }
}

const builtin = (key: string) => `builtin:${key}`
export const fetchJson = async <T>(name: string): Promise<T> => {
  const res = await fetch(`${import.meta.env.BASE_URL}seed/${name}`)
  if (!res.ok) throw new Error(`Can't load ${name}`)
  return res.json()
}
let program: Promise<SeedProgram> | null = null
let library: Promise<Library> | null = null
export const loadProgram = () => (program ??= fetchJson<SeedProgram>('program.json'))
export const loadLibrary = () => (library ??= fetchJson<Library>('templates.json'))

const toExercise = (e: SeedExercise): Exercise => ({
  id: builtin(e.key), name: e.name, primaryMuscles: e.primaryMuscles, secondaryMuscles: e.secondaryMuscles, equipment: e.equipment,
  category: e.category, instructions: e.instructions, images: e.images, incrementKg: e.incrementKg, isUnilateral: e.isUnilateral,
  isBodyweight: e.isBodyweight, source: 'builtin', datasetId: e.datasetId ?? null, ...stamp(),
})

/** Inserts new built-in exercises and refreshes the text of existing ones; ids, history and increments stay. */
export async function refreshBuiltinExercises(seed: SeedProgram) {
  const now = Date.now()
  await db.transaction('rw', db.Exercise, async () => {
    for (const e of seed.exercises.map(toExercise)) {
      const old = await db.Exercise.get(e.id)
      if (!old) { await db.Exercise.add(e); continue }
      const next = { ...old, name: e.name, primaryMuscles: e.primaryMuscles, secondaryMuscles: e.secondaryMuscles, equipment: e.equipment, instructions: e.instructions, images: e.images }
      if (JSON.stringify(next) !== JSON.stringify(old)) await db.Exercise.put({ ...next, updatedAt: now })
    }
  })
}

/** The built-in Upper/Lower plan for a fresh install whose owner picks it on the welcome screen. */
export async function seedBuiltinPlan(seed: SeedProgram, today: IsoDate) {
  const p = seed.plan
  const planId = builtin(p.key)
  await db.transaction('rw', [db.Plan, db.PlanDay, db.PlannedExercise, db.WeekRule], async () => {
    if (await db.Plan.count() > 0) return
    await db.Plan.add({ id: planId, name: p.name, weeks: p.weeks, startDate: Program.weekStart(today), isActive: true, isBuiltin: true, sourcePlanId: null, warmupNote: p.warmup ?? null, ...stamp() })
    for (const [i, d] of p.days.entries()) {
      const dayId = `${planId}:day${i}`
      await db.PlanDay.add({ id: dayId, planId, name: d.name, position: i, weekday: d.weekday, ...stamp() })
      await db.PlannedExercise.bulkAdd(d.exercises.map((x, j) => ({
        id: `${dayId}:${j}`, dayId, exerciseId: builtin(x.exercise), position: j, sets: x.sets, repMin: x.repMin, repMax: x.repMax,
        rirMin: x.rirMin, rirMax: x.rirMax, restMinSec: x.restMinSec, restMaxSec: x.restMaxSec, supersetGroup: x.superset ?? null,
        alternatives: x.alternatives.map(builtin), note: x.note ?? null, ...stamp(),
      })))
    }
    await db.WeekRule.bulkAdd(p.weekRules.map((r, i) => ({ id: `${planId}:rule${i}`, planId, ...r, rirOverride: r.rirOverride ?? null, message: r.message ?? null, ...stamp() })))
  })
}

/** Puts exercises a newer seed picked ("replaces") into the built-in plan, only on slots still as seeded. */
export function upgradePlanned(rows: PlannedExercise[], seed: SeedProgram, now: number): PlannedExercise[] {
  const planId = builtin(seed.plan.key)
  const ups = new Map<string, SeedSlot>()
  seed.plan.days.forEach((d, i) => d.exercises.forEach((x, j) => { if (x.replaces) ups.set(`${planId}:day${i}:${j}`, x) }))
  return rows.flatMap((row) => {
    const u = ups.get(row.id)
    if (!u || row.exerciseId !== builtin(u.replaces!) || row.updatedAt !== row.createdAt) return []
    const to = builtin(u.exercise)
    const alternatives = [...new Set([...u.alternatives.map(builtin), ...row.alternatives, builtin(u.replaces!)])].filter((a) => a !== to)
    return [{ ...row, exerciseId: to, alternatives, note: u.note ?? null, updatedAt: now }]
  })
}

export async function upgradeBuiltinPlan(seed: SeedProgram) {
  const rows = await db.PlannedExercise.where('id').startsWith(`${builtin(seed.plan.key)}:`).toArray()
  const changed = upgradePlanned(rows, seed, Date.now())
  if (changed.length) await db.PlannedExercise.bulkPut(changed)
}

/** Saves a quiz plan as the active one; other plans stay, inactive, with their history. */
export async function savePlan(draft: PlanDraft, today: IsoDate): Promise<string> {
  await refreshBuiltinExercises(await loadProgram())
  const t = draft.template
  const planId = uuid()
  await db.transaction('rw', [db.Plan, db.PlanDay, db.PlannedExercise, db.WeekRule], async () => {
    await db.Plan.toCollection().modify({ isActive: false })
    await db.Plan.add({ id: planId, name: t.name, weeks: t.weeks, startDate: Program.weekStart(today), isActive: true, isBuiltin: false, sourcePlanId: `template:${t.key}@${t.version}`, warmupNote: t.warmup, ...stamp() })
    for (const [i, d] of draft.days.entries()) {
      const dayId = uuid()
      await db.PlanDay.add({ id: dayId, planId, name: d.name, position: i, weekday: d.weekday, ...stamp() })
      await db.PlannedExercise.bulkAdd(d.slots.map((s, j) => ({
        id: uuid(), dayId, exerciseId: builtin(s.exercise), position: j, sets: s.sets, repMin: s.repMin, repMax: s.repMax, rirMin: s.rirMin, rirMax: s.rirMax,
        restMinSec: s.restMinSec, restMaxSec: s.restMaxSec, supersetGroup: s.superset, alternatives: s.alternatives.map(builtin), note: s.note, ...stamp(),
      })))
    }
    await db.WeekRule.bulkAdd(draft.rules.map((r) => ({ id: uuid(), planId, ...r, ...stamp() })))
  })
  return planId
}

/** A new calorie target from today (old ones stay as history) and today's body weight. */
export async function saveTargets(m: Macros, weightKg: number | null, today: IsoDate) {
  await db.DailyTarget.add({ id: uuid(), effectiveFrom: today, ...m, dayType: 'all', ...stamp() })
  if (weightKg != null) await logWeight(today, weightKg)
}

export async function logWeight(date: IsoDate, kg: number) {
  const old = await db.BodyWeight.where('date').equals(date).first()
  await db.BodyWeight.put(old ? { ...old, kg, updatedAt: Date.now() } : { id: uuid(), date, kg, ...stamp() })
}
