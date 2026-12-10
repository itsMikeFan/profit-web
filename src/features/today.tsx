import { useLocation } from 'preact-iso'
import { Program } from '../core/program'
import { addWeeks, weekday, weekdayName } from '../core/dates'
import { db } from '../data/db'
import { activePlan, ruleOf, weekOf, type ActivePlan, type DayFull } from '../data/queries'
import { startPlanned } from '../data/sessions'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'

export function Today() {
  const { route } = useLocation()
  const today = gymToday.value
  const a = useLive(activePlan, [])
  const current = useLive(async () => (await db.WorkoutSession.where('date').equals(today).sortBy('sequence')).at(-1) ?? null, [today])
  const doneDays = useLive(async () => {
    if (!a) return new Set<string>()
    const from = addWeeks(a.plan.startDate, weekOf(a.plan, today) - 1)
    return new Set((await db.WorkoutSession.where('date').between(from, today, true, true).toArray()).map((s) => s.dayId))
  }, [a, today])
  if (a === undefined || current === undefined || doneDays === undefined) return <div class="page" />
  if (a === null) return <div class="page"><p>No training plan yet. Make one in Settings → New plan from quiz.</p></div>

  const start = async (d: DayFull) => route(`/session/${await startPlanned(a.plan.id, d.day.id, weekOf(a.plan, today), today)}`)
  const next = Program.nextScheduled(a.days, today, (d) => d.day.weekday)
  if (!next) return <div class="page"><p>No workout scheduled this week.</p></div>
  const [nextDay, nextDate] = next
  const missed = current ? [] : Program.missed(a.days, a.plan.startDate, today, (d) => d.day.weekday, (d) => doneDays.has(d.day.id))
  const catchUp = missed.length > 0 && <div class="card">
    <h3>Missed this week</h3>
    {missed.map(([d, date]) => <div class="row between" key={d.day.id}>
      <div><div>{d.day.name}</div><div class="hint">{weekdayName(weekday(date))}</div></div>
      <button onClick={() => start(d)}>Do it today</button>
    </div>)}
  </div>

  if (nextDate !== today && !current) {
    return <div class="page">
      {catchUp}
      <div class="card">
        <h2>Rest day</h2>
        <p>Nothing scheduled today. Next up: {nextDay.day.name} on {weekdayName(weekday(nextDate))}.</p>
        <button onClick={() => start(nextDay)}>Train {nextDay.day.name} today instead</button>
      </div>
      <DayCard a={a} d={nextDay} week={weekOf(a.plan, nextDate)} />
    </div>
  }
  const day = (current?.dayId && a.days.find((d) => d.day.id === current.dayId)) || nextDay
  const week = current?.weekNumber ?? weekOf(a.plan, today)
  const rule = ruleOf(a, week)
  return <div class="page">
    <div class="card">
      <h2>Week {week} · {day.day.name} · Today</h2>
      {rule?.message && <p class={rule.type === 'deload' ? 'warn' : ''}>{rule.message}</p>}
      {a.plan.warmupNote && <p class="hint">Warm-up: {a.plan.warmupNote}</p>}
      {!current && <button class="primary big" onClick={() => start(day)}>Start workout</button>}
      {current && current.finishedAt == null && <button class="primary big" onClick={() => route(`/session/${current.id}`)}>Resume workout</button>}
      {current?.finishedAt != null && <button class="big" onClick={() => route(`/session/${current.id}`)}>✓ Workout logged today. Nice work.</button>}
    </div>
    {catchUp}
    <DayCard a={a} d={day} week={week} />
  </div>
}

export function DayCard({ a, d, week }: { a: ActivePlan; d: DayFull; week: number }) {
  const { route } = useLocation()
  const rule = ruleOf(a, week)
  return <div class="card">
    <h3>{d.day.name} · {weekdayName(d.day.weekday)}</h3>
    {d.slots.map(({ planned: p, exercise: e }) => (
      <button class="list-item" key={p.id} onClick={() => e && route(`/exercise/${encodeURIComponent(e.id)}`)}>
        <span>{p.supersetGroup && <b class="tag">{p.supersetGroup}</b>} {e?.name ?? p.exerciseId}</span>
        <span class="hint">{Program.setsForWeek(p.sets, rule?.setFactor ?? 1)} × {p.repMin}–{p.repMax} · RIR {rule?.rirOverride ?? (p.rirMin === p.rirMax ? p.rirMin : `${p.rirMin}–${p.rirMax}`)}</span>
      </button>
    ))}
  </div>
}
