import { useEffect, useMemo, useRef, useState } from 'react'
import { Map as MapLibreMap, NavigationControl, AttributionControl, setWorkerUrl } from 'maplibre-gl'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  MapLayerMouseEvent,
  MapMouseEvent,
  StyleSpecification,
} from 'maplibre-gl'
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Position } from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useStore } from '../store'
import { dataUrl, loadLand, loadPeoples, loadStates, prefetchAround } from '../data/loader'
import { formatYear } from '../lib/format'
import { inSpans, peoplesYear, recordSpan } from '../lib/time'
import type { HistoricalEvent } from '../types'
import events from '../data/events.json'

const BATTLES = (events as HistoricalEvent[]).filter((ev) => ev.k === 'battle' && ev.c)
/** a battle stays on the map while its borders do, and at least this many years either side */
const BATTLE_WINDOW = 3

// crossed swords on a parchment disc, drawn at runtime so no glyph range is needed
const battleIcon = (): ImageData => {
  const s = 44
  const canvas = document.createElement('canvas')
  canvas.width = s
  canvas.height = s
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(s / 2, s / 2, 19, 0, Math.PI * 2)
  ctx.fillStyle = '#f9f3e4'
  ctx.fill()
  ctx.lineWidth = 2.4
  ctx.strokeStyle = 'rgba(58,50,38,0.75)'
  ctx.stroke()
  ctx.strokeStyle = '#b23a48'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(14, 14)
  ctx.lineTo(30, 30)
  ctx.moveTo(30, 14)
  ctx.lineTo(14, 30)
  ctx.stroke()
  return ctx.getImageData(0, 0, s, s)
}

// thin diagonal strokes: a state only the second source draws
const hatchIcon = (): ImageData => {
  const s = 16
  const canvas = document.createElement('canvas')
  canvas.width = s
  canvas.height = s
  const ctx = canvas.getContext('2d')!
  ctx.strokeStyle = 'rgba(58,50,38,0.5)'
  ctx.lineWidth = 1.6
  for (const d of [-s, 0, s]) {
    ctx.moveTo(d, s)
    ctx.lineTo(d + s, 0)
  }
  ctx.stroke()
  return ctx.getImageData(0, 0, s, s)
}

const inRing = ([x, y]: Position, ring: Position[]): boolean => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [ring[i], ring[j]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const inShape = (at: Position, { coordinates }: MultiPolygon): boolean =>
  coordinates.some(([shore, ...holes]) => inRing(at, shore) && !holes.some((hole) => inRing(at, hole)))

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

// the worker files are served by the maplibre-worker-assets plugin (vite.config.ts)
setWorkerUrl(`${import.meta.env.BASE_URL}maplibre-worker/maplibre-gl-worker.mjs`)

const OCEAN = '#ccc5b2'
const UNCLAIMED = '#e9e0c9'
const INK = '#3a3226'

function graticule(): FeatureCollection {
  const features: Feature[] = []
  for (let lon = -180; lon <= 180; lon += 10) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: [[lon, -85], [lon, 85]] },
    })
  }
  for (let lat = -80; lat <= 80; lat += 10) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: [[-180, lat], [180, lat]] },
    })
  }
  return { type: 'FeatureCollection', features }
}

const BLANK_STYLE: StyleSpecification = {
  version: 8,
  glyphs: `${location.origin}${import.meta.env.BASE_URL}fonts/{fontstack}/{range}.pbf`,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': OCEAN } }],
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

interface Place {
  n: string
  x: number
  y: number
  f: number
  t?: number
  w?: string
}

const bboxOf = (fc: FeatureCollection): [[number, number], [number, number]] | null => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === 'number') {
      const [x, y] = c as [number, number]
      x0 = Math.min(x0, x); x1 = Math.max(x1, x)
      y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    } else for (const child of c as unknown[]) walk(child)
  }
  for (const f of fc.features) if (f.geometry && 'coordinates' in f.geometry) walk(f.geometry.coordinates)
  return x0 === Infinity ? null : [[x0, y0], [x1, y1]]
}

const HOVER: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false]
/** the selected state stands out, everything else steps back */
const opacity = (selectedId: string | null, rest: number): ExpressionSpecification =>
  selectedId
    ? ['case', ['==', ['get', 'id'], selectedId], 0.96, HOVER, 0.9, rest * 0.42]
    : ['case', HOVER, 1, rest]
const SHAPES = ['polities-fill', 'basemap-fill', 'peoples-fill'] as const

/** borders before treaties and surveys were zones, not lines, and are drawn that way */
const borderStyle = (year: number) =>
  year < 1650 ? { color: 'rgba(58,50,38,0.4)', dash: [2.2, 2.2] }
  : year < 1815 ? { color: 'rgba(58,50,38,0.45)', dash: [1.4, 1] }
  : { color: 'rgba(58,50,38,0.5)', dash: [1, 0] }

const shape = (properties: Record<string, unknown>, geometry: Geometry): Feature => ({ type: 'Feature', properties, geometry })
const collect = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features })

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const peoplesKey = useRef('')
  const [ready, setReady] = useState(false)
  const timeline = useStore((s) => s.timeline)
  const entities = useStore((s) => s.entities)
  const polities = useStore((s) => s.polities)
  const year = useStore((s) => s.year)
  const selectedId = useStore((s) => s.selectedId)

  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: BLANK_STYLE,
      center: [20, 24],
      zoom: 1.4,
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
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution:
          '<a href="https://zenodo.org/records/24518977" target="_blank" rel="noreferrer">Cliopatria</a> (CC BY 4.0) · <a href="https://github.com/aourednik/historical-basemaps" target="_blank" rel="noreferrer">historical-basemaps</a> (GPL-3.0)',
      }),
    )

    map.on('load', () => {
      map.addImage('hatch', hatchIcon(), { pixelRatio: 2 })
      for (const id of ['sea', 'polity-labels', 'people-labels'])
        map.addSource(id, { type: 'geojson', data: EMPTY })
      // every state of an entity shares its id, so hovering lights all of them
      for (const id of ['peoples', 'polities']) map.addSource(id, { type: 'geojson', data: EMPTY, promoteId: 'id' })
      // peoples and cultures, then states only historical-basemaps draws, then states
      map.addLayer({
        id: 'peoples-fill',
        type: 'fill',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 'c'],
        paint: { 'fill-color': ['get', 'c'], 'fill-opacity': opacity(null, 0.85) },
      })
      map.addLayer({
        id: 'basemap-fill',
        type: 'fill',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 's'],
        paint: { 'fill-color': ['get', 'c'], 'fill-opacity': opacity(null, 0.5) },
      })
      map.addLayer({
        id: 'basemap-hatch',
        type: 'fill',
        source: 'peoples',
        filter: ['==', ['get', 'k'], 's'],
        paint: { 'fill-pattern': 'hatch' },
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
          'line-opacity': opacity(null, 0.92),
        },
      })
      map.addLayer({
        id: 'polities-fill',
        type: 'fill',
        source: 'polities',
        paint: { 'fill-color': ['get', 'c'], 'fill-opacity': opacity(null, 0.92) },
      })
      map.addLayer({ id: 'polities-outline', type: 'line', source: 'polities', paint: { 'line-width': 0.7 } })
      map.addLayer({
        id: 'polities-selected',
        type: 'line',
        source: 'polities',
        filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': INK, 'line-width': 2.2 },
      })
      map.addLayer({
        id: 'peoples-selected',
        type: 'line',
        source: 'peoples',
        filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': INK, 'line-width': 2.2 },
      })
      map.addLayer({ id: 'sea', type: 'fill', source: 'sea', paint: { 'fill-color': OCEAN } })
      map.addSource('graticule', { type: 'geojson', data: graticule() })
      map.addLayer({
        id: 'graticule',
        type: 'line',
        source: 'graticule',
        paint: { 'line-color': 'rgba(58,50,38,0.07)', 'line-width': 0.6 },
      })
      // empire-focus ghost trace: the selected polity's extent in every era
      map.addSource('focus-ghost', { type: 'geojson', data: EMPTY })
      map.addLayer(
        {
          id: 'focus-ghost-fill',
          type: 'fill',
          source: 'focus-ghost',
          paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.13 },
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
      // names (interior anchors precomputed by the pipeline)
      map.addLayer({
        id: 'labels-cultures',
        type: 'symbol',
        source: 'people-labels',
        // states are named from the size the pipeline places labels for; peoples only when large
        filter: ['>=', ['get', 'a'], ['case', ['==', ['get', 'k'], 's'], 0, 400000]],
        layout: {
          'text-field': ['get', 'n'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['get', 'a'], 400000, 8.5, 6000000, 10.5],
          'text-letter-spacing': 0.06,
          'text-max-width': 7,
        },
        paint: {
          'text-color': 'rgba(96,82,60,0.8)',
          'text-halo-color': 'rgba(244,236,217,0.7)',
          'text-halo-width': 1,
        },
      })
      map.addLayer({
        id: 'labels-states',
        type: 'symbol',
        source: 'polity-labels',
        layout: {
          'text-field': ['get', 'n'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['get', 'a'], 30000, 8.5, 1000000, 11, 8000000, 15],
          'symbol-sort-key': ['*', -1, ['get', 'a']],
          'text-max-width': 7,
        },
        paint: {
          'text-color': INK,
          'text-halo-color': 'rgba(249,243,228,0.85)',
          'text-halo-width': 1.3,
        },
      })
      // historical cities
      map.addSource('cities', { type: 'geojson', data: EMPTY })
      map.addLayer({
        id: 'cities-dot',
        type: 'circle',
        source: 'cities',
        minzoom: 1.1,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 1.1, 1.7, 5, 3.4],
          'circle-color': INK,
          'circle-stroke-color': '#f4ecd9',
          'circle-stroke-width': 0.8,
          'circle-opacity': 0.85,
        },
      })
      map.addLayer({
        id: 'cities-label',
        type: 'symbol',
        source: 'cities',
        minzoom: 2.4,
        layout: {
          'text-field': ['get', 'n'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 9.5,
          'text-anchor': 'top',
          'text-offset': [0, 0.35],
          'text-optional': false,
        },
        paint: {
          'text-color': '#4a3f2e',
          'text-halo-color': 'rgba(249,243,228,0.9)',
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
          'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.62, 5, 1],
          'icon-allow-overlap': true,
        },
      })
      map.on('mousemove', 'battles-icon', (e: MapLayerMouseEvent) => {
        const hits = (e.features ?? []).map((f) => f.properties as HistoricalEvent)
        if (hits.length) {
          useStore.getState().setHoveredEvents(hits)
          map.getCanvas().style.cursor = 'pointer'
        }
      })
      map.on('mouseleave', 'battles-icon', () => {
        useStore.getState().setHoveredEvents([])
        map.getCanvas().style.cursor = ''
      })
      map.on('mousemove', 'cities-dot', (e: MapLayerMouseEvent) => {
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
        if (raf) return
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
          if (battle.e) useStore.getState().setSelected(battle.e)
          // a battle with a walkthrough opens it alongside
          if (battle.w) window.open(`${import.meta.env.BASE_URL}${battle.w}`, '_blank', 'noreferrer')
          // no hover on touch devices: show the note briefly on tap
          if (window.matchMedia('(hover: none)').matches)
            useStore.getState().noteEvents(battleHits.map((f) => f.properties as HistoricalEvent))
          return
        }
        const cityHits = map.queryRenderedFeatures(e.point, { layers: ['cities-dot'] })
        const city = cityHits[0]?.properties as Place | undefined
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
        setSelected(again ? null : (hit?.id ?? null), hit?.p ?? null)
      })
      setReady(true)
    })

    mapRef.current = map
    if (import.meta.env.DEV) (window as { __map?: unknown }).__map = map
    return () => {
      mapRef.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    loadLand('land.json')
      .then((land) => {
        if (!mapRef.current) return
        // with the sea drawn on top, whatever shows through underneath is unclaimed land
        ;(map.getSource('sea') as GeoJSONSource).setData(collect(seaFrom(land.coordinates)))
        map.once('idle', () => map.setPaintProperty('bg', 'background-color', UNCLAIMED))
      })
      .catch((err) => console.error(err))
  }, [ready])

  // year -> shapes. The map only changes at the recorded dates, so scrubbing
  // between two of them does no work.
  const mapYear = timeline ? recordSpan(timeline, year)[0] : null
  const basemapYear = timeline ? peoplesYear(timeline, year) : null
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !timeline || !entities || mapYear === null || basemapYear === null) return
    let cancelled = false
    // without the peoples underneath, the states are still worth drawing
    Promise.all([loadStates(timeline, mapYear), loadPeoples(basemapYear).catch(() => [])])
      .then(([states, peoples]) => {
        if (cancelled || !mapRef.current) return
        const colour = (id: string) => entities[id]?.c ?? UNCLAIMED
        const label = (at: Position, n: string, a: number, k: string) =>
          shape({ n, a, k }, { type: 'Point', coordinates: at })
        const props = (i: number) => ({ id: polities[i].entity, p: i, c: colour(polities[i].entity) })
        ;(map.getSource('polities') as GeoJSONSource).setData(collect(states.map((s) => shape(props(s.polity), s.geometry()))))
        ;(map.getSource('polity-labels') as GeoJSONSource).setData(
          collect(states.flatMap((s) => (s.label ? [label(s.label, polities[s.polity].label, s.km2, 's')] : []))),
        )
        // a basemap state steps aside whenever the primary source records it
        const here = peoples.filter((p) => entities[p.id] && !inSpans(entities[p.id].spans, mapYear))
        // a state the primary source draws covers part of it: a name there would be read as that state's
        const counted = states.map((s) => s.geometry())
        const named = here.filter((p) => p.label && !(entities[p.id].k === 's' && counted.some((g) => inShape(p.label!, g))))
        // the peoples stay put over most state borders: only resend them when they change
        const key = `${basemapYear} ${here.map((p) => p.id).join()} ${named.map((p) => p.id).join()}`
        if (key === peoplesKey.current) return
        peoplesKey.current = key
        ;(map.getSource('peoples') as GeoJSONSource).setData(
          collect(here.map((p) => shape({ id: p.id, k: entities[p.id].k, c: colour(p.id) }, p.geometry()))),
        )
        ;(map.getSource('people-labels') as GeoJSONSource).setData(
          collect(named.map((p) => label(p.label!, entities[p.id].s ?? entities[p.id].n, p.km2, entities[p.id].k))),
        )
        useStore.getState().setPeoplesNow({ year: basemapYear, km2: new Map(here.map((p) => [p.id, p.km2])) })
      })
      .catch((err) => console.error(err))
    prefetchAround(timeline, mapYear)
    return () => {
      cancelled = true
    }
  }, [ready, timeline, entities, polities, mapYear, basemapYear])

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
    map.setPaintProperty('polities-fill', 'fill-opacity', opacity(selectedId, 0.92))
    map.setPaintProperty('polities-bleed', 'line-opacity', opacity(selectedId, 0.92))
    map.setPaintProperty('basemap-fill', 'fill-opacity', opacity(selectedId, 0.5))
    map.setPaintProperty('peoples-fill', 'fill-opacity', opacity(selectedId, 0.85))
  }, [ready, selectedId])

  // historical cities visible at the current year
  const placesRef = useRef<Place[] | null>(null)
  const [placesLoaded, setPlacesLoaded] = useState(false)
  useEffect(() => {
    fetch(dataUrl('places.json'))
      .then((r) => r.json())
      .then((places: Place[]) => {
        placesRef.current = places
        setPlacesLoaded(true)
      })
      .catch(() => {})
  }, [])
  const showCities = useStore((s) => s.showCities)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready || !placesLoaded) return
    const features = (placesRef.current ?? [])
      .filter((p) => year >= p.f && (p.t === undefined || year <= p.t))
      .map((p) => ({
        type: 'Feature' as const,
        properties: p,
        geometry: { type: 'Point' as const, coordinates: [p.x, p.y] },
      }))
    ;(map.getSource('cities') as GeoJSONSource).setData({ type: 'FeatureCollection', features })
  }, [ready, placesLoaded, year])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const visibility = showCities ? 'visible' : 'none'
    map.setLayoutProperty('cities-dot', 'visibility', visibility)
    map.setLayoutProperty('cities-label', 'visibility', visibility)
  }, [ready, showCities])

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
  }, [ready, battleKey])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    map.setLayoutProperty('battles-icon', 'visibility', showBattles ? 'visible' : 'none')
  }, [ready, showBattles])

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
        const fc = collect(all.flat().map((g) => shape({ c: info.c }, g)))
        source?.setData(fc)
        const bounds = bboxOf(fc)
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (bounds) map.fitBounds(bounds, { padding: 70, duration: reduceMotion ? 0 : 900, maxZoom: 4.5 })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [ready, focusOn, selectedId, timeline, entities, polities])

  return (
    <div className="map-view" ref={containerRef}>
      <div className="year-readout" aria-live="polite">
        <span className="year-label">{formatYear(year)}</span>
        {year < 1650 && <span className="precision-chip">borders approximate</span>}
      </div>
      <div className="layer-chips">
        <button
          className={`cities-chip${showCities ? ' on' : ''}`}
          onClick={() => useStore.getState().setShowCities(!showCities)}
          title="Toggle historical cities (dots appear when a city exists; zoom in for names)"
        >
          ◉ cities
        </button>
        <button
          className={`cities-chip${showBattles ? ' on' : ''}`}
          onClick={() => useStore.getState().setShowBattles(!showBattles)}
          title="Toggle battle markers (each appears at its moment in time)"
        >
          ⚔ battles
        </button>
      </div>
    </div>
  )
}
