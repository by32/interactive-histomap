import { useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { formatYear } from '../lib/format'
import { buildSearch, search, type Match } from '../lib/search'
import { clampYear, parseYear } from '../lib/time'
import { SearchIcon } from './icons'

export default function SearchBox() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  /** the row that Enter takes, which Up and Down move */
  const [at, setAt] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const timeline = useStore((s) => s.timeline)
  const entities = useStore((s) => s.entities)
  const polities = useStore((s) => s.polities)
  const index = useMemo(() => (timeline && entities ? buildSearch(timeline, entities, polities) : []), [timeline, entities, polities])
  const matches = useMemo(() => search(index, query), [index, query])
  // a year typed here is looked up too
  const typed = parseYear(query)
  const year = timeline && typed !== null ? clampYear(timeline, typed) : null
  const rows: (Match | null)[] = year === null ? matches : [null, ...matches]

  const choose = (m: Match | null) => {
    const { setSelected, setYear, setPlaying } = useStore.getState()
    setPlaying(false)
    if (m) {
      setYear(m.year)
      setSelected(m.id, m.polity)
    } else setYear(year!)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
  }

  return (
    <div className="search-box" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <SearchIcon />
      <input
        ref={inputRef}
        type="search"
        placeholder="Find an empire…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setAt(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
          if (by && rows.length) {
            e.preventDefault() // the caret stays put
            setOpen(true)
            setAt((at + by + rows.length) % rows.length)
          }
          if (e.key === 'Enter' && rows.length) choose(rows[at])
          if (e.key === 'Escape') {
            setQuery('')
            setOpen(false)
          }
        }}
        role="combobox"
        aria-expanded={open && rows.length > 0}
        aria-controls="search-results"
        aria-activedescendant={open && rows.length ? `search-result-${at}` : undefined}
        aria-label="Search entities"
      />
      {open && rows.length > 0 && (
        <ul className="search-results" id="search-results" role="listbox">
          {rows.map((m, i) => (
            <li
              key={m?.key ?? 'year'}
              id={`search-result-${i}`}
              role="option"
              aria-selected={i === at}
              ref={i === at ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
            >
              <button tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(m)}>
                {m && <span className="swatch" style={{ background: m.color }} />}
                <span className="name">{m ? m.name : `Go to ${formatYear(year!)}`}</span>
                {m && <span className="kind-hint">{m.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && !rows.length && query.trim().length > 1 && (
        <p className="search-none" role="status">
          No state or people by that name
        </p>
      )}
    </div>
  )
}
