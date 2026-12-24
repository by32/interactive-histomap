import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { formatYear } from '../lib/format'
import { MAX_ZOOM, zoomOf } from '../lib/ribbonLayout'
import { zoomBy } from '../lib/zoom'
import { dwellMs, parseYear, stepStop } from '../lib/time'

const SPEED_LABELS: Record<number, string> = { 3000: '½×', 1500: '1×', 700: '2×' }

/** shows the year and takes a new one: "480 BC", "AD 117", "1492" */
function YearBox() {
  const year = useStore((s) => s.year)
  const [draft, setDraft] = useState<string | null>(null)
  const parsed = draft === null ? year : parseYear(draft)
  const commit = () => {
    if (draft !== null && parsed !== null) {
      useStore.getState().setPlaying(false)
      useStore.getState().setYear(parsed)
    }
    setDraft(null)
  }
  return (
    <input
      className={`year-box${parsed === null ? ' invalid' : ''}`}
      value={draft ?? formatYear(year)}
      aria-label="Go to year"
      aria-invalid={parsed === null}
      title="Type a year, such as 480 BC or 1492"
      spellCheck={false}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(null)
      }}
    />
  )
}

/** what the ribbon shows, as opposed to where in time it is */
export function ViewToggles() {
  const timeScaleMode = useStore((s) => s.timeScaleMode)
  const showDisputes = useStore((s) => s.showDisputes)
  const { setTimeScaleMode, setShowDisputes } = useStore.getState()
  return (
    <div className="view-toggles">
      <button
        aria-label={`Time axis: ${timeScaleMode}`}
        className={`scale-toggle${timeScaleMode === 'compressed' ? ' compressed' : ''}`}
        onClick={() => setTimeScaleMode(timeScaleMode === 'linear' ? 'compressed' : 'linear')}
        title="Linear: distance is real time. Compressed: every recorded change gets equal space."
      >
        {timeScaleMode}
      </button>
      <button
        className={`hatch-toggle${showDisputes ? ' on' : ''}`}
        onClick={() => setShowDisputes(!showDisputes)}
        aria-pressed={showDisputes}
        aria-label="Hatch disputed areas"
        title="Hatching marks where our two sources differ by more than 25% on a state's area"
      >
        <span className="hatch-swatch" />
        <span className="label-long">disputed</span>
      </button>
    </div>
  )
}

export default function TimeControls() {
  const playing = useStore((s) => s.playing)
  const speedMs = useStore((s) => s.speedMs)
  const zoom = useStore((s) => zoomOf(s.view))
  const { togglePlay, cycleSpeed, step } = useStore.getState()

  useEffect(() => {
    if (!playing) return
    let timer: number
    const next = () => {
      const { year, timeline, setYear, setPlaying } = useStore.getState()
      if (!timeline) return
      const to = stepStop(timeline, year, 1)
      if (to <= year) {
        setPlaying(false)
        return
      }
      timer = window.setTimeout(() => {
        // carry on from wherever a click has moved the year in the meantime
        if (useStore.getState().year === year) setYear(to)
        next()
      }, dwellMs(timeline, year, to, speedMs))
    }
    next()
    return () => clearTimeout(timer)
  }, [playing, speedMs])

  return (
    <div className="time-controls">
      <button className="ctrl-btn" onClick={() => step(-1)} title="Previous change on the map (←)" aria-label="Previous change">
        ‹
      </button>
      <button className="ctrl-btn play-btn" onClick={togglePlay} title="Play through history (space)" aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? '❚❚' : '▶'}
      </button>
      <button className="ctrl-btn" onClick={() => step(1)} title="Next change on the map (→)" aria-label="Next change">
        ›
      </button>
      <button
        className="ctrl-btn speed-btn"
        onClick={cycleSpeed}
        title="Playback speed (½× slow · 1× normal · 2× fast)"
        aria-label={`Playback speed ${SPEED_LABELS[speedMs]}`}
      >
        {SPEED_LABELS[speedMs] ?? '1×'}
      </button>
      <YearBox />
      <span className="ctrl-group">
        <button className="ctrl-btn" onClick={() => zoomBy(0.5)} disabled={zoom <= 1.001} title="Zoom the ribbon out (−)" aria-label="Zoom out">
          −
        </button>
        <button className="ctrl-btn" onClick={() => zoomBy(2)} disabled={zoom >= MAX_ZOOM * 0.999} title="Zoom the ribbon in (+), or scroll over it" aria-label="Zoom in">
          +
        </button>
      </span>
    </div>
  )
}
