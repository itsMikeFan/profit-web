import { useState } from 'preact/hooks'
import { BodyPlan } from '../core/body'
import { db } from '../data/db'
import { logWeight } from '../data/seed'
import { currentTarget, saveTarget } from '../data/food'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'
import { WeightChart } from '../ui/chart'
import { Stepper, parseNumber } from '../ui/controls'
import { Button, Card, Dialog, TextField } from '../ui/m3'

/** Port of Android feature/body/BodyWeight.kt. */
const kg = (v: number) => `${v.toFixed(1)} kg`
const useWeights = () => useLive(() => db.BodyWeight.orderBy('date').toArray(), [])

/** Today card: last weigh-in and a one-tap Log weight. */
export function WeightCard() {
  const weights = useWeights()
  const [open, setOpen] = useState(false)
  const today = gymToday.value
  const last = weights?.at(-1)
  return <Card>
    <div class="row pad16">
      <div class="col grow">
        <span class="title-s">Body weight</span>
        <span class="body-l">{!last ? 'No weigh-ins yet' : last.date === today ? `${kg(last.kg)} today` : `Last: ${kg(last.kg)}`}</span>
      </div>
      <Button variant="outlined" onClick={() => setOpen(true)}>Log weight</Button>
    </div>
    {open && <WeightDialog initial={last?.kg ?? 70} onDismiss={() => setOpen(false)} onSave={(v) => { setOpen(false); void logWeight(today, v) }} />}
  </Card>
}

/** Stepper pre-filled with the last value, 0.1 kg steps; tap the value to type it. */
export function WeightDialog({ initial, onDismiss, onSave }: { initial: number; onDismiss: () => void; onSave: (v: number) => void }) {
  const [value, setValue] = useState(Math.round(initial * 10) / 10)
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const parsed = parseNumber(text)
  const typed = parsed != null && parsed >= 20 && parsed <= 400 ? parsed : null
  const step = (d: number) => setValue(Math.round((value + d) * 10) / 10)
  return <Dialog title="Log weight" onDismiss={onDismiss}
    buttons={<>
      <Button variant="text" onClick={onDismiss}>Cancel</Button>
      <Button variant="text" disabled={typing && typed == null} onClick={() => onSave(typing ? typed! : value)}>Save</Button>
    </>}>
    <div class="col" style={{ color: 'var(--text)' }}>
      {typing
        ? <TextField label="Weight (kg)" value={text} onInput={setText} decimal autoFocus error={text.trim() !== '' && parsed == null} />
        : <Stepper text={kg(value)} onMinus={() => step(-0.1)} onPlus={() => step(0.1)} onTapValue={() => { setText(value.toFixed(1)); setTyping(true) }}
            minusLabel="Minus 0.1 kg" plusLabel="Plus 0.1 kg" />}
    </div>
  </Dialog>
}

/** Progress tab block: weight chart with the target band and the weekly check-in. */
export function WeightProgress({ bulkStart }: { bulkStart: string | null }) {
  const weights = useWeights()
  const target = useLive(() => currentTarget(gymToday.value), [gymToday.value])
  const [applied, setApplied] = useState(false)
  if (!weights) return null
  const points = weights.map((w) => [w.date, w.kg] as [string, number])
  if (points.length === 0) return <div class="col gap8"><h2 class="title-m">Body weight</h2><p class="body-m">No weigh-ins yet</p></div>
  const start = bulkStart ?? points[0][0]
  const startWeight = points.find(([d]) => d >= start) ?? points[0]
  const advice = BodyPlan.checkIn(points, gymToday.value, start)
  const gain = (g: number) => `${g >= 0 ? '+' : ''}${g.toFixed(2)} kg`
  return <div class="col gap8">
    <h2 class="title-m">Body weight</h2>
    <WeightChart points={points.slice(-120)} bandStart={startWeight} format={kg} />
    <p class="body-s">Dots: daily weigh-ins. Line: 7-day average. Shaded: target gain of +0.35 to 0.5 kg a week.</p>
    <h3 class="title-s" style={{ paddingTop: 8 }}>Weekly check-in</h3>
    {advice.kind === 'NotEnoughData' && <p class="body-m">Weigh in at least once a week for three weeks to get a check-in.</p>}
    {advice.kind === 'OnTrack' && <p class="body-m">On track: {gain(advice.gainPerWeek)} last week.</p>}
    {(advice.kind === 'AddKcal' || advice.kind === 'RemoveKcal') && <>
      <p class="body-m">{advice.kind === 'AddKcal'
        ? `Gaining slowly (${gain(advice.gainPerWeek)} last week, under +0.25 kg two weeks running). Add 150–200 kcal a day.`
        : `Gaining fast (${gain(advice.gainPerWeek)} last week, over +0.6 kg two weeks running). Remove 150–200 kcal a day.`}</p>
      {applied ? <p class="body-s">Targets saved from today.</p> : target && <Button style={{ alignSelf: 'flex-start' }} onClick={() => {
        // Carbs absorb the change: 150 kcal = 37.5 g carbs.
        const d = advice.kind === 'AddKcal' ? 150 : -150
        void saveTarget({ kcal: target.kcal + d, protein: target.protein, carbs: Math.max(0, target.carbs + d / 4), fat: target.fat })
        setApplied(true)
      }}>{advice.kind === 'AddKcal' ? 'Raise target by 150 kcal' : 'Lower target by 150 kcal'}</Button>}
    </>}
  </div>
}
