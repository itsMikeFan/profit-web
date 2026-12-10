import { useEffect, useMemo, useState } from 'preact/hooks'
import { useLocation, useRoute } from 'preact-iso'
import { forWeek, Program } from '../core/program'
import { Progression, type Suggestion } from '../core/progression'
import { Workout, type SetValues } from '../core/workout'
import { cardLoading, loadingApplies, PIN, PLATE, targetsFor } from '../core/machine'
import { Body } from '../core/body'
import { db, stamp, uuid, type Exercise, type PlannedExercise, type SessionExercise, type SetEntry, type WeekRule, type WorkoutSession } from '../data/db'
import * as repo from '../data/sessions'
import { useLive } from '../ui/live'
import { closeRest, flash, now, openRest, rest, startRest, takeRest, toggleRest, stopRest } from '../ui/rest'
import { useWakeLock } from '../ui/wakeLock'
import { Stepper, KeypadSheet } from '../ui/controls'
import { Button, Card, Checkbox, Chip, Dialog, IconButton, Menu, SnackbarHost, Spinner, TextField, haptic, showSnackbar, useLongPress, snack } from '../ui/m3'
import { Thumb, targetText } from './train'

/** Port of Android feature/session/SessionScreen.kt and SessionViewModel.kt. */
interface CardUi {
  card: SessionExercise; exercise: Exercise; sets: SetEntry[]; planned: PlannedExercise | null; plannedSets: number
  lastTime: SetEntry[]; suggestion: Suggestion | null; loading: string | null; bodyweightKg: number | null
}
interface SessionUi { session: WorkoutSession; rule: WeekRule | null; cards: CardUi[] }

/** Everything the screen shows, recomputed when any of it changes. */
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

export function restGuide(minSec: number, maxSec: number): string {
  return minSec % 60 === 0 && maxSec % 60 === 0 ? `${minSec / 60}–${maxSec / 60} min` : `${Workout.formatKg(minSec / 60)}–${Workout.formatKg(maxSec / 60)} min`
}

interface Summary { minutes: number; sets: number; volumeKg: number; records: string[] }

/** Finish dialog numbers, with new heaviest and est. 1RM records against earlier workouts. */
async function summary(u: SessionUi): Promise<Summary> {
  const records: string[] = []
  let sets = 0
  const all: [string, SetValues][] = []
  const weighIns = (await db.BodyWeight.orderBy('date').toArray()).map((w) => [w.date, w.kg] as [string, number])
  for (const c of u.cards) {
    const working = c.sets.filter((s) => s.type !== 'warmup')
    if (working.length === 0) continue
    const ex = c.exercise
    // Bodyweight exercises save the added weight only; records and volume count body weight too.
    const load = (s: SetEntry) => Workout.load(s.weightKg, ex.isBodyweight ? Body.weightOn(weighIns, s.date) : null)
    sets += working.length
    all.push(...working.map((s) => [s.type, { weightKg: load(s), reps: s.reps }] as [string, SetValues]))
    const maxW = Math.max(...working.map(load))
    const maxE = Math.max(...working.map((s) => Workout.e1rm(load(s), s.reps)))
    const past = (await db.SetEntry.where('[exerciseId+date]').between([ex.id, ''], [ex.id, u.session.date]).toArray())
      .filter((s) => s.date < u.session.date && s.type !== 'warmup' && (s.loading ?? null) === c.loading)
    if (past.length > 0) {
      const bestW = Math.max(...past.map(load)), bestE = Math.max(...past.map((s) => Workout.e1rm(load(s), s.reps)))
      if (maxW > bestW) records.push(`${ex.name}: heaviest ${Workout.formatKg(maxW)} kg`)
      if (maxE > bestE + 1e-9) records.push(`${ex.name}: best est. 1RM ${Workout.formatKg(Math.round(maxE * 10) / 10)} kg`)
    }
  }
  return { minutes: Math.floor((Date.now() - u.session.startedAt) / 60000), sets, volumeKg: Workout.volume(all), records }
}

export function Session() {
  const { params } = useRoute()
  const { route } = useLocation()
  const ui = useLive(() => load(params.id), [params.id])
  const [sum, setSum] = useState<Summary | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => () => { snack.value = null }, []) // the session's snackbars belong to this screen, as on Android
  // The screen stays on during a session.
  useWakeLock(!!ui)
  const open = ui && ui.session.finishedAt == null
  useEffect(() => { if (open) openRest(params.id); else if (ui) closeRest(params.id) }, [open, params.id])
  if (ui === undefined) return <Spinner />
  if (ui === null) return <div class="page"><p class="body-m">This workout was deleted.</p></div>
  const leave = () => (history.length > 1 ? history.back() : route('/today'))

  return <>
    <div class="session-list">
      {ui.rule?.message && <p class="body-m semibold">{ui.rule.message}</p>}
      {ui.cards.map((c, index) => <ExerciseCard key={c.card.id} c={c} ui={ui} index={index} />)}
      <div class="col">
        <Button big wide onClick={async () => setSum(await summary(ui))}>Finish workout</Button>
        <Button variant="text" danger wide style={{ marginTop: 4 }} onClick={() => setConfirmDelete(true)}>Delete workout</Button>
      </div>
    </div>
    <div class="session-bottom">
      <SnackbarHost class="in-session" />
      <RestBar />
    </div>
    {confirmDelete && <Dialog title="Delete this workout?" onDismiss={() => setConfirmDelete(false)}
      buttons={<>
        <Button variant="text" onClick={() => setConfirmDelete(false)}>Cancel</Button>
        <Button variant="text" danger onClick={async () => { setConfirmDelete(false); closeRest(ui.session.id); await repo.deleteSession(ui.session.id); leave() }}>Delete</Button>
      </>}>
      Removes the workout and its {ui.cards.reduce((n, c) => n + c.sets.length, 0)} logged sets from your history, stats and progression. This can't be undone.
    </Dialog>}
    {sum && <FinishDialog s={sum} session={ui.session} onDismiss={() => setSum(null)}
      onSave={async (notes, rating) => { await repo.finish(ui.session.id, notes, rating); closeRest(ui.session.id); leave() }} />}
  </>
}

function RestBar() {
  const r = rest.value
  if (!r || (r.startedAt == null && r.pendingSeconds == null)) return null
  const running = r.startedAt != null
  const elapsed = running ? Workout.formatSeconds(Math.max(0, Math.floor((now.value - r.startedAt!) / 1000))) : ''
  return <div class={`restbar${running ? ' resting' : ''}${flash.value ? ' flash' : ''}`} role="timer" aria-live="off">
    <span class={running ? 'headline-s grow' : 'title-m grow'}>
      {running ? (r.guide ? `${elapsed} / ${r.guide}` : elapsed) : `Rest ${Workout.formatSeconds(r.pendingSeconds!)} · saved on your next set`}
    </span>
    {running && <Button variant="text" onClick={stopRest}>Stop</Button>}
  </div>
}

function ExerciseCard({ c, ui, index }: { c: CardUi; ui: SessionUi; index: number }) {
  const { route } = useLocation()
  const ex = c.exercise, p = c.planned
  // Rows asked for with "+ Set"; no empty row appears on its own after the last planned set.
  const [wantedRows, setWantedRows] = useState(0)
  const [swapping, setSwapping] = useState(false)
  const rows = Math.max(c.plannedSets, c.sets.length, wantedRows, 1)
  const lastValues = c.lastTime.map((s) => ({ weightKg: s.weightKg, reps: s.reps }))
  const guide = p ? restGuide(p.restMinSec, p.restMaxSec) : null
  const timerRunning = rest.value?.startedAt != null

  const onLog = async (values: SetValues, type: string) => {
    const restSeconds = takeRest()
    const set = await repo.logSet(c.card, ui.session.date, { ...values, type, restSeconds, loading: c.loading })
    startRest(guide, p?.restMinSec ?? null)
    showSnackbar('Set saved', 'Undo', () => void repo.deleteSet(set))
    // Superset: jump to the partner card after logging.
    const group = p?.supersetGroup
    if (group) {
      const n = ui.cards.length
      const partner = Array.from({ length: n - 1 }, (_, i) => (index + i + 1) % n).find((i) => ui.cards[i].planned?.supersetGroup === group)
      if (partner != null) document.getElementById(`card-${ui.cards[partner].card.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }
  const onDelete = (set: SetEntry) => {
    void repo.deleteSet(set)
    showSnackbar('Set deleted', 'Undo', () => void repo.restoreSet(set))
  }

  const rowsUi = []
  let previous: SetValues | null = null
  for (let i = 0; i < rows; i++) {
    const set = c.sets[i]
    let prefill: SetValues
    if (set) prefill = { weightKg: set.weightKg, reps: set.reps }
    else {
      const v = Workout.prefill(i, previous, lastValues, p?.repMin ?? null)
      const suggested = c.suggestion?.weightKg
      // Set 1 takes the suggested weight; after an increase, aim for the bottom of the range.
      prefill = previous == null && suggested != null ? { weightKg: suggested, reps: c.suggestion?.kind === 'Increase' ? p?.repMin ?? v.reps : v.reps } : v
    }
    previous = prefill
    rowsUi.push(<SetRow key={`${set?.id ?? `new${i}`}:${prefill.weightKg}:${prefill.reps}`} number={i + 1} saved={set ?? null} prefill={prefill}
      increment={ex.incrementKg} bodyweight={ex.isBodyweight} isNext={i === c.sets.length} onLog={onLog} onDelete={onDelete} />)
  }

  return <div id={`card-${c.card.id}`} class="card-anchor">
    <Card>
      <div class="row" style={{ alignItems: 'stretch' }}>
        {p?.supersetGroup && <span class="superset" style={{ width: 6, height: 48 }} />}
        <div class="col gap6 pad12 grow">
          <div class="row">
            <button type="button" class="thumb-btn" aria-label={`About ${ex.name}`} onClick={() => route(`/exercise/${encodeURIComponent(ex.id)}`)}><Thumb exercise={ex} size={48} /></button>
            <div class="col grow" style={{ paddingLeft: 10 }}>
              <span class="title-m">{ex.name}</span>
              {p && <span class="body-s">{targetText(p.sets, p.repMin, p.repMax, p.rirMin, p.rirMax, ui.rule)} · {restGuide(p.restMinSec, p.restMaxSec)}</span>}
              {p?.note && <span class="body-s muted">{p.note}</span>}
              {c.loading && <LoadingChips current={c.loading} onPick={(l) => void repo.setLoading(c.card, l)} />}
            </div>
            {/* Only before the first set, so logged sets always belong to the exercise actually done. */}
            {c.sets.length === 0 && <IconButton icon="swap_horiz" label="Swap exercise" size={48} color="var(--text)" onClick={() => setSwapping(true)} />}
            <IconButton icon="timer" label="Rest timer" size={48} color={timerRunning ? 'var(--accent)' : 'var(--text2)'} onClick={() => toggleRest(guide, p?.restMinSec ?? null)} />
          </div>
          {c.lastTime.length > 0 && <span class="body-s">
            Last ({c.lastTime[0].date}): {c.lastTime.map((s) => Workout.formatSet(s.weightKg, s.reps, ex.isBodyweight, c.bodyweightKg)).join(', ')}
          </span>}
          {c.suggestion && p && <SuggestionText s={c.suggestion} p={p} />}
          {rowsUi}
          <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={() => setWantedRows(rows + 1)}>+ Set</Button>
        </div>
      </div>
    </Card>
    {swapping && <SwapDialog current={ex} suggested={p ? [p.exerciseId, ...p.alternatives] : []} canSaveToPlan={p != null}
      onDismiss={() => setSwapping(false)}
      onPick={async (e, alsoInPlan) => {
        setSwapping(false)
        if (!(await db.Exercise.get(e.id))) await db.Exercise.add(e)
        // card.planned holds the shown targets; the plan gets new ones worked out from the saved slot.
        const slot = alsoInPlan && c.card.plannedExerciseId ? await db.PlannedExercise.get(c.card.plannedExerciseId) : undefined
        await repo.swapExercise(c.card, e.id, slot ? targetsFor(slot, (await db.Exercise.get(slot.exerciseId)) ?? null, e) : null)
      }} />}
  </div>
}

function SuggestionText({ s, p }: { s: Suggestion; p: PlannedExercise }) {
  const kg = s.weightKg != null ? Workout.formatKg(s.weightKg) : ''
  const rir = p.rirMin === p.rirMax ? `${p.rirMin}` : `${p.rirMin}–${p.rirMax}`
  const text = {
    NoHistory: `Find a weight you can do for ${p.repMin} reps at ${rir} RIR`,
    Increase: `All sets hit ${p.repMax}: go to ${kg} kg, aim for ${p.repMin}+`,
    Beat: `Try ${kg} kg, beat ${s.repsToBeat.join(', ')}`,
    Learn: `Weeks 1–2: stay at ${kg} kg and stop at 2–3 RIR`,
    Deload: `Deload: ${kg} kg, half the sets, easy reps`,
  }[s.kind]
  return <div class="suggestion">
    <span class="body-m">{text}</span>
    {s.stalled && <span class="body-s">Stalled 3 weeks: swap the variation or add 1–2 sets</span>}
  </div>
}

const SET_TYPES: [string, string, string | null][] = [['normal', 'Normal', null], ['warmup', 'Warm-up', 'W'], ['drop', 'Drop set', 'D'], ['failure', 'To failure', 'F']]

function SetRow({ number, saved, prefill, increment, bodyweight, isNext, onLog, onDelete }: {
  number: number; saved: SetEntry | null; prefill: SetValues; increment: number; bodyweight: boolean; isNext: boolean
  onLog: (v: SetValues, type: string) => void; onDelete: (s: SetEntry) => void
}) {
  const [values, setValues] = useState(prefill)
  const [type, setType] = useState(saved?.type ?? 'normal')
  const [typeMenu, setTypeMenu] = useState(false)
  const [keypad, setKeypad] = useState<'weight' | 'reps' | null>(null)
  const dirty = saved != null && (values.weightKg !== saved.weightKg || values.reps !== saved.reps || type !== saved.type)
  const long = useLongPress(saved ? () => onDelete(saved) : undefined)
  const kg = Workout.formatKg(values.weightKg)
  const short = SET_TYPES.find(([t]) => t === type)?.[2]
  return <div class="set-row" {...long}>
    <div style={{ position: 'relative' }}>
      <button type="button" class="set-type" onClick={() => setTypeMenu(true)} aria-label={`Set ${number} type`}
        style={{ fontWeight: isNext || type === 'failure' ? 700 : 400, color: type === 'failure' ? 'var(--danger)' : undefined }}>{short ?? number}</button>
      {typeMenu && <Menu items={SET_TYPES.map(([t, name]) => [name, () => setType(t)])} onDismiss={() => setTypeMenu(false)} />}
    </div>
    <Stepper class="w12" text={!bodyweight ? kg : values.weightKg === 0 ? 'BW' : `BW+${kg}`}
      onMinus={() => setValues({ ...values, weightKg: Workout.step(values.weightKg, increment, -1) })}
      onPlus={() => setValues({ ...values, weightKg: Workout.step(values.weightKg, increment, 1) })}
      onTapValue={() => setKeypad('weight')} minusLabel="Less weight" plusLabel="More weight" />
    <Stepper class="w10" text={`${values.reps}`}
      onMinus={() => setValues({ ...values, reps: Math.max(0, values.reps - 1) })}
      onPlus={() => setValues({ ...values, reps: values.reps + 1 })}
      onTapValue={() => setKeypad('reps')} minusLabel="Fewer reps" plusLabel="More reps" />
    <IconButton icon="check" label="Log set" variant="filled" size={48} class={saved && !dirty ? 'confirmed' : undefined}
      onClick={() => { haptic(); if (!saved) onLog(values, type); else if (dirty) void repo.updateSet(saved, { weightKg: values.weightKg, reps: values.reps, type }) }} />
    {keypad && <KeypadSheet
      title={keypad === 'weight' ? 'Weight (kg)' : 'Reps'}
      initial={keypad === 'weight' ? kg : `${values.reps}`}
      allowDecimal={keypad === 'weight'}
      sameAsLast={keypad === 'weight' ? Workout.formatKg(prefill.weightKg) : `${prefill.reps}`}
      failure={keypad === 'weight' ? null : type === 'failure'}
      onDismiss={() => setKeypad(null)}
      onDone={(text, failure) => {
        const n = Number(text)
        if (keypad === 'weight') setValues({ ...values, weightKg: text && Number.isFinite(n) ? n : values.weightKg })
        else setValues({ ...values, reps: text && Number.isInteger(n) ? n : values.reps })
        if (failure === true) setType('failure'); else if (failure === false && type === 'failure') setType('normal')
        setKeypad(null)
      }} />}
  </div>
}

/** Pin- or plate-loaded machine; switching changes last time, the suggestion and PRs to that loading's history. */
export function LoadingChips({ current, onPick }: { current: string; onPick: (l: string) => void }) {
  return <div class="row gap6" style={{ paddingTop: 2 }}>
    {[[PIN, 'Pin-loaded'], [PLATE, 'Plate-loaded']].map(([v, label]) => <Chip key={v} selected={current === v} onClick={() => { if (current !== v) onPick(v) }}>{label}</Chip>)}
  </div>
}

const searchText = (e: Exercise) => [e.name, e.equipment, ...e.primaryMuscles].join(' ').toLowerCase()

/** Pick any exercise to do instead: the plan's alternatives first, then ones for the same muscles. Or make a new one. */
function SwapDialog({ current, suggested, canSaveToPlan, onDismiss, onPick }: {
  current: Exercise; suggested: string[]; canSaveToPlan: boolean; onDismiss: () => void; onPick: (e: Exercise, alsoInPlan: boolean) => void
}) {
  const exercises = useLive(() => db.Exercise.orderBy('name').toArray(), [])
  const [query, setQuery] = useState('')
  const [alsoInPlan, setAlsoInPlan] = useState(false)
  const [creating, setCreating] = useState(false)
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const main = current.primaryMuscles[0]
    const rank = (e: Exercise) => { const i = suggested.indexOf(e.id); return i >= 0 ? i : e.primaryMuscles[0] === main ? suggested.length : suggested.length + 1 }
    return (exercises ?? []).filter((e) => e.id !== current.id && words.every((w) => searchText(e).includes(w)))
      .map((e, i) => [e, rank(e), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([e]) => e) // stable: name order kept within each group
  }, [query, exercises])
  if (creating) {
    const name = query.trim()
    return <NewExerciseDialog initialName={name.charAt(0).toUpperCase() + name.slice(1)} initialMuscle={current.primaryMuscles[0] ?? null}
      onDismiss={() => setCreating(false)} onCreate={(e) => onPick(e, alsoInPlan)} />
  }
  return <Dialog title={`Swap ${current.name}`} onDismiss={onDismiss}
    buttons={<><Button variant="text" onClick={onDismiss}>Cancel</Button><Button variant="text" onClick={() => setCreating(true)}>New exercise</Button></>}>
    <div class="col gap8" style={{ color: 'var(--text)' }}>
      <TextField label="Search exercises" value={query} onInput={setQuery} hint={'Name, muscle or equipment, e.g. "chest machine"'} />
      {canSaveToPlan && <div class="row row-click" onClick={() => setAlsoInPlan(!alsoInPlan)}>
        <Checkbox checked={alsoInPlan} /><span class="body-m">Use it on this day from now on</span>
      </div>}
      <div class="swap-list">
        {shown.slice(0, 150).map((e) => <button type="button" key={e.id} class="row-click row" style={{ padding: '6px 0' }} onClick={() => onPick(e, alsoInPlan)}>
          <Thumb exercise={e} size={40} />
          <div class="col" style={{ paddingLeft: 10 }}>
            <span class="body-l">{e.name}</span>
            {suggested.includes(e.id)
              ? <span class="body-s primary">Suggested alternative</span>
              : <span class="body-s muted">{[...e.primaryMuscles.slice(0, 1), e.equipment].join(' · ')}</span>}
          </div>
        </button>)}
        {exercises && shown.length === 0 && <p class="body-m" style={{ padding: '8px 0' }}>No match. Tap New exercise to add it.</p>}
      </div>
    </div>
  </Dialog>
}

const MUSCLES = ['chest', 'lats', 'middle back', 'lower back', 'traps', 'shoulders', 'biceps', 'triceps', 'forearms',
  'quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'abdominals']
const EQUIPMENT = ['machine', 'cable', 'barbell', 'dumbbell', 'body only', 'other']

/** A user-made exercise: name, main muscle and equipment. History, swap and progress treat it like a built-in one. */
function NewExerciseDialog({ initialName, initialMuscle, onDismiss, onCreate }: {
  initialName: string; initialMuscle: string | null; onDismiss: () => void; onCreate: (e: Exercise) => void
}) {
  const [name, setName] = useState(initialName)
  const [muscle, setMuscle] = useState(initialMuscle && MUSCLES.includes(initialMuscle) ? initialMuscle : MUSCLES[0])
  const [equipment, setEquipment] = useState(EQUIPMENT[0])
  return <Dialog title="New exercise" onDismiss={onDismiss}
    buttons={<>
      <Button variant="text" onClick={onDismiss}>Cancel</Button>
      <Button variant="text" disabled={!name.trim()} onClick={() => onCreate({
        id: uuid(), name: name.trim(), primaryMuscles: [muscle], secondaryMuscles: [], equipment, category: 'strength', instructions: [], images: [],
        incrementKg: equipment === 'machine' ? 5 : equipment === 'dumbbell' ? 2 : 2.5, isUnilateral: false, isBodyweight: equipment === 'body only',
        source: 'user', datasetId: null, ...stamp(),
      })}>Save</Button>
    </>}>
    <div class="col gap8" style={{ color: 'var(--text)' }}>
      <TextField label="Exercise name" value={name} onInput={setName} />
      <h3 class="title-s">Main muscle</h3>
      <div class="chips">{MUSCLES.map((m) => <Chip key={m} selected={muscle === m} onClick={() => setMuscle(m)}>{m}</Chip>)}</div>
      <h3 class="title-s">Equipment</h3>
      <div class="chips">{EQUIPMENT.map((q) => <Chip key={q} selected={equipment === q} onClick={() => setEquipment(q)}>{q}</Chip>)}</div>
    </div>
  </Dialog>
}

function FinishDialog({ s, session, onDismiss, onSave }: { s: Summary; session: WorkoutSession; onDismiss: () => void; onSave: (notes: string, rating: number | null) => void }) {
  const [notes, setNotes] = useState(session.notes ?? '')
  const [rating, setRating] = useState<number | null>(session.rating)
  return <Dialog title="Workout done" onDismiss={onDismiss}
    buttons={<><Button variant="text" onClick={onDismiss}>Keep training</Button><Button onClick={() => onSave(notes, rating)}>Save</Button></>}>
    <div class="col gap8">
      <p>{s.minutes} min · {s.sets} sets · {Workout.formatKg(Math.round(s.volumeKg))} kg volume</p>
      {s.records.length > 0 && <>
        <p class="semibold">New records</p>
        {s.records.map((r) => <p key={r} class="body-s">{r}</p>)}
      </>}
      <p>How did it feel?</p>
      <div class="row gap4">{[1, 2, 3, 4, 5].map((r) => <Chip key={r} selected={rating === r} onClick={() => setRating(rating === r ? null : r)}>{r}</Chip>)}</div>
      <TextField label="Notes" value={notes} onInput={setNotes} />
    </div>
  </Dialog>
}


