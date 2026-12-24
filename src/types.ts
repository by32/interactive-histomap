export interface Family {
  id: string
  label: string
  color: string
  order: number
}

/** [first missing year, last missing year, who held the land, written reason] */
export type Gap = [from: number, to: number, holder: string | null, why: string | null]

/** public/data/timeline.json */
export interface TimelineFile {
  /** every year in which any border on the map changes */
  dates: number[]
  /** prehistoric maps from before the first recorded state */
  mapOnly: number[]
  /** years with a map of peoples and cultures */
  peoples: number[]
  last: number
  /** km² held by all states, per date: the ribbon's denominator */
  stateArea: number[]
  families: Family[]
  /** state ids in ribbon stacking order, ending with '_other' */
  streams: string[]
  /** km² over time for every state, as runs over `dates`: [first, last, km², …] */
  series: Record<string, number[]>
  /** the years each file of state borders covers */
  eras: [from: number, to: number][]
  gaps: Record<string, Gap[]>
  /** ids from old shared links -> today's id */
  redirects: Record<string, string>
}

export interface Timeline extends TimelineFile {
  /** everywhere the arrow keys stop: `mapOnly` then `dates` */
  stops: number[]
  first: number
}

/** s: state · c: people, culture or region */
export type EntityKind = 's' | 'c'

export interface EntityInfo {
  n: string
  /** compact display name for tight labels */
  s?: string
  k: EntityKind
  c: string
  /** family id */
  f?: string
  /** Wikipedia article title */
  w?: string
  /** years the primary source records the state, as [from, to] pairs */
  spans?: [number, number][]
  /** years whose basemap draws it, for peoples and basemap-only states */
  maps?: number[]
  /** never drawn itself: the state that holds its land */
  in?: string
  /** peak area, km² */
  peak: number
  peakYear?: number
}

export type EntityIndex = Record<string, EntityInfo>

/** one state in the primary source; several can make up one entity */
export interface Polity {
  name: string
  label: string
  entity: string
  wiki?: string
  /** the union it belonged to, if any */
  part?: string
  spans: [number, number][]
  peak: number
  peakYear: number
}

/** public/data/disputes.json: [year index, Cliopatria km², basemap km², holder in the other source] */
export type Figure = [number, number, number, string?]
export interface Ruling {
  id: string
  from: number
  to: number
  why: string
  source: string
}
export interface Disputes {
  years: number[]
  /** the sources agree when their figures are within this ratio */
  ratio: number
  figures: Record<string, Figure[]>
  rulings: Ruling[]
  /** peak areas published by other researchers: [km², year, source] */
  published: Record<string, [number, number, string]>
}

export interface HistoricalEvent {
  y: number
  t: string
  /** the state it happened to */
  e?: string
  k?: string
  c?: [number, number]
  /** page of a 3D walkthrough, relative to the site root */
  w?: string
}

export type TimeScaleMode = 'linear' | 'compressed'
