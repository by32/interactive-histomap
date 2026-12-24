// Finding a state, people or culture by name.
import { formatSpan } from './format'
import type { EntityIndex, EntityKind, Polity } from '../types'

export interface Match {
  key: string
  id: string
  polity: number | null
  name: string
  /** the shorter name the map writes, when it differs */
  label?: string
  color: string
  kind: EntityKind
  peak: number
  /** where choosing it goes */
  year: number
  hint: string
}

/** everything that is ever drawn: entities, then the individual states inside them */
function everything(entities: EntityIndex, polities: Polity[]): Match[] {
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
    if (!e || (p.name === e.n && p.label === e.n)) return
    out.push({
      key: `p${i}`,
      id: p.entity,
      polity: i,
      name: p.name,
      label: p.label === p.name ? undefined : p.label,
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

export type SearchIndex = (Match & { folded: string[] })[]

export function buildSearch(entities: EntityIndex, polities: Polity[]): SearchIndex {
  return everything(entities, polities).map((m) => ({ ...m, folded: [m.name, m.label ?? ''].map(fold) }))
}

/** the ten best matches; a state found by its map label is listed under that label */
export function search(index: SearchIndex, query: string): Match[] {
  const q = fold(query.trim())
  if (q.length < 2) return []
  // exact names, then whole-word starts, then the rest; states before peoples, then by size
  const rank = ({ folded }: SearchIndex[number]) =>
    folded.includes(q) ? 0 : folded.some((n) => n.startsWith(q) || n.includes(` ${q}`)) ? 1 : 2
  return index
    .filter((m) => m.folded.some((n) => n.includes(q)))
    .sort((a, b) => rank(a) - rank(b) || (a.kind === b.kind ? b.peak - a.peak : a.kind === 's' ? -1 : 1))
    .slice(0, 10)
    .map((m) => (m.label && !m.folded[0].includes(q) ? { ...m, name: m.label } : m))
}
