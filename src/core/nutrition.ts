/** Pure food maths, a port of Android core/Nutrition.kt and core/Recipes.kt. */
export interface Macros { kcal: number; protein: number; carbs: number; fat: number }
export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
export const plus = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat })
export const times = (a: Macros, f: number): Macros => ({ kcal: a.kcal * f, protein: a.protein * f, carbs: a.carbs * f, fat: a.fat * f })

export type Check = { kind: 'Ok' } | { kind: 'KcalMismatch'; expected: number } | { kind: 'Invalid'; reason: 'Negative' | 'OverHundred' }

export const Nutrition = {
  /** Macros of [grams] of a food given per-100 g values. */
  forGrams: (per100: Macros, grams: number) => times(per100, grams / 100),

  /** Macros ≥ 0, P + C + F ≤ 100 g per 100 g, warn when kcal is off 4/4/9 by more than 15%. */
  check(p: Macros): Check {
    if ([p.kcal, p.protein, p.carbs, p.fat].some((v) => v < 0)) return { kind: 'Invalid', reason: 'Negative' }
    if (p.protein + p.carbs + p.fat > 100 + 1e-9) return { kind: 'Invalid', reason: 'OverHundred' }
    const expected = 4 * p.protein + 4 * p.carbs + 9 * p.fat
    const base = Math.max(expected, p.kcal)
    if (base > 0 && Math.abs(p.kcal - expected) / base > 0.15) return { kind: 'KcalMismatch', expected }
    return { kind: 'Ok' }
  },

  /** "12", "12.5": one decimal at most, no trailing zero. */
  fmt(v: number): string {
    const r = Math.round(v * 10) / 10
    return Number.isInteger(r) ? String(r) : r.toFixed(1)
  },

  /** Search words from free text ("Greek  yog" → greek, yog); Android turns these into an FTS prefix query. */
  words: (text: string) => text.toLowerCase().split(/[^\p{L}\p{Nd}]+/u).filter(Boolean),

  /** Every query word is the start of a word in [haystack], like FTS4 "greek* yog*". */
  matches(words: string[], haystack: string) {
    const hay = Nutrition.words(haystack)
    return words.length > 0 && words.every((w) => hay.some((h) => h.startsWith(w)))
  },
}

/** Exactly one of foodId / subRecipeId. */
export interface Ingredient { foodId: string | null; subRecipeId: string | null; grams: number }
export interface RecipeNode { servings: number; cookedWeightG: number | null; ingredients: Ingredient[] }

export class RecipeTotals {
  constructor(readonly total: Macros, readonly rawGrams: number, readonly servings: number, readonly cookedWeightG: number | null) {}
  get perServing() { return times(this.total, 1 / Math.max(this.servings, 0.01)) }
  /** Grams the finished dish weighs: the weighed pot, else the sum of ingredients. */
  get dishGrams() { return this.cookedWeightG ?? this.rawGrams }
  get per100() { return this.dishGrams > 0 ? times(this.total, 100 / this.dishGrams) : ZERO }
}

export const Recipes = {
  totals(id: string, recipes: Map<string, RecipeNode>, foods: Map<string, Macros>, visiting = new Set<string>()): RecipeTotals {
    const r = recipes.get(id)
    if (!r) return new RecipeTotals(ZERO, 0, 1, null)
    if (visiting.has(id)) return new RecipeTotals(ZERO, 0, r.servings, r.cookedWeightG) // defensive: cycles are blocked on save
    let total = ZERO, grams = 0
    for (const ing of r.ingredients) {
      grams += ing.grams
      if (ing.foodId != null) { const f = foods.get(ing.foodId); if (f) total = plus(total, Nutrition.forGrams(f, ing.grams)) }
      else if (ing.subRecipeId != null) total = plus(total, Nutrition.forGrams(Recipes.totals(ing.subRecipeId, recipes, foods, new Set([...visiting, id])).per100, ing.grams))
    }
    return new RecipeTotals(total, grams, r.servings, r.cookedWeightG)
  },

  /** True if adding [child] as an ingredient of [parent] would make a recipe contain itself. */
  wouldCycle(parent: string, child: string, recipes: Map<string, RecipeNode>): boolean {
    if (parent === child) return true
    const seen = new Set<string>(), stack = [child]
    while (stack.length) {
      const cur = stack.pop()!
      if (seen.has(cur)) continue
      seen.add(cur)
      for (const ing of recipes.get(cur)?.ingredients ?? []) {
        if (ing.subRecipeId === parent) return true
        if (ing.subRecipeId) stack.push(ing.subRecipeId)
      }
    }
    return false
  },
}
