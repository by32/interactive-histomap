import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { basemapClassifier, correctNames, earlyNameProblems } from '../scripts/data/names.mjs'
import { parsePolities } from '../src/data/polities'
import { unpack } from '../src/data/eras'
import { buildSearch, onMap, search } from '../src/lib/search'
import { inShape } from '../src/lib/shapes'
import { makeTimeline } from '../src/lib/time'
import { linkedState, resolveEntity } from '../src/lib/urlState'
import type { EntityIndex } from '../src/types'

// The names of peoples and early states, which come from historical-basemaps with
// the corrections in scripts/corrections.json.
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const entities: EntityIndex = json('public/data/entities.json')
const timeline = makeTimeline(json('public/data/timeline.json'))
const { names } = json('scripts/corrections.json')
const peoples = (year: number) => {
  const file = json(`public/data/peoples/${year}.json`)
  const geometry = unpack(file)
  return (file.rows as [string][]).map(([id], i) => ({ id, shape: geometry(i) }))
}
const maps = new Map(timeline.peoples.map((year) => [year, peoples(year)]))
/** the peoples and hatched states drawn at a place, by name */
const at = (lon: number, lat: number, year: number) => maps.get(year)!.filter(({ shape }) => inShape([lon, lat], shape)).map(({ id }) => entities[id].n)

test('Mitanni is on no map before 1500 BC', () => {
  const { spans, maps: drawn = [] } = entities.mitanni
  expect(Math.min(...spans!.flat(), ...drawn)).toBe(-1500)
  expect(Object.values(entities).filter((e) => /mitanni/i.test(e.n))).toHaveLength(1)
  expect([-5000, -4000, -3000, -2000].map((year) => at(43.15, 36.36, year))).toEqual([['Ubaid'], ['Late Chalcolithic Syria and Upper Mesopotamia'], ['Ninevite 5 culture'], ['Hurrian kingdoms']])
})

test('nobody is drawn on an island before people reached it', () => {
  // the last map before anyone is generally thought to have lived there
  const empty: [string, number, number, number][] = [
    ['North Island, New Zealand', 175.8, -38.6, 1200],
    ['South Island, New Zealand', 170.3, -44, 1200],
    ['Madagascar', 46.8, -19.5, 400],
    ['southern Madagascar', 45.5, -23.5, 400],
    ['Tenerife', -16.6, 28.25, -1500],
    ['Spitsbergen', 16, 78.5, 1500],
  ]
  const wrong = empty.flatMap(([place, lon, lat, until]) =>
    timeline.peoples.filter((year) => year <= until).flatMap((year) => at(lon, lat, year).map((name) => `${place} in ${year}: ${name}`)),
  )
  expect(wrong).toEqual([])
  // the places are on land: later peoples are drawn there
  expect([at(175.8, -38.6, 1500), at(46.8, -19.5, 800)].map((n) => n.length)).toEqual([1, 1])
})

test('every name on a BC map falls within its accepted dates, or says why not', () => {
  const early = json('scripts/early-names.json')
  const drawn = Object.values(entities).flatMap((e) => (e.maps ?? []).map((year) => ({ year, name: e.n })))
  expect(drawn.filter((d) => d.year < 0).length).toBeGreaterThan(650)
  expect(earlyNameProblems({ ...early, under: {} }, drawn)).toEqual([])
  for (const { source } of [...Object.values<{ source: string[] }>(early.dates), ...early.notes]) for (const url of source) expect(url).toMatch(/^https:\/\//)
})

test('the check of early names finds a name that is too early, too late, unknown or under another state', () => {
  const list = { dates: { Uruk: { from: -4000, to: -3100 } }, plain: ['Farmers'], notes: [{ name: 'Uruk', from: -3000, to: -3000 }], under: { Kerma: 'the older name' } }
  const good = [{ year: -4000, name: 'Uruk' }, { year: -3000, name: 'Uruk' }, { year: -5000, name: 'Farmers' }, { year: 500, name: 'Anyone' }]
  const kerma = { year: -4000, name: 'Uruk', said: ['Kerma'] }
  expect(earlyNameProblems(list, [...good, kerma])).toEqual([])
  const found = (...drawn: { year: number; name: string; said?: string[] }[]) => earlyNameProblems(list, [...good, kerma, ...drawn])
  expect(found({ year: -5000, name: 'Uruk' })).toEqual([expect.stringContaining('Uruk on the map of 5000 BC is outside its accepted dates')])
  expect(found({ year: -2000, name: 'Uruk' })).toEqual([expect.stringContaining('outside')])
  expect(found({ year: -2000, name: 'Ur' })).toEqual([expect.stringContaining('no accepted dates')])
  expect(found({ year: -4000, name: 'Uruk', said: ['Elam'] })).toEqual([expect.stringContaining('is called "Elam" in the source')])
  // and lists that no longer match the maps
  expect(earlyNameProblems(list, [{ year: -4000, name: 'Uruk' }])).toHaveLength(3)
})

test('a correction can rename or remove one piece of a shape and leave the rest', () => {
  const square = (x: number, y: number) => [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]]
  const feature = (NAME: string | null, coordinates: number[][][][], SUBJECTO?: string) => ({ type: 'Feature', properties: { NAME, SUBJECTO }, geometry: { type: 'MultiPolygon', coordinates } })
  const entries = [
    { from: -100, to: 100, whereName: 'A', within: [0, 0, 2, 2], set: { NAME: 'B' }, kind: 'c' },
    { from: -100, to: 100, whereName: 'A', within: [10, 0, 12, 2], drop: true },
    { from: 0, to: 100, whereName: ['A', 'C'], set: { NAME: 'D' }, kind: 's' },
    { from: -100, to: 100, whereName: 'B', set: { NAME: 'never: B is itself a corrected name' } },
  ]
  const shape = () => [feature('A', [square(0, 0), square(10, 0), square(20, 0)]), feature(null, [square(30, 0)], 'C')]
  const seen = (year: number, used?: Set<unknown>) =>
    correctNames(shape(), entries, year, used).map((f: { properties: Record<string, string | null>; geometry: { coordinates: number[][][][] }; kind?: string }) => [f.properties.NAME ?? f.properties.SUBJECTO, f.kind, f.geometry.coordinates.map((p) => p[0][0][0])])
  // each piece stays where its shape was in the list, since the first of two shapes that match is the one drawn
  expect(seen(-50)).toEqual([['A', undefined, [20]], ['B', 'c', [0]], ['C', undefined, [30]]])
  expect(seen(50)).toEqual([['B', 'c', [0]], ['D', 's', [20]], ['D', 's', [30]]])
  expect(seen(200)).toHaveLength(2)
  // and every name an entry lists is accounted for
  const used = new Set()
  seen(-50, used)
  expect([...used]).toEqual(['0|a', '1|a'])
  seen(50, used)
  expect([...used]).toEqual(['0|a', '1|a', '2|a', '2|c'])
})

test('a corrected name says whether it is a state, whatever that name means elsewhere', () => {
  const classify = basemapClassifier(json('scripts/curation.json'))
  const here = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }
  const as = (NAME: string, year: number, kind?: string) => classify({ NAME }, year, here, kind)
  expect(as('Hittites', -1500)).toMatchObject({ eid: 'hittites', kind: 's' })
  expect(as('Hittites', -2000, 'c')).toMatchObject({ eid: 'z-hittites', nm: 'Hittites', kind: 'c' })
  expect(as('Canaan', -2000, 's')).toMatchObject({ eid: 'x-canaan', nm: 'Canaan', kind: 's' })
})

test('every corrected name is on its map, with a reason and a reference', () => {
  const onMaps = new Set(Object.values(entities).flatMap((e) => [e.n, ...(e.also ?? []).map(([n]) => n)]))
  for (const { whereName, set, drop, note, source, from, to } of names) {
    const what = `${whereName} ${from}`
    expect(note, what).toMatch(/^[A-Z"].*\.$/)
    expect(source.length, what).toBeGreaterThan(0)
    for (const url of source) expect(url, what).toMatch(/^https:\/\//)
    expect(from, what).toBeLessThanOrEqual(to)
    if (set && !drop) expect(onMaps.has(set.NAME) || entitiesFor(set.NAME), `${what}: ${set.NAME}`).toBeTruthy()
  }
})
/** a name that leads to a state with a name of its own */
const entitiesFor = (name: string) => search(buildSearch(timeline, entities, parsePolities(json('public/data/polities.json'))), name).length

test('the names that were wrong are right now, and the places they covered', () => {
  const places: [string, number, number, [number, string[]][]][] = [
    ['Caral, Peru', -77.52, -10.89, [[-5000, ['Early fishers, foragers and farmers']], [-4000, ['Norte Chico']]]],
    ['the Congo basin', 21, 1, [[-8000, ['Hunter-gatherers']]]],
    ['Nanjing', 118.9, 32, [[-1500, ['Hushu and Maqiao cultures']]]],
    ['Quebec City', -71.4, 47, [[1783, ['British America']]]],
    ['Kano', 8.6, 11.9, [[1492, ['Hausa States']]]],
    ['Sinai', 33.8, 29.2, [[-1000, ['Sinai nomads']]]],
    ['Great Zimbabwe', 30.9, -20.3, [[1100, ['Zimbabwe Plateau chiefdoms']], [1300, ['Great Zimbabwe']]]],
    ['Fort Myers, Florida', -81.6, 26.4, [[1400, ['Caloosahatchee culture']], [1492, ['Calusa']]]],
    ['Guadeloupe', -61.6, 16.2, [[1492, ['Kalinago (Island Carib)']]]],
    ['Ife', 4.56, 7.48, [[1783, ['Yoruba kingdoms']], [1800, ['Yoruba kingdoms']]]],
    ['Lilongwe', 33.7, -14, [[1815, ['Maravi chiefdoms']], [1880, ['Chewa and Ngoni peoples']]]],
    ['the upper Zambezi', 24.5, -12.3, [[1880, ['Lozi']]]],
    ['Berlin', 13.4, 52.5, [[1000, ['Polabian Slavs']], [1100, ['Polabian Slavs, Pomeranians and Prussians']]]],
    ['Benin City', 5.6, 6.3, [[1700, ['Kingdom of Benin']], [1800, ['Kingdom of Benin']]]],
    ['Kigali', 30, -2, [[1815, ['Rwanda']]]],
    ['Guwahati', 91.7, 26.1, [[1200, ['Kingdoms of Assam']]]],
    ['Arica, Chile', -70, -18.5, [[-1000, ['Chinchorro culture']], [-700, ['Azapa culture']], [-500, ['Alto Ramírez culture']]]],
    ['south-west Greenland', -47, 61, [[300, []], [1100, ['Norse Greenland']]]],
    // the rest of a shape that lost one piece: Madagascar, New Zealand and Jamaica were taken off these
    ['the Kalahari', 22, -23, [[-1500, ['Hunter-gatherers, herders and early farmers']], [100, ['Bantu and Khoisan peoples']]]],
    ['Caracas', -66.9, 10, [[-500, ['Caribbean hunter-gatherers']]]],
    // these were hidden by a nameless shape, by a copy of the same shape, or by the simplifying of small islands
    ['Taiwan', 121, 23.8, [[-2000, ['Austronesians']]]],
    ['Shikoku', 133.5, 33.8, [[-1500, ['Jōmon']]]],
    ['Cape Breton', -60.6, 46.2, [[-500, ['Eastern North American hunter-gatherers']]]],
    ['the Niger', 5, 9, [[800, ['West and East African farmers and herders']]]],
    ['Marajó', -49.7, -1, [[1492, ['Amazonian farmers, fishers and foragers']]]],
    ['Suriname', -56, 4.5, [[1783, ['Dutch Guiana']]]],
    ['Toliara, Madagascar', 45, -22.5, [[1783, ['Malagasy']], [1800, ['Malagasy']]]],
  ]
  for (const [place, lon, lat, years] of places) for (const [year, expected] of years) expect(at(lon, lat, year), `${place} in ${year}`).toEqual(expected)
})

test('archaeological cultures and peoples are not drawn as states', () => {
  const states = Object.values(entities).filter((e) => e.k === 's').map((e) => e.n)
  for (const name of ['Paracas culture', 'Copena', 'Miller culture', 'Taino', 'Beothuk', 'Tuaregs', 'Norte Chico']) {
    expect(Object.values(entities).some((e) => e.k === 'c' && e.n === name), name).toBe(true)
    expect(states).not.toContain(name)
  }
})

test('a state both sources draw under different names is on the map once', () => {
  for (const [hatched, counted, before, during] of [['x-kanauj', 'kanauj', 720, 740], ['x-han-zhao', 'china-divided', 300, 310], ['x-oyo', 'benin-oyo', 1605, 1615]] as const) {
    expect(onMap(entities[hatched], timeline, before), `${hatched} in ${before}`).toBe(true)
    expect(onMap(entities[hatched], timeline, during), `${hatched} in ${during}`).toBe(false)
    // and a link to the hatched one opens the one that is counted
    expect([before, during].map((year) => resolveEntity(hatched, timeline, entities, year))).toEqual([hatched, counted])
  }
})

test('a search for a state opens the state itself, not a larger one that has it inside', () => {
  const [first] = search(buildSearch(timeline, entities, parsePolities(json('public/data/polities.json'))), 'Wu')
  expect([first.name, first.alias, first.year < -480]).toEqual(['Wu', undefined, true])
})

test('old links to a corrected name open what the land is called now', () => {
  const links: [string, number, string][] = [
    // the state itself still exists: its panel says when it first appears
    ['mitanni', -3000, 'mitanni'],
    ['sokoto', 1700, 'sokoto'],
    // these are gone, or stood for something else on some maps
    ['norte-chico', -5000, 'z-early-fishers-foragers-and-farmers'],
    ['norte-chico', -3000, 'z-norte-chico'],
    ['x-minoan', -4000, 'z-neolithic-crete'],
    ['x-hausa-states', 1700, 'x-hausa-states'],
    ['z-thai', -2000, 'z-early-farmers-of-china'],
    ['x-great-zimbabwe', 1300, 'x-great-zimbabwe'],
    ['x-quebec', 1783, 'british-americas'],
    ['x-alwa', 1000, 'kush'],
    ['x-klachuris', 1100, 'x-kalachuris'],
    ['x-dutch-cape-colony', 1715, 'dutch-colonies'],
    ['x-africa', 1790, 'x-yoruba-kingdoms'],
    ['z-seminole', 1492, 'z-calusa'],
    // between two maps the nearer one is shown, so the link follows that one
    ['x-minoan', -2600, 'z-minoan-civilization'],
    ['x-minoan', -2200, 'x-minoan-crete'],
    ['norte-chico', -4200, 'z-norte-chico'],
    ['x-porter', 175, 'z-porter-culture'],
    ['x-bulgars', 600, 'z-bulgars'],
    ['x-bulgars', 670, 'bulgaria'],
    ['karluk', 700, 'z-karluks'],
    ['karluk', 900, 'karakhanid'],
  ]
  for (const [id, year, to] of links) expect(resolveEntity(id, timeline, entities, year), `${id} in ${year}`).toBe(to)
  // a state kept only for its old name is drawn in no year, so a link does not stop there
  const link = (id: string, year: number) => linkedState(new URLSearchParams(`y=${year}&s=${id}`), timeline, entities, year)
  expect([link('x-shuar', 1300), link('karluk', 700), link('mitanni', -3000)]).toEqual(['z-shuar', 'z-karluks', 'mitanni'])
})

test('a link to any name that was corrected opens something that is on the map that year', () => {
  // over the years in which each was drawn before its name was corrected
  const drawn = (id: string | null, year: number) => id !== null && onMap(entities[id], timeline, year)
  for (const [id, from, to] of [['x-minoan', -4500, -1750], ['norte-chico', -6500, -1750], ['x-cycladic', -4500, -1750], ['z-semites', -4500, -1750], ['z-celtiberians', -850, -600], ['x-porter', -150, 550]] as const)
    for (let year = from + 1; year < to; year += 7) if (year) expect(drawn(resolveEntity(id, timeline, entities, year), year), `${id} in ${year}`).toBe(true)
})
