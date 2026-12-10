import { useEffect, useState } from 'preact/hooks'
import { useLocation, useRoute } from 'preact-iso'
import { Nutrition } from '../core/nutrition'
import type { Food, Recipe } from '../data/db'
import { db } from '../data/db'
import {
  addFood, addRecipe, allFoods, deleteMeal, favourites, foodWithUnits, logMeal, meals, offProduct, offSearch, per100, quickAdd, recent, recipeBook,
  searchFoods, SLOT_NAMES, type FoodWithUnits,
} from '../data/food'
import { useLive } from '../ui/live'
import { Button, Divider, LinearProgress, TextField } from '../ui/m3'
import { AmountDialog, draft, eatDate, justSaved, QuickAddDialog, RecipeAmountDialog, RecipeLine, scanned } from './eat'

/** Port of Android feature/eat/AddFoodScreen.kt. */
type Online = { kind: 'Idle' } | { kind: 'Loading' } | { kind: 'Results'; foods: FoodWithUnits[] } | { kind: 'Missing' | 'Failed'; barcode: string | null }
const TABS = ['Recent', 'Favourites', 'All foods', 'Recipes', 'Meals']

export function AddFood() {
  const { params } = useRoute()
  const { route } = useLocation()
  const slot = params.slot ?? 'snack'
  const date = eatDate.value
  const [tab, setTab] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<FoodWithUnits | null>(null)
  const [pickedRecipe, setPickedRecipe] = useState<Recipe | null>(null)
  const [quick, setQuick] = useState(false)
  const [online, setOnline] = useState<Online>({ kind: 'Idle' })
  const book = useLive(recipeBook, [])
  const mealList = useLive(meals, [])
  const recents = useLive(recent, [])
  const favs = useLive(favourites, [])
  const all = useLive(allFoods, [])
  const results = useLive(() => searchFoods(query), [query])
  const done = () => (history.length > 1 ? history.back() : route('/eat'))
  const openDraft = (fw: FoodWithUnits) => { draft.value = fw; route('/food/draft') }

  // A scanned barcode: our own foods first, then Open Food Facts.
  useEffect(() => {
    const code = scanned.value
    if (!code) return
    scanned.value = null
    void (async () => {
      const local = await db.Food.where('barcode').equals(code).first()
      if (local) { setPicked(await foodWithUnits(local.id)); return }
      setOnline({ kind: 'Loading' })
      try {
        const fw = await offProduct(code)
        if (fw) { setOnline({ kind: 'Idle' }); openDraft(fw) } else setOnline({ kind: 'Missing', barcode: code })
      } catch { setOnline({ kind: 'Failed', barcode: code }) }
    })()
  }, [scanned.value])
  // Back from the food editor: open the amount picker for the food just saved.
  useEffect(() => {
    const id = justSaved.value
    if (!id) return
    justSaved.value = null
    void foodWithUnits(id).then(setPicked)
  }, [justSaved.value])

  // Open on Recent, or on All foods when nothing has been logged yet.
  const shownTab = tab ?? (recents && recents.length === 0 ? 2 : 0)
  const searching = query.trim() !== ''
  const list: Food[] = (searching ? results : [recents, favs, all][shownTab]) ?? []
  const needle = query.trim().toLowerCase()
  const recipes = book ? (searching ? book.recipes.filter((r) => r.name.toLowerCase().includes(needle)) : shownTab === 3 ? book.recipes : []) : []
  const mealsShown = mealList ? (searching ? mealList.filter((m) => m.meal.name.toLowerCase().includes(needle)) : shownTab === 4 ? mealList : []) : []

  return <div class="add-food">
    <h2 class="title-m" style={{ padding: '8px 16px 0' }}>Add to {SLOT_NAMES[slot] ?? slot}</h2>
    <div style={{ padding: 16 }}><TextField label="Search foods" value={query} onInput={(q) => { setQuery(q); setOnline({ kind: 'Idle' }) }} /></div>
    {searching && <Button variant="text" style={{ margin: '-8px 8px 0', alignSelf: 'flex-start' }} disabled={online.kind === 'Loading'} onClick={async () => {
      setOnline({ kind: 'Loading' })
      try { setOnline({ kind: 'Results', foods: await offSearch(query) }) } catch { setOnline({ kind: 'Failed', barcode: null }) }
    }}>Search Open Food Facts</Button>}
    {online.kind === 'Loading' && <div style={{ padding: '0 16px' }}><LinearProgress value={0.3} class="indeterminate" /></div>}
    {(online.kind === 'Missing' || online.kind === 'Failed') && <div class="col" style={{ padding: '0 16px' }}>
      <p class="body-m error">{online.kind === 'Missing' ? "Open Food Facts doesn't know this barcode yet." : "Couldn't reach Open Food Facts. Check your connection."}</p>
      <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={() => route(`/food/new?from=add${online.barcode ? `&barcode=${online.barcode}` : ''}`)}>Create food manually</Button>
    </div>}
    {!searching && <div class="tabs" role="tablist">
      {TABS.map((label, i) => <button type="button" role="tab" aria-selected={shownTab === i} key={label} class={shownTab === i ? 'tab on' : 'tab'} onClick={() => setTab(i)}>{label}</button>)}
    </div>}
    <div class="add-food-list">
      {recipes.map((r) => <div key={`r${r.id}`}>
        <button type="button" class="row-click col" style={{ padding: '10px 0' }} onClick={() => setPickedRecipe(r)}>
          <span class="body-l">Recipe: {r.name}</span>
          {book?.totals.get(r.id) && <RecipeLine t={book.totals.get(r.id)!} />}
        </button>
        <Divider />
      </div>)}
      {mealsShown.map((m) => <div key={`m${m.meal.id}`}>
        <div class="row">
          <button type="button" class="row-click col grow" style={{ padding: '10px 0' }} onClick={async () => { await logMeal(m, slot, date); done() }}>
            <span class="body-l">Meal: {m.meal.name}</span>
            <span class="body-s">{m.items.length} items</span>
          </button>
          <Button variant="text" onClick={() => void deleteMeal(m.meal)}>Delete</Button>
        </div>
        <Divider />
      </div>)}
      {list.map((f) => <div key={f.id}><FoodRow food={f} onClick={async () => setPicked(await foodWithUnits(f.id))} /><Divider /></div>)}
      {online.kind === 'Results' && <>
        <h3 class="title-s" style={{ padding: '12px 0 4px' }}>{online.foods.length === 0 ? 'Nothing found on Open Food Facts' : 'From Open Food Facts'}</h3>
        {online.foods.map((fw) => <div key={`off${fw.food.id}`}><FoodRow food={fw.food} onClick={() => openDraft(fw)} /><Divider /></div>)}
      </>}
    </div>
    <div class="add-food-bar row gap8">
      <Button variant="text" onClick={() => setQuick(true)}>Quick add</Button>
      <Button variant="text" onClick={() => route('/food/new?from=add')}>New food</Button>
      <Button variant="text" onClick={() => route('/scan')}>Scan barcode</Button>
    </div>
    {picked && <AmountDialog name={picked.food.name} per100={per100(picked.food)} units={picked.units} onDismiss={() => setPicked(null)}
      onSave={async (grams) => { await addFood(picked.food, grams, slot, date); setPicked(null); done() }} />}
    {pickedRecipe && book?.totals.get(pickedRecipe.id) && <RecipeAmountDialog recipe={pickedRecipe} totals={book.totals.get(pickedRecipe.id)!}
      onDismiss={() => setPickedRecipe(null)}
      onSave={async (servings, grams) => { await addRecipe(pickedRecipe, book.totals.get(pickedRecipe.id)!, servings, grams, slot, date); setPickedRecipe(null); done() }} />}
    {quick && <QuickAddDialog initialSlot={slot} onDismiss={() => setQuick(false)}
      onSave={async (label, m, s) => { await quickAdd(label, m, s, date); setQuick(false); done() }} />}
  </div>
}

export function FoodRow({ food, onClick }: { food: Food; onClick: () => void }) {
  return <button type="button" class="row-click col" style={{ padding: '10px 0' }} onClick={onClick}>
    <span class="body-l">{[food.name, food.brand].filter(Boolean).join(' · ')}</span>
    <span class="body-s">per 100 g: {Nutrition.fmt(food.kcal100)} kcal · P {Nutrition.fmt(food.protein100)} · C {Nutrition.fmt(food.carbs100)} · F {Nutrition.fmt(food.fat100)}</span>
  </button>
}
