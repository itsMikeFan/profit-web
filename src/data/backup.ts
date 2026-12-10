import { db, SCHEMA_VERSION } from './db'

/** The Android "profit-backup" file (data/Backup.kt): every table, rows as SQLite stores them, plus app settings. */
export const FORMAT = 'profit-backup'

/** Android's order, parents first; FoodFts is never included. */
export const TABLES = [
  'Exercise', 'Plan', 'PlanDay', 'PlannedExercise', 'WeekRule',
  'WorkoutSession', 'SessionExercise', 'SetEntry', 'ExercisePhoto',
  'Food', 'FoodUnit', 'Recipe', 'RecipeIngredient', 'Meal', 'MealItem',
  'FoodLogEntry', 'DailyTarget', 'BodyWeight', 'BodyMeasure', 'Reminder',
] as const
type TableName = (typeof TABLES)[number]

// Room keeps lists as JSON text and booleans as 0/1; the app uses arrays and booleans.
const LISTS: Partial<Record<TableName, string[]>> = {
  Exercise: ['primaryMuscles', 'secondaryMuscles', 'instructions', 'images'],
  PlannedExercise: ['alternatives'],
  Recipe: ['steps', 'flavourTips'],
  Reminder: ['daysOfWeek'],
}
const BOOLS: Partial<Record<TableName, string[]>> = {
  Exercise: ['isUnilateral', 'isBodyweight'],
  Plan: ['isActive', 'isBuiltin'],
  ExercisePhoto: ['isPrimary', 'isUser'],
  Food: ['isFavourite'],
  Recipe: ['isFavourite'],
  Reminder: ['enabled'],
}
/** Unique keys besides the id: on a merge, a clashing incoming row keeps the local one (Android's INSERT OR IGNORE). */
const UNIQUE: Partial<Record<TableName, string[]>> = { WorkoutSession: ['date', 'sequence'], BodyWeight: ['date'] }

type Json = Record<string, unknown>

export const toBackupRow = (t: TableName, row: Json): Json => {
  const out: Json = { ...row }
  LISTS[t]?.forEach((c) => { if (Array.isArray(out[c])) out[c] = JSON.stringify(out[c]) })
  BOOLS[t]?.forEach((c) => { if (typeof out[c] === 'boolean') out[c] = out[c] ? 1 : 0 })
  return out
}

export const fromBackupRow = (t: TableName, row: Json): Json => {
  const out: Json = { ...row }
  LISTS[t]?.forEach((c) => { if (typeof out[c] === 'string') out[c] = JSON.parse(out[c] as string) })
  BOOLS[t]?.forEach((c) => { if (typeof out[c] === 'number') out[c] = out[c] !== 0 })
  return out
}

export async function exportBackup(settings: Json): Promise<Json> {
  const tables: Json = {}
  await db.transaction('r', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) tables[t] = (await db.table(t).toArray()).map((r) => toBackupRow(t, r))
  })
  return { format: FORMAT, schema: SCHEMA_VERSION, exportedAt: Date.now(), tables, settings }
}

/** Validates a backup and returns rows per table, so the user sees counts before applying. Throws with a reason. */
export function summary(json: unknown): Record<TableName, number> {
  const j = json as Json | null
  if (!j || j.format !== FORMAT) throw new Error('Not a ProFit backup')
  const schema = typeof j.schema === 'number' ? j.schema : -1
  if (schema < 1 || schema > SCHEMA_VERSION) throw new Error(`Backup is from a newer app version (schema ${schema})`)
  const tables = j.tables as Json | undefined
  if (!tables || typeof tables !== 'object') throw new Error('Backup has no tables')
  const out = {} as Record<TableName, number>
  for (const t of TABLES) {
    const rows = tables[t]
    if (rows == null) { out[t] = 0; continue }
    if (!Array.isArray(rows)) throw new Error(`${t} is not a list`)
    rows.forEach((r, i) => { if (!r || typeof r !== 'object' || typeof (r as Json).id !== 'string' || !(r as Json).id) throw new Error(`${t} row ${i + 1} has no id`) })
    out[t] = rows.length
  }
  return out
}

/** Applies a backup that passed [summary]. All or nothing: one transaction. */
export async function importBackup(json: Json, replace: boolean) {
  const tables = json.tables as Record<string, Json[]>
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    if (replace) for (const t of TABLES) await db.table(t).clear()
    for (const t of TABLES) {
      const table = db.table(t)
      const unique = UNIQUE[t]
      for (const raw of tables[t] ?? []) {
        const row = fromBackupRow(t, raw)
        const local = await table.get(row.id as string)
        if (local) { await table.put({ ...local, ...row }); continue }
        if (unique) {
          const clash = unique.length === 1
            ? await table.where(unique[0]).equals(row[unique[0]] as string).first()
            : await table.where(`[${unique.join('+')}]`).equals(unique.map((c) => row[c]) as never).first()
          if (clash) continue
        }
        await table.add(row)
      }
    }
  })
}
