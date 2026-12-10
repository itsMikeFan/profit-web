import { Workout, type SetValues } from './workout'

/** A port of Android core/Progression.kt (double progression). */
export interface PastSession { sets: SetValues[] }
export type Kind = 'NoHistory' | 'Increase' | 'Beat' | 'Deload' | 'Learn'
export interface Suggestion { weightKg: number | null; kind: Kind; repsToBeat: number[]; stalled: boolean }

export const Progression = {
  /** history newest first, deload sessions removed; weekType "learn" | "normal" | "deload" | "addVolume". */
  suggest(history: PastSession[], repMax: number, incrementKg: number, weekType: string | null): Suggestion {
    const last = history.find((s) => s.sets.length > 0)
    if (!last) return { weightKg: null, kind: 'NoHistory', repsToBeat: [], stalled: false }
    const top = Math.max(...last.sets.map((s) => s.weightKg))
    const atTop = last.sets.filter((s) => s.weightKg === top).map((s) => s.reps)
    if (weekType === 'deload') return { weightKg: top, kind: 'Deload', repsToBeat: [], stalled: false }
    if (weekType === 'learn') return { weightKg: top, kind: 'Learn', repsToBeat: atTop, stalled: false }
    if (last.sets.every((s) => s.reps >= repMax))
      return { weightKg: Workout.step(top, incrementKg, 1), kind: 'Increase', repsToBeat: [], stalled: Progression.stalled(history) }
    return { weightKg: top, kind: 'Beat', repsToBeat: atTop, stalled: Progression.stalled(history) }
  },

  /** The best set (by e1RM, then reps) has not improved over the last 3 sessions. */
  stalled(history: PastSession[]): boolean {
    const bests = history.filter((s) => s.sets.length > 0).slice(0, 4)
      .map((s) => [Math.max(...s.sets.map((x) => Workout.e1rm(x.weightKg, x.reps))), Math.max(...s.sets.map((x) => x.reps))] as const)
    if (bests.length < 4) return false
    const [baseE, baseReps] = bests[3]
    return !bests.slice(0, 3).some(([e, reps]) => e > baseE + 1e-9 || (e >= baseE - 1e-9 && reps > baseReps))
  },
}
