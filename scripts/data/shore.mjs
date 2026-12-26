// Which stretches of an outline are shore, and how far from it the water is. Both sources
// draw their own coast, a few km to either side of the true one, so the app lets a colour run
// on to the water there, and draws a border only where land goes on. The other side of an
// outline decides: water within the last of REACHES makes the stretch shore.
const RAD = Math.PI / 180
const KM = 111.195 // in a degree of latitude
/** how far a colour may run on, in km; a stretch of shore is marked with the first of these that will do */
export const REACHES = [2.5, 5, 8.5, 12.8]
const FARTHEST = 12
/** a break in the shore shorter than this is a kink in the outline, not a border */
const LEAST_BORDER_KM = 15
const LEAST_SHORE_KM = 4
const STEP_KM = 1.5
/** across a fjord as narrow as this the land is still the same coast; beyond wider water it is another */
const NARROWS_KM = 4.5
/** at a lake that the sources draw as land, a line is the shore only this close to it, in km: they know no shore there */
const AT_LAKE_KM = 1.5
/** islands up to this size belong with the shore they lie off, unless another state is as near */
const ISLET_KM2 = 300
const CELLS = 50 // to a degree, about 2 km
const [W, H] = [360 * CELLS, 180 * CELLS]
export const [WATER, LAND, ISLET, LAKE] = [0, 1, 2, 3]

export const kmBetween = ([xa, ya], [xb, yb]) => Math.hypot((xb - xa) * Math.cos(((ya + yb) / 2) * RAD), yb - ya) * KM
const km2 = (ring) => {
  let sum = 0
  for (let i = 1; i < ring.length; i++) sum += (ring[i][0] - ring[i - 1][0]) * (Math.sin(ring[i][1] * RAD) + Math.sin(ring[i - 1][1] * RAD))
  return (Math.abs(sum) * RAD * 6371.0088 ** 2) / 2
}

const squeezeAt = (y) => Math.max(0.05, Math.cos(y * RAD))
/** the place so many km to one side of a place on the way from `a` to `b`, `t` being 0 at `a` and 1 at `b` */
export function beside([xa, ya], [xb, yb], side, d, t = 0.5) {
  const squeeze = squeezeAt((ya + yb) / 2)
  const [dx, dy] = [(xb - xa) * squeeze, yb - ya]
  const turn = (side === 'left' ? d : -d) / (KM * (Math.hypot(dx, dy) || 1))
  return [xa + (xb - xa) * t - (dy * turn) / squeeze, ya + dy * t + dx * turn]
}
/** how far a place is from a piece of a line, in km */
export function kmToPiece([x, y], [xa, ya], [xb, yb]) {
  const squeeze = squeezeAt(y)
  const [ax, ay, bx, by] = [(xa - x) * squeeze, ya - y, (xb - x) * squeeze, yb - y]
  const [dx, dy] = [bx - ax, by - ay]
  const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(ax + dx * t, ay + dy * t) * KM
}

/** call `fill(row, first, last)` for the cells whose middles lie in a polygon */
function eachRun(rings, fill) {
  const rows = new Map()
  for (const ring of rings)
    for (let i = 1; i < ring.length; i++) {
      const [xa, ya] = ring[i - 1]
      const [xb, yb] = ring[i]
      // a row too many at either end: the coast has points on the very middle of a row, and
      // only the test below may say on which side they are, or land and water change places
      const first = Math.max(0, Math.ceil((Math.min(ya, yb) + 90) * CELLS - 0.5) - 1)
      const last = Math.min(H - 1, Math.floor((Math.max(ya, yb) + 90) * CELLS - 0.5) + 1)
      for (let r = first; r <= last; r++) {
        const y = (r + 0.5) / CELLS - 90
        if (ya > y === yb > y) continue
        const x = xa + ((y - ya) * (xb - xa)) / (yb - ya)
        const list = rows.get(r)
        if (list) list.push(x)
        else rows.set(r, [x])
      }
    }
  for (const [r, xs] of rows) {
    if (xs.length % 2) throw new Error(`a coast is crossed ${xs.length} times at ${(r + 0.5) / CELLS - 90}° N: it is not closed`)
    xs.sort((a, b) => a - b)
    for (let i = 0; i < xs.length; i += 2) {
      const a = Math.max(0, Math.ceil((xs[i] + 180) * CELLS - 0.5))
      const b = Math.min(W - 1, Math.floor((xs[i + 1] + 180) * CELLS - 0.5))
      if (b >= a) fill(r, a, b)
    }
  }
}

export const inRing = ([x, y], ring) => {
  let within = false
  for (let i = 1; i < ring.length; i++) {
    const [[xa, ya], [xb, yb]] = [ring[i - 1], ring[i]]
    if (ya > y !== yb > y && x < xa + ((y - ya) * (xb - xa)) / (yb - ya)) within = !within
  }
  return within
}

/**
 * The world as WATER, LAND, ISLET, and LAKE for the lakes that the sources draw as land.
 * @param land polygons, with the lakes that never changed cut out
 * @param lakes the ones that did: `{ from, to, polygons, open }`, null for no limit
 * @param open a place in each of the lakes that never changed and that the sources leave open
 * @returns (position, years) -> what is there; a lake counts if it was there in all of `years`
 */
export function groundFrom(land, lakes = [], open = []) {
  const cells = new Uint8Array(W * H)
  for (const rings of land) {
    const kind = km2(rings[0]) < ISLET_KM2 ? ISLET : LAND
    eachRun(rings, (r, a, b) => cells.fill(kind, r * W + a, r * W + b + 1))
  }
  const seen = new Set()
  for (const hole of land.flatMap((rings) => rings.slice(1))) {
    const at = open.find((place) => inRing(place, hole))
    if (at) seen.add(at)
    else
      eachRun([hole], (r, a, b) => {
        for (let i = r * W + a; i <= r * W + b; i++) if (cells[i] === WATER) cells[i] = LAKE
      })
  }
  for (const at of open) if (!seen.has(at)) throw new Error(`no lake at ${at} for the sources to leave open`)
  const dated = new Map()
  for (const [i, { polygons }] of lakes.entries())
    for (const rings of polygons)
      eachRun(rings, (r, a, b) => {
        for (let at = r * W + a; at <= r * W + b; at++) dated.set(at, [...(dated.get(at) ?? []), i])
      })
  const there = ({ from, to }, year) => (from === null || from <= year) && (to === null || to >= year)
  return ([x, y], years = []) => {
    const r = Math.floor((y + 90) * CELLS)
    if (r < 0 || r >= H) return LAND
    const at = r * W + (((Math.floor((x + 180) * CELLS) % W) + W) % W)
    if (cells[at] === WATER) return WATER
    const lake = years.length ? dated.get(at)?.find((i) => years.every((year) => there(lakes[i], year))) : undefined
    return lake === undefined ? cells[at] : lakes[lake].open ? WATER : LAKE
  }
}

/** where the world map is cut, an outline is neither shore nor border: it is left to the sea */
const atCut = ([xa, ya], [xb, yb]) => (Math.abs(xa) > 179.9 && Math.abs(xb) > 179.9) || (ya < -85 && yb < -85)

/**
 * For each piece of a line, seen to its left or right: whether there is water within reach, how
 * many km the colour has to run on to get to it, and whether it is held back there, by another
 * state's land or by a coast that is not the same one.
 */
export function measure(line, side, groundAt, isOthers) {
  return line.slice(1).map((b, i) => {
    const a = line[i]
    const km = kmBetween(a, b)
    if (!km || atCut(a, b)) return { km, wet: true, run: 0, held: false }
    const samples = Math.max(1, Math.ceil(km / 2.5))
    let [wet, nearest, farther, limit] = [0, 0, 0, Infinity]
    for (let s = 0; s < samples; s++) {
      const t = (s + 0.5) / samples
      let first = -1
      let across = 0
      for (let d = 0; d <= FARTHEST; d += STEP_KM) {
        const at = beside(a, b, side, d, t)
        const ground = groundAt(at)
        if (ground === LAKE && first < 0) {
          if (d > AT_LAKE_KM) continue
          first = d
          break
        }
        if (ground === WATER || ground === LAKE) {
          if (first < 0) first = d
          across += STEP_KM
        } else if (first >= 0) {
          // beyond the water there is land again
          if (isOthers(at) || (ground !== ISLET && across > NARROWS_KM)) {
            limit = Math.min(limit, d - across)
            break
          }
          farther = Math.max(farther, d)
          across = 0
        }
      }
      if (first < 0) continue
      wet++
      nearest = Math.max(nearest, first)
    }
    return { km, wet: wet * 2 >= samples, run: Math.max(nearest, Math.min(farther, limit)), held: limit < FARTHEST }
  })
}

/** the runs of equal values around a closed outline; none if they are all the same */
function runsOf(values) {
  const n = values.length
  const start = values.findIndex((v, i) => v !== values.at(i - 1))
  const runs = []
  for (let i = 0; start >= 0 && i < n; ) {
    let count = 1
    while (i + count < n && values[(start + i) % n] === values[(start + i + count) % n]) count++
    runs.push({ from: start + i, count })
    i += count
  }
  return runs
}

/**
 * Kinks smoothed out, so that a coast is not broken up into dashes of border.
 * @param outlines each a list of pieces (as measured, shared between outlines), in order and closed;
 *   `null` stands for a stretch that is a border whatever the water
 */
export function smooth(outlines) {
  for (const [wet, least] of [[false, LEAST_BORDER_KM], [true, LEAST_SHORE_KM]]) {
    const [asked, uses, far] = [new Map(), new Map(), new Map()]
    for (const pieces of outlines) {
      for (const p of pieces) if (p) uses.set(p, (uses.get(p) ?? 0) + 1)
      const at = (i) => pieces[(i + pieces.length) % pieces.length]
      for (const { from, count } of runsOf(pieces.map((p) => p && p.wet))) {
        const run = Array.from({ length: count }, (_, k) => at(from + k))
        // only between two stretches of the other kind: beside a neighbour's border, a short one is part of it
        if (run[0]?.wet !== wet || !at(from - 1) || !at(from + count)) continue
        if (run.reduce((km, p) => km + p.km, 0) >= least) continue
        // beside a shore that another coast holds back, a kink runs on no further than the longer of the two it lies between
        const both = [at(from - 1), at(from + count)]
        const reach = both.some((p) => p.held) ? Math.max(...both.map((p) => p.run)) : FARTHEST
        for (const p of run) {
          asked.set(p, (asked.get(p) ?? 0) + 1)
          far.set(p, Math.min(far.get(p) ?? FARTHEST, reach))
        }
      }
    }
    // a stretch that several outlines run along is changed if it is a kink in all of them
    for (const [p, times] of asked) if (times === uses.get(p)) [p.wet, p.run] = wet ? [false, 0] : [true, far.get(p)]
  }
}

/**
 * How far the colour of each piece of a line runs on: 0 for a border, or which of REACHES gets it to
 * the water, counted from 1. Where it may, a short stretch goes as far as those around it, for every
 * change starts another line in the file.
 */
export function reaches(pieces) {
  const all = pieces.map(reachOf)
  for (let i = 0; i < all.length; ) {
    let [j, km, held] = [i, 0, false]
    while (j < all.length && all[j] === all[i]) [km, held, j] = [km + pieces[j].km, held || pieces[j].held, j + 1]
    const beside = Math.min(all[i - 1] ?? 0, all[j] ?? 0)
    if (all[i] && beside > all[i] && km < LEAST_BORDER_KM && !held) all.fill(beside, i, j)
    i = j
  }
  return all
}
const reachOf = ({ wet, run }) => (wet ? 1 + REACHES.findIndex((km) => km >= Math.min(run + STEP_KM, REACHES.at(-1)) - 0.6) : 0)
