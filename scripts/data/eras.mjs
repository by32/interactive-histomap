// Packs the state borders into one file per era. Neighbouring dates share about
// 95% of their borders, so each era stores every border once ("borders"), every
// outline once as runs of borders ("rings"), and every state row as a list of
// outlines with the years it is valid for. A border is cut where it stops being
// shore, on either side, so that the app can tell the two apart ("shore").
import { beside, inRing, kmBetween, kmToPiece, measure, REACHES, reaches, smooth, WATER } from './shore.mjs'
import { encode } from './vlq.mjs'

/** coordinates are stored in hundredths of a degree (about 1 km) */
export const SCALE = 100

/**
 * Cut the change dates into eras of roughly equal weight.
 * @param starts years that must begin an era: a line has the same shore throughout one
 */
export function eraBounds(rows, dates, maxRows, starts = []) {
  const eras = []
  let start = 0
  for (let d = 1; d < dates.length; d++) {
    const end = d + 1 < dates.length ? dates[d + 1] : Infinity
    let active = 0
    for (const r of rows) if (r.to >= dates[start] && r.from < end) active++
    if (active > maxRows || starts.includes(dates[d])) {
      eras.push([start, d - 1])
      start = d
    }
  }
  eras.push([start, dates.length - 1])
  return eras
}

const quantize = (arc, scale) => {
  const line = []
  for (const [lon, lat] of arc) {
    const [x, y] = [Math.round(lon * scale), Math.round(lat * scale)]
    if (line.length && x === line.at(-1)[0] && y === line.at(-1)[1]) continue
    line.push([x, y])
  }
  if (line.length === 1) line.push(line[0]) // keep closed specks drawable
  return line
}

/** a straight stretch is measured in pieces up to this long, in km: it can be shore at one end and border at the other */
const PIECE_KM = 6
/** a line with points added along its straight stretches; `added` says which */
const inShortPieces = (line, scale) => {
  const [points, added] = [[line[0]], [false]]
  for (let i = 1; i < line.length; i++) {
    const [[xa, ya], [xb, yb]] = [line[i - 1], line[i]]
    const n = Math.ceil(kmBetween([xa / scale, ya / scale], [xb / scale, yb / scale]) / PIECE_KM)
    for (let k = 1; k < n; k++) {
      points.push([Math.round(xa + ((xb - xa) * k) / n), Math.round(ya + ((yb - ya) * k) / n)])
      added.push(true)
    }
    points.push(line[i])
    added.push(false)
  }
  return { points, added }
}
const steps = (line) => line.flatMap(([x, y], i) => (i ? [x - line[i - 1][0], y - line[i - 1][1]] : [x, y]))

/** a digit for each piece of a line: how far the shore runs on to its left, plus 5 times as much for the right */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXY'

/** how far beyond a line its own colour must lie for the line to be inside it, in km */
const OUTSIDE_KM = [2.5, 6, 10]

/** the ids of all outlines of a row */
const ringsOf = (g) => (g.type === 'Polygon' ? g.arcs : (g.arcs ?? []).flat())

/**
 * What lies to either side of every line: border, or shore and how far the water is.
 * @param added for each line, which of its points only divide a straight stretch
 * @param rowOf row number -> `{ who, from, to }`: rows of one `who` do not count as others to each other
 */
function sidesOf(lines, added, geometries, { groundAt, rowOf }) {
  const rows = geometries.map((g) => ({ ...rowOf(g.properties.i), rings: ringsOf(g) }))
  // a shape lies to the right of its outline, so what is beyond it is on the left
  const users = lines.map(() => [[], []])
  for (const row of rows) for (const id of row.rings.flat()) users[id < 0 ? ~id : id][id < 0 ? 1 : 0].push(row)
  const together = (a, b) => a.from <= b.to && b.from <= a.to

  // which lines pass near a place, in squares of a tenth of a degree
  const nearby = new Map()
  const key = (x, y) => Math.floor(y * 10) * 3600 + (((Math.floor(x * 10) % 3600) + 3600) % 3600)
  for (const [i, line] of lines.entries())
    for (let k = 1; k < line.length; k++) {
      const [[xa, ya], [xb, yb]] = [line[k - 1], line[k]]
      const n = Math.ceil(Math.max(Math.abs(xb - xa), Math.abs(yb - ya)) * 10) || 1
      for (let s = 0; s <= n; s++) {
        const at = key(xa + ((xb - xa) * s) / n, ya + ((yb - ya) * s) / n)
        const list = nearby.get(at)
        if (!list) nearby.set(at, [i])
        else if (list.at(-1) !== i) list.push(i)
      }
    }
  const isOthers = (mine) => ([x, y]) => {
    for (const dy of [-0.1, 0, 0.1])
      for (const dx of [-0.1, 0, 0.1])
        for (const i of nearby.get(key(x + dx, y + dy)) ?? [])
          for (const row of [...users[i][0], ...users[i][1]]) if (mine.some((m) => m.who !== row.who && together(m, row))) return true
    return false
  }

  /** the lines within reach of a place that have shore of a row on them, with their sides */
  const shoresNear = ([x, y], row) => {
    const across = Math.ceil(2 / Math.max(0.1, Math.cos((y * Math.PI) / 180)))
    const found = new Set()
    for (let dy = -2; dy <= 2; dy++) for (let dx = -across; dx <= across; dx++) for (const i of nearby.get(key(x + dx / 10, y + dy / 10)) ?? []) found.add(i)
    return [...found].flatMap((i) => [0, 1].filter((k) => users[i][k].includes(row) && runs[i][k].some(Boolean)).map((k) => [i, k]))
  }

  const sides = lines.map((line, i) =>
    ['left', 'right'].map((side, k) => {
      const mine = users[i][k]
      if (!mine.length) return null
      const years = [...new Set(mine.map(({ from, to }) => Math.round((from + to) / 2)))]
      const pieces = measure(line, side, (at) => groundAt(at, years), isOthers(mine))
      // the shore of one straight stretch runs on as far from end to end
      for (let from = 0, to; from < pieces.length; from = to) {
        for (to = from + 1; added[i][to]; ) to++
        const wet = pieces.slice(from, to).filter((p) => p.wet)
        const [run, held] = [Math.max(0, ...wet.map((p) => p.run)), wet.some((p) => p.held)]
        for (const p of wet) [p.run, p.held] = [run, held]
      }
      return pieces
    }),
  )
  smooth(
    rows.flatMap((row) =>
      row.rings.map((ring) =>
        ring.flatMap((id) => {
          const [i, k] = id < 0 ? [~id, 1] : [id, 0]
          // where a neighbour is on the other side, it is a border whatever the water
          if (users[i][1 - k].some((other) => together(other, row))) return [null]
          return k ? sides[i][k].toReversed() : sides[i][k]
        }),
      ),
    ),
  )
  const runs = sides.map((both) => both.map((pieces) => pieces && reaches(pieces)))

  // Where an outline turns inland behind a stretch of shore, that shore's colour lies on both sides of it,
  // and a border there would divide one state in two. Such a piece is taken for shore as well.
  const outlines = new Map()
  const holds = (row, at) => {
    if (!outlines.has(row)) outlines.set(row, row.rings.map((ring) => ring.flatMap((id) => (id < 0 ? lines[~id].toReversed() : lines[id]))))
    return outlines.get(row).filter((ring) => inRing(at, ring)).length % 2 === 1
  }
  const alone = (row, i, k) => !users[i][1 - k].some((other) => together(other, row))
  const colours = (row, near, at) =>
    near.some(([i, k]) => alone(row, i, k) && runs[i][k].some((reach, n) => reach && kmToPiece(at, lines[i][n], lines[i][n + 1]) < REACHES[reach - 1])) || holds(row, at)
  const inside = []
  for (const [i, line] of lines.entries())
    for (const k of [0, 1])
      for (const [n, reach] of (runs[i][k] ?? []).entries()) {
        const mine = users[i][k]
        if (reach || !mine.every((row) => alone(row, i, k))) continue
        const beyond = OUTSIDE_KM.map((km) => beside(line[n], line[n + 1], k ? 'right' : 'left', km))
        const others = isOthers(mine)
        if (
          mine.every((row) => {
            const near = shoresNear(beyond[0], row)
            return near.length && beyond.every((at) => groundAt(at) === WATER || (!others(at) && colours(row, near, at)))
          })
        )
          inside.push([i, k, n])
      }
  for (const [i, k, n] of inside) runs[i][k][n] = 1

  return lines.map((line, i) => line.slice(1).map((_, n) => DIGITS[(runs[i][0]?.[n] ?? 0) + 5 * (runs[i][1]?.[n] ?? 0)]))
}

/** a line in pieces, each of them with the same sides from end to end; of the points added, only those at the cuts stay */
const cut = (line, added, sides) => {
  const pieces = []
  for (let i = 0; i < sides.length; ) {
    let j = i + 1
    while (j < sides.length && sides[j] === sides[i]) j++
    pieces.push({ line: line.slice(i, j + 1).filter((_, k) => k === 0 || k === j - i || !added[i + k]), sides: sides[i] })
    i = j
  }
  return pieces
}

/**
 * @param topo TopoJSON of the shapes (no quantization), property `i` = row number
 * @param describe row number -> the values to store ahead of the shape
 * @param sea `{ groundAt, rowOf }` to tell shore from border: what is at a position, and whose a row is
 */
export function packEra(topo, describe, { sea, scale = SCALE } = {}) {
  const borders = []
  let shore = ''
  const geometries = Object.values(topo.objects)[0].geometries.filter((g) => g.arcs?.length)
  const lines = topo.arcs.map((a) => quantize(a, scale))
  const finer = sea && lines.map((line) => inShortPieces(line, scale))
  const sides = sea && sidesOf(finer.map(({ points }) => points.map(([x, y]) => [x / scale, y / scale])), finer.map(({ added }) => added), geometries, sea)
  let count = 0
  /** arc of the topology -> its first piece, and how many there are */
  const pieces = lines.map((whole, i) => {
    const cuts = sides ? cut(finer[i].points, finer[i].added, sides[i]) : [{ line: whole }]
    // a piece goes on where the one before it ends
    borders.push(cuts.map(({ line }, k) => encode(k ? steps(line).slice(2) : steps(line))).join(','))
    if (sides) shore += cuts.map((piece) => piece.sides).join('')
    count += cuts.length
    return [count - cuts.length, cuts.length]
  })
  const inPieces = (list) =>
    list.flatMap((id) => {
      const [from, n] = pieces[id < 0 ? ~id : id]
      return Array.from({ length: n }, (_, k) => (id < 0 ? ~(from + n - 1 - k) : from + k))
    })
  const ringIds = new Map()
  const rings = []
  const ringId = (whole) => {
    const list = inPieces(whole)
    const k = list.join()
    let id = ringIds.get(k)
    if (id === undefined) {
      id = rings.length
      ringIds.set(k, id)
      const runs = []
      let prev = 0
      for (let i = 0; i < list.length; ) {
        let n = 1
        while (i + n < list.length && list[i + n] === list[i] + n) n++
        runs.push(list[i] - prev, n)
        prev = list[i] + n
        i += n
      }
      rings.push(encode(runs))
    }
    return id
  }
  const rows = geometries.map((g) => {
      const parts = (g.type === 'Polygon' ? [g.arcs] : g.arcs).map((p) =>
        p.length === 1 ? ringId(p[0]) : p.map(ringId),
      )
      return [...describe(g.properties.i), parts]
    })
  return { borders: borders.join(';'), ...(sea && { shore }), ...(scale !== SCALE && { scale }), rings: rings.join(';'), rows }
}
