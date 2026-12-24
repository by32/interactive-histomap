// Repairs to Cliopatria's rows before anything is measured: the documented
// patches in corrections.json, then a guarantee that no land is counted twice.
import area from '@turf/area'
import { GRID_SIZE, cellArea, eachCell } from './grid.mjs'
import { nextYear, prevYear } from './cliopatria.mjs'

const km2 = (geometry) => area({ type: 'Feature', properties: {}, geometry }) / 1e6

/** `geometry` clipped to, or with the land erased of, `others`; null if nothing is left */
async function overlay(msRun, op, geometry, others) {
  // the id keeps mapshaper writing features: shapes without properties come out bare
  const wrap = (gs) =>
    JSON.stringify({
      type: 'FeatureCollection',
      features: gs.map((g) => ({ type: 'Feature', properties: { id: 1 }, geometry: g })),
    })
  const out = await msRun(`-i a.json -${op} b.json -o out.json format=geojson`, {
    'a.json': wrap([geometry]),
    'b.json': wrap(others),
  })
  return JSON.parse(out['out.json']).features?.[0]?.geometry ?? null
}

/**
 * A row in two parts: the land outside `others` and the land inside (null if
 * there is none). They share out the row's own figure, so no land appears or
 * disappears where the dataset measures a shape slightly differently.
 */
async function split(msRun, row, others) {
  const parts = [await overlay(msRun, 'erase', row.geometry, others), await overlay(msRun, 'clip', row.geometry, others)]
  const areas = parts.map((g) => (g ? km2(g) : 0))
  // mapshaper can lose a part where two borders nearly coincide: never let land vanish
  if (Math.abs((areas[0] + areas[1]) / km2(row.geometry) - 1) > 0.01) throw new Error(`splitting ${row.name} ${row.from} loses land: give the region as a ring`)
  return parts.map((geometry, i) => geometry && { ...row, geometry, km2: (row.km2 * areas[i]) / (areas[0] + areas[1]) })
}

/** apply the documented patches; every one must match, and cover whole rows */
export async function applyPatches(rows, patches, homeOf, msRun) {
  const added = []
  // regions may name another row, so resolve them before anything changes
  const polygon = (ring) => ({ type: 'Polygon', coordinates: [ring] })
  const regions = []
  for (const c of patches) {
    if (typeof c.region !== 'string') {
      regions.push(c.region && polygon(c.region))
      continue
    }
    const at = c.region.lastIndexOf(' ')
    const [name, year] = [c.region.slice(0, at), Number(c.region.slice(at + 1))]
    const row = rows.find((r) => r.name === name && r.from <= year && r.to >= year)
    if (!row) throw new Error(`correction region not found: ${c.region}`)
    regions.push(c.within ? await overlay(msRun, 'clip', row.geometry, [polygon(c.within)]) : row.geometry)
  }
  const renames = []
  let filled = 0
  let moved = 0
  for (const [i, c] of patches.entries()) {
    const hit = rows.filter((r) => r.name === c.name && r.to >= c.from && r.from <= c.to)
    if (c.op === 'fill') {
      const like = rows.find((r) => r.name === c.name && r.from <= c.like && r.to >= c.like)
      if (!like) throw new Error(`correction fills nothing: ${c.name} ${c.from}..${c.to}`)
      // only land nobody holds, worked out afresh whenever a neighbour changes
      const mine = new Set()
      eachCell(like.geometry, (cell) => mine.add(cell))
      const taken = rows.concat(added).filter((r) => {
        let shared = false
        if (r.from <= c.to && r.to >= c.from) eachCell(r.geometry, (cell) => (shared ||= mine.has(cell)))
        return shared
      })
      const starts = [c.from, ...taken.flatMap((r) => [r.from, nextYear(r.to)]).filter((y) => y > c.from && y <= c.to)]
      const cuts = [...new Set(starts)].sort((a, b) => a - b)
      for (const [k, from] of cuts.entries()) {
        const to = k + 1 < cuts.length ? prevYear(cuts[k + 1]) : c.to
        const held = taken.filter((r) => r.from <= to && r.to >= from)
        const [free] = held.length ? await split(msRun, like, held.map((r) => r.geometry)) : [like]
        if (!free) throw new Error(`correction fills nothing: ${c.name} ${from}..${to}`)
        added.push({ ...free, from, to })
      }
      filled++
      continue
    }
    if (!hit.length) throw new Error(`correction matches nothing: ${c.name} ${c.from}..${c.to}`)
    for (const r of hit) {
      if (r.from < c.from || r.to > c.to) throw new Error(`correction splits a row: ${c.name} ${r.from}..${r.to}`)
      if (c.op === 'rename') {
        renames.push([r, c.as, c.wiki])
        continue
      }
      const [outside, inside] = await split(msRun, r, [regions[i]])
      if (!inside || !outside) throw new Error(`correction moves nothing or everything: ${c.name} ${r.from}`)
      Object.assign(r, outside)
      added.push(inside)
      moved++
      renames.push([inside, c.as, c.wiki])
    }
  }
  // renames last, so a swap does not undo itself; the article and the union come
  // from the new owner's own row nearest in time, or from the patch if it has none
  const renamed = new Set(renames.map(([r]) => r))
  const own = Map.groupBy(rows.filter((r) => !renamed.has(r)), (r) => r.name)
  const apart = (a, b) => Math.max(a.from - b.to, b.from - a.to)
  for (const [r, name, wiki = null] of renames) {
    const near = own.get(name)?.reduce((a, b) => (apart(r, b) < apart(r, a) ? b : a))
    if (near) Object.assign(r, { name, home: homeOf(name, r.from), wiki: near.wiki, part: near.part })
    else Object.assign(r, { name, wiki })
  }
  rows.push(...added)
  return { filled, moved, renamed: renames.length - moved }
}

/**
 * A few rows overlap (a duchy drawn both on its own and inside its kingdom).
 * The smaller holder keeps the land; the larger row is trimmed for exactly the
 * years they overlap, so shares always add up to the land that exists.
 */
export async function removeDoubleClaims(rows, dates, msRun, minKm2 = 100) {
  const starts = new Map()
  const ends = new Map()
  const push = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v)
  rows.forEach((r, i) => {
    push(starts, r.from, i)
    push(ends, nextYear(r.to), i)
  })
  const owner = new Int32Array(GRID_SIZE).fill(-1)
  const also = new Map() // cell -> further rows holding it at the same time
  const pairs = new Map()
  for (const d of dates) {
    for (const i of ends.get(d) ?? [])
      eachCell(rows[i].geometry, (c) => {
        const more = also.get(c)
        if (owner[c] === i) owner[c] = more?.pop() ?? -1
        else more?.splice(more.indexOf(i), 1)
        if (more && !more.length) also.delete(c)
      })
    for (const i of starts.get(d) ?? [])
      eachCell(rows[i].geometry, (c, row) => {
        if (owner[c] === -1) {
          owner[c] = i
          return
        }
        const more = also.get(c) ?? []
        for (const o of [owner[c], ...more]) {
          const k = `${Math.min(o, i)},${Math.max(o, i)}`
          pairs.set(k, (pairs.get(k) ?? 0) + cellArea[row])
        }
        more.push(i)
        also.set(c, more)
      })
  }
  const cutters = new Map() // larger row -> smaller rows sitting on it
  for (const [k, shared] of pairs) {
    if (shared < minKm2) continue
    const [a, b] = k.split(',').map(Number)
    const [big, small] = rows[a].km2 >= rows[b].km2 ? [a, b] : [b, a]
    push(cutters, big, small)
  }
  const replaced = new Set()
  const fresh = []
  for (const [big, smalls] of cutters) {
    const r = rows[big]
    const marks = new Set([r.from])
    for (const s of smalls) {
      if (rows[s].from > r.from) marks.add(rows[s].from)
      if (rows[s].to < r.to) marks.add(nextYear(rows[s].to))
    }
    const cuts = [...marks].sort((x, y) => x - y)
    for (let i = 0; i < cuts.length; i++) {
      const from = cuts[i]
      const to = i + 1 < cuts.length ? prevYear(cuts[i + 1]) : r.to
      const on = smalls.filter((s) => rows[s].from <= to && rows[s].to >= from)
      const geometry = on.length
        ? await overlay(msRun, 'erase', r.geometry, on.map((s) => rows[s].geometry))
        : r.geometry
      if (geometry) fresh.push({ ...r, from, to, geometry, km2: on.length ? (r.km2 * km2(geometry)) / km2(r.geometry) : r.km2 })
    }
    replaced.add(big)
  }
  const kept = rows.filter((_, i) => !replaced.has(i)).concat(fresh)
  return { rows: kept, trimmed: replaced.size }
}

/** the most land held by two states at once, over all dates, in km² */
export function worstDoubleClaim(rows, dates) {
  const count = new Uint8Array(GRID_SIZE)
  const starts = new Map()
  const ends = new Map()
  const push = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v)
  for (const r of rows) {
    push(starts, r.from, r)
    push(ends, nextYear(r.to), r)
  }
  let doubled = 0
  const worst = { km2: 0, year: null }
  for (const d of dates) {
    for (const r of ends.get(d) ?? []) eachCell(r.geometry, (c, row) => { if (--count[c] === 1) doubled -= cellArea[row] })
    for (const r of starts.get(d) ?? []) eachCell(r.geometry, (c, row) => { if (++count[c] === 2) doubled += cellArea[row] })
    if (doubled > worst.km2) Object.assign(worst, { km2: doubled, year: d })
  }
  return worst
}
