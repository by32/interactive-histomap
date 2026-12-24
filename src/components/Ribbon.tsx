import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { loadDisputes } from '../data/loader'
import { formatYear } from '../lib/format'
import { indexAt } from '../lib/time'
import {
  bandAt,
  clampView,
  clusterEvents,
  disputedYears,
  layoutFrame,
  makeAxis,
  placeLabels,
  reveal,
  stackBands,
  SvgPath,
  ticks,
  traceBand,
  traceEdge,
  traceTurn,
  viewOfYears,
  zoomOf,
  zoomView,
  type Axis,
  type Band,
  type Frame,
  type Label,
  type Marker,
} from '../lib/ribbonLayout'
import type { Disputes, EntityIndex, HistoricalEvent, Timeline } from '../types'
import eventsJson from '../data/events.json'

export type Orientation = 'vertical' | 'horizontal'
const EVENTS = eventsJson as HistoricalEvent[]

const PAD = 6 // px kept clear at both ends of the time axis
const OVERVIEW = 9 // px across the strip that shows all of history
const MIN_TAG_ZOOM = 1.8 // names of thin bands appear once there is room for them
const PARCHMENT = '249,243,228'

const luminance = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16)
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}
const isLight = (hex: string) => luminance(hex) > 0.62
const colourOf = (entities: EntityIndex, id: string) => entities[id]?.c ?? '#b9a88a'

interface Geometry {
  vertical: boolean
  w: number
  h: number
  /** where the bands start across the ribbon */
  gutter: number
  breadth: number
  extent: number
  /** (time px, 0–1 across) -> x, y */
  at: (time: number, share: number) => [number, number]
}
const geometryOf = (vertical: boolean, w: number, h: number): Geometry => {
  const gutter = vertical ? 70 : 38
  const breadth = Math.max(0, (vertical ? w : h) - gutter)
  return {
    vertical, w, h, gutter, breadth,
    extent: vertical ? h : w,
    at: vertical ? (t, s) => [gutter + s * breadth, t] : (t, s) => [t, gutter + s * breadth],
  }
}

/** canvas sized for the screen's pixel density, cleared and scaled to CSS pixels */
function prepare(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(scale, 0, 0, scale, 0, 0)
  return ctx
}

let hatch: HTMLCanvasElement | null = null
const hatchTile = (): HTMLCanvasElement => {
  if (hatch) return hatch
  hatch = document.createElement('canvas')
  hatch.width = hatch.height = 7
  const ctx = hatch.getContext('2d')!
  ctx.strokeStyle = 'rgba(249,243,228,0.42)'
  ctx.lineWidth = 1
  for (const d of [-7, 0, 7]) {
    ctx.moveTo(d, 7)
    ctx.lineTo(d + 7, 0)
  }
  ctx.stroke()
  return hatch
}

interface Scene {
  timeline: Timeline
  entities: EntityIndex
  bands: Band[]
  frame: Frame
  geo: Geometry
}

function drawBands(
  canvas: HTMLCanvasElement,
  { timeline, entities, bands, frame, geo }: Scene,
  selectedId: string | null,
  disputes: Disputes | null,
  toPx: (year: number) => number,
) {
  const ctx = prepare(canvas, geo.w, geo.h)
  if (!ctx) return
  ctx.lineWidth = 0.4
  ctx.strokeStyle = 'rgba(58,50,38,0.28)'
  const pattern = disputes && ctx.createPattern(hatchTile(), 'repeat')
  for (const band of bands) {
    const path = new Path2D()
    traceBand(path, band, frame, geo.at)
    ctx.globalAlpha = selectedId && band.id !== selectedId ? 0.4 : 1
    ctx.fillStyle = colourOf(entities, band.id)
    ctx.fill(path)
    ctx.stroke(path)
    const ranges = pattern ? disputedYears(disputes.figures[band.id], disputes.years, disputes.ratio) : []
    if (!pattern || !ranges.length) continue
    ctx.save()
    ctx.clip(path)
    ctx.fillStyle = pattern
    for (const [from, to] of ranges) {
      const [a, b] = [Math.max(0, toPx(from)), Math.min(geo.extent, toPx(to))]
      if (b <= a) continue
      if (geo.vertical) ctx.fillRect(geo.gutter, a, geo.breadth, b - a)
      else ctx.fillRect(a, geo.gutter, b - a, geo.breadth)
    }
    ctx.restore()
  }
  // family boundaries, echoing the original's grouped bands
  ctx.globalAlpha = 1
  ctx.strokeStyle = 'rgba(58,50,38,0.4)'
  ctx.lineWidth = 0.9
  const family = (b: Band) => entities[b.id]?.f ?? b.id
  for (let i = 1; i < bands.length; i++) {
    if (family(bands[i]) === family(bands[i - 1])) continue
    const path = new Path2D()
    traceEdge(path, bands[i], frame, geo.at)
    ctx.stroke(path)
  }
  // after a gap in the record nobody knows when a change happened: blur its edge
  const blur = new Path2D()
  for (const i of frame.gaps)
    if (i >= frame.first && i <= frame.last && frame.ease[i] > 3)
      for (const band of bands) traceTurn(blur, band, frame, i, geo.at)
  ctx.strokeStyle = `rgba(${PARCHMENT},0.16)`
  ctx.lineCap = 'round'
  for (const width of [11, 7, 3.5]) {
    ctx.lineWidth = width
    ctx.stroke(blur)
  }
  canvas.dataset.bands = String(bands.filter((b) => b.runs.some(([a, z]) => z >= frame.first && a <= frame.last)).length)
  canvas.dataset.dates = String(timeline.dates.length)
}

/** the thumbnail of all of history that shows and moves the zoomed window */
const Overview = memo(function Overview({ scene, axis }: { scene: Omit<Scene, 'frame'>; axis: Axis }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const grab = useRef<number | null>(null)
  const { vertical, extent } = scene.geo
  const length = Math.max(1, extent - PAD * 2)
  const { timeline, entities, bands } = scene
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas && prepare(canvas, vertical ? OVERVIEW : length, vertical ? length : OVERVIEW)
    if (!ctx) return
    const frame = layoutFrame(timeline, (y) => axis.toUnit(y) * length, length)
    for (const band of bands) {
      const path = new Path2D()
      traceBand(path, band, frame, vertical ? (t, s) => [s * OVERVIEW, t] : (t, s) => [t, s * OVERVIEW])
      ctx.fillStyle = colourOf(entities, band.id)
      ctx.fill(path)
    }
  }, [timeline, entities, bands, axis, vertical, length])
  const unitAt = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    return vertical ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width
  }
  const size = view.to - view.from
  const zoomed = size < 0.999
  const box = vertical
    ? { left: 2, top: PAD, width: OVERVIEW, height: length }
    : { left: PAD, top: 2, width: length, height: OVERVIEW }
  const span = { [vertical ? 'top' : 'left']: `${view.from * 100}%`, [vertical ? 'height' : 'width']: `${size * 100}%` }
  return (
    <div
      className={`overview${zoomed ? ' zoomed' : ''} ${vertical ? 'v' : 'h'}`}
      style={box}
      title="All of history. When zoomed in, drag to move along it."
      onPointerDown={(e) => {
        if (!zoomed) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const u = unitAt(e)
        const inside = u >= view.from && u <= view.to
        grab.current = inside ? u - view.from : size / 2
        if (!inside) setView(clampView(u - size / 2, u + size / 2))
      }}
      onPointerMove={(e) => {
        if (grab.current === null) return
        const from = unitAt(e) - grab.current
        setView(clampView(from, from + size))
      }}
      onPointerUp={() => (grab.current = null)}
      onPointerCancel={() => (grab.current = null)}
    >
      <canvas ref={ref} style={{ width: '100%', height: '100%' }} />
      {zoomed && <span className="overview-window" style={span} />}
    </div>
  )
})

/** everything on the ribbon that does not move with the year */
const Furniture = memo(function Furniture({
  scene,
  toPx,
  labels,
  markers,
  selectedId,
  linear,
}: {
  scene: Scene
  toPx: (year: number) => number
  labels: Label[]
  markers: Marker[]
  selectedId: string | null
  linear: boolean
}) {
  const { timeline, entities, geo, frame } = scene
  const { vertical, gutter, w, h } = geo
  const across = (time: number, from: number, to: number) =>
    vertical ? { x1: from, x2: to, y1: time, y2: time } : { y1: from, y2: to, x1: time, x2: time }
  const start = toPx(timeline.dates[0])
  const prehistory = start - toPx(timeline.first)
  // year labels stay whole at the ends of the axis
  const labelAt = (t: number) => (vertical ? Math.max(8, Math.min(h - 7, t)) : Math.max(26, Math.min(w - 20, t)))
  // side by side, a label needs its own width and a little air
  const room = vertical ? undefined : (year: number) => formatYear(year).length * 2.75 + 5
  // recorded changes, as ticks: only where they are far enough apart to read
  const changes: number[] = []
  for (let i = frame.first; i <= frame.last; i++) {
    const p = frame.pos[i]
    if (p >= 0 && p <= geo.extent && (!changes.length || p - changes[changes.length - 1] >= 3)) changes.push(p)
  }
  return (
    <>
      <g className="ribbon-axis">
        {ticks(timeline, toPx, geo.extent, vertical ? 24 : 54, labelAt, room).map((year) => {
          const t = toPx(year)
          return (
            <g key={year}>
              <line {...across(t, gutter - 4, vertical ? w : h)} className="tick-line" />
              <text
                x={vertical ? gutter - 9 : labelAt(t)}
                y={vertical ? labelAt(t) : gutter - 13}
                dy={vertical ? '0.32em' : 0}
                textAnchor={vertical ? 'end' : 'middle'}
                className="tick-text"
              >
                {formatYear(year)}
              </text>
            </g>
          )
        })}
        {changes.map((p) => (
          <line key={p} {...across(p, gutter - 4, gutter)} className="snapshot-tick" />
        ))}
        {linear && prehistory > 0 && start > 0 && start < geo.extent && (
          <g className="axis-break">
            {[0, 5].map((d) =>
              vertical ? (
                <line key={d} x1={gutter - 12} x2={gutter + 5} y1={start + d - 2} y2={start + d - 8} />
              ) : (
                <line key={d} y1={gutter - 12} y2={gutter + 5} x1={start + d - 2} x2={start + d - 8} />
              ),
            )}
          </g>
        )}
      </g>
      {(vertical ? prehistory > 16 : prehistory > 145) && start > 8 && (
        <text
          className="prehistory-caption"
          x={vertical ? gutter + geo.breadth / 2 : start - prehistory / 2}
          y={vertical ? start - prehistory / 2 : gutter + geo.breadth / 2}
          dy="0.32em"
          textAnchor="middle"
        >
          foragers &amp; first farmers
        </text>
      )}
      <g className="stream-labels">
        {labels.map((l) => {
          const c = colourOf(entities, l.id)
          const light = isLight(c)
          return (
            <g key={l.id} className={l.id === selectedId ? 'stream-label selected-label' : 'stream-label'} data-label={l.id}>
              {l.tag && <rect x={l.x - l.w / 2} y={l.y - l.size / 2 - 1.5} width={l.w} height={l.size + 3} rx={3} fill={c} />}
              <text
                x={l.x}
                y={l.y}
                dy="0.32em"
                textAnchor="middle"
                fontSize={l.size}
                fill={light ? '#3a3226' : '#f7f1e0'}
                stroke={l.tag ? 'none' : light ? 'rgba(244,236,217,0.55)' : 'rgba(40,32,20,0.45)'}
              >
                {l.text}
              </text>
            </g>
          )
        })}
      </g>
      <g className="event-markers">
        {markers.map((m, i) => {
          const edge = (vertical ? w : h) - 8 - m.lane * 10
          const [cx, cy] = vertical ? [edge, m.time] : [m.time, edge]
          const [first] = m.events
          return m.events.length > 1 ? (
            <g key={i} className="event-cluster" data-marker={i}>
              <circle cx={cx} cy={cy} r={6} />
              <text x={cx} y={cy} dy="0.34em" textAnchor="middle">
                {m.events.length}
              </text>
            </g>
          ) : (
            <circle
              key={i}
              className={`event-dot${first.k === 'battle' ? ' battle' : ''}${first.w ? ' walkthrough' : ''}`}
              cx={cx}
              cy={cy}
              r={3}
              data-marker={i}
            />
          )
        })}
      </g>
    </>
  )
})

/** the only part of the ribbon that redraws while scrubbing */
function Playhead({ geo, toPx }: { geo: Geometry; toPx: (year: number) => number }) {
  const year = useStore((s) => s.year)
  const timeline = useStore((s) => s.timeline)!
  const { vertical, gutter, w, h, extent } = geo
  const p = toPx(year)
  const track = gutter - 4
  return (
    <g className="playhead">
      <line
        className="slider-track"
        {...(vertical ? { x1: track, x2: track, y1: PAD, y2: extent - PAD } : { y1: track, y2: track, x1: PAD, x2: extent - PAD })}
      />
      {p >= -8 && p <= extent + 8 && (
        <>
          <line {...(vertical ? { x1: track, x2: w, y1: p, y2: p } : { y1: track, y2: h, x1: p, x2: p })} />
          <g
            className="slider-thumb"
            transform={vertical ? `translate(${track} ${p})` : `translate(${p} ${track})`}
            role="slider"
            aria-label="Year"
            aria-valuemin={timeline.first}
            aria-valuemax={timeline.last}
            aria-valuenow={year}
            aria-valuetext={formatYear(year)}
          >
            <circle className="thumb-outer" r={8} />
            <circle className="thumb-inner" r={3.2} />
          </g>
        </>
      )}
    </g>
  )
}

/** outlines the band being pointed at or selected */
function Highlight({ scene }: { scene: Scene }) {
  const hoveredId = useStore((s) => s.hoveredId)
  const selectedId = useStore((s) => s.selectedId)
  return (
    <>
      {[...new Set([selectedId, hoveredId])].map((id) => {
        const band = id && scene.bands.find((b) => b.id === id)
        if (!band) return null
        const path = new SvgPath()
        traceBand(path, band, scene.frame, scene.geo.at)
        return <path key={id} d={path.d} className={id === selectedId ? 'stream selected' : 'stream active'} />
      })}
    </>
  )
}

export default function Ribbon({ orientation }: { orientation: Orientation }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [dims, setDims] = useState({ w: 0, h: 0 })
  const timeline = useStore((s) => s.timeline)
  const entities = useStore((s) => s.entities)
  const selectedId = useStore((s) => s.selectedId)
  const mode = useStore((s) => s.timeScaleMode)
  const view = useStore((s) => s.view)
  const showDisputes = useStore((s) => s.showDisputes)
  const [disputes, setDisputes] = useState<Disputes | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setDims({ w: Math.round(width), h: Math.round(height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    loadDisputes('disputes.json').then(setDisputes, () => {})
  }, [])

  const vertical = orientation === 'vertical'
  const geo = useMemo(() => geometryOf(vertical, dims.w, dims.h), [vertical, dims])
  const axis = useMemo(() => timeline && makeAxis(timeline, mode), [timeline, mode])
  const bands = useMemo(() => (timeline ? stackBands(timeline) : []), [timeline])
  const length = geo.extent - PAD * 2
  const toPx = useMemo(
    () => (year: number) => (axis ? PAD + ((axis.toUnit(year) - view.from) / (view.to - view.from)) * length : 0),
    [axis, view, length],
  )
  const usable = dims.w >= 40 && dims.h >= 40
  const scene = useMemo<Scene | null>(
    () =>
      timeline && entities && usable
        ? { timeline, entities, bands, geo, frame: layoutFrame(timeline, toPx, geo.extent) }
        : null,
    [timeline, entities, bands, geo, toPx, usable],
  )
  const overviewScene = useMemo(
    () => (timeline && entities && usable ? { timeline, entities, bands, geo } : null),
    [timeline, entities, bands, geo, usable],
  )

  useEffect(() => {
    if (scene && canvasRef.current) drawBands(canvasRef.current, scene, selectedId, showDisputes ? disputes : null, toPx)
  }, [scene, selectedId, showDisputes, disputes, toPx])

  const labels = useMemo(
    () =>
      scene
        ? placeLabels(scene.bands, scene.timeline, scene.frame, {
            vertical,
            extent: geo.extent,
            start: geo.gutter,
            breadth: geo.breadth - 14, // leave the event dots clear
            text: (id) => (scene.entities[id]?.s ?? scene.entities[id]?.n ?? id).replace(/\s*\(.*\)$/, ''),
            tags: zoomOf(view) >= MIN_TAG_ZOOM,
          })
        : [],
    [scene, vertical, geo, view],
  )
  const markers = useMemo(() => clusterEvents(EVENTS, toPx, geo.extent), [toPx, geo])

  // keep the playhead on screen when the year moves by itself
  const scrubbing = useRef(false)
  useEffect(() => {
    if (!axis) return
    return useStore.subscribe((s, prev) => {
      if (s.year !== prev.year && !scrubbing.current) {
        const next = reveal(s.view, axis.toUnit(s.year))
        if (next !== s.view) s.setView(next)
      }
    })
  }, [axis])

  // scroll to zoom around the pointer; sideways or shift-scroll moves along
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { view: v, setView } = useStore.getState()
      const r = el.getBoundingClientRect()
      const unit = e.deltaMode === 1 ? 16 : 1
      const [dx, dy] = [e.deltaX * unit, e.deltaY * unit]
      if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
        const d = ((Math.abs(dx) > Math.abs(dy) ? dx : dy) / length) * (v.to - v.from)
        setView(clampView(v.from + d, v.to + d))
        return
      }
      const at = ((vertical ? e.clientY - r.top : e.clientX - r.left) - PAD) / length
      setView(zoomView(v, Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0022)), Math.max(0, Math.min(1, at))))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [vertical, length])

  const pointers = useRef(new Map<number, [number, number]>())
  const drag = useRef<{ start: [number, number]; year: number; marker: Marker | null; moved: boolean; pinched: boolean } | null>(null)
  if (!scene || !axis || !overviewScene || !timeline)
    return <div className="ribbon-wrap" ref={wrapRef} />

  const localPoint = (e: React.PointerEvent): [number, number] => {
    const r = wrapRef.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const timeOf = ([x, y]: [number, number]) => (vertical ? y : x)
  const yearAt = (p: [number, number]) => {
    const u = (timeOf(p) - PAD) / length
    return axis.toYear(view.from + Math.max(0, Math.min(1, u)) * (view.to - view.from))
  }
  const idAt = (p: [number, number]): string | null => {
    const share = ((vertical ? p[0] : p[1]) - geo.gutter) / geo.breadth
    if (share < 0 || share > 1) return null
    return bandAt(bands, indexAt(timeline.dates, yearAt(p)), share)?.id ?? null
  }
  const markerAt = (e: React.PointerEvent): Marker | null => {
    const el = (e.target as Element).closest('[data-marker]')
    return el ? (markers[Number(el.getAttribute('data-marker'))] ?? null) : null
  }
  const pinch = (): { span: number; mid: number } => {
    const [a, b] = [...pointers.current.values()]
    return { span: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), mid: (timeOf(a) + timeOf(b)) / 2 }
  }

  return (
    <div className="ribbon-wrap" ref={wrapRef}>
      <canvas className="ribbon-canvas" ref={canvasRef} style={{ width: dims.w, height: dims.h }} />
      <svg
        className="ribbon"
        width={dims.w}
        height={dims.h}
        data-has-selection={selectedId ? '' : undefined}
        role="img"
        aria-label="Histomap ribbon: share of state-held land per civilization over time"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const p = localPoint(e)
          pointers.current.set(e.pointerId, p)
          if (pointers.current.size > 1) {
            if (drag.current && !drag.current.pinched) {
              drag.current.pinched = true
              // the first finger of a pinch was not a scrub
              if (!drag.current.moved) useStore.getState().setYear(drag.current.year)
            }
            return
          }
          // looked up now: once captured, later events all target the svg itself
          const marker = markerAt(e)
          const s = useStore.getState()
          drag.current = { start: p, year: s.year, marker, moved: false, pinched: false }
          scrubbing.current = true
          s.setPlaying(false)
          if (!marker) s.setYear(yearAt(p))
        }}
        onPointerMove={(e) => {
          const p = localPoint(e)
          const s = useStore.getState()
          if (!drag.current) {
            const marker = markerAt(e)
            s.setHoveredEvents(marker?.events ?? [])
            s.setHovered(marker ? null : idAt(p), null, 'ribbon')
            return
          }
          if (pointers.current.size > 1) {
            const before = pinch()
            pointers.current.set(e.pointerId, p)
            const after = pinch()
            const at = (after.mid - PAD) / length
            const moved = ((before.mid - after.mid) / length) * (s.view.to - s.view.from)
            s.setView(zoomView(clampView(s.view.from + moved, s.view.to + moved), after.span / before.span, at))
            return
          }
          pointers.current.set(e.pointerId, p)
          if (drag.current.pinched) return
          if (Math.hypot(p[0] - drag.current.start[0], p[1] - drag.current.start[1]) > 4) drag.current.moved = true
          if (drag.current.moved) s.setYear(yearAt(p))
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId)
          if (pointers.current.size) return
          const was = drag.current
          drag.current = null
          scrubbing.current = false
          if (!was || was.moved || was.pinched) return
          const s = useStore.getState()
          const { marker } = was
          if (marker) {
            // touch screens never hover: show the note briefly on tap
            if (e.pointerType === 'touch') s.noteEvents(marker.events)
            else s.setHoveredEvents([])
            if (marker.events.length > 1) {
              const years = marker.events.map((ev) => ev.y)
              s.setView(viewOfYears(axis, Math.min(...years), Math.max(...years)))
              return
            }
            const [ev] = marker.events
            s.setYear(ev.y)
            if (ev.e) s.setSelected(ev.e)
            // a battle with a walkthrough opens it alongside
            if (ev.w) window.open(`${import.meta.env.BASE_URL}${ev.w}`, '_blank', 'noreferrer')
            return
          }
          const id = idAt(localPoint(e))
          if (id && id !== '_other') s.setSelected(id === s.selectedId ? null : id)
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId)
          drag.current = null
          scrubbing.current = false
        }}
        onPointerLeave={(e) => {
          // lifting a finger also "leaves": that must not clear the note its tap just opened
          if (e.pointerType === 'touch') return
          useStore.getState().setHovered(null)
          useStore.getState().setHoveredEvents([])
        }}
      >
        <Highlight scene={scene} />
        <Furniture scene={scene} toPx={toPx} labels={labels} markers={markers} selectedId={selectedId} linear={mode === 'linear'} />
        <Playhead geo={geo} toPx={toPx} />
      </svg>
      <Overview scene={overviewScene} axis={axis} />
    </div>
  )
}
