// Decoder for the border files written by scripts/data/eras.mjs: Base64 VLQ
// borders, outlines as runs of borders, and rows of outlines.
import type { MultiPolygon, Position } from 'geojson'

/** coordinates are stored in hundredths of a degree */
const SCALE = 100
type Part = number | number[]
export interface PackedShapes {
  arcs: string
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

/** returns a function that builds the geometry of row `i` */
export function unpack({ arcs, rings, rows }: PackedShapes): (i: number) => MultiPolygon {
  const arcText = arcs.split(';')
  const ringText = rings.split(';')
  const arcCache = new Array<Position[] | undefined>(arcText.length)
  const ringCache = new Array<Position[] | undefined>(ringText.length)
  const arc = (id: number): Position[] => {
    const hit = arcCache[id]
    if (hit) return hit
    const flat = decode(arcText[id])
    const points: Position[] = []
    let x = 0
    let y = 0
    for (let i = 0; i < flat.length; i += 2) {
      x += flat[i]
      y += flat[i + 1]
      points.push([x / SCALE, y / SCALE])
    }
    return (arcCache[id] = points)
  }
  const ring = (id: number): Position[] => {
    const hit = ringCache[id]
    if (hit) return hit
    const points: Position[] = []
    const runs = decode(ringText[id])
    let at = 0
    for (let i = 0; i < runs.length; i += 2) {
      at += runs[i]
      for (let n = 0; n < runs[i + 1]; n++, at++) {
        const line = at < 0 ? [...arc(~at)].reverse() : arc(at)
        for (let k = points.length ? 1 : 0; k < line.length; k++) points.push(line[k])
      }
    }
    while (points.length < 4) points.push(points[0]) // specks collapsed by rounding
    return (ringCache[id] = points)
  }
  return (i) => ({
    type: 'MultiPolygon',
    coordinates: (rows[i].at(-1) as Part[]).map((p) => (typeof p === 'number' ? [ring(p)] : p.map(ring))),
  })
}
