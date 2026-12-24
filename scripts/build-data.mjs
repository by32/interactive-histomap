#!/usr/bin/env node
// Data pipeline for the Interactive Histomap.
//
// Two independent sources, each doing what it is best at:
//   Cliopatria (CC BY 4.0) is the primary record of states: 508 dated maps from
//     3400 BC to 2024. It alone drives the ribbon and every area figure.
//   historical-basemaps (GPL-3.0) supplies the coastline, the named peoples and
//     cultures, everything before 3400 BC, and a second opinion on every state
//     area at the dates both sources cover.
//
// Emits into public/data:
//   timeline.json        change dates, families, streams, area of every state over time
//   entities.json        every state and people: names, colours, when they exist
//   polities.json        the 1,551 individual states, and which entity each belongs to
//   states/<from>.json   state borders, one file per era (format: scripts/data/eras.mjs)
//   peoples/<year>.json  peoples, cultures and basemap-only states (TopoJSON)
//   land.json            the coastline (TopoJSON)
//   disputes.json        both sources' figures at every shared date
//   places.json          time-tagged historical cities
//
// Usage: npm run build:data -- --src <historical-basemaps>/geojson --clio <cliopatria.geojson>
// Both inputs are pinned; see scripts/fetch-sources.sh.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mapshaper from 'mapshaper'
import area from '@turf/area'
import { basemapClassifier, key, norm, slug } from './data/names.mjs'
import { hashStr, shade } from './data/colors.mjs'
import { LAST_YEAR, loadCliopatria, nextYear } from './data/cliopatria.mjs'
import { applyPatches, removeDoubleClaims, worstDoubleClaim } from './data/repair.mjs'
import { eraBounds, packEra } from './data/eras.mjs'
import { GRID_SIZE, cellArea, eachCell } from './data/grid.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'public', 'data')
const args = process.argv.slice(2)
const argVal = (name, dflt) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt
}
const SRC = argVal('--src', null)
const CLIO = argVal('--clio', null)
if (!SRC || !fs.existsSync(SRC) || !CLIO || !fs.existsSync(CLIO)) {
  console.error('Usage: build-data.mjs --src <historical-basemaps/geojson> --clio <cliopatria.geojson>')
  process.exit(1)
}

/** historical-basemaps snapshots */
const YEARS = [
  -10000, -8000, -5000, -4000, -3000,
  -2000, -1500, -1000, -700, -500, -400, -323, -300, -200, -100, -1,
  100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1279, 1300,
  1400, 1492, 1500, 1530, 1600, 1650, 1700, 1715, 1783, 1800, 1815, 1880,
  1900, 1914, 1920, 1930, 1938, 1945, 1960, 1994, 2000, 2010,
]
const COAST_YEAR = 2010 // the snapshot whose coastline both sources are drawn on
const PEOPLES_SIMPLIFY = '10%'
const STATES_SIMPLIFY = '40%'
const ERA_ROWS = 1500
/** a state gets its own ribbon band once it holds this share of all state land */
const STREAM_SHARE = 0.015
const FILE_BUDGET_KB = 700
const TOTAL_BUDGET_MB = 10
/** two sources agree when their figures are within this ratio */
const AGREE_RATIO = 1.25
const LABEL_MIN_KM2 = 30_000

const started = Date.now()
const log = (msg) => console.log(`[${((Date.now() - started) / 1000).toFixed(0).padStart(3)}s] ${msg}`)
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(...p)))
const msRun = (cmd, inputs) =>
  new Promise((resolve, reject) =>
    mapshaper.applyCommands(cmd, inputs, (err, out) => (err ? reject(err) : resolve(out))),
  )
const failures = []

const curation = readJson(ROOT, 'scripts', 'curation.json')
const table = readJson(ROOT, 'scripts', 'cliopatria.json')
const { corrections, cliopatria: patches } = readJson(ROOT, 'scripts', 'corrections.json')
const gapNotes = readJson(ROOT, 'scripts', 'gaps.json')
for (const id of Object.keys(table.entities))
  if (!curation.entities[id]) throw new Error(`cliopatria.json names an unknown state: ${id}`)
for (const [id, e] of Object.entries(curation.entities))
  if (e.within && !curation.entities[e.within]) throw new Error(`${id} is within an unknown state: ${e.within}`)

// ---- historical-basemaps: correct, classify, clean, dissolve, measure ----
const classify = basemapClassifier(curation)
const basemap = new Map() // eid -> {id, label, kind, perYear: Map(year -> km²)}
const dissolvedByYear = new Map()
const redirects = {} // ids from old shared links -> today's id
for (const year of YEARS) {
  const raw = readJson(SRC, year < 0 ? `world_bc${-year}.geojson` : `world_${year}.geojson`)
  for (const c of corrections) {
    // a single signed year, 'all', or an inclusive from/to range of snapshots
    const applies =
      c.year === 'all' ||
      c.year === year ||
      (c.year == null && (c.from == null || year >= c.from) && (c.to == null || year <= c.to))
    if (!applies) continue
    for (let i = raw.features.length - 1; i >= 0; i--) {
      const f = raw.features[i]
      if (key(f.properties?.NAME) !== key(c.whereName)) continue
      if (c.drop) raw.features.splice(i, 1)
      else Object.assign(f.properties, c.set)
    }
  }
  const features = []
  for (const f of raw.features) {
    if (!f.geometry) continue
    const { eid, nm, kind, legacy } = classify(f.properties ?? {}, year, f.geometry)
    if (legacy && legacy !== eid) redirects[legacy] = eid
    features.push({ type: 'Feature', properties: { eid, nm, kind }, geometry: f.geometry })
  }
  const out = await msRun('-i in.json -clean -dissolve2 eid copy-fields=nm,kind -o out.json format=geojson', {
    'in.json': JSON.stringify({ type: 'FeatureCollection', features }),
  })
  const dissolved = JSON.parse(out['out.json'])
  for (const f of dissolved.features) {
    const { eid, nm, kind } = f.properties
    f.properties.km2 = area(f) / 1e6
    const rec = basemap.get(eid) ?? { id: eid, label: nm, kind, perYear: new Map() }
    basemap.set(eid, rec)
    rec.perYear.set(year, (rec.perYear.get(year) ?? 0) + f.properties.km2)
  }
  dissolvedByYear.set(year, dissolved)
}
log(`historical-basemaps: ${YEARS.length} snapshots, ${basemap.size} names`)

// ---- Cliopatria: assign, repair, measure ---------------------------------
const clio = loadCliopatria(CLIO, table)
const { dates, homeOf } = clio
log(`Cliopatria: ${clio.rows.length} rows, ${dates.length} dates; ${clio.skipped} union rows set aside`)
const patched = await applyPatches(clio.rows, patches, homeOf, msRun)
const single = await removeDoubleClaims(clio.rows, dates, msRun)
const rows = single.rows.filter((r) => r.km2 > 0)
log(`repairs: ${patched.renamed} rows relabelled, ${patched.moved} parts reassigned, ${single.trimmed} rows trimmed where two states overlapped`)
const doubled = worstDoubleClaim(rows, dates)
log(`land still held twice, at worst: ${Math.round(doubled.km2)} km² (${doubled.year})`)

// every polity gets an entity: a curated state, or itself in its family's colour
const polities = new Map() // name + home -> polity
for (const r of rows) {
  const label = table.labels[r.name] ?? r.name
  const own = r.home.startsWith('=')
  r.eid = own ? 'x-' + slug(label) : r.home
  const k = `${r.name}|${r.eid}`
  let p = polities.get(k)
  if (!p) {
    p = { name: r.name, label, eid: r.eid, family: own ? r.home.slice(1) || null : null, wiki: r.wiki, part: r.part, spans: [], peak: 0 }
    polities.set(k, p)
  }
  p.spans.push([r.from, r.to])
  p.peak = Math.max(p.peak, r.km2)
  p.part ??= r.part
  r.polity = p
}
/** merge touching [from, to] year spans */
const mergeSpans = (spans) => {
  const out = []
  for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1]
    if (last && a <= nextYear(last[1])) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}
for (const p of polities.values()) p.spans = mergeSpans(p.spans)
const polityList = [...polities.values()].sort((a, b) => a.spans[0][0] - b.spans[0][0] || a.name.localeCompare(b.name))
polityList.forEach((p, i) => (p.index = i))

const dateIndex = new Map(dates.map((d, i) => [d, i]))
/** [first, last] date index a row is in force for */
const range = (r) => [dateIndex.get(r.from), (dateIndex.get(nextYear(r.to)) ?? dates.length) - 1]
const states = new Map() // eid -> {id, km2: Float64Array per date}
const stateArea = new Float64Array(dates.length)
for (const r of rows) {
  const [a, b] = range(r)
  if (a === undefined || b < a) throw new Error(`row with no dates: ${r.name} ${r.from}..${r.to}`)
  const s = states.get(r.eid) ?? { id: r.eid, km2: new Float64Array(dates.length), members: new Set() }
  states.set(r.eid, s)
  s.members.add(r.polity)
  for (let d = a; d <= b; d++) {
    s.km2[d] += r.km2
    stateArea[d] += r.km2
  }
}
for (const s of states.values()) {
  s.spans = mergeSpans([...s.members].flatMap((p) => p.spans.map((x) => [...x])))
  s.peak = Math.max(...s.km2)
  s.peakYear = dates[s.km2.indexOf(s.peak)]
  s.share = Math.max(...s.km2.map((v, d) => v / stateArea[d]))
  s.first = s.spans[0][0]
  const only = [...s.members][0]
  s.family = curation.entities[s.id]?.family ?? only.family
  s.label = curation.entities[s.id]?.label ?? only.label
}
log(`${polityList.length} polities in ${states.size} states`)

// ---- the two sources side by side ----------------------------------------
const land = new Uint8Array(GRID_SIZE)
for (const f of dissolvedByYear.get(COAST_YEAR).features) eachCell(f.geometry, (c) => (land[c] = 1))
const checks = [] // [year, eid, cliopatria km², basemap km²]
const elsewhere = new Map() // basemap-only eid -> [[year, holder, share]]
const visible = new Map() // year -> eids drawn from historical-basemaps alone
for (const year of YEARS) {
  const active = rows.filter((r) => r.from <= year && r.to >= year)
  const holders = [...new Set(active.map((r) => r.eid))]
  const holderIndex = new Map(holders.map((id, i) => [id, i + 1]))
  const owner = new Uint16Array(GRID_SIZE)
  for (const r of active) eachCell(r.geometry, (c) => (owner[c] = holderIndex.get(r.eid)))
  const primary = new Map()
  for (const r of active) primary.set(r.eid, (primary.get(r.eid) ?? 0) + r.km2)
  const second = new Map()
  const drawn = new Set()
  for (const f of dissolvedByYear.get(year).features) {
    const { eid, kind, km2 } = f.properties
    if (kind !== 's' || eid === '_minor') continue
    // colonies the primary source counts inside their empire are compared as part of it
    const parent = curation.entities[eid]?.within
    const as = !primary.has(eid) && parent && primary.has(parent) ? parent : eid
    second.set(as, (second.get(as) ?? 0) + km2)
    if (primary.has(eid)) continue
    const held = new Map()
    let cells = 0
    eachCell(f.geometry, (c, row) => {
      cells += cellArea[row]
      held.set(owner[c], (held.get(owner[c]) ?? 0) + cellArea[row])
    })
    const vacant = cells ? (held.get(0) ?? 0) / cells : 1
    if (vacant >= 0.5) drawn.add(eid)
    const top = [...held].filter(([h]) => h).sort((a, b) => b[1] - a[1])[0]
    if (top && top[1] / cells >= 0.5) {
      const list = elsewhere.get(eid) ?? []
      elsewhere.set(eid, list)
      list.push([year, holders[top[0] - 1]])
    }
  }
  visible.set(year, drawn)
  if (primary.size)
    for (const eid of new Set([...primary.keys(), ...second.keys()]))
      checks.push([year, eid, Math.round(primary.get(eid) ?? 0), Math.round(second.get(eid) ?? 0)])
}
log(`cross-checked ${checks.length} area figures`)
if (args.includes('--debug'))
  fs.writeFileSync(argVal('--debug', 'debug.json'), JSON.stringify({ dates, stateArea: [...stateArea], checks, elsewhere: [...elsewhere], states: [...states.values()].map((s) => ({ ...s, km2: [...s.km2], members: [...s.members].map((p) => p.name) })), basemap: [...basemap.values()].filter((b) => b.kind === 's').map((b) => ({ id: b.id, n: b.label, y: [...b.perYear] })) }))
