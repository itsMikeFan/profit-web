import { useEffect, useState } from 'preact/hooks'
import { PlanBuilder, Quiz, Targets, defaultAnswers, type About, type Answers, type Goal, type Library, type PlanDraft } from '../core/planBuilder'
import { weekdayName } from '../core/dates'
import { loadLibrary, loadProgram, saveTargets, savePlan, seedBuiltinPlan } from '../data/seed'
import { onboarding, onboardingAnswers } from '../data/settings'
import { gymToday } from '../ui/today'
import { RestoreButton } from './settings'
import { db } from '../data/db'
import { Button, Card, Checkbox, Chip, cx, LinearProgress, Radio, TextField } from '../ui/m3'

const GOALS: [Goal, string][] = [['Muscle', 'Build muscle'], ['FatLoss', 'Lose fat'], ['Strength', 'Get stronger'], ['Fitness', 'General fitness']]
const EXPERIENCE = ['New, or under 6 months', '6 months to 2 years', 'Over 2 years']
const ITEMS: [string, string][] = [
  ['barbell', 'Barbell'], ['rack', 'Squat rack'], ['bench', 'Bench'], ['dumbbells', 'Dumbbells'], ['ez_bar', 'EZ curl bar'], ['cable', 'Cable station'],
  ['machines', 'Weight machines'], ['smith', 'Smith machine'], ['pullup_bar', 'Pull-up bar'], ['dip_station', 'Dip station'], ['kettlebell', 'Kettlebell'],
]
const JOINTS: [string, string][] = [['shoulder', 'Shoulder'], ['elbow', 'Elbow'], ['wrist', 'Wrist'], ['lower_back', 'Lower back'], ['knee', 'Knee'], ['hip', 'Hip']]
const MUSCLES: Record<string, string> = { chest: 'Chest', back: 'Back', quads: 'Quads', hamstrings: 'Hamstrings', glutes: 'Glutes', side_delts: 'Side delts', rear_delts: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps', calves: 'Calves', abs: 'Abs', }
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
    <button class="row-click choice" role="radio" aria-checked={selected} key={label} onClick={onClick}><Radio checked={selected} /><span class="body-l">{label}</span></button>
  )
  const check = (label: string, checked: boolean, onChange: (on: boolean) => void) => (
    <button class="row-click choice check" role="checkbox" aria-checked={checked} key={label} onClick={() => onChange(!checked)}><Checkbox checked={checked} /><span class="body-l">{label}</span></button>
  )
  const num = (label: string, key: 'age' | 'height' | 'weight', decimal: boolean) =>
    <TextField label={label} value={about[key]} onInput={(v) => setAbout({ ...about, [key]: v })} numeric={!decimal} decimal={decimal} />

  const next = () => {
    if (step === 7) setA({ ...a, about: aboutOrNull() })
    setStep(step + 1)
  }

  return (
    <div class={cx('page onboarding', firstRun && 'first-run')}>
      {step > 0 && <LinearProgress value={step / 8} />}
      {step === 0 && <>
        <div style={{ height: 32 }} />
        <h1 class="headline-m">Welcome to ProFit</h1>
        <p class="body-l">Answer 7 quick questions and ProFit builds a training plan that fits your goal, schedule, equipment and any sore spots. It works offline.</p>
        <Hint>Your workouts are saved only on this phone. Deleting the ProFit icon deletes them, so make a backup now and then (Settings).</Hint>
        <Button wide disabled={busy} onClick={() => setStep(1)}>Find my plan</Button>
        <Button variant="text" disabled={busy} onClick={useBuiltin}>Use the built-in Upper/Lower plan</Button>
        <RestoreButton label="Restore from backup" onRestored={async () => {
          if (await db.Plan.count() === 0) throw new Error('That backup has no training plan.')
          onboarding.value = 'existing'
        }} />
      </>}
      {step === 1 && <Question title="What's your main goal?">{GOALS.map(([g, l]) => choice(l, a.goal === g, () => update({ ...a, goal: g })))}</Question>}
      {step === 2 && <Question title="How long have you been lifting regularly?">{EXPERIENCE.map((l, i) => choice(l, a.experience === i, () => update({ ...a, experience: i })))}</Question>}
      {step === 3 && <Question title="How many days a week can you train?">
        {[2, 3, 4, 5, 6].map((d) => choice(`${d} days a week`, a.days === d, () => update({ ...a, days: d })))}
        {a.days > trainingDays && <Hint>4 days is plenty to start. Extra days can be cardio or rest.</Hint>}
      </Question>}
      {step === 4 && <Question title="Which days?">
        <Hint>Pick {trainingDays} days.</Hint>
        <div class="chips">{[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <Chip key={d} selected={a.weekdays.includes(d)}
            onClick={() => setA({ ...a, weekdays: a.weekdays.includes(d) ? a.weekdays.filter((x) => x !== d) : [...a.weekdays, d].sort() })}>
            {weekdayName(d).slice(0, 3)}</Chip>))}</div>
      </Question>}
      {step === 5 && <Question title="What equipment do you have?">
        {([[Quiz.FULL_GYM, 'Full gym'], [Quiz.HOME_GYM, 'Barbell and dumbbells (home gym)'], [Quiz.DUMBBELLS, 'Dumbbells and a bench']] as [string[], string][])
          .map(([set, l]) => choice(l, sameSet(a.equipment, set), () => update({ ...a, equipment: [...set] })))}
        <Hint>Or tick exactly what you have:</Hint>
        {ITEMS.map(([item, l]) => check(l, a.equipment.includes(item), (on) => update({ ...a, equipment: on ? [...a.equipment, item] : a.equipment.filter((x) => x !== item) })))}
      </Question>}
      {step === 6 && <Question title="Anything that hurts or that you need to protect?">
        {check('None', a.injuries.length === 0, () => update({ ...a, injuries: [] }))}
        {JOINTS.map(([j, l]) => check(l, a.injuries.includes(j), (on) => update({ ...a, injuries: on ? [...a.injuries, j] : a.injuries.filter((x) => x !== j) })))}
        <Hint>ProFit only avoids exercises that commonly load this area. It is not medical advice: if something hurts, stop and see a physio.</Hint>
      </Question>}
      {step === 7 && <Question title="About you">
        <Hint>Used to work out your calorie and macro targets. Skip to keep your current targets.</Hint>
        <div class="row gap8"><Chip selected={about.male} onClick={() => setAbout({ ...about, male: true })}>Male</Chip><Chip selected={!about.male} onClick={() => setAbout({ ...about, male: false })}>Female</Chip></div>
        {num('Age (years)', 'age', false)}
        {num('Height (cm)', 'height', true)}
        {num('Weight (kg)', 'weight', true)}
        <h3 class="title-s">Outside the gym, you are…</h3>
        {['Mostly sitting', 'On my feet a lot', 'In a physical job'].map((l, i) => choice(l, about.activity === i, () => setAbout({ ...about, activity: i })))}
      </Question>}
      {step === 8 && draft && <Preview draft={draft} a={a} firstRun={firstRun} replaceTargets={replaceTargets} setReplaceTargets={setReplaceTargets} check={check} />}
      {problem && <p class="body-s error">{problem}</p>}
      {step > 0 && <div class="row gap8" style={{ alignItems: 'center' }}>
        {step > 1 && <Button variant="outlined" onClick={() => setStep(step - 1)}>Back</Button>}
        {!firstRun && step === 1 && <Button variant="outlined" onClick={onDone}>Cancel</Button>}
        {step === 8
          ? <Button disabled={busy} onClick={save}>Save plan</Button>
          : <Button disabled={(step === 4 && a.weekdays.length !== trainingDays) || (step === 7 && !aboutOrNull()) || !lib} onClick={next}>Next</Button>}
        {step === 7 && <Button variant="text" onClick={() => { setA({ ...a, about: null }); setStep(8) }}>Skip</Button>}
      </div>}
    </div>
  )
}

const Hint = ({ children }: { children: preact.ComponentChildren }) => <p class="body-s muted">{children}</p>

function Question({ title, children }: { title: string; children: preact.ComponentChildren }) {
  return <><h2 class="headline-s">{title}</h2><div class="col gap4">{children}</div></>
}

const PATTERNS: Record<string, string> = {
  squat: 'Squat', hinge: 'Hip hinge', horizontal_press: 'Chest press', incline_press: 'Chest press', vertical_press: 'Overhead press', horizontal_pull: 'Row',
  vertical_pull: 'Pull-down', single_leg: 'Single-leg exercise', knee_flexion: 'Leg curl', knee_extension: 'Leg extension', hip_extension: 'Hip thrust',
  calf: 'Calf raise', lateral_raise: 'Lateral raise', rear_delt: 'Rear delt', fly: 'Chest fly', biceps: 'Biceps', triceps: 'Triceps',
}

function Preview({ draft, a, firstRun, replaceTargets, setReplaceTargets, check }: {
  draft: PlanDraft; a: Answers; firstRun: boolean; replaceTargets: boolean; setReplaceTargets: (b: boolean) => void
  check: (label: string, checked: boolean, onChange: (on: boolean) => void) => preact.JSX.Element
}) {
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => { loadProgram().then((p) => setNames(Object.fromEntries(p.exercises.map((e) => [e.key, e.name])))) }, [])
  const t = a.about ? Targets.calc(a.about, a.goal, draft.days.length) : null
  const fmt = (v: number) => String(Math.round(v * 10) / 10)
  return <>
    <h2 class="headline-s">{draft.template.name}</h2>
    <Hint>{draft.template.weeks}-week block that repeats, with deload weeks built in.</Hint>
    {draft.days.length === 2 && <Hint>2 days gets you started; 3 or more days work better.</Hint>}
    {draft.days.map((d) => <Card key={d.name}><div class="col gap4 pad16">
      <h3 class="title-m">{weekdayName(d.weekday)} · {d.name}</h3>
      {d.slots.map((s) => <span class="body-m" key={s.exercise}>{names[s.exercise] ?? s.exercise} · {s.sets} × {s.repMin}–{s.repMax}</span>)}
    </div></Card>)}
    {draft.leftOut.length > 0 && <>
      <h3 class="title-m">Left out (nothing safe with your equipment)</h3>
      {draft.leftOut.map((l) => <Hint key={l.day + l.pattern}>{l.day}: {PATTERNS[l.pattern] ?? 'Abs'}</Hint>)}
    </>}
    <h3 class="title-m">Hard sets per week</h3>
    {Object.entries(MUSCLES).filter(([m]) => draft.weeklySets[m] != null).map(([m, l]) => <Hint key={m}>{l}: {fmt(draft.weeklySets[m])}</Hint>)}
    {t && <Card><div class="col gap4 pad16">
      <h3 class="title-m">Daily targets</h3>
      <p class="body-l">{fmt(t.kcal)} kcal · {fmt(t.protein)} g protein · {fmt(t.carbs)} g carbs · {fmt(t.fat)} g fat</p>
      <Hint>Check your weekly average weight. If it moves faster or slower than planned for 2 to 3 weeks, change calories by about 150 in Settings → Daily targets.</Hint>
    </div></Card>}
    {t && !firstRun && check('Replace your calorie targets too', replaceTargets, setReplaceTargets)}
  </>
}
