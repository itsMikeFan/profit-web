import type { IsoDate } from '../core/dates'
import { db, stamp, uuid, type PlannedExercise, type SessionExercise, type SetEntry } from './db'

/** Port of Android data/SessionRepository.kt. */

/** Opens a session for a plan day. One session per date: an existing one gets the day's exercises added. */
export async function startPlanned(planId: string, dayId: string, week: number, date: IsoDate): Promise<string> {
  return db.transaction('rw', [db.WorkoutSession, db.SessionExercise, db.PlannedExercise], async () => {
    const existing = (await db.WorkoutSession.where('date').equals(date).sortBy('sequence')).at(-1)
    let id = existing?.id
    if (!existing) {
      id = uuid()
      await db.WorkoutSession.add({ id, date, sequence: 1, startedAt: Date.now(), finishedAt: null, planId, dayId, weekNumber: week, notes: null, rating: null, ...stamp() })
    } else if (existing.dayId == null) {
      await db.WorkoutSession.update(existing.id, { planId, dayId, weekNumber: week, updatedAt: Date.now() })
    }
    const cards = await db.SessionExercise.where('sessionId').equals(id!).toArray()
    const have = new Set([...cards.map((c) => c.plannedExerciseId), ...cards.map((c) => c.exerciseId)])
    const planned = (await db.PlannedExercise.where('dayId').equals(dayId).sortBy('position')).filter((p) => !have.has(p.id) && !have.has(p.exerciseId))
    await db.SessionExercise.bulkAdd(planned.map((p, i) => ({ id: uuid(), sessionId: id!, exerciseId: p.exerciseId, position: cards.length + i, plannedExerciseId: p.id, loading: null, ...stamp() })))
    return id!
  })
}

/** A second session on a date that already has one ("New session"). */
export async function startEmpty(date: IsoDate): Promise<string> {
  const last = (await db.WorkoutSession.where('date').equals(date).sortBy('sequence')).at(-1)
  const id = uuid()
  await db.WorkoutSession.add({ id, date, sequence: (last?.sequence ?? 0) + 1, startedAt: Date.now(), finishedAt: null, planId: null, dayId: null, weekNumber: null, notes: null, rating: null, ...stamp() })
  return id
}

export async function addExercise(sessionId: string, exerciseId: string) {
  const n = await db.SessionExercise.where('sessionId').equals(sessionId).count()
  await db.SessionExercise.add({ id: uuid(), sessionId, exerciseId, position: n, plannedExerciseId: null, loading: null, ...stamp() })
}

export async function logSet(card: SessionExercise, date: IsoDate, v: { weightKg: number; reps: number; type: string; restSeconds: number | null; loading: string | null }): Promise<SetEntry> {
  return db.transaction('rw', [db.SetEntry, db.WorkoutSession], async () => {
    const sets = await db.SetEntry.where('sessionExerciseId').equals(card.id).toArray()
    const now = Date.now()
    const set: SetEntry = {
      id: uuid(), sessionExerciseId: card.id, exerciseId: card.exerciseId, date, setIndex: Math.max(0, ...sets.map((s) => s.setIndex)) + 1,
      type: v.type, weightKg: v.weightKg, reps: v.reps, rir: null, restSeconds: v.restSeconds, loading: v.loading, loggedAt: now, createdAt: now, updatedAt: now,
    }
    await db.SetEntry.add(set)
    await db.WorkoutSession.update(card.sessionId, { updatedAt: now })
    return set
  })
}

export const updateSet = (s: SetEntry, patch: Partial<SetEntry>) => db.SetEntry.update(s.id, { ...patch, updatedAt: Date.now() })
export const deleteSet = (s: SetEntry) => db.SetEntry.delete(s.id)

/** Swaps a card's exercise (only before its first set). With [planned], the plan day changes too, keeping the old one as an alternative. */
export async function swapExercise(card: SessionExercise, exerciseId: string, planned: PlannedExercise | null) {
  await db.transaction('rw', [db.SessionExercise, db.PlannedExercise], async () => {
    await db.SessionExercise.update(card.id, { exerciseId, loading: null, updatedAt: Date.now() })
    if (planned && planned.exerciseId !== exerciseId) {
      const alternatives = [...new Set([planned.exerciseId, ...planned.alternatives])].filter((a) => a !== exerciseId)
      await db.PlannedExercise.update(planned.id, { exerciseId, alternatives, updatedAt: Date.now() })
    }
  })
}

export const setLoading = (card: SessionExercise, loading: string) => db.SessionExercise.update(card.id, { loading, updatedAt: Date.now() })

export const finish = (sessionId: string, notes: string, rating: number | null) =>
  db.WorkoutSession.update(sessionId, { finishedAt: Date.now(), notes: notes.trim() || null, rating, updatedAt: Date.now() })

/** Deletes a session with its cards and sets (Room did this with cascades). */
export async function deleteSession(sessionId: string) {
  await db.transaction('rw', [db.WorkoutSession, db.SessionExercise, db.SetEntry], async () => {
    const cards = await db.SessionExercise.where('sessionId').equals(sessionId).primaryKeys()
    await db.SetEntry.where('sessionExerciseId').anyOf(cards).delete()
    await db.SessionExercise.where('sessionId').equals(sessionId).delete()
    await db.WorkoutSession.delete(sessionId)
  })
}

/** Past working sets of an exercise before [date] (newest session first), per machine loading. */
export async function pastSets(exerciseId: string, loading: string | null, before: IsoDate): Promise<SetEntry[]> {
  const sets = await db.SetEntry.where('[exerciseId+date]').between([exerciseId, ''], [exerciseId, before], true, false).toArray()
  return sets.filter((s) => s.type !== 'warmup' && (s.loading ?? null) === loading)
    .sort((a, b) => b.date.localeCompare(a.date) || a.setIndex - b.setIndex)
}

/** Undo of a delete: the same row back. */
export const restoreSet = (s: SetEntry) => db.SetEntry.put(s)
