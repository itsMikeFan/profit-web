import { useLocation } from 'preact-iso'
import type { DayDot, Flame, GameState, WeekState } from '../core/game'
import { Levels } from '../core/levels'
import { weekdayName, MONTHS } from '../core/dates'
import { BADGES, celebration, dismissCelebration, EVENTS, FLAMES, gameSettings, gameState, pausableWeeks, REWARDS, TITLES, updateGame } from '../data/game'
import { theme } from '../data/settings'
import { PALETTES } from '../ui/palettes'
import { gymToday } from '../ui/today'
import { Button, Card, Checkbox, Chip, Dialog, Icon, LinearProgress, Spinner, Switch } from '../ui/m3'

/** Port of Android feature/game/GameUi.kt. */
const FLAME_COLOURS: Record<string, string> = { orange: '#FF7A1A', blue: '#3FA9F5', violet: '#9B6BFF', white_gold: '#F4D58D' }
const FROZEN_BLUE = '#7FC8F8'
const TROPHY_COLOURS: Record<string, string> = { trophy_iron: '#9AA3AD', trophy_silver: '#D5DBE1', trophy_gold: '#E2B84A' }
const RING_COLOURS: Record<string, string> = { bronze: '#C07A3E', silver: '#C9D1D9', gold: '#E2B84A' }
const levelLine = (s: GameState) => `Level ${s.level} · ${TITLES[s.title] ?? s.title}`

export function FlameBadge({ flame, colour, number, size = 40 }: { flame: Flame; colour: string; number: number; size?: number }) {
  const tint = flame === 'UNLIT' ? 'var(--text2)' : flame === 'FROZEN' ? FROZEN_BLUE : FLAME_COLOURS[colour] ?? FLAME_COLOURS.orange
  const blazing = flame === 'BLAZING'
  return <div class="col" style={{ alignItems: 'center' }}>
    <div class={blazing ? 'flame blazing' : 'flame'} style={{ width: size + 12, height: size + 12, background: blazing ? `color-mix(in srgb, ${tint} 18%, transparent)` : undefined }}>
      <Icon name={flame === 'FROZEN' ? 'ac_unit' : 'local_fire_department'} size={blazing ? size + 8 : size} color={tint} />
    </div>
    <span class="title-m bold">{number}</span>
  </div>
}

export function XpBar({ s }: { s: GameState }) {
  return <div class="col" style={{ gap: 2 }}>
    <LinearProgress value={s.xpInLevel / s.xpForNext} />
    <span class="body-s muted">{s.xpInLevel} / {s.xpForNext} XP</span>
  </div>
}

function WeekDots({ dots }: { dots: DayDot[] }) {
  const trained = dots.map((d, i) => (d === 'TRAINED' ? weekdayName(i + 1) : null)).filter(Boolean).join(', ')
  return <div class="row gap8" role="img" aria-label={trained || 'No workouts this week'}>
    {dots.map((d, i) => <div key={i} class="col" style={{ alignItems: 'center' }}>
      <span class={`weekdot weekdot-${d.toLowerCase()}`} />
      <span class="label-s muted">{weekdayName(i + 1)[0]}</span>
    </div>)}
  </div>
}

/** Top card on Today: flame, level, XP and this week's days. Never says to train on a rest day. */
export function StreakStrip() {
  const { route } = useLocation()
  const s = gameState.value, g = gameSettings.value
  if (!s || !g.enabled) return null
  const line = s.flame === 'FROZEN' && s.trainedThisWeek === 0 ? 'Paused this week. Get well.'
    : s.trainedThisWeek > 0 && !s.weekDots.includes('PLANNED') ? 'Week kept, enjoy your rest'
      : s.trainedThisWeek > 0 ? `${s.trainedThisWeek} this week` : null
  return <Card onClick={() => route('/profile')}>
    <div class="row gap12 pad12">
      <FlameBadge flame={s.flame} colour={g.flame} number={s.flameDays} />
      <div class="col grow gap6">
        <span class="title-s">{levelLine(s)}</span>
        <XpBar s={s} />
        <WeekDots dots={s.weekDots} />
        {line && <span class="body-s muted">{line}</span>}
      </div>
    </div>
  </Card>
}

function LevelRing({ level, highest }: { level: number; highest: number }) {
  const ring = Levels.ringFor(highest)
  const stars = Levels.starsFor(highest)
  return <div class="col" style={{ alignItems: 'center' }}>
    <div class="level-ring" style={{ borderColor: ring ? RING_COLOURS[ring] : 'var(--border)' }}><span class="headline-s bold">{level}</span></div>
    {stars > 0 && <span class="label-s" style={{ color: RING_COLOURS.gold }}>{'★'.repeat(stars)}</span>}
  </div>
}

/** Level, title, streak and trophies; first item on Progress and the head of the Profile screen. */
export function ProfileCard({ link }: { link: boolean }) {
  const { route } = useLocation()
  const s = gameState.value, g = gameSettings.value
  if (!s || !g.enabled) return null
  return <Card onClick={link ? () => route('/profile') : undefined}>
    <div class="col gap10 pad16">
      <div class="row" style={{ gap: 14 }}>
        <LevelRing level={s.level} highest={g.highestLevel} />
        <div class="col grow gap4">
          <span class="title-l">{TITLES[s.title] ?? s.title}</span>
          <span class="body-s">{s.xp} XP in total · {s.workouts} workouts</span>
          <XpBar s={s} />
        </div>
      </div>
      <div class="row gap12">
        <FlameBadge flame={s.flame} colour={g.flame} number={s.flameDays} size={28} />
        <div class="col grow">
          <span class="body-m">{s.flameDays} training days in this streak</span>
          <span class="body-s muted">{s.streakWeeks} weeks kept · best {Math.max(s.bestStreakWeeks, g.bestStreakWeeks)}</span>
        </div>
        {/* Trophy shelf: trophies earned at levels 20, 30 and 50 stay for good. */}
        {Levels.rewards.filter(([l, id]) => TROPHY_COLOURS[id] && g.highestLevel >= l).map(([, id]) =>
          <Icon key={id} name="emoji_events" size={28} color={TROPHY_COLOURS[id]} label={REWARDS[id]} />)}
      </div>
    </div>
  </Card>
}

/** Trophy case, streak history and the rewards ahead. */
export function ProfileScreen() {
  const { route } = useLocation()
  const s = gameState.value, g = gameSettings.value
  if (!s) return <Spinner />
  const badges = [...s.badges].sort((a, b) => Number(b.earned) - Number(a.earned))
  return <div class="page" style={{ gap: 10 }}>
    <ProfileCard link={false} />
    <div class="row">
      <span class="body-m grow">Freeze tokens: {s.tokens}</span>
      <Button variant="outlined" onClick={() => route('/settings')}>Pause the streak</Button>
    </div>
    <h2 class="title-m">Last 26 weeks</h2>
    <StreakHistory history={s.history} />
    <h2 class="title-m" style={{ paddingTop: 8 }}>Trophy case</h2>
    <div class="grid2">
      {badges.map((b) => <Card key={b.id}>
        <div class="col gap4 pad12">
          <Icon name={b.earned ? 'emoji_events' : 'lock'} color={b.earned ? 'var(--accent)' : 'var(--text2)'} />
          <span class="label-l">{BADGES[b.id]?.[0] ?? b.id}</span>
          <span class="body-s muted">{BADGES[b.id]?.[1]}</span>
          {!b.earned && b.target > 1 && <span class="body-s">{b.progress} / {b.target}</span>}
        </div>
      </Card>)}
    </div>
    <h2 class="title-m" style={{ paddingTop: 8 }}>Level rewards</h2>
    {Levels.rewards.map(([level, id]) => {
      const earned = g.highestLevel >= level
      return <div class="row gap10" key={id}>
        <Icon name={earned ? 'check_circle' : 'lock'} color={earned ? 'var(--accent)' : 'var(--text2)'} />
        <span class="body-m grow">{REWARDS[id]}</span>
        <span class="body-s muted">Level {level}</span>
      </div>
    })}
  </div>
}

/** One square per week: kept, frozen by a token, paused, missed (neutral grey, never red) and the current week. */
function StreakHistory({ history }: { history: [string, WeekState][] }) {
  return <div class="streak-history">
    {history.map(([monday, w]) => <span key={monday} class={`week week-${w.toLowerCase()}`} title={`Week of ${monday}`} />)}
  </div>
}

/** The dialog after a workout, a level-up, or the first open after the update. Hidden on the workout screen. */
export function CelebrationDialog() {
  const { path } = useLocation()
  const c = celebration.value, s = gameState.value
  if (!c || !s || path.startsWith('/session/')) return null
  const reward = c.rewards.find((r) => r.startsWith('theme_'))
  const palette = reward && PALETTES.find((p) => p.id === reward.slice(6))
  return <Dialog
    onDismiss={() => dismissCelebration()}
    icon={<Icon name="local_fire_department" color={FLAME_COLOURS.orange} />}
    title={c.intro ? 'Levels and streaks are here' : c.newLevel != null ? `Level ${c.newLevel}!` : `+${c.gained} XP`}
    buttons={<>
      {palette && <Button variant="text" onClick={() => { theme.value = palette.id; dismissCelebration() }}>Try {palette.name}</Button>}
      <Button onClick={() => dismissCelebration()}>Nice</Button>
    </>}>
    <div class="col gap8 body-m">
      {c.intro
        ? <p>Your {s.workouts} workouts so far earned {s.xp} XP. You are level {s.level}, {TITLES[s.title]}, with a {s.streakWeeks}-week streak.</p>
        : c.events.map((e, i) => <div class="row" key={i}><span class="grow">{EVENTS[e.kind] ?? e.kind}</span><span class="semibold">+{e.xp}</span></div>)}
      <span class="title-s" style={{ color: 'var(--text)' }}>{levelLine(s)}</span>
      <XpBar s={s} />
      {c.rewards.length > 0 && <><span class="semibold">Unlocked</span>{c.rewards.map((r) => <span key={r}>• {REWARDS[r] ?? r}</span>)}</>}
      {c.badges.length > 0 && <><span class="semibold">New badges</span>{c.badges.map((b) => <span key={b}>• {BADGES[b]?.[0] ?? b}</span>)}</>}
    </div>
  </Dialog>
}

/** Settings: the off switch, paused weeks and flame colour. (The app icon can't change on an iPhone web app.) */
export function GameSection() {
  const g = gameSettings.value
  const best = Math.max(g.bestStreakWeeks, gameState.value?.bestStreakWeeks ?? 0)
  return <div class="col gap8">
    <h2 class="title-m">Levels and streaks</h2>
    <div class="row row-click" onClick={() => updateGame((x) => ({ ...x, enabled: !x.enabled }))}>
      <div class="col grow">
        <span class="body-l">Show levels and streaks</span>
        <span class="body-s muted">XP for every workout, never for how much you lift.</span>
      </div>
      <Switch checked={g.enabled} label="Show levels and streaks" onChange={(on) => updateGame((x) => ({ ...x, enabled: on }))} />
    </div>
    {g.enabled && <>
      <h3 class="title-s" style={{ paddingTop: 8 }}>Pause the streak</h3>
      <span class="body-s muted">Sick, injured or away? A paused week never breaks your streak.</span>
      {pausableWeeks(gymToday.value).map(([monday, label]) => {
        const paused = g.pauses.includes(monday)
        const toggle = () => updateGame((x) => ({ ...x, pauses: paused ? x.pauses.filter((p) => p !== monday) : [...x.pauses, monday].sort() }))
        return <div class="row row-click" key={monday} onClick={toggle}>
          <Checkbox checked={paused} />
          <span class="body-l">{label ?? `Week of ${Number(monday.slice(8))} ${MONTHS[Number(monday.slice(5, 7)) - 1]}`}</span>
        </div>
      })}
      <h3 class="title-s" style={{ paddingTop: 8 }}>Flame colour</h3>
      <div class="chips">
        {Levels.flames.map(([weeks, id]) => {
          const open = best >= weeks
          return <Chip key={id} selected={g.flame === id} disabled={!open} onClick={() => updateGame((x) => ({ ...x, flame: id }))}>
            {!open && <Icon name="lock" size={16} />}{open ? FLAMES[id] : `${weeks}-week streak`}
          </Chip>
        })}
      </div>
    </>}
  </div>
}
