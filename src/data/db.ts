import Dexie, { type Table } from 'dexie'
import type { IsoDate } from '../core/dates'

// Tables and columns copy the Android Room schema (version 2) one for one, so backups move between the apps.
// Ids are UUIDs, or "builtin:<key>" for seed rows. Weights are kg, dates ISO strings, timestamps epoch ms.

interface Stamped { id: string; createdAt: number; updatedAt: number }

export interface Exercise extends Stamped {
  name: string; primaryMuscles: string[]; secondaryMuscles: string[]; equipment: string; category: string
  instructions: string[]; images: string[]; incrementKg: number; isUnilateral: boolean; isBodyweight: boolean
  source: string; datasetId: string | null
}
export interface Plan extends Stamped {
  name: string; weeks: number; startDate: IsoDate; isActive: boolean; isBuiltin: boolean; sourcePlanId: string | null; warmupNote: string | null
}
export interface PlanDay extends Stamped { planId: string; name: string; position: number; weekday: number }
export interface PlannedExercise extends Stamped {
  dayId: string; exerciseId: string; position: number; sets: number; repMin: number; repMax: number; rirMin: number; rirMax: number
  restMinSec: number; restMaxSec: number; supersetGroup: string | null; alternatives: string[]; note: string | null
}
export interface WeekRule extends Stamped {
  planId: string; weekFrom: number; weekTo: number; type: string; setFactor: number; rirOverride: string | null; message: string | null
}
export interface WorkoutSession extends Stamped {
  date: IsoDate; sequence: number; startedAt: number; finishedAt: number | null; planId: string | null; dayId: string | null
  weekNumber: number | null; notes: string | null; rating: number | null
}
export interface SessionExercise extends Stamped { sessionId: string; exerciseId: string; position: number; plannedExerciseId: string | null; loading: string | null }
export interface SetEntry extends Stamped {
  sessionExerciseId: string; exerciseId: string; date: IsoDate; setIndex: number
  /** normal, warmup, drop, failure */
  type: string; weightKg: number; reps: number; rir: number | null; restSeconds: number | null; loading: string | null; loggedAt: number
}
export interface DailyTarget extends Stamped { effectiveFrom: IsoDate; kcal: number; protein: number; carbs: number; fat: number; dayType: string }
export interface BodyWeight extends Stamped { date: IsoDate; kg: number }
export interface Food extends Stamped {
  name: string; brand: string | null; kcal100: number; protein100: number; carbs100: number; fat100: number
  fibre100: number | null; sugar100: number | null; satFat100: number | null; salt100: number | null; densityGPerMl: number | null
  barcode: string | null; source: string; isFavourite: boolean
}
export interface FoodUnit extends Stamped { foodId: string; label: string; grams: number }
export interface Recipe extends Stamped {
  name: string; servings: number; cookedWeightG: number | null; cuisine: string | null; steps: string[]; flavourTips: string[]
  prepMinutes: number | null; photoUri: string | null; notes: string | null; source: string; isFavourite: boolean
}
export interface RecipeIngredient extends Stamped { recipeId: string; foodId: string | null; subRecipeId: string | null; grams: number; position: number }
export interface Meal extends Stamped { name: string; slotHint: string | null }
/** Exactly one of foodId / recipeId. unit is "g", "serving" or a FoodUnit label. */
export interface MealItem extends Stamped { mealId: string; foodId: string | null; recipeId: string | null; amount: number; unit: string; position: number }
/** What was eaten. Macros are a snapshot at log time, so editing a food later does not change past days. */
export interface FoodLogEntry extends Stamped {
  date: IsoDate; slot: string; foodId: string | null; recipeId: string | null; label: string; grams: number | null; servings: number | null
  kcal: number; protein: number; carbs: number; fat: number; loggedAt: number
}
/** Tables the web app does not edit yet (food, photos, reminders) still round-trip through backups. */
export type Row = { id: string } & Record<string, unknown>

export class ProFitDb extends Dexie {
  Exercise!: Table<Exercise, string>
  Plan!: Table<Plan, string>
  PlanDay!: Table<PlanDay, string>
  PlannedExercise!: Table<PlannedExercise, string>
  WeekRule!: Table<WeekRule, string>
  WorkoutSession!: Table<WorkoutSession, string>
  SessionExercise!: Table<SessionExercise, string>
  SetEntry!: Table<SetEntry, string>
  ExercisePhoto!: Table<Row, string>
  Food!: Table<Food, string>
  FoodUnit!: Table<FoodUnit, string>
  Recipe!: Table<Recipe, string>
  RecipeIngredient!: Table<RecipeIngredient, string>
  Meal!: Table<Meal, string>
  MealItem!: Table<MealItem, string>
  FoodLogEntry!: Table<FoodLogEntry, string>
  DailyTarget!: Table<DailyTarget, string>
  BodyWeight!: Table<BodyWeight, string>
  BodyMeasure!: Table<Row, string>
  Reminder!: Table<Row, string>

  constructor(name = 'profit') {
    super(name)
    // Keep this number equal to the Android Room version: Android refuses backups from a newer schema.
    this.version(2).stores({
      Exercise: 'id, name, source',
      Plan: 'id',
      PlanDay: 'id, planId',
      PlannedExercise: 'id, dayId, exerciseId',
      WeekRule: 'id, planId',
      WorkoutSession: 'id, &[date+sequence], date, dayId',
      SessionExercise: 'id, sessionId, exerciseId',
      SetEntry: 'id, sessionExerciseId, [exerciseId+date]',
      ExercisePhoto: 'id, exerciseId',
      Food: 'id, barcode, name',
      FoodUnit: 'id, foodId',
      Recipe: 'id',
      RecipeIngredient: 'id, recipeId',
      Meal: 'id',
      MealItem: 'id, mealId',
      FoodLogEntry: 'id, date',
      DailyTarget: 'id, effectiveFrom',
      BodyWeight: 'id, &date',
      BodyMeasure: 'id, date',
      Reminder: 'id',
    })
  }
}

export const SCHEMA_VERSION = 2
export let db = new ProFitDb()
/** Tests swap in a fresh database. */
export const useDb = (next: ProFitDb) => { db = next }

export const uuid = () => crypto.randomUUID()
export const stamp = () => { const now = Date.now(); return { createdAt: now, updatedAt: now } }
