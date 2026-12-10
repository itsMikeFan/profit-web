import { useEffect, useRef, useState } from 'preact/hooks'
import { useLocation } from 'preact-iso'
import type { ComponentChildren } from 'preact'
import { exportBackup, importBackup, summary } from '../data/backup'
import { game, keepAwake, lastBackupAt, onboardingAnswers, restSound, theme } from '../data/settings'
import { gameFromJson, gameSettings, mergeGame } from '../data/game'
import { currentTarget, saveTarget } from '../data/food'
import { db } from '../data/db'
import { localDate } from '../core/dates'
import { Nutrition } from '../core/nutrition'
import { PALETTES, type Palette } from '../ui/palettes'
import { useLive } from '../ui/live'
import { gymToday } from '../ui/today'
import { parseNumber } from '../ui/controls'
import { Button, Card, Dialog, Icon, Radio, Switch, TextField } from '../ui/m3'
import { GameSection } from './game'

/** Port of Android's SettingsScreen (ProFitApp.kt) and feature/settings/*: one flat card per section. */
export function Settings() {
  return <div class="page">
    {[<PlansSection />, <AppearanceSection />, <GameSection />, <TargetsSection />, <WorkoutSection />, <BackupSection />].map((section, i) =>
      <Card key={i}><div class="pad16">{section}</div></Card>)}
    <p class="body-s">Version {__APP_VERSION__} (web)</p>
    <p class="body-s muted">Credits: exercise data and images from free-exercise-db (Unlicense). Food data from Open Food Facts (openfoodfacts.org), licensed ODbL; product images CC BY-SA.</p>
  </div>
}

/** Which plan is active, and a new one from the quiz. Nothing changes unless tapped. */
function PlansSection() {
  const { route } = useLocation()
  const plans = useLive(() => db.Plan.toArray(), [])
  return <div class="col gap4">
    <h2 class="title-m">Training plan</h2>
    {plans?.map((p) => <button type="button" key={p.id} class="row-click row" role="radio" aria-checked={p.isActive} style={{ padding: '4px 0' }}
      onClick={() => db.transaction('rw', db.Plan, async () => {
        for (const x of await db.Plan.toArray()) if (x.isActive !== (x.id === p.id)) await db.Plan.update(x.id, { isActive: x.id === p.id, updatedAt: Date.now() })
      })}>
      <Radio checked={p.isActive} />
      <div class="col" style={{ paddingLeft: 2 }}>
        <span class="body-l">{p.name}</span>
        <span class="body-s">Started {p.startDate}</span>
      </div>
    </button>)}
    {plans && plans.length > 1 && <p class="body-s">Tap a plan to switch to it. History from every plan is kept.</p>}
    <Button variant="outlined" style={{ alignSelf: 'flex-start' }} onClick={() => route('/plan/new')}>New plan from quiz</Button>
  </div>
}

interface Choice { id: string; name: string; kind: string; swatches: Palette[]; locked?: boolean }

/** Pick one of the themes; applies instantly and is remembered. Earned themes unlock with levels. */
function AppearanceSection() {
  const g = gameSettings.value
  const byId = (id: string) => PALETTES.find((p) => p.id === id)!
  const choices: Choice[] = [
    { id: 'system', name: 'Match system', kind: 'Light or dark', swatches: [byId('daylight'), byId('midnight')] },
    ...PALETTES.filter((p) => p.minLevel === 0).map((p) => ({ id: p.id, name: p.name, kind: p.light ? 'Light' : 'Dark', swatches: [p] })),
  ]
  // Earned by level; hidden while levels are switched off unless already earned.
  const earned: Choice[] = PALETTES.filter((p) => p.minLevel > 0 && (g.enabled || g.highestLevel >= p.minLevel)).map((p) => {
    const locked = g.highestLevel < p.minLevel
    return { id: p.id, name: p.name, kind: locked ? `Level ${p.minLevel}` : 'Dark', swatches: [p], locked }
  })
  return <div class="col gap8">
    <h2 class="title-m">Appearance</h2>
    <div class="grid2">{choices.map((c) => <ThemeTile key={c.id} c={c} />)}</div>
    {earned.length > 0 && <>
      <h3 class="title-s" style={{ paddingTop: 8 }}>Earned themes</h3>
      <div class="grid2">{earned.map((c) => <ThemeTile key={c.id} c={c} />)}</div>
    </>}
  </div>
}

function ThemeTile({ c }: { c: Choice }) {
  const selected = theme.value === c.id
  return <button type="button" class={`tile${selected ? ' tile-on' : ''}`} role="radio" aria-checked={selected} disabled={c.locked}
    onClick={() => { if (!c.locked) theme.value = c.id }}>
    <div class="tile-preview">{c.swatches.map((p) => <Preview key={p.id} p={p} />)}</div>
    <div class="row">
      <div class="col grow">
        <span class="label-l">{c.name}</span>
        <span class="body-s muted">{c.kind}</span>
      </div>
      {c.locked && <Icon name="lock" size={20} />}
      {selected && <Icon name="check_circle" size={20} color="var(--accent)" />}
    </div>
  </button>
}

/** A tiny screen: background, a card with two text lines and an accent button. */
function Preview({ p }: { p: Palette }) {
  const [bg, surface, , border, text, muted, accent] = p.c.map((h) => `#${h}`)
  return <div class="swatch" style={{ background: bg }}>
    <div class="swatch-card" style={{ background: surface, borderColor: border }}>
      <span style={{ width: 36, height: 4, background: text }} />
      <span style={{ width: 24, height: 4, background: muted }} />
      <span style={{ width: 20, height: 8, background: accent, borderRadius: 4 }} />
    </div>
  </div>
}

/** Daily kcal and macro targets. Saving starts a new target from today. */
function TargetsSection() {
  const target = useLive(() => currentTarget(gymToday.value), [gymToday.value])
  const [v, setV] = useState(['', '', '', ''])
  const [saved, setSaved] = useState(false)
  useEffect(() => { if (target) setV([target.kcal, target.protein, target.carbs, target.fat].map(Nutrition.fmt)) }, [target?.id])
  const values = v.map(parseNumber)
  const field = (i: number, label: string) => <TextField class="grow" label={label} value={v[i]} decimal error={v[i].trim() !== '' && values[i] == null}
    onInput={(x) => { const n = [...v]; n[i] = x; setV(n); setSaved(false) }} />
  return <div class="col gap6">
    <h2 class="title-m">Daily targets</h2>
    <div class="row gap6">{field(0, 'kcal')}{field(1, 'Protein g')}</div>
    <div class="row gap6">{field(2, 'Carbs g')}{field(3, 'Fat g')}</div>
    <Button style={{ alignSelf: 'flex-start' }} disabled={!values.every((x) => x != null && x >= 0)} onClick={async () => {
      await saveTarget({ kcal: values[0]!, protein: values[1]!, carbs: values[2]!, fat: values[3]! })
      setSaved(true)
    }}>Save</Button>
    {saved && <p class="body-s">Targets saved from today.</p>}
  </div>
}

/** Web only (Android does both on its own): the iPhone needs a switch for the screen lock and the chime. */
function WorkoutSection() {
  const row = (label: string, hint: string, value: boolean, set: (v: boolean) => void) =>
    <div class="row row-click gap8" onClick={() => set(!value)}>
      <div class="col grow"><span class="body-l">{label}</span><span class="body-s muted">{hint}</span></div>
      <Switch checked={value} label={label} onChange={set} />
    </div>
  return <div class="col gap8">
    <h2 class="title-m">Workout screen</h2>
    {row('Keep the screen on', 'While a workout is open.', keepAwake.value, (x) => { keepAwake.value = x })}
    {row('Sound when rest is done', 'Plays while ProFit is on screen. The silent switch mutes it.', restSound.value, (x) => { restSound.value = x })}
  </div>
}

const settingsJson = () => ({ theme: theme.value, ...(onboardingAnswers.value ? { onboardingAnswers: onboardingAnswers.value } : {}), game: game.value })

/** Imports a backup's settings like Android's applyBackup: theme if known, quiz answers, levels and streaks. */
function applySettings(s: Record<string, unknown> | undefined, replace: boolean) {
  if (!s) return
  const t = s.theme === 'dynamic' ? 'system' : s.theme
  if (typeof t === 'string' && (t === 'system' || PALETTES.some((p) => p.id === t))) theme.value = t
  if (s.game && typeof s.game === 'object') {
    const imported = gameFromJson(s.game)
    game.value = (replace ? imported : mergeGame(gameSettings.value, imported)) as unknown as Record<string, unknown>
  }
  if (s.onboardingAnswers && typeof s.onboardingAnswers === 'object') onboardingAnswers.value = s.onboardingAnswers as Record<string, unknown>
}

/** Export everything to one JSON file (Files, iCloud Drive, or another app), and import it back. */
function BackupSection() {
  const [status, setStatus] = useState<string>()
  const doExport = async () => {
    try {
      const json = JSON.stringify(await exportBackup(settingsJson()))
      const name = `profit-backup-${localDate(new Date())}.json`
      const file = new File([json], name, { type: 'application/json' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000) }
      lastBackupAt.value = Date.now()
      setStatus('Backup saved.')
    } catch (e) { if ((e as Error).name !== 'AbortError') setStatus(`Backup failed: ${(e as Error).message}`) }
  }
  return <div class="col gap6">
    <h2 class="title-m">Backup</h2>
    <p class="body-s">Everything (workouts, foods, recipes, log, weight) in one file. Save it to Files or iCloud Drive. The same file works in the Android app.</p>
    <div class="row gap8">
      <Button variant="outlined" onClick={doExport}>Export</Button>
      <RestoreButton label="Import" outlined onRestored={async () => setStatus('Backup imported.')} onError={(m) => setStatus(`Backup failed: ${m}`)} />
    </div>
    {status && <p class="body-s">{status}</p>}
  </div>
}

/** Picks a backup file, shows what it holds, then merges or replaces (Android's import dialog). */
export function RestoreButton({ label, outlined, onRestored, onError }: {
  label: ComponentChildren; outlined?: boolean; onRestored: () => Promise<void>; onError?: (m: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ json: Record<string, unknown>; counts: Record<string, number> }>()
  const [problem, setProblem] = useState<string>()
  const fail = (m: string) => (onError ? onError(m) : setProblem(m))
  const read = async (f: File) => {
    setProblem(undefined)
    try { const json = JSON.parse(await f.text()); setPending({ json, counts: summary(json) }) } catch (e) { fail((e as Error).message) }
  }
  const apply = async (replace: boolean) => {
    const p = pending!
    setPending(undefined)
    try { await importBackup(p.json, replace); applySettings(p.json.settings as Record<string, unknown>, replace); await onRestored() }
    catch (e) { fail((e as Error).message) }
  }
  return <>
    <Button variant={outlined ? 'outlined' : 'text'} onClick={() => input.current?.click()}>{label}</Button>
    <input ref={input} type="file" accept="application/json,.json,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void read(f); e.currentTarget.value = '' }} />
    {problem && <p class="body-s error">{problem}</p>}
    {pending && <Dialog title="Import" onDismiss={() => setPending(undefined)}
      buttons={<>
        <Button variant="text" onClick={() => setPending(undefined)}>Cancel</Button>
        <Button variant="text" onClick={() => apply(true)}>Replace all</Button>
        <Button variant="text" onClick={() => apply(false)}>Merge</Button>
      </>}>
      <div class="col gap4">
        <p>This backup contains:</p>
        {Object.entries(pending.counts).filter(([, n]) => n > 0).map(([t, n]) => <p key={t} class="body-s">{t}: {n}</p>)}
        <p class="body-s">Merge keeps your data and adds or updates rows from the file. Replace deletes everything here first.</p>
      </div>
    </Dialog>}
  </>
}
