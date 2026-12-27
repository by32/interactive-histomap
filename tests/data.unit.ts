import { test, expect } from '@playwright/test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { againstPublished, errataBlocks, facts, LATE_EVENTS, lateEvents, loadData, withBlocks } from '../scripts/data/accuracy.mjs'
import { cellArea, eachCell } from '../scripts/data/grid.mjs'
import { eventsNear, FULL_VIEW, layoutFrame, legible, LINED, makeAxis, stackBands, ticks, viewOfYears, zoomOf, MAX_ZOOM, ratioOf } from '../src/lib/ribbonLayout'
import { fitNames } from '../src/lib/ribbonNames'
import { areaAt, areaAtIndex, clampYear, focusDates, inSpans, nextYear, parseYear, prevYear, recordSpan, stepStop } from '../src/lib/time'
import { buildSearch, drawnAs, fold, onMap, search, valueIn } from '../src/lib/search'
import { SPEEDS } from '../src/store'
import { linkTo, linkedState, resolveEntity } from '../src/lib/urlState'
import { formatArea, formatShare, formatYear } from '../src/lib/format'
import { inShape, openSpot } from '../src/lib/shapes'
import { unpack } from '../src/data/eras'
import { parsePolities } from '../src/data/polities'
import type { ByYear, Disputes, EntityIndex, HistoricalEvent, Timeline } from '../src/types'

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
  const index = buildSearch(timeline, entities, polities)
  // the result must be the state itself, or the band it gives its name to, or one
  // that reads the same: that state under this name, with these dates
  const dated = new Map(index.map((m) => [m.key, m.hint]))
  const missed = polities.flatMap(({ name, label, entity }, i) =>
    [name, label].filter(
      (q) =>
        !search(index, q).some(
          (m) => m.polity === i || (m.id === entity && ((m.polity === null && m.name === name) || (fold(m.name) === fold(q) && m.hint === dated.get(`p${i}`)))),
        ),
    ),
  )
  expect(missed).toEqual([])
})

test('every name the one-source version could find is still found', () => {
  const index = buildSearch(timeline, entities, parsePolities(json('public/data/polities.json')))
  const found = (name: string) => search(index, name).length > 0
  // that version repeated the source's misspellings; these are corrected, and
  // the correct name (after the arrow) has to be found instead
  const corrected: Record<string, string> = {
    'Teotihuac\ufffdn': 'Teotihuacán', 'Monte Alb\ufffdn': 'Monte Albán', Scottalnd: 'Scotland', 'Cuacasian Albania': 'Caucasian Albania', Nothumbria: 'Northumbria', Britany: 'Brittany',
    'Dutchy of Benevento': 'Benevento', Burgandy: 'Burgundy', Buyiids: 'Buyid', Scottland: 'Scotland',
    'Virgin Islands (Danemark)': 'Virgin Islands', 'Kongldom of Hawaii': 'Kingdom of Hawaii',
    'Sultinate of Zanzibar': 'Sultanate of Zanzibar', 'Gambia, The': 'Gambia', 'White Movement (South Russia)': 'White Movement',
    'Fezzan (Frech Lybia)': 'Fezzan', 'Tripolitana (UK Lybia)': 'Tripolitania', 'M?ori': 'Maori',
    'Bosporian Kingdom': 'Bosporan Kingdom', '?': 'Thracians and Getae',
    // names that were wrong for their date or place: scripts/corrections.json says why
    'Amuq D': 'Ubaid', 'Austroasiatic rice cultures': 'Early farmers of South and Southeast Asia', Boihaenum: 'Quadi', Celtiberians: 'Bronze Age cultures of Iberia',
    'Celtic Hallstatt culture': 'Celts and other Iron Age peoples', Ciboney: 'Caribbean farmers, fishers and foragers', 'Cochimà': 'Cochimí', Curonians: 'Baltic tribes',
    Damot: 'Pre-Aksumite peoples', Dimini: 'Neolithic Greece', Dumonii: 'Dumnonii', 'El Paraiso': 'Early temple-building cultures of Peru',
    'Finno-Ugric taiga hunter-gatherers': 'Taiga hunter-gatherers', 'Funnel-Beaker': 'Ertebølle culture', 'Kongo & Central Africa': 'Kingdom of Kongo', 'La Tène culture': 'Hallstatt culture',
    'Late Jomon culture': 'Jōmon', 'Manioc farmers': 'Andean and Amazonian farmers', 'Mesoamerican hunter-gatherers and maize farmers': 'Early maize farmers and hunter-gatherers',
    'Naqada I': 'Badarian culture', Nemay: 'Neman culture', 'Proto-Altaic pastoralists': 'Herders and hunters of Northeast Asia', 'Proto-Thai cultures': "Peoples of China's northern frontier",
    Azandes: 'West and East African farmers and herders', Boethuk: 'Beothuk', 'Dendi Kingdom': 'Tuaregs', 'Donghu tribes': 'Herders and hunters of Northeast Asia', 'Iron Age chieftainships': 'Tamil kingdoms and chiefdoms',
    Kazembe: 'Maravi chiefdoms', Klachuris: 'Kalachuris', 'Lake Segozerskoye': 'Taiga hunter-gatherers', 'Lake Vygozero': 'Taiga hunter-gatherers', Nkore: 'Rwanda',
    Sabini: 'Umbrians and Sabines', Seminole: 'Calusa', Semites: 'Peoples of Arabia and the southern Levant', 'Stentinello culture': 'Neolithic farmers of southern Italy and Sicily',
    'Tibeto-Burmanese': 'Tibeto-Burman peoples', Wankarani: 'Chiripa culture', 'West African cereal farmers': 'West and East African farmers and herders', '𐓏𐒰𐓓𐒰𐓓𐒷 𐒼𐓂𐓊𐒻 𐓆𐒻𐒿𐒷 𐓀𐒰^𐓓𐒰^(Osage)': 'Osage',
  }
  const oldNames = json('tests/fixtures/old-names.json') as string[]
  expect(oldNames.length).toBeGreaterThan(2000)
  expect(oldNames.filter((n) => !found(corrected[n] ?? n))).toEqual([])
  expect(Object.keys(corrected).filter((n) => n !== '?' && !oldNames.includes(n))).toEqual([])
  // the short names written on the ribbon work too
  const short = Object.values(entities).flatMap((e) => (e.s && e.s !== 'Other states' ? [e.s] : []))
  expect(short.filter((n) => !search(index, n).some((m) => [m.name, m.label ?? ''].some((x) => fold(x) === fold(n))))).toEqual([])
  // choosing a result always lands on something that is on the map that year
  expect(index.filter((m) => !onMap(entities[m.id], timeline, m.year)).map((m) => `${m.name} ${m.year}`)).toEqual([])
})

test('everyday names find the state first, in the right period', () => {
  const index = buildSearch(timeline, entities, parsePolities(json('public/data/polities.json')))
  const first: [string, string, number?, number?][] = [
    ['USA', 'usa'], ['UK', 'britain'], ['Great Britain', 'britain'], ['HRE', 'hre'], ['Song dynasty', 'song'], ['Incas', 'inca'],
    ['Aztecs', 'aztec'], ['Vikings', 'norse'], ['Sparta', 'greece-city-states', -500, -400], ['PRC', 'china-modern'], ['USSR', 'ussr'], ['Tiwanaku', 'andean-states', 600, 1000], ['Congo', 'congo-brazzaville', 1960],
    ['Castille', 'spain', 1400, 1600], ['Aksum', 'aksum', 100, 900], ['Srivijaya', 'srivijaya', 600, 1200], ['Benin', 'x-benin', 1960],
    ['Eswatini', 'x-eswatini'], ['Swaziland', 'x-eswatini'], ['Danzig', 'x-free-city-of-danzig'], ['Trucial Oman', 'x-trucial-states'],
    // a well-known people or dynasty, not a small early state of the same name
    ['Norse', 'norse', 800, 1100], ['Sikhs', 'sikh', 1800, 1850], ['Qin', 'qin', -221, -206], ['New Netherland', 'dutch-colonies', 1622, 1669],
    ['North Macedonia', 'x-north-macedonia', 1990], ['Wessex', 'britain', 700, 900], ['Great Zimbabwe', 'x-great-zimbabwe', 1200, 1400],
    // recorded in 1800 to 1889, not in the year of its greatest published size
    ['Zulu', 'zulu', 1800, 1889],
  ]
  for (const [name, id, from = -Infinity, to = Infinity] of first) {
    const [m] = search(index, name)
    expect(m?.id, name).toBe(id)
    expect(m.year >= from && m.year <= to, `${name} goes to ${m.year}`).toBe(true)
  }
})

test('the name in the note and the panel is the corrected one, not only the label on the map', () => {
  const polities = parsePolities(json('public/data/polities.json'))
  const names = polities.map((p) => p.name)
  expect(names).toEqual(expect.arrayContaining(['Neo-Assyrian Empire', 'Dutch West India Company']))
  expect(names.filter((n) => ['Assyrian Egypt', 'New Netherland'].includes(n))).toEqual([])
})

test('names are spelled out, and no present-day state links to the article of an earlier one', () => {
  const polities = parsePolities(json('public/data/polities.json'))
  const names = [...Object.values(entities).flatMap((e) => [e.n, e.s ?? '', ...(e.also ?? []).map(([n]) => n)]), ...polities.flatMap((p) => [p.name, p.label])]
  expect(names.filter((n) => /[?\ufffd]/.test(n))).toEqual([])
  const stale = (title: string) => Number(/(\d{4})\)$/.exec(title)?.[1] ?? 9999) < 2024
  const now = polities.filter((p) => inSpans(p.spans, 2024)).map((p) => valueIn(p.wiki ?? p.label, 2024))
  const single = Object.values(entities).flatMap((e) => (e.w && inSpans(e.spans, 2024) ? [valueIn(e.w, 2024)] : []))
  expect(now.length).toBeGreaterThan(190)
  expect([...now, ...single].filter(stale)).toEqual([])
  // land given back to its owner links to the owner's article, not the occupier's
  const article = (name: string, year: number) => {
    const p = polities.find((q) => q.name === name && inSpans(q.spans, year))!
    return valueIn(p.wiki ?? p.label, year)
  }
  expect(article('Republic of Poland', 1950)).toBe('Poland')
  expect(article('Czechoslovakia', 1980)).toBe('Czechoslovakia')
  expect(article('Republic of Haiti', 1920)).toBe('Republic of Haiti (1859–1957)')
  expect(article('Qajar Dynasty', 1896)).toBe('Qajar dynasty')
  // an article named for a span of years has to cover the years it is linked from
  const dated = polities.flatMap((p) => {
    const titles = (typeof p.wiki === 'string' ? [[p.spans[0][0], p.wiki]] : (p.wiki ?? [])) as [number, string][]
    return titles.flatMap(([from, title], i) => {
      const [, a, b] = /\((\d{3,4})[–-](\d{4})\)$/.exec(title)?.map(Number) ?? []
      if (!a) return []
      // the last year it is on the map under that title
      const next = titles[i + 1]?.[0] ?? Infinity
      const until = Math.max(...p.spans.flatMap(([x, y]) => (x < next ? [Math.min(y, next - 1)] : [])))
      // a map can stand for a few years either side
      return from > b || until < a || from < a - 25 || until > b + 30 ? [`${p.name} ${from}..${until}: ${title}`] : []
    })
  })
  expect(dated).toEqual([])
  expect([1810, 1840].map((y) => article('United Kingdom', y))).toEqual(Array(2).fill('United Kingdom of Great Britain and Ireland'))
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

/**
 * Read by hand: the holder of the heartland is named, although another state had
 * more of what the band held before, because that included colonies or distant
 * lands it never got back.
 */
const HEARTLAND_NAMED = new Set([
  'netherlands 1811', // annexed by France; Britain had the colonies
  'denmark 1941', // occupied by Germany; Britain had Iceland
  'poland 1916', 'lithuania 1916', // German front line; Russia kept the eastern lands
  'serbia 980', 'serbia 1018', // the heartland was Byzantine; Croatia had the west
  'serbia 1718', // the Austrian Kingdom of Serbia; the Ottomans kept the south
])

test('a band only stops and starts again for a stated reason, and the state named there held the land', () => {
  test.setTimeout(60_000)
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
  // who held some land in a year, most first
  const holders = (land: Set<number>, year: number) => {
    const { rows } = eraOf(year)
    const ids = new Set(rows.flatMap(([p, a, b]) => (a <= year && year <= b ? [polityOf[p]] : [])))
    return [...ids].map((id): [string, number] => [id, share(land, cellsOf(id, year))]).sort((a, b) => b[1] - a[1])
  }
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
        // of the land it had before, no other state may have more than the one named
        const top = holders(before, year)
        const [most1, share1] = top[0] ?? ['none', 0]
        const said = top.find(([id]) => id === by)?.[1] ?? 0
        if (share1 > Math.max(0.5, said) && !HEARTLAND_NAMED.has(`${id} ${year}`))
          wrong.push(`${id} in ${year}: says ${by}, but ${most1} held ${Math.round(share1 * 100)}% of its earlier land`)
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
    ['Berlin', 13.4, 52.4, [[1800, 'Kingdom of Prussia'], [1815, 'Kingdom of Prussia'], [1850, 'Kingdom of Prussia'], [1871, 'German Empire'], [2000, 'Germany']]],
    ['Leipzig', 12.4, 51.3, [[1950, 'East Germany']]],
    ['Königsberg', 20.6, 54.6, [[1850, 'Kingdom of Prussia']]],
    ['Dresden', 13.7, 51, [[1850, 'Kingdom of Saxony']]],
    ['Paris', 2.4, 48.7, [[1700, 'Kingdom of France'], [1950, 'France']]],
    ['Rome', 12.7, 42, [[100, 'Roman Empire']]],
    ['Cairo', 31.2, 29.8, [[1500, 'Mamluk Sultanate'], [1700, 'Ottoman Empire']]],
    ['Sarajevo', 17.9, 44, [[1400, 'Bosnia']]],
    // occupied or allied, but never part of the state the source draws there
    ['Prague', 14.4, 50.1, [[1968, 'Czechoslovakia'], [1969, 'Czechoslovakia'], [1980, 'Czechoslovakia'], [1991, 'Czechoslovakia']]],
    ['Bratislava', 17.3, 48.3, [[1980, 'Czechoslovakia']]],
    ['Saigon', 106.6, 10.9, [[1967, 'South Vietnam'], [1972, 'South Vietnam']]],
    ['Kabul', 69.2, 34.6, [[1980, 'Afghanistan'], [1985, 'Afghanistan']]],
    ['Mazar-i-Sharif', 67.1, 36.6, [[1980, 'Afghanistan'], [1988, 'Afghanistan']]],
    ['San Salvador', -89.1, 13.8, [[1978, 'El Salvador'], [1985, 'El Salvador'], [1992, 'El Salvador']]],
    ['Naples', 15, 40.9, [[1943, 'Kingdom of Italy'], [1944, 'Kingdom of Italy'], [1945, 'Kingdom of Italy']]],
    ['Milan', 9.3, 45.4, [[1944, 'Nazi Germany']]],
    ['Port-au-Prince', -72.2, 18.7, [[1915, 'Haiti'], [1920, 'Haiti'], [1934, 'Haiti']]],
    ['Santo Domingo', -70, 18.7, [[1806, 'First French Empire'], [1920, 'Dominican Republic']]],
    ['Havana', -82.2, 22.9, [[1909, 'Cuba']]],
    ['Asunción', -57, -25.5, [[1865, 'Paraguay'], [1873, 'Paraguay'], [1880, 'Paraguay']]],
    ['Budapest', 19.3, 47.4, [[1955, 'Hungary'], [1957, 'Hungary'], [1960, 'Hungary']]],
    ['Lusaka', 28.4, -15.3, [[1960, 'British Africa'], [1965, 'British Africa']]],
    ['Beijing', 116.3, 40, [[1919, 'Republic of China']]],
    // labelled as a neighbour, a rival or a colony on the other side of the world
    ['Vienna', 16.3, 48.2, [[1520, 'Habsburg Monarchy'], [1530, 'Habsburg Monarchy'], [1540, 'Habsburg Monarchy'], [1555, 'Habsburg Monarchy'], [1684, 'Habsburg Monarchy']]],
    ['Prague', 14.4, 50.1, [[1530, 'Habsburg Monarchy'], [1550, 'Habsburg Monarchy']]],
    ['Edinburgh', -3.3, 55.85, [[1605, 'Kingdom of Scotland'], [1620, 'Kingdom of Scotland'], [1655, 'Commonwealth of England'], [1690, 'Kingdom of Scotland'], [1750, 'Kingdom of Great Britain']]],
    ['Paris', 2.4, 48.7, [[665, 'Kingdom of the Franks'], [670, 'Kingdom of the Franks'], [1814, 'First French Empire']]],
    ['Bordeaux', -0.5, 44.8, [[665, 'Aquitaine']]],
    ['Brussels', 4.4, 50.8, [[1814, 'First French Empire']]],
    ['Port-au-Prince', -72.2, 18.7, [[1804, 'Saint-Domingue'], [1806, 'Empire of Haiti']]],
    ['Santo Domingo', -70, 18.7, [[1804, 'Saint-Domingue']]],
    ['Nineveh', 43.1, 36.3, [[-660, 'Neo-Assyrian Empire'], [-640, 'Neo-Assyrian Empire'], [-620, 'Neo-Assyrian Empire'], [-610, 'Neo-Assyrian Empire']]],
    ['Veracruz', -96.3, 19.1, [[1912, 'Mexico'], [1913, 'Mexico'], [1914, 'Mexico'], [1916, 'Mexico'], [1920, 'Mexico']]],
    ['Freetown', -12.95, 8.35, [[1790, 'Freetown Colony'], [1804, 'Freetown Colony'], [1850, 'Freetown Colony']]],
    ['Cape Town', 18.7, -33.8, [[1850, 'British Cape Colony']]],
    ['Lagos', 3.6, 6.6, [[1865, 'British Gold Coast'], [1880, 'British Gold Coast']]],
    ['Samarkand', 67, 39.6, [[1470, 'Timurid Empire'], [1480, 'Timurid Empire'], [1500, 'Timurid Empire'], [1505, 'Shaybanids']]],
    ['Athens', 23.8, 38.1, [[-32, 'Roman Republic'], [-31, 'Roman Empire'], [-30, 'Roman Empire']]],
    ['Alexandria', 30.1, 31, [[-31, 'Ptolemaic Kingdom']]],
    // and what those corrections must leave alone
    ['Belfast', -5.95, 54.6, [[1620, 'Kingdom of England'], [1690, 'Kingdom of England']]],
    ['Bo', -11.7, 7.95, [[1850, 'Freetown Colony']]],
    ['Sopron', 16.6, 47.7, [[1528, 'Kingdom of Hungary'], [1530, 'Kingdom of Hungary'], [1535, 'Kingdom of Hungary']]],
    ['western Slavonia', 16.96, 45.36, [[1530, 'Habsburg Monarchy']]],
    ['Naples', 14.4, 41, [[1530, 'Spain'], [1550, 'Spain']]],
    ['Karak', 36.2, 31.2, [[-31, 'Roman Empire']]],
    ['Siwa', 24.9, 30.5, [[-32, 'Ptolemaic Kingdom'], [-31, 'Ptolemaic Kingdom'], [-30, 'Ptolemaic Kingdom']]],
    ['Recife', -35.2, -8.2, [[1642, 'Dutch West India Company']]],
    ['Hanover', 9.7, 52.4, [[1830, 'Kingdom of Hanover'], [1850, 'Kingdom of Hanover']]],
    ['Saigon', 106.7, 10.9, [[1859, 'French Indochina']]],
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
    // years before the state itself is recorded: whoever held its land
    ['x-ghana', 1000, 'ghana-empire'], ['x-ghana', 1920, 'british-africa'], ['x-ghana', 2000, 'ghana-modern'], ['x-guyana', 1920, 'britain'],
    ['x-namibia', 1960, 'south-africa'], ['x-papua-new-guinea', 1900, 'britain'], ['x-papua-new-guinea', 1920, 'australia'],
    ['x-cochin', 1783, 'dutch-colonies'], ['x-cochin', 1800, 'british-raj'], ['portuguese-africa', 1700, 'portuguese-africa'],
    ['portuguese-africa', 1914, 'portugal'], ['brazil-colonial', 1800, 'portugal'], ['x-teotihuacan', 600, 'mesoamerica'],
    ['x-monte-alb-n', 700, 'mesoamerica'], ['x-m-ori', 1500, 'z-maori'], ['x-unnamed', -200, 'z-thracians-and-getae'],
    ['congo-brazzaville', 1600, 'kongo'], ['congo-brazzaville', 1920, 'kongo'], ['congo-brazzaville', 2000, 'congo-brazzaville'],
    ['benin-oyo', 1800, 'benin-oyo'], ['benin-oyo', 1994, 'x-benin'], ['x-swaziland', 2010, 'x-eswatini'],
    // drawn under this name at one date only, when the land was another state's
    ['ussr', 1920, 'russia-revolution'], ['ussr', 1960, 'ussr'], ['qing', 1914, 'china-republic'], ['qing', 1800, 'qing'],
    ['persia-later', 1930, 'iran-modern'], ['persia-later', 1800, 'persia-later'], ['macedon', 1994, 'x-north-macedonia'], ['macedon', -323, 'macedon'],
    ['rouran', 600, 'avars'], ['rouran', 500, 'rouran'], ['algeria-modern', 1960, 'tunisia'], ['algeria-modern', 1994, 'algeria-modern'],
    ['saudi', 600, 'x-hejaz'], ['saudi', 1960, 'saudi'],
  ]
  for (const [id, year, to] of links) expect(resolveEntity(id, timeline, entities, year), `${id} in ${year}`).toBe(to)
  expect(drawnAs('peru-viceroyalty', timeline, entities, 1700)).toBe('spain')
  // nobody is recorded there yet: the later empire does not stand for it
  for (const id of ['x-buganda', 'x-ndebele', 'x-basutoland']) expect(resolveEntity(id, timeline, entities, 1800), id).toBe(id)
})

test('reloading a page, or opening a link made now, keeps the state it shows', () => {
  const wrong: string[] = []
  for (const [id, e] of Object.entries(entities)) {
    if (!e.spans?.length && !e.maps?.length) continue
    for (const year of dates) {
      const link = new URLSearchParams(linkTo(year, id).slice(1))
      const back = linkedState(link, timeline, entities, Number(link.get('y')))
      if (back !== id) wrong.push(`${id} in ${year}: ${back}`)
    }
  }
  expect(wrong).toEqual([])
  expect(linkTo(1066, null)).toBe('#y=1066')
  // a state that has since been renamed still opens
  expect(linkedState(new URLSearchParams('y=2010&s=x-swaziland'), timeline, entities, 2010)).toBe('x-eswatini')
  expect(linkedState(new URLSearchParams('y=2010&e=x-swaziland'), timeline, entities, 2010)).toBe('x-eswatini')
})

test('a state counted under an empire names the one that held its land', () => {
  const byEra = eras()
  const land = (id: string, year: number) => {
    const { rows, geometry } = byEra.find((e) => e.from <= year && year <= e.to)!
    const cells = new Set<number>()
    rows.forEach(([p, a, b], i) => {
      if (polityOf[p] === id && a <= year && year <= b) eachCell(geometry(i), (c: number) => void cells.add(c))
    })
    return cells
  }
  const km2 = (cells: Set<number>) => cells.values().reduce((sum, c) => sum + cellArea[Math.floor(c / 3600)], 0)
  const wrong: string[] = []
  let checked = 0
  for (const [id, list] of Object.entries(disputes.inside)) {
    const spans = entities[id].spans
    if (!spans?.length) continue
    for (const [from, to, holder, partly] of list) {
      const shares = []
      for (const year of dates.filter((d) => from <= d && d <= to)) {
        // its own land, on the nearest date it is recorded
        const own = land(id, spans.flat().reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a)))
        const share = km2(own.intersection(land(holder, year))) / km2(own)
        checked++
        shares.push(share)
        if (share < 0.45 || inSpans(spans, year)) wrong.push(`${id} in ${year}: ${holder} held ${Math.round(share * 100)}%`)
      }
      // "its land", or only "most of its land"
      const least = Math.min(...shares)
      if (partly ? least > 0.93 : least < 0.87) wrong.push(`${id} ${from}..${to}: ${holder} held ${Math.round(least * 100)}%, partly=${partly ?? 0}`)
    }
  }
  expect(wrong).toEqual([])
  expect(checked).toBeGreaterThan(100)
  // the cases that were wrong: nobody, or somebody else, held most of it
  const said = (id: string, year: number) => disputes.inside[id]?.find(([a, b]) => a <= year && year <= b)?.[2]
  expect([said('canada', 1920), said('bangladesh', 1947), said('brazil-colonial', 1830)]).toEqual(['britain', 'pakistan', 'brazil'])
  expect([said('australia', 1850), said('canada', 1900)]).toEqual([undefined, undefined])
  // said in every year until its own record begins, not only near a map that shows it
  for (const year of [1920, 1945, 1960]) expect(said('zambia', year), `zambia in ${year}`).toBe('british-africa')
  expect(disputes.inside['portuguese-africa'].find(([a]) => a === 1976)?.[3]).toBe(1)
})

test('a hatched state keeps its name while much of it is in view', () => {
  test.setTimeout(120_000)
  const kinds = new Map<number, { rows: [string, number, number | null, number | null][]; geometry: ReturnType<typeof unpack> }>()
  const peoplesOf = (year: number) => {
    const at = timeline.peoples.findLast((y) => y <= year)!
    if (!kinds.has(at)) {
      const file = json(`public/data/peoples/${at}.json`)
      kinds.set(at, { rows: file.rows, geometry: unpack(file) })
    }
    return kinds.get(at)!
  }
  const wrong: string[] = []
  let moved = 0
  for (const { from, to, rows, geometry } of eras())
    for (const year of dates.filter((d) => from <= d && d <= to)) {
      const states = rows.flatMap(([, a, b], i) => (a <= year && year <= b ? [geometry(i)] : []))
      const taken = new Uint8Array(3600 * 1800)
      const { rows: shown, geometry: shapeOf } = peoplesOf(year)
      shown.forEach(([id, area, lon, lat], i) => {
        if (entities[id]?.k !== 's' || inSpans(entities[id].spans, year) || lon === null || lat === null) return
        const shape = shapeOf(i)
        if (!states.some((s) => inShape([lon, lat], s))) return
        const spot = openSpot(shape, states)
        if (spot) {
          moved++
          if (!inShape(spot, shape) || states.some((s) => inShape(spot, s))) wrong.push(`${id} in ${year}: its name is on another state`)
          return
        }
        if (area < 1e5) return
        // measured on the grid: too little of it may be in view, and only that
        if (!taken[0]) {
          taken[0] = 1
          for (const s of states) eachCell(s, (c: number) => void (taken[c] = 1))
        }
        let [all, open] = [0, 0]
        eachCell(shape, (c: number, row: number) => {
          all += cellArea[row]
          if (!taken[c]) open += cellArea[row]
        })
        if (open > all * 0.5) wrong.push(`${id} in ${year}: ${Math.round((open / all) * 100)}% in view and no name`)
      })
    }
  expect(wrong).toEqual([])
  expect(moved).toBeGreaterThan(100)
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
    // a ruling on a difference that is no longer there would never be shown
    for (const year of [r.from, r.to]) expect(disputes.figures[r.id].some((f) => disputes.years[f[0]] === year), `${r.id} in ${year}`).toBe(true)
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

test('every city has dates, a place, an article, and one name for each year', () => {
  const places = json('public/data/cities.json') as { n: ByYear; x: number; y: number; f: number; t?: number; w?: string }[]
  const faults: string[] = []
  for (const { n, x, y, f, t, w } of places) {
    const who = valueIn(n, 2024)
    if (![f, t ?? 1].every((year) => Number.isInteger(year) && year !== 0) || f < -10000 || (t ?? 2024) > 2024 || f >= (t ?? 2024)) faults.push(`${who}: ${f} to ${t}`)
    if (Math.abs(x) > 180 || Math.abs(y) > 72) faults.push(`${who} at ${x}, ${y}`)
    // a title, not an address
    if (!w || /[/_]|^http/.test(w)) faults.push(`${who}: article ${w}`)
    const names = typeof n === 'string' ? [[f, n] as const] : n
    if (names[0][0] !== f) faults.push(`${who} has no name before ${names[0][0]}`)
    names.forEach(([from, name], i) => {
      if (/[,()/?\ufffd]| site$/i.test(name)) faults.push(`${who}: ${name}`)
      if (i && (from <= names[i - 1][0] || name === names[i - 1][1] || from > (t ?? 2024))) faults.push(`${who}: ${name} from ${from}`)
    })
  }
  expect(faults).toEqual([])
  expect(places.length).toBeGreaterThan(95)
  const on = (year: number) => places.filter((p) => p.f <= year && year <= (p.t ?? 2024)).map((p) => valueIn(p.n, year))
  expect(new Set(on(1700)).size).toBe(on(1700).length)
  expect(on(-500)).toEqual(expect.arrayContaining(['Byzantium', 'Athens', 'Thebes']))
  expect(on(1000)).toEqual(expect.arrayContaining(['Constantinople', 'Baghdad', 'Heian-kyō']))
  expect(on(2000)).toEqual(expect.arrayContaining(['Istanbul', 'Mexico City', "Xi'an", 'Kyoto']))
  // no name before the age that used it
  expect(on(-2000)).toEqual(expect.arrayContaining(['Homs', 'Ankara', 'Beirut']))
  expect(on(100)).toEqual(expect.arrayContaining(['Emesa', 'Ancyra', 'Berytus']))
  // the dig, not the nearest modern town
  for (const [name, lat, lon] of [['Harappa', 30.629, 72.864], ['Erlitou', 34.6925, 112.69], ['Murzuk', 25.911, 13.917]] as const) {
    const { x, y } = places.find((p) => p.n === name)!
    expect(Math.hypot((x - lon) * Math.cos((lat * Math.PI) / 180), y - lat) * 111, name).toBeLessThan(3)
  }
  // a page from before the names had years would print them as they are written here
  expect(readdirSync('public/data')).not.toContain('places.json')
  // gone by then
  expect(on(1700).filter((n) => ['Uruk', 'Angkor', 'Cahokia', 'Tenochtitlan', 'Knossos'].includes(n))).toEqual([])
})

test('map data stays under 7 MB', () => {
  const size = (dir: string): number =>
    readdirSync(dir, { withFileTypes: true }).reduce((s, f) => s + (f.isDirectory() ? size(`${dir}/${f.name}`) : statSync(`${dir}/${f.name}`).size), 0)
  expect(size('public/data') / 1048576).toBeLessThan(7)
})

test('the time axis keeps its last round year on a narrow screen', () => {
  const axis = makeAxis(timeline, 'linear')
  for (const width of [320, 360, 390, 430, 820]) {
    const at = (px: number) => Math.max(26, Math.min(width - 20, px))
    const room = (year: number) => formatYear(year).length * 2.75 + 5
    const px = (year: number) => axis.toUnit(year) * (width - 16) + 8
    const shown = ticks(timeline, px, width, 54, at, room)
    expect(shown, `${width}px`).toContain(2000)
    for (let i = 1; i < shown.length; i++)
      expect(at(px(shown[i])) - at(px(shown[i - 1])), `${shown[i - 1]} and ${shown[i]} at ${width}px`).toBeGreaterThanOrEqual(room(shown[i]) + room(shown[i - 1]))
  }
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

test('playback leaves time to read, and no century goes by faster than on the first version', () => {
  expect(SPEEDS).toEqual({ '½×': 4000, '1×': 2000, '2×': 1000, '4×': 500 })
  const { stops, peoples } = timeline
  // ms spent between two years, sharing each map's time over the years it covers
  const spent = (list: number[], hold: number, from: number, to: number) =>
    list.slice(1).reduce((ms, b, i) => {
      const a = list[i]
      return ms + (hold * Math.max(0, Math.min(b, to) - Math.max(a, from))) / (b - a)
    }, 0)
  // that one gave each of its maps 1.5 seconds, and ended in 2010
  const end = stops.find((y) => y >= 2010)!
  for (let from = -10000; from < 2010; from += 100) {
    const to = from < 2000 ? from + 100 : end
    expect(spent(stops, SPEEDS['1×'], from, to), `${from} to ${to}`).toBeGreaterThanOrEqual(spent(peoples, 1500, from, to))
  }
})

test('the recent scale lies halfway between real time and one step per change', () => {
  const [linear, recent] = [makeAxis(timeline, 'linear'), makeAxis(timeline, 'recent')]
  timeline.stops.forEach((year, i) => {
    expect(recent.toUnit(year)).toBeCloseTo((linear.toUnit(year) + i / timeline.stops.length) / 2, 6)
    expect(recent.toYear(recent.toUnit(year))).toBe(year)
  })
  // what it is for: the last five centuries get at least twice the room
  expect(1 - recent.toUnit(1500)).toBeGreaterThan(2 * (1 - linear.toUnit(1500)))
})

test('areas are given to three figures, and shares to two', () => {
  expect(formatArea(3_260_091)).toBe('3.26 million km²')
  expect(formatArea(999_600)).toBe('1 million km²')
  expect(formatArea(13_045_000)).toBe('13 million km²')
  expect(formatArea(543_210)).toBe('543,000 km²')
  expect(formatArea(861)).toBe('861 km²')
  // a state that is there never has 0% of the land
  expect([formatShare(0.12), formatShare(0.018), formatShare(0.0002)]).toEqual(['12%', '1.8%', 'under 0.1%'])
})

test('a band thick enough to see is drawn in its own colour, however briefly it lasted', () => {
  const bands = stackBands(timeline)
  const missing: string[] = []
  for (const mode of ['linear', 'recent'] as const)
    for (const [width, breadth] of [[390, 208], [1440, 238]]) {
      const axis = makeAxis(timeline, mode)
      const frame = layoutFrame(timeline, (y) => axis.toUnit(y) * width, width)
      for (const band of bands) {
        const drawn = legible(band, frame, breadth, 2)
        dates.forEach((year, d) => {
          if ((band.a1[d] - band.a0[d]) * breadth >= LINED && !drawn.some(([from, to]) => from <= d && d <= to))
            missing.push(`${band.id} in ${year} at ${width}px, ${mode}`)
        })
      }
    }
  expect(missing).toEqual([])
})

test('every event can be opened, and zoomed in every named band has its name', () => {
  const axis = makeAxis(timeline, 'recent')
  const bands = stackBands(timeline)
  // a finger on a phone, a mouse on a laptop: as Ribbon.tsx has them
  for (const [extent, reach, apart] of [[390, 22, 14], [1400, 10, 3]]) {
    const project = (v: { from: number; to: number }) => (y: number) => ((axis.toUnit(y) - v.from) / (v.to - v.from)) * extent
    for (const e of events) {
      let view = FULL_VIEW
      for (let step = 0; ; step++) {
        const px = project(view)
        const years = eventsNear(events, px, px(e.y), reach, apart).map((near) => near.y)
        expect(years, `${e.t} at ${extent}px`).toContain(e.y)
        if (years.every((y) => y === e.y)) break
        expect(step, `${e.t} at ${extent}px`).toBeLessThan(6)
        view = viewOfYears(axis, Math.min(...years), Math.max(...years))
        expect(zoomOf(view)).toBeLessThanOrEqual(MAX_ZOOM + 1e-6)
      }
    }
  }
  const unnamed = new Set(bands.filter((b) => b.runs.length && b.id !== '_other').map((b) => b.id))
  const extent = 1388
  for (const zoom of [1, 4, 16, 60, 240])
    for (let from = 0; from < 1 && unnamed.size; from += 0.5 / zoom) {
      const view = { from, to: from + 1 / zoom }
      const frame = layoutFrame(timeline, (y) => ((axis.toUnit(y) - view.from) / (view.to - view.from)) * extent, extent)
      const text = (id: string) => entities[id].s ?? entities[id].n
      const options = { extent, start: 38, breadth: 238, sizes: [30, 24, 20, 17, 15, 13, 12], text, width: (t: string, size: number) => t.length * size * 0.46, tags: zoom >= 1.8 }
      for (const name of fitNames(bands, frame, options)) unnamed.delete(name.id)
    }
  expect([...unnamed]).toEqual([])
})

test('zoomed in, a thin band along the edge has its name too', () => {
  // these are thinner there than a tag is high, and lie at the top or the bottom
  const axis = makeAxis(timeline, 'recent')
  const bands = stackBands(timeline)
  const thin: string[] = []
  for (const from of [0, 0.25, 0.5]) {
    const frame = layoutFrame(timeline, (y) => (axis.toUnit(y) - from) * 2 * 1388, 1388)
    const options = { extent: 1388, start: 38, breadth: 238, sizes: [12], text: (id: string) => entities[id].s ?? entities[id].n, width: (t: string, size: number) => t.length * size * 0.46, tags: true }
    for (const n of fitNames(bands, frame, options)) {
      if (!n.tag) continue
      // a tag is 18 px high
      expect(n.y - 9 >= 38 - 1e-6 && n.y + 9 <= 38 + 238 + 1e-6, `${n.text} lies inside`).toBe(true)
      if (n.y < 38 + 9.1 || n.y > 38 + 238 - 9.1) thin.push(n.id)
    }
  }
  expect(thin).toEqual(expect.arrayContaining(['maya', 'aksum', 'inca', 'kush']))
})

test('Focus draws every state at its largest, and says when it leaves dates out', () => {
  for (const id of states) {
    const all = dates.filter((d) => inSpans(entities[id].spans, d))
    const { dates: traced, whole } = focusDates(timeline, id, entities[id].spans)
    expect(traced.filter((d, i) => all.includes(d) && !(d <= traced[i - 1])), `${id}: up to 24 of its dates, in order`).toHaveLength(Math.min(24, all.length))
    // one for every time that its land changed, or it does not say that it is all the land
    const runs = timeline.series[id].flatMap((from, i, r) => (i % 3 ? [] : [[dates[from], dates[r[i + 1]]]]))
    expect(runs.every(([from, to]) => traced.some((d) => from <= d && d <= to)), `${id}: each of its ${runs.length} extents`).toBe(whole)
    expect(whole, id).toBe(all.length <= 24 || runs.length <= 24)
    // the peak that the details give for it
    const peak = areaAt(timeline, id, entities[id].peakYear!)
    expect(peak, id).toBeGreaterThan(0)
    expect(Math.max(...traced.map((d) => areaAt(timeline, id, d))), `${id}: the peak of ${entities[id].peakYear}`).toBe(peak)
  }
})

test('Focus on Greece shades Smyrna and East Thrace, which it held for three years', () => {
  const traced = focusDates(timeline, 'greece-modern', entities['greece-modern'].spans).dates
  const land = eras().flatMap(({ rows, geometry }) => rows.flatMap(([polity, from, to], i) => (polityOf[polity] === 'greece-modern' && traced.some((d) => from <= d && d <= to) ? [geometry(i)] : [])))
  for (const at of [[27.3, 38.4], [27, 41.3], [23.7, 38.1]]) expect(land.some((shape) => inShape(at, shape)), `${at}`).toBe(true)
  expect(land.some((shape) => inShape([32.8, 39.9], shape)), 'but not Ankara').toBe(false)
})
