import { useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { buildSearch, search, type Match } from '../lib/search'
import { SearchIcon } from './icons'

export default function SearchBox() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const timeline = useStore((s) => s.timeline)
  const entities = useStore((s) => s.entities)
  const polities = useStore((s) => s.polities)
  const index = useMemo(() => (timeline && entities ? buildSearch(timeline, entities, polities) : []), [timeline, entities, polities])
  const matches = useMemo(() => search(index, query), [index, query])

  const choose = (m: Match) => {
    const { setSelected, setYear, setPlaying } = useStore.getState()
    setPlaying(false)
    setYear(m.year)
    setSelected(m.id, m.polity)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
  }

  return (
    <div className="search-box">
      <SearchIcon />
      <input
        ref={inputRef}
        type="search"
        placeholder="Find an empire…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && matches[0]) choose(matches[0])
          if (e.key === 'Escape') {
            setQuery('')
            setOpen(false)
          }
        }}
        aria-label="Search entities"
      />
      {open && matches.length > 0 && (
        <ul className="search-results" role="listbox">
          {matches.map((m) => (
            <li key={m.key}>
              <button onMouseDown={(e) => e.preventDefault()} onClick={() => choose(m)}>
                <span className="swatch" style={{ background: m.color }} />
                <span className="name">{m.name}</span>
                <span className="kind-hint">{m.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
