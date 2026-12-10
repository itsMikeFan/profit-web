import { useLocation } from 'preact-iso'
import { Program } from '../core/program'
import { weekdayName } from '../core/dates'
import type { Exercise, WeekRule } from '../data/db'
import { activePlan, ruleOf, weekOf, type ActivePlan, type DayFull } from '../data/queries'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'
import { muscleColor } from '../ui/palettes'
import { Card, Icon, Spinner } from '../ui/m3'

/** Port of Android feature/train/TrainScreen.kt and ExerciseImage.kt. */
const DATASET_IMAGES = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/'
export const imageUrl = (path: string) => (path.startsWith('/') || path.includes('://') ? path : DATASET_IMAGES + path)

export function Thumb({ exercise, size = 56 }: { exercise: Exercise; size?: number }) {
  const first = exercise.images[0]
  return <div class="thumb" style={{ width: size, height: size }}>
    {first ? <img src={imageUrl(first)} alt={exercise.name} loading="lazy" /> : <Icon name="fitness_center" />}
  </div>
}

/** "4 × 5–8 @ 2 RIR", with deload weeks halving sets and overriding RIR. */
export function targetText(sets: number, repMin: number, repMax: number, rirMin: number, rirMax: number, rule: WeekRule | null): string {
  const n = rule ? Program.setsForWeek(sets, rule.setFactor) : sets
  const rir = rule?.rirOverride ?? (rirMin === rirMax ? `${rirMin}` : `${rirMin}–${rirMax}`)
  return `${n} × ${repMin}–${repMax} @ ${rir} RIR`
}

export function Train() {
  const a = useLive(activePlan, [])
  if (a === undefined) return <Spinner />
  if (a === null) return <div class="page"><p class="title-m">No workout scheduled this week.</p></div>
  const week = weekOf(a.plan, gymToday.value)
  const blockWeek = Program.blockWeek(week, a.plan.weeks), round = Program.round(week, a.plan.weeks)
  const rule = ruleOf(a, week)
  return <div class="page">
    <div>
      <h2 class="title-l">{a.plan.name}</h2>
      <p class="body-m">{round > 1 ? `Week ${week} · round ${round}, week ${blockWeek} of ${a.plan.weeks}` : `Week ${week} of ${a.plan.weeks}`}</p>
    </div>
    <div class="row gap4">
      {Array.from({ length: a.plan.weeks }, (_, i) => i + 1).map((w) => {
        // The strip shows the current round of the block.
        const deload = ruleOf(a, w)?.type === 'deload'
        const cls = w === blockWeek ? 'wk wk-now' : w < blockWeek ? 'wk wk-done' : 'wk'
        return <span key={w} class={cls}><span class="label-s" style={w !== blockWeek && deload ? { color: 'var(--caution)' } : undefined}>{deload ? 'D' : w}</span></span>
      })}
    </div>
    {rule?.message && <p class="body-m semibold">{rule.message}</p>}
    {a.days.map((d) => <DayCard key={d.day.id} a={a} d={d} rule={rule} />)}
  </div>
}

export function DayCard({ a, d, rule }: { a: ActivePlan; d: DayFull; rule: WeekRule | null }) {
  return <Card>
    <div class="col gap10 pad16">
      <h3 class="title-m">{d.day.name} · {weekdayName(d.day.weekday)}</h3>
      {d.slots.map((slot) => <PlannedRow key={slot.planned.id} a={a} slot={slot} rule={rule} />)}
    </div>
  </Card>
}

function PlannedRow({ a, slot, rule }: { a: ActivePlan; slot: DayFull['slots'][number]; rule: WeekRule | null }) {
  const { route } = useLocation()
  const { planned: p, exercise: e } = slot
  if (!e) return null
  const alts = p.alternatives.map((id) => a.exercises.get(id)?.name).filter(Boolean)
  return <button type="button" class="row-click row" onClick={() => route(`/exercise/${encodeURIComponent(e.id)}`)}>
    {p.supersetGroup && <span class="superset" style={{ height: 56, marginRight: 6 }} />}
    <Thumb exercise={e} />
    <div class="col grow" style={{ paddingLeft: 12 }}>
      <div class="row">
        <span class="dot" style={{ background: muscleColor(e.primaryMuscles[0]) }} />
        <span class="body-l" style={{ paddingLeft: 8 }}>{[e.name, ...alts].join(' or ')}</span>
      </div>
      <span class="body-s">{targetText(p.sets, p.repMin, p.repMax, p.rirMin, p.rirMax, rule)}</span>
      {p.note && <span class="body-s muted">{p.note}</span>}
    </div>
  </button>
}
