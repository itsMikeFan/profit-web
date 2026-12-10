import './ui/px'
import { render } from 'preact'
import { registerSW } from 'virtual:pwa-register'
import { App } from './app'
import { db } from './data/db'
import { loadProgram, refreshBuiltinExercises, upgradeBuiltinPlan } from './data/seed'
import { onboarding } from './data/settings'
import { seedFood } from './data/food'
import { installRipples } from './ui/m3'
import './ui/styles.css'

/** Start-up, like Android's: decide the welcome screen once, then bring built-in exercises up to date. */
async function boot() {
  void navigator.storage?.persist?.()
  if (onboarding.value == null) {
    const existing = (await db.Plan.count()) > 0 || (await db.WorkoutSession.count()) > 0
    onboarding.value = existing ? 'existing' : 'pending'
  }
  const seed = await loadProgram()
  await refreshBuiltinExercises(seed)
  await upgradeBuiltinPlan(seed)
  await seedFood()
}

installRipples()
render(<App />, document.getElementById('app')!)
boot().catch((e) => console.error('Start-up failed', e))

// A new deploy: reload when the user is not in the middle of logging (the banner asks).
const update = registerSW({
  onNeedRefresh() {
    const bar = document.createElement('button')
    bar.className = 'update-bar btn btn-filled'
    bar.textContent = 'New version ready, tap to reload'
    bar.onclick = () => update(true)
    document.body.append(bar)
  },
})
