/** Pure set-logging maths, a port of Android core/Workout.kt. */
export interface SetValues { weightKg: number; reps: number }

const r2 = (v: number) => Math.round(v * 100) / 100

export const Workout = {
  /** Epley estimated one-rep max. */
  e1rm: (weightKg: number, reps: number) => (reps <= 0 ? 0 : weightKg * (1 + reps / 30)),

  /** Pre-fill: the set above in this session, else last time's set at this position, else last time's first, else empty. */
  prefill: (index: number, previousRow: SetValues | null, lastTime: SetValues[], repMin: number | null): SetValues =>
    previousRow ?? lastTime[index] ?? lastTime[0] ?? { weightKg: 0, reps: repMin ?? 8 },

  /** One stepper press, never below zero. */
  step: (value: number, increment: number, direction: number) => Math.max(0, r2(value + direction * increment)),

  /** Load moved: for bodyweight exercises weightKg is the added weight. */
  load: (weightKg: number, bodyweightKg: number | null) => r2(weightKg + (bodyweightKg ?? 0)),

  formatSet(weightKg: number, reps: number, bodyweight: boolean, bodyweightKg: number | null): string {
    if (!bodyweight) return `${Workout.formatKg(weightKg)} × ${reps}`
    const bw = weightKg === 0 ? 'BW' : `BW+${Workout.formatKg(weightKg)}`
    return bodyweightKg == null ? `${bw} × ${reps}` : `${Workout.formatKg(Workout.load(weightKg, bodyweightKg))} (${bw}) × ${reps}`
  },

  /** Working-set volume (kg x reps); warm-ups do not count. */
  volume: (sets: [string, SetValues][]) => sets.filter(([t]) => t !== 'warmup').reduce((a, [, v]) => a + v.weightKg * v.reps, 0),

  /** Weekly sets per muscle: a set counts 1 for each primary muscle and 0.5 for each secondary one. */
  setsPerMuscle(rows: [string[], string[]][]): Map<string, number> {
    const out = new Map<string, number>()
    for (const [primary, secondary] of rows) {
      primary.forEach((m) => out.set(m, (out.get(m) ?? 0) + 1))
      secondary.forEach((m) => out.set(m, (out.get(m) ?? 0) + 0.5))
    }
    return out
  },

  /** "80", "82.5", "1.25". */
  formatKg: (kg: number) => String(r2(kg)),

  /** "1:05" for 65 seconds. */
  formatSeconds: (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
}
