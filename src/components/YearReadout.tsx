import { useRef, useState } from 'react'
import { useStore } from '../store'
import { formatYear } from '../lib/format'
import { parseYear } from '../lib/time'
import { EditIcon } from './icons'
import Nearby from './Nearby'

/** the field the year turns into when it is pressed: takes "480 BC", "AD 117", "1492" */
function YearField({ done }: { done: () => void }) {
  const [opened] = useState(() => formatYear(useStore.getState().year))
  const [draft, setDraft] = useState(opened)
  const parsed = parseYear(draft)
  // leaving the field takes a year typed into it, but Escape does not
  const left = useRef(false)
  const leave = (year: number | null) => {
    if (left.current) return
    left.current = true
    if (year !== null) {
      useStore.getState().setPlaying(false)
      useStore.getState().setYear(year)
    }
    done()
  }
  return (
    <input
      className={`year-box${parsed === null ? ' invalid' : ''}`}
      value={draft}
      aria-label="Go to year"
      aria-invalid={parsed === null}
      spellCheck={false}
      autoFocus
      size={Math.max(4, draft.length)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => leave(draft === opened ? null : parsed)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') leave(parsed)
        if (e.key === 'Escape') leave(null)
      }}
    />
  )
}

/** a line as the map draws a border, and what it means */
const Note = ({ dash, children }: { dash: string; children: string }) => (
  <span className="year-note">
    <svg className="dash-sample" width="30" height="8" viewBox="0 0 30 8" aria-hidden="true">
      <path d="M1 4h28" strokeDasharray={dash} />
    </svg>
    {children}
  </span>
)

/** what to know to read the map this year */
function Key({ missing }: { missing: boolean }) {
  const firstBorder = useStore((s) => s.timeline!.dates[0])
  const year = useStore((s) => s.year)
  const hatched = useStore((s) => [...(s.peoplesNow?.km2.keys() ?? [])].some((id) => s.entities?.[id]?.k === 's'))
  return (
    <div className="map-key">
      {missing && <span className="year-note">the borders of this year did not load</span>}
      {year >= firstBorder && year < 1650 && <Note dash="5 3.4">borders approximate</Note>}
      {year >= 1650 && year < 1815 && <Note dash="2.6 2">borders partly surveyed</Note>}
      {hatched && (
        <span className="year-note">
          <span className="hatch-swatch" />
          only in our second source
        </span>
      )}
    </div>
  )
}

/** the year as the map's own title, with the era set small beside the figures, and what happened around it */
export default function YearReadout({ missing }: { missing: boolean }) {
  const year = useStore((s) => s.year)
  const [typing, setTyping] = useState(false)
  const [, before, figures, after] = /^(AD )?([\d,]+)( BC)?$/.exec(formatYear(year))!
  return (
    <div className="year-readout">
      {typing ? <span className="year-note">such as 480 BC, AD 117 or 1492</span> : <Key missing={missing} />}
      {typing ? (
        <YearField done={() => setTyping(false)} />
      ) : (
        <div className="year-line">
          <span className="year-label" aria-live="polite">
            {before && <small>{before}</small>}
            {figures}
            {after && <small>{after}</small>}
          </span>
          <button
            className="icon-btn year-edit"
            onClick={() => {
              useStore.getState().setPlaying(false)
              setTyping(true)
            }}
            aria-label="Go to a year"
            title="Type a year"
          >
            <EditIcon />
          </button>
        </div>
      )}
      <Nearby />
    </div>
  )
}
