import { useEffect, useState } from 'preact/hooks'
import { LocationProvider, Route, Router, useLocation } from 'preact-iso'
import { onboarding, theme } from './data/settings'
import { applyPalette, resolvePalette } from './ui/palettes'
import { Onboarding } from './features/onboarding'
import { Today } from './features/today'
import { Train } from './features/train'
import { Progress } from './features/progress'
import { Settings } from './features/settings'
import { Session } from './features/session'
import { ExerciseScreen } from './features/exercise'
import { InstallCard, isStandalone } from './features/install'

const TABS: [string, string, string][] = [['/today', 'Today', '◉'], ['/train', 'Train', '▤'], ['/progress', 'Progress', '↗']]

function useTheme() {
  const [dark, setDark] = useState(matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)')
    const f = () => setDark(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  useEffect(() => applyPalette(resolvePalette(theme.value, dark)), [theme.value, dark])
}

function Shell() {
  const { path: raw, route } = useLocation()
  const path = raw === '/' ? '/today' : raw
  const tab = TABS.find(([p]) => path.startsWith(p))
  const title = tab?.[1] ?? (path.startsWith('/settings') ? 'Settings' : path.startsWith('/session') ? 'Workout' : 'Exercise')
  return <>
    <header class="top">
      {tab ? <span /> : <button class="icon" aria-label="Back" onClick={() => history.length > 1 ? history.back() : route('/today')}>‹</button>}
      <h1>{title}</h1>
      <button class="icon" aria-label="Settings" onClick={() => route('/settings')}>⚙</button>
    </header>
    <main>
      <Router>
        <Route path="/today" component={Today} />
        <Route path="/train" component={Train} />
        <Route path="/progress" component={Progress} />
        <Route path="/settings" component={Settings} />
        <Route path="/session/:id" component={Session} />
        <Route path="/exercise/:id" component={ExerciseScreen} />
        <Route default component={Today} />
      </Router>
    </main>
    <nav class="tabs">
      {TABS.map(([p, label, icon]) => <a key={p} href={p} class={tab?.[0] === p ? 'on' : ''} aria-current={tab?.[0] === p ? 'page' : undefined}>
        <span aria-hidden="true">{icon}</span>{label}</a>)}
    </nav>
  </>
}

export function App() {
  useTheme()
  const [skipInstall, setSkipInstall] = useState(isStandalone() || sessionStorage.getItem('skipInstall') === '1')
  if (onboarding.value === 'pending') {
    if (!skipInstall) return <InstallCard onSkip={() => { sessionStorage.setItem('skipInstall', '1'); setSkipInstall(true) }} />
    return <Onboarding firstRun />
  }
  if (onboarding.value == null) return null
  return <LocationProvider><Shell /></LocationProvider>
}
