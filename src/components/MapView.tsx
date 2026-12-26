import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Map as MapLibreMap, NavigationControl, AttributionControl, setWorkerUrl } from 'maplibre-gl'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  LngLat,
  MapLayerMouseEvent,
  MapMouseEvent,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Position } from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
import { fingers, useStore } from '../store'
import { dataUrl, loadLand, loadPeoples, loadStates, prefetchAround, type PeopleShape, type StateShape } from '../data/loader'
import { hatchTile } from '../lib/canvas'
import { colourOf, deep, INK, LAND, quiet, SHORE, WATER } from '../lib/colour'
import { BEYOND, isClear, middleOf, placeMapNames, touch, type Box, type Lands, type MapName, type Screen, type Shape } from '../lib/mapNames'
import { openEvent } from '../lib/openEvent'
import { valueIn } from '../lib/search'
import { extentOf, inRing, inShape, openSpot, type Corners } from '../lib/shapes'
import { inSpans, peoplesYear, recordSpan } from '../lib/time'
import type { ByYear, EntityInfo, HistoricalEvent, Timeline } from '../types'
import events from '../data/events.json'
import YearReadout from './YearReadout'

const BATTLES = (events as HistoricalEvent[]).filter((ev) => ev.k === 'battle' && ev.c)
/** a battle stays on the map while its borders do, and at least this many years either side */
const BATTLE_WINDOW = 3

const ink = (alpha: number) => `rgba(20,24,29,${alpha})`
const white = (alpha: number) => `rgba(255,255,255,${alpha})`
const square = (size: number): CanvasRenderingContext2D => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return canvas.getContext('2d')!
}

// crossed swords on a white disc, drawn at runtime so no glyph range is needed
const battleIcon = (): ImageData => {
  const s = 52
  const ctx = square(s)
  ctx.arc(s / 2, s / 2, 22, 0, Math.PI * 2)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.lineWidth = 3.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const side of [1, -1]) {
    const at = (x: number, y: number): [number, number] => [s / 2 + side * x, s / 2 + y]
    ctx.moveTo(...at(-10, -10))
    ctx.lineTo(...at(10, 10))
    ctx.moveTo(...at(2.5, 9.5))
    ctx.lineTo(...at(9.5, 2.5))
  }
  ctx.stroke()
  return ctx.getImageData(0, 0, s, s)
}

// a small ring, so that a city is not taken for anything on the timeline
const cityIcon = (): ImageData => {
  const s = 24
  const ctx = square(s)
  ctx.arc(s / 2, s / 2, 6.4, 0, Math.PI * 2)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 3.2
  ctx.stroke()
  return ctx.getImageData(0, 0, s, s)
}

/** everything that is not land, as polygons: trims borders that stray offshore */
const seaFrom = (land: Position[][][]): Feature[] => {
  const world: Position[] = [[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]]
  const ocean = [world]
  const lakes = land.flatMap((p) => p.slice(1)).map((shore) => [shore])
  // an island belongs to the water around it: a hole inside a hole draws seams
  for (const [coast] of land) (lakes.find(([shore]) => inRing(coast[0], shore)) ?? ocean).push(coast)
  return [ocean, ...lakes].map((coordinates) => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates },
  }))
}

/** the shoreline itself, without the straight cuts where the world map ends */
const coastFrom = (land: Position[][][]): Geometry => {
  const atEdge = ([x, y]: Position) => Math.abs(x) > 179.9 || y < -85
  const coordinates: Position[][] = []
  for (const ring of land.flat()) {
    let line: Position[] = []
    ring.forEach((at, i) => {
      if (i && atEdge(at) && atEdge(ring[i - 1])) {
        coordinates.push(line)
        line = []
      }
      line.push(at)
    })
    coordinates.push(line)
  }
  return { type: 'MultiLineString', coordinates: coordinates.filter((line) => line.length > 1) }
}

// the worker files are served by the maplibre-worker-assets plugin (vite.config.ts)
setWorkerUrl(`${import.meta.env.BASE_URL}maplibre-worker/maplibre-gl-worker.mjs`)

// With no glyph address in the style, MapLibre draws the names itself from the page's
// own typeface, taking the weight from the first name in the stack.
const NAMES = ['Instrument Sans Medium', 'Instrument Sans']
const QUIET_NAMES = ['Instrument Sans']
/** both files of the typeface: a letter drawn before its file arrives would keep a stand-in shape */
const typeface = () => Promise.all(['a', 'ā'].map((letter) => document.fonts.load('24px "Instrument Sans"', letter)))

const BLANK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': WATER } }],
}

/** until this year every recorded state lies between the Nile and the Yellow River, and the map shows them close to */
const FIRST_AGE_ENDS = -551
type Home = 'first' | 'world'
const homeIn = (t: Timeline | null, year: number): Home =>
  t && year >= t.dates[0] && year <= FIRST_AGE_ENDS ? 'first' : 'world'
/** the year has settled once it has not changed for this long, ms */
const SETTLED = 500
const firstView = (width: number): Corners => (width < 700 ? [[23, 13], [80, 42]] : [[13, 8], [124, 45]])
/** which leaves the Nile clear of the year, and Anatolia of the search bar */
const firstPadding = (width: number) => (width < 700 ? 0 : { top: 60, right: 0, bottom: 0, left: Math.min(300, width * 0.23) })
/** the world once, edge to edge; where it does not fit, the Old World */
const worldView = (width: number): { center: [number, number]; zoom: number } =>
  width < 1350 ? { center: [width < 700 ? 38 : 20, 25], zoom: 1.4 } : { center: [0, 28], zoom: Math.log2(width / 512) }

/** cities are named from this zoom on */
const CITY_NAMES = 2.7

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
/** stands in for the bare land until it has loaded */
const NO_LAND: Shape = { geometry: () => ({ type: 'MultiPolygon', coordinates: [] }) }

interface Place {
  n: string
  x: number
  y: number
  f: number
  t?: number
  w?: string
}

const grown = ([[x0, y0], [x1, y1]]: Corners, by: number): Corners => {
  const [dx, dy] = [Math.max(3, (x1 - x0) * by), Math.max(3, (y1 - y0) * by)]
  return [[x0 - dx, Math.max(-60, y0 - dy)], [x1 + dx, Math.min(78, y1 + dy)]]
}
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const HOVER: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false]
/** the selected state keeps its colour, and all the others lose theirs */
const colour = (selectedId: string | null): ExpressionSpecification =>
  selectedId ? ['case', ['any', ['==', ['get', 'id'], selectedId], HOVER], ['get', 'c'], ['get', 'q']] : ['get', 'c']
const opacity = (rest: number): ExpressionSpecification => ['case', HOVER, rest * 0.8, rest]
/** where peoples live is faint from afar, under the states that are the map's subject */
const PEOPLES_FAINT: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 1.5, ['case', HOVER, 1, 0.5], 5, 1]
/** before the first state they are the subject, in a tint that stands off the bare land */
const PEOPLES_CLEAR: ExpressionSpecification = ['interpolate', ['linear'], ['case', HOVER, 0.3, 0.14], 0, ['to-color', ['get', 'c']], 1, ['to-color', ['get', 'd']]]
const QUIET_INK: ExpressionSpecification = ['match', ['get', 'kind'], 'c', '#616b74', '#3a434b']
const SHAPES = ['polities-fill', 'basemap-fill', 'peoples-fill'] as const

/** borders before treaties and surveys were zones, not lines, and are drawn that way */
const borderStyle = (year: number) =>
  year < 1650 ? { color: ink(0.62), dash: [2.4, 2.2] }
  : year < 1815 ? { color: ink(0.62), dash: [1.4, 1] }
  : { color: ink(0.6), dash: [1, 0] }

const shape = (properties: Record<string, unknown>, geometry: Geometry): Feature => ({ type: 'Feature', properties, geometry })
const collect = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features })

/** room for the search bar above and the details beside or below, so a state is never behind them */
const clearOfPanels = (map: MapLibreMap) => {
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  const panel = document.querySelector<HTMLElement>('.info-panel')
  // on a phone held sideways there is only a strip between the search bar and the timeline,
  // with the details beside it, or over it if it is a small one
  if (h < 240) return { top: 66, right: (w < 700 ? 0 : (panel?.offsetWidth ?? 0)) + 20, bottom: 4, left: w < 700 ? 20 : 150 }
  if (w < 700) return { top: 76, right: 20, bottom: Math.min(h * 0.6, (panel?.offsetHeight ?? 0) + 30), left: 20 }
  return { top: 84, right: panel ? panel.offsetWidth + 40 : 48, bottom: 40, left: 48 }
}
/**
 * Go to a state in the part of the map that nothing covers. The map's own fitBounds stops short of
 * its place when it cannot zoom out as far as it wants to, as on a small phone. What still does not
 * fit then gives way to its heart: the middle of the British Empire is open sea.
 */
const travel = (map: MapLibreMap, whole: Corners, heart: Corners, maxZoom: number, duration: number) => {
  const padding = clearOfPanels(map)
  const wanted = map.cameraForBounds(whole, { padding, maxZoom })?.zoom ?? 0
  const zoom = Math.max(map.getMinZoom(), wanted)
  const [a, b] = (zoom - wanted > 0.3 ? heart : whole).map((at) => map.project(at))
  // the middle of the map, not the state's own with an offset: that would first be kept clear of the poles
  const scale = 2 ** (map.getZoom() - zoom)
  const [dx, dy] = [((padding.left - padding.right) / 2) * scale, ((padding.top - padding.bottom) / 2) * scale]
  map.easeTo({ center: map.unproject([(a.x + b.x) / 2 - dx, (a.y + b.y) / 2 - dy]), zoom, duration })
}
/** move the map by just enough to bring a spot out from behind the details */
const uncover = (map: MapLibreMap, spot: LngLat) => {
  const { x, y } = map.project(spot)
  const under = coveredParts(map, '.info-panel').find(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1)
  if (!under) return
  const [left, top] = under
  // to the left of details that stand beside the map, and above a sheet, if the search bar leaves room there
  const by: [number, number] = left > map.getContainer().clientWidth / 3 ? [x - left + 24, 0] : [0, top > 120 ? y - top + 30 : 0]
  map.panBy(by, { duration: still() ? 0 : 400 })
}
const YEAR = '.year-readout'
const PANELS = '.header, .info-panel, .maplibregl-ctrl-group, .maplibregl-ctrl-attrib'
/** the parts of the map something floats over */
const coveredParts = (map: MapLibreMap, what: string): Box[] => {
  const at = map.getContainer().getBoundingClientRect()
  return [...document.querySelectorAll(what)].flatMap((el): Box[] => {
    const r = el.getBoundingClientRect()
    // on a low phone the details take the year's place
    if (!r.width || getComputedStyle(el).visibility === 'hidden') return []
    return [[r.left - at.left, r.top - at.top, r.right - at.left, r.bottom - at.top]]
  })
}
const pen = document.createElement('canvas').getContext('2d')!
const nameWidths = new Map<string, number>()
const nameWidth = (text: string): number => {
  let w = nameWidths.get(text)
  if (w === undefined) {
    pen.font = "500 100px 'Instrument Sans', system-ui, sans-serif"
    nameWidths.set(text, (w = pen.measureText(text).width / 100))
  }
  return w
}

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const peoplesKey = useRef('')
  /** what is on the map, with every name for the year before any is left out for want of room */
  const now = useRef({
    states: [] as MapName[],
    peoples: [] as MapName[],
    lands: [{ kind: 'land', shape: NO_LAND }] as Lands,
    cities: [] as Place[],
    battles: [] as Position[],
  })
  /** the view the names were last placed for */
  const placedFor = useRef<{ zoom: number; center: LngLat; boxes: Box[] } | null>(null)
  const frame = useRef(0)
  /** the states of a new year are on their way, and their names with them */
  const waiting = useRef(false)
  /** whether the map shows peoples alone, with no state among them */
  const alone = useRef(false)
  /** who chose the part of the world on screen: the app, a selected state, or the reader */
  const framing = useRef<'opening' | 'state' | 'reader'>('opening')
  /** where on the map itself the state was picked, which the reader is looking at */
  const chosenAt = useRef<LngLat | null>(null)
  /** the home view last gone to: the year decides which it is */
  const home = useRef<Home>('world')
  /** a finger or a mouse button is down */
  const pressed = useRef(false)
  const [ready, setReady] = useState(false)
  /** this year's borders could not be loaded */
  const [missing, setMissing] = useState(false)
  const timeline = useStore((s) => s.timeline)
  const entities = useStore((s) => s.entities)
  const polities = useStore((s) => s.polities)
  const year = useStore((s) => s.year)
  const selectedId = useStore((s) => s.selectedId)

  useEffect(() => {
    if (!containerRef.current) return
    const { clientWidth } = containerRef.current
    const { year: opening, timeline: record } = useStore.getState()
    home.current = homeIn(record, opening)
    const map = new MapLibreMap({
      container: containerRef.current,
      style: BLANK_STYLE,
      ...(home.current === 'first' ? { bounds: firstView(clientWidth), fitBoundsOptions: { padding: firstPadding(clientWidth) } } : worldView(clientWidth)),
      minZoom: 0.6,
      maxZoom: 7,
      renderWorldCopies: true,
      // fading names in and out would redraw the map for 300 ms after every change
      fadeDuration: 0,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation() // Shift+arrows step single years
    map.addControl(
      new AttributionControl({
        compact: false, // the licences ask for it: never folded away
        customAttribution:
          '<a href="https://zenodo.org/records/24518977" target="_blank" rel="noreferrer">Cliopatria</a> (CC BY 4.0) · <a href="https://github.com/aourednik/historical-basemaps" target="_blank" rel="noreferrer">historical-basemaps</a> (GPL-3.0)',
      }),
    )
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right') // above the attribution

    map.on('load', () => {
      map.addImage('hatch', hatchTile().getContext('2d')!.getImageData(0, 0, 14, 14), { pixelRatio: 2 })
      // cut with the usual margin around each tile, this coast floods Iberia and west Africa between zooms 3 and 4
      map.addSource('sea', { type: 'geojson', data: EMPTY, buffer: 64 })
      // the names with their lines, and the cities, are one source: each one sent makes the map draw again
      for (const id of ['coast', 'names']) map.addSource(id, { type: 'geojson', data: EMPTY })
      // every state of an entity shares its id, so hovering lights all of them
      for (const id of ['peoples', 'polities']) map.addSource(id, { type: 'geojson', data: EMPTY, promoteId: 'id' })
      // peoples and cultures, then states only historical-basemaps draws, then states
      map.addLayer({
        id: 'peoples-fill',
        type: 'fill',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 'c'],
        paint: { 'fill-color': ['get', 'c'], 'fill-opacity': PEOPLES_FAINT },
      })
      map.addLayer({
        id: 'peoples-outline',
        type: 'line',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 'c'],
        layout: { visibility: 'none' },
        paint: { 'line-color': ['get', 'd'], 'line-width': 0.6, 'line-opacity': 0.7 },
      })
      map.addLayer({
        id: 'basemap-fill',
        type: 'fill',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 's'],
        paint: { 'fill-color': ['get', 'c'], 'fill-opacity': opacity(0.8) },
      })
      map.addLayer({
        id: 'basemap-hatch',
        type: 'fill',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 's'],
        paint: { 'fill-pattern': 'hatch' },
      })
      // most of them share one colour, so only a line tells neighbours apart
      map.addLayer({
        id: 'basemap-outline',
        type: 'line',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 's'],
        paint: { 'line-color': ink(0.4), 'line-width': 0.7 },
      })
      // the source's coast is only good to about 8 km: let colours run that far
      // under the sea so no sliver of bare land shows along the shore
      map.addLayer({
        id: 'polities-bleed',
        type: 'line',
        source: 'polities',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'c'],
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 0, 0.15, 7, 19],
          'line-opacity': opacity(1),
        },
      })
      map.addLayer({
        id: 'polities-fill',
        type: 'fill',
        source: 'polities',
        paint: { 'fill-color': ['get', 'c'], 'fill-opacity': opacity(1) },
      })
      map.addLayer({ id: 'polities-outline', type: 'line', source: 'polities', paint: { 'line-width': 0.8 } })
      map.addLayer({
        id: 'polities-selected',
        type: 'line',
        source: 'polities',
        filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': ['get', 'd'], 'line-width': 1.8 },
      })
      map.addLayer({
        id: 'peoples-selected',
        type: 'line',
        source: 'peoples',
        filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': ['get', 'd'], 'line-width': 1.8 },
      })
      map.addLayer({ id: 'sea', type: 'fill', source: 'sea', paint: { 'fill-color': WATER } })
      map.addLayer({ id: 'coast', type: 'line', source: 'coast', paint: { 'line-color': SHORE, 'line-width': 0.8 } })
      // empire-focus ghost trace: the selected polity's extent in every era
      map.addSource('focus-ghost', { type: 'geojson', data: EMPTY })
      map.addLayer(
        {
          id: 'focus-ghost-fill',
          type: 'fill',
          source: 'focus-ghost',
          paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.14 },
        },
        'polities-selected',
      )
      map.addLayer(
        {
          id: 'focus-ghost-line',
          type: 'line',
          source: 'focus-ghost',
          paint: { 'line-color': ['get', 'c'], 'line-width': 0.7, 'line-opacity': 0.55 },
        },
        'polities-selected',
      )
      // historical cities, under every name: each is marked, and named where there is room
      map.addImage('city-icon', cityIcon(), { pixelRatio: 2 })
      map.addLayer({
        id: 'cities-dot',
        type: 'symbol',
        source: 'names',
        filter: ['==', ['get', 'kind'], 'city'],
        layout: {
          'icon-image': 'city-icon',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 1.4, 0.4, 3, 0.8, 5, 1],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      })
      map.addLayer({
        id: 'cities-label',
        type: 'symbol',
        source: 'names',
        filter: ['==', ['get', 'kind'], 'city'],
        minzoom: CITY_NAMES,
        layout: {
          'symbol-sort-key': ['get', 'f'],
          'text-field': ['get', 'label'],
          'text-font': QUIET_NAMES,
          'text-size': 12,
          'text-variable-anchor': ['top', 'left', 'right', 'bottom'],
          'text-radial-offset': 0.5,
          'text-justify': 'auto',
        },
        paint: {
          'text-color': '#2c343c',
          'text-halo-color': white(0.85),
          'text-halo-width': 1.2,
        },
      })
      // Names, where lib/mapNames.ts puts them. They are drawn whatever they meet, and as MapLibre
      // settles the topmost layers first, a city's name gives way to them.
      const nameLayer = {
        type: 'symbol',
        source: 'names',
        layout: {
          'text-field': ['get', 'n'],
          'text-size': ['get', 'size'],
          'text-max-width': ['get', 'em'],
          'text-allow-overlap': true,
        },
      } as const satisfies Omit<SymbolLayerSpecification, 'id'>
      map.addLayer({
        id: 'leaders',
        type: 'line',
        source: 'names',
        filter: ['==', ['get', 'kind'], 'line'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': INK, 'line-width': 1.1 },
      })
      map.addLayer({
        ...nameLayer,
        id: 'labels-cultures',
        filter: ['in', ['get', 'kind'], ['literal', ['b', 'c']]],
        layout: { ...nameLayer.layout, 'text-font': QUIET_NAMES },
        paint: {
          'text-color': QUIET_INK,
          // against the hatching a name needs more of an edge
          'text-halo-color': ['match', ['get', 'kind'], 'b', white(0.85), white(0.6)],
          'text-halo-width': 1,
        },
      })
      map.addLayer({
        ...nameLayer,
        id: 'labels-states',
        filter: ['==', ['get', 'kind'], 's'],
        layout: { ...nameLayer.layout, 'text-font': NAMES },
        paint: {
          'text-color': INK,
          'text-halo-color': white(0.6),
          'text-halo-width': 1.1,
        },
      })
      // battle markers at their moment in time
      map.addImage('battle-icon', battleIcon(), { pixelRatio: 2 })
      map.addSource('battles', { type: 'geojson', data: EMPTY })
      map.addLayer({
        id: 'battles-icon',
        type: 'symbol',
        source: 'battles',
        layout: {
          'icon-image': 'battle-icon',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.7, 5, 1],
          'icon-allow-overlap': true,
        },
      })
      map.on('mousemove', 'battles-icon', (e: MapLayerMouseEvent) => {
        if (fingers()) return
        const hits = (e.features ?? []).map((f) => f.properties as HistoricalEvent)
        if (hits.length) {
          useStore.getState().setHoveredEvents(hits)
          map.getCanvas().style.cursor = 'pointer'
        }
      })
      map.on('mouseleave', 'battles-icon', () => {
        // a tapped note stays until the next tap
        if (!useStore.getState().tapped) useStore.getState().setHoveredEvents([])
        map.getCanvas().style.cursor = ''
      })
      map.on('mousemove', 'cities-dot', (e: MapLayerMouseEvent) => {
        if (fingers()) return
        const p = e.features?.[0]?.properties as Place | undefined
        if (p) {
          useStore.getState().setHoveredCity({ n: p.n, f: p.f, t: p.t, w: p.w })
          map.getCanvas().style.cursor = 'pointer'
        }
      })
      map.on('mouseleave', 'cities-dot', () => {
        useStore.getState().setHoveredCity(null)
        map.getCanvas().style.cursor = ''
      })

      const shapeAt = (e: MapMouseEvent): { id: string; p?: number } | null => {
        const hits = map.queryRenderedFeatures(e.point, { layers: [...SHAPES] })
        return (hits[0]?.properties as { id: string; p?: number } | undefined) ?? null
      }
      let raf = 0
      map.on('mousemove', (e: MapMouseEvent) => {
        if (raf || fingers()) return
        raf = requestAnimationFrame(() => {
          raf = 0
          const hit = shapeAt(e)
          const s = useStore.getState()
          s.setHovered(hit?.id ?? null, hit?.p ?? null)
          // a city or battle at sea is clickable with no state under it
          map.getCanvas().style.cursor = hit || s.hoveredCity || s.hoveredEvents.length ? 'pointer' : ''
        })
      })
      map.on('mouseout', () => {
        cancelAnimationFrame(raf)
        raf = 0
        useStore.getState().setHovered(null)
        map.getCanvas().style.cursor = ''
      })
      map.on('click', (e: MapMouseEvent) => {
        const battleHits = map.queryRenderedFeatures(e.point, { layers: ['battles-icon'] })
        const battle = battleHits[0]?.properties as HistoricalEvent | undefined
        if (battle) {
          openEvent(battle)
          // no hover on touch devices: show the note briefly on tap
          if (fingers()) useStore.getState().noteEvents(battleHits.map((f) => f.properties as HistoricalEvent))
          return
        }
        const cityHits = map.queryRenderedFeatures(e.point, { layers: ['cities-dot'] })
        const city = cityHits[0]?.properties as Place | undefined
        // a finger is told what it pressed first, and taken to the article by a tap while the note is up
        const { hoveredCity, noteCity } = useStore.getState()
        if (city && fingers() && hoveredCity?.n !== city.n) return noteCity({ n: city.n, f: city.f, t: city.t, w: city.w })
        if (city?.w) {
          window.open(
            `https://en.wikipedia.org/wiki/${encodeURIComponent(city.w.replace(/ /g, '_'))}`,
            '_blank',
            'noreferrer',
          )
          return
        }
        const hit = shapeAt(e)
        const { selectedId: current, selectedPolity, setSelected } = useStore.getState()
        const again = hit?.id === current && (hit?.p ?? null) === selectedPolity
        chosenAt.current = hit !== null && hit.id !== current ? e.lngLat : null
        setSelected(again ? null : (hit?.id ?? null), hit?.p ?? null)
      })
      typeface().finally(() => mapRef.current === map && setReady(true))
    })
    map.on('movestart', (e) => {
      if (!e.originalEvent) return
      framing.current = 'reader'
      // the note of a city that was tapped does not ride along with the finger
      if (fingers()) useStore.getState().setHoveredCity(null)
    })
    // a move that the wheel starts does not say so
    map.on('wheel', () => {
      framing.current = 'reader'
    })

    mapRef.current = map
    if (import.meta.env.DEV) (window as { __map?: unknown }).__map = map
    return () => {
      mapRef.current = null
      map.remove()
    }
  }, [])

  const placeNames = useCallback(() => {
    const map = mapRef.current
    if (!map?.getSource('names')) return
    const { clientWidth: w, clientHeight: h } = map.getContainer()
    const { states, peoples, lands, cities, battles } = now.current
    const toPx = (at: Position): [number, number] => {
      const { x, y } = map.project(at as [number, number])
      return [x, y]
    }
    const seeThrough = coveredParts(map, YEAR)
    const covered = [...coveredParts(map, PANELS), ...seeThrough]
    const { showCities, showBattles, selectedId } = useStore.getState()
    const screen: Screen = {
      w,
      h,
      zoom: map.getZoom(),
      toPx,
      fromPx: (x, y) => map.unproject([x, y]).toArray(),
      covered: [...covered, ...(showBattles ? battles.map(toPx).map(([x, y]): Box => [x - 9, y - 9, x + 9, y + 9]) : [])],
      seeThrough,
      cities: showCities ? cities.map((p) => toPx([p.x, p.y])) : [],
      width: nameWidth,
    }
    const placed = placeMapNames([...states, ...peoples], lands, screen, selectedId)
    placedFor.current = { zoom: screen.zoom, center: map.getCenter(), boxes: placed.names.map(({ box }) => box) }
    ;(map.getSource('names') as GeoJSONSource).setData(
      collect([
        ...cities.map((p) => {
          const [x, y] = toPx([p.x, p.y])
          const reach = 10 + nameWidth(p.n) * 12
          // near the edge or a control the ring stands alone
          const label = isClear([x - reach, y - 24, x + reach, y + 24], { w, h, covered }) ? p.n : ''
          return shape({ ...p, kind: 'city', label }, { type: 'Point', coordinates: [p.x, p.y] })
        }),
        ...placed.names.map(({ name, size, em, at }) => shape({ n: name.n, kind: name.kind, size, em }, { type: 'Point', coordinates: at })),
        ...placed.leaders.map((coordinates) => shape({ kind: 'line' }, { type: 'LineString', coordinates })),
      ]),
    )
  }, [])
  /** however many things have changed, the names are placed once, before the next frame */
  const writeNames = useCallback(() => {
    cancelAnimationFrame(frame.current)
    if (!waiting.current) frame.current = requestAnimationFrame(placeNames)
  }, [placeNames])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const goHome = useCallback((map: MapLibreMap) => {
    const { clientWidth } = map.getContainer()
    const { timeline, year } = useStore.getState()
    framing.current = 'opening'
    home.current = homeIn(timeline, year)
    const duration = still() ? 0 : 900
    if (home.current === 'first') map.fitBounds(firstView(clientWidth), { padding: firstPadding(clientWidth), duration })
    else map.easeTo({ ...worldView(clientWidth), duration })
  }, [])
  // the names suit one view: they are placed again when the map stops, and on the way before they run together or out
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const onMove = () => {
      const last = placedFor.current
      if (!last) return
      const { x, y } = map.project(last.center)
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      if (Math.abs(map.getZoom() - last.zoom) > 0.2 || Math.hypot(x - w / 2, y - h / 2) > BEYOND * 0.8) placeNames()
    }
    map.on('move', onMove)
    map.on('moveend', writeNames)
    // the controls slide aside for the details, and the names make way for where they end up
    const controls = map.getContainer()
    controls.addEventListener('transitionend', writeNames)
    // what is written around the year comes and goes, and may grow over a name
    const grew = new ResizeObserver(() => {
      if (placedFor.current?.boxes.some((b) => coveredParts(map, YEAR).some((year) => touch(b, year, 2)))) writeNames()
    })
    grew.observe(document.querySelector(YEAR)!)
    return () => {
      grew.disconnect()
      map.off('move', onMove)
      map.off('moveend', writeNames)
      controls.removeEventListener('transitionend', writeNames)
    }
  }, [ready, placeNames, writeNames])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    loadLand('land.json')
      .then((land) => {
        if (!mapRef.current) return
        // with the sea drawn on top, whatever shows through underneath is unclaimed land
        ;(map.getSource('sea') as GeoJSONSource).setData(collect(seaFrom(land.coordinates)))
        ;(map.getSource('coast') as GeoJSONSource).setData(shape({}, coastFrom(land.coordinates)))
        map.once('idle', () => map.setPaintProperty('bg', 'background-color', LAND))
        now.current.lands = [{ kind: 'land', shape: { geometry: () => land } }, ...now.current.lands.slice(1)]
        writeNames()
      })
      .catch((err) => console.error(err))
  }, [ready, writeNames])

  // year -> shapes. The map only changes at the recorded dates, so scrubbing
  // between two of them does no work.
  const mapYear = timeline ? recordSpan(timeline, year)[0] : null
  const basemapYear = timeline ? peoplesYear(timeline, year) : null
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !timeline || !entities || mapYear === null || basemapYear === null) return
    let cancelled = false
    waiting.current = true
    // either is worth drawing without the other, and another year's must not pass for this one's
    const failed = (err: unknown) => {
      console.error(err)
      return null
    }
    Promise.all([loadStates(timeline, mapYear).catch(failed), loadPeoples(basemapYear).catch(failed)])
      .then(([loaded, peoples]) => {
        if (cancelled || !mapRef.current) return
        const states = loaded ?? []
        const colours = (id: string) => {
          const c = colourOf(entities, id)
          return { c, q: quiet(c), d: deep(c) }
        }
        const props = (i: number) => ({ id: polities[i].entity, p: i, ...colours(polities[i].entity) })
        ;(map.getSource('polities') as GeoJSONSource).setData(collect(states.map((s) => shape(props(s.polity), s.geometry()))))
        // a basemap state steps aside whenever the primary source records it, under this name or another
        const recorded = ({ spans, aside }: EntityInfo) => inSpans(spans, mapYear) || inSpans(aside, mapYear)
        const here = (peoples ?? []).filter((p) => entities[p.id] && !recorded(entities[p.id]))
        const kindOf = (p: PeopleShape) => (entities[p.id].k === 's' ? 'b' : 'c')
        // where a state the primary source draws covers part of it, the name goes on the part in view
        const counted = states.map((s) => s.geometry())
        const named = here.flatMap((p): MapName[] => {
          const covered = p.label && entities[p.id].k === 's' && counted.some((g) => inShape(p.label!, g))
          const at = covered ? openSpot(p.geometry(), counted) : p.label
          return at ? [{ id: p.id, n: entities[p.id].s ?? entities[p.id].n, km2: p.km2, at, kind: kindOf(p), shape: p }] : []
        })
        now.current.states = states.map((s): MapName => {
          const { entity: id, label: n } = polities[s.polity]
          return { id, n, km2: s.km2, at: s.label ?? middleOf(s), kind: 's', shape: s }
        })
        now.current.peoples = named
        now.current.lands = [
          now.current.lands[0],
          ...(['c', 'b'] as const).flatMap((kind) => here.filter((p) => kindOf(p) === kind).map((p) => ({ kind, shape: p }))),
          ...states.map((s) => ({ kind: 's' as const, shape: s })),
        ]
        // the pointer has not moved, but what is under it may have changed
        const { hoveredOn, setHovered, setPeoplesNow } = useStore.getState()
        if (hoveredOn === 'map') setHovered(null)
        setMissing(!loaded)
        // the peoples stay put over most state borders: only resend them when they change
        const key = `${basemapYear} ${here.map((p) => p.id).join()}`
        if (key !== peoplesKey.current) {
          peoplesKey.current = key
          ;(map.getSource('peoples') as GeoJSONSource).setData(
            collect(here.map((p) => shape({ id: p.id, k: entities[p.id].k, ...colours(p.id) }, p.geometry()))),
          )
          // the key has a line about them, which has to be in its place before the names find theirs
          flushSync(() => setPeoplesNow({ year: basemapYear, km2: new Map(here.map((p) => [p.id, p.km2])) }))
        }
        // sent along with the borders, so that the map draws both at once
        waiting.current = false
        cancelAnimationFrame(frame.current)
        placeNames()
        // before the first state the map is about the peoples
        const only = loaded?.length === 0
        if (only === alone.current) return
        alone.current = only
        map.setPaintProperty('peoples-fill', 'fill-color', only ? PEOPLES_CLEAR : ['get', 'c'])
        map.setPaintProperty('peoples-fill', 'fill-opacity', only ? 1 : PEOPLES_FAINT)
        map.setLayoutProperty('peoples-outline', 'visibility', only ? 'visible' : 'none')
        map.setPaintProperty('labels-cultures', 'text-color', only ? INK : QUIET_INK)
      })
      .catch((err) => console.error(err))
    prefetchAround(timeline, mapYear)
    return () => {
      cancelled = true
    }
  }, [ready, timeline, entities, polities, mapYear, basemapYear, placeNames])

  const era = year < 1650 ? 0 : year < 1815 ? 1 : 2
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const style = borderStyle([0, 1650, 1815][era])
    map.setPaintProperty('polities-outline', 'line-color', style.color)
    map.setPaintProperty('polities-outline', 'line-dasharray', style.dash)
  }, [ready, era])

  // hover feature-state, driven by store so ribbon hover lights up the map too
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    return useStore.subscribe((state) => {
      const id = state.hoveredId
      if (id === hoveredRef.current) return
      for (const source of ['polities', 'peoples']) {
        if (hoveredRef.current) map.setFeatureState({ source, id: hoveredRef.current }, { hover: false })
        if (id) map.setFeatureState({ source, id }, { hover: true })
      }
      hoveredRef.current = id
    })
  }, [ready])

  // selection highlight + dimming
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    for (const layer of ['polities-selected', 'peoples-selected'])
      map.setFilter(layer, ['==', ['get', 'id'], selectedId ?? ''])
    map.setPaintProperty('polities-fill', 'fill-color', colour(selectedId))
    map.setPaintProperty('polities-bleed', 'line-color', colour(selectedId))
    map.setPaintProperty('basemap-fill', 'fill-color', colour(selectedId))
    map.setPaintProperty('polities-outline', 'line-opacity', selectedId ? 0.5 : 1)
    writeNames() // the details have just come or gone
  }, [ready, selectedId, writeNames])

  // bring a selected state into the part of the map that nothing covers
  const yearNow = useRef<[number, number] | null>(null)
  useEffect(() => {
    yearNow.current = mapYear === null || basemapYear === null ? null : [mapYear, basemapYear]
  }, [mapYear, basemapYear])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !timeline || !yearNow.current) return
    const chosen = chosenAt.current
    chosenAt.current = null
    if (!selectedId) {
      if (framing.current === 'state') goHome(map)
      return
    }
    // picked on the map: the view stays as it is, unless the details have just covered the very spot
    if (chosen) return uncover(map, chosen)
    let cancelled = false
    const [y, peoplesY] = yearNow.current
    loadStates(timeline, y)
      .then(async (states) => {
        const own = (all: StateShape[]) => all.filter((s) => polities[s.polity].entity === selectedId).map((s) => s.geometry())
        const mine = own(states)
        if (!mine.length) return extentOf([(await loadPeoples(peoplesY)).filter((p) => p.id === selectedId).map((p) => p.geometry())], [])
        const extent = extentOf([mine], [])
        const began = entities?.[selectedId]?.spans?.[0]?.[0]
        // only a state with land outside the frame can have its homeland there
        if (!extent?.strays || began === undefined) return extent
        // the map does not wait long for a file from another age
        const early = loadStates(timeline, began).catch(() => [])
        return extentOf([mine], own(await Promise.race([early, new Promise<StateShape[]>((r) => setTimeout(r, 1000, []))])))
      })
      .then((extent) => {
        if (cancelled || !extent || !mapRef.current) return
        const { main: lands, heart } = extent
        const padding = clearOfPanels(map)
        const { clientWidth: w, clientHeight: h } = map.getContainer()
        const [a, b] = [map.project(lands[0]), map.project(lands[1])]
        const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2]
        const inView = x > padding.left && x < w - padding.right && y > padding.top && y < h - padding.bottom
        // a reader who has moved the map keeps the view
        if (inView && framing.current === 'reader') return
        // a state linked to is there from the start; one chosen later is travelled to
        const duration = still() || !now.current.states.length ? 0 : 900
        if (framing.current !== 'reader') framing.current = 'state'
        // an empire around the world is shown whole, but only once
        const roomy = lands[1][0] - lands[0][0] > 150 ? 0.03 : 0.45
        // and no state from so far out that the world repeats, if it fits closer to
        const whole = Math.log2(w / 512)
        const far = (map.cameraForBounds(grown(lands, roomy), { padding })?.zoom ?? 0) < whole
        travel(map, grown(lands, far ? 0.03 : roomy), heart, far ? whole : 4, duration)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [ready, selectedId, timeline, entities, polities, goHome])

  // Until the reader moves the map or picks a state, it shows the first states close to while the
  // year is among them, and the world otherwise: once the year has settled, not on the way.
  // Playing on out of their time cannot wait, for the new states would be out of sight.
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      pressed.current = e.type === 'pointerdown'
    }
    const kinds = ['pointerdown', 'pointerup', 'pointercancel'] as const
    for (const kind of kinds) window.addEventListener(kind, onPointer, true)
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, onPointer, true)
    }
  }, [])
  const playing = useStore((s) => s.playing)
  useEffect(() => {
    const map = mapRef.current
    const next = homeIn(timeline, year)
    if (!map || !ready || selectedId || next === home.current || (playing && next === 'first')) return
    let timer = 0
    const go = () => {
      if (pressed.current) timer = window.setTimeout(go, SETTLED)
      else if (framing.current === 'opening') goHome(map)
    }
    timer = window.setTimeout(go, playing ? 0 : SETTLED)
    return () => clearTimeout(timer)
  }, [ready, timeline, year, playing, selectedId, goHome])

  // historical cities visible at the current year
  const placesRef = useRef<(Omit<Place, 'n'> & { n: ByYear })[] | null>(null)
  const [placesLoaded, setPlacesLoaded] = useState(false)
  useEffect(() => {
    fetch(dataUrl('cities.json'))
      .then((r) => r.json())
      .then((places: NonNullable<typeof placesRef.current>) => {
        placesRef.current = places
        setPlacesLoaded(true)
      })
      .catch(() => {})
  }, [])
  const showCities = useStore((s) => s.showCities)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !placesLoaded) return
    // each under the name it had that year
    const cities = (placesRef.current ?? [])
      .filter((p) => year >= p.f && (p.t === undefined || year <= p.t))
      .map((p) => ({ ...p, n: valueIn(p.n, year) }))
    const before = now.current.cities
    if (cities.length === before.length && cities.every((p, i) => p.n === before[i].n && p.f === before[i].f)) return
    now.current.cities = cities
    writeNames()
  }, [ready, placesLoaded, year, writeNames])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const visibility = showCities ? 'visible' : 'none'
    for (const layer of ['cities-dot', 'cities-label']) map.setLayoutProperty(layer, 'visibility', visibility)
    writeNames()
  }, [ready, showCities, writeNames])

  const showBattles = useStore((s) => s.showBattles)
  const battleKey = useMemo(() => {
    if (!timeline) return ''
    const [from, to] = recordSpan(timeline, year)
    return BATTLES.flatMap((ev, i) =>
      (ev.y >= from && ev.y <= to) || Math.abs(ev.y - year) <= BATTLE_WINDOW ? [i] : [],
    ).join()
  }, [timeline, year])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const shown = battleKey ? battleKey.split(',').map((i) => BATTLES[Number(i)]) : []
    ;(map.getSource('battles') as GeoJSONSource).setData(
      collect(shown.map((ev) => shape({ ...ev }, { type: 'Point', coordinates: ev.c! }))),
    )
    now.current.battles = shown.map((ev) => ev.c!)
    writeNames()
  }, [ready, battleKey, writeNames])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    map.setLayoutProperty('battles-icon', 'visibility', showBattles ? 'visible' : 'none')
    writeNames()
  }, [ready, showBattles, writeNames])

  // empire-focus: the selected state's extent at up to 24 dates across its life
  const focusOn = useStore((s) => s.focusOn)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const source = map.getSource('focus-ghost') as GeoJSONSource | undefined
    const info = selectedId ? entities?.[selectedId] : undefined
    if (!focusOn || !selectedId || !timeline || !info) {
      source?.setData(EMPTY)
      return
    }
    let cancelled = false
    const recorded = Boolean(info.spans?.length)
    let years = recorded ? timeline.dates.filter((d) => inSpans(info.spans, d)) : (info.maps ?? [])
    if (years.length > 24) {
      const step = (years.length - 1) / 23
      years = Array.from({ length: 24 }, (_, i) => years[Math.round(i * step)])
    }
    const shapesIn = async (y: number): Promise<Geometry[]> =>
      recorded
        ? (await loadStates(timeline, y)).filter((s) => polities[s.polity].entity === selectedId).map((s) => s.geometry())
        : (await loadPeoples(y)).filter((p) => p.id === selectedId).map((p) => p.geometry())
    Promise.all(years.map(shapesIn))
      .then((all) => {
        if (cancelled || !mapRef.current) return
        source?.setData(collect(all.flat().map((g) => shape({ c: info.c }, g))))
        const extent = extentOf(all as MultiPolygon[][], all[0] as MultiPolygon[])
        if (framing.current !== 'reader') framing.current = 'state'
        if (extent) travel(map, extent.main, extent.heart, 4.5, still() ? 0 : 900)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [ready, focusOn, selectedId, timeline, entities, polities])

  return (
    <>
      <div className="map-view" ref={containerRef} />
      <YearReadout />
      <p className="map-missing" role="status">
        {missing && 'The borders of this year did not load'}
      </p>
    </>
  )
}
