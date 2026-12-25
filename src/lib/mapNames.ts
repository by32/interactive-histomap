// Which names the map shows, and where. Everything is settled here, largest state first:
// a name that would cover another, a control or too much of somebody else's land tries
// other places on its own land, then the sea beside it, then smaller type, and is
// otherwise left out. What this returns is what the map draws.
import type { MultiPolygon, Position } from 'geojson'

/** s: counted state · b: state only the second source draws · c: people or culture */
export type Kind = 's' | 'b' | 'c'
export interface Shape {
  geometry: () => MultiPolygon
}
/** everything drawn on the map, from the bottom up, starting with the bare land */
export type Lands = { kind: Kind | 'land'; shape: Shape }[]
export interface MapName {
  id: string
  n: string
  km2: number
  at: Position
  kind: Kind
  shape: Shape
}
/** left, top, right, bottom in px of the map */
export type Box = [number, number, number, number]
type Point = [x: number, y: number]
export interface Screen {
  w: number
  h: number
  zoom: number
  toPx: (at: Position) => Point
  fromPx: (x: number, y: number) => Position
  /** what floats over the map */
  covered: Box[]
  /** those parts of it a name would show through */
  seeThrough?: Box[]
  /** the cities on the map: a line to a name keeps clear of their rings */
  cities: Point[]
  /** width of a name in px at 1px type */
  width: (text: string) => number
}
export interface PlacedName {
  name: MapName
  size: number
  /** where its lines wrap */
  em: number
  box: Box
  at: Position
}

/** a view with this many states or fewer has room to set a small one's name beside it */
const SPARSE = 20
/** peoples named with the whole world on screen, and closer in */
const PEOPLES = (zoom: number) => (zoom < 2 ? 15 : zoom < 3.5 ? 20 : 60)
const SMALLEST = 10
/** how much of a name may lie on another state: in the middle of its own, where it still reads right, and elsewhere */
const MOST = 0.27
const [LITTLE, MORE] = [0.12, 0.25]
/** a place that scores less than this is only taken if there is no better on the state's other lands */
const GOOD = 0.25
/** how many times its state's area a name may take up: more where it runs out over the sea or empty land */
const [TIGHT, LOOSE] = [3.5, 16]
/** a name beside its state is nearer to it than this, and to no other state as much */
const NEAR = 12
/** a line to a name stays this far from the middle of a city's ring */
const RING = 12

// ---------- type ----------

/** a name set in lines no wider than `em`, in 1px type */
export interface Cut {
  em: number
  w: number
  h: number
}
/** wide, as names are set by choice, or narrow, for a tall state or a tight spot */
const EMS = [7, 4.6]

/** the breaks MapLibre makes for a name of this width: those that leave its lines most even */
function cut(name: string, em: number, width: (text: string) => number): Cut {
  const words = name.split(/(?<=[ &)+/-])|(?=\()/)
  const total = width(name)
  const target = total / Math.max(1, Math.ceil(total / em))
  interface Break { x: number; i: number; bad: number; from: Break | null }
  const breaks: Break[] = []
  let x = 0
  words.forEach((word, i) => {
    x += width(word.trimEnd())
    const last = i === words.length - 1
    let [bad, from]: [number, Break | null] = [Infinity, null]
    for (const b of [null, ...breaks]) {
      const off = x - (b?.x ?? 0) - target
      const sum = (b?.bad ?? 0) + off * off * (last ? (off < 0 ? 0.5 : 2) : 1)
      if (sum <= bad) [bad, from] = [sum, b]
    }
    breaks.push({ x, i: i + 1, bad, from })
  })
  let [w, lines] = [0, 0]
  for (let b = breaks.at(-1) ?? null; b; b = b.from) {
    w = Math.max(w, width(words.slice(b.from?.i ?? 0, b.i).join('').trimEnd()))
    lines++
  }
  // the letters of a line are shorter than the line
  return { em, w, h: lines * 1.2 - 0.25 }
}
const cuts = new WeakMap<Screen['width'], Map<string, Cut[]>>()
/** the ways to set a name, the usual one first */
const cutsOf = (name: string, width: Screen['width']): Cut[] => {
  let known = cuts.get(width)
  if (!known) cuts.set(width, (known = new Map()))
  let mine = known.get(name)
  if (!mine) {
    const [wide, narrow] = EMS.map((em) => cut(name, em, width))
    known.set(name, (mine = narrow.w < wide.w * 0.9 && narrow.h < 4 ? [wide, narrow] : [wide]))
  }
  return mine
}

const between = (v: number, a: number, b: number, x: number, y: number) =>
  x + (y - x) * Math.max(0, Math.min(1, (v - a) / (b - a)))
/** a name's type size, from its state's area */
const sizeOf = ({ kind, km2 }: MapName, screen: number) =>
  kind !== 's' ? 12 : km2 < 1e6 ? between(km2, 3e4, 1e6, 12, 13) : between(km2, 1e6, 9e6, 13, screen < 700 ? 15 : 18)
/** that size, and the smaller ones to fall back on */
const sizesOf = (name: MapName, screen: number) => {
  const size = sizeOf(name, screen)
  return [size, ...[size * 0.84, 11, SMALLEST].filter((v) => v < size - 0.4 && (v >= 11 || v === SMALLEST))]
}

// ---------- whose land is where ----------

const CELL = 4 // px
/** how far past the screen's edge names are placed, ready for the map to be dragged */
export const BEYOND = 240

type Part = { box: Box; rings: Float64Array[] }
const traced = new WeakMap<Shape, Part[]>()
/** a shape on the unit square of the Web Mercator world */
function trace(shape: Shape): Part[] {
  let parts = traced.get(shape)
  if (!parts) {
    parts = shape.geometry().coordinates.map((rings) => {
      const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
      const flat = rings.map((ring) => {
        const out = new Float64Array(ring.length * 2)
        ring.forEach(([lon, lat], i) => {
          const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
          const [x, y] = [lon / 360 + 0.5, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]
          out[i * 2] = x
          out[i * 2 + 1] = y
          box[0] = Math.min(box[0], x)
          box[1] = Math.min(box[1], y)
          box[2] = Math.max(box[2], x)
          box[3] = Math.max(box[3], y)
        })
        return out
      })
      return { box, rings: flat }
    })
    traced.set(shape, parts)
  }
  return parts
}

/** the middle of the widest stretch across a shape's largest part: a small state comes with no place for its name */
export function middleOf(shape: Shape): Position {
  const size = ({ box }: Part) => (box[2] - box[0]) * (box[3] - box[1])
  const { box, rings } = trace(shape).reduce((a, b) => (size(b) > size(a) ? b : a))
  let [x, y, widest] = [box[0], box[1], -1]
  for (const share of [0.5, 0.35, 0.65]) {
    const row = box[1] + (box[3] - box[1]) * share
    const at: number[] = []
    for (const ring of rings)
      for (let i = 0; i + 3 < ring.length; i += 2) {
        const [px, py, qx, qy] = ring.subarray(i, i + 4)
        if (py > row !== qy > row) at.push(px + ((qx - px) * (row - py)) / (qy - py))
      }
    at.sort((a, b) => a - b)
    for (let i = 0; i + 1 < at.length; i += 2)
      if (at[i + 1] - at[i] > widest) [x, y, widest] = [(at[i] + at[i + 1]) / 2, row, at[i + 1] - at[i]]
  }
  return [(x - 0.5) * 360, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI]
}

interface Ground {
  /** what is on top in each cell, as an index into the lands plus one */
  cells: Uint16Array
  cols: number
  rows: number
  /** px of the world's left and top edge, in the copy nearest the middle of the screen, and its width */
  left: number
  top: number
  world: number
}

/** paint a shape onto the ground */
function paint({ cells, cols, rows, left, top, world }: Ground, shape: Shape, value: number, crossings: number[][]) {
  const scale = world / CELL
  const [ox, oy] = [(left + BEYOND) / CELL, (top + BEYOND) / CELL]
  for (const { box, rings } of trace(shape)) {
    const first = Math.max(0, Math.ceil(box[1] * scale + oy - 0.5))
    const end = Math.min(rows, Math.ceil(box[3] * scale + oy - 0.5))
    // the world repeats sideways
    const copies = [-scale, 0, scale].filter((c) => box[2] * scale + ox + c > 0 && box[0] * scale + ox + c < cols)
    if (first >= end || !copies.length) continue
    for (const ring of rings) {
      let px = ring[ring.length - 2] * scale + ox
      let py = ring[ring.length - 1] * scale + oy
      for (let i = 0; i < ring.length; i += 2) {
        const qx = ring[i] * scale + ox
        const qy = ring[i + 1] * scale + oy
        const to = Math.min(rows, Math.ceil((py > qy ? py : qy) - 0.5))
        for (let row = Math.max(0, Math.ceil((py < qy ? py : qy) - 0.5)); row < to; row++)
          crossings[row].push(px + ((qx - px) * (row + 0.5 - py)) / (qy - py))
        px = qx
        py = qy
      }
    }
    for (let row = first; row < end; row++) {
      const at = crossings[row]
      if (at.length === 2) {
        if (at[0] > at[1]) at.reverse()
      } else at.sort((a, b) => a - b)
      for (const c of copies)
        for (let i = 0; i + 1 < at.length; i += 2) {
          const [a, b] = [Math.max(0, Math.ceil(at[i] + c - 0.5)), Math.min(cols, Math.ceil(at[i + 1] + c - 0.5))]
          if (a < b) cells.fill(value, row * cols + a, row * cols + b)
        }
      at.length = 0
    }
  }
}

/** the last view, with the bare land in it: that stays the same as the years go by, and everything as controls come and go */
let last: { view: string; bare: Shape; empty: Uint16Array; lands: Lands | null; ground: Ground; crossings: number[][] } | null = null
function groundOf(lands: Lands, s: Screen): Ground {
  const [x, y] = s.toPx([0, 0])
  const view = [s.w, s.h, s.zoom, x, y].join()
  if (last?.view !== view || last.bare !== lands[0].shape) {
    const world = 512 * 2 ** s.zoom
    const [cols, rows] = [s.w, s.h].map((v) => Math.ceil((v + 2 * BEYOND) / CELL))
    const left = x - world / 2 - Math.round((x - s.w / 2) / world) * world
    const ground = { cells: new Uint16Array(cols * rows), cols, rows, left, top: y - world / 2, world }
    const crossings = Array.from({ length: rows }, (): number[] => [])
    paint(ground, lands[0].shape, 1, crossings)
    last = { view, bare: lands[0].shape, empty: ground.cells.slice(), lands: null, ground, crossings }
  }
  if (last.lands !== lands) {
    last.ground.cells.set(last.empty)
    for (let i = 1; i < lands.length; i++) paint(last.ground, lands[i].shape, i + 1, last.crossings)
    last.lands = lands
  }
  return last.ground
}

// ---------- where names go ----------

export const touch = (a: Box, b: Box, air: number, above = air) =>
  a[0] < b[2] + air && b[0] < a[2] + air && a[1] < b[3] + above && b[1] < a[3] + above
const boxAt = (cx: number, cy: number, w: number, h: number): Box => [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]

/** whole on screen with nothing over it, or off screen altogether, where it is ready for the map to be dragged */
export const isClear = (b: Box, s: Pick<Screen, 'w' | 'h' | 'covered'>) =>
  (b[2] < 0 || b[0] > s.w || b[3] < 0 || b[1] > s.h || (b[0] >= 2 && b[2] <= s.w - 2 && b[1] >= 2 && b[3] <= s.h - 2)) &&
  !s.covered.some((c) => touch(b, c, 3))

/** steps from a name's own place, in widths and heights of the name: still in the middle, and further out */
const NUDGES: Point[] = [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.25], [0, -0.25], [0.12, 0.25], [-0.12, 0.25], [0.12, -0.25], [-0.12, -0.25]]
const NEARBY: Point[] = [
  [0.25, 0], [-0.25, 0], [0, 0.5], [0, -0.5], [0.25, 0.5], [-0.25, 0.5], [0.25, -0.5], [-0.25, -0.5],
  [0.5, 0], [-0.5, 0], [0, 1], [0, -1],
]
const D = Math.SQRT1_2
const SIDES: Point[] = [[-1, 0], [1, 0], [0, 1], [0, -1], [-D, D], [D, D], [-D, -D], [D, -D]]
/** sides to set a name against, each also from a little further along the coast */
const COASTS = SIDES.flatMap(([dx, dy]) => (dx && dy ? [0] : [0, 0.6, -0.6]).map((along) => ({ dx, dy, along })))

export function placeMapNames(
  names: MapName[],
  lands: Lands,
  s: Screen,
  selectedId: string | null,
): { names: PlacedName[]; leaders: [Position, Position][] } {
  const ground = groundOf(lands, s)
  const { cells, cols, rows, world } = ground
  const placed: PlacedName[] = []
  const taken: Box[] = []
  const leaders: [Position, Position][] = []
  const indexOf = new Map(lands.map(({ shape }, i) => [shape, i + 1]))
  const isState = [false, ...lands.map(({ kind }) => kind === 's' || kind === 'b')]
  const isBare = [false, ...lands.map(({ kind }) => kind === 'land')]
  /** a people is named only over its own land, and not every one: before the first counted state, when the map is about them, as a state is */
  const early = !lands.some(({ kind }) => kind === 's')
  const minor = (name: MapName) => name.kind === 'c' && !early

  const cellAt = (x: number, y: number) => {
    const [c, r] = [Math.floor((x + BEYOND) / CELL), Math.floor((y + BEYOND) / CELL)]
    return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : cells[r * cols + c]
  }
  /**
   * The shares of a box on this land, on others', and on empty land. A state's name may
   * run out over peoples' land from its own (`runs`), but nobody's may lie on it alone.
   */
  const shares = (b: Box, mine: number, runs = isState[mine]): [own: number, other: number, empty: number] => {
    const [x0, y0, x1, y1] = [(b[0] + BEYOND) / CELL, (b[1] + BEYOND) / CELL, (b[2] + BEYOND) / CELL, (b[3] + BEYOND) / CELL]
    const [first, end] = [Math.max(0, Math.floor(x0)), Math.min(cols, x1)]
    let [own, other, empty] = [0, 0, 0]
    for (let r = Math.max(0, Math.floor(y0)); r < Math.min(rows, y1); r++) {
      const high = Math.min(r + 1, y1) - Math.max(r, y0)
      for (let c = first; c < end; c++) {
        const v = cells[r * cols + c]
        if (!v) continue
        // a cell at the edge counts for as much of it as the box covers
        const part = high * (Math.min(c + 1, x1) - Math.max(c, x0))
        if (v === mine) own += part
        else if (isState[v] || (!isBare[v] && !runs)) other += part
        else empty += part
      }
    }
    const all = (x1 - x0) * (y1 - y0)
    return [own / all, other / all, empty / all]
  }
  /** clear of the controls and of the names in place: further to the side than above, or two would read as one line */
  const free = (b: Box, above: number) => {
    for (const t of taken) if (touch(b, t, 6, above)) return false
    return isClear(b, s) && !copies.some((c) => halfHidden([b[0] + c, b[1], b[2] + c, b[3]]))
  }
  /** far enough out the world is on screen up to three times, and every name with it */
  const copies = [-2, -1, 1, 2].map((n) => n * world)
  const halfHidden = (b: Box) =>
    s.covered.some((c) =>
      s.seeThrough?.includes(c) ? touch(b, c, 4) : touch(b, c, 0) && (b[0] < c[0] || b[1] < c[1] || b[2] > c[2] || b[3] > c[3]),
    )
  const take = (b: Box) => {
    // near the edge of the world a name is also drawn on the next copy of it
    for (const c of [0, ...copies]) if (b[2] + c > -BEYOND && b[0] + c < s.w + BEYOND) taken.push([b[0] + c, b[1], b[2] + c, b[3]])
  }
  const show = (name: MapName, size: number, em: number, box: Box, home?: boolean) => {
    placed.push({ name, size, em, box, at: home ? name.at : s.fromPx((box[0] + box[2]) / 2, (box[1] + box[3]) / 2) })
    take(box)
  }
  const onScreen = (b: Box) => b[2] > 0 && b[0] < s.w && b[3] > 0 && b[1] < s.h

  const spots = names.map((name) => {
    const [anywhere, y] = s.toPx(name.at)
    const x = anywhere - Math.round((anywhere - s.w / 2) / world) * world
    const pxPerKm = world / (40075 * Math.cos((name.at[1] * Math.PI) / 180))
    return {
      name,
      // the copy nearest the middle, unless something is over it and not over the next
      x: [x, x - Math.sign(x - s.w / 2) * world].find((v) => v > 0 && v < s.w && isClear(boxAt(v, y, 2, 2), s)) ?? x,
      y,
      land: name.km2 * pxPerKm ** 2,
      mine: indexOf.get(name.shape)!,
      chosen: name.id === selectedId,
    }
  })
  type Spot = (typeof spots)[number]
  const sparse = spots.filter(({ name, x, y }) => name.kind === 's' && x > 0 && x < s.w && y > 0 && y < s.h).length <= SPARSE

  /** the ways to set a name in this size that are not too large for its state */
  const cutsAt = ({ name, land, chosen }: Spot, size: number): Cut[] =>
    cutsOf(name.n, s.width).flatMap(({ em, w, h }) =>
      chosen || w * h * size * size <= land * (minor(name) ? TIGHT : LOOSE) ? [{ em, w: w * size, h: h * size }] : [],
    )
  /** a distance sideways, the short way round the world */
  const aside = (dx: number) => dx - Math.round(dx / world) * world
  type Try = { box: Box; em: number; score: number } | null
  /** the best place for a name in this size, and one that will do if there is no better in any size */
  type Tries = [best: Try, spare: Try]
  /** over its own land */
  const onLand = (spot: Spot, size: number): Tries => {
    const { name, x, y, land, mine, chosen } = spot
    const above = minor(name) ? 6 : 4
    const inView = onScreen(boxAt(x, y, 0, 0))
    let [best, spare] = [null, null] as Tries
    const sizes = cutsAt(spot, size)
    if (!sizes.length) return [null, null]
    const consider = ({ em, w, h }: Cut, cx: number, cy: number, most: number, least: number, far: number) => {
      const box = boxAt(cx, cy, w, h)
      if (!free(box, above) || (inView && !onScreen(box))) return
      const [own, other] = shares(box, mine)
      if (other > Math.max(most, MORE) || other > own || own < least || (!chosen && other > 0.02 && w * h > land * TIGHT)) return
      const score = own - 2 * other - far
      if (other <= most) {
        if (score > (best?.score ?? -Infinity)) best = { box, em, score }
      } else if (score > (spare?.score ?? -Infinity)) spare = { box, em, score }
    }
    const around = () => {
      // the published place stays put from year to year, so it is not given up for a slightly better one
      for (const c of sizes) {
        consider(c, x, y, LITTLE, 0, 0)
        if (best) return
      }
      for (const [steps, most] of [[NUDGES, MOST], [NEARBY, LITTLE]] as const) {
        for (const c of sizes)
          for (const [dx, dy] of steps) {
            const [cx, cy] = [x + dx * c.w, y + dy * c.h]
            if (cellAt(cx, cy) === mine) consider(c, cx, cy, most, 0, 0.3 * Math.hypot(dx, dy))
          }
        if (best) return
      }
    }
    if (inView) around()
    // no good place there: anywhere else on its lands that is in view, but not on a small one far away while
    // the country itself is on screen, or Iceland in 1943 would read as the United States
    const [{ w, h }] = sizes
    if ((best?.score ?? 0) < GOOD) {
      const inSight = trace(name.shape).flatMap(({ box }) =>
        [-world, 0, world].flatMap((copy) => {
          const [left, right] = [ground.left + box[0] * world + copy, ground.left + box[2] * world + copy]
          const [top, bottom] = [ground.top + box[1] * world, ground.top + box[3] * world]
          const [x0, y0, x1, y1] = [Math.max(0, left), Math.max(0, top), Math.min(s.w, right), Math.min(s.h, bottom)]
          return x1 < x0 || y1 < y0 ? [] : [{ x0, y0, x1, y1, left, top, right, bottom, size: (right - left) * (bottom - top) }]
        }),
      )
      const main = inSight.reduce((a, b) => (b.size > a.size ? b : a), inSight[0])
      for (const { x0, y0, x1, y1, left, top, right, bottom, size } of inSight) {
        const away = Math.max(main.left - right, left - main.right, main.top - bottom, top - main.bottom)
        if (size < main.size * 0.1 && away > Math.max(right - left, bottom - top)) continue
        if ((x1 - x0) * (y1 - y0) < 0.6 * w * h) continue
        for (let i = 0.5; i < 7; i++)
          for (let j = 0.5; j < 7; j++) {
            const [cx, cy] = [x0 + ((x1 - x0) * i) / 7, y0 + ((y1 - y0) * j) / 7]
            if (cellAt(cx, cy) !== mine) continue
            for (const c of sizes) consider(c, cx, cy, LITTLE, 0.35, (0.5 * Math.hypot(aside(cx - x), cy - y)) / (Math.sqrt(land) + 100))
          }
      }
    }
    if (!best && !inView) around()
    return [best, spare]
  }

  /** how far its own land runs from a point to one side */
  const edge = (x: number, y: number, mine: number, dx: number, dy: number): number | null => {
    // a speck of land may have no cell of its own
    if (cellAt(x, y) !== mine) return isState[cellAt(x, y)] ? null : 0
    let far = 0
    while (far < 150 && cellAt(x + dx * (far + CELL), y + dy * (far + CELL)) === mine) far += CELL
    return far < 150 ? far : null
  }
  /** right beside it, where it cannot be taken for a neighbour's: over the sea, or else over empty land */
  const beside = (spot: Spot, size: number): Tries => {
    const { x, y, mine } = spot
    let [best, spare]: Tries = [null, null]
    for (const { em, w, h } of cutsAt(spot, size)) {
      for (const { dx, dy, along } of COASTS) {
        const [fx, fy] = [x + (dy && along * w), y + (dx && along * h)]
        const far = along && cellAt(fx, fy) !== mine ? null : edge(fx, fy, mine, dx, dy)
        if (far === null) continue
        for (const gap of [4, 12]) {
          const out = far + gap
          const box = boxAt(fx + dx * out + (Math.sign(dx) * w) / 2, fy + dy * out + (Math.sign(dy) * h) / 2, w, h)
          if (!free(box, 6)) continue
          const [own, other, empty] = shares(box, mine, false)
          if (other > 0.05 || own > 0.5) continue
          const [near, others] = shares([box[0] - NEAR, box[1] - NEAR, box[2] + NEAR, box[3] + NEAR], mine)
          if (!near || others > near) continue
          const score = near - 2 * others - empty - out / 100
          if (empty <= 0.3) {
            if (score > (best?.score ?? -Infinity)) best = { box, em, score }
          } else if (score > (spare?.score ?? -Infinity)) spare = { box, em, score }
        }
      }
    }
    return [best, spare]
  }

  const order = spots.sort((a, b) => b.name.km2 - a.name.km2)
  const place = (spot: Spot) => {
    const { name, x, y } = spot
    const put = (size: number, found: Try) => {
      if (!found) return false
      const { box, em } = found
      show(name, size, em, box, Math.abs(box[0] + box[2] - 2 * x) + Math.abs(box[1] + box[3] - 2 * y) < 0.01)
      return true
    }
    const tries = (size: number): Tries => {
      const [here, spare] = onLand(spot, size)
      if (here || minor(name)) return [here, spare]
      const [by, spareBy] = beside(spot, size)
      return [by, spare ?? spareBy]
    }
    // most states are too small for their name in any type
    if (!cutsAt(spot, SMALLEST).length) return false
    const [size, ...smaller] = sizesOf(name, s.w)
    const [best, spare] = tries(size)
    if (put(size, best)) return true
    // most names that do not fit in the smallest type fit in none, which saves trying the rest
    const [least, spareLeast] = tries(SMALLEST)
    if (least) for (const middling of smaller) if (middling > SMALLEST && put(middling, tries(middling)[0])) return true
    return put(SMALLEST, least) || put(size, spare) || put(SMALLEST, spareLeast)
  }
  /** too small for its name, which goes beside it with a line to it if there is room */
  const outgrown = ({ name, land }: Spot) => {
    const [{ w, h }] = cutsOf(name.n, s.width)
    return w * h * sizeOf(name, s.w) ** 2 > land * 0.8
  }
  const pointOrPlace = (spot: Spot) => point(spot) || place(spot)
  for (const spot of order) {
    if (!spot.chosen || (outgrown(spot) ? pointOrPlace : place)(spot)) continue
    // the selected state is outlined, so its name may run over the neighbours if it must
    const [{ em, w, h }] = cutsOf(spot.name.n, s.width)
    const box = boxAt(spot.x, spot.y, w * 11, h * 11)
    if (free(box, 4)) show(spot.name, 11, em, box, true)
  }
  // those beyond the screen's edge, ready for a drag, do not count against the ones in view
  const peoples = [PEOPLES(s.zoom), PEOPLES(s.zoom)]
  for (const kind of ['s', 'b', 'c'] as const) {
    const mine = order.filter((spot) => spot.name.kind === kind && !spot.chosen)
    // the small ones find their room once the others have theirs
    const small = sparse ? mine.filter((spot) => !minor(spot.name) && outgrown(spot)) : []
    for (const spot of mine) {
      if (minor(spot.name)) {
        const side = onScreen(boxAt(spot.x, spot.y, 0, 0)) ? 1 : 0
        if (peoples[side] > 0 && place(spot)) peoples[side]--
      } else if (!small.includes(spot)) place(spot)
    }
    small.forEach(pointOrPlace)
  }

  function point({ name, x, y, mine }: Spot): boolean {
    const size = sizeOf(name, s.w)
    const [c] = cutsOf(name.n, s.width)
    const [w, h] = [c.w * size, c.h * size]
    for (const gap of [14, 30])
      for (const [dx, dy] of SIDES) {
        const far = edge(x, y, mine, dx, dy)
        if (far === null) continue
        const along = (d: number): Point => [x + dx * d, y + dy * d]
        const [from, to] = [Math.max(0, far - 3), far + gap - 4]
        const [tx, ty] = along(far + gap)
        // a line that comes at an angle meets the name at its corner
        const box = boxAt(tx + (Math.sign(dx) * w) / 2, ty + (Math.sign(dy) * h) / 2, w, h)
        const steps = Array.from({ length: Math.ceil((to - from) / 4) + 1 }, (_, i) => along(Math.min(to, from + i * 4)))
        const line = steps.map(([px, py]): Box => [px - 1, py - 1, px + 1, py + 1])
        if (!free(box, 6) || shares(box, mine, false)[1] > 0.05) continue
        if (line.some((b) => !isClear(b, s) || taken.some((t) => touch(b, t, 3)))) continue
        if (steps.some(([px, py]) => s.cities.some(([cx, cy]) => Math.hypot(cx - px, cy - py) < RING))) continue
        show(name, size, c.em, box)
        line.forEach(take)
        leaders.push([s.fromPx(...along(from)), s.fromPx(...along(to))])
        return true
      }
    return false
  }
  return { names: placed, leaders }
}
