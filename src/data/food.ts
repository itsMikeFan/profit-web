import type { IsoDate } from '../core/dates'
import { addDays } from '../core/dates'
import { Program } from '../core/program'
import { Nutrition, Recipes, plus, times, ZERO, type Macros, type RecipeNode, type RecipeTotals } from '../core/nutrition'
import { db, stamp, uuid, type DailyTarget, type Food, type FoodLogEntry, type FoodUnit, type Meal, type MealItem, type Recipe } from './db'
import { fetchJson } from './seed'

/** Port of Android feature/eat/EatViewModel.kt, data/FoodDao.kt, SeedLoader's food part and data/OpenFoodFacts.kt. */

/** Meal slots in day order. */
export const SLOTS = ['breakfast', 'lunch', 'preworkout', 'dinner', 'snack']
export const SLOT_NAMES: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', preworkout: 'Pre-workout', dinner: 'Dinner', snack: 'Snack' }

export const entryMacros = (e: FoodLogEntry): Macros => ({ kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat })
export const per100 = (f: Food): Macros => ({ kcal: f.kcal100, protein: f.protein100, carbs: f.carbs100, fat: f.fat100 })
export interface FoodWithUnits { food: Food; units: FoodUnit[] }

/** The target in force on [date] (latest effectiveFrom on or before it). */
export async function currentTarget(date: IsoDate): Promise<DailyTarget | null> {
  const rows = (await db.DailyTarget.where('effectiveFrom').belowOrEqual(date).toArray()).filter((t) => (t.dayType ?? 'all') === 'all')
  return rows.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt - a.createdAt)[0] ?? null
}
/** Saving starts a new target from today; the old ones stay as history. */
export const saveTarget = (m: Macros, from: IsoDate = Program.gymDate(new Date())) => db.DailyTarget.add({ id: uuid(), effectiveFrom: from, ...m, dayType: 'all', ...stamp() })

export const logOn = async (date: IsoDate) => (await db.FoodLogEntry.where('date').equals(date).toArray()).sort((a, b) => a.loggedAt - b.loggedAt)

/** Average kcal and protein over the 7 days ending on [date] (days with entries only). */
export async function weekAverage(date: IsoDate): Promise<Macros | null> {
  const entries = await db.FoodLogEntry.where('date').between(addDays(date, -6), date, true, true).toArray()
  const days = new Map<string, Macros>()
  entries.forEach((e) => days.set(e.date, plus(days.get(e.date) ?? ZERO, entryMacros(e))))
  if (days.size === 0) return null
  return times([...days.values()].reduce(plus, ZERO), 1 / days.size)
}

/** Every recipe with its computed totals; nodes are kept for cycle checks while editing. */
export interface RecipeBook { recipes: Recipe[]; nodes: Map<string, RecipeNode>; totals: Map<string, RecipeTotals>; foods: Map<string, Food> }
export async function recipeBook(): Promise<RecipeBook> {
  const [recipes, ings, foods] = await Promise.all([db.Recipe.toArray(), db.RecipeIngredient.toArray(), db.Food.toArray()])
  recipes.sort((a, b) => a.name.localeCompare(b.name))
  const nodes = new Map(recipes.map((r) => [r.id, {
    servings: r.servings, cookedWeightG: r.cookedWeightG,
    ingredients: ings.filter((i) => i.recipeId === r.id).sort((a, b) => a.position - b.position).map((i) => ({ foodId: i.foodId, subRecipeId: i.subRecipeId, grams: i.grams })),
  }]))
  const p100 = new Map(foods.map((f) => [f.id, per100(f)]))
  return { recipes, nodes, totals: new Map(recipes.map((r) => [r.id, Recipes.totals(r.id, nodes, p100)])), foods: new Map(foods.map((f) => [f.id, f])) }
}

export const foodWithUnits = async (id: string): Promise<FoodWithUnits | null> => {
  const food = await db.Food.get(id)
  return food ? { food, units: await db.FoodUnit.where('foodId').equals(id).toArray() } : null
}
export const allFoods = async () => (await db.Food.toArray()).sort((a, b) => a.name.localeCompare(b.name))
export const favourites = async () => (await allFoods()).filter((f) => f.isFavourite)
/** Foods by when they were last logged, newest first, at most 30. */
export async function recent(): Promise<Food[]> {
  const last = new Map<string, number>()
  ;(await db.FoodLogEntry.toArray()).forEach((e) => { if (e.foodId) last.set(e.foodId, Math.max(last.get(e.foodId) ?? 0, e.loggedAt)) })
  const ids = [...last.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([id]) => id)
  return (await db.Food.bulkGet(ids)).filter((f): f is Food => !!f)
}
export async function searchFoods(query: string): Promise<Food[]> {
  const words = Nutrition.words(query)
  if (words.length === 0) return []
  return (await allFoods()).filter((f) => Nutrition.matches(words, `${f.name} ${f.brand ?? ''}`)).slice(0, 50)
}
export interface MealWithItems { meal: Meal; items: MealItem[] }
export async function meals(): Promise<MealWithItems[]> {
  const [ms, items] = await Promise.all([db.Meal.toArray(), db.MealItem.toArray()])
  return ms.sort((a, b) => a.name.localeCompare(b.name)).map((meal) => ({ meal, items: items.filter((i) => i.mealId === meal.id) }))
}

const entry = (date: IsoDate, slot: string, e: Partial<FoodLogEntry> & { label: string } & Macros): FoodLogEntry => {
  const now = Date.now()
  return { id: uuid(), date, slot, foodId: null, recipeId: null, grams: null, servings: null, loggedAt: now, createdAt: now, updatedAt: now, ...e }
}

export async function addFood(food: Food, grams: number, slot: string, date: IsoDate) {
  await db.FoodLogEntry.add(entry(date, slot, { foodId: food.id, label: food.name, grams, ...Nutrition.forGrams(per100(food), grams) }))
}

/** Logs a recipe by servings, or by grams of the finished dish. */
export async function addRecipe(recipe: Recipe, t: RecipeTotals, servings: number | null, grams: number | null, slot: string, date: IsoDate) {
  const m = grams != null ? Nutrition.forGrams(t.per100, grams) : times(t.perServing, servings ?? 1)
  await db.FoodLogEntry.add(entry(date, slot, { recipeId: recipe.id, label: recipe.name, grams, servings: grams == null ? servings : null, ...m }))
}

export const quickAdd = (label: string, m: Macros, slot: string, date: IsoDate) => db.FoodLogEntry.add(entry(date, slot, { label, ...m }))

/** Logging a meal adds each item as its own entry, so one item can be changed afterwards. */
export async function logMeal(m: MealWithItems, slot: string, date: IsoDate) {
  const b = await recipeBook()
  const entries = [...m.items].sort((a, b2) => a.position - b2.position).flatMap((item): FoodLogEntry[] => {
    if (item.foodId) {
      const f = b.foods.get(item.foodId)
      return f ? [entry(date, slot, { foodId: f.id, label: f.name, grams: item.amount, ...Nutrition.forGrams(per100(f), item.amount) })] : []
    }
    const r = item.recipeId ? b.recipes.find((x) => x.id === item.recipeId) : undefined
    const t = r && b.totals.get(r.id)
    if (!r || !t) return []
    const byGrams = item.unit === 'g'
    const mac = byGrams ? Nutrition.forGrams(t.per100, item.amount) : times(t.perServing, item.amount)
    return [entry(date, slot, { recipeId: r.id, label: r.name, grams: byGrams ? item.amount : null, servings: byGrams ? null : item.amount, ...mac })]
  })
  await db.FoodLogEntry.bulkAdd(entries)
}

/** "Save as meal": the day's entries in [slot] become a template (quick adds are skipped). */
export async function saveSlotAsMeal(entries: FoodLogEntry[], slot: string, name: string) {
  const items = entries.filter((e) => e.slot === slot && (e.foodId != null || e.recipeId != null))
  if (items.length === 0) return
  const meal: Meal = { id: uuid(), name, slotHint: slot, ...stamp() }
  await db.transaction('rw', db.Meal, db.MealItem, async () => {
    await db.Meal.add(meal)
    await db.MealItem.bulkAdd(items.map((e, i): MealItem => e.grams != null
      ? { id: uuid(), mealId: meal.id, foodId: e.foodId, recipeId: e.recipeId, amount: e.grams, unit: 'g', position: i, ...stamp() }
      : { id: uuid(), mealId: meal.id, foodId: null, recipeId: e.recipeId, amount: e.servings ?? 1, unit: 'serving', position: i, ...stamp() }))
  })
}

export const deleteMeal = (meal: Meal) => db.transaction('rw', db.Meal, db.MealItem, async () => {
  await db.MealItem.where('mealId').equals(meal.id).delete()
  await db.Meal.delete(meal.id)
})

/** New amount for a logged food: the snapshot is scaled, so later food edits never change it. */
export async function changeGrams(e: FoodLogEntry, grams: number) {
  if (e.grams == null || e.grams <= 0) return
  await db.FoodLogEntry.put({ ...e, grams, ...times(entryMacros(e), grams / e.grams), updatedAt: Date.now() })
}
export const deleteEntry = (e: FoodLogEntry) => db.FoodLogEntry.delete(e.id)
export const restoreEntry = (e: FoodLogEntry) => db.FoodLogEntry.put(e)

/** Copies the previous day's entries onto [date]. */
export async function copyPreviousDay(date: IsoDate) {
  const now = Date.now()
  const src = await logOn(addDays(date, -1))
  await db.FoodLogEntry.bulkAdd(src.map((e) => ({ ...e, id: uuid(), date, loggedAt: now, createdAt: now, updatedAt: now })))
}

/** Saves a food and replaces its portions. */
export async function saveFood(food: Food, units: { label: string; grams: number }[]) {
  await db.transaction('rw', db.Food, db.FoodUnit, async () => {
    await db.Food.put(food)
    await db.FoodUnit.where('foodId').equals(food.id).delete()
    await db.FoodUnit.bulkAdd(units.map((u) => ({ id: uuid(), foodId: food.id, label: u.label, grams: u.grams, ...stamp() })))
  })
}

/** Deleting a food never touches past days; one still in a recipe or saved meal is refused (Room's foreign keys did that). */
export async function deleteFood(food: Food): Promise<boolean> {
  return db.transaction('rw', [db.Food, db.FoodUnit, db.RecipeIngredient, db.MealItem], async () => {
    if ((await db.RecipeIngredient.filter((i) => i.foodId === food.id).count()) > 0 || (await db.MealItem.filter((i) => i.foodId === food.id).count()) > 0) return false
    await db.FoodUnit.where('foodId').equals(food.id).delete()
    await db.Food.delete(food.id)
    return true
  })
}

export async function saveRecipe(recipe: Recipe, ingredients: { foodId: string | null; subRecipeId: string | null; grams: number }[]) {
  await db.transaction('rw', db.Recipe, db.RecipeIngredient, async () => {
    await db.Recipe.put(recipe)
    await db.RecipeIngredient.where('recipeId').equals(recipe.id).delete()
    await db.RecipeIngredient.bulkAdd(ingredients.map((g, i) => ({ id: uuid(), recipeId: recipe.id, ...g, position: i, ...stamp() })))
  })
}

export async function deleteRecipe(recipe: Recipe): Promise<boolean> {
  return db.transaction('rw', [db.Recipe, db.RecipeIngredient, db.MealItem], async () => {
    if ((await db.RecipeIngredient.filter((i) => i.subRecipeId === recipe.id).count()) > 0 || (await db.MealItem.filter((i) => i.recipeId === recipe.id).count()) > 0) return false
    await db.RecipeIngredient.where('recipeId').equals(recipe.id).delete()
    await db.Recipe.delete(recipe.id)
    return true
  })
}

export const newFood = (over: Partial<Food> = {}): Food => ({
  id: uuid(), name: '', brand: null, kcal100: 0, protein100: 0, carbs100: 0, fat100: 0, fibre100: null, sugar100: null, satFat100: null, salt100: null,
  densityGPerMl: null, barcode: null, source: 'user', isFavourite: false, ...stamp(), ...over,
})

// ---- Seed: starter foods, the default daily target and the research-doc recipes (assets/seed/foods.json).

interface SeedFoods {
  foods: { key: string; name: string; kcal: number; protein: number; carbs: number; fat: number; units: { label: string; grams: number }[] }[]
  target: Macros
  recipes: { key: string; name: string; cuisine: string | null; servings: number; ingredients: { food: string; grams: number }[]; steps: string[]; tips: string[] }[]
}
const builtin = (key: string) => `builtin:${key}`

export async function seedFood() {
  const needFoods = (await db.Food.count()) === 0 && (await db.DailyTarget.count()) === 0
  const needRecipes = (await db.Recipe.count()) === 0
  if (!needFoods && !needRecipes) return
  const seed = await fetchJson<SeedFoods>('foods.json')
  const foods = seed.foods.map((f) => newFood({ id: builtin(f.key), name: f.name, kcal100: f.kcal, protein100: f.protein, carbs100: f.carbs, fat100: f.fat, source: 'builtin' }))
  const units = seed.foods.flatMap((f) => f.units.map((u, i): FoodUnit => ({ id: `${builtin(f.key)}:unit${i}`, foodId: builtin(f.key), label: u.label, grams: u.grams, ...stamp() })))
  await db.transaction('rw', [db.Food, db.FoodUnit, db.DailyTarget, db.Recipe, db.RecipeIngredient], async () => {
    if (needFoods) {
      await db.Food.bulkAdd(foods)
      await db.FoodUnit.bulkAdd(units)
      await db.DailyTarget.add({ id: uuid(), effectiveFrom: '2000-01-01', ...seed.target, dayType: 'all', ...stamp() })
    }
    if (needRecipes) {
      // Any foods the recipes need that an older seed lacks.
      for (const f of foods) if (!(await db.Food.get(f.id))) await db.Food.add(f)
      for (const u of units) if (!(await db.FoodUnit.get(u.id))) await db.FoodUnit.add(u)
      await db.Recipe.bulkAdd(seed.recipes.map((r): Recipe => ({
        id: builtin(r.key), name: r.name, servings: r.servings, cookedWeightG: null, cuisine: r.cuisine ?? null, steps: r.steps, flavourTips: r.tips,
        prepMinutes: null, photoUri: null, notes: null, source: 'builtin', isFavourite: false, ...stamp(),
      })))
      await db.RecipeIngredient.bulkAdd(seed.recipes.flatMap((r) => r.ingredients.map((g, i) => ({
        id: `${builtin(r.key)}:${i}`, recipeId: builtin(r.key), foodId: builtin(g.food), subRecipeId: null, grams: g.grams, position: i, ...stamp(),
      }))))
    }
  })
}

// ---- Open Food Facts, through the Worker at /api/off (worker/index.ts). Results are drafts the user confirms.

/** OFF allows 15 product reads and 10 searches per minute; stay well below, like Android. */
const gate = (ms: number) => { let last = 0; return async () => { const wait = last + ms - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); last = Date.now() } }
const productGate = gate(6000), searchGate = gate(10000)

async function getJson(url: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`)
  return res.json()
}

/** The product, or null when OFF does not know the barcode. Throws on network errors. */
export async function offProduct(barcode: string): Promise<FoodWithUnits | null> {
  await productGate()
  const json = await getJson(`/api/off/product/${encodeURIComponent(barcode)}`)
  if (!json || json.status !== 1) return null
  return fromProduct(json.product as Record<string, unknown>, barcode)
}

export async function offSearch(query: string): Promise<FoodWithUnits[]> {
  await searchGate()
  const json = await getJson(`/api/off/search?q=${encodeURIComponent(query.trim())}`)
  const products = (json?.products as Record<string, unknown>[] | undefined) ?? []
  return products.map((p) => fromProduct(p, null)).filter((x): x is FoodWithUnits => x != null)
}

/** Maps an OFF product to a draft food (per 100 g), with its serving as a portion. Null if it has no name. */
export function fromProduct(p: Record<string, unknown>, barcode: string | null): FoodWithUnits | null {
  const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '')
  const name = (str('product_name').trim() || str('product_name_en')).trim()
  if (!name) return null
  const n = (p.nutriments ?? {}) as Record<string, unknown>
  const num = (k: string) => { const v = Number(n[k]); return n[k] != null && n[k] !== '' && Number.isFinite(v) ? v : null }
  const kcal = num('energy-kcal_100g') ?? (num('energy_100g') != null ? num('energy_100g')! / 4.184 : null) // energy_100g is kJ
  const food = newFood({
    name, brand: str('brands').split(',')[0].trim() || null, kcal100: kcal ?? 0, protein100: num('proteins_100g') ?? 0, carbs100: num('carbohydrates_100g') ?? 0,
    fat100: num('fat_100g') ?? 0, fibre100: num('fiber_100g'), sugar100: num('sugars_100g'), satFat100: num('saturated-fat_100g'), salt100: num('salt_100g'),
    barcode: (barcode ?? str('code')) || null, source: 'off',
  })
  const serving = Number(p.serving_quantity)
  return { food, units: Number.isFinite(serving) && serving > 0 ? [{ id: uuid(), foodId: food.id, label: '1 serving', grams: serving, ...stamp() }] : [] }
}
