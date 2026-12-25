import { useEffect, useRef, useState } from 'react'
import { useStore } from './store'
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

const HEIGHT_KEY = 'histomap-timeline-h'
const storedHeight = (): number | null => {
  try {
    const v = Number(localStorage.getItem(HEIGHT_KEY))
    return Number.isFinite(v) && v > 0 ? v : null
  } catch {
    return null
  }
}
const storeHeight = (h: number | null) => {
  try {
    if (h === null) localStorage.removeItem(HEIGHT_KEY)
    else localStorage.setItem(HEIGHT_KEY, String(h))
  } catch { /* private mode */ }
}

export default function App() {
  const [error, setError] = useState<string | null>(null)
  const loaded = useStore((s) => s.timeline !== null)
  // null leaves it to the stylesheet, which follows the window
  const [height, setHeight] = useState(storedHeight)
  const dragging = useRef(false)
  const clampHeight = (h: number) => Math.max(210, Math.min(Math.round(window.innerHeight * 0.65), Math.round(h)))

  useEffect(() => {
    loadBoot()
      .then(([timeline, entities, polities]) => {
        // opens at the store's year, when most of the world's states can be seen,
        // unless the URL pins one; deep time, back to 10,000 BC, is a scrub away
        useStore.getState().setData(timeline, entities, polities)
        initUrlState()
        return syncUrlState()
      })
      .catch((err) => setError(String(err)))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // typing is typing, and Space belongs to the button that has the focus
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return
      if (e.key === ' ' && ['BUTTON', 'A'].includes(target.tagName)) return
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
    <div className="app" style={height === null ? undefined : ({ '--timeline': `${clampHeight(height)}px` } as React.CSSProperties)}>
      <Header />
      <RibbonPanel />
      <div
        className="split-divider"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the histomap panel (drag; double-click to reset)"
        title="Drag to resize · double-click to reset"
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return
          const h = clampHeight(window.innerHeight - e.clientY)
          setHeight(h)
          storeHeight(h)
        }}
        onPointerUp={() => {
          dragging.current = false
        }}
        onDoubleClick={() => {
          setHeight(null)
          storeHeight(null)
        }}
      >
        <span className="divider-grip" />
      </div>
      <div className="map-wrap">
        <MapView />
        <InfoPanel />
      </div>
      <AboutModal />
      <Tooltip />
    </div>
  )
}
