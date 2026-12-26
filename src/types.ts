export interface Family {
  id: string
  label: string
  color: string
  order: number
}

/**
 * Years in which a band is missing between two stretches of its record. `held`
 * says who had most of its own land from each date on: a state id, 'divided'
 * among several, or 'none'. `why` is a written reason, where that is not enough.
 */
export type Gap = [from: number, to: number, held: [from: number, by: string][], why?: string]

/** a state id or article title, or one from each year on when it changes over time */
export type ByYear = string | [from: number, value: string][]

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
  /** ids from old shared links -> today's id, or one id from each year on */
  redirects: Record<string, ByYear>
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
  w?: ByYear
  /** years the primary source records the state, as [from, to] pairs */
  spans?: [number, number][]
  /** years whose basemap draws it, for peoples and basemap-only states */
  maps?: number[]
  /** the state that holds its land in years it is not drawn itself, or one from each year on */
  in?: ByYear
  /** years in which a basemap state is left out, because the primary source draws it under another name */
  aside?: [number, number][]
  /** peak area, km² */
  peak: number
  peakYear?: number
  /** other names for it, with the year to go to */
  also?: [name: string, year: number][]
}

export type EntityIndex = Record<string, EntityInfo>

/** one state in the primary source; several can make up one entity */
export interface Polity {
  name: string
  label: string
  entity: string
  /** article title, when it is not simply the label */
  wiki?: ByYear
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
  /** states compared as part of an empire: the years one state held most of their land, as [from, to, that state] */
  inside: Record<string, [from: number, to: number, holder: string, partly?: 1][]>
  rulings: Ruling[]
  /** peak areas published by other researchers; `of` names the one state meant, if not all of it */
  published: Record<string, [km2: number, year: number, source: string, of?: string][]>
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

export type TimeScaleMode = 'linear' | 'recent'
