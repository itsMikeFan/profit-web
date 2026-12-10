import { useState } from 'preact/hooks'
import { useRoute } from 'preact-iso'
import { addWeeks, shortDate, type IsoDate } from '../core/dates'
import { Workout } from '../core/workout'
import { Body } from '../core/body'
import { defaultLoading, loadingApplies } from '../core/machine'
import { db, type SetEntry } from '../data/db'
import { useLive } from '../ui/live'
import { LineChart } from '../ui/chart'
import { gymToday } from '../ui/today'
import { Chip, Divider, Spinner } from '../ui/m3'
import { imageUrl } from './train'
import { LoadingChips } from './session'

/** Port of Android feature/exercise/ExerciseScreen.kt. */
const METRICS = [['e1rm', 'Est. 1RM'], ['heaviest', 'Heaviest'], ['volume', 'Volume']] as const
const RANGES = [['4', '4 wk', 4], ['12', '12 wk', 12], ['all', 'All', null]] as const

export function ExerciseScreen() {
  const { params } = useRoute()
  const id = decodeURIComponent(params.id)
  const ex = useLive(() => db.Exercise.get(id), [id])
  // Newest first, like Room's exerciseHistory.
  const history = useLive(async () => (await db.SetEntry.where('[exerciseId+date]').between([id, ''], [id, '￿']).toArray())
    .sort((a, b) => b.date.localeCompare(a.date) || a.loggedAt - b.loggedAt), [id])
  const weighIns = useLive(() => db.BodyWeight.orderBy('date').toArray(), [])
  const [photo, setPhoto] = useState(0)
  const [metric, setMetric] = useState<string>('e1rm')
  const [range, setRange] = useState<string>('12')
  const [loading, setLoading] = useState<string | null>(null)
  if (ex === undefined || history === undefined || weighIns === undefined) return <Spinner />
  if (!ex) return <div class="page"><p class="body-m">Exercise not found.</p></div>

  // Machines: pin and plate kg don't compare, so the chart and history show one loading (the last one used first).
  const shownLoading = loadingApplies(ex) ? loading ?? history.find((s) => s.loading)?.loading ?? defaultLoading(ex) : null
  const bodyweights = ex.isBodyweight ? weighIns.map((w) => [w.date, w.kg] as [string, number]) : null
  const bw = (date: IsoDate) => (bodyweights ? Body.weightOn(bodyweights, date) : null)
  const load = (s: SetEntry) => Workout.load(s.weightKg, bw(s.date))
  const working = history.filter((s) => s.type !== 'warmup' && (shownLoading == null || s.loading === shownLoading))
  const byDate: [IsoDate, SetEntry[]][] = []
  for (const s of working) { const last = byDate.at(-1); if (last?.[0] === s.date) last[1].push(s); else byDate.push([s.date, [s]]) }
  const weeks = RANGES.find(([k]) => k === range)![2]
  const cutoff = weeks != null ? addWeeks(gymToday.value, -weeks) : null
  const points = byDate.filter(([d]) => cutoff == null || d >= cutoff).reverse().map(([date, sets]) => [date,
    metric === 'e1rm' ? Math.max(...sets.map((s) => Workout.e1rm(load(s), s.reps)))
      : metric === 'heaviest' ? Math.max(...sets.map(load))
        : Workout.volume(sets.map((s) => [s.type, { weightKg: load(s), reps: s.reps }])),
  ] as [string, number])
  const rests = working.map((s) => s.restSeconds).filter((r): r is number => r != null).sort((a, b) => a - b)

  return <div class="page">
    <h2 class="headline-s">{ex.name}</h2>
    {/* Phones keep the full-width photo; big screens get it capped and centred. */}
    {ex.images.length > 0 && <img class="exercise-photo" src={imageUrl(ex.images[photo % ex.images.length])} alt={`${ex.name}, tap to switch photo`}
      onClick={() => setPhoto(photo + 1)} />}
    <p class="body-m">Primary: {ex.primaryMuscles.join(', ')} · Secondary: {ex.secondaryMuscles.join(', ') || '—'} · {ex.equipment}</p>
    {shownLoading && <LoadingChips current={shownLoading} onPick={setLoading} />}
    {byDate.length > 0 && <>
      <div class="col gap6">
        <div class="row gap6">{METRICS.map(([k, label]) => <Chip key={k} selected={metric === k} onClick={() => setMetric(k)}>{label}</Chip>)}</div>
        <div class="row gap6">{RANGES.map(([k, label]) => <Chip key={k} selected={range === k} onClick={() => setRange(k)}>{label}</Chip>)}</div>
      </div>
      <LineChart points={points} format={(v) => `${Workout.formatKg(Math.round(v * 10) / 10)} kg`} />
      {rests.length > 0 && <p class="body-m">Typical rest: {Workout.formatSeconds(rests[Math.floor(rests.length / 2)])}</p>}
      <h3 class="title-m">History</h3>
      {byDate.map(([date, sets]) => <div key={date} class="col gap12">
        <p class="body-m">{shortDate(date)}: {sets.map((s) => Workout.formatSet(s.weightKg, s.reps, ex.isBodyweight, bw(date))).join(', ')}</p>
        <Divider />
      </div>)}
    </>}
    {ex.instructions.length > 0 && <>
      <h3 class="title-m">How to</h3>
      {ex.instructions.map((t, i) => <p key={i} class="body-m">{t}</p>)}
    </>}
  </div>
}
