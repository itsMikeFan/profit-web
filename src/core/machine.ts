/** Pin- or plate-loaded machines, a port of Android data/MachineLoading.kt. Their kg don't compare, so history is per loading. */
export const PIN = 'pin'
export const PLATE = 'plate'

const PLATE_FIRST = new Set(
  ['chest_supported_row', 'leg_press', 'hack_squat', 'high_row_machine', 'low_row_machine', 'machine_lat_pulldown',
    'pendulum_squat', 'belt_squat', 'v_squat', 'leg_press_calf_raise', 'shrug_machine'].map((k) => `builtin:${k}`),
)

interface Ex { id: string; equipment: string; isBodyweight: boolean }

/** Smith machines always take plates and bodyweight machines have none. */
export const loadingApplies = (e: Ex) => e.equipment === 'machine' && !e.isBodyweight && !e.id.startsWith('builtin:smith_')
export const defaultLoading = (e: Ex) => (!loadingApplies(e) ? null : PLATE_FIRST.has(e.id) ? PLATE : PIN)
/** A card with no pick uses what was done last time on this machine, else the machine's default. */
export const cardLoading = (e: Ex, lastUsed: string | null) => (!loadingApplies(e) ? null : lastUsed ?? defaultLoading(e))

/** true for barbells, dumbbells and kettlebells, false for machines and cables, null otherwise. */
export const isFreeWeight = (equipment: string): boolean | null =>
  ['barbell', 'dumbbell', 'e-z curl bar', 'kettlebells'].includes(equipment) ? true : ['machine', 'cable'].includes(equipment) ? false : null

export interface Targets { repMin: number; repMax: number; rirMin: number; rirMax: number }

/** Slot targets when [to] is done instead of [from]: only a free weight ↔ machine/cable swap changes them. */
export function targetsFor<T extends Targets>(p: T, from: { equipment: string } | null, to: { equipment: string }): T {
  if (!from) return p
  const wasFree = isFreeWeight(from.equipment), free = isFreeWeight(to.equipment)
  if (wasFree == null || free == null || free === wasFree) return p
  if (free) {
    const lo = Math.max(3, p.repMin - 2)
    return { ...p, repMin: lo, repMax: Math.max(lo, p.repMax - 2), rirMin: Math.max(p.rirMin, 2), rirMax: Math.max(p.rirMax, 3) }
  }
  return { ...p, repMin: p.repMin + 2, repMax: p.repMax + 2, rirMin: Math.min(p.rirMin, 0), rirMax: Math.min(p.rirMax, 1) }
}
