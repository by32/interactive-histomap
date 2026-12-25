// The ribbon's arithmetic, shared by the on-screen ribbon and the poster:
// where each year sits, how wide each band is, and where labels and events fit.
// No DOM in here, so it can be tested directly.
import type { Figure, HistoricalEvent, Timeline, TimeScaleMode } from '../types'
import { indexAt, nearest, nextYear } from './time'

// ---- time axis -------------------------------------------------------------

/** the axis runs 0–1 over all of history; a view is the part of it on screen */
export interface Axis {
  toUnit: (year: number) => number
  toYear: (unit: number) => number
}

/** share of the linear axis given to prehistory, behind a marked break */
export const DEEP_SHARE = 0.07

const piecewise = (xs: number[], ys: number[], x: number): number => {
  const last = xs.length - 1
  if (x <= xs[0]) return ys[0]
  if (x >= xs[last]) return ys[last]
  const i = indexAt(xs, x)
  return ys[i] + ((ys[i + 1] - ys[i]) * (x - xs[i])) / (xs[i + 1] - xs[i])
}

/**
 * linear: distance is real time, except prehistory, which is squeezed into a
 * short lead-in. recent: halfway between that and one equal step per recorded
 * change, so antiquity keeps its length and the busy recent centuries can be read.
 */
export function makeAxis(t: Timeline, mode: TimeScaleMode): Axis {
  const real = [t.first, t.dates[0], t.last + 1]
  const linear = [0, t.first < t.dates[0] ? DEEP_SHARE : 0, 1]
  const years = mode === 'linear' ? real : [...t.stops, t.last + 1]
  const units =
    mode === 'linear' ? linear : years.map((year, i) => (piecewise(real, linear, year) + i / (years.length - 1)) / 2)
  return {
    toUnit: (year) => piecewise(years, units, year),
    toYear: (unit) => {
      const y = Math.floor(piecewise(units, years, unit) + 1e-6)
      return y === 0 ? 1 : y
    },
  }
}

export interface View {
  from: number
  to: number
}
export const FULL_VIEW: View = { from: 0, to: 1 }
export const zoomOf = (v: View): number => 1 / (v.to - v.from)
/** deep enough to tell neighbouring years apart, even on a phone */
export const MAX_ZOOM = 240

/** keep a view inside the axis and within the zoom limits, moving rather than shrinking it */
export function clampView(from: number, to: number): View {
  const size = Math.max(1 / MAX_ZOOM, Math.min(1, to - from))
  const mid = (from + to) / 2
  const start = Math.max(0, Math.min(1 - size, mid - size / 2))
  return { from: start, to: start + size }
}
/** zoom by `factor` with the point `at` (0–1 across the screen) staying put */
export function zoomView(v: View, factor: number, at: number): View {
  const size = Math.max(1 / MAX_ZOOM, Math.min(1, (v.to - v.from) / factor))
  const anchor = v.from + (v.to - v.from) * at
  return clampView(anchor - size * at, anchor + size * (1 - at))
}
/** pan so that `unit` is on screen, leaving a margin; the same view if it already is */
export function reveal(v: View, unit: number): View {
  const size = v.to - v.from
  if (unit >= v.from + size * 0.02 && unit <= v.to - size * 0.02) return v
  const next = clampView(unit - size / 2, unit + size / 2)
  return Math.abs(next.from - v.from) < 1e-9 ? v : next
}

// ---- bands -----------------------------------------------------------------

export interface Band {
  id: string
  /** where the band starts and ends across the ribbon (0–1), per date */
  a0: Float32Array
  a1: Float32Array
  /** runs of dates it exists in: [first, last] */
  runs: [number, number][]
  maxShare: number
}

export function stackBands(t: Timeline): Band[] {
  const n = t.dates.length
  const acc = new Float64Array(n)
  return t.streams.map((id) => {
    const share = new Float32Array(n)
    const series = t.series[id] ?? []
    const runs: [number, number][] = []
    let maxShare = 0
    for (let r = 0; r < series.length; r += 3) {
      const [first, last, km2] = [series[r], series[r + 1], series[r + 2]]
      const prev = runs[runs.length - 1]
      if (prev && prev[1] === first - 1) prev[1] = last
      else runs.push([first, last])
      for (let i = first; i <= last; i++) {
        share[i] = km2 / t.stateArea[i]
        maxShare = Math.max(maxShare, share[i])
      }
    }
    const a0 = Float32Array.from(acc)
    for (let i = 0; i < n; i++) acc[i] += share[i]
    return { id, a0, a1: Float32Array.from(acc), runs, maxShare }
  })
}

/** the band under a point: `share` is the 0–1 position across the ribbon */
export function bandAt(bands: Band[], dateIndex: number, share: number): Band | null {
  if (dateIndex < 0) return null
  let lo = 0
  let hi = bands.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (bands[mid].a1[dateIndex] <= share) lo = mid + 1
    else hi = mid
  }
  const band = bands[lo]
  return band && band.a1[dateIndex] > band.a0[dateIndex] ? band : null
}

/** a stretch this long without a recorded change is a gap in the record */
export const GAP_YEARS = 50

export interface Frame {
  /** pixel of each date's start, with one extra for the end of the last date */
  pos: Float32Array
  /** half the width of the turn drawn at each date, px */
  ease: Float32Array
  /** dates on screen: [first, last] */
  first: number
  last: number
  /** dates that end a gap in the record */
  gaps: number[]
}

/**
 * Lay the dates out on screen. A band keeps its width until the date it is
 * recorded to change, then turns over a few pixels. After a gap in the record
 * the turn is wide, because nobody knows when in the gap it happened.
 */
export function layoutFrame(t: Timeline, toPx: (year: number) => number, extent: number): Frame {
  const n = t.dates.length
  const pos = new Float32Array(n + 1)
  for (let i = 0; i < n; i++) pos[i] = toPx(t.dates[i])
  pos[n] = toPx(t.last + 1)
  const ease = new Float32Array(n)
  const gaps: number[] = []
  let first = n - 1
  let last = 0
  for (let i = 0; i < n; i++) {
    const before = i ? pos[i] - pos[i - 1] : 0
    const gap = i > 0 && t.dates[i] - t.dates[i - 1] > GAP_YEARS
    const reach = Math.min(before, pos[i + 1] - pos[i]) / 2
    ease[i] = Math.min(reach, gap ? 26 : 5)
    if (gap) gaps.push(i)
    if (pos[i + 1] >= -30 && i < first) first = i
    if (pos[i] <= extent + 30) last = i
  }
  return { pos, ease, first, last, gaps }
}

/** minimal path interface: a canvas context, a Path2D, or an SVG string builder */
export interface PathSink {
  moveTo: (x: number, y: number) => void
  lineTo: (x: number, y: number) => void
  bezierCurveTo: (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => void
  closePath: () => void
}
const edge = (
  sink: PathSink,
  values: Float32Array,
  f: Frame,
  from: number,
  to: number,
  forward: boolean,
  at: (time: number, share: number) => [number, number],
  start: boolean,
) => {
  // the edge of dates from..to, including the turns at either end
  const n = values.length
  const turn = (i: number) => {
    const before = values[Math.max(0, i - 1)]
    const after = values[Math.min(n - 1, i)]
    const p = f.pos[i]
    const w = i < n ? f.ease[i] : 0
    const [t0, t1, v0, v1] = forward ? [p - w, p + w, before, after] : [p + w, p - w, after, before]
    const a = at(t0, v0)
    if (start) sink.moveTo(...a)
    else sink.lineTo(...a)
    start = false
    if (v0 !== v1) sink.bezierCurveTo(...at(p, v0), ...at(p, v1), ...at(t1, v1))
    else sink.lineTo(...at(t1, v1))
  }
  if (forward) for (let i = from; i <= to + 1; i++) turn(i)
  else for (let i = to + 1; i >= from; i--) turn(i)
}

/** trace the visible parts of a band; `at` maps (time px, share) to x, y */
export function traceBand(sink: PathSink, band: Band, f: Frame, at: (time: number, share: number) => [number, number]): void {
  for (const [first, last] of band.runs) {
    const from = Math.max(first, f.first)
    const to = Math.min(last, f.last)
    if (from > to) continue
    edge(sink, band.a0, f, from, to, true, at, true)
    edge(sink, band.a1, f, from, to, false, at, false)
    sink.closePath()
  }
}
/** a band this thick can be seen for what it is, however briefly it lasted, px */
export const LINED = 6
/** the shortest stretch of a thinner one worth drawing by itself, px */
const BRIEF = 4

/** the stretches of a band to draw in its own colour: at least `thin` px thick, and not mere flecks */
export function legible(band: Band, f: Frame, breadth: number, thin: number): [number, number][] {
  const out: [number, number][] = []
  for (const [first, last] of band.runs) {
    const end = Math.min(last, f.last)
    let from = -1
    let most = 0
    for (let d = Math.max(first, f.first); d <= end + 1; d++) {
      const thick = d <= end ? (band.a1[d] - band.a0[d]) * breadth : -1
      if (thick >= thin) {
        if (from < 0) [from, most] = [d, 0]
        most = Math.max(most, thick)
      } else if (from >= 0) {
        if (most >= LINED || f.pos[d] - f.pos[from] >= BRIEF) out.push([from, d - 1])
        from = -1
      }
    }
  }
  return out
}

/** trace a band's leading edge, for the lines between families */
export function traceEdge(sink: PathSink, band: Band, f: Frame, at: (time: number, share: number) => [number, number]): void {
  edge(sink, band.a0, f, f.first, f.last, true, at, true)
}

/** trace a band's leading edge through the turn at date `i`; false if it barely moves */
export function traceTurn(sink: PathSink, band: Band, f: Frame, i: number, at: (time: number, share: number) => [number, number]): boolean {
  const [before, after] = [band.a0[i - 1], band.a0[i]]
  if (Math.abs(before - after) < 0.004) return false
  const [p, w] = [f.pos[i], f.ease[i]]
  sink.moveTo(...at(p - w, before))
  sink.bezierCurveTo(...at(p, before), ...at(p, after), ...at(p + w, after))
  return true
}

/** builds an SVG path string */
export class SvgPath implements PathSink {
  d = ''
  moveTo(x: number, y: number) { this.d += `M${x.toFixed(1)},${y.toFixed(1)}` }
  lineTo(x: number, y: number) { this.d += `L${x.toFixed(1)},${y.toFixed(1)}` }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) {
    this.d += `C${a.toFixed(1)},${b.toFixed(1)} ${c.toFixed(1)},${d.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`
  }
  closePath() { this.d += 'Z' }
}

// ---- labels ----------------------------------------------------------------

interface Box { x0: number; y0: number; x1: number; y1: number }
const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

export interface Label {
  id: string
  text: string
  x: number
  y: number
  w: number
  size: number
  /** the band is too thin for its name, which sits on a tag of the band's colour */
  tag: boolean
}

export interface LabelOptions {
  vertical: boolean
  /** ribbon edges on screen: along time, then across */
  extent: number
  start: number
  breadth: number
  text: (id: string) => string
  minSize?: number
  maxSize?: number
  /** allow tags on bands too thin to hold text */
  tags?: boolean
}
const CHAR_W = 0.55 // rough advance per px of font size
const TAG_SIZE = 8.5

/**
 * Place each band's name once, biggest bands first, trying its widest stretches
 * until one fits and touches no other name.
 */
export function placeLabels(bands: Band[], t: Timeline, f: Frame, o: LabelOptions): Label[] {
  const minSize = o.minSize ?? 8.5
  const maxSize = o.maxSize ?? 12.5
  const STEP = 8
  const samples: { time: number; date: number }[] = []
  for (let time = 10; time <= o.extent - 8; time += STEP) {
    const date = indexAt(f.pos.subarray(0, t.dates.length), time)
    if (date >= 0) samples.push({ time, date })
  }
  if (!samples.length || o.breadth <= 0) return []
  // widest stretch each band reaches on screen decides who chooses first
  const found = bands.flatMap((band) => {
    if (band.id === '_other') return []
    const spots = samples.filter((s) => band.a1[s.date] > band.a0[s.date])
    if (!spots.length) return []
    const width = (s: { date: number }) => (band.a1[s.date] - band.a0[s.date]) * o.breadth
    spots.sort((a, b) => width(b) - width(a))
    return [{ band, spots, width, widest: width(spots[0]) }]
  })
  found.sort((a, b) => b.widest - a.widest)

  const taken: Box[] = []
  const out: Label[] = []
  const tryAt = (id: string, text: string, time: number, across: number, size: number, tag: boolean): boolean => {
    const w = text.length * size * CHAR_W + (tag ? 7 : 0)
    const [along, over] = o.vertical ? [size, w] : [w, size]
    if (over > o.breadth || along > o.extent) return false
    const time1 = Math.max(along / 2 + 2, Math.min(o.extent - along / 2 - 2, time))
    const across1 = Math.max(o.start + over / 2 + 2, Math.min(o.start + o.breadth - over / 2 - 2, across))
    const [x, y] = o.vertical ? [across1, time1] : [time1, across1]
    const box = { x0: x - w / 2 - 2, x1: x + w / 2 + 2, y0: y - size / 2 - 2, y1: y + size / 2 + 2 }
    if (taken.some((b) => hits(b, box))) return false
    taken.push(box)
    out.push({ id, text, x, y, w, size, tag })
    return true
  }
  const middle = (band: Band, date: number) => o.start + ((band.a0[date] + band.a1[date]) / 2) * o.breadth
  const covers = (band: Band, across: number, time: number, reach: number) =>
    [-1, -0.5, 0.5, 1].every((d) => {
      const at = time + d * reach
      const date = indexAt(f.pos.subarray(0, t.dates.length), at)
      if (date < 0 || at > o.extent) return false
      const share = (across - o.start) / o.breadth
      return band.a0[date] <= share && share <= band.a1[date]
    })
  const waiting: typeof found = []
  for (const item of found) {
    const { band, spots, width } = item
    const text = o.text(band.id)
    let done = false
    // first insist the name fits inside its band, then allow a small spill
    // (on a phone, time runs along the name, so short-lived empires need more)
    for (const spill of o.vertical ? [1.1, 1.6] : [1.1, 1.6, 3.4]) {
      for (const s of spots.slice(0, 24)) {
        const px = width(s)
        if (px < minSize + 2) break
        const size = Math.min(maxSize, px * (o.vertical ? 0.5 : 0.7), o.vertical ? (px * spill) / (text.length * CHAR_W) : Infinity)
        if (size < minSize) continue
        // along the time axis, the name must stay on the band's own stretch
        if (!o.vertical && !covers(band, middle(band, s.date), s.time, (text.length * size * CHAR_W) / 2 / spill)) continue
        if (tryAt(band.id, text, s.time, middle(band, s.date), size, false)) {
          done = true
          break
        }
      }
      if (done) break
    }
    if (!done) waiting.push(item)
  }
  if (o.tags)
    for (const { band, spots } of waiting) {
      const text = o.text(band.id)
      // spread the attempts over the band's whole life on screen
      const step = Math.max(1, Math.floor(spots.length / 40))
      for (let i = 0; i < spots.length; i += step)
        if (tryAt(band.id, text, spots[i].time, middle(band, spots[i].date), TAG_SIZE, true)) break
    }
  return out
}

// ---- events ----------------------------------------------------------------

/**
 * The events a pointer at `x` means: the nearest one within `reach` px, with any
 * others closer to it than `apart`, too close to choose between.
 */
export function eventsNear(events: HistoricalEvent[], toPx: (year: number) => number, x: number, reach: number, apart: number): HistoricalEvent[] {
  let nearest: number | null = null
  for (const e of events) {
    const at = toPx(e.y)
    if (Math.abs(at - x) <= reach && (nearest === null || Math.abs(at - x) < Math.abs(nearest - x))) nearest = at
  }
  return nearest === null ? [] : events.filter((e) => Math.abs(toPx(e.y) - nearest) < apart)
}

/** the view that spreads the events of these years out */
export function viewOfYears(axis: Axis, from: number, to: number): View {
  const [a, b] = [axis.toUnit(from), axis.toUnit(nextYear(to))]
  const pad = Math.max((b - a) * 0.35, 0.0005)
  return clampView(a - pad, b + pad)
}

// ---- axis ticks ------------------------------------------------------------

/**
 * Round years about `gap` px apart: centuries when zoomed out, single years when
 * zoomed in. `drawnAt` is where a label really goes, if the edges push it inward,
 * and `room` the space it needs on either side.
 */
export function ticks(
  t: Timeline,
  toPx: (year: number) => number,
  extent: number,
  gap: number,
  drawnAt: (px: number) => number = (px) => px,
  room: (year: number) => number = () => gap / 2,
): number[] {
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
  const candidates = (step: number) => {
    const years: number[] = []
    for (let y = Math.ceil(t.dates[0] / step) * step; y <= t.last; y += step) years.push(y === 0 ? 1 : y)
    return [...t.mapOnly, ...years, t.last]
  }
  // keep the coarser years when a finer one would crowd them
  const placed: { y: number; px: number }[] = []
  const seen = new Set<number>()
  for (const step of [...steps].reverse()) {
    for (const y of candidates(step)) {
      if (seen.has(y)) continue
      const at = toPx(y)
      const px = drawnAt(at)
      if (at < 0 || at > extent || placed.some((p) => Math.abs(p.px - px) < room(p.y) + room(y))) continue
      seen.add(y)
      placed.push({ y, px })
    }
    if (placed.length > extent / gap / 1.6) break
  }
  return placed.map((p) => p.y).sort((a, b) => a - b)
}

// ---- disagreements between the sources ---------------------------------------

/** how far apart two figures are, as a ratio >= 1; Infinity when only one source has the state */
export const ratioOf = ([, a, b]: Figure): number => (a && b ? Math.max(a, b) / Math.min(a, b) : Infinity)

/** years in which a state's figure is disputed: each comparison speaks for the years nearest it */
export function disputedYears(figures: Figure[] | undefined, years: number[], limit: number): [number, number][] {
  const out: [number, number][] = []
  for (const f of figures ?? []) {
    if (!f[1] || ratioOf(f) <= limit) continue
    const y = years[f[0]]
    const from = f[0] ? Math.round((years[f[0] - 1] + y) / 2) : y
    const to = f[0] + 1 < years.length ? Math.round((y + years[f[0] + 1]) / 2) : Infinity
    const prev = out[out.length - 1]
    if (prev && prev[1] >= from) prev[1] = to
    else out.push([from, to])
  }
  return out
}

/** the comparison that speaks for `year`, if the state was compared then */
export function figureFor(figures: Figure[] | undefined, years: number[], year: number): Figure | null {
  const i = years.indexOf(nearest(years, year))
  return figures?.find((f) => f[0] === i) ?? null
}

/** the first year historical-basemaps shows a state, whether our map draws it then or gives the land to another */
export const firstOnBasemaps = (maps: number[] | undefined, figures: Figure[] | undefined, years: number[]): number =>
  Math.min(maps?.[0] ?? Infinity, years[figures?.find(([, , theirs]) => theirs > 0)?.[0] ?? -1] ?? Infinity)
