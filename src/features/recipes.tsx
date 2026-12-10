import { useEffect, useState } from 'preact/hooks'
import { useLocation, useRoute } from 'preact-iso'
import { Nutrition, Recipes as R, type RecipeNode } from '../core/nutrition'
import { db, uuid, stamp, type Recipe } from '../data/db'
import { deleteRecipe, per100, recipeBook, saveRecipe, type RecipeBook } from '../data/food'
import { useLive } from '../ui/live'
import { parseNumber } from '../ui/controls'
import { Button, Card, Dialog, Divider, IconButton, Spinner, TextField } from '../ui/m3'
import { NumberField, RecipeLine } from './eat'

/** Port of Android feature/eat/RecipesScreen.kt. */
export function Recipes() {
  const { route } = useLocation()
  const book = useLive(recipeBook, [])
  if (!book) return <Spinner />
  return <div class="page" style={{ gap: 8 }}>
    <Button style={{ alignSelf: 'flex-start' }} onClick={() => route('/recipe/new')}>New recipe</Button>
    {book.recipes.map((r) => <Card key={r.id} onClick={() => route(`/recipe/${encodeURIComponent(r.id)}`)}>
      <div class="col pad12" style={{ textAlign: 'left' }}>
        <span class="title-m">{r.name}</span>
        {book.totals.get(r.id) && <RecipeLine t={book.totals.get(r.id)!} />}
        {r.flavourTips[0] && <span class="body-s muted">{r.flavourTips[0]}</span>}
      </div>
    </Card>)}
  </div>
}

interface IngRow { foodId: string | null; subRecipeId: string | null; name: string; grams: string }

/** Recipe editor with live macros. "new" = new recipe. */
export function RecipeEdit() {
  const { params } = useRoute()
  const recipeId = params.id === 'new' ? null : decodeURIComponent(params.id)
  const book = useLive(recipeBook, [])
  const [id] = useState(() => recipeId ?? uuid())
  const [original, setOriginal] = useState<Recipe | null>(null)
  const [name, setName] = useState('')
  const [servings, setServings] = useState('1')
  const [cuisine, setCuisine] = useState('')
  const [cooked, setCooked] = useState('')
  const [prep, setPrep] = useState('')
  const [steps, setSteps] = useState('')
  const [tips, setTips] = useState('')
  const [rows, setRows] = useState<IngRow[]>([])
  const [picking, setPicking] = useState(false)
  const [inUse, setInUse] = useState(false)
  const [loaded, setLoaded] = useState(recipeId == null)

  useEffect(() => {
    if (!recipeId) return
    void (async () => {
      const r = await db.Recipe.get(recipeId)
      if (r) {
        const b = await recipeBook()
        setOriginal(r); setName(r.name); setServings(Nutrition.fmt(r.servings)); setCuisine(r.cuisine ?? '')
        setCooked(r.cookedWeightG != null ? Nutrition.fmt(r.cookedWeightG) : ''); setPrep(r.prepMinutes?.toString() ?? '')
        setSteps(r.steps.join('\n')); setTips(r.flavourTips.join('\n'))
        setRows((b.nodes.get(r.id)?.ingredients ?? []).map((g) => ({
          foodId: g.foodId, subRecipeId: g.subRecipeId, grams: Nutrition.fmt(g.grams),
          name: (g.foodId ? b.foods.get(g.foodId)?.name : b.recipes.find((x) => x.id === g.subRecipeId)?.name) ?? '?',
        })))
      }
      setLoaded(true)
    })()
  }, [recipeId])
  if (!loaded || !book) return <Spinner />

  // Live macros: this recipe as edited, on top of every other saved recipe.
  const s = parseNumber(servings), c = parseNumber(cooked)
  const node: RecipeNode = {
    servings: s != null && s > 0 ? s : 1, cookedWeightG: c != null && c > 0 ? c : null,
    ingredients: rows.flatMap((r) => { const g = parseNumber(r.grams); return g != null ? [{ foodId: r.foodId, subRecipeId: r.subRecipeId, grams: g }] : [] }),
  }
  const nodes = new Map(book.nodes).set(id, node)
  const live = R.totals(id, nodes, new Map([...book.foods].map(([k, f]) => [k, per100(f)])))
  const canSave = name.trim() !== '' && rows.length > 0 && rows.every((r) => (parseNumber(r.grams) ?? 0) > 0)
  const lines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean)

  return <div class="page" style={{ gap: 8 }}>
    <TextField label="Name" value={name} onInput={setName} />
    <div class="row gap6"><NumberField class="grow" label="Servings" value={servings} onInput={setServings} /><NumberField class="grow" label="Cooked weight g" value={cooked} onInput={setCooked} /></div>
    <div class="row gap6"><TextField class="grow" label="Cuisine" value={cuisine} onInput={setCuisine} /><NumberField class="grow" label="Prep min" value={prep} onInput={setPrep} /></div>
    <Card><div class="col pad12">
      <RecipeLine t={live} />
      <span class="body-s">Whole recipe: {Nutrition.fmt(live.total.kcal)} kcal · {Nutrition.fmt(live.dishGrams)} g</span>
    </div></Card>
    <h3 class="title-s">Ingredients</h3>
    {rows.map((r, i) => <div class="row gap6" key={i} style={{ alignItems: 'center' }}>
      <span class="body-m w14">{r.name}</span>
      <NumberField class="w10" label="Grams" value={r.grams} onInput={(x) => setRows(rows.map((v, j) => (j === i ? { ...v, grams: x } : v)))} />
      <IconButton icon="delete" label="Delete" size={48} onClick={() => setRows(rows.filter((_, j) => j !== i))} />
    </div>)}
    <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={() => setPicking(true)}>+ Ingredient</Button>
    <TextField label="Steps (one per line)" value={steps} onInput={setSteps} multiline />
    <TextField label="Flavour tips (one per line)" value={tips} onInput={setTips} multiline />
    {inUse && <p class="body-m error">This recipe is used in another recipe or a saved meal, so it cannot be deleted.</p>}
    <div class="row gap8">
      <Button disabled={!canSave} onClick={async () => {
        const base: Recipe = original ?? { id, name: '', servings: 1, cookedWeightG: null, cuisine: null, steps: [], flavourTips: [], prepMinutes: null, photoUri: null, notes: null, source: 'user', isFavourite: false, ...stamp() }
        const p = parseInt(prep.trim(), 10)
        await saveRecipe({
          ...base, name: name.trim(), servings: node.servings, cookedWeightG: node.cookedWeightG, cuisine: cuisine.trim() || null,
          prepMinutes: Number.isFinite(p) ? p : null, steps: lines(steps), flavourTips: lines(tips), updatedAt: Date.now(),
        }, rows.map((r) => ({ foodId: r.foodId, subRecipeId: r.subRecipeId, grams: parseNumber(r.grams) ?? 0 })))
        history.back()
      }}>Save</Button>
      {original && <Button variant="outlined" onClick={async () => { if (await deleteRecipe(original)) history.back(); else setInUse(true) }}>Delete</Button>}
    </div>
    {picking && <IngredientPicker book={book} exclude={(other) => R.wouldCycle(id, other, nodes)} onDismiss={() => setPicking(false)}
      onPick={(foodId, subRecipeId, label) => { setRows([...rows, { foodId, subRecipeId, name: label, grams: '100' }]); setPicking(false) }} />}
  </div>
}

/** Search foods and recipes to add as an ingredient; recipes that would create a cycle are hidden. */
function IngredientPicker({ book, exclude, onDismiss, onPick }: {
  book: RecipeBook; exclude: (id: string) => boolean; onDismiss: () => void; onPick: (foodId: string | null, subRecipeId: string | null, label: string) => void
}) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const recipes = book.recipes.filter((r) => !exclude(r.id) && r.name.toLowerCase().includes(needle))
  const foods = [...book.foods.values()].filter((f) => [f.name, f.brand].filter(Boolean).join(' ').toLowerCase().includes(needle)).sort((a, b) => a.name.localeCompare(b.name))
  return <Dialog title="+ Ingredient" onDismiss={onDismiss} buttons={<Button variant="text" onClick={onDismiss}>Cancel</Button>}>
    <div class="col" style={{ color: 'var(--text)' }}>
      <TextField label="Search foods" value={q} onInput={setQ} />
      <div style={{ maxHeight: 360, overflowY: 'auto' }}>
        {recipes.map((r) => <div key={'r' + r.id}><button class="row-click list-row body-l" onClick={() => onPick(null, r.id, r.name)}>Recipe: {r.name}</button><Divider /></div>)}
        {foods.map((f) => <div key={'f' + f.id}><button class="row-click list-row body-l" onClick={() => onPick(f.id, null, f.name)}>{f.name}</button><Divider /></div>)}
      </div>
    </div>
  </Dialog>
}
