import { useState } from 'preact/hooks'
import { useLocation } from 'preact-iso'
import { db, type Exercise } from '../data/db'
import { activePlan, weekOf } from '../data/queries'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'
import { DayCard } from './today'

export function Train() {
  const a = useLive(activePlan, [])
  const [tab, setTab] = useState<'plan' | 'library'>('plan')
  return <div class="page">
    <div class="segmented">
      <button class={tab === 'plan' ? 'on' : ''} onClick={() => setTab('plan')}>Plan</button>
      <button class={tab === 'library' ? 'on' : ''} onClick={() => setTab('library')}>Exercises</button>
    </div>
    {tab === 'plan' && a && <>
      <h2>{a.plan.name}</h2>
      <p class="hint">Week {weekOf(a.plan, gymToday.value)} · started {a.plan.startDate} · {a.plan.weeks}-week block that repeats</p>
      {a.days.map((d) => <DayCard key={d.day.id} a={a} d={d} week={weekOf(a.plan, gymToday.value)} />)}
    </>}
    {tab === 'library' && <Library onPick={null} />}
  </div>
}

const label = (s: string) => s.replace(/_/g, ' ')

/** The exercise list with search and an equipment filter. [onPick] turns it into a picker (swap). */
export function Library({ onPick }: { onPick: ((e: Exercise) => void) | null }) {
  const { route } = useLocation()
  const [q, setQ] = useState('')
  const [eq, setEq] = useState('')
  const all = useLive(() => db.Exercise.orderBy('name').toArray(), [])
  if (!all) return null
  const equipment = [...new Set(all.map((e) => e.equipment))].sort()
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = all.filter((e) => (!eq || e.equipment === eq) && words.every((w) => `${e.name} ${e.primaryMuscles.join(' ')}`.toLowerCase().includes(w)))
  return <div class="stack">
    <input type="search" placeholder="Search exercises or muscles" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
    <select value={eq} onChange={(e) => setEq(e.currentTarget.value)}>
      <option value="">All equipment</option>
      {equipment.map((x) => <option key={x} value={x}>{label(x)}</option>)}
    </select>
    {shown.map((e) => <button class="list-item" key={e.id} onClick={() => (onPick ? onPick(e) : route(`/exercise/${encodeURIComponent(e.id)}`))}>
      <span>{e.name}</span><span class="hint">{e.primaryMuscles.map(label).join(', ')} · {label(e.equipment)}</span>
    </button>)}
  </div>
}
