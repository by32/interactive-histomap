import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createExpression } from '@maplibre/maplibre-gl-style-spec'
import type { Position } from 'geojson'
import { unpack, unpackLines, type PackedShapes } from '../src/data/eras'
import { lasting, thereIn } from '../src/lib/dated'
import { inShape } from '../src/lib/shapes'

// The rivers as the map draws them, and the years when a stretch ran elsewhere.
type Row = [name: string, rank: number, from: number | null, to: number | null, lines: number[]]
type Box = [west: number, south: number, east: number, north: number]
interface Shift {
  box: Box | Box[]
  years: [number | null, number | null][]
  why: string
  source: string
}
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const list = json('scripts/rivers.json').rivers as { name: string; rank: number; pieces: number[]; elsewhere?: Shift[] }[]
const file = json('public/data/rivers.json') as { scale: number; lines: string[]; rows: Row[] }
const lines = unpackLines(file)

/** the lines of a river that the map shows in a year, through the map's own filter */
const drawn = (name: string, year: number): Position[][] => {
  const filter = createExpression(thereIn(year) as unknown[], 'layers[0].filter')
  if (filter.result === 'error') throw new Error('the filter does not parse')
  return file.rows
    .filter(([river, , from, to]) => river === name && filter.value.evaluate({ zoom: 0 }, { type: 'Unknown', properties: lasting({ from, to }) } as never))
    .flatMap(([, , , , ids]) => ids.map((id) => lines[id]))
}
/** how far a place is from a river, in degrees */
const distance = (all: Position[][], [x, y]: Position) => {
  const wide = Math.cos((y * Math.PI) / 180)
  let least = Infinity
  for (const line of all)
    for (let i = 1; i < line.length; i++) {
      const [ax, ay, bx, by] = [(line[i - 1][0] - x) * wide, line[i - 1][1] - y, (line[i][0] - x) * wide, line[i][1] - y]
      const [dx, dy] = [bx - ax, by - ay]
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
      least = Math.min(least, Math.hypot(ax + t * dx, ay + t * dy))
    }
  return least
}

const TOWNS: Record<string, [town: string, lon: number, lat: number][]> = {
  Nile: [['Juba', 31.6, 4.85], ['Khartoum', 32.5, 15.6], ['Luxor', 32.65, 25.7], ['Cairo', 31.23, 30.05]],
  Tigris: [['Mosul', 43.13, 36.34], ['Baghdad', 44.4, 33.33]], Euphrates: [['Raqqa', 39, 35.95], ['Babylon', 44.42, 32.54], ['Basra', 47.85, 30.52]],
  Indus: [['Leh', 77.58, 34.1], ['Sukkur', 68.85, 27.7]], Ganges: [['Varanasi', 83.02, 25.3], ['Patna', 85.14, 25.62], ['Kolkata', 88.34, 22.57]],
  'Yellow River': [['Lanzhou', 103.8, 36.06], ['Luoyang', 112.45, 34.83], ['Jinan', 117, 36.73]], Yangtze: [['Chongqing', 106.58, 29.57], ['Wuhan', 114.28, 30.56], ['Nanjing', 118.75, 32.08]],
  Danube: [['Vienna', 16.4, 48.23], ['Budapest', 19.05, 47.5], ['Belgrade', 20.45, 44.83]], Volga: [['Kazan', 49.05, 55.77], ['Volgograd', 44.55, 48.7]],
  Niger: [['Timbuktu', -3, 16.7], ['Niamey', 2.1, 13.5]], Congo: [['Kisangani', 25.2, 0.5], ['Kinshasa', 15.3, -4.3]], Amazon: [['Iquitos', -73.23, -3.75], ['Manaus', -59.95, -3.15]],
  Mississippi: [['St Louis', -90.18, 38.63], ['New Orleans', -90.06, 29.95]], Missouri: [['Kansas City', -94.6, 39.1]], Ob: [['Novosibirsk', 82.93, 55]], Yenisei: [['Krasnoyarsk', 92.87, 56]],
  Lena: [['Yakutsk', 129.8, 62.03]], Amur: [['Khabarovsk', 135.05, 48.48]], Rhine: [['Basel', 7.59, 47.56], ['Cologne', 6.97, 50.94], ['Rotterdam', 4.48, 51.91]], 'Amu Darya': [['Termez', 67.27, 37.2]],
  'Syr Darya': [['Khujand', 69.63, 40.29]], 'Blue Nile': [['Sennar', 33.63, 13.55]], Brahmaputra: [['Guwahati', 91.75, 26.18]], Mekong: [['Vientiane', 102.6, 17.95], ['Phnom Penh', 104.94, 11.57]],
  Dnieper: [['Kyiv', 30.56, 50.45]], Don: [['Rostov', 39.7, 47.2]], Irtysh: [['Omsk', 73.37, 54.98]], Zambezi: [['Victoria Falls', 25.86, -17.92]], Orange: [['Upington', 21.25, -28.45]],
  Senegal: [['Saint-Louis', -16.45, 16.03]], 'Paraná': [['Rosario', -60.63, -32.95]], Orinoco: [['Ciudad Bolívar', -63.55, 8.14]], Murray: [['Echuca', 144.75, -36.12]], 'St Lawrence': [['Cornwall', -74.73, 45.02]],
  'Rio Grande': [['El Paso', -106.49, 31.75]], Columbia: [['Portland', -122.68, 45.6]], Ohio: [['Cincinnati', -84.51, 39.1]], Irrawaddy: [['Mandalay', 96.05, 21.98]], Tarim: [['Aral', 81.28, 40.5]],
  Seine: [['Paris', 2.35, 48.86]], Loire: [['Tours', 0.69, 47.4]], 'Rhône': [['Lyon', 4.83, 45.75], ['Port-Saint-Louis', 4.8, 43.39]], Elbe: [['Dresden', 13.74, 51.05]], Oder: [['Wrocław', 17.03, 51.11]], Vistula: [['Warsaw', 21.03, 52.24]],
  Po: [['Turin', 7.69, 45.06]], Tiber: [['Rome', 12.47, 41.9]], Ebro: [['Zaragoza', -0.88, 41.66]], Tagus: [['Toledo', -4.02, 39.86]], Jordan: [['Jericho', 35.54, 31.85]], Benue: [['Makurdi', 8.53, 7.74]],
  Limpopo: [['Mapungubwe', 29.36, -22.2]], Godavari: [['Rajahmundry', 81.77, 17]], Xi: [['Wuzhou', 111.3, 23.48]], Salween: [['Hpa-an', 97.63, 16.88]], 'Chao Phraya': [['Ayutthaya', 100.55, 14.35]],
  'São Francisco': [['Juazeiro', -40.5, -9.41]], Magdalena: [['Barranquilla', -74.76, 11]], Darling: [['Bourke', 145.94, -30.09]],
}

test('each river runs past the towns that stand on it', () => {
  expect(Object.keys(TOWNS).sort()).toEqual(list.map((r) => r.name).sort())
  expect(new Set(file.rows.map((r) => r[0]))).toEqual(new Set(list.map((r) => r.name)))
  for (const [river, towns] of Object.entries(TOWNS))
    for (const [town, lon, lat] of towns) expect(distance(drawn(river, 2020), [lon, lat]), `${river} at ${town}`).toBeLessThan(0.15)
})

test('each river is one line, with no breaks and nothing loose beside it', () => {
  for (const { name } of list) {
    const parts = drawn(name, 2020)
    const joined = new Set([0])
    const touch = (a: Position[], b: Position[]) => [a[0], a.at(-1)].some((end) => b.some((at) => String(at) === String(end)))
    for (const i of joined) parts.forEach((part, k) => (touch(parts[i], part) || touch(part, parts[i])) && joined.add(k))
    expect(joined.size, name).toBe(parts.length)
  }
})

test('each river reaches the water, or the river it runs into', () => {
  const land = unpack(json('public/data/land-fine.json') as PackedShapes)(0)
  // Natural Earth ends many of them where its own estuary begins, which our simplified coast does not have
  const nearWater = ([x, y]: Position, most = 5) =>
    Array.from({ length: most + 1 }, (_, km) => km).some((km) => Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).some((a) => !inShape([x + (Math.cos(a) * km) / 111.2 / Math.cos((y * Math.PI) / 180), y + (Math.sin(a) * km) / 111.2], land)))
  // the last three end in a desert, and at the Aral Sea of old
  const RUNS_INTO: Record<string, string> = { Missouri: 'Mississippi', Ohio: 'Mississippi', Irtysh: 'Ob', 'Blue Nile': 'Nile', Benue: 'Niger', Darling: 'Murray', Tigris: 'Euphrates', Tarim: '', 'Amu Darya': '', 'Syr Darya': '' }
  for (const { name } of list) {
    const ends = drawn(name, 2020).flatMap((line) => [line[0], line.at(-1)!])
    const into = RUNS_INTO[name]
    // the source's Yellow River ends in the land that it has built since
    if (into === undefined) expect(ends.some((at) => nearWater(at, name === 'Yellow River' ? 9 : 5)), name).toBe(true)
    else if (into) expect(Math.min(...ends.map((at) => distance(drawn(into, 2020), at))), name).toBeLessThan(0.05)
  }
  for (const [name, at] of Object.entries({ Elbe: [9.1, 53.9], Dnieper: [32.3, 46.55], Irrawaddy: [94.8, 15.95], Tagus: [-9, 38.95], Lena: [127, 72.5], 'Rhône': [4.85, 43.33] } as Record<string, Position>)) {
    // of its ends the one nearest the sea
    const mouth = drawn(name, 2020).flatMap((line) => [line[0], line.at(-1)!]).reduce((a, b) => (distance([[a, a]], at) < distance([[b, b]], at) ? a : b))
    expect(nearWater(mouth), `${name} ends at ${mouth}`).toBe(true)
  }
  // the Padma has an end of its own, and from afar the estuary of the Yangtze begins further down
  expect(distance(drawn('Brahmaputra', 1700), [90.27, 23.443]), 'Padma').toBeLessThan(0.02)
  const coarse = unpack(json('public/data/land.json') as PackedShapes)(0)
  expect(drawn('Yangtze', 2020).flat().some((at) => !inShape(at, coarse)), 'the Yangtze on the coast of the opening view').toBe(true)
})

test('what the source draws on beyond the end of a river is left out', () => {
  // the Konqi, which comes out of Bosten Lake, and the dry south of the Dead Sea
  expect(distance(drawn('Tarim', 2020), [86.15, 41.75]), 'Korla').toBeGreaterThan(0.5)
  expect(distance(drawn('Tarim', 2020), [86.4, 41.05])).toBeLessThan(0.2)
  expect(distance(drawn('Tarim', 2020), [86.54, 41.105]), 'the turn towards the Konqi').toBeGreaterThan(0.03)
  expect(Math.min(...drawn('Jordan', 2020).flat().map(([, y]) => y))).toBeGreaterThan(31.35)
})

test('no stretch of river is drawn in the years when it ran elsewhere', () => {
  const moved = list.filter((r) => r.elsewhere)
  expect(moved.map((r) => r.name)).toContain('Yellow River')
  const inBox = (at: Position, box: Shift['box']) => (Array.isArray(box[0]) ? (box as Box[]) : [box as Box]).some(([w, s, e, n]) => at[0] > w && at[0] < e && at[1] > s && at[1] < n)
  for (const { name, elsewhere } of moved)
    for (const { box, years, why, source } of elsewhere!) {
      expect(why.length * source.length, `${name}: a reason and a source`).toBeGreaterThan(0)
      // the river is there today, so the box is where it should be
      expect(drawn(name, 2020).flat().filter((at) => inBox(at, box)).length, name).toBeGreaterThan(5)
      for (const [from, to] of years)
        for (const year of [from ?? -10000, Math.round(((from ?? -10000) + to!) / 2), to!]) {
          const within = drawn(name, year).flatMap((line) => line.filter((at, i) => inBox(at, box) && inBox(line[Math.max(0, i - 1)], box) && inBox(line[Math.min(line.length - 1, i + 1)], box)))
          expect(within, `${name} in ${year}`).toEqual([])
        }
    }
})

test('the lower Yellow River and the mouth of the Mississippi come and go as they moved', () => {
  const [jinan, xian]: Position[] = [[117, 36.73], [110.3, 34.6]]
  const there = (year: number, at: Position, river = 'Yellow River') => distance(drawn(river, year), at) < 0.15
  const years = [-3000, -700, -100, 70, 71, 700, 1047, 1048, 1127, 1128, 1500, 1855, 1856, 1937, 1938, 1947, 1948, 2024]
  expect(years.filter((year) => there(year, jinan))).toEqual([71, 700, 1047, 1856, 1937, 1948, 2024])
  expect(years.filter((year) => there(year, xian)), 'the river above the plain never moved').toEqual(years)
  // Baton Rouge, New Orleans and the mouth
  const delta: Position[] = [[-91.2, 30.45], [-90.06, 29.95], [-89.4, 29.2]]
  const on = (year: number) => delta.map((at) => there(year, at, 'Mississippi'))
  expect([-3000, -1799, 1, 499, 501, 1000, 1001, 2024].map(on)).toEqual([
    [false, false, false], [true, true, false], [true, true, false], [true, true, false],
    [true, false, false], [true, false, false], [true, true, true], [true, true, true],
  ])
})
