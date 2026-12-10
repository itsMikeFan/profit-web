import { describe, expect, it } from 'vitest'
import { Nutrition, Recipes, type Macros, type RecipeNode } from '../../src/core/nutrition'

// Twins of Android NutritionTest.kt and RecipesTest.kt.
const m = (kcal: number, protein: number, carbs: number, fat: number): Macros => ({ kcal, protein, carbs, fat })
const oats = m(379, 13, 68, 6.5)

describe('Nutrition', () => {
  it('scales macros by grams', () => {
    const x = Nutrition.forGrams(oats, 80)
    expect(x.kcal).toBeCloseTo(303.2, 9)
    expect(x.protein).toBeCloseTo(10.4, 9)
  })
  it('validates', () => {
    expect(Nutrition.check(oats).kind).toBe('Ok')
    expect(Nutrition.check(m(10, -1, 0, 0))).toEqual({ kind: 'Invalid', reason: 'Negative' })
    expect(Nutrition.check(m(500, 40, 40, 30))).toEqual({ kind: 'Invalid', reason: 'OverHundred' })
    expect(Nutrition.check(m(43, 0.5, 3.6, 0)).kind).toBe('KcalMismatch') // beer: alcohol
  })
  it('formats', () => {
    expect(Nutrition.fmt(12.04)).toBe('12')
    expect(Nutrition.fmt(12.49)).toBe('12.5')
  })
  it('sanitises search words and matches word starts', () => {
    expect(Nutrition.words('Greek  yog')).toEqual(['greek', 'yog'])
    expect(Nutrition.words("ou'd\"")).toEqual(['ou', 'd'])
    expect(Nutrition.words('  "* ')).toEqual([])
    expect(Nutrition.matches(['greek', 'yog'], 'Yoghurt, Greek (2%)')).toBe(true)
    expect(Nutrition.matches(['ogh'], 'Yoghurt')).toBe(false)
  })
})

describe('Recipes', () => {
  const foods = new Map([['oats', oats], ['milk', m(61, 3.2, 4.8, 3.3)], ['yog', m(59, 10, 3.6, 0.4)]])
  const node = (servings: number, cooked: number | null, ings: [string | null, string | null, number][]): RecipeNode =>
    ({ servings, cookedWeightG: cooked, ingredients: ings.map(([foodId, subRecipeId, grams]) => ({ foodId, subRecipeId, grams })) })
  it('totals and per serving', () => {
    const t = Recipes.totals('porridge', new Map([['porridge', node(2, null, [['oats', null, 100], ['milk', null, 300]])]]), foods)
    expect(t.total.kcal).toBeCloseTo(379 + 183, 9)
    expect(t.perServing.kcal).toBeCloseTo(281, 9)
    expect(t.dishGrams).toBe(400)
  })
  it('cooked weight drives per 100', () => {
    expect(Recipes.totals('r', new Map([['r', node(1, 200, [['oats', null, 100]])]]), foods).per100.kcal).toBeCloseTo(189.5, 9)
  })
  it('nested recipe uses its per 100', () => {
    const r = new Map([['sauce', node(1, null, [['yog', null, 100]])], ['bowl', node(1, null, [['oats', null, 100], [null, 'sauce', 50]])]])
    expect(Recipes.totals('bowl', r, foods).total.kcal).toBeCloseTo(379 + 29.5, 9)
  })
  it('detects cycles', () => {
    const r = new Map([['a', node(1, null, [[null, 'b', 10]])], ['b', node(1, null, [[null, 'c', 10]])], ['c', node(1, null, [])]])
    expect(Recipes.wouldCycle('c', 'a', r)).toBe(true)
    expect(Recipes.wouldCycle('a', 'a', r)).toBe(true)
    expect(Recipes.wouldCycle('a', 'c', r)).toBe(false)
  })
})
