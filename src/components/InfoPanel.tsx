import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useStore } from '../store'
import { loadDisputes } from '../data/loader'
import { colourOf, deep, pale } from '../lib/colour'
import { CloseIcon, ExternalIcon, TraceIcon } from './icons'
import { formatArea, formatShare, formatSpan, formatYear, precisionLabel, wikipediaUrl } from '../lib/format'
import { figureFor, firstOnBasemaps, ratioOf } from '../lib/ribbonLayout'
import { valueIn } from '../lib/search'
import { areaAt, focusDates, inSpans, nextYear, shareAt } from '../lib/time'
import type { Disputes, EntityIndex, Timeline } from '../types'

/** a state's size over its own lifetime; click to go to a year */
function Sparkline({ id }: { id: string }) {
  const timeline = useStore((s) => s.timeline)!
  const year = useStore((s) => s.year)
  const info = useStore((s) => s.entities?.[id])
  const runs = timeline.series[id]
  const spans = info?.spans
  if (!info || !runs?.length || !spans?.length) return null
  const [W, H] = [340, 64]
  const from = spans[0][0]
  const last = spans[spans.length - 1][1]
  const to = nextYear(last)
  const max = info.peak
  const x = (y: number) => ((y - from) / (to - from)) * W
  const y = (km2: number) => H - (km2 / max) * (H - 1)
  let d = `M0,${H}`
  for (let r = 0; r < runs.length; r += 3) {
    const a = x(timeline.dates[runs[r]])
    const b = x(Math.min(to, timeline.dates[runs[r + 1] + 1] ?? to))
    const prev = r && runs[r - 2] === runs[r] - 1
    if (!prev) d += `L${a.toFixed(1)},${H}`
    d += `L${a.toFixed(1)},${y(runs[r + 2]).toFixed(1)}L${b.toFixed(1)},${y(runs[r + 2]).toFixed(1)}`
    if (runs[r + 3] !== runs[r + 1] + 1) d += `L${b.toFixed(1)},${H}`
  }
  const top = info.peakYear ?? from
  return (
    <div className="chart">
      <svg
        className="sparkline"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Area from ${formatYear(from)} to ${formatYear(last)}, at its largest ${formatArea(max)} in ${formatYear(top)}. Click to go to a year.`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          useStore.getState().setYear(from + ((e.clientX - r.left) / r.width) * (to - from))
        }}
      >
        <path d={`${d}Z`} />
        <line className="peak" x1={x(top)} x2={x(top)} y1={-5} y2={0} vectorEffect="non-scaling-stroke" />
        {year >= from && year < to && <line x1={x(year)} x2={x(year)} y1={0} y2={H} vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="sparkline-ends" aria-hidden="true">
        <span>{formatYear(from)}</span>
        {/* the figure for the top of the chart: the scale of all the rest */}
        <span>
          Peak <b>{formatArea(max)}</b> in {formatYear(top)}
        </span>
        <span>{formatYear(last)}</span>
      </div>
    </div>
  )
}

const nameOf = (entities: EntityIndex, id: string) => entities[id]?.n ?? 'another state'

/** how far apart the two sources are, in as few words as will do */
const times = (ratio: number) => `${ratio.toFixed(ratio < 9.95 ? 1 : 0)}×`

/** the outcome of the comparison in one line, beside the figure it is about, and the way to the rest of it */
function SourceNote({ id, year, km2, disputes, onClick }: { id: string; year: number; km2: number; disputes: Disputes; onClick: () => void }) {
  const figure = figureFor(disputes.figures[id], disputes.years, year)
  if (!figure) return null
  const [i, ours, theirs] = figure
  // compared in another year, when it was not there or was another size, it says nothing about this figure
  if (!ours || Math.max(km2, ours) / Math.min(km2, ours) > disputes.ratio) return null
  const ratio = ratioOf(figure)
  const agree = ratio <= disputes.ratio
  const then = disputes.years[i] === year ? '' : ` in ${formatYear(disputes.years[i])}`
  return (
    <button className={`source-note${agree ? ' agree' : ''}`} onClick={onClick} title="Compare the two sources">
      {agree ? 'Sources agree' : theirs ? `Sources differ ${times(ratio)}` : 'In only one source'}
      {then}
    </button>
  )
}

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
      ? `The sources differ by ${times(ratio)}.`
      : `Only ${ours ? 'Cliopatria' : 'historical-basemaps'} shows this state in ${formatYear(disputes.years[i])}${
          holder ? `; ${ours ? 'historical-basemaps' : 'Cliopatria'} gives the land to ${nameOf(entities, holder)}` : ''
        }.`
  return (
    <div className={`cross-check${agree ? '' : ' disputed'}`}>
      <h3>Two sources, {formatYear(disputes.years[i])}</h3>
      <dl>
        {([['Cliopatria', ours], ['historical-basemaps', theirs]] as const).map(([source, km2]) => (
          <div key={source} className="source">
            <dt>{source}</dt>
            <dd>
              <span className="bar" style={{ width: `${(100 * km2) / Math.max(ours, theirs, 1)}%` }} />
            </dd>
            <dd>{km2 ? formatArea(km2) : 'not shown'}</dd>
          </div>
        ))}
      </dl>
      <p>
        {verdict} {!agree && ours > 0 && 'The timeline uses Cliopatria.'}
      </p>
      {ruling && (
        <p>
          {ruling.why}{' '}
          <a href={ruling.source} target="_blank" rel="noreferrer">
            Source <ExternalIcon />
          </a>
        </p>
      )}
    </div>
  )
}

/** why a state is missing in a year, in whole sentences */
function absence(timeline: Timeline, entities: EntityIndex, disputes: Disputes | null, id: string, year: number): string {
  const gap = timeline.gaps[id]?.find(([from, to]) => from <= year && year <= to)
  if (!gap) {
    const [, , empire, partly] = disputes?.inside?.[id]?.find(([from, to]) => from <= year && year <= to) ?? []
    if (empire) return `Not recorded separately in ${formatYear(year)}. ${partly ? 'Most of its' : 'Its'} land is counted under ${nameOf(entities, empire)}.`
    const { spans, maps } = entities[id]
    const first = spans?.[0]?.[0] ?? Infinity
    // the second source may draw it before the first records it
    const drawn = firstOnBasemaps(maps, disputes?.figures[id], disputes?.years ?? [])
    const missing = `Not on the map in ${formatYear(year)}.`
    if (first === Infinity || year >= first) return missing
    return drawn >= first
      ? `${missing} Our source first shows it in ${formatYear(first)}.`
      : `${missing} Cliopatria first shows it in ${formatYear(first)}, and historical-basemaps, with our corrections, in ${formatYear(drawn)}.`
  }
  const [from, to, held, why] = gap
  const by = held.findLast(([date]) => date <= year)?.[1] ?? 'none'
  const then =
    by === 'none' ? 'no state is recorded on most of its land'
    : by === 'divided' ? 'its land is divided among several states'
    : `most of its land is counted under ${nameOf(entities, by)}`
  return `Not recorded ${from === to ? `in ${formatYear(from)}` : `from ${formatYear(from)} to ${formatYear(to)}`}. ${why ?? `In ${formatYear(year)} ${then}.`}`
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
  /** phones only: the sheet pulled up to show everything */
  const [raised, setRaised] = useState(false)
  const drag = useRef<number | null>(null)
  // on a phone, what is left on the map keeps above the sheet, whatever its height
  const panel = useCallback((el: HTMLElement | null) => {
    if (!el) return
    const map = el.parentElement!
    const ro = new ResizeObserver(() => map.style.setProperty('--details', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => {
      ro.disconnect()
      map.style.removeProperty('--details')
    }
  }, [])
  useEffect(() => {
    loadDisputes('disputes.json').then(setDisputes, () => {})
  }, [])

  // closed with everything showing, it opens low again for the next state
  if (!selectedId && raised) setRaised(false)
  if (!selectedId || !entities || !timeline) return null
  const info = entities[selectedId]
  if (!info) return null

  const family = info.f ? timeline.families.find((f) => f.id === info.f) : undefined
  const recorded = inSpans(info.spans, year)
  const km2 = recorded ? areaAt(timeline, selectedId, year) : 0
  const onBasemap = recorded ? undefined : peoplesNow?.km2.get(selectedId)
  // the state that was clicked, or once the year has moved past it, the one that
  // stands for the band now, if there is only one
  const clicked = selectedPolity === null ? undefined : polities[selectedPolity]
  const now = polities.filter((p) => p.entity === selectedId && inSpans(p.spans, year))
  const polity = clicked && (inSpans(clicked.spans, year) ? clicked : now.length === 1 ? now[0] : undefined)
  const member = polity && polity.name !== info.n ? polity : undefined
  const life = info.spans?.length ? formatSpan([info.spans[0][0], info.spans[info.spans.length - 1][1]]) : null
  const traced = focusOn && life ? focusDates(timeline, selectedId, info.spans) : null
  const published = disputes?.published?.[selectedId]
  // a state's article can change with its government
  const article = member
    ? wikipediaUrl(valueIn(member.wiki ?? member.label, year), member.name)
    : wikipediaUrl(info.w && valueIn(info.w, year), info.n)

  const compare = () => {
    flushSync(() => setRaised(true))
    document.querySelector('.cross-check')?.scrollIntoView({ block: 'nearest' })
  }

  const colour = colourOf(entities, selectedId)
  // the chart gives the peak and both ends of the record
  const charted = Boolean(timeline.series[selectedId]?.length && info.spans?.length)

  return (
    <section ref={panel} className={`info-panel${raised ? ' raised' : ''}`} aria-label={`Details for ${info.n}`} style={{ '--state': colour, '--state-deep': deep(colour), '--state-pale': pale(colour) } as React.CSSProperties}>
      <div className="info-scroll">
        <div
          className="info-head"
          onPointerDown={(e) => {
            drag.current = e.pointerType === 'touch' ? e.clientY : null
          }}
          onPointerUp={(e) => {
            // a phone's sheet: pull it up to read on, down to put it away
            const dy = drag.current === null ? 0 : e.clientY - drag.current
            drag.current = null
            if (dy < -24) setRaised(true)
            else if (dy > 24 && raised) setRaised(false)
            else if (dy > 24) setSelected(null)
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
        >
          <button className="sheet-grip" onClick={() => setRaised(!raised)} aria-expanded={raised} aria-label="All details">
            <span />
          </button>
          <h2>
            <span className="swatch" />
            {info.n}
          </h2>
          {recorded ? (
            <p className="now">
              <strong>{formatArea(km2)}</strong>
              {disputes && <SourceNote id={selectedId} year={year} km2={km2} disputes={disputes} onClick={compare} />}
              <span className="share">
                {formatShare(shareAt(timeline, selectedId, year))} of state-held land in {formatYear(year)}
              </span>
            </p>
          ) : (
            <p className="now absent">
              {onBasemap !== undefined && peoplesNow
                ? `In ${formatYear(year)} about ${formatArea(onBasemap)}, from the ${formatYear(peoplesNow.year)} map${info.k === 's' ? '. Only historical-basemaps draws it, so it is hatched and not counted.' : ''}`
                : absence(timeline, entities, disputes, selectedId, year)}
            </p>
          )}
          <Sparkline id={selectedId} />
        </div>
        <div className="info-body">
          {disputes && <CrossCheck id={selectedId} year={year} disputes={disputes} entities={entities} />}
          <dl className="facts">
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
                <dd>{family.label}</dd>
              </>
            )}
            {info.k === 'c' && (
              <>
                <dt>Type</dt>
                <dd>People, culture or region: on the map but not counted in the timeline</dd>
              </>
            )}
            {recorded && (
              <>
                <dt>Borders</dt>
                <dd>{precisionLabel(year)}</dd>
              </>
            )}
            {life && (!charted || info.spans!.length > 1) && (
              <>
                <dt>Recorded</dt>
                <dd>
                  {life}
                  {info.spans!.length > 1 && `, in ${info.spans!.length} stretches`}
                </dd>
              </>
            )}
            {!charted && (
              <>
                <dt>Peak extent</dt>
                <dd>
                  {formatArea(info.peak)}
                  {info.peakYear !== undefined && ` in ${formatYear(info.peakYear)}`}
                </dd>
              </>
            )}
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
        </div>
      </div>
      <button className="icon-btn close-btn" onClick={() => setSelected(null)} aria-label="Close details">
        <CloseIcon />
      </button>
      <div className="info-actions">
        {traced && <p className="focus-note">Shaded on the map: {traced.whole ? 'all the land it held' : `its land at ${traced.dates.length} dates, peak included`}, {life}</p>}
        <button
          className="text-btn focus-btn"
          aria-pressed={focusOn}
          onClick={() => setFocusOn(!focusOn)}
          title="Trace this state's footprint across every era it existed"
        >
          <TraceIcon />
          {focusOn ? 'Exit focus' : 'Focus'}
        </button>
        <a className="wiki-link" href={article} target="_blank" rel="noreferrer">
          Read on Wikipedia <ExternalIcon />
        </a>
      </div>
    </section>
  )
}
