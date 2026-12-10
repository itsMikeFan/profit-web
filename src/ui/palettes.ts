/** The palettes from Android ui/theme/Palettes.kt, hex copied exactly, and Theme.kt's Material slot mapping as CSS variables. */
export interface Palette { id: string; name: string; light: boolean; c: string[]; minLevel: number }
// c: bgApp, bgSurface, bgRaised, borderSubtle, textPrimary, textSecondary, accent, onAccent, confirmed, likely, caution, danger, map[0..7]
const p = (id: string, name: string, light: boolean, hex: string, minLevel = 0): Palette => ({ id, name, light, c: hex.split(' '), minLevel })

export const PALETTES: Palette[] = [
  p('midnight', 'Midnight', false, '0F1115 171A21 1F232C 2A2F3A E6E8EE 9AA3B2 7B8CFF 0B0D12 3FB97F 5AA9FF E5A84B F06A6A 5B8DEF 3FB9A0 C77DDB E5A84B E0736A 9DB55A 8A93A6 5C6577'),
  p('daylight', 'Daylight', true, 'F6F7F9 FFFFFF FFFFFF E2E5EA 161A22 5B6473 3D5AFE FFFFFF 1A7F4B 0B5CAD 8A5A00 C62828 3D6FD6 1F9A82 A255BC C98A1E C9504A 6E8C2C 7A8394 A3ABB8'),
  p('graphite', 'Graphite', false, '000000 0A0A0A 141414 262626 EDEDED A3A3A3 2DD4AA 00140F 4ADE80 60A5FA FBBF24 F87171 5B8DEF 3FB9A0 C77DDB E5A84B E0736A 9DB55A 8A93A6 5C6577'),
  p('nord_frost', 'Nord Frost', false, '2E3440 3B4252 434C5E 4C566A ECEFF4 D8DEE9 88C0D0 2E3440 A3BE8C 8FBCBB EBCB8B EE9BA2 5B8DEF 3FB9A0 C77DDB E5A84B E0736A 9DB55A 8A93A6 5C6577'),
  p('espresso', 'Espresso', false, '17120F 201914 2B221B 3A2E25 F1E6D8 B9A592 D9A066 1A120B 9DBE7C 8FB6CF E6B35C E5806C 7C9BBF 86B59A B58FB0 DDAE6A D07C5F A9B86C 9A8878 5E4E42'),
  p('lofi_dusk', 'Lo-fi Dusk', false, '191829 201F33 29283F 353352 ECE8F7 A8A3C6 F4AFA3 1E1B2E 8ED6B9 8DB6F5 F3CB8D F28C9E 7F9DF0 6FCBB5 C59DF0 F2C98D EF8E9E A9D49A 9592B9 57547C'),
  p('lagoon', 'Lagoon', false, '0E1B1F 132429 1A2E34 24404A E3F1F0 93B3B3 5FD3C6 0B1A1C 7DD3A0 7FB8E8 EAC27A EE8A8A 6E9FE0 4FC2B0 A98FE0 E5BE79 E08876 9FCB7E 7F9EA3 3F5F66'),
  p('high_contrast', 'High Contrast', false, '000000 000000 000000 FFFFFF FFFFFF FFFFFF FFFF00 000000 00FF7F 00FFFF FFFF00 FF7070 5B8DEF 3FB9A0 C77DDB E5A84B E0736A 9DB55A 8A93A6 5C6577'),
  p('ember', 'Ember', false, '14100E 1C1613 261D18 3A2C24 F3E9E2 B8A79B FF7A1A 1A0D04 7FCB8A 7FB4E8 F2C14E F0706A 7C9BBF 86B59A B58FB0 DDAE6A D07C5F A9B86C 9A8878 5E4E42', 10),
  p('aurora', 'Aurora', false, '0B1020 111833 18213F 263157 E6ECFF 98A3C7 5EF2B0 04140D 6FE3A1 7AB8FF F5C76B FF7C8A 7F9DF0 4FD1B5 B794F6 F2C98D EF8E9E A9D49A 8E98C0 4A5480', 25),
  p('obsidian_gold', 'Obsidian Gold', false, '0A0A0B 121214 1A1A1D 2C2A24 F2EFE6 A9A396 E2B84A 1A1405 7BC98F 7FB0E0 E2B84A E5776F 5B8DEF 3FB9A0 C77DDB E5A84B E0736A 9DB55A 8A93A6 5C6577', 40),
]

/** Material slot names as CSS variables (see Theme.kt toColorScheme). */
const VARS = ['bg', 'surface', 'raised', 'border', 'text', 'text2', 'accent', 'on-accent', 'good', 'likely', 'caution', 'danger']

/** "system" follows the phone's dark mode with Daylight/Midnight; Android's "dynamic" has no web equivalent. */
export function resolvePalette(id: string, dark: boolean): Palette {
  return PALETTES.find((x) => x.id === id) ?? PALETTES.find((x) => x.id === (dark ? 'midnight' : 'daylight'))!
}

function luminance(hex: string) {
  const ch = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}
export function contrast(a: string, b: string) {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (hi + 0.05) / (lo + 0.05)
}

/** Colour for a muscle group, keyed by free-exercise-db muscle names (Tokens.kt). */
export function muscleColor(primaryMuscle: string | null | undefined): string {
  const m = primaryMuscle?.toLowerCase() ?? ''
  const i = ['lats', 'middle back', 'lower back', 'traps'].includes(m) ? 0 : ['hamstrings', 'calves'].includes(m) ? 1
    : ['shoulders', 'neck'].includes(m) ? 2 : ['biceps', 'triceps', 'forearms'].includes(m) ? 3 : m === 'chest' ? 4
    : ['quadriceps', 'glutes', 'abductors', 'adductors'].includes(m) ? 5 : m === 'abdominals' ? 6 : 7
  return `var(--map${i})`
}

export function applyPalette(pal: Palette) {
  const root = document.documentElement.style
  pal.c.slice(0, 12).forEach((hex, i) => root.setProperty(`--${VARS[i]}`, `#${hex}`))
  pal.c.slice(12).forEach((hex, i) => root.setProperty(`--map${i}`, `#${hex}`))
  const [bg, , , , text] = pal.c
  const on = (c: string) => `#${contrast(c, bg) >= contrast(c, text) ? bg : text}`
  root.setProperty('--on-likely', on(pal.c[9]))
  root.setProperty('--on-danger', on(pal.c[11]))
  document.documentElement.style.colorScheme = pal.light ? 'light' : 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `#${bg}`)
}
