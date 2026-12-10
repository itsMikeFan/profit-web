import type { ButtonHTMLAttributes, ComponentChildren, CSSProperties, TargetedEvent } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { signal } from '@preact/signals'
import { ICONS, type IconName } from './icons'

/**
 * The few Material 3 components the Android app uses (Compose material3 1.3), drawn with the same
 * colour slots, sizes and shapes so the web app looks and behaves like the phone app. Styles in styles.css.
 */

type Btn = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'icon'>
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export function Icon({ name, size = 24, color, class: c, label }: { name: IconName; size?: number; color?: string; class?: string; label?: string }) {
  return <svg class={cx('icon', c)} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" style={color ? { color } : undefined}
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
}

/** Filled (default), tonal, outlined or text button; `big` is the 56 dp start/finish button, `wide` fills the row. */
export function Button({ variant = 'filled', big, wide, danger, class: c, children, ...rest }: Btn & {
  variant?: 'filled' | 'tonal' | 'outlined' | 'text'; big?: boolean; wide?: boolean; danger?: boolean
}) {
  return <button type="button" class={cx('btn', `btn-${variant}`, big && 'btn-big', wide && 'wide', danger && 'btn-danger', c as string)} {...rest}>{children}</button>
}

export function IconButton({ icon, label, variant = 'standard', color, size = 40, class: c, ...rest }: Btn & {
  icon: IconName; label: string; variant?: 'standard' | 'filled' | 'tonal'; color?: string; size?: number
}) {
  return <button type="button" class={cx('icon-btn', `icon-btn-${variant}`, c as string)} aria-label={label} title={label}
    style={{ width: size, height: size, ...(color ? { color } : {}) }} {...rest}><Icon name={icon} /></button>
}

/** Flat card: surface colour, 1 px hairline border, 16 px corners (ProFitCard). */
export function Card({ children, onClick, class: c, style }: { children: ComponentChildren; onClick?: () => void; class?: string; style?: CSSProperties }) {
  return onClick
    ? <button type="button" class={cx('card', 'card-click', c)} style={style} onClick={onClick}>{children}</button>
    : <div class={cx('card', c)} style={style}>{children}</div>
}

export function Chip({ selected, onClick, children, disabled }: { selected: boolean; onClick: () => void; children: ComponentChildren; disabled?: boolean }) {
  return <button type="button" class={cx('chip', selected && 'chip-on')} aria-pressed={selected} disabled={disabled} onClick={onClick}>{children}</button>
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} class={cx('switch', checked && 'switch-on')}
    onClick={(e) => { e.stopPropagation(); haptic(); onChange(!checked) }}><span /></button>
}

export function Checkbox({ checked, onChange }: { checked: boolean; onChange?: (v: boolean) => void }) {
  return <span role="checkbox" aria-checked={checked} class={cx('checkbox', checked && 'checkbox-on')}
    onClick={onChange && ((e) => { e.stopPropagation(); onChange(!checked) })}>{checked && <Icon name="check" size={18} />}</span>
}

export function Radio({ checked }: { checked: boolean }) {
  return <span class={cx('radio', checked && 'radio-on')} aria-hidden="true"><span /></span>
}

/** Outlined text field with a floating label, like Compose OutlinedTextField. */
export function TextField({ label, value, onInput, error, hint, numeric, decimal, class: c, autoFocus, multiline }: {
  label: string; value: string; onInput: (v: string) => void; error?: boolean; hint?: string
  numeric?: boolean; decimal?: boolean; class?: string; autoFocus?: boolean; multiline?: boolean
}) {
  const props = {
    value, placeholder: ' ', 'aria-label': label, autoFocus,
    onInput: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => onInput(e.currentTarget.value),
  }
  return <label class={cx('field', error && 'field-error', c)}>
    {multiline ? <textarea rows={2} {...props} /> : <input {...props} inputMode={decimal ? 'decimal' : numeric ? 'numeric' : undefined} enterKeyHint="done" />}
    <span class="field-label">{label}</span>
    {hint && <span class="field-hint">{hint}</span>}
  </label>
}

/** M3 linear progress (1.3): rounded indicator, a 4 px gap, the track and its stop dot. */
export function LinearProgress({ value, color, track, class: c }: { value: number; color?: string; track?: string; class?: string }) {
  const v = Math.max(0, Math.min(1, value))
  return <div class={cx('linear', c)} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}
    style={{ '--ind': color ?? 'var(--accent)', '--track': track ?? 'var(--raised)' } as CSSProperties}>
    {v > 0 && <span class="linear-ind" style={{ flexGrow: v }} />}
    {v < 1 && <span class="linear-track" style={{ flexGrow: 1 - v }} />}
  </div>
}

export function CircularProgress({ value, size = 96, stroke = 8, color, children }: { value: number; size?: number; stroke?: number; color?: string; children?: ComponentChildren }) {
  const r = (size - stroke) / 2, len = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value))
  const gap = v > 0 && v < 1 ? (stroke + 4) : 0
  return <div class="circular" style={{ width: size, height: size }}>
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
      {v < 1 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--raised)" stroke-width={stroke} stroke-linecap="round"
        stroke-dasharray={`${Math.max(0, len * (1 - v) - gap * 2)} ${len}`} stroke-dashoffset={-(len * v + gap)} />}
      {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color ?? 'var(--accent)'} stroke-width={stroke} stroke-linecap="round"
        stroke-dasharray={`${len * v} ${len}`} />}
    </svg>
    <div class="circular-in">{children}</div>
  </div>
}

export function Spinner() {
  return <div class="loading"><svg class="spinner" width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" /></svg></div>
}

/** AlertDialog: title, text and right-aligned buttons on a 28 px rounded sheet; tapping outside dismisses. */
export function Dialog({ title, icon, children, buttons, onDismiss }: {
  title?: ComponentChildren; icon?: ComponentChildren; children?: ComponentChildren; buttons: ComponentChildren; onDismiss: () => void
}) {
  useEscape(onDismiss)
  return <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget) onDismiss() }}>
    <div class="dialog" role="dialog" aria-modal="true">
      {icon && <div class="dialog-icon">{icon}</div>}
      {title && <h2 class={cx('dialog-title', !!icon && 'center')}>{title}</h2>}
      {children && <div class="dialog-text">{children}</div>}
      <div class="dialog-buttons">{buttons}</div>
    </div>
  </div>
}

/** ModalBottomSheet, fully expanded, with the drag handle; swipe down or tap outside to dismiss. */
export function Sheet({ children, onDismiss }: { children: ComponentChildren; onDismiss: () => void }) {
  useEscape(onDismiss)
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)
  return <div class="scrim scrim-sheet" onClick={(e) => { if (e.target === e.currentTarget) onDismiss() }}>
    <div class="sheet" role="dialog" aria-modal="true" ref={ref}>
      <div class="sheet-handle"
        onPointerDown={(e) => { drag.current = { y: e.clientY, dy: 0 }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => {
          if (!drag.current || !ref.current) return
          drag.current.dy = Math.max(0, e.clientY - drag.current.y)
          ref.current.style.transform = `translateY(${drag.current.dy}px)`
        }}
        onPointerUp={() => {
          if (!ref.current) return
          if ((drag.current?.dy ?? 0) > 80) onDismiss(); else ref.current.style.transform = ''
          drag.current = null
        }}><span /></div>
      {children}
    </div>
  </div>
}

function useEscape(f: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') f() }
    addEventListener('keydown', h)
    return () => removeEventListener('keydown', h)
  }, [f])
}

/** DropdownMenu anchored under its trigger. */
export function Menu({ items, onDismiss }: { items: [string, () => void][]; onDismiss: () => void }) {
  useEscape(onDismiss)
  return <>
    <div class="menu-scrim" onClick={onDismiss} />
    <div class="menu" role="menu">
      {items.map(([label, f]) => <button type="button" role="menuitem" key={label} onClick={() => { onDismiss(); f() }}>{label}</button>)}
    </div>
  </>
}

export const Divider = () => <hr class="divider" />

// ---- Snackbar (SnackbarHostState): one at a time, 4 s like SnackbarDuration.Short, optional action.

interface Snack { text: string; action?: string; onAction?: () => void; id: number }
export const snack = signal<Snack | null>(null)
let timer = 0
export function showSnackbar(text: string, action?: string, onAction?: () => void) {
  clearTimeout(timer)
  snack.value = { text, action, onAction, id: Date.now() }
  timer = window.setTimeout(() => { snack.value = null }, 4000)
}
export function SnackbarHost({ class: c }: { class?: string }) {
  const s = snack.value
  if (!s) return null
  return <div class={cx('snackbar-host', c)} role="status" aria-live="polite">
    <div class="snackbar" key={s.id}>
      <span>{s.text}</span>
      {s.action && <button type="button" onClick={() => { snack.value = null; s.onAction?.() }}>{s.action}</button>}
    </div>
  </div>
}

// ---- Feel: ripples on press and a light haptic tap (iOS 18+ Safari gives one for a switch input).

let hapticLabel: HTMLLabelElement | null = null
export function haptic() {
  if (navigator.vibrate) { navigator.vibrate(10); return }
  if (!hapticLabel) {
    hapticLabel = document.createElement('label')
    hapticLabel.style.display = 'none'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    hapticLabel.appendChild(input)
    document.body.appendChild(hapticLabel)
  }
  hapticLabel.click()
}

/** Material ripple from the touch point on buttons, chips and clickable rows. */
export function installRipples() {
  addEventListener('pointerdown', (e) => {
    const el = (e.target as Element).closest?.('.btn, .icon-btn, .chip, .card-click, .row-click, .nav-item, .menu button, .key, .tile') as HTMLElement | null
    if (!el || (el as HTMLButtonElement).disabled) return
    const r = el.getBoundingClientRect()
    const size = Math.max(r.width, r.height) * 2
    const span = document.createElement('span')
    span.className = 'ripple'
    span.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`
    el.appendChild(span)
    const end = () => { span.classList.add('ripple-out'); setTimeout(() => span.remove(), 400) }
    addEventListener('pointerup', end, { once: true })
    addEventListener('pointercancel', end, { once: true })
  }, { passive: true })
}

/** Long press (500 ms, like combinedClickable onLongClick); moving the finger (a scroll) cancels it. */
export function useLongPress(onLong: (() => void) | undefined) {
  const t = useRef<{ id: number; x: number; y: number } | null>(null)
  const fired = useRef(false)
  if (!onLong) return {}
  const cancel = () => { if (t.current) clearTimeout(t.current.id); t.current = null }
  return {
    onPointerDown: (e: PointerEvent) => {
      cancel(); fired.current = false
      t.current = { id: window.setTimeout(() => { t.current = null; fired.current = true; haptic(); onLong() }, 500), x: e.clientX, y: e.clientY }
    },
    onPointerMove: (e: PointerEvent) => { if (t.current && Math.hypot(e.clientX - t.current.x, e.clientY - t.current.y) > 10) cancel() },
    onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel,
    // A long press is not also a tap.
    onClickCapture: (e: Event) => { if (fired.current) { fired.current = false; e.stopImmediatePropagation(); e.preventDefault() } },
    onContextMenu: (e: Event) => e.preventDefault(),
  }
}
