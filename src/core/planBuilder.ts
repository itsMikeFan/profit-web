/** The onboarding quiz, templates and plan building. A port of Android core/Templates.kt and core/PlanBuilder.kt. */
export interface Pattern { muscles: Record<string, number>; fallback: string | null; candidates: string[] }
export interface ExerciseTag { needs: string[]; avoidIf: string[]; technical: boolean }
type DoseArr = [number, number, number, number] // repMin, repMax, rirMin, rirMax
export interface Role { beginner: DoseArr; intermediate: DoseArr; rest: [number, number] }
export interface RuleDraft { weekFrom: number; weekTo: number; type: string; setFactor: number; rirOverride: string | null; message: string | null }
export interface Slot {
  pattern: string; role: string; sets: number; prefer?: string | null
  reps?: [number, number]; rir?: [number, number]; rest?: [number, number]
  superset?: string | null; note?: string | null; alts?: string[] | null
}
export interface Template { key: string; version: number; name: string; level: string; weeks: number; warmup: string | null; days: { name: string; slots: Slot[] }[] }
/** seed/templates.json as is. */
export interface Library { patterns: Record<string, Pattern>; tags: Record<string, ExerciseTag>; roles: Record<string, Role>; blocks: Record<string, RuleDraft[]>; templates: Template[] }

export type Goal = 'Muscle' | 'FatLoss' | 'Strength' | 'Fitness'
/** activity: 0 mostly sitting, 1 on my feet a lot, 2 physical job. */
export interface About { male: boolean; age: number; heightCm: number; weightKg: number; activity: number }
/** experience: 0 under 6 months, 1 six months to 2 years, 2 over 2 years. */
export interface Answers { goal: Goal; days: number; weekdays: number[]; experience: number; equipment: string[]; injuries: string[]; about: About | null }

export const Quiz = {
  FULL_GYM: ['barbell', 'rack', 'bench', 'dumbbells', 'ez_bar', 'cable', 'machines', 'smith', 'pullup_bar', 'dip_station', 'kettlebell'],
  HOME_GYM: ['barbell', 'rack', 'bench', 'dumbbells', 'ez_bar', 'pullup_bar'],
  DUMBBELLS: ['dumbbells', 'bench'],
  INJURIES: ['shoulder', 'elbow', 'wrist', 'lower_back', 'knee', 'hip'],
  defaultWeekdays: (days: number): number[] =>
    ({ 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6] } as Record<number, number[]>)[days]
    ?? Array.from({ length: Math.min(7, Math.max(1, days)) }, (_, i) => i + 1),
  level: (experience: number) => (experience === 0 ? 'beginner' : 'intermediate'),
  /** Beginners train at most 4 days. */
  trainingDays: (days: number, experience: number) => (experience === 0 ? clamp(days, 2, 4) : clamp(days, 2, 6)),
  templateKey(days: number, experience: number): string {
    switch (Quiz.trainingDays(days, experience)) {
      case 2: return 'fb2'
      case 3: return experience === 0 ? 'fb3_b' : 'fb3_i'
      case 4: return experience === 0 ? 'ul4_b' : 'ul4_i'
      case 5: return 'ulppl5'
      default: return 'ppl6'
    }
  },
}

export const defaultAnswers = (): Answers =>
  ({ goal: 'Muscle', days: 3, weekdays: Quiz.defaultWeekdays(3), experience: 0, equipment: [...Quiz.FULL_GYM], injuries: [], about: null })

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export interface DraftSlot {
  exercise: string; pattern: string; sets: number; repMin: number; repMax: number; rirMin: number; rirMax: number
  restMinSec: number; restMaxSec: number; superset: string | null; note: string | null; alternatives: string[]
}
export interface DraftDay { name: string; weekday: number; slots: DraftSlot[] }
export interface PlanDraft { template: Template; days: DraftDay[]; rules: RuleDraft[]; leftOut: { day: string; pattern: string }[]; weeklySets: Record<string, number> }

export const PlanBuilder = {
  build(lib: Library, a: Answers): PlanDraft {
    const key = Quiz.templateKey(a.days, a.experience)
    const template = lib.templates.find((t) => t.key === key)!
    if (a.weekdays.length !== template.days.length) throw new Error(`${key} needs ${template.days.length} weekdays, got ${a.weekdays.length}`)
    const level = Quiz.level(a.experience)
    const leftOut: PlanDraft['leftOut'] = []
    const weekdays = [...a.weekdays].sort((x, y) => x - y)
    const allowed = (k: string) => {
      const tag = lib.tags[k]
      return !!tag && tag.needs.every((n) => a.equipment.includes(n)) && !tag.avoidIf.some((j) => a.injuries.includes(j)) && !(level === 'beginner' && tag.technical)
    }

    const days = template.days.map((day, i) => {
      const used = new Set<string>()
      const eligible = (pattern: string, prefer: string | null | undefined) =>
        [...new Set([...(prefer ? [prefer] : []), ...lib.patterns[pattern].candidates])].filter((k) => !used.has(k) && allowed(k))
      const slots: DraftSlot[] = []
      for (const slot of day.slots) {
        let pattern = slot.pattern
        let picks = eligible(pattern, slot.prefer)
        const fb = lib.patterns[pattern].fallback
        if (picks.length === 0 && fb) { pattern = fb; picks = eligible(fb, null) }
        if (picks.length === 0) { leftOut.push({ day: day.name, pattern: slot.pattern }); continue }
        const pick = picks[0]
        used.add(pick)
        const alternatives = pick === slot.prefer && slot.alts ? slot.alts.filter((x) => x !== pick && allowed(x)) : picks.slice(1, 3)
        slots.push(draftSlot(lib, slot, pattern, pick, alternatives, level, a.goal))
      }
      return { name: day.name, weekday: weekdays[i], slots }
    })

    // Add-volume prompts are for people with 2+ years of training.
    const rules = lib.blocks[String(template.weeks)].map((r) => (r.type === 'addVolume' && a.experience < 2 ? { ...r, type: 'normal', message: null } : r))
    return { template, days, rules, leftOut, weeklySets: PlanBuilder.weeklySets(lib, days.flatMap((d) => d.slots).map((s) => [s.pattern, s.sets])) }
  },

  weeklySets(lib: Library, slots: [string, number][]): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [pattern, sets] of slots)
      for (const [m, credit] of Object.entries(lib.patterns[pattern].muscles)) out[m] = (out[m] ?? 0) + sets * credit
    return out
  },
}

function draftSlot(lib: Library, slot: Slot, pattern: string, pick: string, alternatives: string[], level: string, goal: Goal): DraftSlot {
  const role = lib.roles[slot.role]
  const dose = level === 'beginner' ? role.beginner : role.intermediate
  const s: DraftSlot = {
    exercise: pick, pattern, sets: slot.sets,
    repMin: slot.reps?.[0] ?? dose[0], repMax: slot.reps?.[1] ?? dose[1],
    rirMin: slot.rir?.[0] ?? dose[2], rirMax: slot.rir?.[1] ?? dose[3],
    restMinSec: slot.rest?.[0] ?? role.rest[0], restMaxSec: slot.rest?.[1] ?? role.rest[1],
    superset: slot.superset ?? null, note: slot.note ?? null, alternatives,
  }
  if (goal === 'Strength' && slot.role === 'main') {
    Object.assign(s, level === 'beginner' ? { repMin: 6, repMax: 8 } : { repMin: 4, repMax: 6 }, { rirMin: 2, rirMax: 2, restMinSec: 180, restMaxSec: 240 })
  }
  if (goal === 'Fitness' && (slot.role === 'isolation' || slot.role === 'small')) Object.assign(s, { sets: Math.max(2, s.sets - 1), restMinSec: 60, restMaxSec: 90 })
  return s
}

export interface Macros { kcal: number; protein: number; carbs: number; fat: number }

/** Calorie and macro targets (Mifflin-St Jeor, standard activity factors). */
export const Targets = {
  maintenance(a: About, trainingDays: number): number {
    const resting = 10 * a.weightKg + 6.25 * a.heightCm - 5 * a.age + (a.male ? 5 : -161)
    const factor = a.activity === 0 ? (trainingDays <= 3 ? 1.375 : 1.55) : a.activity === 1 ? (trainingDays >= 5 ? 1.725 : 1.55) : 1.725
    return resting * factor
  },
  calc(a: About, goal: Goal, trainingDays: number): Macros {
    const change = { Muscle: 1.1, FatLoss: 0.8, Strength: 1.05, Fitness: 1.0 }[goal]
    const kcal = Math.round((Targets.maintenance(a, trainingDays) * change) / 50) * 50
    const protein = Math.round(a.weightKg * (goal === 'FatLoss' ? 2.2 : 1.8))
    const fat = Math.round(Math.max((kcal * 0.25) / 9, a.weightKg * 0.6))
    const carbs = Math.round(Math.max(0, (kcal - protein * 4 - fat * 9) / 4))
    return { kcal, protein, carbs, fat }
  },
}
