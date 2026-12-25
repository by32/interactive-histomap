// Which names the map shows, and where. MapLibre keeps names off each other; this
// keeps them off the controls and the screen's edge, sets the name of a small state
// beside it when there is room, and leaves out names much larger than what they name.
import type { Feature, Position } from 'geojson'

/** s: counted state · b: state only the second source draws · c: people or culture */
export interface MapName {
  id: string
  n: string
  km2: number
  at: Position
  kind: 's' | 'b' | 'c'
}
/** left, top, right, bottom in px of the map */
export type Box = [number, number, number, number]
export interface Screen {
  w: number
  h: number
  zoom: number
  toPx: (at: Position) => [number, number]
  fromPx: (x: number, y: number) => Position
  /** what floats over the map */
  covered: Box[]
  /** width of a name in px at 1px type */
  width: (text: string) => number
}

/** a map with this many states or fewer has room to set a small one's name beside it */
const SPARSE = 20
/** peoples named with the whole world on screen, and closer in */
const PEOPLES = (zoom: number) => (zoom < 2 ? 6 : zoom < 3.5 ? 7 : 60)
const EM = 7 // names wrap at this width, as the layers' text-max-width does

/** the size of a name once it is wrapped the way MapLibre wraps it: into lines of even length */
function wrapped(name: string, size: number, width: (text: string) => number): [w: number, h: number] {
  const total = width(name)
  const lines = Math.max(1, Math.ceil(total / EM))
  let [line, most, count] = ['', 0, 1]
  for (const word of name.split(/(?<=[ -])/)) {
    if (line && count < lines && width(line) + width(word) / 2 > total / lines) {
      most = Math.max(most, width(line.trimEnd()))
      line = ''
      count++
    }
    line += word
  }
  return [Math.max(most, width(line)) * size, count * size * 1.2]
}

const between = (v: number, a: number, b: number, x: number, y: number) =>
  x + (y - x) * Math.max(0, Math.min(1, (v - a) / (b - a)))
/** a name's type size, from its state's area */
const sizeOf = ({ kind, km2 }: MapName) =>
  kind !== 's' ? 12 : km2 < 1e6 ? between(km2, 3e4, 1e6, 12, 13) : between(km2, 1e6, 9e6, 13, 18)

const touch = (a: Box, b: Box, air = 0) => a[0] < b[2] + air && b[0] < a[2] + air && a[1] < b[3] + air && b[1] < a[3] + air

/** whole on screen with nothing over it, or off screen altogether, where it is ready for the map to be dragged */
export const isClear = (b: Box, s: Pick<Screen, 'w' | 'h' | 'covered'>) =>
  (b[2] < 0 || b[0] > s.w || b[3] < 0 || b[1] > s.h || (b[0] >= 2 && b[2] <= s.w - 2 && b[1] >= 2 && b[3] <= s.h - 2)) &&
  !s.covered.some((c) => touch(b, c, 3))

export function placeMapNames(names: MapName[], s: Screen, selectedId: string | null): { names: Feature[]; leaders: Feature[] } {
  const out: Feature[] = []
  const leaders: Feature[] = []
  const placed: Box[] = []
  const beside: { name: MapName; x: number; y: number; land: number; w: number; h: number; show: (cx: number, cy: number) => void }[] = []
  const sparse = names.filter((n) => n.kind === 's').length <= SPARSE
  let peoples = 0
  const rank = { s: 0, b: 1, c: 2 }
  for (const name of [...names].sort((a, b) => rank[a.kind] - rank[b.kind] || b.km2 - a.km2)) {
    const size = sizeOf(name)
    const [w, h] = wrapped(name.n, size, s.width)
    const [x, y] = s.toPx(name.at)
    const boxAt = (cx: number, cy: number): Box => [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]
    const clear = (b: Box) => isClear(b, s)
    const pxPerKm = (512 * 2 ** s.zoom) / (40075 * Math.cos((name.at[1] * Math.PI) / 180))
    const land = name.km2 * pxPerKm ** 2
    const show = (cx: number, cy: number) => {
      out.push({
        type: 'Feature',
        properties: { n: name.n, a: name.km2, kind: name.kind, size },
        geometry: { type: 'Point', coordinates: cx === x && cy === y ? name.at : s.fromPx(cx, cy) },
      })
      placed.push(boxAt(cx, cy))
    }
    if (name.kind === 'c') {
      const box = boxAt(x, y)
      if (box[2] < 0 || box[0] > s.w || box[3] < 0 || box[1] > s.h || !clear(box)) continue
      if (placed.some((b) => touch(box, b, 6)) || peoples++ >= PEOPLES(s.zoom)) continue
      show(x, y)
      continue
    }
    const tooSmall = w * h > land * (sparse ? 0.8 : 3)
    if (!tooSmall || name.id === selectedId) {
      // a name the edge would cut moves in a little, if it is still well inside its state
      const slack = Math.min(48, Math.sqrt(land) / 6)
      const inward = (v: number, half: number, end: number) => Math.max(half + 6, Math.min(end - half - 6, v))
      const [nx, ny] = [inward(x, w / 2, s.w), inward(y, h / 2, s.h)]
      if (clear(boxAt(x, y))) show(x, y)
      else if (Math.hypot(nx - x, ny - y) < slack && clear(boxAt(nx, ny))) show(nx, ny)
      continue
    }
    if (!sparse) continue
    beside.push({ name, x, y, land, w, h, show })
  }
  // beside it, on whichever side is free once the others are in place, with a line to show what it names
  for (const { name, x, y, land, w, h, show } of beside) {
    const reach = Math.sqrt(land) / 2
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
      const [cx, cy] = [x + dx * (reach + 16 + w / 2), y + dy * (reach + 14 + h / 2)]
      const [near, far] = [reach * 0.35, reach + (dx ? 12 : 10)]
      const [from, to] = [[x + dx * near, y + dy * near], [x + dx * far, y + dy * far]]
      const box: Box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]
      const line: Box = [Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.max(from[0], to[0]), Math.max(from[1], to[1])]
      if (!isClear(box, s) || placed.some((b) => touch(box, b, 7) || touch(line, b, 3))) continue
      // names of what the main source does not record give way to the rest
      if (name.kind === 'b' && s.w < 700) break
      show(cx, cy)
      placed.push(line)
      leaders.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [s.fromPx(from[0], from[1]), s.fromPx(to[0], to[1])] },
      })
      break
    }
  }
  return { names: out, leaders }
}
