/** Dates are ISO "YYYY-MM-DD" strings, as in the Android backup. Maths runs on UTC so DST never shifts a day. */
export type IsoDate = string

const DAY = 86_400_000
const ms = (d: IsoDate) => Date.parse(d + 'T00:00:00Z')
const iso = (t: number): IsoDate => new Date(t).toISOString().slice(0, 10)

export const addDays = (d: IsoDate, n: number): IsoDate => iso(ms(d) + n * DAY)
export const addWeeks = (d: IsoDate, n: number): IsoDate => addDays(d, 7 * n)
export const daysBetween = (from: IsoDate, to: IsoDate): number => Math.round((ms(to) - ms(from)) / DAY)
/** ISO day of week, 1 = Monday. */
export const weekday = (d: IsoDate): number => ((new Date(ms(d)).getUTCDay() + 6) % 7) + 1
/** Local calendar date of a JS Date. */
export const localDate = (t: Date): IsoDate =>
  `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const weekdayName = (n: number) => WEEKDAYS[n - 1]
/** "Mon 7 Dec" */
export const shortDate = (d: IsoDate) => `${weekdayName(weekday(d)).slice(0, 3)} ${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`
