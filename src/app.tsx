import { useEffect, useState } from 'preact/hooks'
import { LocationProvider, Route, Router, useLocation } from 'preact-iso'
import { onboarding, theme } from './data/settings'
import { applyPalette, resolvePalette } from './ui/palettes'
import { Icon, IconButton, SnackbarHost } from './ui/m3'
import type { IconName } from './ui/icons'
import { Onboarding } from './features/onboarding'
import { Today } from './features/today'
import { Train } from './features/train'
import { Eat } from './features/eat'
import { AddFood } from './features/addFood'
import { Foods, FoodEdit } from './features/foods'
import { Recipes, RecipeEdit } from './features/recipes'
import { Scan } from './features/scan'
import { Progress } from './features/progress'
import { Settings } from './features/settings'
import { Session } from './features/session'
import { ExerciseScreen } from './features/exercise'
import { CelebrationDialog, ProfileScreen } from './features/game'
import { InstallCard, isStandalone } from './features/install'

/** Bottom tabs, as on Android (ProFitApp.kt). */
const TABS: [string, string, IconName][] = [['/today', 'Today', 'today'], ['/train', 'Train', 'fitness_center'], ['/eat', 'Eat', 'restaurant'], ['/progress', 'Progress', 'show_chart']]

/** TopAppBar title for every other screen. */
const TITLES: [RegExp, string][] = [
  [/^\/session\//, 'Workout'], [/^\/exercise\//, 'Exercise'], [/^\/eat\/add\//, 'Add food'], [/^\/foods/, 'Foods'], [/^\/food\//, 'Food'],
  [/^\/recipes/, 'Recipes'], [/^\/recipe\//, 'Recipe'], [/^\/scan/, 'Scan barcode'], [/^\/plan\/new/, 'New plan from quiz'], [/^\/profile/, 'Profile'],
]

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
  const tab = TABS.find(([p]) => path === p)
  const title = tab?.[1] ?? TITLES.find(([re]) => re.test(path))?.[1] ?? 'Settings'
  useEffect(() => { scrollTo(0, 0) }, [path])
  return <div class={tab ? 'has-nav' : ''} style={{ display: 'contents' }}>
    <header class="topbar">
      <div class="topbar-in">
        {!tab && <IconButton class="back" icon="arrow_back" label="Back" color="var(--text)" onClick={() => (history.length > 1 ? history.back() : route('/today'))} />}
        <h1>{title}</h1>
        {tab?.[0] === '/today' && <IconButton icon="settings" label="Settings" onClick={() => route('/settings')} />}
      </div>
    </header>
    <main>
      <div class="screen" key={path}>
        <Router>
          <Route path="/today" component={Today} />
          <Route path="/train" component={Train} />
          <Route path="/eat" component={Eat} />
          <Route path="/eat/add/:slot" component={AddFood} />
          <Route path="/foods" component={Foods} />
          <Route path="/food/:id" component={FoodEdit} />
          <Route path="/scan" component={Scan} />
          <Route path="/recipes" component={Recipes} />
          <Route path="/recipe/:id" component={RecipeEdit} />
          <Route path="/progress" component={Progress} />
          <Route path="/profile" component={ProfileScreen} />
          <Route path="/settings" component={Settings} />
          <Route path="/plan/new" component={() => <Onboarding firstRun={false} />} />
          <Route path="/session/:id" component={Session} />
          <Route path="/exercise/:id" component={ExerciseScreen} />
          <Route default component={Today} />
        </Router>
      </div>
    </main>
    {tab && <nav class="navbar">
      <div class="navbar-in">
        {TABS.map(([p, label, icon]) => <a key={p} href={p} class={tab[0] === p ? 'nav-item on' : 'nav-item'} aria-current={tab[0] === p ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); if (tab[0] !== p) route(p, true) }}>
          <span class="nav-ind"><Icon name={icon} /></span>{label}
        </a>)}
      </div>
    </nav>}
    {!path.startsWith('/session/') && <SnackbarHost class={tab ? undefined : 'no-nav'} />}
    <CelebrationDialog />
  </div>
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
