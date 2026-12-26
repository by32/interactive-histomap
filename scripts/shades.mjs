#!/usr/bin/env node
// Chooses which shade of its family's hue each state is drawn in, and writes
// src/data/shades.json. Reads only the committed files in public/data.
//
// Run it (npm run build:shades) whenever build-data has changed the states: their
// names, families, borders or areas. It takes a few seconds, or up to a minute if two
// states have come to clash, and always gives the same answer for the same input.
//
// It starts from the present table and moves a state only where that clearly helps, so
// a small correction to the data changes few colours. After changing the families in
// src/lib/colour.ts it is better to start again from nothing (--fresh).
//   --fresh   forget the present table and choose every shade anew
//   --check   write nothing; fail if the table is not what this script would write
import { readFileSync, writeFileSync } from 'node:fs'
import { unpack } from '../src/data/eras.ts'
import { familyColour, oklch, SHADES, stateColour } from '../src/lib/colour.ts'
import { inSpans, peoplesYear } from '../src/lib/time.ts'

const TABLE = new URL('../src/data/shades.json', import.meta.url)
const DATA = new URL('../public/data/', import.meta.url)
const json = (url) => JSON.parse(readFileSync(url, 'utf8'))

const entities = json(new URL('entities.json', DATA))
const timeline = json(new URL('timeline.json', DATA))
const polities = json(new URL('polities.json', DATA))
/** the file of each period; a state that lasts from one into the next is in both */
const eras = timeline.eras.map(([from]) => json(new URL(`states/${from}.json`, DATA)))
const ids = Object.keys(entities).filter((id) => entities[id].k === 's' && entities[id].f).sort()

// ---- which states have to be told apart ------------------------------------

/** distances in OKLab. 0.02 is about the least anyone sees side by side */
const LEAST = { large: 0.055, small: 0.05, sameYear: 0.03 }
/** further apart than this, more makes no difference */
const ENOUGH = 0.15
const LARGE = 200_000

/** 'a|b' -> how much it matters, the least distance allowed, and how bad it is to miss that */
const pairs = new Map()
function apart(a, b, weight, least, fault) {
  if (a === b || a === '_other' || b === '_other') return
  // without a family there is no shade to choose: both are the one stone colour
  if (!entities[a].f && !entities[b].f) return
  const key = a < b ? `${a}|${b}` : `${b}|${a}`
  const pair = pairs.get(key) ?? { a, b, weight: 0, least: 0, fault: 0 }
  pairs.set(key, { a, b, weight: pair.weight + weight, least: Math.max(pair.least, least), fault: Math.max(pair.fault, fault) })
}

/** a border shorter than this, in degrees, is a speck of one state's land in another's, not a border anyone compares colours over */
const LEAST_BORDER = 0.25

/** states with a stretch of border in common, more so if they are large or it is long */
function countBorders() {
  const shared = new Map()
  const lengths = new Map()
  /** the states on either side of every border in a file; `state` is null for a row that is not one */
  const count = (file, state, together) => {
    const shape = unpack(file)
    const numbers = new Map()
    const long = []
    const known = new Map() // the same outline is used by many rows
    const stretches = (ring) => {
      let list = known.get(ring)
      if (list) return list
      list = []
      for (let i = 1; i < ring.length; i++) {
        const [p, q] = [ring[i - 1], ring[i]].map(([x, y]) => (x + 180) * 1e7 + (y + 90) * 100)
        const key = p < q ? `${p} ${q}` : `${q} ${p}`
        if (!numbers.has(key)) {
          long[numbers.size] = Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1])
          numbers.set(key, numbers.size)
        }
        list.push(numbers.get(key))
      }
      known.set(ring, list)
      return list
    }
    const along = []
    file.rows.forEach((r, row) => {
      if (state(r)) for (const s of new Set(shape(row).coordinates.flat().flatMap(stretches))) (along[s] ??= []).push(r)
    })
    for (const [stretch, rows] of along.entries())
      for (let i = 0; i < rows.length; i++)
        for (let j = i + 1; j < rows.length; j++) {
          if (!together(rows[i], rows[j])) continue
          const key = [state(rows[i]), state(rows[j])].sort().join('|')
          shared.set(key, (shared.get(key) ?? 0) + 1)
          lengths.set(key, (lengths.get(key) ?? 0) + long[stretch])
        }
  }
  for (const era of eras) count(era, ([polity]) => polities[polity][2], ([, from, to], [, start, end]) => from <= end && start <= to)
  // the second source's maps, which show a state only while the first does not record it
  for (const map of timeline.peoples) {
    const years = [map, ...timeline.dates.filter((year) => peoplesYear(timeline, year) === map)]
    const shown = ([id], year) => !inSpans(entities[id].spans, year)
    count(json(new URL(`peoples/${map}.json`, DATA)), ([id]) => (entities[id].k === 's' ? id : null), (a, b) => years.some((year) => shown(a, year) && shown(b, year)))
  }
  for (const [key, length] of shared) {
    if (lengths.get(key) < LEAST_BORDER) continue
    const [a, b] = key.split('|')
    const size = Math.min(entities[a].peak, entities[b].peak)
    const weight = Math.min(6, Math.log2(1 + length) / 2) * Math.min(4, 1 + Math.sqrt(size / 3e5))
    if (size >= LARGE) apart(a, b, weight, LEAST.large, 4000)
    else apart(a, b, weight, LEAST.small, 400)
  }
}

/** states whose bands lie against each other in the timeline */
function countBands() {
  const met = new Map()
  const over = []
  for (const id of timeline.streams) {
    const series = timeline.series[id] ?? []
    for (let r = 0; r < series.length; r += 3)
      for (let d = series[r]; d <= series[r + 1]; d++) {
        const share = series[r + 2] / timeline.stateArea[d]
        if (share < 0.008) continue
        if (over[d]) {
          const key = `${over[d][0]}|${id}`
          met.set(key, (met.get(key) ?? 0) + Math.min(share, over[d][1]))
        }
        over[d] = [id, share]
      }
  }
  for (const [key, share] of met) apart(...key.split('|'), Math.min(12, 1 + 3 * share), LEAST.small, 1000)
}

/** states that each hold 1% of all state-held land in the same year, wherever they are: readers match them by eye */
function countSameYear() {
  const met = new Map()
  timeline.dates.forEach((year, d) => {
    const held = new Map()
    const era = eras[timeline.eras.findIndex(([, to]) => year <= to)]
    for (const [polity, from, to, km2] of era.rows) {
      const id = polities[polity][2]
      if (from <= year && year <= to) held.set(id, (held.get(id) ?? 0) + km2 / timeline.stateArea[d])
    }
    const large = [...held].filter(([, share]) => share >= 0.01).sort()
    for (const [a, one] of large)
      for (const [b, two] of large) if (a < b) met.set(`${a}|${b}`, Math.max(met.get(`${a}|${b}`) ?? 0, Math.min(one, two)))
  })
  for (const [key, share] of met) apart(...key.split('|'), 40 * share, LEAST.sameYear, 2000)
}

countBorders()
countBands()
countSameYear()

// ---- choosing --------------------------------------------------------------

const lab = (hex) => {
  const [l, c, h] = oklch(hex)
  return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
}
// states are numbered from here on; the few without a family come last, with one colour each
const others = [...new Set([...pairs.values()].flatMap(({ a, b }) => [a, b]))].filter((id) => !entities[id].f)
const number = new Map([...ids, ...others].map((id, i) => [id, i]))
const colours = [
  ...ids.map((id) => Array.from({ length: SHADES }, (_, shade) => lab(familyColour(entities[id].f, shade)))),
  ...others.map((id) => [lab(stateColour(id, entities[id]))]),
]
/** the shade each state has now */
const now = new Uint8Array(number.size)

/** for each state, those it has to be told from, and how badly it is for each two shades: 0 is as well as anyone needs */
const links = colours.map(() => [])
for (const { a, b, weight, least, fault } of pairs.values())
  for (const [i, other] of [[number.get(a), number.get(b)], [number.get(b), number.get(a)]]) {
    const strain = new Float64Array(SHADES * SHADES)
    const between = new Float64Array(SHADES * SHADES)
    colours[i].forEach((p, m) =>
      colours[other].forEach((q, n) => {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
        between[m * SHADES + n] = d
        strain[m * SHADES + n] = weight * Math.max(0, 1 - d / ENOUGH) ** 2 + (d < least ? fault * (1 - d / least) ** 2 : 0)
      }),
    )
    links[i].push({ other, strain, between, least })
  }

/** the states people come to look at: they choose first */
const FAMOUS = new Set(['rome', 'ottoman', 'britain', 'france', 'spain', 'russian-empire', 'ussr', 'qing', 'china-modern', 'mongol-empire', 'mughal', 'usa'])
/**
 * How badly each shade suits a state, by its size. Over a continent the darkest shades
 * are heavy, the lightest fade into the sea and the muted ones (odd) turn to mud, so the
 * large states get the clear shades from the middle of the range.
 */
const unease = ids.map((id) => {
  let share = 0
  const series = timeline.series[id] ?? []
  for (let r = 0; r < series.length; r += 3) share = Math.max(share, series[r + 2] / timeline.stateArea[series[r]])
  const size = FAMOUS.has(id) ? 8 : Math.min(4, Math.max(entities[id].peak / 3e6, share / 0.2))
  const middle = (SHADES / 2 - 1) / 2
  return Float64Array.from({ length: SHADES }, (_, shade) => 14 * size * ((((shade >> 1) - middle) / middle) ** 2 + (shade & 1 ? 1.5 : 0)))
})

/** everything wrong with the colour a state has now */
function strainOn(i) {
  let sum = unease[i][now[i]]
  for (const { other, strain } of links[i]) sum += strain[now[i] * SHADES + now[other]]
  return sum
}

let seed = 24 // any will do, so long as it stays the same
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32

/** from nothing: try shades at random, less and less willing to make things worse */
function scatter() {
  const TRIES = 8_000_000
  ids.forEach((_, i) => (now[i] = random() * SHADES))
  for (let t = 0; t < TRIES; t++) {
    const i = Math.floor(random() * ids.length)
    const was = now[i]
    const before = strainOn(i)
    now[i] = random() * SHADES
    const worse = strainOn(i) - before
    if (worse > 0 && random() > Math.exp(-worse / (60 * 0.01 ** (t / TRIES)))) now[i] = was
  }
}

/** move states one or two at a time until no move is worth making; those in `kept` have to gain by leaving `start` */
function settle(kept, start) {
  // newcomers find a place among the others before the others make room
  const order = ids.map((_, i) => i).sort((a, b) => kept[a] - kept[b])
  // people know the map by its colours, so a state keeps its own unless another is clearly better
  const total = (i) => strainOn(i) + (kept[i] && now[i] !== start[i] ? 20 : 0)
  for (let again = true; again; ) {
    again = false
    const best = (list, sum) => {
      const was = list.map((i) => now[i])
      let [pick, least] = [was, sum()]
      for (let n = 0; n < SHADES ** list.length; n++) {
        list.forEach((i, k) => (now[i] = Math.floor(n / SHADES ** k) % SHADES))
        const s = sum()
        if (s < least - 1e-6) [pick, least] = [list.map((i) => now[i]), s]
      }
      list.forEach((i, k) => (now[i] = pick[k]))
      if (pick !== was) again = true
    }
    for (const i of order) best([i], () => total(i))
    // two at once, where neither can get out of the other's way alone
    for (const i of order)
      for (const { other, strain, between, least } of links[i]) {
        const both = () => now[i] * SHADES + now[other]
        if (other > i && other < ids.length && between[both()] < least) best([i, other], () => total(i) + total(other) - strain[both()])
      }
  }
}

/** the numbers of the first two neighbours still much too close, if there are any */
function clash() {
  for (const [i, list] of links.entries())
    for (const { other, between, least } of list) if (other > i && between[now[i] * SHADES + now[other]] < 0.82 * least) return [i, other]
}

/**
 * Two states can stay much too close because it would take three or more moves to part
 * them. Then shuffle their families around them and settle again, many times over, and
 * keep the best, counting every state that has to change against it. When no two are
 * that close, which is the usual case, this does nothing.
 */
function part(kept, start) {
  const all = () => ids.reduce((sum, _, i) => sum + strainOn(i) + (kept[i] && now[i] !== start[i] ? 10 : 0), 0)
  for (let round = 0, close = clash(); close && round < 3; round++, close = clash()) {
    const families = close.map((i) => entities[ids[i]]?.f)
    const around = [...new Set(close.flatMap((i) => [i, ...links[i].map(({ other }) => other)]))].filter((i) => i < ids.length && families.includes(entities[ids[i]].f))
    let [best, least] = [Uint8Array.from(now), all()]
    for (let t = 0; t < 400; t++) {
      for (let n = 0; n < 6; n++) now[around[Math.floor(random() * around.length)]] = random() * SHADES
      settle(kept, start)
      if (all() < least - 1e-6) [best, least] = [Uint8Array.from(now), all()]
      now.set(best)
    }
  }
}

const present = json(TABLE)
const fresh = process.argv.includes('--fresh')
const known = ids.map((id) => fresh || (present[id] >= 0 && present[id] < SHADES))
if (fresh) scatter()
else ids.forEach((id, i) => (now[i] = known[i] ? present[id] : 0))
const start = Uint8Array.from(now)
settle(known, start)
part(known, start)

const table = Object.fromEntries(ids.map((id, i) => [id, now[i]]))
const changed = ids.filter((id) => table[id] !== present[id]).length
const close = links.flatMap((list, i) => list.filter((l) => l.other > i && l.between[now[i] * SHADES + now[l.other]] < l.least)).length
console.log(`${ids.length} states, ${pairs.size} pairs to tell apart, ${close} of them closer than wanted; ${changed} shades changed`)

const text = `${JSON.stringify(table)}\n`
if (!process.argv.includes('--check')) writeFileSync(TABLE, text)
else if (text !== readFileSync(TABLE, 'utf8')) {
  console.error('src/data/shades.json is out of date: run npm run build:shades')
  process.exit(1)
}
