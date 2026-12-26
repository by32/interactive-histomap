// Point-in-shape tests, and where to write a name on a shape that is partly hidden.
import type { MultiPolygon, Position } from 'geojson'

export const inRing = ([x, y]: Position, ring: Position[]): boolean => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [ring[i], ring[j]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
type Box = [west: number, south: number, east: number, north: number]
const boxOf = (rings: Position[][]): Box => {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const ring of rings)
    for (const [x, y] of ring) {
      box[0] = Math.min(box[0], x)
      box[1] = Math.min(box[1], y)
      box[2] = Math.max(box[2], x)
      box[3] = Math.max(box[3], y)
    }
  return box
}
/** the box around a shore; a map asks for the same ones over and over */
const boxes = new WeakMap<Position[], Box>()
const frameOf = (shore: Position[]): Box => {
  const box = boxes.get(shore) ?? boxOf([shore])
  boxes.set(shore, box)
  return box
}

const inPolygon = (at: Position, [shore, ...holes]: Position[][]): boolean => {
  const [w, s, e, n] = frameOf(shore)
  return at[0] >= w && at[0] <= e && at[1] >= s && at[1] <= n && inRing(at, shore) && !holes.some((hole) => inRing(at, hole))
}
export const inShape = (at: Position, { coordinates }: MultiPolygon): boolean => coordinates.some((part) => inPolygon(at, part))

export type Corners = [[west: number, south: number], [east: number, north: number]]
const sizeOf = ([[x0, y0], [x1, y1]]: Corners) => (x1 - x0) * (y1 - y0)
const largestOf = (all: Corners[]) => all.reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a))
const meets = ([[a0, b0], [a1, b1]]: Corners, [[x0, y0], [x1, y1]]: Corners) => a0 < x1 && x0 < a1 && b0 < y1 && y0 < b1
const partsOf = (shapes: MultiPolygon[]) =>
  shapes.flatMap((s) => s.coordinates.map(([shore]): Corners => {
    const [west, south, east, north] = frameOf(shore)
    return [[west, south], [east, north]]
  }))

/**
 * The frame around a state's main lands over one or more dates. Far-flung islands are left out, but
 * not the land where the state began, which can be as small beside its empire: Portugal, beside Brazil.
 * That land, if it is still held, is also the heart of it; otherwise its largest part is.
 */
export function extentOf(dates: MultiPolygon[][], first: MultiPolygon[]): { main: Corners; heart: Corners; strays: boolean } | null {
  const began = partsOf(first)
  const cradle = began.length ? largestOf(began) : null
  const main: Corners[] = []
  const all: Corners[] = []
  let home: Corners | null = null
  for (const shapes of dates) {
    const parts = partsOf(shapes)
    if (!parts.length) continue
    const still = cradle ? parts.filter((p) => meets(p, cradle)) : []
    if (still.length) main.push((home = largestOf(still)))
    const least = sizeOf(largestOf(parts)) * 0.1
    main.push(...parts.filter((p) => sizeOf(p) >= least))
    all.push(...parts)
  }
  if (!main.length) return null
  const frame: Corners = [
    [Math.min(...main.map(([[x]]) => x)), Math.min(...main.map(([[, y]]) => y))],
    [Math.max(...main.map(([, [x]]) => x)), Math.max(...main.map(([, [, y]]) => y))],
  ]
  return { main: frame, heart: home ?? largestOf(main), strays: all.some((p) => !meets(p, frame)) }
}

/** where a parallel crosses the edges of a polygon: a place on it is inside if an odd number of these lie to its east */
const crossings = (rings: Position[][], y: number): number[] => {
  const at: number[] = []
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[xi, yi], [xj, yj]] = [ring[i], ring[j]]
      if (yi > y !== yj > y) at.push(((xj - xi) * (y - yi)) / (yj - yi) + xi)
    }
  return at
}
const within = (x: number, crossed: number[]): boolean => {
  let inside = false
  for (const at of crossed) if (x < at) inside = !inside
  return inside
}

const STEPS = 24
/** with less of a shape than this in view, its name would be read as its neighbour's */
const MIN_IN_VIEW = 0.4

/**
 * Where to write the name of a shape that others are drawn over: well inside
 * the largest part still in view, or null if too little of it is.
 */
export function openSpot(shape: MultiPolygon, over: MultiPolygon[]): Position | null {
  const [west, south, east, north] = boxOf(shape.coordinates.map(([shore]) => shore))
  const near = over
    .flatMap((s) => s.coordinates)
    .filter(([shore]) => {
      const [w, s, e, n] = frameOf(shore)
      return w < east && e > west && s < north && n > south
    })
  const mine: Position[] = []
  const open: Position[] = []
  const shut: Position[] = []
  const rows = Array.from({ length: STEPS + 2 }, (_, j) => {
    const y = south + ((j - 0.5) * (north - south)) / STEPS
    return { y, own: shape.coordinates.map((part) => crossings(part, y)), theirs: near.map((part) => crossings(part, y)) }
  })
  for (let i = -1; i <= STEPS; i++)
    for (const { y, own, theirs } of rows) {
      const at: Position = [west + ((i + 0.5) * (east - west)) / STEPS, y]
      const held = own.some((part) => within(at[0], part))
      if (held) mine.push(at)
      ;(held && !theirs.some((part) => within(at[0], part)) ? open : shut).push(at)
    }
  if (!open.length || open.length < mine.length * MIN_IN_VIEW) return null
  // the open point farthest from any that is not
  let best = open[0]
  let most = -1
  for (const at of open) {
    let room = Infinity
    for (const [x, y] of shut) room = Math.min(room, (at[0] - x) ** 2 + (at[1] - y) ** 2)
    if (room > most) [best, most] = [at, room]
  }
  return best
}
