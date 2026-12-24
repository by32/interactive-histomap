import { test, expect } from '@playwright/test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { againstPublished, errataBlocks, facts, LATE_EVENTS, lateEvents, loadData, withBlocks } from '../scripts/data/accuracy.mjs'
import { cellArea, eachCell } from '../scripts/data/grid.mjs'
import { clusterEvents, FULL_VIEW, layoutFrame, makeAxis, placeLabels, stackBands, viewOfYears, zoomOf, MAX_ZOOM, ratioOf } from '../src/lib/ribbonLayout'
import { areaAt, areaAtIndex, clampYear, dwellMs, inSpans, nextYear, parseYear, prevYear, recordSpan, stepStop } from '../src/lib/time'
import { buildSearch, drawnAs, fold, search } from '../src/lib/search'
import { resolveEntity } from '../src/lib/urlState'
import { unpack } from '../src/data/eras'
import { parsePolities } from '../src/data/polities'
import type { Disputes, EntityIndex, HistoricalEvent, Timeline } from '../src/types'

// The generated map data in public/data, checked against itself and against
// facts from outside it. Everything a visitor can reach is covered: every date,
// every state, every event and every link ever shared.
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const data = loadData('.') as { timeline: Timeline; entities: EntityIndex; disputes: Disputes; events: HistoricalEvent[] }
const { timeline, entities, disputes, events } = data
const { dates } = timeline
interface PublishedPeak {
  name: string
  rows: { km2: number; year: number; source: string; ours: number }[]
  peak: number
  peakYear: number
  verdict: string
}
const states = Object.keys(entities).filter((id) => id !== '_other' && entities[id].spans?.length)

test('there is a map for every one of the 508 dates, 3400 BC to 2024', () => {
  expect(dates.length).toBe(508)
  expect([dates[0], dates[dates.length - 1]]).toEqual([-3400, 2024])
  expect(timeline.first).toBe(-10000)
  for (let i = 1; i < timeline.stops.length; i++) expect(timeline.stops[i]).toBeGreaterThan(timeline.stops[i - 1])
  expect(timeline.stops).not.toContain(0)
})

test('the ribbon adds up to 100% on every date', () => {
  const bands = stackBands(timeline)
  const last = bands[bands.length - 1]
  dates.forEach((year, i) => {
    const sum = timeline.streams.reduce((s, id) => s + areaAtIndex(timeline.series[id], i), 0)
    expect(sum / timeline.stateArea[i], `areas in ${year}`).toBeCloseTo(1, 4)
    expect(last.a1[i], `bands in ${year}`).toBeCloseTo(1, 4)
  })
})

type Row = [polity: number, from: number, to: number, km2: number, ...rest: unknown[]]
const eras = () =>
  timeline.eras.map(([from, to]) => {
    const file = json(`public/data/states/${from}.json`)
    return { from, to, rows: file.rows as Row[], geometry: unpack(file) }
  })
const polityOf: string[] = json('public/data/polities.json').map((p: string[]) => p[2])

test('every state is drawn in every year it is recorded, and in no other', () => {
  const drawn = new Map(states.map((id) => [id, new Set<number>()]))
  for (const { from, to, rows } of eras())
    for (const [polity, a, b] of rows)
      for (const y of dates) if (y >= from && y <= to && a <= y && y <= b) drawn.get(polityOf[polity])!.add(y)
  const wrong = states.filter((id) => dates.some((y) => inSpans(entities[id].spans, y) !== drawn.get(id)!.has(y)))
  expect(wrong).toEqual([])
})

test('every state can be found by its full name and by the name on the map', () => {
  const polities = parsePolities(json('public/data/polities.json'))
  expect(polities.length).toBeGreaterThanOrEqual(1551)
  const index = buildSearch(entities, polities)
  // the result must be the state itself, or the band it gives its name to
  const missed = polities.flatMap(({ name, label, entity }, i) =>
    [name, label].filter(
      (q) => !search(index, q).some((m) => m.polity === i || (m.polity === null && m.id === entity && m.name === name)),
    ),
  )
  expect(missed).toEqual([])
})

test('every name the one-source version could find is still found', () => {
  const index = buildSearch(entities, parsePolities(json('public/data/polities.json')))
  const found = (name: string) => search(index, name).length > 0
  // that version repeated the source's misspellings; these are corrected, and
  // the correct name (after the arrow) has to be found instead
  const corrected: Record<string, string> = {
    'Teotihuac\ufffdn': 'Teotihuacán', 'Cuacasian Albania': 'Caucasian Albania', Nothumbria: 'Northumbria', Britany: 'Brittany',
    'Dutchy of Benevento': 'Benevento', Burgandy: 'Burgundy', Buyiids: 'Buyid', Scottland: 'Scotland',
    'Virgin Islands (Danemark)': 'Virgin Islands', 'Kongldom of Hawaii': 'Kingdom of Hawaii',
    'Sultinate of Zanzibar': 'Sultanate of Zanzibar', 'Gambia, The': 'Gambia', 'White Movement (South Russia)': 'White Movement',
    'Fezzan (Frech Lybia)': 'Fezzan', 'Tripolitana (UK Lybia)': 'Tripolitania', '?': 'Roman Empire',
  }
  const oldNames = json('tests/fixtures/old-names.json') as string[]
  expect(oldNames.length).toBeGreaterThan(2000)
  expect(oldNames.filter((n) => !found(corrected[n] ?? n))).toEqual([])
  expect(Object.keys(corrected).filter((n) => n !== '?' && !oldNames.includes(n))).toEqual([])
  // the short names written on the ribbon work too
  const short = Object.values(entities).flatMap((e) => (e.s && e.s !== 'Other states' ? [e.s] : []))
  expect(short.filter((n) => !search(index, n).some((m) => [m.name, m.label ?? ''].some((x) => fold(x) === fold(n))))).toEqual([])
  // choosing a result always lands on something that is on the map that year
  const dead = index.filter((m) => {
    const e = entities[m.id]
    return !inSpans(e.spans, m.year) && !e.maps?.length
  })
  expect(dead.map((m) => `${m.name} ${m.year}`)).toEqual([])
})

test('no land is drawn twice on any date', () => {
  let worst = { year: 0, twice: -1 }
  for (const { from, to, rows, geometry } of eras()) {
    // keep a running count per cell, adding and removing shapes as they change
    const owners = new Uint8Array(3600 * 1800)
    const cells = rows.map((_, i) => {
      const out: number[] = []
      eachCell(geometry(i), (cell: number) => void out.push(cell))
      return out
    })
    let twice = 0
    let up = new Set<number>()
    for (const year of dates.filter((y) => y >= from && y <= to)) {
      const now = new Set(rows.flatMap(([, a, b], i) => (a <= year && year <= b ? [i] : [])))
      for (const i of up) if (!now.has(i)) for (const c of cells[i]) if (--owners[c] === 1) twice -= cellArea[Math.floor(c / 3600)]
      for (const i of now) if (!up.has(i)) for (const c of cells[i]) if (++owners[c] === 2) twice += cellArea[Math.floor(c / 3600)]
      up = now
      if (twice > worst.twice) worst = { year, twice }
    }
  }
  // borders are stored to 0.01 degrees, so allow slivers: 0.002% of the world's land
  expect(worst.twice, `km² drawn twice in ${worst.year}`).toBeLessThan(3000)
})

test('a band only stops and starts again for a stated reason, and the state named there held the land', () => {
  const wrong: string[] = []
  const byEra = eras()
  const eraOf = (year: number) => byEra.find((e) => e.from <= year && year <= e.to)!
  const cellsOf = (id: string, year: number) => {
    const { rows, geometry } = eraOf(year)
    const cells = new Set<number>()
    rows.forEach(([p, a, b], i) => {
      if (polityOf[p] === id && a <= year && year <= b) eachCell(geometry(i), (c: number) => void cells.add(c))
    })
    return cells
  }
  const km2 = (cells: Iterable<number>) => {
    let sum = 0
    for (const c of cells) sum += cellArea[Math.floor(c / 3600)]
    return sum
  }
  const share = (land: Set<number>, held: Set<number>) => km2(land.intersection(held)) / km2(land)
  // the date a state was largest, from the last change before a gap back a century, or on from its return
  const best = (id: string, years: number[]) => years.reduce((a, b) => (areaAt(timeline, id, b) > areaAt(timeline, id, a) ? b : a))
  let named = 0
  for (const id of timeline.streams.slice(0, -1)) {
    const spans = entities[id].spans!
    for (let i = 1; i < spans.length; i++) {
      const [from, to] = [nextYear(spans[i - 1][1]), prevYear(spans[i][0])]
      const [, , held, why] = timeline.gaps[id]?.find((g) => g[0] === from && g[1] === to) ?? [0, 0, []]
      if (!why && !held.some(([, by]) => by !== 'none')) wrong.push(`${id} ${from} to ${to}: no reason`)
      if (why) continue // the written reason is shown instead
      const before = cellsOf(id, best(id, dates.filter((d) => d < from && d >= from - 100 && inSpans(spans, d))))
      const after = cellsOf(id, best(id, dates.filter((d) => d > to && d <= to + 101 && inSpans(spans, d))))
      for (const [year, by] of held) {
        if (by === 'none' || by === 'divided') continue
        named++
        const theirs = cellsOf(by, year)
        const most = Math.max(share(before, theirs), share(after, theirs), share(before.intersection(after), theirs))
        if (most < 0.5) wrong.push(`${id} in ${year}: ${by} held only ${Math.round(most * 100)}%`)
      }
    }
  }
  expect(wrong).toEqual([])
  expect(named).toBeGreaterThan(100)
  // the case that was wrong: one holder was named for all 2,000 years
  const egypt = timeline.gaps.egypt.find(([from, to]) => from <= 1500 && 1500 <= to)!
  const holder = (year: number) => egypt[2].findLast(([d]) => d <= year)![1]
  expect([-100, 100, 700, 1000, 1200, 1500, 1700].map(holder)).toEqual(['ptolemaic', 'rome', 'umayyad', 'fatimid', 'ayyubid', 'mamluk', 'ottoman'])
})

test('capitals and heartlands belong to the right state', () => {
  const byEra = eras()
  const labels: string[] = json('public/data/polities.json').map((p: string[]) => p[1])
  const at = (lon: number, lat: number, year: number) => {
    const { rows, geometry } = byEra.find((e) => e.from <= year && year <= e.to)!
    const here = Math.floor((lat + 90) * 10) * 3600 + Math.floor((lon + 180) * 10)
    return rows.flatMap(([p, a, b], i) => {
      if (a > year || year > b) return []
      let hit = false
      eachCell(geometry(i), (c: number) => void (hit ||= c === here))
      return hit ? [labels[p]] : []
    })
  }
  const places: [string, number, number, [number, string][]][] = [
    ['Warsaw', 21, 52.2, [[1938, 'Poland'], [1942, 'Nazi Germany'], [1945, 'Poland'], [1950, 'Poland'], [1960, 'Poland']]],
    ['Tokyo', 139.5, 35.8, [[1940, 'Empire of Japan'], [1946, 'Japan'], [1950, 'Japan'], [1960, 'Japan']]],
    ['Berlin', 13.4, 52.5, [[1800, 'Kingdom of Prussia'], [1815, 'Kingdom of Prussia'], [1850, 'Kingdom of Prussia'], [1871, 'German Empire'], [2000, 'Germany']]],
    ['Leipzig', 12.4, 51.3, [[1950, 'East Germany']]],
    ['Königsberg', 20.6, 54.6, [[1850, 'Kingdom of Prussia']]],
    ['Dresden', 13.7, 51, [[1850, 'Kingdom of Saxony']]],
    ['Paris', 2.4, 48.7, [[1700, 'Kingdom of France'], [1950, 'France']]],
    ['Rome', 12.7, 42, [[100, 'Roman Empire']]],
    ['Cairo', 31.2, 29.8, [[1500, 'Mamluk Sultanate'], [1700, 'Ottoman Empire']]],
    ['Sarajevo', 17.9, 44, [[1400, 'Bosnia']]],
  ]
  for (const [place, lon, lat, years] of places)
    for (const [year, state] of years) expect(at(lon, lat, year), `${place} in ${year}`).toEqual([state])
})

test("every event's state is on the map in the event's own year", () => {
  for (const e of events) if (e.e) expect(entities[e.e], `${e.y} ${e.t}`).toBeTruthy()
  const late = lateEvents(events, entities) as HistoricalEvent[]
  expect(late.filter((e) => !LATE_EVENTS[e.e as keyof typeof LATE_EVENTS]).map((e) => `${e.y} ${e.t} (${e.e})`)).toEqual([])
  expect(late.map((e) => e.e).sort()).toEqual(Object.keys(LATE_EVENTS).sort())
})

test('every link ever shared still opens', () => {
  const oldYears = json('tests/fixtures/old-years.json') as number[]
  for (const y of oldYears) expect(clampYear(timeline, y)).toBe(y)
  const oldIds = json('tests/fixtures/old-ids.json') as string[]
  // `_minor` was the old catch-all for land too small to name; it was never selectable
  const lost = oldIds.filter((id) => id !== '_minor' && oldYears.some((y) => !resolveEntity(id, timeline, entities, y)))
  expect(lost).toEqual([])
  expect(resolveEntity('_minor', timeline, entities, 1500)).toBeNull()
  expect(resolveEntity('no-such-state', timeline, entities, 1500)).toBeNull()
  for (const id of Object.keys(json('scripts/curation.json').entities)) expect(resolveEntity(id, timeline, entities, 1900), id).toBeTruthy()
})

test('an old link opens the state it meant, in the year it was shared', () => {
  const links: [string, number, string][] = [
    ['x-buyid-emirate', 1000, 'buwayhid'], ['x-buyiids', 1200, 'buwayhid'], ['x-maratha', 1715, 'maratha'],
    ['x-gambia-the', 1994, 'x-gambia'], ['x-andorra', 1994, 'x-andorra'], ['x-bosnia', 1400, 'x-bosnia'], ['x-hejaz', 1920, 'x-hejaz'],
    ['x-britany', 1100, 'x-duchy-of-brittany'], ['x-white-russia', 1920, 'belarus'],
    // the same name, meaning different states at different times
    ['x-bavaria', 1783, 'hre'], ['x-bavaria', 1815, 'german-states'], ['x-bremen', 1715, 'hre'], ['x-bremen', 1815, 'german-states'],
    ['x-india', 1783, 'british-raj'], ['x-india', 2010, 'india-modern'], ['x-sindh', 1800, 'afghanistan'],
    ['x-ottoman-sultanate', 1920, 'ottoman'], ['x-ottoman-sultanate', 1930, 'turkey'],
  ]
  for (const [id, year, to] of links) expect(resolveEntity(id, timeline, entities, year), `${id} in ${year}`).toBe(to)
  expect(drawnAs('peru-viceroyalty', entities, 1700)).toBe('spain')
})

test('every large disagreement between the sources is explained', () => {
  expect(disputes.years.length).toBe(48)
  const missing: string[] = []
  for (const [id, figures] of Object.entries(disputes.figures))
    for (const f of figures) {
      const year = disputes.years[f[0]]
      if (Math.max(f[1], f[2]) < 5e5 || ratioOf(f) <= 2 || f[3]) continue
      if (!disputes.rulings.some((r) => r.id === id && r.from <= year && year <= r.to)) missing.push(`${id} ${year}`)
    }
  expect(missing).toEqual([])
  for (const r of disputes.rulings) {
    expect(entities[r.id], r.id).toBeTruthy()
    expect(r.source).toMatch(/^https:\/\//)
  }
})

test('facts from outside the data hold, and ERRATA.md is up to date', () => {
  for (const f of facts(timeline, entities)) expect(f.ok, `${f.claim}: ${f.detail}`).toBe(true)
  const text = readFileSync('ERRATA.md', 'utf8')
  expect(withBlocks(text, errataBlocks(data)) === text, 'run: node --experimental-strip-types scripts/errata.mjs').toBe(true)
})

test('published estimates keep their own year and author, and are compared with the same state', () => {
  const rows = againstPublished(data) as PublishedPeak[]
  expect(rows.length).toBe(90)
  const of = (name: string) => rows.find((r) => r.name === name)!
  // each author's own area and year (these had been mixed up)
  expect(of('Mongol Empire').rows.map((r) => [r.km2 / 1e6, r.year, r.source])).toEqual([[24, 1270, 'Turchin et al. 2006'], [24, 1309, 'Taagepera 1997']])
  expect(of('Khazar Khaganate').rows.map((r) => [r.km2 / 1e6, r.year, r.source])).toEqual([[3, 850, 'Turchin et al. 2006'], [1, 900, 'Taagepera 1997']])
  // the Kingdom of Aksum, not all of Ethiopia since
  expect(of('Kingdom of Axum').peakYear).toBeLessThan(1000)
  for (const r of rows) {
    if (r.verdict === 'ours is larger') expect(r.rows.every((x) => x.ours > x.km2), r.name).toBe(true)
    if (r.verdict === 'ours is smaller that year, larger at its peak') expect(r.rows.every((x) => x.ours < x.km2 && r.peak > x.km2), r.name).toBe(true)
    if (r.verdict === '**ours is smaller**') expect(r.rows.every((x) => x.ours < x.km2), r.name).toBe(true)
  }
  // the details panel shows every estimate
  expect(Object.values(disputes.published).flat().length).toBe(rows.flatMap((r) => r.rows).length)
})

test('map data stays under 4.5 MB', () => {
  const size = (dir: string): number =>
    readdirSync(dir, { withFileTypes: true }).reduce((s, f) => s + (f.isDirectory() ? size(`${dir}/${f.name}`) : statSync(`${dir}/${f.name}`).size), 0)
  expect(size('public/data') / 1048576).toBeLessThan(4.5)
})

test('years: no year 0, typed dates, single steps and changes', () => {
  expect([nextYear(-1), prevYear(1), clampYear(timeline, 0), clampYear(timeline, 9999)]).toEqual([1, -1, 1, 2024])
  expect(['480 BC', 'AD 117', '1492', '-480', '10,000 BCE', '0', 'soon'].map(parseYear)).toEqual([-480, 117, 1492, -480, -10000, null, null])
  for (let i = 1; i < timeline.stops.length; i++) {
    const [a, b] = [timeline.stops[i - 1], timeline.stops[i]]
    expect(stepStop(timeline, a, 1)).toBe(b)
    expect(stepStop(timeline, b, -1)).toBe(a)
    expect(recordSpan(timeline, a)).toEqual([a, prevYear(b)])
  }
  expect(areaAt(timeline, 'rome', -751)).toBe(0)
})

test('playback is no faster than it was, century by century', () => {
  const speed = 1500
  const { stops, peoples } = timeline
  // ms spent between two years, sharing each map's time over the years it covers
  const spent = (list: number[], dwell: (a: number, b: number) => number, from: number, to: number) =>
    list.slice(1).reduce((ms, b, i) => {
      const a = list[i]
      return ms + (dwell(a, b) * Math.max(0, Math.min(b, to) - Math.max(a, from))) / (b - a)
    }, 0)
  // the old site ended in 2010; compare up to the first map from then on
  const end = stops.find((y) => y >= 2010)!
  for (let from = -10000; from < 2010; from += 100) {
    const to = from < 2000 ? from + 100 : end
    const before = spent(peoples, () => speed, from, to)
    const now = spent(stops, (a, b) => dwellMs(timeline, a, b, speed), from, to)
    expect(now, `${from} to ${to}`).toBeGreaterThanOrEqual(before * 0.95)
  }
})

test('zoomed in, no two events overlap and every named band has its name', () => {
  const axis = makeAxis(timeline, 'linear')
  const bands = stackBands(timeline)
  for (const extent of [390, 820]) {
    const project = (v: { from: number; to: number }) => (y: number) => ((axis.toUnit(y) - v.from) / (v.to - v.from)) * extent
    // every event: open clusters until it stands alone
    for (const e of events) {
      let view = FULL_VIEW
      for (let step = 0; ; step++) {
        const markers = clusterEvents(events, project(view), extent)
        const mine = markers.find((m) => m.events.includes(e))!
        if (mine.events.length === 1) break
        expect(step, `${e.t} at ${extent}px`).toBeLessThan(6)
        view = viewOfYears(axis, mine.events[0].y, mine.events[mine.events.length - 1].y)
        expect(zoomOf(view)).toBeLessThanOrEqual(MAX_ZOOM + 1e-6)
      }
    }
  }
  const unnamed = new Set(bands.filter((b) => b.runs.length && b.id !== '_other').map((b) => b.id))
  const extent = 820
  for (const zoom of [1, 4, 16, 60, 240])
    for (let from = 0; from < 1 && unnamed.size; from += 0.5 / zoom) {
      const view = { from, to: from + 1 / zoom }
      const frame = layoutFrame(timeline, (y) => ((axis.toUnit(y) - view.from) / (view.to - view.from)) * extent, extent)
      const text = (id: string) => entities[id].s ?? entities[id].n
      for (const label of placeLabels(bands, timeline, frame, { vertical: true, extent, start: 60, breadth: 420, text, tags: zoom >= 1.8 }))
        unnamed.delete(label.id)
    }
  expect([...unnamed]).toEqual([])
})
