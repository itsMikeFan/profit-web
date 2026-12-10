import { useEffect, useState } from 'preact/hooks'
import { useLocation, useRoute } from 'preact-iso'
import { Nutrition } from '../core/nutrition'
import type { Food } from '../data/db'
import { allFoods, deleteFood, foodWithUnits, newFood, saveFood } from '../data/food'
import { useLive } from '../ui/live'
import { parseNumber } from '../ui/controls'
import { Button, Checkbox, Divider, IconButton, Spinner, TextField } from '../ui/m3'
import { FoodRow } from './addFood'
import { draft, justSaved, NumberField } from './eat'

/** Port of Android feature/eat/FoodsScreen.kt. */
export function Foods() {
  const { route } = useLocation()
  const foods = useLive(allFoods, [])
  if (!foods) return <Spinner />
  return <div class="page" style={{ gap: 0 }}>
    <Button style={{ alignSelf: 'flex-start' }} onClick={() => route('/food/new')}>New food</Button>
    {foods.map((f) => <div key={f.id}><FoodRow food={f} onClick={() => route(`/food/${encodeURIComponent(f.id)}`)} /><Divider /></div>)}
  </div>
}

/** Create or edit a food (per 100 g), with named portions. "new" = new; "draft" = an Open Food Facts result to confirm. */
export function FoodEdit() {
  const { params, query } = useRoute()
  const id = decodeURIComponent(params.id)
  const fromAddFood = id === 'draft' || query.from === 'add' // the add-food flow opens the amount picker after saving
  const [original, setOriginal] = useState<Food | null>(null)
  const [base, setBase] = useState<Food | null>(null)
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [m, setM] = useState(['', '', '', ''])
  const [barcode, setBarcode] = useState(query.barcode ?? '')
  const [favourite, setFavourite] = useState(false)
  const [units, setUnits] = useState<{ label: string; grams: string }[]>([])
  const [inUse, setInUse] = useState(false)
  const [loaded, setLoaded] = useState(id === 'new')

  useEffect(() => {
    void (async () => {
      const fw = id === 'new' ? null : id === 'draft' ? draft.value : await foodWithUnits(id)
      if (!fw) { setLoaded(true); return }
      if (id !== 'draft') setOriginal(fw.food)
      setBase(fw.food)
      setName(fw.food.name); setBrand(fw.food.brand ?? '')
      setM([fw.food.kcal100, fw.food.protein100, fw.food.carbs100, fw.food.fat100].map(Nutrition.fmt))
      setBarcode(fw.food.barcode ?? ''); setFavourite(fw.food.isFavourite)
      setUnits(fw.units.map((u) => ({ label: u.label, grams: Nutrition.fmt(u.grams) })))
      setLoaded(true)
    })()
  }, [id])
  if (!loaded) return <Spinner />

  const macros = m.map(parseNumber)
  const p100 = macros.every((x) => x != null) ? { kcal: macros[0]!, protein: macros[1]!, carbs: macros[2]!, fat: macros[3]! } : null
  const check = p100 && Nutrition.check(p100)
  const canSave = name.trim() !== '' && check != null && check.kind !== 'Invalid'
  const field = (i: number, label: string) => <NumberField class="grow" label={label} value={m[i]} onInput={(x) => { const n = [...m]; n[i] = x; setM(n) }} />
  const back = () => history.back()

  return <div class="page" style={{ gap: 8 }}>
    <TextField label="Name" value={name} onInput={setName} />
    <TextField label="Brand (optional)" value={brand} onInput={setBrand} />
    <h3 class="title-s">Per 100 g</h3>
    <div class="row gap6">{field(0, 'kcal')}{field(1, 'Protein g')}</div>
    <div class="row gap6">{field(2, 'Carbs g')}{field(3, 'Fat g')}</div>
    {check?.kind === 'Invalid' && <p class="body-m error">{check.reason === 'Negative' ? 'Values cannot be negative.' : 'Protein + carbs + fat cannot exceed 100 g per 100 g.'}</p>}
    {check?.kind === 'KcalMismatch' && <p class="body-m caution">kcal differs from 4·P + 4·C + 9·F ({Nutrition.fmt(check.expected)}). Fine for fibre or alcohol; check the label.</p>}
    <TextField label="Barcode (optional)" value={barcode} onInput={setBarcode} numeric />
    <div class="row row-click" onClick={() => setFavourite(!favourite)}><Checkbox checked={favourite} /><span class="body-l">Favourite</span></div>
    <h3 class="title-s">Portions</h3>
    {units.map((u, i) => <div class="row gap6" key={i}>
      <TextField class="w14" label="Portion (e.g. 1 egg)" value={u.label} onInput={(x) => setUnits(units.map((v, j) => (j === i ? { ...v, label: x } : v)))} />
      <NumberField class="w10" label="Grams" value={u.grams} onInput={(x) => setUnits(units.map((v, j) => (j === i ? { ...v, grams: x } : v)))} />
      <IconButton icon="delete" label="Delete" size={48} onClick={() => setUnits(units.filter((_, j) => j !== i))} />
    </div>)}
    <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={() => setUnits([...units, { label: '', grams: '' }])}>+ Portion</Button>
    {inUse && <p class="body-m error">This food is used in a recipe or saved meal, so it cannot be deleted.</p>}
    <div class="row gap8">
      <Button disabled={!canSave} onClick={async () => {
        const food: Food = {
          ...(original ?? base ?? newFood()), name: name.trim(), brand: brand.trim() || null,
          kcal100: p100!.kcal, protein100: p100!.protein, carbs100: p100!.carbs, fat100: p100!.fat,
          barcode: barcode.trim() || null, isFavourite: favourite, updatedAt: Date.now(),
        }
        const portions = units.map((u) => ({ label: u.label.trim(), grams: parseNumber(u.grams) ?? 0 })).filter((u) => u.label && u.grams > 0)
        await saveFood(food, portions)
        if (fromAddFood && !original) justSaved.value = food.id
        back()
      }}>Save</Button>
      {original && <Button variant="outlined" onClick={async () => { if (await deleteFood(original)) back(); else setInUse(true) }}>Delete</Button>}
    </div>
  </div>
}
