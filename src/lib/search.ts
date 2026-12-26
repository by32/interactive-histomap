// Finding a state, people or culture by name.
import { formatSpan } from './format'
import { inSpans, peoplesYear } from './time'
import type { ByYear, EntityIndex, EntityInfo, EntityKind, Polity, Timeline } from '../types'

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
  /** another name for the state, which is listed under its own */
  alias?: true
  /** which leads to a year the state itself is not recorded in */
  elsewhen?: boolean
}

/** the id or title in force in `year` */
export const valueIn = (values: ByYear, year: number): string =>
  typeof values === 'string' ? values : (values.findLast(([from]) => from <= year) ?? values[0])[1]

/** whether the map draws it in `year` */
export const onMap = ({ spans, maps, aside }: EntityInfo, t: Timeline, year: number): boolean =>
  inSpans(spans, year) || (!inSpans(aside, year) && (maps?.includes(peoplesYear(t, year)) ?? false))

/** what stands for `id` on the map: a name that is not drawn that year gives way to the state that held its land */
export function drawnAs(id: string, timeline: Timeline, entities: EntityIndex, year: number): string | null {
  for (let hops = 0; id && hops < 5; hops++) {
    const info: EntityInfo | undefined = entities[id]
    if (!info) return null
    if (!info.in || onMap(info, timeline, year)) return id
    const holder = valueIn(info.in, year)
    // nobody is known to have held it before the first of them did
    const known = typeof info.in === 'string' || info.in[0][0] <= year
    if (info.maps?.length && !(known && entities[holder] && onMap(entities[holder], timeline, year))) return id
    id = holder
  }
  return null
}

/** `year`, or the nearest one in which the state is on the map */
function nearestYear(info: EntityInfo, t: Timeline, year: number): number {
  if (onMap(info, t, year)) return year
  const years = [...(info.spans ?? []).flat(), ...(info.maps ?? [])]
  return years.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a), years[0] ?? year)
}

/** every name on the map, then the individual states inside each band, then names that are part of another state */
function everything(timeline: Timeline, entities: EntityIndex, polities: Polity[]): Match[] {
  const out: Match[] = []
  const members = new Set(polities.map((p) => `${p.entity} ${p.name}`))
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
      const at = drawnAs(id, timeline, entities, year)
      // a state inside it that has the very same name is listed for itself, with its own dates
      if (!at || (at !== id && members.has(`${at} ${name}`))) continue
      const { n, c, spans } = entities[at]
      // the year the source shows it, or as near to it as the state that stands for it is there
      const there = nearestYear(entities[at], timeline, year)
      out.push({
        key: `${id} ${name}`,
        id: at,
        polity: null,
        name,
        label: name === e.n && e.s !== name ? e.s : undefined,
        color: c,
        kind: e.k,
        peak: e.peak,
        year: there,
        hint: `see ${n}`,
        alias: true,
        elsewhen: Boolean(spans?.length) && !inSpans(spans, there),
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

export function buildSearch(timeline: Timeline, entities: EntityIndex, polities: Polity[]): SearchIndex {
  return everything(timeline, entities, polities).map((m) => ({ ...m, folded: [m.name, m.label ?? ''].map(fold) }))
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
  const found = index
    .filter((m) => m.folded.some((n) => n.includes(q) || loose(n)))
    .sort((a, b) => rank(a) - rank(b) || (a.kind === b.kind ? b.peak - a.peak : a.kind === 's' ? -1 : 1))
  // a band of several states, known by the name of a large one ("Srivijaya & Majapahit"), gives way to that state
  const [top] = found
  const large = top?.name.includes(' & ') ? found.findIndex((m) => m.id === top.id && m.folded[0] === q && m.peak > top.peak / 3) : -1
  if (large > 0) found.unshift(...found.splice(large, 1))
  // and another name for a state, from before or after the years it is recorded in, to the state's own
  const [first] = found
  const itself = first?.elsewhen ? found.findIndex((m) => m.id === first.id && !m.alias) : -1
  if (itself > 0) found.unshift(...found.splice(itself, 1))
  // other names for a state already found, and the same name and dates twice, only take up room
  const listed = new Set<string>()
  const own = new Set(found.filter((m) => !m.alias).map((m) => m.id))
  return found
    .filter((m) => !(m.alias && own.has(m.id) && !m.folded.includes(q)))
    .map((m) => (m.label && m.folded[1].includes(q) && !m.folded[0].includes(q) ? { ...m, name: m.label } : m))
    .filter((m) => {
      const key = `${m.id} ${fold(m.name)} ${m.hint}`
      return !listed.has(key) && listed.add(key)
    })
    .slice(0, 10)
}
