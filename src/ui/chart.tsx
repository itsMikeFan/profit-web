import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { daysBetween } from '../core/dates'
import { Body, BodyPlan } from '../core/body'

/** Width of an element in CSS px, kept up to date (Compose Canvas draws at the real size; so does this). */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** Minimal line chart: points over time, min and max labelled (Android ui/chart/LineChart.kt). */
export function LineChart({ points, format }: { points: [string, number][]; format: (v: number) => string }) {
  const [ref, W] = useWidth()
  if (points.length === 0) return null
  const H = 160
  const values = points.map(([, v]) => v), minV = Math.min(...values), maxV = Math.max(...values)
  const first = points[0][0], span = Math.max(1, daysBetween(first, points.at(-1)![0])), range = maxV - minV || 1
  const x = (d: string) => (points.length === 1 ? W / 2 : (daysBetween(first, d) / span) * W)
  const y = (v: number) => H - ((v - minV) / range) * H * 0.9 - H * 0.05
  const path = points.map(([d, v], i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(v).toFixed(1)}`).join('')
  return <div ref={ref} class="col">
    <span class="label-s">{format(maxV)}</span>
    <svg width={W} height={H} class="chart" role="img" aria-label={`From ${format(points[0][1])} to ${format(points.at(-1)![1])}`}>
      <path d={path} fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />
      {points.map(([d, v]) => <circle key={d} cx={x(d)} cy={y(v)} r="4" fill="var(--accent)" />)}
    </svg>
    <span class="label-s">{format(minV)}</span>
  </div>
}

/** Daily weigh-ins as dots, the 7-day average as a line, and the target gain band behind (WeightChart.kt). */
export function WeightChart({ points, bandStart, format }: { points: [string, number][]; bandStart: [string, number] | null; format: (v: number) => string }) {
  const [ref, W] = useWidth()
  if (points.length === 0) return null
  const H = 180
  const average = Body.movingAverage(points)
  const first = points[0][0], last = points.at(-1)![0]
  const bandAt = (d: string) => (bandStart ? BodyPlan.band(bandStart[0], bandStart[1], d) : null)
  const b0 = bandAt(first), b1 = bandAt(last)
  const values = [...points.map(([, v]) => v), ...(b0 ?? []), ...(b1 ?? [])]
  const minV = Math.min(...values), maxV = Math.max(...values), range = maxV - minV || 1
  const span = Math.max(1, daysBetween(first, last))
  const x = (d: string) => (points.length === 1 ? W / 2 : (daysBetween(first, d) / span) * W)
  const y = (v: number) => H - ((v - minV) / range) * H * 0.9 - H * 0.05
  return <div ref={ref} class="col">
    <span class="label-s">{format(maxV)}</span>
    <svg width={W} height={H} class="chart" role="img" aria-label={`Weight from ${format(points[0][1])} to ${format(points.at(-1)![1])}`}>
      {b0 && b1 && <path d={`M${x(first)} ${y(b0[0])}L${x(last)} ${y(b1[0])}L${x(last)} ${y(b1[1])}L${x(first)} ${y(b0[1])}Z`}
        fill="color-mix(in srgb, var(--accent) 12%, transparent)" />}
      {points.map(([d, v]) => <circle key={d} cx={x(d)} cy={y(v)} r="3" fill="var(--text2)" />)}
      <path d={average.map(([d, v], i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(v).toFixed(1)}`).join('')} fill="none" stroke="var(--accent)" stroke-width="3"
        stroke-linejoin="round" stroke-linecap="round" />
    </svg>
    <span class="label-s">{format(minV)}</span>
  </div>
}
