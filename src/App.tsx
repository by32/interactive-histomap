import { useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import { useOrientation } from './lib/useOrientation'
import { loadBoot } from './data/loader'
import Header from './components/Header'
import MapView from './components/MapView'
import RibbonPanel from './components/RibbonPanel'
import InfoPanel from './components/InfoPanel'
import AboutModal from './components/AboutModal'
import Tooltip from './components/Tooltip'
import { initUrlState, syncUrlState } from './lib/urlState'
import { zoomBy } from './lib/zoom'
import { nextYear, prevYear } from './lib/time'

const DEFAULT_RIBBON_W = 330
const DEFAULT_RIBBON_H = 250
const readStored = (key: string, fallback: number): number => {
  try {
    const v = Number(localStorage.getItem(key))
    return Number.isFinite(v) && v > 0 ? v : fallback
  } catch {
    return fallback
  }
}

export default function App() {
  const [error, setError] = useState<string | null>(null)
  const loaded = useStore((s) => s.timeline !== null)
  const orientation = useOrientation()
  const vertical = orientation === 'vertical'
  const [ribbonW, setRibbonW] = useState(() => readStored('histomap-ribbon-w', DEFAULT_RIBBON_W))
  const [ribbonH, setRibbonH] = useState(() => readStored('histomap-ribbon-h', DEFAULT_RIBBON_H))
  const mainRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const clampW = (w: number) =>
    Math.max(200, Math.min(Math.round(window.innerWidth * 0.6), Math.round(w)))
  const clampH = (h: number) =>
    Math.max(140, Math.min(Math.round(window.innerHeight * 0.65), Math.round(h)))

  const onDividerMove = (e: React.PointerEvent) => {
    if (!dragging.current || !mainRef.current) return
    const rect = mainRef.current.getBoundingClientRect()
    if (vertical) {
      const w = clampW(e.clientX - rect.left)
      setRibbonW(w)
      try {
        localStorage.setItem('histomap-ribbon-w', String(w))
      } catch { /* private mode */ }
    } else {
      const h = clampH(rect.bottom - e.clientY)
      setRibbonH(h)
      try {
        localStorage.setItem('histomap-ribbon-h', String(h))
      } catch { /* private mode */ }
    }
  }

  useEffect(() => {
    loadBoot()
      .then(([timeline, entities, polities]) => {
        // opens where the 1931 original does (the store's default year) unless
        // the URL pins one; deep time, back to 10,000 BC, is a scrub away
        useStore.getState().setData(timeline, entities, polities)
        initUrlState()
        return syncUrlState()
      })
      .catch((err) => setError(String(err)))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // leave focused controls alone: Space on a button must not also toggle playback
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) || target.isContentEditable)
        return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const { step, year, setYear, setPlaying, togglePlay } = useStore.getState()
      const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
      if (delta && e.shiftKey) {
        // Shift moves a single year, whether or not anything changed in it
        setPlaying(false)
        setYear(delta < 0 ? prevYear(year) : nextYear(year))
      } else if (delta) step(delta as 1 | -1)
      // while the map has focus these keys zoom the map instead
      else if ((e.key === '+' || e.key === '=') && !target.closest('.map-view')) zoomBy(2)
      else if (e.key === '-' && !target.closest('.map-view')) zoomBy(0.5)
      else if (e.key === ' ') {
        e.preventDefault()
        togglePlay()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (error)
    return (
      <div className="boot-screen">
        <p>Failed to load data: {error}</p>
      </div>
    )
  if (!loaded)
    return (
      <div className="boot-screen">
        <h1>The Interactive Histomap</h1>
        <p>Loading twelve thousand years…</p>
      </div>
    )
  return (
    <div className="app">
      <Header />
      <div
        className="main"
        ref={mainRef}
        style={
          vertical
            ? { gridTemplateColumns: `${clampW(ribbonW)}px 8px 1fr`, gridTemplateRows: 'minmax(0, 1fr)' }
            : { gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: `minmax(0, 1fr) 8px ${clampH(ribbonH)}px` }
        }
      >
        <RibbonPanel />
        <div
          className={`split-divider ${vertical ? 'v' : 'h'}`}
          role="separator"
          aria-orientation={vertical ? 'vertical' : 'horizontal'}
          aria-label="Resize the histomap panel (drag; double-click to reset)"
          title="Drag to resize · double-click to reset"
          onPointerDown={(e) => {
            dragging.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={onDividerMove}
          onPointerUp={() => {
            dragging.current = false
          }}
          onDoubleClick={() => {
            setRibbonW(DEFAULT_RIBBON_W)
            setRibbonH(DEFAULT_RIBBON_H)
            try {
              localStorage.removeItem('histomap-ribbon-w')
              localStorage.removeItem('histomap-ribbon-h')
            } catch { /* private mode */ }
          }}
        >
          <span className="divider-grip" />
        </div>
        <div className="map-wrap">
          <MapView />
          <InfoPanel />
        </div>
      </div>
      <AboutModal />
      <Tooltip />
    </div>
  )
}
