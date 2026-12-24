import { feature } from 'topojson-client'
import type { MultiPolygon, Position } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
import type { Disputes, EntityIndex, Polity, Timeline, TimelineFile } from '../types'
import { indexAt, makeTimeline, nearest } from '../lib/time'
import { unpack, type PackedShapes } from './eras'

const getJson = async <T>(name: string): Promise<T> => {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}`)
  if (!res.ok) throw new Error(`Failed to load ${name}: HTTP ${res.status}`)
  return res.json() as Promise<T>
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

type PolityRow = [0 | string, string, string, 0 | string, 0 | string, number[], number, number]

export async function loadBoot(): Promise<[Timeline, EntityIndex, Polity[]]> {
  const [timeline, entities, polities] = await Promise.all([
    getJson<TimelineFile>('timeline.json'),
    getJson<EntityIndex>('entities.json'),
    getJson<PolityRow[]>('polities.json'),
  ])
  return [
    makeTimeline(timeline),
    entities,
    polities.map(([name, label, entity, wiki, part, spans, peak, peakYear]) => ({
      name: name || label,
      label,
      entity,
      wiki: wiki || undefined,
      part: part || undefined,
      spans: Array.from({ length: spans.length / 2 }, (_, i): [number, number] => [spans[i * 2], spans[i * 2 + 1]]),
      peak,
      peakYear,
    })),
  ]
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
}
const point = (lon: unknown, lat: unknown): Position | null =>
  lon === null ? null : [lon as number, lat as number]

const loadEraFile = cached(async (from: number): Promise<StateShape[]> => {
  const file = await getJson<PackedShapes>(`states/${from}.json`)
  const geometry = unpack(file)
  return file.rows.map((r, i) => ({
    polity: r[0] as number,
    from: r[1] as number,
    to: r[2] as number,
    km2: r[3] as number,
    label: point(r[4], r[5]),
    geometry: () => geometry(i),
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
}
export const peoplesYear = (t: Timeline, year: number): number => nearest(t.peoples, year)
export const loadPeoples = cached(async (mapYear: number): Promise<PeopleShape[]> => {
  const file = await getJson<PackedShapes>(`peoples/${mapYear}.json`)
  const geometry = unpack(file)
  return file.rows.map((r, i) => ({
    id: r[0] as string,
    km2: r[1] as number,
    label: point(r[2], r[3]),
    geometry: () => geometry(i),
  }))
})

export const loadLand = cached(async (name: 'land.json'): Promise<MultiPolygon> => {
  const topo = await getJson<Topology<Record<string, GeometryCollection>>>(name)
  const land = feature(topo, Object.values(topo.objects)[0])
  const coordinates = ('features' in land ? land.features : [land]).flatMap(({ geometry: g }) =>
    g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [],
  )
  return { type: 'MultiPolygon', coordinates }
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
