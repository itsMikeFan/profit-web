import { useRef, useState } from 'preact/hooks'
import { exportBackup, importBackup, summary } from '../data/backup'
import { game, keepAwake, lastBackupAt, onboardingAnswers, restSound, theme } from '../data/settings'
import { localDate } from '../core/dates'
import { PALETTES } from '../ui/palettes'
import { Onboarding } from './onboarding'

const settingsJson = () => ({ theme: theme.value, ...(onboardingAnswers.value ? { onboardingAnswers: onboardingAnswers.value } : {}), game: game.value })

/** Applies a backup's settings like Android: theme if known, quiz answers, game settings. Android's "dynamic" becomes "system". */
function applySettings(s: Record<string, unknown> | undefined) {
  if (!s) return
  const t = s.theme === 'dynamic' ? 'system' : s.theme
  if (typeof t === 'string' && (t === 'system' || PALETTES.some((p) => p.id === t))) theme.value = t
  if (s.onboardingAnswers && typeof s.onboardingAnswers === 'object') onboardingAnswers.value = s.onboardingAnswers as Record<string, unknown>
  if (s.game && typeof s.game === 'object') game.value = s.game as Record<string, unknown>
}

export function Settings() {
  const [quiz, setQuiz] = useState(false)
  const [msg, setMsg] = useState<string>()
  if (quiz) return <Onboarding firstRun={false} onDone={() => setQuiz(false)} />

  const doExport = async () => {
    const json = JSON.stringify(await exportBackup(settingsJson()))
    const name = `profit-backup-${localDate(new Date())}.json`
    const file = new File([json], name, { type: 'application/json' })
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000) }
      lastBackupAt.value = Date.now()
      setMsg('Backup saved.')
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg(`Couldn't save: ${(e as Error).message}`) }
  }

  return <div class="page">
    <div class="card">
      <h3>Theme</h3>
      <select value={theme.value} onChange={(e) => { theme.value = e.currentTarget.value }}>
        <option value="system">Match system (Daylight / Midnight)</option>
        {PALETTES.filter((p) => p.minLevel === 0 || p.id === theme.value).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
    <div class="card">
      <h3>Workouts</h3>
      <label class="choice"><input type="checkbox" checked={keepAwake.value} onChange={(e) => { keepAwake.value = e.currentTarget.checked }} /> Keep the screen on during workouts</label>
      <label class="choice"><input type="checkbox" checked={restSound.value} onChange={(e) => { restSound.value = e.currentTarget.checked }} /> Chime when rest is done</label>
      <p class="hint">The chime only plays while ProFit is on screen, and the iPhone's silent switch mutes it.</p>
      <button onClick={() => setQuiz(true)}>New plan from quiz</button>
      <p class="hint">Your current plan and all history stay.</p>
    </div>
    <div class="card">
      <h3>Backup</h3>
      <p class="hint">Everything is stored only on this phone. A backup file works in the Android app too.</p>
      <button class="primary" onClick={doExport}>Save a backup</button>
      <RestoreButton label="Restore from a backup" onRestored={async () => setMsg('Backup restored.')} />
      {lastBackupAt.value && <p class="hint">Last backup {new Date(lastBackupAt.value).toLocaleDateString()}</p>}
      {msg && <p>{msg}</p>}
    </div>
    <div class="card">
      <h3>About</h3>
      <p class="hint">ProFit web · exercise data and photos from <a href="https://github.com/yuhonas/free-exercise-db">free-exercise-db</a> (Unlicense).</p>
    </div>
  </div>
}

/** Picks a backup file, shows what it holds, then merges or replaces. */
export function RestoreButton({ label, onRestored }: { label: string; onRestored: () => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ json: Record<string, unknown>; counts: Record<string, number> }>()
  const [problem, setProblem] = useState<string>()
  const read = async (f: File) => {
    setProblem(undefined)
    try { const json = JSON.parse(await f.text()); setPending({ json, counts: summary(json) }) } catch (e) { setProblem((e as Error).message) }
  }
  const apply = async (replace: boolean) => {
    if (replace && !confirm('Replace everything on this phone with the backup?')) return
    try { await importBackup(pending!.json, replace); applySettings(pending!.json.settings as Record<string, unknown>); setPending(undefined); await onRestored() }
    catch (e) { setProblem(`Nothing was changed: ${(e as Error).message}`) }
  }
  return <>
    <button class="text" onClick={() => input.current?.click()}>{label}</button>
    <input ref={input} type="file" accept="application/json,.json,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void read(f); e.currentTarget.value = '' }} />
    {problem && <p class="error">{problem}</p>}
    {pending && <div class="card">
      <p>This backup has {pending.counts.WorkoutSession} workouts, {pending.counts.SetEntry} sets, {pending.counts.Plan} plans and {pending.counts.BodyWeight} weigh-ins.</p>
      <p class="hint">Merge keeps what's here and adds the backup. Replace wipes this phone first.</p>
      <div class="row"><button onClick={() => setPending(undefined)}>Cancel</button><button onClick={() => apply(true)}>Replace</button><button class="primary" onClick={() => apply(false)}>Merge</button></div>
    </div>}
  </>
}
