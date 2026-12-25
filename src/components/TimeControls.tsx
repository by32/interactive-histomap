import { useEffect } from 'react'
import { useStore } from '../store'
import { MAX_ZOOM, zoomOf } from '../lib/ribbonLayout'
import { zoomBy } from '../lib/zoom'
import { dwellMs, stepStop } from '../lib/time'
import { MinusIcon, NextIcon, PauseIcon, PlayIcon, PlusIcon, PreviousIcon } from './icons'

const SPEED_LABELS: Record<number, string> = { 3000: '½×', 1500: '1×', 700: '2×' }

const SCALES = [
  ['linear', 'linear', 'Distance is real time'],
  ['recent', 'recent wider', 'Later centuries, with more changes on record, get more room'],
] as const

/** how the ribbon is drawn, as opposed to where in time it is */
export function ViewControls() {
  const timeScaleMode = useStore((s) => s.timeScaleMode)
  const showDisputes = useStore((s) => s.showDisputes)
  const zoom = useStore((s) => zoomOf(s.view))
  const { setTimeScaleMode, setShowDisputes } = useStore.getState()
  return (
    <div className="view-controls">
      <span className="ctrl-group zoom-group">
        <span className="ctrl-name">Zoom timeline</span>
        <button className="icon-btn" onClick={() => zoomBy(0.5)} disabled={zoom <= 1.001} title="Zoom the timeline out (−)" aria-label="Zoom out">
          <MinusIcon />
        </button>
        <input
          className="zoom-slider"
          type="range"
          min={0}
          max={Math.log2(MAX_ZOOM)}
          step={0.01}
          value={Math.log2(zoom)}
          aria-label="Timeline zoom"
          aria-valuetext={`${zoom < 10 ? zoom.toFixed(1) : Math.round(zoom)} times`}
          title="Zoom the timeline, or scroll over it"
          onChange={(e) => zoomBy(2 ** Number(e.target.value) / zoom)}
        />
        <button className="icon-btn" onClick={() => zoomBy(2)} disabled={zoom >= MAX_ZOOM * 0.999} title="Zoom the timeline in (+), or scroll over it" aria-label="Zoom in">
          <PlusIcon />
        </button>
      </span>
      <span className="ctrl-group">
        <span className="ctrl-name" id="scale-name">
          Time scale
        </span>
        <span className="scale-switch" role="group" aria-labelledby="scale-name">
          {SCALES.map(([mode, name, title]) => (
            <button
              key={mode}
              className={mode === timeScaleMode ? 'scale-toggle' : undefined}
              aria-pressed={mode === timeScaleMode}
              title={title}
              onClick={() => mode !== timeScaleMode && setTimeScaleMode(mode)}
            >
              {name}
            </button>
          ))}
        </span>
      </span>
      <button
        className="text-btn hatch-toggle"
        onClick={() => setShowDisputes(!showDisputes)}
        aria-pressed={showDisputes}
        title="Hatching marks where our two sources differ by more than 25% on a state's area; zoom in to see it on thin bands"
      >
        <span className="hatch-swatch" />
        Hatch where sources differ
      </button>
    </div>
  )
}

export default function TimeControls() {
  const playing = useStore((s) => s.playing)
  const speedMs = useStore((s) => s.speedMs)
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
      <button className="icon-btn" onClick={() => step(-1)} title="Previous change on the map (←)" aria-label="Previous change">
        <PreviousIcon />
      </button>
      <button className="play-btn" onClick={togglePlay} title="Play through history (space)" aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <button className="icon-btn" onClick={() => step(1)} title="Next change on the map (→)" aria-label="Next change">
        <NextIcon />
      </button>
      <button
        className="icon-btn speed-btn"
        onClick={cycleSpeed}
        title="Playback speed (½× slow · 1× normal · 2× fast)"
        aria-label={`Playback speed ${SPEED_LABELS[speedMs]}`}
      >
        {SPEED_LABELS[speedMs] ?? '1×'}
      </button>
    </div>
  )
}
