import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import type { MultiPolygon, Position } from 'geojson'
import { unpack, type PackedShapes } from '../src/data/eras'
import { parsePolities } from '../src/data/polities'
import { middleOf, placeMapNames, type Box, type Lands, type MapName, type PlacedName, type Screen } from '../src/lib/mapNames'
import { extentOf, inShape, openSpot, type Corners } from '../src/lib/shapes'
import { inSpans, makeTimeline, peoplesYear, recordSpan } from '../src/lib/time'
import type { EntityIndex } from '../src/types'

// The names on the world map, placed for every date there is and checked against the
// shapes themselves: a name has to be legible, and has to lie on the state it names.
const json = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, 'utf8'))
const timeline = makeTimeline(json('timeline.json'))
const entities = json('entities.json') as EntityIndex
const polities = parsePolities(json('polities.json'))
const places = json('places.json') as { x: number; y: number; f: number; t?: number }[]

// ---------- the map of a year, as MapView.tsx puts it together ----------

type Drawn = { label: Position | null; km2: number; geometry: () => MultiPolygon }
type State = Drawn & { polity: number; from: number; to: number }
type People = Drawn & { id: string }
const loaded = new Map<string, unknown[]>()
function shapesIn<T extends Drawn>(name: string, read: (row: never[]) => Omit<T, 'geometry'>): T[] {
  if (!loaded.has(name)) {
    const file = json(name) as PackedShapes
    const geometry = unpack(file)
    loaded.set(name, file.rows.map((row, i) => ({ ...read(row as never[]), geometry: () => geometry(i) })))
  }
  return loaded.get(name) as T[]
}
const point = (x: number | null, y: number): Position | null => (x === null ? null : [x, y])
const statesIn = (year: number) => {
  const era = timeline.eras.find(([from, to]) => from <= year && year <= to)
  if (!era) return []
  return shapesIn<State>(`states/${era[0]}.json`, ([polity, from, to, km2, x, y]) => ({ polity, from, to, km2, label: point(x, y) })).filter(
    (s) => s.from <= year && year <= s.to,
  )
}
const peoplesIn = (year: number) =>
  shapesIn<People>(`peoples/${year}.json`, ([id, km2, x, y]) => ({ id, km2, label: point(x, y) }))

const coast = json('land.json') as Topology<Record<string, GeometryCollection>>
const land = feature(coast, Object.values(coast.objects)[0]).features.flatMap(({ geometry: g }) =>
  g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [],
)
const bare = { kind: 'land' as const, shape: { geometry: (): MultiPolygon => ({ type: 'MultiPolygon', coordinates: land }) } }

const maps = new Map<number, { names: MapName[]; lands: Lands }>()
function mapOf(year: number): { names: MapName[]; lands: Lands } {
  const known = maps.get(year)
  if (known) return known
  const mapYear = recordSpan(timeline, year)[0]
  const states = statesIn(mapYear)
  const here = peoplesIn(peoplesYear(timeline, year)).filter((p) => entities[p.id] && !inSpans(entities[p.id].spans, mapYear))
  const kindOf = (p: People) => (entities[p.id].k === 's' ? 'b' : 'c')
  const counted = states.map((s) => s.geometry())
  const map = {
    names: [
      ...states.map((s): MapName => {
        const { entity: id, label: n } = polities[s.polity]
        return { id, n, km2: s.km2, at: s.label ?? middleOf(s), kind: 's', shape: s }
      }),
      ...here.flatMap((p): MapName[] => {
        const covered = p.label && kindOf(p) === 'b' && counted.some((g) => inShape(p.label!, g))
        const at = covered ? openSpot(p.geometry(), counted) : p.label
        return at ? [{ id: p.id, n: entities[p.id].s ?? entities[p.id].n, km2: p.km2, at, kind: kindOf(p), shape: p }] : []
      }),
    ],
    lands: [
      bare,
      ...(['c', 'b'] as const).flatMap((kind) => here.filter((p) => kindOf(p) === kind).map((shape) => ({ kind, shape }))),
      ...states.map((shape) => ({ kind: 's' as const, shape })),
    ],
  }
  maps.set(year, map)
  return map
}

// ---------- a screen, with the Web Mercator projection standing in for the map ----------

/** widths of the letters of Instrument Sans Medium, in hundredths of the type size */
const LETTERS = '0̣̱̀̂̄̓ 24\' 25Iijlìíîïĩīƚɨɫị 26,.:‘’ 28łʻʼ꞉ 33 36f 38r 391t 42()[ 44/Jʰⁿ 48sśš 50-z 53vyý 54cçč 557akàáâãäāąɁʔ 57exèéêëēěʌạ 598LoòóôöøōȽəʷệ– 60Fuúüũơβḥ 616bdghnpqñŋ 62SŠḍ 63EZÉư 64B 66PRTƛ 670 69Y 70KX 71UÚ 73AHNVÁÂÑȻ 74CĆ 75D 76&GĐṈ 78w 79OÓ 80Q 90M 93m 109W'
const WIDTHS = new Map<string, number>([[' ', 20]])
for (const [, width, letters] of LETTERS.matchAll(/(\d{1,2}(?=\D)|\d{2}(?=\d\D|\d )|109)(\S+)/g)) for (const letter of letters) WIDTHS.set(letter, Number(width))
const width = (text: string) => [...text].reduce((sum, letter) => sum + (WIDTHS.get(letter) ?? 55), 0) / 100

interface Size { w: number; h: number; zoom: number; middle: Position; covered: Box[] }
/** the map in a window of 1440 x 900 and of 390 x 844, with what floats over it */
const DESKTOP: Size = {
  w: 1440, h: 540, zoom: Math.log2(1440 / 512), middle: [0, 28],
  covered: [[16, 16, 436, 64], [1388, 435, 1424, 507], [1128, 517, 1440, 540], [24, 400, 352, 526]],
}
const PHONE: Size = {
  w: 390, h: 506, zoom: 1.4, middle: [38, 25],
  covered: [[8, 8, 382, 64], [338, 385, 382, 473], [78, 483, 390, 506], [16, 377, 232, 466]],
}
/** the view the map shows until 551 BC */
const FIRST: Size = { ...DESKTOP, zoom: 3.16, middle: [68.5, 28] }
const northing = (lat: number) => 0.5 - Math.atanh(Math.sin((lat * Math.PI) / 180)) / (2 * Math.PI)
function screenOf({ w, h, zoom, middle, covered }: Size, year: number): Screen {
  const world = 512 * 2 ** zoom
  const [left, top] = [w / 2 - (middle[0] / 360 + 0.5) * world, h / 2 - northing(middle[1]) * world]
  const toPx = ([lon, lat]: Position): [number, number] => [left + (lon / 360 + 0.5) * world, top + northing(lat) * world]
  const fromPx = (x: number, y: number): Position => [
    ((x - left) / world - 0.5) * 360,
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y - top)) / world))) * 180) / Math.PI,
  ]
  const cities = places.filter((p) => year >= p.f && (p.t === undefined || year <= p.t)).map((p) => toPx([p.x, p.y]))
  return { w, h, zoom, toPx, fromPx, covered, cities, width }
}

const placed = (year: number, size: Size, selected: string | null = null) => {
  const { names, lands } = mapOf(year)
  const screen = screenOf(size, year)
  const result = placeMapNames(names, lands, screen, selected)
  const seen = result.names.filter(({ box }) => box[2] > 0 && box[0] < size.w && box[3] > 0 && box[1] < size.h)
  return { ...result, seen, lands, screen }
}

type Part = { west: number; south: number; east: number; north: number; rings: Position[][] }
const split = new WeakMap<object, Part[]>()
/** the parts of a shape, each with the box it lies in */
const partsOf = (shape: { geometry: () => MultiPolygon }): Part[] => {
  if (!split.has(shape))
    split.set(shape, shape.geometry().coordinates.map((rings) => {
      const [xs, ys] = [rings[0].map(([x]) => x), rings[0].map(([, y]) => y)]
      return { west: Math.min(...xs), south: Math.min(...ys), east: Math.max(...xs), north: Math.max(...ys), rings }
    }))
  return split.get(shape)!
}
/** where borders cross a line of latitude */
const crossings = (rings: Position[][], lat: number) =>
  rings.flatMap((ring) =>
    ring.flatMap(([x, y], i) => {
      const [px, py] = ring[i ? i - 1 : ring.length - 1]
      return y > lat !== py > lat ? [x + ((px - x) * (lat - y)) / (py - y)] : []
    }),
  )
/** the share of a name's box on some other state, or on the one given, from points all over it */
function astray({ name, box }: PlacedName, lands: Lands, screen: Screen, only?: object): number {
  const [nw, se] = [screen.fromPx(box[0], box[1]), screen.fromPx(box[2], box[3])]
  const near = lands.flatMap(({ kind, shape }) =>
    kind === 's' || kind === 'b'
      ? partsOf(shape).filter((p) => p.west < se[0] && p.east > nw[0] && p.south < nw[1] && p.north > se[1]).map(({ rings }) => ({ rings, shape }))
      : [],
  )
  const [across, down] = [40, 16]
  let other = 0
  for (let j = 0.5; j < down; j++) {
    const lat = screen.fromPx(0, box[1] + (j * (box[3] - box[1])) / down)[1]
    const row = near.map(({ rings, shape }) => ({ shape, borders: crossings(rings, lat) }))
    for (let i = 0.5; i < across; i++) {
      const lon = nw[0] + (i * (se[0] - nw[0])) / across
      const top = row.findLast(({ borders }) => borders.filter((x) => x < lon).length % 2)
      if (top && (only ? top.shape === only : top.shape !== name.shape)) other++
    }
  }
  return other / (across * down)
}

for (const [where, size, until] of [['at every date, on a desktop', DESKTOP], ['at every date, on a phone', PHONE], ['in the close view of the first states', FIRST, -551]] as const)
  test(`names keep to their own land and clear of each other ${where}`, () => {
    test.setTimeout(120_000)
    const faults: string[] = []
    for (const year of timeline.stops) {
      if (until && (year < timeline.dates[0] || year > until)) continue
      const { seen, leaders, lands, screen } = placed(year, size)
      seen.forEach((a, i) => {
        const who = `${year} ${a.name.n}`
        if (astray(a, lands, screen) > 1 / 3) faults.push(`${who} lies on another state`)
        if (a.size < 10) faults.push(`${who} is set too small`)
        const [x0, y0, x1, y1] = a.box
        if (x0 < 0 || y0 < 0 || x1 > size.w || y1 > size.h) faults.push(`${who} is cut by the edge`)
        const meets = (b: Box) => x0 < b[2] && b[0] < x1 && y0 < b[3] && b[1] < y1
        if (size.covered.some(meets)) faults.push(`${who} is under a control`)
        for (const b of seen.slice(i + 1)) if (meets(b.box)) faults.push(`${who} covers ${b.name.n}`)
      })
      for (const [from, to] of leaders) {
        const [[ax, ay], [bx, by]] = [screen.toPx(from), screen.toPx(to)]
        for (let t = 0; t <= 1; t += 0.05)
          // a ring is at most 4 px across its middle, and 8 px more are kept free
          if (screen.cities.some(([x, y]) => Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) < 11)) {
            faults.push(`${year}: the line at ${Math.round(ax)}, ${Math.round(ay)} runs into a city`)
            break
          }
      }
    }
    expect(faults).toEqual([])
  })

test('the great powers of 1900 are named, and each on its own land', () => {
  const { seen, lands, screen } = placed(1900, DESKTOP)
  const names = seen.map(({ name }) => name.n)
  expect(names).toEqual(expect.arrayContaining(['French Third Republic', 'United Kingdom', 'Austria-Hungary', 'German Empire', 'Belgian Congo']))
  const africa = seen.find(({ name }) => name.n === 'French Africa')!
  const congo = seen.find(({ name }) => name.n === 'Belgian Congo')!
  expect(astray(africa, lands, screen, congo.name.shape)).toBe(0)
})

test('the map names no fewer states than the version before it', () => {
  // drawn by that version in a window of 1440 x 900, counted with queryRenderedFeatures
  for (const [year, before] of [[1500, 44], [1700, 36], [1900, 42]])
    expect(placed(year, DESKTOP).seen.filter(({ name }) => name.kind === 's').length, `states named in ${year}`).toBeGreaterThanOrEqual(before)
})

test('with the world on screen twice, a state is named on the copy that nothing covers', () => {
  // British Africa selected in 1900: the copy of America nearest the middle is behind the details
  const TWICE: Size = {
    w: 1440, h: 540, zoom: Math.log2(972 / 512), middle: [75, 25],
    covered: [[16, 16, 436, 64], [992, 435, 1028, 507], [732, 517, 1044, 540], [1044, 16, 1424, 524], [16, 345, 341, 526]],
  }
  const { names, screen } = placed(1900, TWICE)
  const [lon, lat] = names.find(({ name }) => name.n === 'United States')!.at
  expect(lon > -125 && lon < -70 && lat > 28 && lat < 49, `United States at ${lon}, ${lat}`).toBe(true)
  // and no copy of any name shows from under the edge of a control
  const world = 512 * 2 ** screen.zoom
  const cut = names.filter(({ box: [x0, y0, x1, y1] }) =>
    [-world, 0, world].some((c) =>
      TWICE.covered.some(([a, b, d, e]) => {
        const meets = x0 + c < d && a < x1 + c && y0 < e && b < y1
        return meets && !(x0 + c >= a && y0 >= b && x1 + c <= d && y1 <= e)
      }),
    ),
  )
  expect(cut.map(({ name }) => name.n)).toEqual([])
})

test('no name shows through the year or the notes over it', () => {
  // the year lets the map through, so a name behind it would be read with it
  const under: string[] = []
  for (const [w, h, zoom] of [[1440, 540, Math.log2(1440 / 512)], [1920, 700, 0.6], [1280, 420, 0.6]])
    for (const year of [-600, 1300, 1500, 1700, 1900]) {
      const bottom = h - 14
      const notes: Box[] = [[16, bottom - 200, 200, bottom - 154], [24, bottom - 140, 290, bottom - 60], [16, bottom - 50, 320, bottom]]
      const { names, lands } = mapOf(year)
      const screen = { ...screenOf({ w, h, zoom, middle: [0, 28], covered: [[16, 16, 436, 64], ...notes] }, year), seeThrough: notes }
      const world = 512 * 2 ** zoom
      for (const { name, box } of placeMapNames(names, lands, screen, null).names)
        for (const copy of [-2, -1, 0, 1, 2])
          if (notes.some((n) => box[0] + copy * world < n[2] && n[0] < box[2] + copy * world && box[1] < n[3] && n[1] < box[3]))
            under.push(`${name.n} in ${year} at ${w}px`)
    }
  expect(under).toEqual([])
})

test('a name is not moved to an outpost while the country itself is on screen', () => {
  // in 1943 Iceland is recorded with the United States, here with only its coast in view on a phone
  const { names, lands } = mapOf(1943)
  const view = screenOf({ ...PHONE, zoom: 1.5, middle: [-20, 45] }, 1943)
  const usa = placeMapNames(names, lands, view, null).names.find(({ name }) => name.n === 'United States')
  expect(usa && usa.at[0] > -60, `named at ${usa?.at}`).toBeFalsy()
})

test('a country in full view keeps its name when the rest of the state is out of sight', () => {
  // Denmark in 1780, with only the southern tip of Norway below the top edge
  const seen = placed(1780, { ...DESKTOP, zoom: 2.5, middle: [45, 40] }).seen.map(({ name }) => name.n)
  expect(seen).toContain('Denmark-Norway')
})

test('the frame around a state holds where it began, and leaves out its far islands', () => {
  const land = (id: string, year: number) =>
    mapOf(year).lands.flatMap(({ kind, shape }) => (kind === 's' && polities[(shape as unknown as State).polity]?.entity === id ? [shape.geometry()] : []))
  const holds = ([[west, south], [east, north]]: Corners, [x, y]: Position) => west < x && x < east && south < y && y < north
  const LISBON = [-9, 38.8]
  // its whole life, as Focus shows it, and one year
  for (const years of [[1139, 1500, 1820, 1950], [1700], [1970]]) {
    const { main, heart } = extentOf(years.map((y) => land('portugal', y)), land('portugal', 1139))!
    expect(holds(main, LISBON), `Portugal in ${years}`).toBe(true)
    expect(holds(heart, LISBON)).toBe(true)
    expect(holds(main, [35, -15]), 'Mozambique').toBe(years[0] !== 1700)
  }
  const usa = extentOf([land('usa', 1987)], land('usa', 1783))!
  expect(usa.strays).toBe(true)
  expect(usa.main[0][0]).toBeLessThan(-150) // Alaska
  expect(usa.main[1][0]).toBeLessThan(-60) // but not the Aleutians beyond the date line
  // France is France, not a frame from Guiana to New Caledonia
  const [[west], [east]] = extentOf([land('france', 1987)], land('france', 1000))!.main
  expect(east - west).toBeLessThan(20)
})

test('peoples are named sparingly beside states, and freely before there are any', () => {
  const peoples = (year: number, size = DESKTOP) => placed(year, size).seen.flatMap(({ name }) => (name.kind === 'c' ? [name.n] : []))
  expect(peoples(1700)).toHaveLength(15)
  expect(peoples(-5000).length).toBeGreaterThan(20)
  // those out of sight do not use up the number
  expect(peoples(-300, PHONE)).toContain('Celts')
})

test('a state squeezed between larger names is named on what is left of its land', () => {
  expect(placed(1800, DESKTOP).seen.map(({ name }) => name.n)).toContain('Joseon')
  expect(placed(-200, PHONE).seen.map(({ name }) => name.n)).toContain('Parthian Empire')
})

test('a small state has a place for its name inside its borders', () => {
  const outside: string[] = []
  let small = 0
  for (const year of timeline.dates)
    for (const s of statesIn(year)) {
      if (s.label || s.from !== year) continue
      small++
      if (!inShape(middleOf(s), s.geometry())) outside.push(`${year} ${polities[s.polity].label}`)
    }
  expect(small).toBeGreaterThan(1000)
  expect(outside).toEqual([])
  // the first state on the map is smaller than its name
  expect(placed(-3400, FIRST).seen.map(({ name }) => name.n)).toContain('Sumerian City-States')
})

test('a selected state is named, however small', () => {
  for (const state of ['Swiss Confederation', 'Kingdom of Nepal', 'Montenegro']) {
    const { id } = mapOf(1900).names.find(({ n }) => n === state)!
    expect(placed(1900, DESKTOP).seen.map(({ name }) => name.n)).not.toContain(state)
    expect(placed(1900, DESKTOP, id).seen.map(({ name }) => name.n)).toContain(state)
  }
})
