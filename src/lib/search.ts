// Finding a state, people or culture by name.
import { formatSpan } from './format'
import { inSpans } from './time'
import type { ByYear, EntityIndex, EntityKind, Polity } from '../types'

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

/** the id in force in `year` */
export const idIn = (ids: ByYear, year: number): string =>
  typeof ids === 'string' ? ids : (ids.findLast(([from]) => from <= year) ?? ids[0])[1]

/** what stands for `id` on the map: some names are never drawn themselves, only the state that held their land that year */
export function drawnAs(id: string, entities: EntityIndex, year: number): string | null {
  for (let hops = 0; id && hops < 5; hops++) {
    const info: EntityIndex[string] | undefined = entities[id]
    if (!info) return null
    if (info.spans?.length || info.maps?.length || !info.in) return id
    id = idIn(info.in, year)
  }
  return null
}

/** every name on the map, then the individual states inside each band, then names that are part of another state */
function everything(entities: EntityIndex, polities: Polity[]): Match[] {
  const out: Match[] = []
  for (const [id, e] of Object.entries(entities)) {
    if (id === '_other') continue
    // names found only as part of another state, or that the second source uses for it
    const elsewhere = [...(e.also ?? [])]
    if (e.spans?.length || e.maps?.length) {
      const { spans, maps } = e
      out.push({
        key: id,
        id,
        polity: null,
        name: e.n,
        label: e.s === e.n ? undefined : e.s,
        color: e.c,
        kind: e.k,
        peak: e.peak,
        year: spans?.length ? (e.peakYear ?? spans[0][0]) : maps![maps!.length >> 1],
        hint: spans?.length ? formatSpan([spans[0][0], spans[spans.length - 1][1]]) : e.k === 'c' ? 'people or culture' : 'one source only',
      })
    } else elsewhere.push([e.n, e.peakYear ?? 0])
    for (const [name, year] of elsewhere) {
      const at = drawnAs(id, entities, year)
      if (!at) continue
      const { n, c, spans, peakYear } = entities[at]
      out.push({
        key: `${id} ${name}`,
        id: at,
        polity: null,
        name,
        label: name === e.n && e.s !== name ? e.s : undefined,
        color: c,
        kind: e.k,
        peak: e.peak,
        // the year the source shows it, if the state that stands for it is there too
        year: peakYear === undefined || inSpans(spans, year) ? year : peakYear,
        hint: `see ${n}`,
      })
    }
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

const PLAIN: Record<string, string> = { đ: 'd', ł: 'l', ø: 'o', ı: 'i', æ: 'ae', ß: 'ss' }
/** ignore case, accents and punctuation, so "sao tome" finds São Tomé and "hawaii" Hawaï'i */
export const fold = (s: string) =>
  s.normalize('NFD').replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').toLowerCase().replace(/[đłøıæß]/g, (c) => PLAIN[c])

export type SearchIndex = (Match & { folded: string[] })[]

export function buildSearch(entities: EntityIndex, polities: Polity[]): SearchIndex {
  return everything(entities, polities).map((m) => ({ ...m, folded: [m.name, m.label ?? ''].map(fold) }))
}

/** the ten best matches; a state found by its map label is listed under that label */
export function search(index: SearchIndex, query: string): Match[] {
  const q = fold(query.trim())
  if (q.length < 2) return []
  const words = q.split(' ').filter((w) => w !== 'of' && w !== 'the')
  const loose = (n: string) => words.length > 0 && words.every((w) => n.includes(w))
  // exact names, then whole-word starts, then the rest, then the same words in
  // another order ("Empire of Nicaea"); states before peoples, then by size
  const rank = ({ folded }: SearchIndex[number]) =>
    folded.includes(q) ? 0
    : folded.some((n) => n.startsWith(q) || n.includes(` ${q}`)) ? 1
    : folded.some((n) => n.includes(q)) ? 2
    : 3
  return index
    .filter((m) => m.folded.some((n) => n.includes(q) || loose(n)))
    .sort((a, b) => rank(a) - rank(b) || (a.kind === b.kind ? b.peak - a.peak : a.kind === 's' ? -1 : 1))
    .slice(0, 10)
    .map((m) => (m.label && m.folded[1].includes(q) && !m.folded[0].includes(q) ? { ...m, name: m.label } : m))
}
