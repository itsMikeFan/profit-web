import { useState } from 'preact/hooks'
import { useLocation } from 'preact-iso'
import { shortDate } from '../core/dates'
import { Body } from '../core/body'
import { db } from '../data/db'
import { logWeight } from '../data/seed'
import { lastBackupAt } from '../data/settings'
import { useLive } from '../ui/live'
import { LineChart } from '../ui/chart'
import { gymToday } from '../ui/today'

export function Progress() {
  const { route } = useLocation()
  const sessions = useLive(() => db.WorkoutSession.orderBy('date').reverse().toArray(), [])
  const days = useLive(async () => new Map((await db.PlanDay.toArray()).map((d) => [d.id, d.name])), [])
  const weights = useLive(() => db.BodyWeight.orderBy('date').toArray(), [])
  const [kg, setKg] = useState('')
  if (!sessions || !days || !weights) return <div class="page" />
  const points = weights.map((w) => [w.date, w.kg] as [string, number])
  const stale = (lastBackupAt.value == null && sessions.length > 10) || (lastBackupAt.value != null && Date.now() - lastBackupAt.value > 28 * 86_400_000)
  const value = Number(kg.replace(',', '.'))
  return <div class="page">
    {stale && <div class="card warn-card">
      <h3>Back up your workouts</h3>
      <p>Your data lives only on this phone. Save a backup file to Files or iCloud Drive.</p>
      <button onClick={() => route('/settings')}>Back up now</button>
    </div>}
    <div class="card">
      <h3>Body weight</h3>
      <LineChart points={points} second={Body.movingAverage(points)} unit="kg" />
      <div class="row">
        <input inputMode="decimal" placeholder={`Today's weight (kg)`} value={kg} onInput={(e) => setKg(e.currentTarget.value)} />
        <button class="primary" disabled={!(value >= 30 && value <= 300)} onClick={async () => { await logWeight(gymToday.value, value); setKg('') }}>Log</button>
      </div>
      {weights.length > 0 && <p class="hint">Last: {weights.at(-1)!.kg} kg on {shortDate(weights.at(-1)!.date)}. The bold line is the 7-day average.</p>}
    </div>
    <div class="card">
      <h3>Workouts</h3>
      {sessions.length === 0 && <p class="hint">No workouts yet.</p>}
      {sessions.map((s) => <button class="list-item" key={s.id} onClick={() => route(`/session/${s.id}`)}>
        <span>{shortDate(s.date)} · {(s.dayId && days.get(s.dayId)) || 'Workout'}</span>
        <span class="hint">{s.weekNumber != null ? `Week ${s.weekNumber}` : ''}{s.finishedAt == null ? ' · open' : ''}</span>
      </button>)}
    </div>
  </div>
}
