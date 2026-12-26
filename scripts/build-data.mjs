#!/usr/bin/env node
// Data pipeline for the Interactive Histomap.
//
// Two independent sources, each doing what it is best at:
//   Cliopatria (CC BY 4.0) is the primary record of states: 508 dated maps from
//     3400 BC to 2024. It alone drives the ribbon and every area figure.
//   historical-basemaps (GPL-3.0) supplies the named peoples and cultures,
//     everything before 3400 BC, and a second opinion on every state area at
//     the dates both sources cover.
// Both are drawn on Natural Earth's coastline (public domain).
//
// Emits into public/data:
//   timeline.json        change dates, families, streams, area of every state over time
//   entities.json        every state and people: names, colours, when they exist
//   polities.json        the 1,551 individual states, and which entity each belongs to
//   states/<from>.json   state borders, one file per era (format: scripts/data/eras.mjs)
//   peoples/<year>.json  peoples, cultures and basemap-only states (same format)
//   land.json            the coastline and the larger lakes (same format)
//   land-fine.json       the same in more detail, for a closer look
//   rivers.json          the larger rivers, with the years each stretch ran where it does today
//   disputes.json        both sources' figures at every shared date, and our rulings
//   cities.json          time-tagged historical cities
//
// Usage: npm run build:data -- --src <historical-basemaps>/geojson --clio <cliopatria.geojson> --ne <natural-earth>
// All inputs are pinned; see scripts/fetch-sources.sh.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import mapshaper from 'mapshaper'
import area from '@turf/area'
import { feature as unpackTopo } from 'topojson-client'
import { buildCoast, inside as covers } from './data/coast.mjs'
import { buildRivers } from './data/rivers.mjs'
import { basemapClassifier, correctNames, earlyNameProblems, key, slug } from './data/names.mjs'
import { hashStr, shade } from './data/colors.mjs'
import { LAST_YEAR, loadCliopatria, nextYear, prevYear } from './data/cliopatria.mjs'
import { applyPatches, removeDoubleClaims, worstDoubleClaim } from './data/repair.mjs'
import { eraBounds, packEra } from './data/eras.mjs'
import { groundFrom, kmBetween, kmToPiece } from './data/shore.mjs'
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
const NE_DIR = argVal('--ne', null)
if (![SRC, CLIO, NE_DIR].every((given) => given && fs.existsSync(given))) {
  console.error('Usage: build-data.mjs --src <historical-basemaps/geojson> --clio <cliopatria.geojson> --ne <natural-earth folder>')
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
/** a map is shown for the years nearest to it: the first of them */
const shownFrom = (year) => {
  const i = YEARS.indexOf(year)
  return i ? Math.floor((YEARS[i - 1] + year) / 2) + 1 : year
}
const PEOPLES_SIMPLIFY = '40%'
const ERA_ROWS = 1500
/** a state gets its own ribbon band once it holds this share of all state land */
const STREAM_SHARE = 0.015
const FILE_BUDGET_KB = 700
const TOTAL_BUDGET_MB = 10
/** two sources agree when their figures are within this ratio */
const AGREE_RATIO = 1.25
/** a conflict wider than this, on a state larger than this, has to be explained */
const RULING_RATIO = 2
const RULING_KM2 = 500_000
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
const { names: renames, corrections, cliopatria: patches, undrawn } = readJson(ROOT, 'scripts', 'corrections.json')
const gapNotes = readJson(ROOT, 'scripts', 'gaps.json')
for (const id of Object.keys(table.entities))
  if (!curation.entities[id]) throw new Error(`cliopatria.json names an unknown state: ${id}`)
for (const [id, e] of Object.entries(curation.entities))
  if (e.within && !curation.entities[e.within]) throw new Error(`${id} is within an unknown state: ${e.within}`)

// ---- historical-basemaps: correct, classify, clean, dissolve, measure ----
const classify = basemapClassifier(curation)
const basemap = new Map() // eid -> {id, label, kind, perYear: Map(year -> km²)}
const dissolvedByYear = new Map()
const redirects = {} // ids from old shared links -> today's id, or [[from year, id], …] if it changes
const matched = new Set() // corrections that found something to correct
const renamed = new Set() // and corrected names, each by its entry
const promised = [] // {year, entry, eid, geometry} of every corrected shape: ERRATA.md says it is drawn
const corrected = new Set() // ids whose last redirect leads to a corrected name
const moved = {} // ids that corrected shapes had before -> [[year, today's id], …]
const said = new Map() // basemap state -> its names in the source -> {km2, year} of the largest
const saidIn = new Map() // year|basemap state -> its names in the source on that map
for (const year of YEARS) {
  const raw = readJson(SRC, year < 0 ? `world_bc${-year}.geojson` : `world_${year}.geojson`)
  raw.features = correctNames(raw.features, renames, year, renamed)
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
      matched.add(c)
      if (c.drop) raw.features.splice(i, 1)
      else Object.assign(f.properties, c.set)
    }
  }
  const features = []
  const changed = [] // {id: what a corrected shape was called, eid, km2}
  for (const f of raw.features) {
    if (!f.geometry) continue
    const { eid, nm, kind, legacy, said: name } = classify(f.properties ?? {}, year, f.geometry, f.kind)
    // land without a name is only needed for the coastline, and would hide the named shapes it overlaps
    if (kind === 'u') continue
    if (f.was) {
      promised.push({ year, entry: f.entry, eid, geometry: f.geometry })
      const was = classify(f.was, year, f.geometry)
      for (const id of new Set([was.eid, was.legacy])) if (id && id !== eid) changed.push({ id, eid, km2: area(f) })
    }
    if (legacy) {
      const to = (redirects[legacy] ??= [])
      // back from a corrected name as soon as this map is shown, as on the way to it
      if (to.at(-1)?.[1] !== eid) to.push([corrected.delete(legacy) ? shownFrom(year) : year, eid])
      const names = said.get(eid) ?? new Map()
      said.set(eid, names)
      saidIn.set(`${year}|${eid}`, [...(saidIn.get(`${year}|${eid}`) ?? []), name])
      const km2 = area(f) / 1e6
      if (km2 > (names.get(name)?.km2 ?? 0)) names.set(name, { km2, year })
    }
    features.push({ type: 'Feature', properties: { eid, nm, kind }, geometry: f.geometry })
  }
  // a link to a name the map no longer uses opens the largest piece of what it stood for
  for (const [id, pieces] of Map.groupBy(changed, (c) => c.id)) {
    const [{ eid }] = pieces.sort((a, b) => b.km2 - a.km2)
    const to = id.startsWith('x-') ? (redirects[id] ??= []) : (moved[id] ??= [])
    if (to.at(-1)?.[0] === year || to.at(-1)?.[1] === eid) continue
    to.push([shownFrom(year), eid])
    corrected.add(id)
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
for (const [i, c] of renames.entries())
  for (const name of [c.whereName].flat()) if (!renamed.has(`${i}|${key(name)}`)) failures.push(`corrections.json: nothing is called "${name}" in ${c.from}..${c.to}`)
for (const c of corrections) if (!matched.has(c)) failures.push(`corrections.json: nothing is called "${c.whereName}" in ${c.year ?? `${c.from}..${c.to}`}`)
log(`historical-basemaps: ${YEARS.length} snapshots, ${basemap.size} names`)

// ---- Cliopatria: assign, repair, measure ---------------------------------
const clio = loadCliopatria(CLIO, table)
const { dates, homeOf } = clio
log(`Cliopatria: ${clio.rows.length} rows, ${dates.length} dates; ${clio.skipped} union rows set aside`)
const patched = await applyPatches(clio.rows, patches, homeOf, msRun)
const single = await removeDoubleClaims(clio.rows, dates, msRun)
const rows = single.rows.filter((r) => r.km2 > 0)
log(`repairs: ${patched.renamed} rows relabelled, ${patched.moved} parts reassigned, ${patched.filled} gap filled, ${single.trimmed} rows trimmed where two states overlapped`)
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
    p = { name: r.name, label, eid: r.eid, family: own ? r.home.slice(1) || null : null, wiki: [], part: r.part, spans: [], peak: 0 }
    polities.set(k, p)
  }
  p.spans.push([r.from, r.to])
  if (r.wiki) p.wiki.push([r.from, r.wiki])
  if (r.km2 > p.peak) Object.assign(p, { peak: r.km2, peakYear: r.from })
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
/** [[from year, value], …] in order, without repeats */
const changes = (byYear) => byYear.sort((a, b) => a[0] - b[0]).filter(([, v], i, all) => v !== all[i - 1]?.[1])
/** one value, or [[from year, value], …] when it changes over time */
const oneOrMore = (byYear) => (byYear?.length > 1 ? byYear : byYear?.[0]?.[1])
for (const p of polities.values()) {
  p.spans = mergeSpans(p.spans)
  p.wiki = oneOrMore(changes(p.wiki))
}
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
/** who holds most of a shape's land, on a grid of owners (0 = nobody) */
const topHolder = (geometry, owner, names) => {
  const held = new Map()
  let cells = 0
  eachCell(geometry, (c, row) => {
    cells += cellArea[row]
    held.set(owner[c], (held.get(owner[c]) ?? 0) + cellArea[row])
  })
  if (!cells) return { vacant: 1, holder: null }
  const [top, km2] = [...held].filter(([h]) => h).sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  return { vacant: (held.get(0) ?? 0) / cells, holder: km2 / cells >= 0.4 ? names[top - 1] : null }
}
const checks = [] // {year, id, a: Cliopatria km², b: basemap km², holder: who has the land in the other source}
const visible = new Map() // year -> states drawn from historical-basemaps alone
const covered = new Map() // basemap state -> [[from year, Cliopatria state that holds its land], …]
const inside = {} // state -> the shared years in which its figure is compared as part of its empire's
for (const year of YEARS) {
  const active = rows.filter((r) => r.from <= year && r.to >= year)
  const basemapStates = dissolvedByYear.get(year).features.filter((f) => f.properties.kind === 's' && f.properties.eid !== '_minor')
  const paint = (list, idOf) => {
    const names = [...new Set(list.map(idOf))]
    const index = new Map(names.map((id, i) => [id, i + 1]))
    const owner = new Uint16Array(GRID_SIZE)
    for (const x of list) eachCell(x.geometry, (c) => (owner[c] = index.get(idOf(x))))
    return [owner, names]
  }
  const primaryGrid = paint(active, (r) => r.eid)
  const secondGrid = paint(basemapStates, (f) => f.properties.eid)
  const primary = new Map()
  for (const r of active) primary.set(r.eid, (primary.get(r.eid) ?? 0) + r.km2)
  // colonies one source draws apart and the other counts inside their empire are
  // compared as part of it
  const second = new Map()
  const drawn = new Set()
  const holders = new Map()
  for (const f of basemapStates) {
    const { eid, km2 } = f.properties
    let as = eid
    while (!primary.has(as) && curation.entities[as]?.within) as = curation.entities[as].within
    if (!primary.has(as)) as = eid
    second.set(as, (second.get(as) ?? 0) + km2)
    if (primary.has(eid)) continue
    const { vacant, holder } = topHolder(f.geometry, ...primaryGrid)
    if (vacant >= 0.5) drawn.add(eid)
    holders.set(eid, holder)
    if (holder) {
      const seen = covered.get(eid) ?? []
      covered.set(eid, seen)
      if (seen.at(-1)?.[1] !== holder) seen.push([year, holder])
      if (as !== eid) (inside[eid] ??= []).push(year)
    }
  }
  visible.set(year, drawn)
  if (!primary.size) continue
  for (const id of new Set([...primary.keys(), ...second.keys()])) {
    const a = Math.round(primary.get(id) ?? 0)
    const b = Math.round(second.get(id) ?? 0)
    let holder = holders.get(id) ?? null
    if (!b && a) {
      const mine = active.filter((r) => r.eid === id).sort((x, y) => y.km2 - x.km2)[0]
      holder = topHolder(mine.geometry, ...secondGrid).holder
    }
    checks.push({ year, id, a, b, holder: a && b ? null : holder })
  }
}
// a state whose land is split among several is drawn too, or nothing would show it
for (const b of basemap.values()) {
  if (b.kind !== 's' || b.id === '_minor' || states.has(b.id) || covered.has(b.id) || curation.entities[b.id]?.within) continue
  const years = [...b.perYear.keys()]
  if (!years.some((y) => visible.get(y).has(b.id))) for (const y of years) visible.get(y).add(b.id)
}
log(`cross-checked ${checks.length} area figures`)

// ---- which states get a ribbon band, in what order and colour ------------
const familyOrder = new Map(curation.families.map((f) => [f.id, f.order]))
const force = new Set(curation.forceStreams)
const byStart = (a, b) => a.first - b.first || a.id.localeCompare(b.id)
const curated = [...states.values()].filter((s) => curation.entities[s.id])
const streams = curated
  .filter((s) => force.has(s.id) || s.share >= STREAM_SHARE)
  .sort((a, b) => familyOrder.get(a.family) - familyOrder.get(b.family) || byStart(a, b))
for (const s of states.values())
  if (!curation.entities[s.id] && s.share >= STREAM_SHARE)
    failures.push(`${s.label} reaches ${(s.share * 100).toFixed(1)}% of state land: give it an entry in curation.json`)

// curated states take a shade ladder within their family
const colors = new Map()
for (const fam of curation.families) {
  const ids = Object.keys(curation.entities).filter((id) => curation.entities[id].family === fam.id)
  const start = (id) => curation.entities[id].shadeFrom ?? states.get(id)?.first ?? Math.min(...(basemap.get(id)?.perYear.keys() ?? [Infinity]))
  ids.sort((a, b) => start(a) - start(b) || a.localeCompare(b)).forEach((id, i) => colors.set(id, shade(fam.color, i + (curation.firstShade[fam.id] ?? 0))))
}
const familyColor = new Map(curation.families.map((f) => [f.id, f.color]))
const pick = (list, id) => list[hashStr(id) % list.length]
const colorOf = (id, kind, family) =>
  colors.get(id) ??
  (kind === 'c' ? pick(curation.cultureTones, id)
  : family ? shade(familyColor.get(family), 3 + (hashStr(id) % 6))
  : pick(curation.neutrals, id))

// ---- gaps: a band that stops and starts again must say why ---------------
const rowsOf = Map.groupBy(rows, (r) => r.eid)
/** the land `s` held at its largest within a century of `year`, looking one way in time, or at the nearest date it is recorded */
const homeland = (s, year, step) => {
  const held = dates.flatMap((d, i) => (s.km2[i] && (step < 0 ? d < year : d >= year) ? [i] : []))
  const century = held.filter((i) => Math.abs(dates[i] - year) <= 100)
  const near = century.length ? century : held.slice(step < 0 ? -1 : 0, step < 0 ? undefined : 1)
  const best = dates[near.sort((a, b) => s.km2[b] - s.km2[a] || Math.abs(dates[a] - year) - Math.abs(dates[b] - year))[0]]
  const cells = new Set()
  for (const r of rowsOf.get(s.id)) if (r.from <= best && r.to >= best) eachCell(r.geometry, (c) => cells.add(c))
  return cells
}
/** the last year each date stands for */
const LAST_OF = new Map(dates.map((d, i) => [d, i + 1 < dates.length ? prevYear(dates[i + 1]) : LAST_YEAR]))
const measure = (cells) => cells.values().reduce((sum, c) => sum + cellArea[Math.floor(c / 3600)], 0)
const gapsOf = (s) =>
  s.spans.slice(1).map(([resume], i) => {
    const from = nextYear(s.spans[i][1])
    const to = prevYear(resume)
    // its own land is what it held both before and after, unless it came back
    // elsewhere or only as a sliver
    const [before, after] = [homeland(s, from, -1), homeland(s, resume, 1)]
    const both = before.intersection(after)
    const enough = Math.max(Math.min(measure(before), measure(after)) / 4, measure(before) / 20)
    const land = measure(both) >= enough ? both : before
    if (!land.size) failures.push(`${s.id} ${from}..${to}: no land to look for its holder on`)
    const note = gapNotes.gaps[s.id]?.find((g) => g.from === from && g.to === to)
    return { from, to, land: Int32Array.from(land), total: measure(land), held: [], note: note?.why ?? null }
  })
const streamGaps = new Map()
for (const s of streams) if (s.spans.length > 1) streamGaps.set(s.id, gapsOf(s))
// the same question for a state only the second source draws apart from its
// empire: its land is what it held on the nearest date it is recorded
const counted = new Map() // state -> the times it is not recorded, and who held its land
{
  const shared = YEARS.filter((y) => y >= dates[0])
  const nearest = (list, year) => list.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a))
  for (const [id, years] of Object.entries(inside)) {
    const spans = states.get(id)?.spans
    const lands = new Map()
    const landOf = (year) => {
      const at = spans ? nearest(spans.flat(), year) : nearest(years, year)
      if (!lands.has(at)) {
        const cells = new Set()
        const shapes = spans
          ? rowsOf.get(id).filter((r) => r.from <= at && r.to >= at)
          : dissolvedByYear.get(at).features.filter((f) => f.properties.eid === id)
        for (const { geometry } of shapes) eachCell(geometry, (c) => cells.add(c))
        lands.set(at, { land: Int32Array.from(cells), total: measure(cells) })
      }
      return lands.get(at)
    }
    const list = []
    for (const d of dates) {
      if (spans?.some(([a, b]) => a <= d && d <= b)) continue
      // once drawn, it stays so until its own record begins
      const soon = d >= years[0] && spans && d < spans[0][0]
      if (!soon && !years.includes(nearest(shared, d))) continue
      const own = landOf(d)
      const last = list.at(-1)
      if (last?.land === own.land && nextYear(last.to) === d) last.to = LAST_OF.get(d)
      else list.push({ from: d, to: LAST_OF.get(d), held: [], exact: true, ...own })
    }
    counted.set(id, list)
  }
}
// who held most of that land on each date: a state, 'divided' among several, or 'none'
{
  const ids = [...states.keys()]
  const number = new Map(ids.map((id, i) => [id, i + 1]))
  const all = [...streamGaps.values(), ...counted.values()].flat()
  for (const d of dates) {
    const open = all.filter((g) => g.from <= d && d <= g.to)
    if (!open.length) continue
    const owner = new Uint16Array(GRID_SIZE)
    for (const r of rows) if (r.from <= d && r.to >= d) eachCell(r.geometry, (c) => (owner[c] = number.get(r.eid)))
    for (const g of open) {
      const km2 = new Float64Array(ids.length + 1)
      for (const c of g.land) km2[owner[c]] += cellArea[Math.floor(c / 3600)]
      const nobody = km2[0]
      km2[0] = 0
      const most = Math.max(...km2)
      const by = most > g.total / 2 ? ids[km2.indexOf(most) - 1] : nobody < g.total / 2 ? 'divided' : 'none'
      const partly = g.exact && most < g.total * 0.9
      const last = g.held.at(-1)
      if (last?.[1] !== by || !last[2] !== !partly) g.held.push(partly ? [d, by, 1] : [d, by])
    }
  }
}
for (const [id, gaps] of streamGaps)
  for (const g of gaps)
    if (!g.note && g.held.every(([, by]) => by === 'none')) failures.push(`${id} vanishes ${g.from}..${g.to}: explain it in gaps.json`)
for (const [id, list] of Object.entries(gapNotes.gaps))
  for (const g of list)
    if (!streamGaps.get(id)?.some((x) => x.from === g.from && x.to === g.to)) failures.push(`gaps.json: ${id} ${g.from}..${g.to} is not a gap`)

// ---- geometry ------------------------------------------------------------
// the coast and the rivers first: nothing is deleted before every input has been read
const pinned = new Map([...fs.readFileSync(path.join(ROOT, 'scripts', 'fetch-sources.sh'), 'utf8').matchAll(/^([0-9a-f]{64}) (ne_\S+)$/gm)].map(([, sum, file]) => [file, sum]))
const naturalEarth = (name) => {
  const file = `ne_${name}.geojson`
  const bytes = fs.readFileSync(path.join(NE_DIR, file))
  if (createHash('sha256').update(bytes).digest('hex') !== pinned.get(file)) throw new Error(`${file} is not the pinned one: run scripts/fetch-sources.sh`)
  return JSON.parse(bytes)
}
const lakeRules = readJson(ROOT, 'scripts', 'lakes.json')
const coast = await buildCoast(
  { land50: naturalEarth('50m_land'), land10: naturalEarth('10m_land'), lakes10: naturalEarth('10m_lakes'), historic: naturalEarth('10m_lakes_historic') },
  lakeRules,
  msRun,
)
const rivers = await buildRivers(naturalEarth('10m_rivers_lake_centerlines'), readJson(ROOT, 'scripts', 'rivers.json').rivers, msRun)
const groundAt = groundFrom(coast.land, coast.changed, lakeRules.leftOpen.map(({ at }) => at))
for (const dir of ['years', 'states', 'peoples']) fs.rmSync(path.join(OUT, dir), { recursive: true, force: true })
const written = []
const write = (name, data) => {
  const file = path.join(OUT, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const text = typeof data === 'string' || data instanceof Uint8Array ? data : JSON.stringify(data)
  fs.writeFileSync(file, text)
  written.push([name, fs.statSync(file).size])
}
const feature = (properties, geometry) => ({ type: 'Feature', properties, geometry })
const roundPoint = (p) => (p ? p.map((v) => Math.round(v * 100) / 100) : [null, null])
const asJson = (features) => JSON.stringify({ type: 'FeatureCollection', features })

write('land.json', coast.wide)
write('land-fine.json', coast.fine)
write('rivers.json', rivers)
log(`coastline: ${coast.lakes} lakes, ${coast.islands} islands added to the wide view`)

// every row as it was published: it is the 0.01° grid that joins their borders
const drawn = rows.map((r) => r.geometry)
const partsOf = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
const km2Of = (coordinates) => area({ type: 'Polygon', coordinates }) / 1e6
const middleOf = ([ring]) => [0, 1].map((k) => (Math.min(...ring.map((p) => p[k])) + Math.max(...ring.map((p) => p[k]))) / 2)
/** the pieces up to a size that lie farther than `km` from all the large ones */
const scraps = (parts, { upTo, km }) => {
  const large = parts.filter((p) => km2Of(p) > 10_000).map(([ring]) => ring)
  const far = (at) => large.every((ring) => ring.every((b, i) => !i || kmToPiece(at, ring[i - 1], b) > km))
  return parts.filter((p) => km2Of(p) <= upTo && far(middleOf(p)))
}
for (const { name, at, scattered, from, to } of undrawn) {
  const own = rows.flatMap((r, i) => (r.name === name && r.to >= from && r.from <= to ? [i] : []))
  const first = scattered && own.length ? scraps(partsOf(drawn[own[0]]), scattered) : []
  if (scattered && first.length !== scattered.pieces) failures.push(`corrections.json: ${name} has ${first.length} scattered pieces in ${from}, not ${scattered.pieces}`)
  const isOne = (piece) => (scattered ? km2Of(piece) <= scattered.upTo && first.some((f) => kmBetween(middleOf(f), middleOf(piece)) < 5) : covers(at, piece))
  let found = 0
  for (const i of own) {
    const r = rows[i]
    if (r.from < from || r.to > to) failures.push(`corrections.json: leaving a piece of ${name} off the map splits its row of ${r.from}..${r.to}`)
    const left = partsOf(drawn[i]).filter((piece) => {
      if (!isOne(piece)) return true
      if (km2Of(piece) > 1000) failures.push(`corrections.json: ${middleOf(piece)} is no small piece of ${name} in ${r.from}`)
      found++
      return false
    })
    drawn[i] = { type: 'MultiPolygon', coordinates: left }
  }
  if (!found) failures.push(`corrections.json: ${name} has nothing to leave off the map in ${from}..${to}`)
}
const borders = await msRun('-i in.json -o out.json format=topojson no-quantization', {
  'in.json': asJson(rows.map((r, i) => feature({ i, a: r.from, b: r.to }, drawn[i]))),
})
const anchors = await msRun('-i in.json -points inner -o out.json format=geojson', {
  'in.json': asJson(rows.flatMap((r, i) => (r.km2 >= LABEL_MIN_KM2 ? [feature({ i }, r.geometry)] : []))),
})
const labelAt = new Map(JSON.parse(anchors['out.json']).features.map((f) => [f.properties.i, f.geometry?.coordinates]))
log('borders joined, label points placed')
const eras = await Promise.all(
  eraBounds(rows, dates, ERA_ROWS, coast.changed.filter((l) => l.open).map((l) => l.from)).map(async ([a, b]) => {
    const from = dates[a]
    const to = b + 1 < dates.length ? dates[b + 1] : LAST_YEAR + 1 // exclusive
    const out = await msRun(`-i t.json -filter 'b >= ${from} && a < ${to}' -o out.json format=topojson no-quantization`, {
      't.json': borders['out.json'],
    })
    const packed = packEra(JSON.parse(out['out.json']), (i) => {
      const r = rows[i]
      return [r.polity.index, r.from, r.to, Math.round(r.km2), ...roundPoint(labelAt.get(i))]
    }, { sea: { groundAt, rowOf: (i) => ({ who: rows[i].polity.index, from: rows[i].from, to: rows[i].to }) } })
    return { from, to: to === LAST_YEAR + 1 ? LAST_YEAR : prevYear(dates[b + 1]), packed }
  }),
)
for (const era of eras) write(`states/${era.from}.json`, era.packed)
log(`${eras.length} eras of state borders`)

await Promise.all(
  YEARS.map(async (year) => {
    const shown = dissolvedByYear.get(year).features.filter(
      ({ properties: { eid, kind } }) => kind === 'c' || (kind === 's' && visible.get(year).has(eid)),
    )
    // one piece at a time, so that the smaller islands of a shape are kept as well
    const out = await msRun(
      `-i in.json -rename-layers world -explode -simplify ${PEOPLES_SIMPLIFY} weighted keep-shapes -dissolve2 i -clean -points inner + name=labels -o world.json format=topojson no-quantization target=world -o labels.json format=geojson target=labels`,
      { 'in.json': asJson(shown.map((f, i) => feature({ i }, f.geometry))) },
    )
    const world = JSON.parse(out['world.json'])
    // ERRATA.md says what each corrected shape is shown as, so it has to be there in the end
    const mine = promised.filter((p) => p.year === year)
    const owner = new Uint16Array(GRID_SIZE)
    const ids = [...new Set(mine.map((p) => p.eid))]
    for (const f of unpackTopo(world, world.objects.world).features) {
      const { eid } = shown[f.properties.i].properties
      if (ids.includes(eid)) eachCell(f.geometry, (c) => (owner[c] = ids.indexOf(eid) + 1))
    }
    for (const { entry, eid, geometry } of mine) {
      let [whole, drawn] = [0, 0]
      eachCell(geometry, (c, row) => {
        whole += cellArea[row]
        if (owner[c] === ids.indexOf(eid) + 1) drawn += cellArea[row]
      })
      const { whereName, note } = renames[entry]
      // a state is left to the primary source where that draws the land; the note says so
      const left = basemap.get(eid)?.kind !== 'c' && !visible.get(year).has(eid) && note.includes('Cliopatria')
      if (drawn < whole / 10 && !left) failures.push(`corrections.json: "${[whereName].flat().join(', ')}" is not on the map of ${year} as ${eid}`)
    }
    const at = new Map(JSON.parse(out['labels.json']).features.map((f) => [f.properties.i, f.geometry?.coordinates]))
    write(`peoples/${year}.json`, packEra(JSON.parse(out['world.json']), (i) => {
      const { eid, km2 } = shown[i].properties
      return [eid, Math.round(km2), ...roundPoint(km2 >= LABEL_MIN_KM2 ? at.get(i) : null)]
    }, { sea: { groundAt, rowOf: (i) => ({ who: shown[i].properties.eid, from: year, to: year }) } }))
  }),
)
log(`${YEARS.length} maps of peoples and cultures`)

// ---- tables --------------------------------------------------------------
/** run-length pairs over the date list: [first, last, km², …] for non-zero runs */
const runs = (values) => {
  const out = []
  for (let i = 0; i < values.length; i++) {
    const v = Math.round(values[i])
    if (!v) continue
    const n = out.length
    if (n && out[n - 1] === v && out[n - 2] === i - 1) out[n - 2] = i
    else out.push(i, i, v)
  }
  return out
}
const streamIds = new Set(streams.map((s) => s.id))
const other = new Float64Array(dates.length)
for (const s of states.values()) if (!streamIds.has(s.id)) s.km2.forEach((v, d) => (other[d] += v))
const byId = [...states.values()].sort((a, b) => a.id.localeCompare(b.id))

// old shared links: names the basemap spelled out that now live inside a state
for (const [id, to] of Object.entries(moved)) if (!states.has(id) && !basemap.has(id)) redirects[id] = to
Object.assign(redirects, { 'z-bahamas': [[0, 'caribbean']], 'egypt-khedivate': [[0, 'egypt']], 'x-m-ori': [[0, 'z-maori']], 'x-quebec': [[1783, 'british-americas']], 'norte-chico': [[-10000, 'z-early-fishers-foragers-and-farmers'], [-4499, 'z-norte-chico']], 'karluk': [[700, 'z-karluks'], [900, 'karluk']], 'z-seminole': [[0, 'z-calusa']] })
for (const [from, to] of Object.entries(redirects)) {
  // the years in which a name stands for itself count too, or a neighbour's would be used
  const known = to.filter(([, id]) => states.has(id) || basemap.has(id))
  if (states.has(from) || known.every(([, id]) => id === from)) delete redirects[from]
  else redirects[from] = oneOrMore(known)
}
// two states share this name; the live site gave both the modern one's id
redirects['congo-brazzaville'] = [[1492, 'kongo'], [1945, 'congo-brazzaville']]
redirects['benin-oyo'] = [[dates[0], 'benin-oyo'], [1961, 'x-benin']]
// and these stood for a neighbour, or for the state before or after, at one of its dates
for (const [id, other, from, to] of [
  ['ussr', 'russia-revolution', 1920, 1922],
  ['qing', 'china-republic', 1914, 1915],
  ['persia-later', 'iran-modern', 1930, 1931],
  ['macedon', 'x-north-macedonia', 1992, null],
  ['rouran', 'avars', 600, 806],
  ['algeria-modern', 'tunisia', 1956, 1961],
  ['saudi', 'x-hejaz', 600, 601],
]) {
  if (!states.has(id) || !(states.has(other) || basemap.has(other))) failures.push(`redirect to or from an unknown state: ${id} -> ${other}`)
  redirects[id] = [[dates[0], id], [from, other], ...(to ? [[to, id]] : [])]
}

write('timeline.json', {
  dates,
  mapOnly: YEARS.filter((y) => y < dates[0]),
  peoples: YEARS,
  last: LAST_YEAR,
  stateArea: [...stateArea].map(Math.round),
  families: curation.families,
  streams: [...streams.map((s) => s.id), '_other'],
  series: { ...Object.fromEntries(byId.map((s) => [s.id, runs(s.km2)])), _other: runs(other) },
  eras: eras.map(({ from, to }) => [from, to]),
  gaps: Object.fromEntries([...streamGaps].map(([id, list]) => [id, list.map((g) => [g.from, g.to, g.held, ...(g.note ? [g.note] : [])])])),
  redirects,
})

const entities = {}
const describe = (id, kind, label, family) => ({
  n: label,
  k: kind,
  c: colorOf(id, kind, family),
  ...(curation.shortNames[id] ? { s: curation.shortNames[id] } : {}),
  ...(family ? { f: family } : {}),
})
for (const s of byId) {
  const only = s.members.size === 1 ? [...s.members][0] : null
  const wiki = curation.entities[s.id]?.wiki ?? only?.wiki
  entities[s.id] = {
    ...describe(s.id, 's', s.label, s.family),
    ...(wiki ? { w: wiki } : {}),
    spans: s.spans,
    peak: Math.round(s.peak),
    peakYear: s.peakYear,
  }
}
for (const b of [...basemap.values()].sort((x, y) => x.id.localeCompare(y.id))) {
  if (b.kind === 'u' || b.id === '_minor') continue
  const years = [...b.perYear.keys()].filter((y) => b.kind === 'c' || visible.get(y).has(b.id))
  const mine = entities[b.id]
  if (mine) {
    if (years.length) mine.maps = years
    continue
  }
  const cur = curation.entities[b.id]
  entities[b.id] = {
    ...describe(b.id, b.kind, cur?.label ?? b.label, cur?.family),
    ...(cur?.wiki ? { w: cur.wiki } : {}),
    ...(years.length ? { maps: years } : {}),
    // in years it is not drawn in its own right, links to it open the state that holds its land
    ...(b.kind === 'c' ? {} : { in: curation.stepsAside[b.id] ?? covered.get(b.id) ?? cur?.within }),
    // the primary source has this state under another name, and draws it itself in these years
    ...(curation.stepsAside[b.id] ? { aside: states.get(curation.stepsAside[b.id]).spans } : {}),
    peak: Math.round(Math.max(...b.perYear.values())),
    // where searching for it goes: the year it was largest
    ...(years.length || b.kind === 'c' ? {} : { peakYear: [...b.perYear].sort((x, y) => y[1] - x[1])[0][0] }),
  }
}
for (const [id, other] of Object.entries(curation.stepsAside)) if (!entities[id]?.aside || !entities[id].maps) failures.push(`curation.json stepsAside: ${id} is not drawn beside ${other}`)
// names the second source uses for a state, so search still finds them
const plain = (s) => s.normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').toLowerCase()
const listed = new Set([...Object.values(entities).flatMap((e) => [e.n, e.s ?? '']), ...polityList.flatMap((p) => [p.name, p.label])].map(plain))
for (const [id, names] of said) {
  const also = [...names].filter(([name]) => entities[id] && !listed.has(plain(name))).map(([name, { year }]) => [name, year])
  if (also.length) entities[id].also = also
}
// and the everyday names neither source uses
for (const [id, names] of Object.entries(curation.synonyms))
  if (!entities[id]) failures.push(`curation.json synonyms: no state called ${id}`)
  else (entities[id].also ??= []).push(...names.map((name) => (typeof name === 'string' ? [name, entities[id].peakYear] : name)))
const onBasemaps = Object.entries(entities).flatMap(([id, e]) => (e.maps ?? []).map((year) => ({ year, name: e.n, said: saidIn.get(`${year}|${id}`) })))
failures.push(...earlyNameProblems(readJson(ROOT, 'scripts', 'early-names.json'), onBasemaps))
entities._other = { n: 'Other states', s: 'Other states', k: 's', c: '#b9a88a', spans: [], peak: 0 }
for (const [id, e] of Object.entries(curation.entities))
  if (!entities[id] && !redirects[id]) failures.push(`curated state ${id} (${e.label}) is in neither source`)
write('entities.json', entities)

write('polities.json', polityList.map((p) => [p.name === p.label ? 0 : p.name, p.label, p.eid, p.wiki && p.wiki !== p.label ? p.wiki : 0, p.part ?? 0, p.spans.flat(), Math.round(p.peak), p.peakYear]))

// a large conflict that the data itself cannot explain needs a written ruling
const { rulings } = readJson(ROOT, 'scripts', 'rulings.json')
const published = readJson(ROOT, 'scripts', 'published-areas.json').areas
for (const { id, from, to } of rulings)
  for (const year of new Set([from, to]))
    if (!checks.some((c) => c.id === id && c.year === year)) failures.push(`rulings.json: ${id} has no figure in ${year}`)
for (const { id, of } of published)
  if (!entities[id]?.spans || (of && !polityList.some((p) => p.eid === id && p.name === of))) failures.push(`published-areas.json: no state called ${of ?? id}`)
for (const c of checks) {
  const [small, large] = [Math.min(c.a, c.b), Math.max(c.a, c.b)]
  if (large < RULING_KM2 || large <= small * RULING_RATIO || c.holder) continue
  if (!rulings.some((r) => r.id === c.id && r.from <= c.year && c.year <= r.to))
    failures.push(`${c.id} in ${c.year}: ${c.a} against ${c.b} km² needs a ruling in rulings.json`)
}
const checkYears = [...new Set(checks.map((c) => c.year))]
const figures = {}
for (const c of checks) (figures[c.id] ??= []).push([checkYears.indexOf(c.year), c.a, c.b, ...(c.holder ? [c.holder] : [])])
write('disputes.json', {
  years: checkYears,
  ratio: AGREE_RATIO,
  figures,
  // [from, to, holder] while one state held over half of the land, then 1 while that is less than 90%
  inside: Object.fromEntries(
    [...counted].flatMap(([id, list]) => {
      const held = list.flatMap((g) => g.held.map(([from, by, ...partly], i) => [from, g.held[i + 1] ? prevYear(g.held[i + 1][0]) : g.to, by, ...partly]))
      const one = held.filter(([, , by]) => by !== 'none' && by !== 'divided' && by !== id)
      return one.length ? [[id, one]] : []
    }),
  ),
  rulings: rulings.map(({ id, from, to, why, article }) => ({ id, from, to, why, source: `https://en.wikipedia.org/wiki/${encodeURI(article.replaceAll(' ', '_'))}` })),
  published: Object.fromEntries(
    Map.groupBy(published, (p) => p.id)
      .entries()
      .map(([id, list]) => [id, list.flatMap(({ of, estimates }) => estimates.map((e) => (of ? [...e, table.labels[of] ?? of] : e)))]),
  ),
})

// cities: our own list, each looked up in reference works
write('cities.json', curation.places.toSorted((a, b) => a.f - b.f))

// ---- report --------------------------------------------------------------
const total = written.reduce((sum, [, size]) => sum + size, 0)
const kb = (n) => `${Math.round(n / 1024)} KB`
for (const prefix of ['states/', 'peoples/', '']) {
  const files = written.filter(([n]) => (prefix ? n.startsWith(prefix) : !n.includes('/')))
  log(`${prefix || 'tables'}: ${kb(files.reduce((s, [, z]) => s + z, 0))}, largest ${files.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, z]) => `${n} ${kb(z)}`).join(', ')}`)
}
log(`${streams.length} ribbon bands; total ${(total / 1048576).toFixed(2)} MB`)
for (const [name, size] of written) if (size > FILE_BUDGET_KB * 1024) failures.push(`${name} is ${kb(size)}, over ${FILE_BUDGET_KB} KB`)
if (total > TOTAL_BUDGET_MB * 1048576) failures.push(`map data is ${(total / 1048576).toFixed(1)} MB, over ${TOTAL_BUDGET_MB} MB`)
if (args.includes('--debug'))
  fs.writeFileSync(argVal('--debug', 'debug.json'), JSON.stringify({ dates, stateArea: [...stateArea], checks, states: byId.map((s) => ({ ...s, km2: [...s.km2], members: [...s.members].map((p) => p.name) })) }))
if (failures.length) {
  console.error(`\nCHECK FAILED\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log('\nAll checks passed.')
