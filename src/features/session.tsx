import { useState } from 'preact/hooks'
import { useLocation, useRoute } from 'preact-iso'
import { forWeek, Program } from '../core/program'
import { shortDate } from '../core/dates'
import { Progression, type Suggestion } from '../core/progression'
import { Workout, type SetValues } from '../core/workout'
import { cardLoading, loadingApplies, PIN, PLATE, targetsFor } from '../core/machine'
import { Body } from '../core/body'
import { db, type Exercise, type PlannedExercise, type SessionExercise, type SetEntry, type WeekRule, type WorkoutSession } from '../data/db'
import * as repo from '../data/sessions'
import { useLive } from '../ui/live'
import { flash, now, rest, restSeconds, startRest, stopRest } from '../ui/rest'
import { useWakeLock } from '../ui/wakeLock'
import { Library } from './train'

interface CardUi {
  card: SessionExercise; exercise: Exercise; sets: SetEntry[]; planned: PlannedExercise | null; plannedSets: number
  lastTime: SetEntry[]; suggestion: Suggestion | null; loading: string | null; bodyweightKg: number | null
}
interface SessionUi { session: WorkoutSession; rule: WeekRule | null; cards: CardUi[] }

/** Everything the screen shows, recomputed when any of it changes. Port of Android SessionViewModel.ui. */
async function load(id: string): Promise<SessionUi | null> {
  const session = await db.WorkoutSession.get(id)
  if (!session) return null
  const rules = session.planId ? await db.WeekRule.where('planId').equals(session.planId).toArray() : []
  const rule = session.weekNumber != null ? forWeek(rules, session.weekNumber) : null
  const weighIns = (await db.BodyWeight.orderBy('date').toArray()).map((w) => [w.date, w.kg] as [string, number])
  const cardRows = await db.SessionExercise.where('sessionId').equals(id).sortBy('position')
  const cards = await Promise.all(cardRows.map(async (card): Promise<CardUi | null> => {
    const exercise = await db.Exercise.get(card.exerciseId)
    if (!exercise) return null
    const sets = (await db.SetEntry.where('sessionExerciseId').equals(card.id).toArray()).sort((a, b) => a.setIndex - b.setIndex)
    const plannedRow = card.plannedExerciseId ? (await db.PlannedExercise.get(card.plannedExerciseId)) ?? null : null
    let lastUsed: string | null = null
    if (loadingApplies(exercise)) {
      const all = await db.SetEntry.where('[exerciseId+date]').between([exercise.id, ''], [exercise.id, '￿']).toArray()
      lastUsed = all.filter((s) => s.loading).sort((a, b) => b.date.localeCompare(a.date) || b.loggedAt - a.loggedAt)[0]?.loading ?? null
    }
    const loading = loadingApplies(exercise) ? card.loading ?? cardLoading(exercise, lastUsed) : null
    const past = await repo.pastSets(exercise.id, loading, session.date)
    const lastDate = past[0]?.date
    const lastTime = past.filter((s) => s.date === lastDate)
    // A swapped card shows targets for what is done now (free weight vs machine), not what the plan names.
    const planned = plannedRow ? targetsFor(plannedRow, (await db.Exercise.get(plannedRow.exerciseId)) ?? null, exercise) : null
    let suggestion: Suggestion | null = null
    if (planned) {
      const sessionOf = new Map<string, WorkoutSession | undefined>()
      for (const s of past) if (!sessionOf.has(s.sessionExerciseId)) {
        const c = await db.SessionExercise.get(s.sessionExerciseId)
        sessionOf.set(s.sessionExerciseId, c && (await db.WorkoutSession.get(c.sessionId)))
      }
      const history = [...new Set(past.map((s) => s.sessionExerciseId))]
        .filter((sid) => { const ws = sessionOf.get(sid); return !(ws && ws.planId === session.planId && ws.weekNumber != null && forWeek(rules, ws.weekNumber)?.type === 'deload') })
        .map((sid) => ({ sets: past.filter((s) => s.sessionExerciseId === sid).map((s) => ({ weightKg: s.weightKg, reps: s.reps })) }))
      suggestion = Progression.suggest(history, planned.repMax, exercise.incrementKg, rule?.type ?? null)
    }
    const plannedSets = planned ? (rule ? Program.setsForWeek(planned.sets, rule.setFactor) : planned.sets) : 0
    const bodyweightKg = exercise.isBodyweight ? Body.weightOn(weighIns, session.date) : null
    return { card, exercise, sets, planned, plannedSets, lastTime, suggestion, loading, bodyweightKg }
  }))
  return { session, rule, cards: cards.filter((c): c is CardUi => c != null) }
}

/** Values for the card's next set: set 1 takes the suggestion; after an increase, aim for the bottom of the range. */
function nextPrefill(c: CardUi): SetValues {
  const done = c.sets.at(-1)
  const v = Workout.prefill(c.sets.length, done ? { weightKg: done.weightKg, reps: done.reps } : null, c.lastTime.map((s) => ({ weightKg: s.weightKg, reps: s.reps })), c.planned?.repMin ?? null)
  const w = c.suggestion?.weightKg
  if (!done && w != null) return { weightKg: w, reps: c.suggestion!.kind === 'Increase' ? c.planned?.repMin ?? v.reps : v.reps }
  return v
}

const rir = (p: PlannedExercise, rule: WeekRule | null) => rule?.rirOverride ?? (p.rirMin === p.rirMax ? `${p.rirMin}` : `${p.rirMin}–${p.rirMax}`)
const restGuide = (p: PlannedExercise) => (p.restMinSec === p.restMaxSec ? Workout.formatSeconds(p.restMinSec) : `${Workout.formatSeconds(p.restMinSec)}–${Workout.formatSeconds(p.restMaxSec)}`)

function suggestionText(c: CardUi, rule: WeekRule | null): string | null {
  const s = c.suggestion, p = c.planned
  if (!s || !p) return null
  const kg = s.weightKg != null ? Workout.formatKg(s.weightKg) : ''
  const line = {
    NoHistory: `Find a weight you can do for ${p.repMin} reps at ${rir(p, rule)} RIR`,
    Increase: `All sets hit ${p.repMax}: go to ${kg} kg, aim for ${p.repMin}+`,
    Beat: `Try ${kg} kg, beat ${s.repsToBeat.join(', ')}`,
    Learn: `Weeks 1–2: stay at ${kg} kg and stop at 2–3 RIR`,
    Deload: `Deload: ${kg} kg, half the sets, easy reps`,
  }[s.kind]
  return s.stalled ? `${line}. Stalled 3 weeks: swap the variation or add 1–2 sets` : line
}

export function Session() {
  const { params } = useRoute()
  const { route } = useLocation()
  const ui = useLive(() => load(params.id), [params.id])
  const [finishing, setFinishing] = useState(false)
  const [adding, setAdding] = useState(false)
  useWakeLock(!!ui && ui.session.finishedAt == null)
  if (ui === undefined) return <div class="page" />
  if (ui === null) return <div class="page"><p>This workout was deleted.</p></div>
  const { session, rule } = ui
  const open = session.finishedAt == null
  if (adding) return <div class="page"><button onClick={() => setAdding(false)}>‹ Back</button><h2>Add exercise</h2>
    <Library onPick={async (e) => { await repo.addExercise(session.id, e.id); setAdding(false) }} /></div>

  return <div class="page session">
    <h2>{shortDate(session.date)}{session.weekNumber != null && ` · Week ${session.weekNumber}`}</h2>
    {rule?.message && <p class={rule.type === 'deload' ? 'warn' : 'hint'}>{rule.message}</p>}
    {ui.cards.map((c) => <Card key={c.card.id} c={c} ui={ui} />)}
    <button class="wide" onClick={() => setAdding(true)}>+ Add exercise</button>
    {open && !finishing && <button class="primary wide big" onClick={() => setFinishing(true)}>Finish workout</button>}
    {finishing && <Finish session={session} cards={ui.cards} onDone={() => { stopRest(); route('/today') }} onCancel={() => setFinishing(false)} />}
    {!open && session.notes && <p class="hint">Notes: {session.notes}</p>}
    <button class="text danger" onClick={async () => { if (confirm('Delete this workout and all its sets?')) { await repo.deleteSession(session.id); stopRest(); route('/today') } }}>Delete workout</button>
    {open && <RestBar sessionId={session.id} />}
  </div>
}

function Card({ c, ui }: { c: CardUi; ui: SessionUi }) {
  const { route } = useLocation()
  const [swapping, setSwapping] = useState(false)
  const [editing, setEditing] = useState<SetEntry | null>(null)
  const p = c.planned, e = c.exercise
  const fmt = (s: { weightKg: number; reps: number }) => Workout.formatSet(s.weightKg, s.reps, e.isBodyweight, c.bodyweightKg)
  const typeMark: Record<string, string> = { warmup: 'W', drop: 'D', failure: 'F' }
  return <div class="card">
    <div class="row between">
      <button class="link" onClick={() => route(`/exercise/${encodeURIComponent(e.id)}`)}>
        <h3>{p?.supersetGroup && <b class="tag">{p.supersetGroup}</b>} {e.name}</h3>
      </button>
      {c.sets.length === 0 && <button class="small" onClick={() => setSwapping(!swapping)}>Swap</button>}
    </div>
    {p && <p class="hint">{c.plannedSets} × {p.repMin}–{p.repMax} · RIR {rir(p, ui.rule)} · rest {restGuide(p)}</p>}
    {p?.note && <p class="hint">{p.note}</p>}
    {suggestionText(c, ui.rule) && <p class="suggest">{suggestionText(c, ui.rule)}</p>}
    {c.lastTime.length > 0 && <p class="hint">Last ({shortDate(c.lastTime[0].date)}): {c.lastTime.map(fmt).join(', ')}</p>}
    {c.loading && <div class="segmented small">
      {[PIN, PLATE].map((l) => <button key={l} class={c.loading === l ? 'on' : ''} onClick={() => repo.setLoading(c.card, l)}>{l === PIN ? 'Pin-loaded' : 'Plate-loaded'}</button>)}
    </div>}
    {swapping && <Swap c={c} onDone={() => setSwapping(false)} />}
    <ol class="sets">
      {c.sets.map((s, i) => <li key={s.id}>
        {editing?.id === s.id
          ? <SetEditor initial={s} increment={e.incrementKg} label="Save" onSave={async (v) => { await repo.updateSet(s, { weightKg: v.weightKg, reps: v.reps, type: v.type }); setEditing(null) }}
              onDelete={async () => { await repo.deleteSet(s); setEditing(null) }} />
          : <button class="set-row" onClick={() => setEditing(s)}>
              <span class="n">{typeMark[s.type] ?? i + 1}</span><span>{fmt(s)}</span>
              {s.restSeconds != null && <span class="hint">rest {Workout.formatSeconds(s.restSeconds)}</span>}
            </button>}
      </li>)}
    </ol>
    {ui.session.finishedAt == null && <SetEditor key={c.sets.length} initial={{ ...nextPrefill(c), type: 'normal' }} increment={e.incrementKg}
      label={`Log set ${c.sets.length + 1}${c.plannedSets ? ` of ${c.plannedSets}` : ''}`}
      onSave={async (v) => {
        await repo.logSet(c.card, ui.session.date, { ...v, restSeconds: restSeconds(), loading: c.loading })
        startRest({ startedAt: Date.now(), minSec: p?.restMinSec ?? null, maxSec: p?.restMaxSec ?? null, sessionId: ui.session.id })
      }} />}
  </div>
}

/** Weight and reps with big steppers, a set type, and Log. inputmode keeps the iPhone's number pad. */
function SetEditor({ initial, increment, label, onSave, onDelete }: {
  initial: SetValues & { type: string }; increment: number; label: string
  onSave: (v: SetValues & { type: string }) => Promise<void>; onDelete?: () => Promise<void>
}) {
  const [w, setW] = useState(Workout.formatKg(initial.weightKg))
  const [reps, setReps] = useState(initial.reps)
  const [type, setType] = useState(initial.type)
  const [busy, setBusy] = useState(false)
  const kg = Number(w.replace(',', '.'))
  const valid = Number.isFinite(kg) && kg >= 0 && reps >= 0
  return <div class="editor">
    <div class="stepper">
      <button aria-label="Less weight" onClick={() => setW(Workout.formatKg(Workout.step(kg || 0, increment, -1)))}>−</button>
      <label><input inputMode="decimal" value={w} onInput={(e) => setW(e.currentTarget.value)} aria-label="Weight (kg)" /><span>kg</span></label>
      <button aria-label="More weight" onClick={() => setW(Workout.formatKg(Workout.step(kg || 0, increment, 1)))}>+</button>
    </div>
    <div class="stepper">
      <button aria-label="Fewer reps" onClick={() => setReps(Math.max(0, reps - 1))}>−</button>
      <label><input inputMode="numeric" value={reps} onInput={(e) => setReps(Math.max(0, Math.round(Number(e.currentTarget.value) || 0)))} aria-label="Reps" /><span>reps</span></label>
      <button aria-label="More reps" onClick={() => setReps(reps + 1)}>+</button>
    </div>
    <div class="row">
      <select value={type} onChange={(e) => setType(e.currentTarget.value)} aria-label="Set type">
        <option value="normal">Normal</option><option value="warmup">Warm-up</option><option value="drop">Drop set</option><option value="failure">Reached failure</option>
      </select>
      {onDelete && <button class="danger" onClick={onDelete}>Delete</button>}
      <button class="primary grow" disabled={!valid || busy} onClick={async () => { setBusy(true); try { await onSave({ weightKg: kg, reps, type }) } finally { setBusy(false) } }}>{label}</button>
    </div>
  </div>
}

function Swap({ c, onDone }: { c: CardUi; onDone: () => void }) {
  const [keep, setKeep] = useState(false)
  const alts = useLive(async () => (await db.Exercise.bulkGet(c.planned?.alternatives ?? [])).filter((x): x is Exercise => !!x), [c.planned?.id])
  const pick = async (e: Exercise) => { await repo.swapExercise(c.card, e.id, keep && c.planned ? (await db.PlannedExercise.get(c.planned.id)) ?? null : null); onDone() }
  return <div class="swap stack">
    <h4>Swap {c.exercise.name}</h4>
    {c.planned && <label class="choice"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.currentTarget.checked)} /> Use it on this day from now on</label>}
    {alts && alts.length > 0 && <><p class="hint">Suggested alternatives</p>{alts.map((a) => <button class="list-item" key={a.id} onClick={() => pick(a)}>{a.name}</button>)}</>}
    <details><summary>All exercises</summary><Library onPick={pick} /></details>
    <button onClick={onDone}>Cancel</button>
  </div>
}

function RestBar({ sessionId }: { sessionId: string }) {
  const r = rest.value
  if (!r || r.sessionId !== sessionId) return null
  const s = Math.max(0, Math.floor((now.value - r.startedAt) / 1000))
  const ready = r.minSec != null && s >= r.minSec
  return <div class={`restbar${ready ? ' ready' : ''}${flash.value ? ' flash' : ''}`} role="timer" aria-live="off">
    <span class="big">{Workout.formatSeconds(s)}</span>
    <span class="hint">{r.minSec != null ? `Target ${Workout.formatSeconds(r.minSec)}${r.maxSec && r.maxSec !== r.minSec ? `–${Workout.formatSeconds(r.maxSec)}` : ''}` : 'Resting'}</span>
    <button onClick={stopRest}>Stop</button>
  </div>
}

function Finish({ session, cards, onDone, onCancel }: { session: WorkoutSession; cards: CardUi[]; onDone: () => void; onCancel: () => void }) {
  const [notes, setNotes] = useState(session.notes ?? '')
  const [rating, setRating] = useState<number | null>(session.rating)
  const sets = cards.flatMap((c) => c.sets).filter((s) => s.type !== 'warmup')
  const volume = sets.reduce((t, s) => t + s.weightKg * s.reps, 0)
  const minutes = Math.round((Date.now() - session.startedAt) / 60000)
  return <div class="card">
    <h3>Workout done</h3>
    <p>{minutes} min · {sets.length} sets · {Workout.formatKg(Math.round(volume))} kg volume</p>
    <p>How did it feel?</p>
    <div class="row">{[1, 2, 3, 4, 5].map((n) => <button key={n} class={rating === n ? 'chip on' : 'chip'} onClick={() => setRating(rating === n ? null : n)}>{n}</button>)}</div>
    <label class="field">Notes<textarea value={notes} onInput={(e) => setNotes(e.currentTarget.value)} /></label>
    <div class="row"><button onClick={onCancel}>Keep training</button><button class="primary grow" onClick={async () => { await repo.finish(session.id, notes, rating); onDone() }}>Save</button></div>
  </div>
}
