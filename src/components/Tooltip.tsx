import { useEffect, useRef } from 'react'
import { fingers, useStore } from '../store'
import { formatArea, formatShare, formatSpan, formatYear } from '../lib/format'
import { areaAt, inSpans, shareAt } from '../lib/time'
import { BattleIcon } from './icons'

/** a group lists this many events before saying how many more there are */
const MAX_EVENTS = 5

// Last known pointer position, tracked even while no tooltip is mounted: on touch
// devices the note mounts on the tap's click, after the pointerdown has already
// happened, and must appear at the tap point rather than the viewport corner.
const lastPointer = { x: 0, y: 0 }

export default function Tooltip() {
  const ref = useRef<HTMLDivElement>(null)
  const hoveredId = useStore((s) => s.hoveredId)
  const hoveredCity = useStore((s) => s.hoveredCity)
  const hoveredEvents = useStore((s) => s.hoveredEvents)
  const tapped = useStore((s) => s.tapped)
  const hoveredPolity = useStore((s) => s.hoveredPolity)
  const hoveredOn = useStore((s) => s.hoveredOn)
  const peoplesNow = useStore((s) => s.peoplesNow)
  const polities = useStore((s) => s.polities)
  const entities = useStore((s) => s.entities)
  const timeline = useStore((s) => s.timeline)
  // a band is a state in the year under the pointer, not the one on the map
  const year = useStore((s) => s.hoveredYear ?? s.year)

  useEffect(() => {
    const track = (e: PointerEvent) => {
      lastPointer.x = e.clientX
      lastPointer.y = e.clientY
    }
    // a tapped note goes with the next tap, wherever that lands
    const down = (e: PointerEvent) => {
      track(e)
      const s = useStore.getState()
      if (s.tapped) s.setHoveredEvents([])
      // a city's stays for the second tap, which is on the map
      if (s.hoveredCity && fingers() && !(e.target as Element).closest('.map-view')) s.setHoveredCity(null)
    }
    window.addEventListener('pointermove', track)
    window.addEventListener('pointerdown', down, true)
    return () => {
      window.removeEventListener('pointermove', track)
      window.removeEventListener('pointerdown', down, true)
    }
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const place = () => {
      const pad = 14
      const x = Math.min(lastPointer.x + pad, window.innerWidth - el.offsetWidth - 8)
      const y = Math.min(lastPointer.y + pad, window.innerHeight - el.offsetHeight - 8)
      el.style.transform = `translate(${x}px, ${y}px)`
    }
    const move = (e: PointerEvent) => {
      lastPointer.x = e.clientX
      lastPointer.y = e.clientY
      place()
    }
    place() // position immediately; a tap produces no further pointer events
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', move)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', move)
    }
  }, [hoveredId, hoveredPolity, hoveredCity, hoveredEvents])

  if (hoveredEvents.length) {
    const more = hoveredEvents.length - MAX_EVENTS
    // events of several years share the spot: a click there spreads them out
    const zooms = !tapped && hoveredEvents.some((ev) => ev.y !== hoveredEvents[0].y)
    return (
      <div className="tooltip" ref={ref}>
        {hoveredEvents.slice(0, MAX_EVENTS).map((ev) => (
          <div key={`${ev.y} ${ev.t}`} className="tooltip-event">
            <strong>
              {ev.k === 'battle' && <BattleIcon size={16} />}
              {formatYear(ev.y)}
            </strong>
            <div className="tooltip-sub">
              {ev.t}
              {!tapped && hoveredEvents.length === 1 && ev.w && ' · click for the 3D walkthrough'}
            </div>
          </div>
        ))}
        {(more > 0 || zooms) && (
          <div className="tooltip-sub">{[more > 0 && `and ${more} more`, zooms && 'click to zoom in'].filter(Boolean).join(' · ')}</div>
        )}
      </div>
    )
  }
  if (hoveredCity) {
    return (
      <div className="tooltip" ref={ref}>
        <strong>{hoveredCity.n}</strong>
        <div className="tooltip-sub">
          inhabited from {formatYear(hoveredCity.f)}
          {hoveredCity.t !== undefined && ` to ${formatYear(hoveredCity.t)}`}
          {hoveredCity.w && ` · ${fingers() ? 'tap again' : 'click'} for Wikipedia`}
        </div>
      </div>
    )
  }
  if (!hoveredId || !entities) return null
  const info = entities[hoveredId]
  if (!info) return null
  const km2 = timeline && inSpans(info.spans, year) ? areaAt(timeline, hoveredId, year) : 0
  const polity = hoveredPolity === null ? undefined : polities[hoveredPolity]

  return (
    <div className="tooltip" ref={ref}>
      <span className="swatch" style={{ background: info.c }} />
      <strong>{polity?.name ?? info.n}</strong>
      {info.k === 'c' && <em>, people or culture</em>}
      {polity && polity.name !== info.n && <div className="tooltip-sub">counted under {info.n}</div>}
      {km2 > 0 && timeline && (
        <div className="tooltip-sub">
          {hoveredOn === 'ribbon' && `${formatYear(year)}: `}
          {formatArea(km2)} · {formatShare(shareAt(timeline, hoveredId, year))}
        </div>
      )}
      {!km2 && hoveredOn === 'ribbon' && info.spans && info.spans.length > 0 && (
        <div className="tooltip-sub">{formatSpan([info.spans[0][0], info.spans[info.spans.length - 1][1]])}</div>
      )}
      {!km2 && hoveredOn === 'map' && info.k === 's' && peoplesNow?.km2.has(hoveredId) && (
        <div className="tooltip-sub">only on historical-basemaps, not counted</div>
      )}
    </div>
  )
}
