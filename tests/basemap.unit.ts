import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { GeoJSONVT } from '@maplibre/geojson-vt'
import { createExpression } from '@maplibre/maplibre-gl-style-spec'
import earcut from 'earcut'
import type { MultiPolygon, Position } from 'geojson'
import { REACHES, unpack, type PackedShapes } from '../src/data/eras'
import { changesOf, lasting, sameSince, thereIn } from '../src/lib/dated'
import { edgesOf, orderOf, SHORE_WIDTHS, STATE_SHORES, statesFirst } from '../src/lib/edges'
import { inShape } from '../src/lib/shapes'
import { peoplesYear } from '../src/lib/time'
import type { Timeline } from '../src/types'
// @ts-expect-error the build's own code, which has no types
import { groundFrom, ISLET, LAKE, LAND, measure, REACHES as BUILT, smooth, WATER as WET } from '../scripts/data/shore.mjs'

// What the states are drawn on: the coastline at both levels of detail, the lakes and the rivers.
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const LEVELS = ['land.json', 'land-fine.json'] as const
const coastOf = (name: (typeof LEVELS)[number]) => {
  const file = json(`public/data/${name}`) as PackedShapes
  const shapes = unpack(file)
  const lakes = file.rows.slice(2).map(([from, to], i) => ({ from: from as number | null, to: to as number | null, geometry: shapes(i + 2) }))
  return { land: shapes(0), water: shapes(1), lakes }
}
const coasts = Object.fromEntries(LEVELS.map((name) => [name, coastOf(name)])) as Record<(typeof LEVELS)[number], ReturnType<typeof coastOf>>

const shown = (from: number | null, to: number | null, year: number): boolean => {
  const filter = createExpression(thereIn(year) as unknown[], 'layers[0].filter')
  if (filter.result === 'error') throw new Error('the filter does not parse')
  return filter.value.evaluate({ zoom: 0 }, { type: 'Unknown', properties: lasting({ from, to }) } as never) as boolean
}
/** what the map paints at a place in a year, at one level of detail */
const isLake = (name: (typeof LEVELS)[number], at: Position, year: number) =>
  coasts[name].lakes.some((lake) => shown(lake.from, lake.to, year) && inShape(at, lake.geometry))
const isLand = (name: (typeof LEVELS)[number], at: Position, year: number) => inShape(at, coasts[name].land) && !isLake(name, at, year)

const RADIUS = 6371.0088
const km2 = (ring: Position[]) => {
  let sum = 0
  for (let i = 1; i < ring.length; i++)
    sum += ((ring[i][0] - ring[i - 1][0]) * Math.PI) / 180 * (Math.sin((ring[i][1] * Math.PI) / 180) + Math.sin((ring[i - 1][1] * Math.PI) / 180))
  return Math.abs(sum * RADIUS * RADIUS) / 2
}

const ISLANDS: Record<string, Position> = {
  Crete: [24.9, 35.2], Corsica: [9.1, 42.2], Jamaica: [-77.3, 18.15], Cyprus: [33.2, 35], Sicily: [14.2, 37.6], Sardinia: [9, 40],
  Mallorca: [3, 39.6], Rhodes: [28, 36.2], Lesbos: [26.3, 39.05], Euboea: [23.9, 38.6], Gotland: [18.5, 57.4], Zealand: [11.9, 55.5],
  Skye: [-6.2, 57.3], 'Isle of Man': [-4.5, 54.2], Anglesey: [-4.35, 53.28], Iceland: [-18.5, 65], Tenerife: [-16.6, 28.3], Madeira: [-17, 32.75],
  Zanzibar: [39.35, -6.15], Socotra: [53.8, 12.5], 'Sri Lanka': [80.7, 7.5], Mauritius: [57.57, -20.3], 'Réunion': [55.5, -21.1],
  Bali: [115.1, -8.4], Lombok: [116.35, -8.6], Trinidad: [-61.25, 10.4], 'Puerto Rico': [-66.4, 18.2], Guadeloupe: [-61.7, 16.15], Martinique: [-61.02, 14.68],
  Barbados: [-59.55, 13.17], Hainan: [109.7, 19.2], Taiwan: [121, 23.7], Jeju: [126.55, 33.38], Tsushima: [129.3, 34.4], Okinawa: [128, 26.55],
  Sado: [138.4, 38.03], Hokkaido: [143, 43.4], Bahrain: [50.55, 26.05], Tasmania: [146.6, -42], 'Viti Levu': [178, -17.8], Tahiti: [-149.45, -17.65],
  Hawaii: [-155.5, 19.6], Oahu: [-157.95, 21.48], 'Cape Breton Island': [-60.8, 46.2], Singapore: [103.82, 1.36], Mafia: [39.8, -7.85],
}

for (const name of LEVELS)
  test(`the well-known islands are on ${name}`, () => {
    for (const [island, at] of Object.entries(ISLANDS)) expect(isLand(name, at, 1700), island).toBe(true)
  })

test('every island over 300 km² is on both coastlines', () => {
  const large = coasts['land-fine.json'].land.coordinates.filter(([shore]) => km2(shore) >= 300)
  expect(large.length).toBeGreaterThan(400)
  const boxed = coasts['land.json'].land.coordinates.map((rings) => {
    const [xs, ys] = [0, 1].map((k) => rings[0].map((at) => at[k]))
    return { rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  })
  const missing = large.filter(([shore]) => {
    // most of its corners lie on the other's land, or right next to it: forty of them will do
    const corners = shore.filter((_, i) => i % Math.ceil(shore.length / 40) === 0)
    const near = corners.filter(([x, y]) =>
      boxed.some(({ rings, box: [w, s, e, n] }) =>
        x > w - 0.1 && x < e + 0.1 && y > s - 0.1 && y < n + 0.1 &&
        [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([dx, dy]) => inShape([x + dx, y + dy], { type: 'MultiPolygon', coordinates: [rings] })),
      ),
    )
    return near.length < corners.length / 2
  })
  expect(missing.map(([shore]) => `${shore[0]}: ${Math.round(km2(shore))} km²`)).toEqual([])
})

test('every city stands on land', () => {
  const cities = json('public/data/cities.json') as { w: string; x: number; y: number; f: number }[]
  expect(cities.length).toBe(102)
  expect(cities.map((c) => c.w)).toContain('Knossos')
  // Tenochtitlan was built on an island in its lake
  const onLand = cities.filter((c) => c.w !== 'Mexico City')
  for (const name of LEVELS) expect([1325, 1789, 1790].filter((year) => !isLand(name, [-99.05, 19.45], year)), `Lake Texcoco on ${name}`).toEqual([1325, 1789])
  const atSea = (name: (typeof LEVELS)[number], spare: number) =>
    onLand.filter((c) => ![[0, 0], [spare, 0], [-spare, 0], [0, spare], [0, -spare]].some(([dx, dy]) => isLand(name, [c.x + dx, c.y + dy], c.f))).map((c) => c.w)
  // Mound Key is an islet of half a square kilometre in a bay of Florida
  expect(atSea('land-fine.json', 0.01)).toEqual(['Mound Key Archaeological State Park'])
  // a pixel, at the closest zoom the wide coastline is meant for
  expect(atSea('land.json', 0.07)).toEqual([])
})

test('the lakes are the natural ones, and no reservoir is drawn', () => {
  const natural: Record<string, Position> = {
    Victoria: [33, -1], Tanganyika: [29.6, -6.5], Malawi: [34.5, -12], Tana: [37.3, 12], Superior: [-87, 47.7], Michigan: [-87, 43.5], Huron: [-82.4, 44.8], Erie: [-81, 42.2], Ontario: [-77.8, 43.6],
    Titicaca: [-69.4, -15.8], Nicaragua: [-85.4, 11.5], Baikal: [108, 53.5], Balkhash: [74, 46], 'Issyk-Kul': [77.3, 42.4], Qinghai: [100.2, 36.9], Van: [42.9, 38.6], Urmia: [45.45, 37.6], Sevan: [45.3, 40.35],
    'Dead Sea': [35.5, 31.6], Ladoga: [31.5, 60.8], Onega: [35.4, 61.7], 'Vänern': [13.5, 59.01], Peipus: [27.5, 58.7], Balaton: [17.95, 46.92], Geneva: [6.55, 46.45], Constance: [9.35, 47.62], Garda: [10.66, 45.52], Biwa: [136.1, 35.3],
  }
  const made: Record<string, Position> = {
    Nasser: [32.3, 23], Volta: [0.05, 7.2], Kariba: [28, -17], 'Cahora Bassa': [31.7, -15.7], Kainji: [4.55, 10.4], Assad: [38.1, 36.05], Atatürk: [38.55, 37.55], Tharthar: [43.25, 33.95],
    Kuybyshev: [49.3, 54.6], Rybinsk: [38.4, 58.5], Tsimlyansk: [42.6, 48], Kremenchuk: [32.7, 49.25], Bratsk: [101.8, 54.9], Vilyuy: [111.2, 62.7], Mead: [-114.4, 36.1], Williston: [-123.8, 56], Smallwood: [-64, 54], Guri: [-62.8, 7.2],
    Itaipu: [-54.4, -24.9], 'Sobradinho': [-41.8, -9.7], 'Tucuruí': [-49.5, -4.6], 'Three Gorges': [110.6, 31],
  }
  const rules = json('scripts/lakes.json') as Record<'leaveOut' | 'takeIn' | 'changed', { name: string; at?: Position; from: number | null; to: number | null; kind?: string; why?: string; source: string | string[] }[]>
  for (const name of LEVELS) {
    const wrong = (places: [string, Position][], year: number, land: boolean) => places.filter(([, at]) => isLand(name, at, year) !== land).map(([place]) => place)
    const listed = (rows: { name: string; at?: Position }[]) => rows.map((r): [string, Position] => [r.name, r.at!])
    for (const year of [-3000, 1500, 2024]) {
      expect(wrong(Object.entries(natural), year, false), `lakes on ${name} in ${year}`).toEqual([])
      expect(wrong([...Object.entries(made), ...listed(rules.leaveOut)], year, true), `no lakes on ${name} in ${year}`).toEqual([])
      expect(wrong(listed(rules.takeIn), year, false), `lakes Natural Earth calls reservoirs, on ${name} in ${year}`).toEqual([])
    }
  }
  for (const rule of [...rules.leaveOut, ...rules.takeIn, ...rules.changed]) {
    for (const source of [rule.source].flat()) expect(source, rule.name).toMatch(/^https:/)
    if (rule.kind !== 'dry' && !rules.takeIn.includes(rule)) expect(rule.why!.length, rule.name).toBeGreaterThan(8)
  }
})

test('lakes that came late, or shrank, are right for their time', () => {
  // the middle of the Aral Sea, its north and west, and the middle and south of Lake Chad
  const [aral, north, west, chad, small]: Position[] = [[60.3, 45.2], [60.75, 46.43], [58.4, 44.9], [13.9, 13.5], [14.51, 13.06]]
  const [hongze, gaoyou, poyang, hammar]: Position[] = [[118.55, 33.26], [119.3, 32.85], [116.18, 29.1], [47.16, 30.79]]
  for (const name of LEVELS) {
    const when = (at: Position, years: number[]) => years.filter((year) => !isLand(name, at, year))
    expect(when(aral, [-3000, 1500, 1960, 1989, 1990, 2024]), 'the open Aral Sea').toEqual([-3000, 1500, 1960, 1989])
    for (const at of [north, west]) expect(when(at, [-3000, 1500, 1989, 1990, 2024])).toEqual([-3000, 1500, 1989, 1990, 2024])
    expect(when(chad, [-3000, 1500, 1973, 1974, 2024]), 'the north of Lake Chad').toEqual([-3000, 1500, 1973])
    expect(when(small, [-3000, 1500, 1973, 1974, 2024]), 'the south of Lake Chad').toEqual([-3000, 1500, 1973, 1974, 2024])
    expect(when(hongze, [100, 1679, 1680, 2024])).toEqual([1680, 2024])
    expect(when(gaoyou, [100, 1599, 1600, 2024])).toEqual([1600, 2024])
    expect(when(poyang, [100, 982, 983, 2024])).toEqual([983, 2024])
    expect(when(hammar, [-2500, -1001, -1000, 1993, 1994, 2003, 2004, 2024]), 'Hammar was drained for ten years').toEqual([-1000, 1993, 2004, 2024])
    expect(when([83.4, 48.5], [-3000, 1500, 2024]), 'the part of Zaysan that a dam added').toEqual([])
  }
})

test('the files have the years that scripts/lakes.json gives', () => {
  const asked = (json('scripts/lakes.json').changed as { from: number | null; to: number | null }[]).map(({ from, to }) => [from, to])
  for (const name of LEVELS) {
    const dated = coasts[name].lakes.map(({ from, to }) => [from, to]).filter(([from, to]) => from !== null || to !== null)
    expect(dated, name).toEqual(asked)
  }
})

test('the lakes and rivers change with the first year that differs, and in no other', () => {
  const rivers = (json('public/data/rivers.json').rows as [string, number, number | null, number | null][]).map(([, , from, to]) => ({ from, to }))
  const all = [...coasts['land.json'].lakes, ...rivers]
  const changes = changesOf(all)
  const there = (year: number) => all.map(({ from, to }) => shown(from, to, year)).join()
  let differ = 0
  for (let year = -10000; year <= 2024; year++) {
    const last = sameSince(changes, year)
    if (sameSince(changes, year - 1) === last) continue
    differ++
    expect(there(year), String(year)).not.toBe(there(year - 1))
  }
  expect(differ).toBe(new Set(changes).size)
  for (const year of [-10000, -1800, 70, 500, 1127, 1650, 1789, 1937, 1989, 2003, 2024]) expect(there(sameSince(changes, year)), String(year)).toBe(there(year))
  expect(sameSince(changes, 1717)).toBe(sameSince(changes, 1737))
})

test('land and water fill the world, with no gap and no overlap', () => {
  const flat = ({ coordinates }: MultiPolygon) =>
    coordinates.reduce(
      (sum, rings) =>
        sum + rings.reduce((s, ring, i) => {
          let twice = 0
          for (let k = 1; k < ring.length; k++) twice += ring[k - 1][0] * ring[k][1] - ring[k][0] * ring[k - 1][1]
          return s + (i ? -1 : 1) * Math.abs(twice / 2)
        }, 0),
      0,
    )
  for (const name of LEVELS) expect(Math.abs(flat(coasts[name].land) + flat(coasts[name].water) - 360 * 180), name).toBeLessThan(0.05)
})

// The map library cuts the water into tiles and those into triangles. Where outlines touch, it can
// paint the wrong side: whole countries were flooded that way before the water came in small pieces.
for (const name of LEVELS)
  test(`the water of ${name} is painted where it is, at every zoom it is used`, () => {
    const pieces = coasts[name].water.coordinates.map((coordinates) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates } }))
    const source = /addSource\('sea', \{ type: 'geojson', data: EMPTY, tolerance: (\d[\d.]*) \}\)/.exec(readFileSync('src/components/MapView.tsx', 'utf8'))
    // as MapLibre asks for them: 8,192 units to a tile of 512 px, and 128 px around it
    const tiles = new GeoJSONVT({ type: 'FeatureCollection', features: pieces }, { maxZoom: 18, extent: 8192, buffer: 2048, tolerance: Number(source![1]) * 16 })
    const area = (ring: number[][]) => ring.reduce((sum, p, i) => sum + (ring.at(i - 1)![0] - p[0]) * (p[1] + ring.at(i - 1)![1]), 0) / 2
    const wrong: string[] = []
    for (const z of name === 'land.json' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6, 7])
      for (let x = 0; x < 1 << z; x++)
        for (let y = 0; y < 1 << z; y++) {
          let off = 0
          for (const feature of tiles.getTile(z, x, y)?.features ?? []) {
            const shapes: number[][][][] = []
            let outer = 0
            for (const ring of feature.geometry as unknown as number[][][]) {
              const a = area(ring)
              if (!a) continue
              outer ||= Math.sign(a)
              if (Math.sign(a) === outer) shapes.push([ring])
              else shapes.at(-1)!.push(ring)
            }
            for (const rings of shapes) {
              if (rings.length > 500) wrong.push(`${z}/${x}/${y}: MapLibre drops outlines past the 500th`)
              const holes: number[] = []
              const flat: number[] = []
              rings.forEach((ring, i) => {
                if (i) holes.push(flat.length / 2)
                for (const [px, py] of ring) flat.push(px, py)
              })
              const corners = earcut(flat, holes)
              let painted = 0
              for (let i = 0; i < corners.length; i += 3) {
                const [a, b, c] = [0, 1, 2].map((k) => [flat[corners[i + k] * 2], flat[corners[i + k] * 2 + 1]])
                painted += Math.abs((a[0] - c[0]) * (b[1] - a[1]) - (a[0] - b[0]) * (c[1] - a[1])) / 2
              }
              off += Math.abs(painted - Math.abs(area(rings[0])) + rings.slice(1).reduce((s, ring) => s + Math.abs(area(ring)), 0))
            }
          }
          if (off / 256 > 100) wrong.push(`${z}/${x}/${y}: ${Math.round(off / 256)} px²`)
        }
    expect(wrong).toEqual([])
  })

/** the states on the map of a year, with their edges told apart */
const maps = new Map<number, { order: number; name: string; source: string; edges: ReturnType<typeof edgesOf>[number]; land: MultiPolygon }[]>()
const polities = json('public/data/polities.json') as string[][]
const timeline = json('public/data/timeline.json') as Timeline
const order = orderOf(json('public/data/entities.json') as Record<string, unknown>)
const statesIn = (year: number) => {
  const known = maps.get(year)
  if (known) return known
  const [first] = timeline.eras.find(([from, to]) => from <= year && year <= to)!
  const file = json(`public/data/states/${first}.json`) as PackedShapes
  const shapes = unpack(file)
  const rows = file.rows.flatMap((r, i) => ((r[1] as number) <= year && (r[2] as number) >= year ? [{ order: order.get(polities[r[0] as number][2])!, name: polities[r[0] as number][1], source: polities[r[0] as number][0] || polities[r[0] as number][1], i }] : []))
  const edges = edgesOf(rows.map((r) => ({ outlines: () => shapes.outlines(r.i) })))
  const map = rows.map(({ i, ...row }, k) => ({ ...row, edges: edges[k], land: shapes(i) }))
  maps.set(year, map)
  return map
}
/** how far a place is from the nearest of some lines, in degrees of latitude */
const distance = (lines: Position[][], [x, y]: Position) => {
  const wide = Math.cos((y * Math.PI) / 180)
  let least = Infinity
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = [(line[i - 1][0] - x) * wide, line[i - 1][1] - y]
      const [dx, dy] = [(line[i][0] - line[i - 1][0]) * wide, line[i][1] - line[i - 1][1]]
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
      least = Math.min(least, Math.hypot(ax + t * dx, ay + t * dy))
    }
  return least
}
const kind = (year: number, state: string, at: Position): 'border' | 'shore' => {
  const { border, shore } = statesIn(year).find((s) => s.name === state)!.edges
  const [b, s] = [distance(border, at), distance(shore.flat(), at)]
  expect(Math.min(b, s), `${state} in ${year} has no edge at ${at}`).toBeLessThan(0.3)
  return b < s ? 'border' : 'shore'
}

/** what the build takes a place for: land, water to run a colour on to, or a lake the sources draw their states over */
let known: ((at: Position, years?: number[]) => number) | undefined
const ground = (at: Position, years?: number[]) => {
  if (!known) {
    const { land, lakes } = coasts['land-fine.json']
    const rules = json('scripts/lakes.json') as { changed: { open?: boolean }[]; leftOpen: { at: Position }[] }
    const dated = lakes.filter((l) => l.from !== null || l.to !== null)
    known = groundFrom(land.coordinates, dated.map(({ from, to, geometry }, i) => ({ from, to, open: rules.changed[i].open, polygons: geometry.coordinates })), rules.leftOpen.map(({ at }) => at)) as typeof ground
  }
  return known(at, years)
}

test('the build knows land from water', () => {
  const { land } = coasts['land-fine.json']
  // rows of cells that once had land and water the wrong way round
  for (const at of [[42.5, 43.27], [12.5, 42.55], [100, 61.11], [113, 44.95]]) expect(ground(at), String(at)).not.toBe(WET)
  const wrong: string[] = []
  let tried = 0
  for (let i = 0; i < 6000; i++) {
    // the middles of cells spread over the world: by the golden ratio, so in no pattern of rows
    const at = [((i * 0.618034) % 1) * 360 - 180, ((i * 0.754878) % 1) * 140 - 60].map((v) => (Math.floor(v * 50) + 0.5) / 50)
    tried++
    if ([LAND, ISLET].includes(ground(at)) !== inShape(at, land)) wrong.push(String(at))
  }
  expect(tried).toBe(6000)
  expect(wrong).toEqual([])
  expect(BUILT).toEqual(REACHES)
})

test('a border is never drawn along the shore, and never twice', () => {
  // Greece in 1950: Crete has shore all round, the mainland has shore and land borders
  const drawn = statesIn(1950).flatMap((s) => s.edges.first.map((line) => line.map(String).sort().join()))
  expect(new Set(drawn).size).toBe(drawn.length)
  expect(kind(1950, 'Kingdom of Greece', [22, 41.15]), 'the border in the north').toBe('border')
  const greece = statesIn(1950).find((s) => s.name === 'Kingdom of Greece')!.edges
  expect(distance(greece.border, [24.9, 35]), 'no border around Crete').toBeGreaterThan(1)
  expect(distance(greece.shore.flat(), [24.9, 35])).toBeLessThan(0.4)
})

test('borders inland are borders, even where nobody holds the other side', () => {
  expect(kind(1265, 'Mongol Empire', [56.49, 62.26])).toBe('border')
  expect(kind(1300, 'Second Bulgarian Empire', [26, 43.9]), 'on the Danube').toBe('border')
  expect(kind(1300, 'Yuan Dynasty', [117.4, 61.55])).toBe('border')
  // frontiers that run through a lake
  for (const [year, state, at] of [[1950, 'Belgian Congo', [31.15, 1.96]], [1950, 'Soviet Union', [132.4, 45.1]], [1950, 'Canada', [-94.66, 48.79]]] as [number, string, Position][])
    expect(kind(year, state, at), state).toBe('border')
})

test('where a colour runs on, there is water for it to run to', () => {
  for (const year of [117, 1265, 1700, 1950]) {
    let [all, dry] = [0, 0]
    for (const { edges } of statesIn(year))
      for (const line of edges.shore.flat(1))
        for (let i = 1; i < line.length; i++) {
          const [[ax, ay], [bx, by]] = [line[i - 1], line[i]]
          const [x, y, wide] = [(ax + bx) / 2, (ay + by) / 2, Math.max(0.05, Math.cos((ay * Math.PI) / 180))]
          const km = Math.hypot((bx - ax) * wide, by - ay) * 111.2
          all += km
          const near = [0, 3, 6, 9, 13].some((d) => Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).some((a) => ground([x + (Math.cos(a) * d) / 111.2 / wide, y + (Math.sin(a) * d) / 111.2], [year]) === WET))
          if (!near) dry += km
        }
    // a few kinks are shore so that a coast is not cut into dashes
    expect(dry / all, `${Math.round(dry)} of ${Math.round(all)} km in ${year}`).toBeLessThan(0.01)
  }
})

test('a border that one state has to itself does not run through open water', () => {
  // what is left of it are rivers, frontiers in the sea and the last kilometres to a shore; before straight
  // stretches were taken in short pieces, and the Aral Sea by itself, it was two to three times as much
  for (const [year, most] of [[117, 0.0014], [420, 0.0011], [1700, 0.0033], [1980, 0.003]]) {
    const states = statesIn(year)
    const name = (line: Position[]) => [line[0], line.at(-1)!].map(String).sort().join(' ') + line.length
    const uses = new Map<string, number>()
    for (const line of states.flatMap((s) => s.edges.border)) uses.set(name(line), (uses.get(name(line)) ?? 0) + 1)
    let [all, wet] = [0, 0]
    for (const line of states.flatMap((s) => s.edges.border)) {
      if (uses.get(name(line))! > 1) continue
      for (let i = 1; i < line.length; i++) {
        const [[ax, ay], [bx, by]] = [line[i - 1], line[i]]
        const wide = Math.max(0.05, Math.cos((ay * Math.PI) / 180))
        const km = Math.hypot((bx - ax) * wide, by - ay) * 111.2
        const parts = Math.max(1, Math.round(km / 4))
        for (let k = 0; k < parts; k++) {
          const [x, y] = [ax + ((bx - ax) * (k + 0.5)) / parts, ay + ((by - ay) * (k + 0.5)) / parts]
          all += km / parts
          // there, and all around it at 1.5 km
          const around = Array.from({ length: 8 }, (_, a): Position => [x + (Math.cos((a * Math.PI) / 4) * 1.5) / 111.2 / wide, y + (Math.sin((a * Math.PI) / 4) * 1.5) / 111.2])
          if ([[x, y], ...around].every((at) => ground(at, [year]) === WET)) wet += km / parts
        }
      }
    }
    expect(all).toBeGreaterThan(50_000)
    expect(wet / all, `${Math.round(wet)} of ${Math.round(all)} km in ${year}`).toBeLessThan(most)
  }
})

test('the Aral Sea has a shore while it is whole, and its old bed is land with no owner after that', () => {
  for (const at of [[61.4, 45.3], [60.3, 46.5], [61.5, 44.6]]) expect(kind(1980, 'Soviet Union', at), String(at)).toBe('shore')
  expect(kind(2000, 'Kazakhstan', [61.4, 45.3])).toBe('border')
  expect(timeline.eras.map(([from]) => from), 'the map changes files with it').toContain(1990)
})

test('no border is drawn inside a state, where its outline turns inland from a narrow strait', () => {
  // Euboea lies so close to the mainland that the source draws a line across both
  const { border } = statesIn(2024).find((s) => s.name === 'Greece')!.edges
  expect(distance(border, [23.6, 38.45])).toBeGreaterThan(1)
  expect(distance(border, [22, 41.15]), 'the border in the north').toBeLessThan(0.3)
})

test('a colour runs on to the water, over islets, but not on to a coast that is not its own', () => {
  // an outline 2 km inland, along a strait with land behind it: what lies east of 0, and how far a colour from the west gets
  const run = (strait: number, beyond: number, theirs: boolean) => {
    const km = ([x]: Position) => x * 111.2
    const ground = (at: Position) => (km(at) < 2 ? LAND : km(at) < 2 + strait ? WET : beyond)
    const [piece] = measure([[0, 0], [0, 0.2]], 'right', ground, (at: Position) => theirs && km(at) >= 2 + strait) as { wet: boolean; run: number }[]
    return piece
  }
  expect(run(20, LAND, false), 'the open sea').toMatchObject({ wet: true, run: 3 })
  expect(run(3, LAND, true).run, 'a narrow strait, and another state').toBeLessThan(5)
  expect(run(3, LAND, false).run, 'a fjord').toBeGreaterThan(10)
  expect(run(6, LAND, false).run, 'a wide strait').toBeLessThan(5)
  expect(run(6, ISLET, false).run, 'an islet nobody holds').toBeGreaterThan(9)
  expect(run(6, ISLET, true).run, 'an islet of another state').toBeLessThan(5)
})

/** the value of one of the map's expressions */
const read = (expression: unknown, properties: Record<string, number>) => {
  const parsed = createExpression(expression as unknown[], 'layers[0].filter')
  if (parsed.result === 'error') throw new Error('it does not parse')
  return parsed.value.evaluate({ zoom: 7 }, { type: 'Unknown', properties } as never) as unknown
}
/** the layers that draw a shore, and how wide */
const drawnIn = (shore: { w: number; km: number }) => STATE_SHORES.filter(({ filter }) => read(['all', ...filter], shore)).map(({ minzoom, width }) => ({ minzoom, width: read(width, shore) as number }))

test('a shore is drawn in its own width at every zoom, and close up in the narrower ones as well', () => {
  for (const [i, w] of SHORE_WIDTHS.entries()) {
    const km = REACHES[i % REACHES.length]
    const layers = drawnIn({ w, km })
    expect(layers.filter(({ minzoom }) => minzoom === 0).map(({ width }) => width)).toEqual([w])
    expect(new Set(layers.map(({ width }) => width.toFixed(4)))).toEqual(new Set(REACHES.filter((r) => r <= km).map((r) => ((w * r) / km).toFixed(4))))
    // wide first: what is drawn later lies on top
    expect(layers.map(({ width }) => width)).toEqual(layers.map(({ width }) => width).sort((a, b) => b - a))
  }
})

/** whose colour lies on a place that no shape covers: in the last of the layers that has a line there, the one on top */
const colourAt = (year: number, at: Position): string | undefined => {
  const states = statesIn(year)
  expect(states.some((s) => inShape(at, s.land)), `${at} is open land in ${year}`).toBe(false)
  // a stroke of width 1 is 0.3 px wide at zoom 0, where a pixel is 78.3 km at the equator
  const reach = 0.15 * 78.3 * Math.cos((at[1] * Math.PI) / 180)
  const near = states
    .flatMap(({ order, name, edges }) => edges.shore.map((lines, i) => ({ order, name, w: SHORE_WIDTHS[i], km: REACHES[i % REACHES.length], away: distance(lines, at) * 111.2 })))
    .filter(({ away }) => away < 60)
    .sort((a, b) => b.order - a.order)
  return STATE_SHORES.toReversed().flatMap(({ filter, width }) => near.filter(({ w, km, away }) => read(['all', ...filter], { w, km }) && away < (read(width, { w, km }) as number) * reach))[0]?.name
}

test('open land between two shores has the colour of the nearer state, whatever changes elsewhere', () => {
  // these used to change hands whenever a new row of the source began for one of the two
  for (const year of [1980, 1990, 1991, 2024]) expect(colourAt(year, [-5.55, 36.08]), `the coast west of Gibraltar in ${year}`).toBe('Spain')
  for (const year of [1965, 1980, 1990, 2024]) {
    expect(colourAt(year, [117.625, 4.25]), `the north of Sebatik in ${year}`).toBe('Malaysia')
    expect(colourAt(year, [117.7, 4.225]), `the south of Sebatik in ${year}`).toBe('Indonesia')
  }
  for (const year of [1705, 1706, 1713]) expect(colourAt(year, [14.65, 45.025]), `Krk in ${year}`).toBe('Republic of Venice')
  // nor when the government of one of them changes, as Spain's did
  const spanish = (year: number, at: Position) => /Spain|Spanish/.test(colourAt(year, at) ?? '')
  for (const [from, to] of [[1872, 1873], [1931, 1932]])
    for (let x = -5.5; x < -5.3; x += 0.01)
      for (let y = 36.1; y < 36.3; y += 0.01) {
        const at: Position = [x, y]
        if (![from, to].some((year) => statesIn(year).some((s) => inShape(at, s.land)))) expect(spanish(to, at), `${at} in ${to}`).toBe(spanish(from, at))
      }
  // ERRATA.md names this one
  expect(colourAt(2024, [27.05, 37.675]), 'the mainland opposite Samos').toBe('Greece')
})

test('a kink in the shore of a strait does not carry a colour across it', () => {
  // the source draws the edge of the Dutch island of Bangka on the shore of Sumatra
  expect(colourAt(1815, [105.72, -2.76])).not.toBe('Dutch East Indies')
  const [strait, kink] = [{ wet: true, run: 2, held: true, km: 40 }, { wet: false, run: 0, held: false, km: 8 }]
  const pieces = [strait, kink, { ...strait }]
  smooth([pieces])
  expect(pieces.map(({ wet, run }) => [wet, run])).toEqual([[true, 2], [true, 2], [true, 2]])
})

test('a lake that the sources draw their states over is a shore only to a border right beside it', () => {
  for (const at of [[33, -1], [108, 53.5], [-87, 47.7], [51, 42]]) expect(ground(at), `${at} is left open by the sources`).toBe(WET)
  for (const at of [[45.3, 40.35], [-85.4, 11.5], [-6.42, 54.6]]) expect(ground(at), `${at} is not`).toBe(LAKE)
  const beside = (km: number) => {
    const water = ([x]: Position) => (x * 111.2 > km ? LAKE : LAND)
    return (measure([[0, 0], [0, 0.04]], 'right', water, () => false) as { wet: boolean; run: number }[])[0]
  }
  expect(beside(1).wet).toBe(true)
  expect(beside(1).run, 'and the colour stops there').toBeLessThan(5)
  expect(beside(2).wet).toBe(false)
  expect(beside(5).wet).toBe(false)
})

test('what the second source alone draws has its borders whole', () => {
  // in 400 BC Zhangzhung lies beside a culture that is drawn under it
  const year = peoplesYear(timeline, -400)
  const file = json(`public/data/peoples/${year}.json`) as PackedShapes
  const entities = json('public/data/entities.json') as Record<string, { k: string }>
  const shapes = unpack(file)
  const rows = file.rows.map((r, i) => ({ state: entities[r[0] as string]?.k === 's', outlines: () => shapes.outlines(i) }))
  const all = statesFirst(rows, (r) => r.state)
  const edges = edgesOf(all).filter((_, i) => all[i].state)
  expect(edges.length).toBeGreaterThan(2)
  const points = (lines: Position[][]) => new Set(lines.flat().map(String))
  const [every, drawn] = [points(edges.flatMap((e) => e.border)), points(edges.flatMap((e) => e.first))]
  expect(every.size).toBeGreaterThan(50)
  expect([...every].filter((at) => !drawn.has(at))).toEqual([])
})

test('what the source puts on the wrong shore is left off the map, and nothing else', () => {
  const undrawn = json('scripts/corrections.json').undrawn as { name: string; at?: Position; from: number; to: number }[]
  const placed = undrawn.flatMap(({ at, ...rest }) => (at ? [{ ...rest, at }] : []))
  expect(placed.length).toBeGreaterThan(0)
  for (const { name, at, from, to } of placed)
    for (const year of [from, Math.round((from + to) / 2), to]) {
      const states = statesIn(year).filter((s) => s.source === name)
      expect(states.length, `${name} in ${year}`).toBeGreaterThan(0)
      expect(states.some((s) => inShape(at, s.land)), `${name} at ${at} in ${year}`).toBe(false)
    }
  // scraps strewn over the map from Iceland to Iran, before Germany held any land abroad
  const germany = (year: number) => statesIn(year).find((s) => s.source === 'Nazi Germany')!.land
  for (const year of [1936, 1938, 1943])
    for (const at of [[-6.8, 62], [18.6, 59.45], [25.5, 37.05]]) expect(inShape(at, germany(year)), `${at} in ${year}`).toBe(false)
  for (const [year, at] of [[1936, [13.4, 52.5]], [1936, [21, 54.5]], [1940, [16.4, 48.2]], [1943, [2.35, 48.85]]] as [number, Position][]) expect(inShape(at, germany(year)), `${at} in ${year}`).toBe(true)
  // in its last row the source has all of Naxos, which was Italian before
  expect(inShape([25.5, 37.05], germany(1944))).toBe(true)
  // Alaska, on the other side of the strait
  expect(statesIn(1900).some((s) => s.source === 'United States of America' && inShape([-165, 65.2], s.land))).toBe(true)
})

test('the states keep every piece of land their source gives them', () => {
  // counted in Cliopatria itself, without what corrections.json leaves off; islands and enclaves used to be lost, a third of them in 2024
  const pieces: [year: number, count: number][] = [[-1300, 22], [-500, 102], [117, 89], [800, 171], [1300, 287], [1500, 334], [1700, 517], [1800, 558], [1900, 580], [1950, 650], [2024, 744]]
  const eras = json('public/data/timeline.json').eras as [number, number][]
  for (const [year, count] of pieces) {
    const [first] = eras.find(([from, to]) => from <= year && year <= to)!
    const file = json(`public/data/states/${first}.json`) as PackedShapes
    const shapes = unpack(file)
    const drawn = file.rows.flatMap((r, i) => ((r[1] as number) <= year && (r[2] as number) >= year ? shapes(i).coordinates : []))
    // taking land claimed twice from the larger state can cut a piece in two
    expect(drawn.length, String(year)).toBeGreaterThanOrEqual(count)
  }
})
