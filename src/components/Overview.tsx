import { memo, useEffect, useMemo, useRef } from 'react'
import { useStore } from '../store'
import { colourOf } from '../lib/colour'
import { clampView, layoutFrame, makeAxis, stackBands, traceBand } from '../lib/ribbonLayout'
import { prepare, useSize } from '../lib/canvas'

/** where the map's year falls in all of history */
function OverviewHead() {
  const year = useStore((s) => s.year)
  const timeline = useStore((s) => s.timeline)!
  const mode = useStore((s) => s.timeScaleMode)
  const axis = useMemo(() => makeAxis(timeline, mode), [timeline, mode])
  return <span className="overview-head" style={{ left: `${axis.toUnit(year) * 100}%` }} />
}

/** all of history in miniature: shows and moves the zoomed window */
export default memo(function Overview() {
  const wrap = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLCanvasElement>(null)
  const dims = useSize(wrap)
  const timeline = useStore((s) => s.timeline)
  const entities = useStore((s) => s.entities)
  const mode = useStore((s) => s.timeScaleMode)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const grab = useRef<number | null>(null)
  useEffect(() => {
    const { w, h } = dims
    const ctx = w && h && ref.current && prepare(ref.current, w, h)
    if (!ctx || !timeline || !entities) return
    const axis = makeAxis(timeline, mode)
    const frame = layoutFrame(timeline, (y) => axis.toUnit(y) * w, w)
    for (const band of stackBands(timeline)) {
      const path = new Path2D()
      traceBand(path, band, frame, (t, s) => [t, s * h])
      ctx.fillStyle = colourOf(entities, band.id)
      ctx.fill(path)
    }
  }, [timeline, entities, mode, dims])
  const unitAt = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    return (e.clientX - r.left) / r.width
  }
  const size = view.to - view.from
  const zoomed = size < 0.999
  return (
    <div
      className={`overview${zoomed ? ' zoomed' : ''}`}
      ref={wrap}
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
      <canvas ref={ref} style={{ width: dims.w, height: dims.h }} />
      {zoomed && (
        <>
          <span className="overview-veil" style={{ left: 0, width: `${view.from * 100}%` }} />
          <span className="overview-veil" style={{ right: 0, width: `${(1 - view.to) * 100}%` }} />
          <span className="overview-window" style={{ left: `${view.from * 100}%`, width: `${size * 100}%` }} />
        </>
      )}
      <OverviewHead />
    </div>
  )
})
