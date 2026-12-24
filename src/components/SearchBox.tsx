import { useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { formatSpan } from '../lib/format'
import type { EntityIndex, EntityKind, Polity } from '../types'

interface Match {
  key: string
  id: string
  polity: number | null
  name: string
  color: string
  kind: EntityKind
  peak: number
  /** where choosing it goes */
  year: number
  hint: string
}

/** everything that is ever drawn: entities, then the individual states inside them */
function buildIndex(entities: EntityIndex, polities: Polity[]): Match[] {
  const out: Match[] = []
  for (const [id, e] of Object.entries(entities)) {
    if (id === '_other') continue
    const spans = e.spans
    const maps = e.maps
    if (!spans?.length && !maps?.length) continue // never drawn: its land is under another name
    const middle = maps?.[maps.length >> 1]
    out.push({
      key: id,
      id,
      polity: null,
      name: e.n,
      color: e.c,
      kind: e.k,
      peak: e.peak,
      year: spans?.length ? (e.peakYear ?? spans[0][0]) : middle!,
      hint: spans?.length ? formatSpan([spans[0][0], spans[spans.length - 1][1]]) : e.k === 'c' ? 'people or culture' : 'one source only',
    })
  }
  polities.forEach((p, i) => {
    const e = entities[p.entity]
    if (!e || p.name === e.n) return
    out.push({
      key: `p${i}`,
      id: p.entity,
      polity: i,
      name: p.name,
      color: e.c,
      kind: 's',
      peak: p.peak,
      year: p.peakYear,
      hint: formatSpan([p.spans[0][0], p.spans[p.spans.length - 1][1]]),
    })
  })
  return out
}

/** ignore case and accents, so "sao tome" finds São Tomé */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export default function SearchBox() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const entities = useStore((s) => s.entities)
  const polities = useStore((s) => s.polities)
  const index = useMemo(
    () => (entities ? buildIndex(entities, polities).map((m) => ({ ...m, folded: fold(m.name) })) : []),
    [entities, polities],
  )

  const matches = useMemo<Match[]>(() => {
    const q = fold(query.trim())
    if (q.length < 2) return []
    // whole-word starts first, then states before peoples, then by size
    const rank = (m: (typeof index)[number]) => (m.folded.startsWith(q) || m.folded.includes(` ${q}`) ? 0 : 1)
    return index
      .filter((m) => m.folded.includes(q))
      .sort((a, b) => rank(a) - rank(b) || (a.kind === b.kind ? b.peak - a.peak : a.kind === 's' ? -1 : 1))
      .slice(0, 10)
  }, [index, query])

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
