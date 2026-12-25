import { useRef, useState } from 'react'
import { useStore } from '../store'
import { formatYear } from '../lib/format'
import { parseYear } from '../lib/time'
import { EditIcon } from './icons'

/** the field the year turns into when it is pressed: takes "480 BC", "AD 117", "1492" */
function YearField({ done }: { done: () => void }) {
  const [draft, setDraft] = useState(() => formatYear(useStore.getState().year))
  const parsed = parseYear(draft)
  // leaving the field takes the year, but Escape does not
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
      onBlur={() => leave(parsed)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') leave(parsed)
        if (e.key === 'Escape') leave(null)
      }}
    />
  )
}

/** the year as the map's own title, with the era set small beside the figures; press it to type another */
export default function YearReadout() {
  const year = useStore((s) => s.year)
  const [typing, setTyping] = useState(false)
  const [, before, figures, after] = /^(AD )?([\d,]+)( BC)?$/.exec(formatYear(year))!
  return (
    <div className="year-readout" aria-live="polite">
      {typing ? (
        <span className="year-note">such as 480 BC, AD 117 or 1492</span>
      ) : (
        year < 1650 && (
          <span className="year-note precision-note">
            {/* a border as the map draws it before 1650 */}
            <svg width="30" height="8" viewBox="0 0 30 8" aria-hidden="true">
              <path d="M1 4h28" />
            </svg>
            borders approximate
          </span>
        )
      )}
      {typing ? (
        <YearField done={() => setTyping(false)} />
      ) : (
        <button className="year-label" onClick={() => setTyping(true)} title="Type a year">
          {before && <small>{before}</small>}
          {figures}
          {after && <small>{after}</small>}
          <EditIcon />
        </button>
      )}
    </div>
  )
}
