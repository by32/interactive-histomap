// Checks of the generated data against facts and figures from outside it. Used
// by scripts/errata.mjs to write the tables in ERRATA.md, and by
// tests/data.unit.ts to fail if any fact stops holding or a table goes stale.
import fs from 'node:fs'
import path from 'node:path'
import { formatYear } from '../../src/lib/format.ts'
import { parsePolities } from '../../src/data/polities.ts'
import { areaAt, inSpans, makeTimeline } from '../../src/lib/time.ts'

/** published and drawn areas "agree" within this ratio, as between the two sources */
const AGREE = 1.25
const M = (km2) => `${(km2 / 1e6).toFixed(2)}M`
const ratio = (a, b) => (a && b ? Math.max(a, b) / Math.min(a, b) : Infinity)

/** everything the checks read, from the repository at `root` */
export function loadData(root) {
  const json = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  const timeline = makeTimeline(json('public/data/timeline.json'))
  return {
    timeline,
    entities: json('public/data/entities.json'),
    polities: parsePolities(json('public/data/polities.json')),
    /** the files of state borders; a border in force across two eras is in both */
    eras: timeline.eras.map(([from, to]) => ({ from, to, rows: json(`public/data/states/${from}.json`).rows })),
    disputes: json('public/data/disputes.json'),
    events: json('src/data/events.json'),
    published: json('scripts/published-areas.json').areas,
    corrections: json('scripts/corrections.json'),
    earlyNames: json('scripts/early-names.json'),
    lakes: json('scripts/lakes.json'),
    rivers: json('scripts/rivers.json').rivers,
  }
}

/** ERRATA.md with each generated block replaced */
export function withBlocks(text, blocks) {
  for (const [name, body] of Object.entries(blocks)) {
    const at = new RegExp(`(<!-- begin:${name} -->\\n)[\\s\\S]*?(<!-- end:${name} -->)`)
    if (!at.test(text)) throw new Error(`ERRATA.md has no block "${name}"`)
    text = text.replace(at, (_, open, close) => `${open}${body}\n${close}`)
  }
  return text
}

/** Events whose state the source records slightly later. Anything else must be on the map in its year. */
export const LATE_EVENTS = {
  egypt: 'Cliopatria first draws Egypt in 3000 BC.',
  akkad: 'Cliopatria first draws the Akkadian Empire in 2300 BC.',
  rome: 'The traditional date; Cliopatria first draws Rome in 750 BC.',
  maurya: 'Cliopatria first draws the Maurya Empire in 318 BC.',
  song: 'Cliopatria first draws Song China in 961.',
  aztec: 'Cliopatria first draws the Aztecs in 1326.',
  'china-modern': "Cliopatria's Republic of China runs to the end of 1949, the People's Republic from 1950.",
}

export function facts(t, entities) {
  const at = (id, y) => areaAt(t, id, y)
  const ranked = (y) => Object.keys(t.series).filter((id) => id !== '_other').sort((a, b) => at(b, y) - at(a, y))
  const near = (claim, id, y, expected, source, tolerance = AGREE) => ({
    claim,
    ok: ratio(at(id, y), expected) <= tolerance,
    detail: `${M(at(id, y))} km² against ${M(expected)} (${source})`,
  })
  const british = Object.keys(t.series).filter((id) => entities[id]?.f === 'britain').reduce((sum, id) => sum + at(id, 1920), 0)
  const modern = [['russia-modern', 17.1], ['canada', 9.98], ['usa', 9.83], ['china-modern', 9.6], ['brazil', 8.51], ['australia', 7.74], ['india-modern', 3.29]]
  return [
    near('500 BC: the Achaemenid Empire near its peak', 'achaemenid', -500, 5.5e6, 'Taagepera 1979'),
    near("323 BC: Alexander's empire from Greece to the Indus", 'macedon', -323, 5.2e6, 'Taagepera 1979'),
    {
      claim: 'AD 100: Rome and Han China are the two largest states',
      ok: ranked(100).slice(0, 2).sort().join() === 'han,rome',
      detail: ranked(100).slice(0, 3).map((id) => `${entities[id].n} ${M(at(id, 100))}`).join(', '),
    },
    near('AD 117: Rome at its greatest extent under Trajan', 'rome', 117, 5e6, 'Taagepera 1979'),
    near('1270: the Mongol Empire, the largest connected land empire', 'mongol-empire', 1270, 24e6, 'Turchin et al. 2006'),
    {
      claim: '1500: the Ottomans, Ming, Inca and Aztecs are all on the map',
      ok: ['ottoman', 'ming', 'inca', 'aztec'].every((id) => at(id, 1500) > 0),
      detail: ['ottoman', 'ming', 'inca', 'aztec'].map((id) => `${entities[id].n} ${M(at(id, 1500))}`).join(', '),
    },
    {
      // 1790 itself is 1.3x apart: Cliopatria draws Tibet as a separate state until 1793
      claim: 'About 1800: Qing China at its greatest extent, once Tibet is counted with it',
      ok: ratio(at('qing', 1800), 14.7e6) <= AGREE && at('qing', 1790) + at('tibet', 1790) > 12.5e6,
      detail: `${M(at('qing', 1800))} km² in 1800, against 14.70M for 1790 (Taagepera 1997); in 1790 we show ${M(at('qing', 1790))} with Tibet's ${M(at('tibet', 1790))} drawn separately`,
    },
    near('1810: the Spanish Empire on the eve of independence', 'spain', 1810, 13.7e6, 'Taagepera 1997'),
    {
      claim: '1812 and 1815: France shrinks back after Napoleon',
      ok: at('france', 1812) > at('france', 1815) * 1.15,
      detail: `${M(at('france', 1812))} to ${M(at('france', 1815))} km²`,
    },
    near('1895: the Russian Empire at its greatest extent', 'russian-empire', 1895, 22.8e6, 'Taagepera 1997'),
    {
      claim: '1920: the British Empire at its greatest extent, all its parts added up',
      ok: ratio(british, 35.5e6) <= AGREE,
      detail: `${M(british)} km² against 35.50M (Taagepera 1997)`,
    },
    {
      claim: '1938: Austria is inside Germany after the Anschluss',
      ok: at('austria', 1937) > 0 && at('austria', 1938) === 0 && at('germany', 1938) > at('germany', 1937),
      detail: `Germany ${M(at('germany', 1937))} in 1937, ${M(at('germany', 1938))} in 1938`,
    },
    {
      claim: '1991 and 1992: Russia follows the Soviet Union',
      ok: at('ussr', 1991) > 0 && at('ussr', 1992) === 0 && at('russia-modern', 1992) > 16e6,
      detail: `USSR ${M(at('ussr', 1991))}, then Russia ${M(at('russia-modern', 1992))}`,
    },
    {
      claim: "2024: the seven largest countries match their official areas within 5%",
      ok: modern.every(([id, km2]) => ratio(at(id, 2024), km2 * 1e6) <= 1.05),
      detail: modern.map(([id, km2]) => `${entities[id].n} ${M(at(id, 2024))}/${km2}M`).join(', '),
    },
  ]
}

/**
 * Our area in each published year, and our own peak, beside every published peak.
 * An estimate of one state (`of`) is compared with that state alone, not with the
 * whole band it belongs to.
 */
export const againstPublished = ({ timeline, entities, polities, eras, published }) =>
  published.map(({ id, of, estimates }) => {
    const one = of ? polities.findIndex((p) => p.entity === id && p.name === of) : -1
    const { peak, peakYear } = of ? polities[one] : entities[id]
    const area = (year) => {
      if (!of) return areaAt(timeline, id, year)
      const { rows } = eras.find((e) => e.from <= year && year <= e.to) ?? { rows: [] }
      return rows.reduce((sum, [p, from, to, km2]) => (p === one && from <= year && year <= to ? sum + km2 : sum), 0)
    }
    const rows = estimates.map(([km2, year, source]) => {
      const ours = area(year)
      return { km2, year, source, ours, agrees: ratio(ours, km2) <= AGREE }
    })
    const inYear = rows.some((r) => r.agrees)
    const atPeak = rows.some((r) => ratio(peak, r.km2) <= AGREE)
    const smaller = rows.filter((r) => r.ours < r.km2).length
    const verdict =
      rows.every((r) => r.agrees) ? 'agrees'
      : inYear ? `agrees with ${rows.filter((r) => r.agrees).map((r) => r.source).join(', ')}`
      : atPeak ? 'peak agrees, in another year'
      : smaller === rows.length ? (rows.every((r) => peak > r.km2) ? 'ours is smaller that year, larger at its peak' : '**ours is smaller**')
      : smaller ? 'ours is between the two'
      : 'ours is larger'
    return { id, name: of ?? entities[id].n, rows, peak, peakYear, inYear, atPeak, verdict }
  })

export function sourceAgreement({ figures, ratio: limit }) {
  const all = Object.values(figures).flat()
  const both = all.filter((f) => f[1] && f[2])
  const large = all.filter((f) => Math.max(f[1], f[2]) >= 5e5)
  return {
    all: all.length,
    both: both.length,
    agree: both.filter((f) => ratio(f[1], f[2]) <= limit).length,
    large: large.length,
    conflicts: large.filter((f) => ratio(f[1], f[2]) > 2).length,
  }
}

export const lateEvents = (events, entities) => events.filter((e) => e.e && !inSpans(entities[e.e]?.spans, e.y))

const span = ({ from, to }) => (from === to ? formatYear(from) : `${formatYear(from)} to ${formatYear(to)}`)

const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

/** links to the pages, named by article or by site */
const links = (sources) =>
  [sources]
    .flat()
    .map((url) => {
      const { hostname, pathname } = new URL(url)
      const article = pathname.split('/wiki/')[1]
      return `[${article ? decodeURIComponent(article).replaceAll('_', ' ') : hostname.replace('www.', '')}](${encodeURI(decodeURI(url)).replace(/%25(?=[0-9A-F]{2})/g, '%').replaceAll('(', '%28').replaceAll(')', '%29')})`
    })
    .join(', ')
const cell = (text) => text.replaceAll('|', '\\|')

/** the generated blocks of ERRATA.md, by marker name */
export function errataBlocks(data) {
  const { timeline, entities, disputes, events, corrections, earlyNames, lakes, rivers } = data
  const years = ([from, to]) => (from === null ? `until ${formatYear(to)}` : to === null ? `from ${formatYear(from)}` : `${formatYear(from)} to ${formatYear(to)}`)
  const out = (dry) => lakes.leaveOut.filter((l) => (l.kind === 'dry') === dry)
  const peaks = againstPublished(data)
  const s = sourceAgreement(disputes)
  return {
    facts: table(['Check', 'Result', 'Detail'], facts(timeline, entities).map((f) => [f.claim, f.ok ? 'pass' : '**FAIL**', f.detail])),
    published:
      `Published peak areas for ${peaks.length} states. Ours is within 25% of a published figure in the same year for ${peaks.filter((p) => p.inYear).length}, and our own peak, whenever it falls, is within 25% for ${peaks.filter((p) => p.atPeak).length}.\n\n` +
      table(
        ['State', 'Published peak', 'Ours that year', 'Our peak', 'Verdict'],
        peaks.map((p) => [
          p.name,
          p.rows.map((r) => `${M(r.km2)}, ${formatYear(r.year)} (${r.source})`).join('<br>'),
          p.rows.map((r) => (r.ours ? M(r.ours) : 'not recorded')).join('<br>'),
          `${M(p.peak)}, ${formatYear(p.peakYear)}`,
          p.verdict,
        ]),
      ),
    agreement: `${s.all.toLocaleString('en-US')} area figures were compared at ${disputes.years.length} shared dates. Both sources have the state in ${s.both.toLocaleString('en-US')} of them, and ${s.agree.toLocaleString('en-US')} of those (${Math.round((100 * s.agree) / s.both)}%) agree within 25%. Of the ${s.large.toLocaleString('en-US')} figures of 500,000 km² or more, ${s.conflicts} conflict by more than 2× or appear in one source only.`,
    rulings: table(['State', 'Dates', 'Ruling', 'Source'], disputes.rulings.map((r) => [entities[r.id].n, span(r), r.why, `[${decodeURIComponent(r.source.split('/wiki/')[1]).replaceAll('_', ' ')}](${r.source})`])),
    events: table(['Event', 'State', 'Why'], lateEvents(events, entities).map((e) => [`${formatYear(e.y)}: ${e.t}`, entities[e.e].n, LATE_EVENTS[e.e] ?? '**MISSING**'])),
    names: table(
      ['Maps', 'The source says', 'We show', 'Why', 'Reference'],
      corrections.names.map((c) => [
        span(c),
        cell([c.whereName].flat().join(', ')) + (c.within ? ' (part)' : ''),
        c.drop ? (c.under ?? 'nothing') : (c.set?.NAME ?? 'the same name, as a culture'),
        c.note,
        links(c.source),
      ]),
    ),
    kept: table(['Name', 'Maps', 'What to know', 'Reference'], earlyNames.notes.map((n) => [n.name, span(n), n.why, links(n.source)])),
    lakes: [
      table(['Lake', 'On the map', 'Why', 'Reference'], lakes.changed.map((l) => [l.name, years([l.from, l.to]), l.why, links(l.source)])),
      'Never on the map, though Natural Earth files them as lakes and not as reservoirs:',
      table(['Lake', 'Why', 'Reference'], out(false).map((l) => [l.name, l.why, links(l.source)])),
      `Nor are the salt lakes and flood lakes of Australia that are usually dry: ${out(true).map((l) => `[${l.name.replace(', Australia', '')}](${l.source})`).join(', ')}.`,
      'On the map at every date, though Natural Earth files them as reservoirs:',
      table(['Lake', 'Remark', 'Reference'], lakes.takeIn.map((l) => [l.name, l.why ?? '', links(l.source)])),
    ].join('\n\n'),
    rivers: table(
      ['River', 'Stretch left out', 'Why', 'Reference'],
      rivers.flatMap((r) => (r.elsewhere ?? []).map((e) => [r.name, e.years.map(years).join('<br>'), e.why, links(e.source)])),
    ),
    shifts: table(['River', 'What is not on the map', 'Reference'], rivers.filter((r) => r.nearby).map((r) => [r.name, r.nearby.why, links(r.nearby.source)])),
    undrawn: table(['State', 'Years', 'What is left off', 'Reference'], corrections.undrawn.map((u) => [u.name, span(u), u.note, links(u.source)])),
    corrections: corrections.cliopatria.map((c, i) => `${i + 1}. **${c.name}, ${span(c)}.** ${c.note} (Source: ${c.source}.)`).join('\n'),
  }
}
