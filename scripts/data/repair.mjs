// Repairs to Cliopatria's rows before anything is measured: the documented
// patches in corrections.json, then a guarantee that no land is counted twice.
import area from '@turf/area'
import { GRID_SIZE, cellArea, eachCell } from './grid.mjs'
import { nextYear } from './cliopatria.mjs'

const km2 = (geometry) => area({ type: 'Feature', properties: {}, geometry }) / 1e6
const prevYear = (y) => (y === 1 ? -1 : y - 1)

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
  return JSON.parse(out['out.json']).features[0]?.geometry ?? null
}

/** apply the documented patches; every one must match, and cover whole rows */
export async function applyPatches(rows, patches, homeOf, msRun) {
  const added = []
  // regions may name another row, so resolve them before anything changes
  const regions = patches.map((c) => {
    if (typeof c.region !== 'string') return c.region && { type: 'Polygon', coordinates: [c.region] }
    const at = c.region.lastIndexOf(' ')
    const [name, year] = [c.region.slice(0, at), Number(c.region.slice(at + 1))]
    const row = rows.find((r) => r.name === name && r.from <= year && r.to >= year)
    if (!row) throw new Error(`correction region not found: ${c.region}`)
    return row.geometry
  })
  const renames = []
  let filled = 0
  for (const [i, c] of patches.entries()) {
    const hit = rows.filter((r) => r.name === c.name && r.to >= c.from && r.from <= c.to)
    if (c.op === 'fill') {
      const like = rows.find((r) => r.name === c.name && r.from <= c.like && r.to >= c.like)
      if (hit.length || !like) throw new Error(`correction fills nothing: ${c.name} ${c.from}..${c.to}`)
      added.push({ ...like, from: c.from, to: c.to })
      filled++
      continue
    }
    if (!hit.length) throw new Error(`correction matches nothing: ${c.name} ${c.from}..${c.to}`)
    for (const r of hit) {
      if (r.from < c.from || r.to > c.to) throw new Error(`correction splits a row: ${c.name} ${r.from}..${r.to}`)
      if (c.op === 'rename') {
        renames.push([r, c.as])
        continue
      }
      const inside = await overlay(msRun, 'clip', r.geometry, [regions[i]])
      const outside = await overlay(msRun, 'erase', r.geometry, [regions[i]])
      if (!inside || !outside) throw new Error(`correction moves nothing or everything: ${c.name} ${r.from}`)
      r.geometry = outside
      r.km2 = km2(outside)
      added.push({ ...r, name: c.as, home: homeOf(c.as, r.from), geometry: inside, km2: km2(inside) })
    }
  }
  // renames last, so a swap does not undo itself
  for (const [r, name] of renames) {
    r.name = name
    r.home = homeOf(name, r.from)
  }
  rows.push(...added)
  return { filled, moved: added.length - filled, renamed: renames.length }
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
      if (geometry) fresh.push({ ...r, from, to, geometry, km2: on.length ? km2(geometry) : r.km2 })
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
