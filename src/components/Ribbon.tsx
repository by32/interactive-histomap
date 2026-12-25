import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { loadDisputes } from '../data/loader'
import { hatchTile, prepare, useSize } from '../lib/canvas'
import { colourOf, deep, familyColour, quiet } from '../lib/colour'
import { formatSpan, formatYear } from '../lib/format'
import { openEvent } from '../lib/openEvent'
import { indexAt } from '../lib/time'
import {
  bandAt,
  clampView,
  disputedYears,
  eventsNear,
  layoutFrame,
  legible,
  LINED,
  makeAxis,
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
  type Band,
  type Frame,
} from '../lib/ribbonLayout'
import { calloutFor, fitNames, type Callout, type Name, type NameOptions } from '../lib/ribbonNames'
import type { Disputes, EntityIndex, HistoricalEvent, Timeline } from '../types'
import eventsJson from '../data/events.json'

const EVENTS = eventsJson as HistoricalEvent[]

const PAD = 16 // px kept clear at both ends of the time axis
const RULER = 38 // px for the years and the playhead's handle, above the bands
const HANDLE = 19 // px from the top to that handle, clear of the years
const EVENT_TRACK = 30 // px for the events, below them: battles on their own line
const LANES = { event: 9, battle: 22 } // px from the bands down to the middle of each line
const MIN_TAG_ZOOM = 1.8 // names of thin bands appear once there is room for them

/** time runs across; the bands stack downwards between the ruler and the events */
interface Geometry {
  w: number
  h: number
  breadth: number
  /** (time px, 0–1 across the bands) -> x, y */
  at: (time: number, share: number) => [number, number]
}
const geometryOf = (w: number, h: number): Geometry => {
  const breadth = Math.max(0, h - RULER - EVENT_TRACK)
  return { w, h, breadth, at: (t, s) => [t, RULER + s * breadth] }
}

let hatch: HTMLCanvasElement | undefined

interface Scene {
  timeline: Timeline
  entities: EntityIndex
  bands: Band[]
  frame: Frame
  geo: Geometry
  zoom: number
}

function drawBands(
  canvas: HTMLCanvasElement,
  scene: Scene,
  selectedId: string | null,
  disputes: Disputes | null,
  toPx: (year: number) => number,
) {
  const { timeline, entities, bands, frame, geo, zoom } = scene
  const ctx = prepare(canvas, geo.w, geo.h)
  if (!ctx) return
  const shown = (hex: string) => (selectedId ? quiet(hex) : hex)
  const pattern = disputes && ctx.createPattern((hatch ??= hatchTile()), 'repeat')
  pattern?.setTransform(new DOMMatrix().scale(0.5))
  const familyOf = (b: Band) => entities[b.id]?.f ?? b.id

  // from afar the slivers of a family run together in its own colour; closer in,
  // every state is drawn however thin
  const thin = zoom < 4 ? 2 : 0
  for (let i = 0; thin && i < bands.length; ) {
    let j = i
    while (j + 1 < bands.length && familyOf(bands[j + 1]) === familyOf(bands[i])) j++
    if (bands[i].id !== '_other') {
      const path = new Path2D()
      const whole: Band = { ...bands[i], a1: bands[j].a1, runs: [[0, timeline.dates.length - 1]] }
      traceBand(path, whole, frame, geo.at)
      ctx.fillStyle = shown(familyColour(familyOf(bands[i])))
      ctx.fill(path)
    }
    i = j + 1
  }
  for (const band of bands) {
    const mine = band.id === selectedId
    const runs = mine ? band.runs : legible(band, frame, geo.breadth, band.id === '_other' ? 0 : thin)
    if (!runs.length) continue
    const path = new Path2D()
    traceBand(path, { ...band, runs }, frame, geo.at)
    const colour = colourOf(entities, band.id)
    ctx.fillStyle = mine ? colour : shown(colour)
    ctx.fill(path)
    const ranges = pattern ? disputedYears(disputes.figures[band.id], disputes.years, disputes.ratio) : []
    if (!pattern || !ranges.length) continue
    ctx.save()
    ctx.clip(path)
    ctx.fillStyle = pattern
    ctx.globalAlpha = selectedId && !mine ? 0.3 : zoom < 1.5 ? 0.62 : 1
    for (const [from, to] of ranges) {
      const [a, b] = [Math.max(0, toPx(from)), Math.min(geo.w, toPx(to))]
      if (b > a) ctx.fillRect(a, RULER, b - a, geo.breadth)
    }
    ctx.restore()
  }

  // a line between bands thick enough to stand one, heavier between families,
  // echoing the original's grouped bands
  const [within, between] = [new Path2D(), new Path2D()]
  const above: (Band | null)[] = new Array(timeline.dates.length).fill(null)
  for (const band of bands) {
    let from = -1
    let kind: Path2D | null = null
    const runs: [Path2D, number, number][] = []
    for (let d = frame.first; d <= frame.last; d++) {
      const thick = (band.a1[d] - band.a0[d]) * geo.breadth
      const over = above[d]
      let next: Path2D | null = null
      if (thick > 0) {
        if (over && Math.min(thick, (over.a1[d] - over.a0[d]) * geo.breadth) >= LINED)
          next = familyOf(over) === familyOf(band) ? within : between
        above[d] = band
      }
      if (next === kind) continue
      if (kind) runs.push([kind, from, d - 1])
      kind = next
      from = d
    }
    if (kind) runs.push([kind, from, frame.last])
    for (const [path, first, last] of runs) traceEdge(path, band, { ...frame, first, last }, geo.at)
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.lineWidth = 0.7
  ctx.stroke(within)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = geo.w < 700 ? 1 : 1.6
  ctx.stroke(between)

  // after a gap in the record nobody knows when a change happened: blur its edge
  const blur = new Path2D()
  for (const i of frame.gaps)
    if (i >= frame.first && i <= frame.last && frame.ease[i] > 3)
      for (const band of bands) traceTurn(blur, band, frame, i, geo.at)
  ctx.strokeStyle = `rgba(255,255,255,${selectedId ? 0.1 : 0.18})`
  ctx.lineCap = 'round'
  for (const width of [7, 3.5]) {
    ctx.lineWidth = width
    ctx.stroke(blur)
  }
  canvas.dataset.bands = String(bands.filter((b) => b.runs.some(([a, z]) => z >= frame.first && a <= frame.last)).length)
  canvas.dataset.dates = String(timeline.dates.length)
}

/** type sizes for names; a phone starts further down */
const SIZES = [30, 26, 22, 19, 17, 15, 14, 13, 12]
/** the note that names a selected state too thin for its name */
type Note = Callout & { w: number; name: string; life: string }
const NOTE_H = 30
const NOTE_PAD = 10

// a name must be measured as it is drawn: see .stream-label
let pen: CanvasRenderingContext2D | null = null
const widths = new Map<string, number>()
const nameWidth = (text: string, size: number): number => {
  let w = widths.get(text)
  if (w === undefined) {
    pen ??= document.createElement('canvas').getContext('2d')!
    pen.font = "600 100px 'Instrument Sans', system-ui, sans-serif"
    pen.fontStretch = 'semi-condensed'
    pen.letterSpacing = '-1.5px'
    widths.set(text, (w = pen.measureText(text).width / 100))
  }
  return w * size
}

/** a cross for a battle, a bar for anything else, each at its own year */
const EventMark = ({ event, x, foot }: { event: HistoricalEvent; x: number; foot: number }) => (
  <path
    className={`event-mark${event.k ? ' battle' : ''}${event.w ? ' walkthrough' : ''}`}
    data-year={event.y}
    d={event.k === 'battle' ? `M${x - 3},${foot + LANES.battle - 3}l6,6m0,-6l-6,6` : `M${x},${foot + LANES.event - 4.5}v9`}
  />
)
const onScreen = (x: number, geo: Geometry) => x >= 0 && x <= geo.w

/** the events being pointed at, here or on the map, drawn heavier */
function PointedEvents({ geo, toPx }: { geo: Geometry; toPx: (year: number) => number }) {
  const events = useStore((s) => s.hoveredEvents)
  return (
    <g className="event-marks pointed">
      {events.map((e) => onScreen(toPx(e.y), geo) && <EventMark key={e.t} event={e} x={toPx(e.y)} foot={geo.h - EVENT_TRACK} />)}
    </g>
  )
}

/** everything on the ribbon that does not move with the year, under the playhead */
const Furniture = memo(function Furniture({
  scene,
  toPx,
}: {
  scene: Scene
  toPx: (year: number) => number
}) {
  const { timeline, geo, frame } = scene
  const { w, h, breadth } = geo
  const foot = h - EVENT_TRACK
  const start = toPx(timeline.dates[0])
  const prehistory = start - toPx(timeline.first)
  // year labels stay whole at the ends of the axis
  const labelAt = (t: number) => Math.max(38, Math.min(w - 24, t))
  // side by side, a label needs its own width and a little air
  const room = (year: number) => formatYear(year).length * 3.3 + 9
  // recorded changes, as ticks: only where they are far enough apart to read
  const changes: number[] = []
  for (let i = frame.first; i <= frame.last; i++) {
    const p = frame.pos[i]
    if (p >= 0 && p <= w && (!changes.length || p - changes[changes.length - 1] >= 3)) changes.push(p)
  }
  return (
    <>
      <g className="ribbon-axis">
        {ticks(timeline, toPx, w, 66, labelAt, room).map((year) => {
          const t = toPx(year)
          return (
            <g key={year}>
              <line x1={t} x2={t} y1={19} y2={foot} className="tick-line" />
              <text x={labelAt(t)} y={14} textAnchor="middle" className="tick-text">
                {formatYear(year)}
              </text>
            </g>
          )
        })}
        {changes.map((p) => (
          <line key={p} x1={p} x2={p} y1={RULER - 5} y2={RULER - 1} className="snapshot-tick" />
        ))}
        {prehistory > 0 && start > 0 && start < w && (
          <g className="axis-break">
            {[0, 5].map((d) => (
              <line key={d} x1={start + d - 9} x2={start + d - 14} y1={RULER - 8} y2={RULER + 4} />
            ))}
          </g>
        )}
      </g>
      {prehistory > 88 && start > 8 && (
        <text className="prehistory-caption" y={RULER + breadth / 2} textAnchor="middle">
          <tspan x={start - prehistory / 2} dy="-0.35em">foragers &amp;</tspan>
          <tspan x={start - prehistory / 2} dy="1.25em">first farmers</tspan>
        </text>
      )}
      {prehistory > 24 && prehistory <= 88 && breadth > 170 && start > 8 && (
        <text className="prehistory-caption" transform={`translate(${start - prehistory / 2} ${RULER + breadth / 2}) rotate(-90)`} dy="0.35em" textAnchor="middle">
          foragers &amp; first farmers
        </text>
      )}
      <g className="event-marks">
        {EVENTS.map((e) => onScreen(toPx(e.y), geo) && <EventMark key={e.t} event={e} x={toPx(e.y)} foot={foot} />)}
      </g>
      {/* what the two lines are, over any marks that pass behind */}
      <rect x={0} y={foot + LANES.event - 9} width={PAD + 39} height={LANES.battle - LANES.event + 18} fill="var(--surface)" />
      {(['event', 'battle'] as const).map((lane) => (
        <text key={lane} className="track-title" x={PAD} y={foot + LANES[lane]} dy="0.35em">
          {lane === 'event' ? 'Events' : 'Battles'}
        </text>
      ))}
    </>
  )
})

/** the bands' names; the year's line stops short of each */
const Names = memo(function Names({ scene, names, note, selectedId }: { scene: Scene; names: Name[]; note: Note | null; selectedId: string | null }) {
  const { entities } = scene
  return (
    <g className="stream-labels">
      {names.map((n) => {
        const colour = colourOf(entities, n.id)
        const own = selectedId && n.id !== selectedId ? quiet(colour) : colour
        return (
          <g
            key={n.id}
            className={n.id === selectedId ? 'stream-label selected-label' : 'stream-label'}
            data-label={n.id}
            transform={`translate(${n.x} ${n.y})${n.upright ? ' rotate(-90)' : ''}`}
          >
            {n.tag && <rect x={-n.w / 2} y={-9} width={n.w} height={18} rx={5} fill={own} />}
            <text dy="0.35em" textAnchor="middle" fontSize={n.size} stroke={n.tag ? undefined : own}>
              {n.text}
            </text>
          </g>
        )
      })}
      {note && (
        <g className="band-note">
          <line x1={note.line[0]} y1={note.line[1]} x2={note.line[2]} y2={note.line[3]} />
          <rect x={note.x} y={note.y} width={note.w} height={NOTE_H} rx={7} />
          <text x={note.x + NOTE_PAD} y={note.y + NOTE_H / 2} dy="0.35em">
            {note.name} <tspan>{note.life}</tspan>
          </text>
        </g>
      )}
    </g>
  )
})

/** the stretches of the year's line that no name is in the way of */
function lineAround(x: number, names: Name[], top: number, foot: number): [number, number][] {
  const inWay = names
    .map((n) => ({ n, along: n.upright ? n.size / 2 : n.w / 2, across: n.upright ? n.w / 2 : n.tag ? 9 : n.size / 2 }))
    .filter(({ n, along }) => Math.abs(n.x - x) < along + 3)
    .map(({ n, across }) => [n.y - across - 3, n.y + across + 3])
    .sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  let from = top
  for (const [y0, y1] of [...inWay, [foot, foot]]) {
    if (y0 - from > 1) out.push([from, y0])
    from = Math.max(from, y1)
  }
  return out
}

/** the only part of the ribbon that redraws while scrubbing */
function Playhead({ geo, toPx, names }: { geo: Geometry; toPx: (year: number) => number; names: Name[] }) {
  const year = useStore((s) => s.year)
  const timeline = useStore((s) => s.timeline)!
  const p = toPx(year)
  if (p < -8 || p > geo.w + 8) return null
  const line = lineAround(p, names, HANDLE + 12, geo.h - EVENT_TRACK)
    .map(([y0, y1]) => `M0,${y0.toFixed(1)}V${y1.toFixed(1)}`)
    .join('')
  return (
    <g className="playhead" transform={`translate(${p} 0)`}>
      <path className="playhead-edge" d={line} />
      <path className="playhead-line" d={line} />
      <g
        className="slider-thumb"
        role="slider"
        aria-label="Year"
        aria-valuemin={timeline.first}
        aria-valuemax={timeline.last}
        aria-valuenow={year}
        aria-valuetext={formatYear(year)}
      >
        <rect x={-22} width={44} height={RULER} fill="transparent" />
        <path transform={`translate(0 ${HANDLE})`} d="M-7.5,3a3,3 0 0 1 3,-3h9a3,3 0 0 1 3,3v5a3,3 0 0 1 -.9,2.1l-4.9,4.9a2.4,2.4 0 0 1 -3.4,0L-6.6,10.1a3,3 0 0 1 -.9,-2.1z" />
      </g>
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
        return <path key={id} d={path.d} className={id === selectedId ? 'stream selected' : 'stream active'} stroke={deep(colourOf(scene.entities, id))} />
      })}
    </>
  )
}

export default function Ribbon() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dims = useSize(wrapRef)
  const timeline = useStore((s) => s.timeline)
  const entities = useStore((s) => s.entities)
  const selectedId = useStore((s) => s.selectedId)
  const mode = useStore((s) => s.timeScaleMode)
  const view = useStore((s) => s.view)
  const showDisputes = useStore((s) => s.showDisputes)
  const [disputes, setDisputes] = useState<Disputes | null>(null)

  useEffect(() => {
    loadDisputes('disputes.json').then(setDisputes, () => {})
  }, [])

  const geo = useMemo(() => geometryOf(dims.w, dims.h), [dims])
  const axis = useMemo(() => timeline && makeAxis(timeline, mode), [timeline, mode])
  const bands = useMemo(() => (timeline ? stackBands(timeline) : []), [timeline])
  const length = geo.w - PAD * 2
  const toPx = useMemo(
    () => (year: number) => (axis ? PAD + ((axis.toUnit(year) - view.from) / (view.to - view.from)) * length : 0),
    [axis, view, length],
  )
  const usable = dims.w >= 40 && dims.h >= 40
  const scene = useMemo<Scene | null>(
    () =>
      timeline && entities && usable
        ? { timeline, entities, bands, geo, frame: layoutFrame(timeline, toPx, geo.w), zoom: zoomOf(view) }
        : null,
    [timeline, entities, bands, geo, toPx, usable, view],
  )
  useEffect(() => {
    if (scene && canvasRef.current) drawBands(canvasRef.current, scene, selectedId, showDisputes ? disputes : null, toPx)
  }, [scene, selectedId, showDisputes, disputes, toPx])

  // measured again once the typeface is here
  const [lettering, setLettering] = useState(0)
  useEffect(() => {
    document.fonts.load("600 24px 'Instrument Sans'").then(() => {
      widths.clear()
      setLettering(1)
    })
  }, [])
  const [names, note] = useMemo<[Name[], Note | null]>(() => {
    if (!scene) return [[], null]
    const short = (id: string) => (scene.entities[id]?.s ?? scene.entities[id]?.n ?? id).replace(/\s*\(.*\)$/, '')
    const options: NameOptions = {
      extent: geo.w - PAD,
      start: RULER,
      breadth: geo.breadth,
      sizes: SIZES.slice(geo.w < 700 ? 3 : 0),
      text: short,
      width: nameWidth,
      tags: scene.zoom >= MIN_TAG_ZOOM,
    }
    const fitted = fitNames(scene.bands, scene.frame, options)
    const info = selectedId ? scene.entities[selectedId] : undefined
    const band = scene.bands.find((b) => b.id === selectedId)
    if (!band || !info?.spans?.length || fitted.some((n) => n.id === selectedId && !n.tag)) return [fitted, null]
    // a selected state too thin for its name gets a note beside it, and other names make way
    const [name, life] = [info.n, formatSpan([info.spans[0][0], info.spans[info.spans.length - 1][1]])]
    const w = nameWidth(`${name} ${life}`, 15) + NOTE_PAD * 2
    const at = calloutFor(band, scene.frame, options, w, NOTE_H)
    if (!at) return [fitted, null]
    const clear = fitted.filter((n) => {
      const [nw, nh] = n.upright ? [n.size, n.w] : [n.w, n.size]
      return n.id !== selectedId && (Math.abs(n.x - at.x - w / 2) > (nw + w) / 2 + 4 || Math.abs(n.y - at.y - NOTE_H / 2) > (nh + NOTE_H) / 2 + 2)
    })
    return [clear, { ...at, w, name, life }]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, geo, selectedId, lettering])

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
      const at = (e.clientX - r.left - PAD) / length
      setView(zoomView(v, Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0022)), Math.max(0, Math.min(1, at))))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [length])

  const pointers = useRef(new Map<number, [number, number]>())
  const drag = useRef<{ start: [number, number]; year: number; events: HistoricalEvent[]; moved: boolean; pinched: boolean } | null>(null)
  if (!scene || !axis || !timeline)
    return <div className="ribbon-wrap" ref={wrapRef} />

  const localPoint = (e: React.PointerEvent): [number, number] => {
    const r = wrapRef.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const yearAt = (p: [number, number]) => {
    const u = (p[0] - PAD) / length
    return axis.toYear(view.from + Math.max(0, Math.min(1, u)) * (view.to - view.from))
  }
  const idAt = (p: [number, number]): string | null => {
    const share = (p[1] - RULER) / geo.breadth
    if (share < 0 || share > 1) return null
    return bandAt(bands, indexAt(timeline.dates, yearAt(p)), share)?.id ?? null
  }
  /** what a press or a pointer on the event lines means; a finger is less exact than a mouse */
  const eventsAt = (e: React.PointerEvent): HistoricalEvent[] => {
    const [x, y] = localPoint(e)
    if (y < geo.h - EVENT_TRACK) return []
    return e.pointerType === 'touch' ? eventsNear(EVENTS, toPx, x, 22, 14) : eventsNear(EVENTS, toPx, x, 10, 3)
  }
  const pinch = (): { span: number; mid: number } => {
    const [a, b] = [...pointers.current.values()]
    return { span: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), mid: (a[0] + b[0]) / 2 }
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
          const events = eventsAt(e)
          const s = useStore.getState()
          drag.current = { start: p, year: s.year, events, moved: false, pinched: false }
          scrubbing.current = true
          s.setPlaying(false)
          if (!events.length) s.setYear(yearAt(p))
        }}
        onPointerMove={(e) => {
          const p = localPoint(e)
          const s = useStore.getState()
          if (!drag.current) {
            const events = eventsAt(e)
            s.setHoveredEvents(events)
            s.setHovered(idAt(p), null, 'ribbon', yearAt(p))
            e.currentTarget.style.cursor = events.length ? 'pointer' : ''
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
          const { events } = was
          if (events.length) {
            // touch screens never hover: show the note briefly on tap
            if (e.pointerType === 'touch') s.noteEvents(events)
            else s.setHoveredEvents([])
            const years = events.map((ev) => ev.y)
            // too close together to choose between: spread them out
            if (years.some((y) => y !== years[0])) s.setView(viewOfYears(axis, Math.min(...years), Math.max(...years)))
            else if (events.length > 1) s.setYear(years[0])
            else openEvent(events[0])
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
        <Furniture scene={scene} toPx={toPx} />
        <PointedEvents geo={geo} toPx={toPx} />
        <Playhead geo={geo} toPx={toPx} names={names} />
        <Names scene={scene} names={names} note={note} selectedId={selectedId} />
      </svg>
    </div>
  )
}
