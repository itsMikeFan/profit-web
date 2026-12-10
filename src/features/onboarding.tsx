import { useEffect, useState } from 'preact/hooks'
import { PlanBuilder, Quiz, Targets, defaultAnswers, type About, type Answers, type Goal, type Library, type PlanDraft } from '../core/planBuilder'
import { weekdayName } from '../core/dates'
import { loadLibrary, loadProgram, saveTargets, savePlan, seedBuiltinPlan } from '../data/seed'
import { onboarding, onboardingAnswers } from '../data/settings'
import { gymToday } from '../ui/today'
import { RestoreButton } from './settings'
import { db } from '../data/db'

const GOALS: [Goal, string][] = [['Muscle', 'Build muscle'], ['FatLoss', 'Lose fat'], ['Strength', 'Get stronger'], ['Fitness', 'General fitness']]
const EXPERIENCE = ['New, or under 6 months', '6 months to 2 years', 'Over 2 years']
const ITEMS: [string, string][] = [
  ['barbell', 'Barbell'], ['rack', 'Squat rack'], ['bench', 'Bench'], ['dumbbells', 'Dumbbells'], ['ez_bar', 'EZ curl bar'], ['cable', 'Cable station'],
  ['machines', 'Weight machines'], ['smith', 'Smith machine'], ['pullup_bar', 'Pull-up bar'], ['dip_station', 'Dip station'], ['kettlebell', 'Kettlebell'],
]
const JOINTS: [string, string][] = [['shoulder', 'Shoulder'], ['elbow', 'Elbow'], ['wrist', 'Wrist'], ['lower_back', 'Lower back'], ['knee', 'Knee'], ['hip', 'Hip']]
const MUSCLES: Record<string, string> = { chest: 'Chest', back: 'Back', quads: 'Quads', hamstrings: 'Hamstrings', glutes: 'Glutes', side_delts: 'Side delts', rear_delts: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps', calves: 'Calves', abs: 'Abs', lower_back: 'Lower back' }
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Android answers JSON: goal as the enum name, about left out when skipped. */
export const answersToJson = (a: Answers) => ({ ...a, about: a.about ?? undefined })

/** Fresh install: welcome (quiz, built-in plan, restore). From Settings: the quiz only, [onDone] goes back. */
export function Onboarding({ firstRun, onDone }: { firstRun: boolean; onDone?: () => void }) {
  const [step, setStep] = useState(firstRun ? 0 : 1)
  const [a, setA] = useState<Answers>(defaultAnswers)
  const [lib, setLib] = useState<Library>()
  const [about, setAbout] = useState({ male: true, age: '', height: '', weight: '', activity: 0 })
  const [replaceTargets, setReplaceTargets] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  useEffect(() => { loadLibrary().then(setLib).catch((e) => setProblem(String(e))) }, [])

  const trainingDays = Quiz.trainingDays(a.days, a.experience)
  const update = (next: Answers) => {
    const td = Quiz.trainingDays(next.days, next.experience)
    setA(next.weekdays.length === td ? next : { ...next, weekdays: Quiz.defaultWeekdays(td) })
  }
  const aboutOrNull = (): About | null => {
    const age = Number(about.age), heightCm = Number(about.height), weightKg = Number(about.weight)
    return age >= 14 && age <= 100 && heightCm >= 120 && heightCm <= 230 && weightKg >= 35 && weightKg <= 250 ? { male: about.male, age, heightCm, weightKg, activity: about.activity } : null
  }
  const run = async (f: () => Promise<void>) => {
    setBusy(true); setProblem(undefined)
    try { await f() } catch (e) { setProblem(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const draft: PlanDraft | null = step === 8 && lib ? PlanBuilder.build(lib, a) : null

  const save = () => run(async () => {
    await savePlan(draft!, gymToday.value)
    onboardingAnswers.value = answersToJson(a)
    if (a.about && (firstRun || replaceTargets)) await saveTargets(Targets.calc(a.about, a.goal, draft!.days.length), a.about.weightKg, gymToday.value)
    if (firstRun) onboarding.value = 'done'
    onDone?.()
  })
  const useBuiltin = () => run(async () => { await seedBuiltinPlan(await loadProgram(), gymToday.value); onboarding.value = 'done' })

  const choice = (label: string, selected: boolean, onClick: () => void) => (
    <label class="choice" key={label}><input type="radio" checked={selected} onChange={onClick} /> {label}</label>
  )
  const check = (label: string, checked: boolean, onChange: (on: boolean) => void) => (
    <label class="choice" key={label}><input type="checkbox" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} /> {label}</label>
  )

  const next = () => {
    if (step === 7) setA({ ...a, about: aboutOrNull() })
    setStep(step + 1)
  }

  return (
    <div class="page onboarding">
      {step > 0 && <progress max={8} value={step} />}
      {step === 0 && <>
        <h1>Welcome to ProFit</h1>
        <p>Answer 7 quick questions and ProFit builds a training plan that fits your goal, schedule, equipment and any sore spots. It works offline.</p>
        <p class="hint">Your workouts are saved only on this phone. Deleting the ProFit icon deletes them, so make a backup now and then (Settings).</p>
        <button class="primary wide" disabled={busy} onClick={() => setStep(1)}>Find my plan</button>
        <button class="text" disabled={busy} onClick={useBuiltin}>Use the built-in Upper/Lower plan</button>
        <RestoreButton label="Restore from backup" onRestored={async () => {
          if (await db.Plan.count() === 0) throw new Error('That backup has no training plan.')
          onboarding.value = 'existing'
        }} />
      </>}
      {step === 1 && <Question title="What's your main goal?">{GOALS.map(([g, l]) => choice(l, a.goal === g, () => update({ ...a, goal: g })))}</Question>}
      {step === 2 && <Question title="How long have you been lifting regularly?">{EXPERIENCE.map((l, i) => choice(l, a.experience === i, () => update({ ...a, experience: i })))}</Question>}
      {step === 3 && <Question title="How many days a week can you train?">
        {[2, 3, 4, 5, 6].map((d) => choice(`${d} days a week`, a.days === d, () => update({ ...a, days: d })))}
        {a.days > trainingDays && <p class="hint">4 days is plenty to start. Extra days can be cardio or rest.</p>}
      </Question>}
      {step === 4 && <Question title="Which days?">
        <p class="hint">Pick {trainingDays} days.</p>
        <div class="chips">{[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <button key={d} class={a.weekdays.includes(d) ? 'chip on' : 'chip'} aria-pressed={a.weekdays.includes(d)}
            onClick={() => setA({ ...a, weekdays: a.weekdays.includes(d) ? a.weekdays.filter((x) => x !== d) : [...a.weekdays, d].sort() })}>
            {weekdayName(d).slice(0, 3)}</button>))}</div>
      </Question>}
      {step === 5 && <Question title="What equipment do you have?">
        {([[Quiz.FULL_GYM, 'Full gym'], [Quiz.HOME_GYM, 'Barbell and dumbbells (home gym)'], [Quiz.DUMBBELLS, 'Dumbbells and a bench']] as [string[], string][])
          .map(([set, l]) => choice(l, sameSet(a.equipment, set), () => update({ ...a, equipment: [...set] })))}
        <p class="hint">Or tick exactly what you have:</p>
        {ITEMS.map(([item, l]) => check(l, a.equipment.includes(item), (on) => update({ ...a, equipment: on ? [...a.equipment, item] : a.equipment.filter((x) => x !== item) })))}
      </Question>}
      {step === 6 && <Question title="Anything that hurts or that you need to protect?">
        {check('None', a.injuries.length === 0, () => update({ ...a, injuries: [] }))}
        {JOINTS.map(([j, l]) => check(l, a.injuries.includes(j), (on) => update({ ...a, injuries: on ? [...a.injuries, j] : a.injuries.filter((x) => x !== j) })))}
        <p class="hint">ProFit only avoids exercises that commonly load this area. It is not medical advice: if something hurts, stop and see a physio.</p>
      </Question>}
      {step === 7 && <Question title="About you">
        <p class="hint">Used to work out your calorie and macro targets. Skip to keep your current targets.</p>
        <div class="row">{choice('Male', about.male, () => setAbout({ ...about, male: true }))}{choice('Female', !about.male, () => setAbout({ ...about, male: false }))}</div>
        <label class="field">Age (years)<input inputMode="numeric" value={about.age} onInput={(e) => setAbout({ ...about, age: e.currentTarget.value })} /></label>
        <label class="field">Height (cm)<input inputMode="decimal" value={about.height} onInput={(e) => setAbout({ ...about, height: e.currentTarget.value })} /></label>
        <label class="field">Weight (kg)<input inputMode="decimal" value={about.weight} onInput={(e) => setAbout({ ...about, weight: e.currentTarget.value })} /></label>
        <p>Outside the gym, you are…</p>
        {['Mostly sitting', 'On my feet a lot', 'In a physical job'].map((l, i) => choice(l, about.activity === i, () => setAbout({ ...about, activity: i })))}
      </Question>}
      {step === 8 && draft && <Preview draft={draft} a={a} firstRun={firstRun} replaceTargets={replaceTargets} setReplaceTargets={setReplaceTargets} />}
      {problem && <p class="error">{problem}</p>}
      {step > 0 && <div class="actions">
        {step > 1 && <button onClick={() => setStep(step - 1)}>Back</button>}
        {!firstRun && step === 1 && <button onClick={onDone}>Cancel</button>}
        {step === 7 && <button class="text" onClick={() => { setA({ ...a, about: null }); setStep(8) }}>Skip</button>}
        {step === 8
          ? <button class="primary" disabled={busy} onClick={save}>Save plan</button>
          : <button class="primary" disabled={(step === 4 && a.weekdays.length !== trainingDays) || (step === 7 && !aboutOrNull()) || !lib} onClick={next}>Next</button>}
      </div>}
    </div>
  )
}

function Question({ title, children }: { title: string; children: preact.ComponentChildren }) {
  return <><h2>{title}</h2><div class="stack">{children}</div></>
}

function Preview({ draft, a, firstRun, replaceTargets, setReplaceTargets }: { draft: PlanDraft; a: Answers; firstRun: boolean; replaceTargets: boolean; setReplaceTargets: (b: boolean) => void }) {
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => { loadProgram().then((p) => setNames(Object.fromEntries(p.exercises.map((e) => [e.key, e.name])))) }, [])
  const t = a.about ? Targets.calc(a.about, a.goal, draft.days.length) : null
  return <>
    <h2>{draft.template.name}</h2>
    <p class="hint">{draft.template.weeks}-week block that repeats, with deload weeks built in.</p>
    {draft.days.length === 2 && <p class="hint">2 days gets you started; 3 or more days work better.</p>}
    {draft.days.map((d) => <div class="card" key={d.name}>
      <h3>{d.name} · {weekdayName(d.weekday)}</h3>
      <ul>{d.slots.map((s) => <li key={s.exercise}>{names[s.exercise] ?? s.exercise} · {s.sets} × {s.repMin}–{s.repMax}</li>)}</ul>
    </div>)}
    {draft.leftOut.length > 0 && <p class="hint">Left out (nothing safe with your equipment): {draft.leftOut.map((l) => `${l.day} ${l.pattern.replace(/_/g, ' ')}`).join(', ')}</p>}
    <details><summary>Hard sets per week</summary>
      <ul>{Object.entries(draft.weeklySets).filter(([m]) => MUSCLES[m]).map(([m, v]) => <li key={m}>{MUSCLES[m]}: {Math.round(v * 10) / 10}</li>)}</ul>
    </details>
    {t && <div class="card">
      <h3>Daily targets</h3>
      <p>{t.kcal} kcal · {t.protein} g protein · {t.carbs} g carbs · {t.fat} g fat</p>
      <p class="hint">Check your weekly average weight. If it moves faster or slower than planned for 2 to 3 weeks, change calories by about 150.</p>
      {!firstRun && <label class="choice"><input type="checkbox" checked={replaceTargets} onChange={(e) => setReplaceTargets(e.currentTarget.checked)} /> Replace your calorie targets too</label>}
    </div>}
  </>
}
