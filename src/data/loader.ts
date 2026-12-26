import type { MultiPolygon, Position } from 'geojson'
import type { Disputes, EntityIndex, Polity, Timeline, TimelineFile } from '../types'
import { retune } from '../lib/colour'
import { indexAt, makeTimeline, peoplesYear } from '../lib/time'
import { unpack, unpackLines, type PackedShapes, type Step } from './eras'
import { parsePolities, type PolityRow } from './polities'

/** the build stamps every address, so a browser never mixes one release's data with another's */
export const dataUrl = (name: string) => `${import.meta.env.BASE_URL}data/${name}?v=${__DATA_VERSION__}`

const getJson = async <T>(name: string): Promise<T> => {
  const res = await fetch(dataUrl(name))
  if (!res.ok) throw new Error(`Failed to load ${name}: HTTP ${res.status}`)
  return res.json() as Promise<T>
}

/** a file the whole map depends on is worth a few tries on a poor connection */
async function getPatiently<T>(name: string): Promise<T> {
  for (const wait of [500, 2000, 6000]) {
    try {
      return await getJson<T>(name)
    } catch {
      await new Promise((done) => setTimeout(done, wait))
    }
  }
  return getJson<T>(name)
}

/** remember results by key; a failed load is forgotten so it can be retried */
function cached<K, V>(load: (key: K) => Promise<V>): (key: K) => Promise<V> {
  const cache = new Map<K, Promise<V>>()
  return (key) => {
    let hit = cache.get(key)
    if (!hit) {
      hit = load(key)
      cache.set(key, hit)
      hit.catch(() => cache.delete(key))
    }
    return hit
  }
}

export async function loadBoot(): Promise<[Timeline, EntityIndex, Polity[]]> {
  const [timeline, entities, polities] = await Promise.all([
    getJson<TimelineFile>('timeline.json'),
    getJson<EntityIndex>('entities.json'),
    getJson<PolityRow[]>('polities.json'),
  ])
  return [...retune(makeTimeline(timeline), entities), parsePolities(polities)]
}

export const loadDisputes = cached((name: 'disputes.json') => getJson<Disputes>(name))

/** one state's borders over the years they held */
export interface StateShape {
  polity: number
  from: number
  to: number
  km2: number
  label: Position | null
  geometry: () => MultiPolygon
  outlines: () => Step[][]
}
const point = (lon: unknown, lat: unknown): Position | null =>
  lon === null ? null : [lon as number, lat as number]

const loadEraFile = cached(async (from: number): Promise<StateShape[]> => {
  const file = await getPatiently<PackedShapes>(`states/${from}.json`)
  const shapes = unpack(file)
  return file.rows.map((r, i) => ({
    polity: r[0] as number,
    from: r[1] as number,
    to: r[2] as number,
    km2: r[3] as number,
    label: point(r[4], r[5]),
    geometry: () => shapes(i),
    outlines: () => shapes.outlines(i),
  }))
})

const eraIndex = (t: Timeline, year: number) => indexAt(t.eras.map((e) => e[0]), year)

/** every state on the map in `year` */
export async function loadStates(t: Timeline, year: number): Promise<StateShape[]> {
  const era = t.eras[eraIndex(t, year)]
  if (!era) return []
  return (await loadEraFile(era[0])).filter((r) => r.from <= year && year <= r.to)
}

/** a people, culture, or state only historical-basemaps draws */
export interface PeopleShape {
  id: string
  km2: number
  label: Position | null
  geometry: () => MultiPolygon
  outlines: () => Step[][]
}
export const loadPeoples = cached(async (mapYear: number): Promise<PeopleShape[]> => {
  const file = await getJson<PackedShapes>(`peoples/${mapYear}.json`)
  const shapes = unpack(file)
  return file.rows.map((r, i) => ({
    id: r[0] as string,
    km2: r[1] as number,
    label: point(r[2], r[3]),
    geometry: () => shapes(i),
    outlines: () => shapes.outlines(i),
  }))
})

/** the coastline, and the lakes that were not always as they are now */
export interface Coast {
  land: MultiPolygon
  /** all that is not land, in pieces small enough for the map to fill */
  water: MultiPolygon
  lakes: { from: number | null; to: number | null; geometry: MultiPolygon }[]
}
/** a stretch of river, with the years its bed lay where it does today */
export interface River {
  rank: number
  from: number | null
  to: number | null
  lines: Position[][]
}
export const loadRivers = async (): Promise<River[]> => {
  type Row = [name: string, rank: number, from: number | null, to: number | null, lines: number[]]
  const file = await getPatiently<{ scale: number; lines: string[]; rows: Row[] }>('rivers.json')
  const lines = unpackLines(file)
  return file.rows.map(([, rank, from, to, ids]) => ({ rank, from, to, lines: ids.map((id) => lines[id]) }))
}

/** `land.json` for the whole world, `land-fine.json` for a closer look */
export const loadCoast = cached(async (name: 'land.json' | 'land-fine.json'): Promise<Coast> => {
  const file = await getPatiently<PackedShapes>(name)
  const shapes = unpack(file)
  return {
    land: shapes(0),
    water: shapes(1),
    lakes: file.rows.slice(2).map(([from, to], i) => ({ from: from as number | null, to: to as number | null, geometry: shapes(i + 2) })),
  }
})

/** fetch the next files before playback or scrubbing reaches them */
export function prefetchAround(t: Timeline, year: number): void {
  const e = eraIndex(t, year)
  const p = t.peoples.indexOf(peoplesYear(t, year))
  for (const d of [1, -1]) {
    if (t.eras[e + d]) loadEraFile(t.eras[e + d][0]).catch(() => {})
    if (t.peoples[p + d] !== undefined) loadPeoples(t.peoples[p + d]).catch(() => {})
  }
}
