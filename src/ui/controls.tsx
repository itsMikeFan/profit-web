import { useState } from 'preact/hooks'
import { Button, Icon, IconButton, Sheet, Switch } from './m3'

/** Big − value + control; tapping the value opens the keypad (never the phone keyboard). Port of Controls.kt. */
export function Stepper({ text, onMinus, onPlus, onTapValue, minusLabel, plusLabel, class: c }: {
  text: string; onMinus: () => void; onPlus: () => void; onTapValue?: () => void; minusLabel: string; plusLabel: string; class?: string
}) {
  // The number shrinks to fit instead of being cut off ("12" showed as "1", "BW+5" as "BW").
  const size = text.length <= 4 ? 22 : text.length <= 6 ? 18 : 14
  return <div class={`stepper ${c ?? ''}`}>
    <IconButton icon="remove" label={minusLabel} variant="tonal" onClick={onMinus} />
    <button type="button" class="stepper-value" style={{ fontSize: size }} onClick={onTapValue}>{text}</button>
    <IconButton icon="add" label={plusLabel} variant="tonal" onClick={onPlus} />
  </div>
}

/**
 * Compact numeric keypad in a bottom sheet. With [failure] set (reps) it also shows a "Reached failure"
 * switch; [onDone] gets its value, or null when it isn't shown.
 */
export function KeypadSheet({ title, initial, allowDecimal, sameAsLast, failure, onDismiss, onDone }: {
  title: string; initial: string; allowDecimal: boolean; sameAsLast: string | null; failure: boolean | null
  onDismiss: () => void; onDone: (value: string, failure: boolean | null) => void
}) {
  const [value, setValue] = useState(initial)
  const [toFailure, setToFailure] = useState(failure)
  const [fresh, setFresh] = useState(true)
  const type = (c: string) => {
    const base = fresh ? '' : value
    setFresh(false)
    if (c === '.' && (!allowDecimal || base.includes('.'))) return
    if (base.length < 6) setValue(base + c)
  }
  const rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['.', '0', '<']]
  return <Sheet onDismiss={onDismiss}>
    <div class="col gap8 pad16">
      <h2 class="title-m">{title}</h2>
      <div class="display-s" style={{ textAlign: 'right' }}>{value || '0'}</div>
      {toFailure != null && <div class="row row-click" onClick={() => setToFailure(!toFailure)}>
        <div class="col grow">
          <span class="title-s">Reached failure</span>
          <span class="body-s">Couldn't do another rep</span>
        </div>
        <Switch checked={toFailure} label="Reached failure" onChange={setToFailure} />
      </div>}
      {rows.map((row) => <div class="row gap8" key={row[0]}>
        {row.map((key) => <button type="button" key={key} class="btn btn-tonal key" disabled={key === '.' && !allowDecimal}
          aria-label={key === '<' ? 'Delete' : key}
          onClick={() => { if (key === '<') { setFresh(false); setValue(value.slice(0, -1)) } else type(key) }}>
          {key === '<' ? <Icon name="backspace" /> : <span class="title-l">{key}</span>}
        </button>)}
      </div>)}
      {sameAsLast != null && <Button variant="outlined" wide class="h48" onClick={() => { setValue(sameAsLast); setFresh(false) }}>Same as last</Button>}
      <div class="row gap8">
        <Button variant="outlined" big class="grow" onClick={onDismiss}>Cancel</Button>
        <Button big class="grow" onClick={() => onDone(value, toFailure)}>Done</Button>
      </div>
    </div>
  </Sheet>
}

/** Parses "12", "12.5" or "12,5"; null when empty or not a number. */
export const parseNumber = (text: string): number | null => {
  const t = text.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
