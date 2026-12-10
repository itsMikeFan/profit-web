import { useLocation } from 'preact-iso'
import { Program } from '../core/program'
import { addDays, shortDate } from '../core/dates'
import { Workout } from '../core/workout'
import { db } from '../data/db'
import { activePlan } from '../data/queries'
import { lastBackupAt } from '../data/settings'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'
import { muscleColor } from '../ui/palettes'
import { Button, Card, Divider, LinearProgress, Spinner } from '../ui/m3'
import { WeightProgress } from './body'
import { ProfileCard } from './game'

/** Port of Android feature/progress/ProgressScreen.kt. Research-doc target: 12–16 hard sets per muscle per week. */
const SET_TARGET_MIN = 12, SET_TARGET_MAX = 16

export function Progress() {
  const { route } = useLocation()
  const monday = Program.weekStart(gymToday.value)
  const data = useLive(async () => {
    const [sessions, days, cards, sets, exercises, plan] = await Promise.all([
      db.WorkoutSession.toArray(), db.PlanDay.toArray(), db.SessionExercise.toArray(), db.SetEntry.toArray(), db.Exercise.toArray(), activePlan(),
    ])
    const exById = new Map(exercises.map((e) => [e.id, e]))
    const cardsOf = new Map<string, number>()
    const sessionOf = new Map(cards.map((c) => [c.id, c.sessionId]))
    sets.forEach((s) => { const sid = sessionOf.get(s.sessionExerciseId); if (sid && s.type !== 'warmup') cardsOf.set(sid, (cardsOf.get(sid) ?? 0) + 1) })
    const dayName = new Map(days.map((d) => [d.id, d.name]))
    const rows = sessions.sort((a, b) => b.date.localeCompare(a.date) || b.sequence - a.sequence)
      .map((s) => ({ s, dayName: s.dayId ? dayName.get(s.dayId) ?? null : null, sets: cardsOf.get(s.id) ?? 0 }))
    const week = sets.filter((s) => s.date >= monday && s.date <= addDays(monday, 6) && s.type !== 'warmup')
      .map((s) => exById.get(s.exerciseId)).filter(Boolean).map((e) => [e!.primaryMuscles, e!.secondaryMuscles] as [string[], string[]])
    const trained = [...new Set(sets.map((s) => s.exerciseId))].map((id) => exById.get(id)).filter(Boolean).sort((a, b) => a!.name.localeCompare(b!.name))
    return { rows, perMuscle: [...Workout.setsPerMuscle(week)].sort((a, b) => b[1] - a[1]), trained, bulkStart: plan?.plan.startDate ?? null }
  }, [monday])
  if (!data) return <Spinner />
  const stale = (lastBackupAt.value == null && data.rows.length > 10) || (lastBackupAt.value != null && Date.now() - lastBackupAt.value > 28 * 86_400_000)
  return <div class="page" style={{ gap: 10 }}>
    <ProfileCard link />
    {/* Web only: an iPhone web app's data lives in Safari's storage, so nudge towards a backup file now and then. */}
    {stale && <Card>
      <div class="col gap8 pad16">
        <h2 class="title-m">Back up your workouts</h2>
        <p class="body-m">Your data lives only on this phone. Save a backup file to Files or iCloud Drive.</p>
        <Button variant="outlined" style={{ alignSelf: 'flex-start' }} onClick={() => route('/settings')}>Back up now</Button>
      </div>
    </Card>}
    <WeightProgress bulkStart={data.bulkStart} />
    <h2 class="title-m">Sets per muscle this week</h2>
    {data.perMuscle.length === 0 && <p class="body-m">No sets logged this week yet.</p>}
    {data.perMuscle.map(([muscle, sets]) => {
      const color = muscleColor(muscle)
      return <div class="row" key={muscle}>
        <span class="body-m" style={{ width: 110, flex: 'none' }}>{muscle}</span>
        <div class="grow" style={{ padding: '0 8px' }}>
          <LinearProgress value={sets / SET_TARGET_MAX} color={color} track={`color-mix(in srgb, ${color} 20%, transparent)`} />
        </div>
        <span class="body-s">{Workout.formatKg(sets)} / {SET_TARGET_MIN}–{SET_TARGET_MAX}</span>
      </div>
    })}
    {data.trained.length > 0 && <>
      <h2 class="title-m" style={{ paddingTop: 12 }}>Strength by exercise</h2>
      {data.trained.map((ex) => <div key={ex!.id}>
        <button type="button" class="row-click body-l" style={{ padding: '10px 0' }} onClick={() => route(`/exercise/${encodeURIComponent(ex!.id)}`)}>{ex!.name}</button>
        <Divider />
      </div>)}
    </>}
    <h2 class="title-m" style={{ paddingTop: 12 }}>Past workouts</h2>
    {data.rows.length === 0 && <p class="body-m">No workouts yet.</p>}
    {data.rows.map(({ s, dayName, sets }) => <div key={s.id}>
      <button type="button" class="row-click col" style={{ padding: '10px 0' }} onClick={() => route(`/session/${s.id}`)}>
        <span class="body-l">{[shortDate(s.date), dayName, s.weekNumber != null ? `W${s.weekNumber}` : null].filter(Boolean).join(' · ')}</span>
        <span class="body-s">{sets} sets</span>
      </button>
      <Divider />
    </div>)}
  </div>
}
