/** A small hand-drawn line chart (Android draws its own too). Points sorted by x. */
export function LineChart({ points, second, unit }: { points: [string, number][]; second?: [string, number][]; unit: string }) {
  if (points.length < 2) return <p class="hint">Log a few more to see a chart.</p>
  const W = 340, H = 160, pad = 28
  const t = (d: string) => Date.parse(d)
  const all = [...points, ...(second ?? [])]
  const x0 = t(points[0][0]), x1 = t(points.at(-1)![0])
  const ys = all.map(([, y]) => y), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1
  const X = (d: string) => pad + ((t(d) - x0) / (x1 - x0 || 1)) * (W - pad - 8)
  const Y = (v: number) => 8 + (1 - (v - lo) / span) * (H - 32)
  const path = (pts: [string, number][]) => pts.map(([d, v], i) => `${i ? 'L' : 'M'}${X(d).toFixed(1)} ${Y(v).toFixed(1)}`).join('')
  return <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label={`Chart from ${lo.toFixed(1)} to ${hi.toFixed(1)} ${unit}`}>
    <text x="0" y="14" class="axis">{hi.toFixed(1)}</text>
    <text x="0" y={H - 22} class="axis">{lo.toFixed(1)}</text>
    <text x={pad} y={H - 4} class="axis">{points[0][0].slice(5)}</text>
    <text x={W - 8} y={H - 4} class="axis" text-anchor="end">{points.at(-1)![0].slice(5)}</text>
    <path d={path(points)} class={second ? 'line faint' : 'line'} />
    {second && <path d={path(second)} class="line" />}
  </svg>
}
