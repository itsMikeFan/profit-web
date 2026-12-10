import { options } from 'preact'

// Preact 11 no longer adds "px" to numeric inline styles; restore the Preact 10 / React behaviour (regex from preact/compat).
const NON_DIMENSIONAL = /^(-|f[lo].*[^se]$|g.{5,}[^ps]$|z|o[pr]|(W.{5})?[lL]i.*(t|mp)$|an|(bo|s).{4}Im|sca|m.{6}[ds]|ta|c.*[st]$|wido|ini|asp|fill|st)/
const prev = options.vnode
options.vnode = (v) => {
  const style = (v.props as { style?: unknown }).style
  if (typeof v.type === 'string' && style && typeof style === 'object') {
    let copy: Record<string, unknown> | null = null
    for (const [k, x] of Object.entries(style)) {
      if (typeof x === 'number' && x !== 0 && !NON_DIMENSIONAL.test(k)) (copy ??= { ...style })[k] = `${x}px`
    }
    if (copy) (v.props as { style?: unknown }).style = copy
  }
  prev?.(v)
}
