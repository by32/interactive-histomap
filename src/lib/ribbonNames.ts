// Names for the timeline, where time runs along the text. A name is only ever set
// inside its own band, so it cannot be read as its neighbour's; one that fits nowhere
// waits until there is room for a tag, and is on hover until then. No DOM in here.
import { indexAt } from './time'
import type { Band, Frame } from './ribbonLayout'

export interface Name {
  id: string
  text: string
  x: number
  y: number
  w: number
  size: number
  /** set along the band's breadth, for a tall one that did not last long */
  upright: boolean
  /** the band is too thin for its name, which sits on a tag of the band's colour */
  tag: boolean
}

export interface NameOptions {
  /** ribbon edges on screen: along time, then across */
  extent: number
  start: number
  breadth: number
  /** type sizes to try, largest first */
  sizes: number[]
  text: (id: string) => string
  /** width of a text at a size, px */
  width: (text: string, size: number) => number
  /** give thin bands a tag */
  tags: boolean
}

/** clear space at both ends of a name, and around one set upright, px */
const AIR = 4
const TIGHT = 2
const CAPS = 0.74
const TAG_SIZE = 12
const TAG_HEIGHT = 18
/** bands are looked at in columns this wide, so a year or two of someone else does not stop a name */
const STEP = 3

/** the dates that fill each column of the screen, with the share of it each takes; `turn` when a slow turn crosses it */
function columnsOf(f: Frame, extent: number): { dates: [index: number, share: number][]; turn: boolean }[] {
  const starts = f.pos.subarray(0, f.ease.length)
  return Array.from({ length: Math.ceil(extent / STEP) }, (_, c) => {
    const [x0, x1] = [c * STEP, (c + 1) * STEP]
    const dates: [number, number][] = []
    let turn = false
    for (let d = Math.max(0, indexAt(starts, x0) - 1); d < starts.length && f.pos[d] - f.ease[d] < x1; d++) {
      const share = (Math.min(x1, f.pos[d + 1]) - Math.max(x0, f.pos[d])) / STEP
      // within a slow turn a band lies between its old place and its new one
      const turning = d > 0 && f.ease[d] > 3 && Math.abs((x0 + x1) / 2 - f.pos[d]) < f.ease[d] + STEP / 2
      if (turning) {
        dates.push([d - 1, 0])
        turn = true
      }
      if (share > 0 || turning) dates.push([d, Math.max(0, share)])
    }
    return { dates, turn }
  })
}

export function fitNames(bands: Band[], f: Frame, o: NameOptions): Name[] {
  const columns = columnsOf(f, o.extent)
  const [tops, feet] = [new Float32Array(columns.length), new Float32Array(columns.length)]
  const out: Name[] = []
  const waiting: { band: Band; spots: [x: number, thick: number, y: number][] }[] = []
  for (const band of bands) {
    // where the band is on screen, and how thick
    const spots: [number, number, number][] = []
    for (let d = f.first; d <= f.last; d++) {
      const thick = (band.a1[d] - band.a0[d]) * o.breadth
      const [x0, x1] = [Math.max(0, f.pos[d]), Math.min(o.extent, f.pos[d + 1])]
      if (thick > 0 && x1 > x0) spots.push([(x0 + x1) / 2, thick, o.start + ((band.a0[d] + band.a1[d]) / 2) * o.breadth])
    }
    if (!spots.length) continue
    const widest = spots.reduce((most, s) => Math.max(most, s[1]), 0)
    const from = Math.max(0, f.pos[Math.max(f.first, band.runs.find(([, z]) => z >= f.first)![0])])
    const to = Math.min(o.extent, f.pos[Math.min(f.last, band.runs.findLast(([a]) => a <= f.last)![1]) + 1])
    const text = o.text(band.id)
    for (let c = Math.floor(from / STEP); c * STEP < to; c++) {
      const { dates, turn } = columns[c] ?? { dates: [], turn: false }
      let [top, foot, seen] = [0, turn ? 1 : 0, 0]
      for (const [d, share] of dates) {
        if (turn) {
          top = Math.max(top, band.a0[d])
          foot = Math.min(foot, band.a1[d])
        } else {
          top += band.a0[d] * share
          foot += band.a1[d] * share
          seen += share
        }
      }
      tops[c] = o.start + (seen ? top / seen : top) * o.breadth
      feet[c] = o.start + (seen ? foot / seen : foot) * o.breadth
    }
    // the roomiest place on the band for a box of this size
    const place = (w: number, h: number, air: number): [number, number] | null => {
      let best: [number, number] | null = null
      let room = h
      const span = Math.ceil((w + 2 * air) / STEP)
      const end = Math.min(columns.length, Math.ceil(to / STEP))
      search: for (let c = Math.floor(from / STEP); c + span <= end; c++) {
        let [top, foot] = [0, Infinity]
        for (let k = c; k < c + span; k++) {
          top = Math.max(top, tops[k])
          foot = Math.min(foot, feet[k])
          if (foot - top <= room) continue search
        }
        room = foot - top
        best = [(c + span / 2) * STEP, (top + foot) / 2]
      }
      return best
    }
    let name: Name | null = null
    for (const size of o.sizes) {
      const h = Math.max(size * CAPS + (size < 14 ? 5 : 2 * AIR), size * 1.15)
      if (h >= widest) continue
      const w = o.width(text, size)
      const at = place(w, h, AIR)
      if (at) name = { id: band.id, text, x: at[0], y: at[1], w, size, upright: false, tag: false }
      if (name) break
    }
    for (const size of name ? [] : o.sizes.filter((s) => s <= 15)) {
      const w = o.width(text, size)
      if (w + 2 * AIR >= widest) continue
      const at = place(size * CAPS + 1, w + 2 * AIR, TIGHT)
      if (at) name = { id: band.id, text, x: at[0], y: at[1], w, size, upright: true, tag: false }
      if (name) break
    }
    if (name) out.push(name)
    else if (band.id !== '_other') waiting.push({ band, spots: spots.sort((a, b) => b[1] - a[1]) })
  }
  if (!o.tags) return out
  waiting.sort((a, b) => b.spots[0][1] - a.spots[0][1])
  const box = (n: Name) => (n.upright ? [n.size, n.w] : [n.w, n.tag ? TAG_HEIGHT : n.size])
  for (const { band, spots } of waiting) {
    const text = o.text(band.id)
    const w = o.width(text, TAG_SIZE) + 10
    // spread the attempts over the band's whole life on screen
    const step = Math.max(1, Math.floor(spots.length / 40))
    for (let i = 0; i < spots.length; i += step) {
      if (w > o.extent) break
      const [at, , mid] = spots[i]
      const x = Math.max(w / 2 + 2, Math.min(o.extent - w / 2 - 2, at))
      // a band along the edge has its tag just inside
      const y = Math.max(o.start + TAG_HEIGHT / 2, Math.min(o.start + o.breadth - TAG_HEIGHT / 2, mid))
      const touches = out.some((n) => {
        const [bw, bh] = box(n)
        return Math.abs(n.x - x) < (bw + w) / 2 + 4 && Math.abs(n.y - y) < (bh + TAG_HEIGHT) / 2 + 3
      })
      if (touches) continue
      out.push({ id: band.id, text, x, y, w, size: TAG_SIZE, upright: false, tag: true })
      break
    }
  }
  return out
}

export interface Callout {
  /** top left of its box */
  x: number
  y: number
  /** the line from the band to the box */
  line: [x1: number, y1: number, x2: number, y2: number]
}

/** where a note of w × h goes to name a band that has no room for its name: before it, after it, above or below */
export function calloutFor(band: Band, f: Frame, o: NameOptions, w: number, h: number): Callout | null {
  const mid = (d: number) => o.start + ((band.a0[d] + band.a1[d]) / 2) * o.breadth
  const runs = band.runs.filter(([a, z]) => z >= f.first && a <= f.last)
  if (!runs.length) return null
  const first = Math.max(f.first, runs[0][0])
  const last = Math.min(f.last, runs[runs.length - 1][1])
  let wide = first
  for (let d = first; d <= last; d++) if (band.a1[d] - band.a0[d] > band.a1[wide] - band.a0[wide]) wide = d
  const [x0, x1] = [f.pos[first] - f.ease[first], f.pos[last + 1]]
  const [y0, y1] = [mid(first), mid(last)]
  const x = Math.max(8, Math.min(o.extent - w - 8, f.pos[wide] - w / 2))
  const top = o.start + band.a0[wide] * o.breadth
  const foot = o.start + band.a1[wide] * o.breadth
  const reach = 18
  const inside = (y: number) => Math.max(o.start + 4, Math.min(o.start + o.breadth - h - 4, y))
  const choices: Callout[] = [
    { x: x0 - reach - w, y: inside(y0 - h / 2), line: [x0 - reach, y0, x0, y0] },
    { x: x1 + reach, y: inside(y1 - h / 2), line: [x1, y1, x1 + reach, y1] },
    { x, y: top - reach - h, line: [f.pos[wide], top - reach, f.pos[wide], top] },
    { x, y: foot + reach, line: [f.pos[wide], foot, f.pos[wide], foot + reach] },
  ]
  return (
    choices.find((c) => c.x >= 4 && c.x + w <= o.extent - 4 && c.y >= o.start && c.y + h <= o.start + o.breadth) ?? {
      ...choices[3],
      y: inside(foot + reach),
    }
  )
}
