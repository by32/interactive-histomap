// The rivers of scripts/rivers.json, from Natural Earth's centre lines. They are today's
// courses: where a stretch ran far away, it is left out for those years.
import { nextYear, prevYear } from './cliopatria.mjs'
import { kmBetween } from './shore.mjs'
import { encode } from './vlq.mjs'

const SCALE = 200 // to a degree
const linesOf = (geometry) => (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates)
/** an end this close to another part of the same river is a break in the source, not the end of the water, in km */
const BREAK_KM = 6
const lengthOf = (line) => line.reduce((km, at, i) => (i ? km + kmBetween(line[i - 1], at) : 0), 0)
const within = ([x, y], [w, s, e, n]) => x >= w && x <= e && y >= s && y <= n

/** a line in pieces, each with the numbers of the boxes it lies in; it is cut at the points nearest their edges */
function split(line, boxes) {
  const inside = line.map((at) => boxes.flatMap((box, i) => ((Array.isArray(box[0]) ? box : [box]).some((b) => within(at, b)) ? [i] : [])).join())
  const pieces = []
  for (let i = 0; i < line.length - 1; ) {
    let j = i + 1
    while (j < line.length - 1 && inside[j] === inside[i]) j++
    pieces.push({ line: line.slice(i, j + 1), in: inside[i] ? inside[i].split(',').map(Number) : [] })
    i = j
  }
  return pieces
}

/** the parts of a river, with the breaks between them closed; a very short one that hangs loose is not worth joining */
function mend(parts) {
  const lines = [...parts]
  for (const i of lines.keys()) {
    if (lengthOf(lines[i]) < 2 * BREAK_KM) continue
    for (const last of [false, true]) {
      const end = lines[i].at(last ? -1 : 0)
      const [near] = lines
        .flatMap((line, k) => (k === i ? [] : line.map((at) => ({ at, km: kmBetween(end, at) }))))
        .sort((a, b) => a.km - b.km)
      if (near && near.km > 0 && near.km < BREAK_KM) lines[i] = last ? [...lines[i], near.at] : [near.at, ...lines[i]]
    }
  }
  return lines
}

/** the longest part of a river and all that is joined to it: a line that hangs loose belongs to a lake or to some other water */
function joined(lines) {
  const found = new Set([lines.toSorted((a, b) => lengthOf(b) - lengthOf(a))[0]])
  const touch = (a, b) => [a[0], a.at(-1)].some((end) => b.some((at) => at.join() === end.join()))
  for (const line of found) for (const other of lines) if (touch(line, other) || touch(other, line)) found.add(other)
  return lines.filter((line) => found.has(line))
}

/** the years left over when these are taken out, as [from, to] with null for no limit */
function shownIn(hidden) {
  const spans = []
  let from = null
  for (const [a, b] of [...hidden].sort((p, q) => (p[0] ?? -Infinity) - (q[0] ?? -Infinity))) {
    if (a !== null && (from === null || a > from)) spans.push([from, prevYear(a)])
    if (b === null) return spans
    from = from === null ? nextYear(b) : Math.max(from, nextYear(b))
  }
  return [...spans, [from, null]]
}

/** @returns {{ scale: number, lines: string[], rows: [name: string, rank: number, from: number | null, to: number | null, lines: number[]][] }} */
export async function buildRivers(centreLines, rivers, msRun) {
  const lines = []
  const rows = []
  const { 'out.json': text } = await msRun('-i in.json snap-interval=0.02 -dissolve i -simplify dp interval=500 -o out.json format=geojson', {
    'in.json': JSON.stringify({
      type: 'FeatureCollection',
      features: rivers.flatMap((river, i) => {
        const own = centreLines.features.filter((f) => f.geometry && river.pieces.includes(f.properties.rivernum))
        for (const id of river.pieces) if (!own.some((f) => f.properties.rivernum === id)) throw new Error(`rivers.json: ${river.name} has no piece ${id}`)
        const drawn = (river.drawn ?? []).map((coordinates) => ({ geometry: { type: 'LineString', coordinates } }))
        return [...own, ...drawn].map(({ geometry }) => ({ type: 'Feature', properties: { i }, geometry }))
      }),
    }),
  })
  const shapes = JSON.parse(text).features
  for (const [i, river] of rivers.entries()) {
    const shifts = [...(river.elsewhere ?? []), ...(river.cut ?? []).map(({ box }) => ({ box, years: [[null, null]] }))]
    const centre = linesOf(shapes.find((f) => f.properties.i === i).geometry)
    const bySpan = new Map()
    for (const { line, in: boxes } of joined(mend(centre)).flatMap((l) => split(l, shifts.map((s) => s.box))))
      for (const [from, to] of shownIn(boxes.flatMap((b) => shifts[b].years))) {
        const key = `${from} ${to}`
        if (!bySpan.has(key)) bySpan.set(key, [river.name, river.rank, from, to, []])
        const flat = []
        let [px, py] = [0, 0]
        for (const [lon, lat] of line) {
          const [x, y] = [Math.round(lon * SCALE), Math.round(lat * SCALE)]
          if (flat.length && x === px && y === py) continue
          flat.push(x - px, y - py)
          ;[px, py] = [x, y]
        }
        if (flat.length < 4) continue
        const packed = encode(flat)
        let id = lines.indexOf(packed)
        if (id < 0) id = lines.push(packed) - 1
        bySpan.get(key)[4].push(id)
      }
    rows.push(...[...bySpan.values()].filter((row) => row[4].length))
  }
  return { scale: SCALE, lines, rows }
}
