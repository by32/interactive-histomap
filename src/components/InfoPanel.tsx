import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { loadDisputes } from '../data/loader'
import { formatArea, formatShare, formatSpan, formatYear, precisionLabel, wikipediaUrl } from '../lib/format'
import { figureFor, ratioOf } from '../lib/ribbonLayout'
import { valueIn } from '../lib/search'
import { areaAt, inSpans, nearest, nextYear, shareAt } from '../lib/time'
import type { Disputes, EntityIndex, Timeline } from '../types'

/** a state's size over its own lifetime; click to go to a year */
function Sparkline({ id }: { id: string }) {
  const timeline = useStore((s) => s.timeline)!
  const year = useStore((s) => s.year)
  const colour = useStore((s) => s.entities?.[id]?.c)
  const spans = useStore((s) => s.entities?.[id]?.spans)
  const runs = timeline.series[id]
  if (!runs?.length || !spans?.length) return null
  const W = 232
  const H = 44
  const from = spans[0][0]
  const to = nextYear(spans[spans.length - 1][1])
  const max = Math.max(...runs.filter((_, i) => i % 3 === 2))
  const x = (y: number) => ((y - from) / (to - from)) * W
  const y = (km2: number) => H - 3 - (km2 / max) * (H - 8)
  let d = `M0,${H}`
  for (let r = 0; r < runs.length; r += 3) {
    const a = x(timeline.dates[runs[r]])
    const b = x(Math.min(to, timeline.dates[runs[r + 1] + 1] ?? to))
    const prev = r && runs[r - 2] === runs[r] - 1
    if (!prev) d += `L${a.toFixed(1)},${H}`
    d += `L${a.toFixed(1)},${y(runs[r + 2]).toFixed(1)}L${b.toFixed(1)},${y(runs[r + 2]).toFixed(1)}`
    if (runs[r + 3] !== runs[r + 1] + 1) d += `L${b.toFixed(1)},${H}`
  }
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Area from ${formatYear(from)} to ${formatYear(spans[spans.length - 1][1])}. Click to go to a year.`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        useStore.getState().setYear(from + ((e.clientX - r.left) / r.width) * (to - from))
      }}
    >
      <path d={`${d}Z`} fill={colour ?? '#b9a88a'} opacity={0.65} />
      {year >= from && year < to && (
        <line x1={x(year)} x2={x(year)} y1={2} y2={H} stroke="var(--ink)" strokeWidth={1.2} strokeDasharray="3 2" />
      )}
    </svg>
  )
}

const nameOf = (entities: EntityIndex, id: string) => entities[id]?.n ?? 'another state'

/** what the second source says about this state at the nearest date both cover */
function CrossCheck({ id, year, disputes, entities }: { id: string; year: number; disputes: Disputes; entities: EntityIndex }) {
  const figure = figureFor(disputes.figures[id], disputes.years, year)
  if (!figure) return null
  const [i, ours, theirs, holder] = figure
  const ratio = ratioOf(figure)
  const agree = ratio <= disputes.ratio
  const ruling = agree ? undefined : (disputes.rulings ?? []).find((r) => r.id === id && r.from <= disputes.years[i] && disputes.years[i] <= r.to)
  const verdict = agree
    ? 'The sources agree within 25%.'
    : ours && theirs
      ? `The sources differ by ${ratio.toFixed(1)}×.`
      : `Only ${ours ? 'Cliopatria' : 'historical-basemaps'} shows this state${
          holder ? `; ${ours ? 'historical-basemaps' : 'Cliopatria'} gives the land to ${nameOf(entities, holder)}` : ''
        }.`
  return (
    <div className={`cross-check${agree ? '' : ' disputed'}`}>
      <h3>Two sources, {formatYear(disputes.years[i])}</h3>
      <dl>
        <dt>Cliopatria</dt>
        <dd>{ours ? formatArea(ours) : 'not shown'}</dd>
        <dt>historical-basemaps</dt>
        <dd>{theirs ? formatArea(theirs) : 'not shown'}</dd>
      </dl>
      <p>
        {verdict} {!agree && ours > 0 && 'The ribbon uses Cliopatria.'}
      </p>
      {ruling && (
        <p>
          {ruling.why}{' '}
          <a href={ruling.source} target="_blank" rel="noreferrer">
            Source ↗
          </a>
        </p>
      )}
    </div>
  )
}

/** why a state is missing in a year */
function absence(timeline: Timeline, entities: EntityIndex, disputes: Disputes | null, id: string, year: number): string {
  const gap = timeline.gaps[id]?.find(([from, to]) => from <= year && year <= to)
  if (!gap) {
    const compared = disputes?.years.indexOf(nearest(disputes.years, year))
    const empire = disputes?.inside?.[id]?.find(([i]) => i === compared)?.[1]
    return empire && inSpans(entities[empire]?.spans, year)
      ? `not recorded separately. Its land is counted under ${nameOf(entities, empire)}.`
      : 'not on the map this year'
  }
  const [from, to, held, why] = gap
  const by = held.findLast(([date]) => date <= year)?.[1] ?? 'none'
  const then =
    by === 'none' ? 'no state is recorded on most of its land'
    : by === 'divided' ? 'its land is divided among several states'
    : `most of its land is counted under ${nameOf(entities, by)}`
  return `not recorded ${formatSpan([from, to])}. ${why ?? `In ${formatYear(year)} ${then}.`}`
}

export default function InfoPanel() {
  const selectedId = useStore((s) => s.selectedId)
  const selectedPolity = useStore((s) => s.selectedPolity)
  const entities = useStore((s) => s.entities)
  const polities = useStore((s) => s.polities)
  const timeline = useStore((s) => s.timeline)
  const year = useStore((s) => s.year)
  const peoplesNow = useStore((s) => s.peoplesNow)
  const focusOn = useStore((s) => s.focusOn)
  const { setSelected, setFocusOn } = useStore.getState()
  const [disputes, setDisputes] = useState<Disputes | null>(null)
  useEffect(() => {
    loadDisputes('disputes.json').then(setDisputes, () => {})
  }, [])

  if (!selectedId || !entities || !timeline) return null
  const info = entities[selectedId]
  if (!info) return null

  const family = info.f ? timeline.families.find((f) => f.id === info.f) : undefined
  const recorded = inSpans(info.spans, year)
  const onBasemap = recorded ? undefined : peoplesNow?.km2.get(selectedId)
  // the state that was clicked, or once the year has moved past it, the one that
  // stands for the band now, if there is only one
  const clicked = selectedPolity === null ? undefined : polities[selectedPolity]
  const now = polities.filter((p) => p.entity === selectedId && inSpans(p.spans, year))
  const polity = clicked && (inSpans(clicked.spans, year) ? clicked : now.length === 1 ? now[0] : undefined)
  const member = polity && polity.name !== info.n ? polity : undefined
  const life = info.spans?.length ? formatSpan([info.spans[0][0], info.spans[info.spans.length - 1][1]]) : null
  const published = disputes?.published?.[selectedId]
  // a state's article can change with its government
  const article = member
    ? wikipediaUrl(valueIn(member.wiki ?? member.label, year), member.name)
    : wikipediaUrl(info.w && valueIn(info.w, year), info.n)

  return (
    <section className="info-panel" aria-label={`Details for ${info.n}`}>
      <button className="close-btn" onClick={() => setSelected(null)} aria-label="Close details">
        ×
      </button>
      <h2 style={{ borderLeft: `5px solid ${info.c}` }}>{info.n}</h2>
      <dl>
        {member && (
          <>
            <dt>Shown here</dt>
            <dd>
              {member.name}, {formatSpan([member.spans[0][0], member.spans[member.spans.length - 1][1]])}
            </dd>
          </>
        )}
        {family && (
          <>
            <dt>Family</dt>
            <dd>
              <span className="swatch" style={{ background: family.color }} />
              {family.label}
            </dd>
          </>
        )}
        {info.k === 'c' && (
          <>
            <dt>Type</dt>
            <dd>People, culture or region: on the map but not counted in the ribbon</dd>
          </>
        )}
        <dt>In {formatYear(year)}</dt>
        <dd>
          {recorded
            ? `${formatArea(areaAt(timeline, selectedId, year))} · ${formatShare(shareAt(timeline, selectedId, year))} of state-held land`
            : onBasemap !== undefined && peoplesNow
              ? `about ${formatArea(onBasemap)}, from the ${formatYear(peoplesNow.year)} map${info.k === 's' ? '. Only historical-basemaps draws it, so it is hatched and not counted.' : ''}`
              : absence(timeline, entities, disputes, selectedId, year)}
        </dd>
        {recorded && (
          <>
            <dt>Borders</dt>
            <dd>{precisionLabel(year)}</dd>
          </>
        )}
        {life && (
          <>
            <dt>Recorded</dt>
            <dd>
              {life}
              {info.spans!.length > 1 && `, in ${info.spans!.length} stretches`}
            </dd>
          </>
        )}
        <dt>Peak extent</dt>
        <dd>
          {formatArea(info.peak)}
          {info.peakYear !== undefined && ` in ${formatYear(info.peakYear)}`}
        </dd>
        {published && (
          <>
            <dt>Published peak</dt>
            <dd>
              {published.map(([km2, y, source, of]) => (
                <div key={`${of} ${source}`}>
                  {of && of !== info.n && `${of}: `}
                  {formatArea(km2)} in {formatYear(y)} ({source})
                </div>
              ))}
            </dd>
          </>
        )}
      </dl>
      <Sparkline id={selectedId} />
      {disputes && <CrossCheck id={selectedId} year={year} disputes={disputes} entities={entities} />}
      <div className="info-actions">
        <button
          className={`focus-btn${focusOn ? ' on' : ''}`}
          onClick={() => setFocusOn(!focusOn)}
          title="Trace this state's footprint across every era it existed"
        >
          {focusOn ? '✦ exit focus' : '✦ focus'}
        </button>
        <a className="wiki-link" href={article} target="_blank" rel="noreferrer">
          Read on Wikipedia ↗
        </a>
      </div>
    </section>
  )
}
