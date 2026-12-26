// Decoder for the border files written by scripts/data/eras.mjs: Base64 VLQ
// borders, outlines as runs of borders, and rows of outlines.
import type { MultiPolygon, Position } from 'geojson'

/** coordinates are stored in hundredths of a degree, if the file does not say otherwise */
const SCALE = 100
type Part = number | number[]
export interface PackedShapes {
  /** the borders, ";" between them; after a "," one goes on where the one before it ends */
  borders: string
  /** a letter for each border, A being 0: how far the shore to its left runs on, plus 5 times as much for the right */
  shore?: string
  scale?: number
  rings: string
  /** the caller's own values, then the list of parts */
  rows: unknown[][]
}

const DIGIT = new Int8Array(128)
for (const [i, c] of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].entries())
  DIGIT[c.charCodeAt(0)] = i

function decode(text: string): number[] {
  const out: number[] = []
  let value = 0
  let shift = 0
  for (let i = 0; i < text.length; i++) {
    const digit = DIGIT[text.charCodeAt(i)]
    value |= (digit & 31) << shift
    if (digit & 32) shift += 5
    else {
      out.push(value & 1 ? -(value >>> 1) : value >>> 1)
      value = 0
      shift = 0
    }
  }
  return out
}

/** how far a colour may run on to the water, in km: as in scripts/data/shore.mjs */
export const REACHES = [2.5, 5, 8.5, 12.8]
/** a piece of an outline: the border it runs along, and which of REACHES gets its colour to the water, or 0 if land goes on */
export interface Step {
  border: number
  line: Position[]
  shore: number
}
interface Shapes {
  /** the geometry of row `i` */
  (i: number): MultiPolygon
  /** its outlines, one after the other, piece by piece */
  outlines: (i: number) => Step[][]
}

export function unpack({ borders, shore = '', scale = SCALE, rings, rows }: PackedShapes): Shapes {
  const chains = borders.split(';').map((chain) => chain.split(','))
  /** border -> its chain, and the first border of that */
  const chainOf = chains.reduce<[chain: number, first: number][]>((all, chain, i) => {
    const first = all.length
    for (let k = 0; k < chain.length; k++) all.push([i, first])
    return all
  }, [])
  const ringText = rings.split(';')
  const arcCache = new Array<Position[] | undefined>(chainOf.length)
  const ringCache = new Array<Position[] | undefined>(ringText.length)
  const arc = (id: number): Position[] => {
    const hit = arcCache[id]
    if (hit) return hit
    const [chain, first] = chainOf[id]
    let x = 0
    let y = 0
    for (const [k, text] of chains[chain].entries()) {
      const flat = decode(text)
      const points: Position[] = k ? [arcCache[first + k - 1]!.at(-1)!] : []
      for (let i = 0; i < flat.length; i += 2) {
        x += flat[i]
        y += flat[i + 1]
        points.push([x / scale, y / scale])
      }
      arcCache[first + k] = points
    }
    return arcCache[id]!
  }
  /** the borders a ring runs along, those it takes backwards as ~id */
  const bordersOf = (id: number): number[] => {
    const runs = decode(ringText[id])
    const list: number[] = []
    let at = 0
    for (let i = 0; i < runs.length; i += 2) {
      at += runs[i]
      for (let n = 0; n < runs[i + 1]; n++) list.push(at++)
    }
    return list
  }
  const along = (at: number): Position[] => (at < 0 ? [...arc(~at)].reverse() : arc(at))
  const ring = (id: number): Position[] => {
    const hit = ringCache[id]
    if (hit) return hit
    const points: Position[] = []
    for (const at of bordersOf(id)) {
      const line = along(at)
      for (let k = points.length ? 1 : 0; k < line.length; k++) points.push(line[k])
    }
    while (points.length < 4) points.push(points[0]) // specks collapsed by rounding
    return (ringCache[id] = points)
  }
  const partsOf = (i: number) => rows[i].at(-1) as Part[]
  const geometry = (i: number): MultiPolygon => ({
    type: 'MultiPolygon',
    coordinates: partsOf(i).map((p) => (typeof p === 'number' ? [ring(p)] : p.map(ring))),
  })
  // a shape lies to the right of its outline, so what is beyond it is on the left
  const outlines = (i: number): Step[][] =>
    partsOf(i).flat().map((id) =>
      bordersOf(id).map((at) => {
        const border = at < 0 ? ~at : at
        const sides = shore ? shore.charCodeAt(border) - 65 : 0
        return { border, line: along(at), shore: at < 0 ? Math.floor(sides / 5) : sides % 5 }
      }),
    )
  return Object.assign(geometry, { outlines })
}

/** lines on their own, each one's points as steps from the one before */
export function unpackLines({ lines, scale }: { lines: string[]; scale: number }): Position[][] {
  return lines.map((text) => {
    const flat = decode(text)
    const line: Position[] = []
    let [x, y] = [0, 0]
    for (let i = 0; i < flat.length; i += 2) line.push([(x += flat[i]) / scale, (y += flat[i + 1]) / scale])
    return line
  })
}
