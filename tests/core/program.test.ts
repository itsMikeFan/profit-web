// Twin of Android ProgramTest.kt: same inputs, same expected values.
import { describe, expect, it } from 'vitest'
import { addDays, addWeeks } from '../../src/core/dates'
import { forWeek, Program } from '../../src/core/program'

const monday = '2026-11-30'
const days: [string, number][] = [['Upper A', 1], ['Lower A', 2], ['Upper B', 4], ['Lower B', 5]]

describe('Program', () => {
  it('gym date rolls back before 4 am', () => {
    expect(Program.gymDate(new Date(2026, 11, 3, 0, 30))).toBe('2026-12-02')
    expect(Program.gymDate(new Date(2026, 11, 3, 4, 0))).toBe('2026-12-03')
    expect(Program.gymDate(new Date(2026, 11, 2, 23, 50))).toBe('2026-12-02')
  })
  it('week number keeps counting past the plan', () => {
    expect(Program.weekNumber(monday, monday)).toBe(1)
    expect(Program.weekNumber(monday, addDays(monday, 6))).toBe(1)
    expect(Program.weekNumber(monday, addDays(monday, 7))).toBe(2)
    expect(Program.weekNumber(monday, addWeeks(monday, 30))).toBe(31)
    expect(Program.weekNumber(monday, addDays(monday, -3))).toBe(1)
  })
  it('block week and round repeat the block', () => {
    expect([Program.blockWeek(1, 12), Program.blockWeek(12, 12), Program.blockWeek(13, 12), Program.blockWeek(19, 12)]).toEqual([1, 12, 1, 7])
    expect([Program.round(12, 12), Program.round(13, 12), Program.round(25, 12)]).toEqual([1, 2, 3])
  })
  it('week start is Monday', () => {
    expect(Program.weekStart('2026-12-03')).toBe(monday)
    expect(Program.weekStart('2026-12-06')).toBe(monday)
  })
  it('next scheduled finds today or the next day', () => {
    const wd = (d: [string, number]) => d[1]
    const wed = addDays(monday, 2)
    const a = Program.nextScheduled(days, wed, wd)!
    expect([a[0][0], a[1]]).toEqual(['Upper B', addDays(monday, 3)])
    expect(Program.nextScheduled(days, monday, wd)![0][0]).toBe('Upper A')
    const b = Program.nextScheduled(days, addDays(monday, 5), wd)!
    expect([b[0][0], b[1]]).toEqual(['Upper A', addDays(monday, 7)])
    expect(Program.nextScheduled([] as number[], monday, (x) => x)).toBeNull()
  })
  it('missed lists past undone days of this program week only', () => {
    const sat = addDays(monday, 5)
    const missed = (today: string, start = monday, done: string[] = []) =>
      Program.missed(days, start, today, (d) => d[1], (d) => done.includes(d[0])).map(([d, date]) => [d[0], date])
    expect(missed(sat, monday, ['Upper A', 'Lower A', 'Upper B'])).toEqual([['Lower B', addDays(monday, 4)]])
    expect(missed(sat).map((x) => x[0])).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B'])
    expect(missed(addDays(monday, 7))).toEqual([])
    expect(missed(addDays(monday, 8)).map((x) => x[0])).toEqual(['Upper A'])
    expect(missed(sat, addDays(monday, 3)).map((x) => x[0])).toEqual(['Upper B', 'Lower B'])
    expect(missed(monday, addDays(monday, 3))).toEqual([])
  })
  it('deload halves sets rounding up', () => {
    expect([Program.setsForWeek(4, 0.5), Program.setsForWeek(3, 0.5), Program.setsForWeek(2, 0.5), Program.setsForWeek(3, 1)]).toEqual([2, 2, 1, 3])
  })
  it('week rules repeat and learn weeks only count in round 1', () => {
    const rules = [{ weekFrom: 1, weekTo: 2, type: 'learn' }, { weekFrom: 3, weekTo: 11, type: 'normal' }, { weekFrom: 12, weekTo: 12, type: 'deload' }]
    expect(forWeek(rules, 1)?.type).toBe('learn')
    expect(forWeek(rules, 13)).toBeNull()
    expect(forWeek(rules, 24)?.type).toBe('deload')
  })
})
