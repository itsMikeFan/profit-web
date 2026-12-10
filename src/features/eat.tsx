import { useState } from 'preact/hooks'
import { useLocation } from 'preact-iso'
import { signal } from '@preact/signals'
import { addDays, shortDate } from '../core/dates'
import { Nutrition, plus, times, ZERO, type Macros, type RecipeTotals } from '../core/nutrition'
import type { FoodLogEntry, FoodUnit, Recipe } from '../data/db'
import { changeGrams, copyPreviousDay, currentTarget, deleteEntry, entryMacros, logOn, quickAdd, restoreEntry, saveSlotAsMeal, SLOT_NAMES, SLOTS, weekAverage, type FoodWithUnits } from '../data/food'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'
import { parseNumber, Stepper } from '../ui/controls'
import { Button, Card, Chip, CircularProgress, Dialog, Divider, IconButton, LinearProgress, Spinner, TextField, showSnackbar, useLongPress } from '../ui/m3'

/** Port of Android feature/eat/EatScreen.kt and Dialogs.kt. State the Eat screens share, like EatViewModel. */
export const eatDate = signal(gymToday.value)
/** Barcode just read by the scanner, picked up by the add-food screen. */
export const scanned = signal<string | null>(null)
/** Open Food Facts result waiting for the user to confirm it on the food editor. */
export const draft = signal<FoodWithUnits | null>(null)
/** Food just saved from the add-food flow, to open its amount picker. */
export const justSaved = signal<string | null>(null)

/** Over target shows amber, not red: a bulk often runs over. */
const OVER = 'var(--caution)'

export function Eat() {
  const { route } = useLocation()
  const date = eatDate.value
  const log = useLive(() => logOn(date), [date])
  const target = useLive(() => currentTarget(date), [date])
  const week = useLive(() => weekAverage(date), [date])
  const [editing, setEditing] = useState<FoodLogEntry | null>(null)
  const [quickSlot, setQuickSlot] = useState<string | null>(null)
  const [saveMealSlot, setSaveMealSlot] = useState<string | null>(null)
  if (!log || target === undefined) return <Spinner />
  const total = log.reduce((a, e) => plus(a, entryMacros(e)), ZERO)
  return <div class="page" style={{ gap: 10 }}>
    <div class="row">
      <IconButton icon="keyboard_arrow_left" label="Previous day" size={48} color="var(--text)" onClick={() => { eatDate.value = addDays(date, -1) }} />
      <span class="title-m grow">{date === gymToday.value ? 'Today' : shortDate(date)}</span>
      <IconButton icon="keyboard_arrow_right" label="Next day" size={48} color="var(--text)" onClick={() => { eatDate.value = addDays(date, 1) }} />
    </div>
    {target && <TotalsCard total={total} target={target} week={week ?? null} />}
    {SLOTS.map((slot) => {
      const entries = log.filter((e) => e.slot === slot)
      return <div class="col gap10" key={slot}>
        <div class="row">
          <h2 class="title-m grow">{SLOT_NAMES[slot]}</h2>
          {entries.length > 0 && <span class="body-s">{Nutrition.fmt(entries.reduce((a, e) => a + e.kcal, 0))} kcal</span>}
          <IconButton icon="add" label={`Add food to ${SLOT_NAMES[slot]}`} size={48} color="var(--text)" onClick={() => route(`/eat/add/${slot}`)} />
        </div>
        {entries.map((e) => <EntryRow key={e.id} e={e} onEdit={() => { if (e.grams != null) setEditing(e) }} />)}
        {entries.some((e) => e.foodId != null || e.recipeId != null) && <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={() => setSaveMealSlot(slot)}>Save as meal</Button>}
        <Divider />
      </div>
    })}
    <div class="col gap8">
      <div class="row gap8">
        <Button variant="outlined" onClick={() => void copyPreviousDay(date)}>Copy yesterday</Button>
        <Button variant="outlined" onClick={() => setQuickSlot('snack')}>Quick add</Button>
      </div>
      <div class="row gap8">
        <Button variant="text" onClick={() => route('/foods')}>My foods</Button>
        <Button variant="text" onClick={() => route('/recipes')}>Recipes</Button>
      </div>
    </div>
    {editing && <GramsDialog title={editing.label} initial={editing.grams ?? 100} onDismiss={() => setEditing(null)}
      onSave={(g) => { void changeGrams(editing, g); setEditing(null) }} />}
    {saveMealSlot && <SaveMealDialog onDismiss={() => setSaveMealSlot(null)} onSave={(name) => { void saveSlotAsMeal(log, saveMealSlot, name); setSaveMealSlot(null) }} />}
    {quickSlot && <QuickAddDialog initialSlot={quickSlot} onDismiss={() => setQuickSlot(null)}
      onSave={(label, m, s) => { void quickAdd(label, m, s, date); setQuickSlot(null) }} />}
  </div>
}

function EntryRow({ e, onEdit }: { e: FoodLogEntry; onEdit: () => void }) {
  const long = useLongPress(() => {
    void deleteEntry(e)
    showSnackbar('Entry deleted', 'Undo', () => void restoreEntry(e))
  })
  const amount = e.grams != null ? `${Nutrition.fmt(e.grams)} g` : e.servings != null ? `${Nutrition.fmt(e.servings)} serving(s)` : null
  return <button type="button" class="row-click row" style={{ padding: '6px 0' }} onClick={onEdit} {...long}>
    <div class="col grow">
      <span class="body-l">{e.label}</span>
      {amount && <span class="body-s">{amount}</span>}
    </div>
    <span class="body-s">{Nutrition.fmt(e.kcal)} kcal · {Nutrition.fmt(e.protein)} P</span>
  </button>
}

function TotalsCard({ total, target, week }: { total: Macros; target: Macros; week: Macros | null }) {
  const over = total.kcal > target.kcal
  return <Card>
    <div class="row pad16">
      <CircularProgress value={total.kcal / target.kcal} color={over ? OVER : undefined}>
        <span class="title-l semibold">{Nutrition.fmt(total.kcal)}</span>
        <span class="label-s">/ {Nutrition.fmt(target.kcal)} kcal</span>
        {over && <span class="label-s" style={{ color: OVER }}>Over</span>}
      </CircularProgress>
      <div class="col grow gap6" style={{ paddingLeft: 16 }}>
        <MacroBar label="Protein" value={total.protein} target={target.protein} color="var(--map0)" />
        <MacroBar label="Carbs" value={total.carbs} target={target.carbs} color="var(--map5)" />
        <MacroBar label="Fat" value={total.fat} target={target.fat} color="var(--map2)" />
        {week && <span class="label-s">7-day avg: {Nutrition.fmt(week.kcal)} kcal · {Nutrition.fmt(week.protein)} g protein</span>}
      </div>
    </div>
  </Card>
}

function MacroBar({ label, value, target, color }: { label: string; value: number; target: number; color: string }) {
  const over = value > target
  return <div class="col gap4">
    <div class="row label-m">
      <span style={{ width: 60, flex: 'none' }}>{label}</span>
      <span>{Nutrition.fmt(value)} / {Nutrition.fmt(target)} g</span>
      {/* Colour alone isn't enough to signal "over" (and High Contrast's accent is the same yellow). */}
      {over && <span style={{ color: OVER }}>&nbsp;· Over</span>}
    </div>
    <LinearProgress value={target > 0 ? value / target : 0} color={over ? OVER : color} track={`color-mix(in srgb, ${color} 20%, transparent)`} />
  </div>
}

function SaveMealDialog({ onDismiss, onSave }: { onDismiss: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('')
  return <Dialog title="Save as meal" onDismiss={onDismiss}
    buttons={<><Button variant="text" onClick={onDismiss}>Cancel</Button><Button disabled={!name.trim()} onClick={() => onSave(name.trim())}>Save</Button></>}>
    <div class="col"><TextField label="Name" value={name} onInput={setName} autoFocus /></div>
  </Dialog>
}

export function NumberField({ label, value, onInput, class: c }: { label: string; value: string; onInput: (v: string) => void; class?: string }) {
  return <TextField class={c} label={label} value={value} onInput={onInput} decimal error={value.trim() !== '' && parseNumber(value) == null} />
}

export function GramsDialog({ title, initial, onDismiss, onSave }: { title: string; initial: number; onDismiss: () => void; onSave: (g: number) => void }) {
  const [text, setText] = useState(Nutrition.fmt(initial))
  return <Dialog title={title} onDismiss={onDismiss}
    buttons={<><Button variant="text" onClick={onDismiss}>Cancel</Button>
      <Button onClick={() => { const g = parseNumber(text); if (g != null && g > 0) onSave(g) }}>Save</Button></>}>
    <div class="col"><NumberField label="Grams" value={text} onInput={setText} /></div>
  </Dialog>
}

/** Amount picker: a stepper on the chosen unit (grams or a named portion) with a live macro preview. */
export function AmountDialog({ name, per100, units, onDismiss, onSave }: {
  name: string; per100: Macros; units: FoodUnit[]; onDismiss: () => void; onSave: (grams: number) => void
}) {
  const [unit, setUnit] = useState<FoodUnit | null>(units[0] ?? null) // null = grams
  const [amount, setAmount] = useState(units.length === 0 ? 100 : 1)
  const grams = unit ? unit.grams * amount : amount
  const m = Nutrition.forGrams(per100, grams)
  const step = unit == null ? 10 : 0.5
  return <Dialog title={name} onDismiss={onDismiss}
    buttons={<><Button variant="text" onClick={onDismiss}>Cancel</Button><Button onClick={() => onSave(grams)}>Save</Button></>}>
    <div class="col gap10" style={{ color: 'var(--text)' }}>
      <div class="chips">
        <Chip selected={unit == null} onClick={() => { if (unit) { setAmount(grams); setUnit(null) } }}>g</Chip>
        {units.map((u) => <Chip key={u.id} selected={unit?.id === u.id} onClick={() => { if (unit?.id !== u.id) { setAmount(1); setUnit(u) } }}>{u.label}</Chip>)}
      </div>
      <Stepper text={Nutrition.fmt(amount)} onMinus={() => setAmount(Math.max(step, amount - step))} onPlus={() => setAmount(amount + step)}
        minusLabel="Less" plusLabel="More" />
      <p class="body-m">{Nutrition.fmt(grams)} g · {Nutrition.fmt(m.kcal)} kcal · P {Nutrition.fmt(m.protein)} · C {Nutrition.fmt(m.carbs)} · F {Nutrition.fmt(m.fat)}</p>
    </div>
  </Dialog>
}

export function QuickAddDialog({ initialSlot, onDismiss, onSave }: { initialSlot: string; onDismiss: () => void; onSave: (label: string, m: Macros, slot: string) => void }) {
  const [label, setLabel] = useState('')
  const [v, setV] = useState(['', '', '', ''])
  const [slot, setSlot] = useState(initialSlot)
  const k = parseNumber(v[0])
  const field = (i: number, name: string, c?: string) => <NumberField class={c} label={name} value={v[i]} onInput={(x) => { const n = [...v]; n[i] = x; setV(n) }} />
  return <Dialog title="Quick add" onDismiss={onDismiss}
    buttons={<><Button variant="text" onClick={onDismiss}>Cancel</Button>
      <Button disabled={k == null || k < 0} onClick={() => onSave(label.trim() || 'Quick add',
        { kcal: k ?? 0, protein: parseNumber(v[1]) ?? 0, carbs: parseNumber(v[2]) ?? 0, fat: parseNumber(v[3]) ?? 0 }, slot)}>Save</Button></>}>
    <div class="col gap6" style={{ color: 'var(--text)' }}>
      <TextField label="Label" value={label} onInput={setLabel} />
      {field(0, 'kcal')}
      <div class="row gap6">{field(1, 'Protein g', 'grow')}{field(2, 'Carbs g', 'grow')}{field(3, 'Fat g', 'grow')}</div>
      <div class="chips">{SLOTS.map((s) => <Chip key={s} selected={slot === s} onClick={() => setSlot(s)}>{SLOT_NAMES[s]}</Chip>)}</div>
    </div>
  </Dialog>
}

/** Log a recipe by servings, or by grams when the cooked weight is known. */
export function RecipeAmountDialog({ recipe, totals, onDismiss, onSave }: {
  recipe: Recipe; totals: RecipeTotals; onDismiss: () => void; onSave: (servings: number | null, grams: number | null) => void
}) {
  const [byGrams, setByGrams] = useState(false)
  const [amount, setAmount] = useState('1')
  const v = parseNumber(amount)
  const m = v != null ? (byGrams ? Nutrition.forGrams(totals.per100, v) : times(totals.perServing, v)) : null
  return <Dialog title={recipe.name} onDismiss={onDismiss}
    buttons={<><Button variant="text" onClick={onDismiss}>Cancel</Button>
      <Button disabled={v == null || v <= 0} onClick={() => (byGrams ? onSave(null, v) : onSave(v, null))}>Save</Button></>}>
    <div class="col gap8" style={{ color: 'var(--text)' }}>
      {recipe.cookedWeightG != null && <div class="row gap6">
        <Chip selected={!byGrams} onClick={() => { setByGrams(false); setAmount('1') }}>Servings</Chip>
        <Chip selected={byGrams} onClick={() => { setByGrams(true); setAmount('250') }}>g</Chip>
      </div>}
      <NumberField label={byGrams ? 'Grams' : 'Servings'} value={amount} onInput={setAmount} />
      {m && <p class="body-m">{Nutrition.fmt(m.kcal)} kcal · {Nutrition.fmt(m.protein)} P</p>}
    </div>
  </Dialog>
}

export function RecipeLine({ t }: { t: RecipeTotals }) {
  const m = t.perServing
  return <span class="body-s">Per serving: {Nutrition.fmt(m.kcal)} kcal · P {Nutrition.fmt(m.protein)} · C {Nutrition.fmt(m.carbs)} · F {Nutrition.fmt(m.fat)}</span>
}
