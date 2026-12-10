import { useLocation } from 'preact-iso'
import { Program } from '../core/program'
import { addWeeks, weekday, weekdayName } from '../core/dates'
import { db } from '../data/db'
import { activePlan, ruleOf, weekOf, type DayFull } from '../data/queries'
import { startPlanned } from '../data/sessions'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'
import { Button, Card, Icon, Spinner } from '../ui/m3'
import { DayCard } from './train'
import { WeightCard } from './body'
import { StreakStrip } from './game'

/** Port of Android feature/today/TodayScreen.kt. */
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
  if (a === undefined || current === undefined || doneDays === undefined) return <Spinner />

  const start = async (d: DayFull) => route(`/session/${await startPlanned(a!.plan.id, d.day.id, weekOf(a!.plan, today), today)}`)
  const next = a && Program.nextScheduled(a.days, today, (d) => d.day.weekday)
  if (!a || !next) return <div class="page"><StreakStrip /><WeightCard /><p class="title-m">No workout scheduled this week.</p></div>
  const [nextDay, nextDate] = next
  const missed = current ? [] : Program.missed(a.days, a.plan.startDate, today, (d) => d.day.weekday, (d) => doneDays.has(d.day.id))
  const catchUp = missed.length > 0 && <MissedCard missed={missed} onDoToday={start} />

  if (nextDate !== today && !current) {
    return <div class="page">
      <StreakStrip />
      <WeightCard />
      {catchUp}
      <Card>
        <div class="col gap10 pad16">
          <div class="row gap8"><Icon name="bedtime" color="var(--accent)" /><h2 class="headline-s">Rest day</h2></div>
          <p class="body-m">Nothing scheduled today. Next up: {nextDay.day.name} on {weekdayName(weekday(nextDate))}.</p>
          <Button variant="outlined" wide class="h48" onClick={() => start(nextDay)}>Train {nextDay.day.name} today instead</Button>
        </div>
      </Card>
      <DayCard a={a} d={nextDay} rule={ruleOf(a, weekOf(a.plan, nextDate))} />
    </div>
  }
  // A session already open today (even on a rest day) wins over the next scheduled day.
  const day = (current?.dayId && a.days.find((d) => d.day.id === current.dayId)) || nextDay
  const week = current?.weekNumber ?? weekOf(a.plan, today)
  const rule = ruleOf(a, week)
  const deload = rule?.type === 'deload'
  return <div class="page">
    <StreakStrip />
    <WeightCard />
    <Card>
      <div class="col gap10 pad16">
        <h2 class="headline-s">Week {week} · {day.day.name} · Today</h2>
        {rule?.message && <div class="row gap6">
          {deload && <Icon name="info" size={18} color="var(--caution)" />}
          <p class={deload ? 'body-m caution' : 'body-m'}>{rule.message}</p>
        </div>}
        {a.plan.warmupNote && <p class="body-s muted">Warm-up: {a.plan.warmupNote}</p>}
        {!current && <Button big wide onClick={() => start(day)}>Start workout</Button>}
        {current && current.finishedAt == null && <Button big wide onClick={() => route(`/session/${current.id}`)}>Resume workout</Button>}
        {current?.finishedAt != null && <Button variant="outlined" big wide onClick={() => route(`/session/${current.id}`)}>
          <Icon name="check_circle" size={20} color="var(--good)" />Workout logged today. Nice work.
        </Button>}
      </div>
    </Card>
    {catchUp}
    <DayCard a={a} d={day} rule={rule} />
  </div>
}

/** Plan days missed earlier this week; any of them can be done today instead (same week, same rules). */
function MissedCard({ missed, onDoToday }: { missed: [DayFull, string][]; onDoToday: (d: DayFull) => void }) {
  return <Card>
    <div class="col gap10 pad16">
      <h3 class="title-m">Missed this week</h3>
      {missed.map(([d, date]) => <div class="row" key={d.day.id}>
        <div class="col grow">
          <span class="body-l">{d.day.name}</span>
          <span class="body-s muted">{weekdayName(weekday(date))}</span>
        </div>
        <Button variant="outlined" class="h48" onClick={() => onDoToday(d)}>Do it today</Button>
      </div>)}
    </div>
  </Card>
}
