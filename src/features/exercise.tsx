import { useRoute } from 'preact-iso'
import { shortDate } from '../core/dates'
import { Workout } from '../core/workout'
import { db, type SetEntry } from '../data/db'
import { useLive } from '../ui/live'
import { LineChart } from '../ui/chart'

const IMAGES = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/'

export function ExerciseScreen() {
  const { params } = useRoute()
  const id = decodeURIComponent(params.id)
  const e = useLive(() => db.Exercise.get(id), [id])
  const sets = useLive(() => db.SetEntry.where('[exerciseId+date]').between([id, ''], [id, '￿']).toArray(), [id])
  if (e === undefined || sets === undefined) return <div class="page" />
  if (!e) return <div class="page"><p>Exercise not found.</p></div>
  const work = sets.filter((s) => s.type !== 'warmup')
  const byLoading = [...new Set(work.map((s) => s.loading ?? ''))]
  const byDate = new Map<string, SetEntry[]>()
  ;[...work].sort((a, b) => b.date.localeCompare(a.date) || a.setIndex - b.setIndex).forEach((s) => byDate.set(s.date, [...(byDate.get(s.date) ?? []), s]))
  return <div class="page">
    <h2>{e.name}</h2>
    <p class="hint">{[...e.primaryMuscles, ...e.secondaryMuscles.map((m) => `${m} (2nd)`)].join(', ').replace(/_/g, ' ')} · {e.equipment}</p>
    {e.images.length > 0 && <div class="photos">{e.images.slice(0, 2).map((src) => <img key={src} src={src.startsWith('http') ? src : IMAGES + src} alt="" loading="lazy" />)}</div>}
    {byLoading.map((l) => {
      const mine = work.filter((s) => (s.loading ?? '') === l)
      const best = new Map<string, number>()
      mine.forEach((s) => best.set(s.date, Math.max(best.get(s.date) ?? 0, Workout.e1rm(s.weightKg, s.reps))))
      const heaviest = Math.max(...mine.map((s) => s.weightKg))
      return <div class="card" key={l}>
        <h3>Est. 1RM{l && ` · ${l === 'pin' ? 'Pin-loaded' : 'Plate-loaded'}`}</h3>
        <LineChart points={[...best.entries()].sort(([a], [b]) => a.localeCompare(b))} unit="kg" />
        <p class="hint">Heaviest {Workout.formatKg(heaviest)} kg · best est. 1RM {Workout.formatKg(Math.round(Math.max(...best.values()) * 10) / 10)} kg</p>
      </div>
    })}
    {byDate.size > 0 && <div class="card"><h3>History</h3>
      {[...byDate.entries()].map(([d, ss]) => <p key={d}><b>{shortDate(d)}</b>: {ss.map((s) => Workout.formatSet(s.weightKg, s.reps, e.isBodyweight, null)).join(', ')}</p>)}
    </div>}
    {e.instructions.length > 0 && <div class="card"><h3>How to</h3><ol>{e.instructions.map((t, i) => <li key={i}>{t}</li>)}</ol></div>}
  </div>
}
