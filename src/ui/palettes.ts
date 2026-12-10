/** The 8 palettes from Android ui/theme/Palettes.kt (+ 3 level themes), hex copied exactly. */
export interface Palette { id: string; name: string; light: boolean; c: string[]; minLevel: number }
// c: bgApp, bgSurface, bgRaised, borderSubtle, textPrimary, textSecondary, accent, onAccent, confirmed, likely, caution, danger
const p = (id: string, name: string, light: boolean, c: string[], minLevel = 0): Palette => ({ id, name, light, c, minLevel })

export const PALETTES: Palette[] = [
  p('midnight', 'Midnight', false, ['0F1115', '171A21', '1F232C', '2A2F3A', 'E6E8EE', '9AA3B2', '7B8CFF', '0B0D12', '3FB97F', '5AA9FF', 'E5A84B', 'F06A6A']),
  p('daylight', 'Daylight', true, ['F6F7F9', 'FFFFFF', 'FFFFFF', 'E2E5EA', '161A22', '5B6473', '3D5AFE', 'FFFFFF', '1A7F4B', '0B5CAD', '8A5A00', 'C62828']),
  p('graphite', 'Graphite', false, ['000000', '0A0A0A', '141414', '262626', 'EDEDED', 'A3A3A3', '2DD4AA', '00140F', '4ADE80', '60A5FA', 'FBBF24', 'F87171']),
  p('nord_frost', 'Nord Frost', false, ['2E3440', '3B4252', '434C5E', '4C566A', 'ECEFF4', 'D8DEE9', '88C0D0', '2E3440', 'A3BE8C', '8FBCBB', 'EBCB8B', 'EE9BA2']),
  p('espresso', 'Espresso', false, ['17120F', '201914', '2B221B', '3A2E25', 'F1E6D8', 'B9A592', 'D9A066', '1A120B', '9DBE7C', '8FB6CF', 'E6B35C', 'E5806C']),
  p('lofi_dusk', 'Lo-fi Dusk', false, ['191829', '201F33', '29283F', '353352', 'ECE8F7', 'A8A3C6', 'F4AFA3', '1E1B2E', '8ED6B9', '8DB6F5', 'F3CB8D', 'F28C9E']),
  p('lagoon', 'Lagoon', false, ['0E1B1F', '132429', '1A2E34', '24404A', 'E3F1F0', '93B3B3', '5FD3C6', '0B1A1C', '7DD3A0', '7FB8E8', 'EAC27A', 'EE8A8A']),
  p('high_contrast', 'High Contrast', false, ['000000', '000000', '000000', 'FFFFFF', 'FFFFFF', 'FFFFFF', 'FFFF00', '000000', '00FF7F', '00FFFF', 'FFFF00', 'FF7070']),
  p('ember', 'Ember', false, ['14100E', '1C1613', '261D18', '3A2C24', 'F3E9E2', 'B8A79B', 'FF7A1A', '1A0D04', '7FCB8A', '7FB4E8', 'F2C14E', 'F0706A'], 10),
  p('aurora', 'Aurora', false, ['0B1020', '111833', '18213F', '263157', 'E6ECFF', '98A3C7', '5EF2B0', '04140D', '6FE3A1', '7AB8FF', 'F5C76B', 'FF7C8A'], 25),
  p('obsidian_gold', 'Obsidian Gold', false, ['0A0A0B', '121214', '1A1A1D', '2C2A24', 'F2EFE6', 'A9A396', 'E2B84A', '1A1405', '7BC98F', '7FB0E0', 'E2B84A', 'E5776F'], 40),
]

const VARS = ['bg', 'surface', 'raised', 'border', 'text', 'text2', 'accent', 'on-accent', 'good', 'info', 'warn', 'danger']

/** "system" follows the phone's dark mode with Daylight/Midnight; Android's "dynamic" has no web equivalent. */
export function resolvePalette(id: string, dark: boolean): Palette {
  return PALETTES.find((x) => x.id === id) ?? PALETTES.find((x) => x.id === (dark ? 'midnight' : 'daylight'))!
}

export function applyPalette(pal: Palette) {
  const root = document.documentElement.style
  pal.c.forEach((hex, i) => root.setProperty(`--${VARS[i]}`, `#${hex}`))
  document.documentElement.style.colorScheme = pal.light ? 'light' : 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `#${pal.c[0]}`)
}
