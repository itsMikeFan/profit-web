import { signal } from '@preact/signals'
import { Program } from '../core/program'

/** The current gym date (04:00 rollover), refreshed when the app comes back to the foreground. */
export const gymToday = signal(Program.gymDate(new Date()))
const refresh = () => { gymToday.value = Program.gymDate(new Date()) }
document.addEventListener('visibilitychange', refresh)
setInterval(refresh, 60_000)
