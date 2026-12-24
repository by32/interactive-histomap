import { test, expect } from '@playwright/test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { errataBlocks, facts, LATE_EVENTS, lateEvents, loadData, withBlocks } from '../scripts/data/accuracy.mjs'
import { cellArea, eachCell } from '../scripts/data/grid.mjs'
import { clusterEvents, FULL_VIEW, layoutFrame, makeAxis, placeLabels, stackBands, viewOfYears, zoomOf, MAX_ZOOM, ratioOf } from '../src/lib/ribbonLayout'
import { areaAt, areaAtIndex, clampYear, dwellMs, inSpans, nextYear, parseYear, prevYear, recordSpan, stepStop } from '../src/lib/time'
import { buildSearch, search } from '../src/lib/search'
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

test('a band only stops and starts again for a stated reason', () => {
  const unexplained: string[] = []
  for (const id of timeline.streams.slice(0, -1)) {
    const spans = entities[id].spans!
    for (let i = 1; i < spans.length; i++) {
      const [from, to] = [nextYear(spans[i - 1][1]), prevYear(spans[i][0])]
      const gap = timeline.gaps[id]?.find((g) => g[0] === from && g[1] === to)
      if (!gap?.[2] && !gap?.[3]) unexplained.push(`${id} ${from} to ${to}`)
      if (gap?.[2]) expect(entities[gap[2]], `${id}'s land is held by ${gap[2]}`).toBeTruthy()
    }
  }
  expect(unexplained).toEqual([])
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
  const lost = oldIds.filter((id) => id !== '_minor' && !resolveEntity(id, timeline, entities))
  expect(lost).toEqual([])
  expect(resolveEntity('_minor', timeline, entities)).toBeNull()
  expect(resolveEntity('no-such-state', timeline, entities)).toBeNull()
  for (const id of Object.keys(json('scripts/curation.json').entities)) expect(resolveEntity(id, timeline, entities), id).toBeTruthy()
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
