// Calendar arithmetic. Years are integers, negative for BC, and there is no year 0.
import type { Timeline, TimelineFile } from '../types'

export const nextYear = (y: number): number => (y === -1 ? 1 : y + 1)
export const prevYear = (y: number): number => (y === 1 ? -1 : y - 1)

export const makeTimeline = (file: TimelineFile): Timeline => {
  const stops = [...file.mapOnly, ...file.dates]
  return { ...file, stops, first: stops[0] }
}

/** index of the last value <= target in a sorted list, or -1 */
export function indexAt(sorted: ArrayLike<number>, target: number): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid] <= target) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

export function nearest(sorted: number[], target: number): number {
  const i = Math.max(0, indexAt(sorted, target))
  const next = sorted[i + 1]
  return next !== undefined && next - target < target - sorted[i] ? next : sorted[i]
}

/** the map of peoples and cultures that stands for `year` */
export const peoplesYear = (t: Timeline, year: number): number => nearest(t.peoples, year)

export const clampYear = (t: Timeline, year: number): number => {
  const y = Math.max(t.first, Math.min(t.last, Math.round(year)))
  return y === 0 ? 1 : y
}

/** the previous (-1) or next (1) year in which the map changes */
export function stepStop(t: Timeline, year: number, delta: 1 | -1): number {
  const i = indexAt(t.stops, year)
  if (delta > 0) return t.stops[Math.min(i + 1, t.stops.length - 1)] ?? year
  return t.stops[Math.max(0, t.stops[i] === year ? i - 1 : i)]
}

/** the years over which the map shown at `year` stays the same */
export function recordSpan(t: Timeline, year: number): [number, number] {
  const i = Math.max(0, indexAt(t.stops, year))
  const next = t.stops[i + 1]
  return [t.stops[i], next === undefined ? t.last : prevYear(next)]
}

/** a state's km² at a date index, from its run-length series */
export function areaAtIndex(runs: number[] | undefined, index: number): number {
  if (!runs || index < 0) return 0
  let lo = 0
  let hi = runs.length / 3
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (runs[mid * 3 + 1] < index) lo = mid + 1
    else hi = mid
  }
  return lo * 3 < runs.length && runs[lo * 3] <= index ? runs[lo * 3 + 2] : 0
}
export const areaAt = (t: Timeline, id: string, year: number): number =>
  areaAtIndex(t.series[id], indexAt(t.dates, year))

/** share of all state land, or 0 before the first state */
export function shareAt(t: Timeline, id: string, year: number): number {
  const i = indexAt(t.dates, year)
  return i >= 0 && t.stateArea[i] > 0 ? areaAtIndex(t.series[id], i) / t.stateArea[i] : 0
}

export const inSpans = (spans: [number, number][] | undefined, year: number): boolean =>
  spans?.some(([a, b]) => a <= year && year <= b) ?? false

/** "480 BC", "AD 117", "1492", "-480" and "10,000 BCE" all work; null if it is not a year */
export function parseYear(text: string): number | null {
  const m = /^(?:(ad|ce)\s*)?([-−–])?\s*(\d[\d,]*)\s*(bce|bc|b\.c\.|ad|a\.d\.|ce)?$/i.exec(text.trim())
  if (!m) return null
  const n = Number(m[3].replace(/,/g, ''))
  const bc = Boolean(m[2]) || /^b/i.test(m[4] ?? '')
  return n === 0 ? null : bc ? -n : n
}

/** shortest time a map stays up during playback at 1×, ms */
const MIN_DWELL = 350
/**
 * How long playback stays on the map that starts at `from`. The original site
 * gave every basemap snapshot `speedMs`; stretches between them still take at
 * least that long, shared out by years, so no century plays faster than it did.
 */
export function dwellMs(t: Timeline, from: number, to: number, speedMs: number): number {
  let ms = 0
  for (let i = 0; i + 1 < t.peoples.length; i++) {
    const [a, b] = [t.peoples[i], t.peoples[i + 1]]
    ms += (speedMs * Math.max(0, Math.min(to, b) - Math.max(from, a))) / (b - a)
  }
  return Math.max(ms, (MIN_DWELL * speedMs) / 1500)
}
