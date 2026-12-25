// Standalone poster renderer: the full ribbon as one tall SVG, in the spirit
// of the 1931 wall chart, with the same layout code as the ribbon on screen and
// the curated events as margin notes down the right side.
import type { EntityIndex, HistoricalEvent, Timeline } from '../types'
import typeface from '../fonts/instrument-sans-latin.woff2'
import { colourOf, INK } from './colour'
import { formatYear } from './format'
import { layoutFrame, makeAxis, placeLabels, stackBands, SvgPath, ticks, traceBand, traceEdge } from './ribbonLayout'
import eventsJson from '../data/events.json'

const W = 1600
const CHART_H = 3600
const HEADER_H = 210
const FOOTER_H = 150
const GUTTER = 92
const STREAM_W = 1130
const NOTES_X = GUTTER + STREAM_W + 26
const INK_SOFT = '#4a545e'
const SANS = "'Instrument Sans', system-ui, sans-serif"

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** `face` is the address of the typeface: a picture cannot use the fonts of the page around it */
export function buildPosterSvg(timeline: Timeline, entities: EntityIndex, face: string): string {
  const H = HEADER_H + CHART_H + FOOTER_H
  const linear = makeAxis(timeline, 'linear')
  const compressed = makeAxis(timeline, 'compressed')
  // halfway between real time and one row per change, so that antiquity keeps
  // its length and the busy recent centuries stay readable
  const posOf = (year: number) => ((linear.toUnit(year) + compressed.toUnit(year)) / 2) * CHART_H
  const frame = layoutFrame(timeline, posOf, CHART_H)
  const bands = stackBands(timeline)
  const at = (time: number, share: number): [number, number] => [GUTTER + share * STREAM_W, HEADER_H + time]
  const familyOf = (id: string) => entities[id]?.f ?? id

  const parts: string[] = []
  parts.push(
    `<style>@font-face{font-family:'Instrument Sans';font-weight:400 700;font-stretch:75% 100%;src:url(${face}) format('woff2')}</style>`,
    `<rect width="${W}" height="${H}" fill="#fff"/>`,
    `<text x="${W / 2}" y="86" text-anchor="middle" font-family="${SANS}" font-size="58" font-weight="700" letter-spacing="-2.2" fill="${INK}">The Interactive Histomap</text>`,
    `<text x="${W / 2}" y="122" text-anchor="middle" font-family="${SANS}" font-size="17" fill="${INK_SOFT}">twelve thousand years of territorial history — the share of state-held land, ${esc(formatYear(timeline.first))} to ${timeline.last}</text>`,
    `<text x="${W / 2}" y="150" text-anchor="middle" font-family="${SANS}" font-size="12" fill="${INK_SOFT}">after John B. Sparks' Histomap of 1931 · widths are geodesic territorial area, not power · borders before 1650 are approximate zones · recent centuries are drawn taller, because more is recorded</text>`,
  )

  for (const year of ticks(timeline, posOf, CHART_H, 26)) {
    const y = HEADER_H + posOf(year)
    parts.push(
      `<line x1="${GUTTER - 6}" x2="${GUTTER + STREAM_W}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(20,24,29,0.1)" stroke-width="0.7"/>`,
      `<text x="${GUTTER - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${SANS}" font-size="12.5" fill="${INK_SOFT}">${esc(formatYear(year))}</text>`,
    )
  }

  // prehistory caption over the empty stretch before the first state
  parts.push(
    `<text x="${GUTTER + STREAM_W / 2}" y="${(HEADER_H + posOf(timeline.dates[0]) / 2).toFixed(1)}" dy="0.32em" text-anchor="middle" font-family="${SANS}" font-size="15" fill="${INK_SOFT}">foragers &amp; first farmers: no states recorded yet</text>`,
  )

  for (const band of bands) {
    const path = new SvgPath()
    traceBand(path, band, frame, at)
    if (path.d) parts.push(`<path d="${path.d}" fill="${colourOf(entities, band.id)}" stroke="#fff" stroke-opacity="0.6" stroke-width="0.5"/>`)
  }
  for (let k = 1; k < bands.length; k++) {
    if (familyOf(bands[k].id) === familyOf(bands[k - 1].id)) continue
    const path = new SvgPath()
    traceEdge(path, bands[k], frame, at)
    parts.push(`<path d="${path.d}" fill="none" stroke="#fff" stroke-width="1.6"/>`)
  }

  const labels = placeLabels(bands, timeline, frame, {
    vertical: true,
    extent: CHART_H,
    start: GUTTER,
    breadth: STREAM_W,
    text: (id) => (entities[id]?.s ?? entities[id]?.n ?? id).replace(/\s*\(.*\)$/, ''),
    minSize: 9.5,
    maxSize: 17,
    tags: true,
  })
  for (const l of labels) {
    const y = HEADER_H + l.y
    if (l.tag)
      parts.push(
        `<rect x="${(l.x - l.w / 2).toFixed(1)}" y="${(y - l.size / 2 - 1.5).toFixed(1)}" width="${l.w.toFixed(1)}" height="${(l.size + 3).toFixed(1)}" rx="3" fill="${colourOf(entities, l.id)}"/>`,
      )
    parts.push(
      `<text x="${l.x.toFixed(1)}" y="${(y + l.size * 0.34).toFixed(1)}" text-anchor="middle" font-family="${SANS}" font-weight="600" font-size="${l.size.toFixed(1)}" fill="${INK}">${esc(l.text)}</text>`,
    )
  }

  // margin notes: events, cascaded so they never overlap
  const NOTE_H = 15
  const notes = (eventsJson as HistoricalEvent[])
    .filter((ev) => ev.y >= timeline.first)
    .sort((a, b) => a.y - b.y)
    .map((ev) => ({ ev, dotY: HEADER_H + posOf(ev.y), y: 0 }))
  let floor = 0
  for (const note of notes) floor = (note.y = Math.max(note.dotY, floor)) + NOTE_H
  // a crowd at the end is pushed back up, so no note runs into the footer
  let ceiling = HEADER_H + CHART_H + 10
  for (const note of [...notes].reverse()) ceiling = (note.y = Math.min(note.y, ceiling)) - NOTE_H
  for (const { ev, dotY, y } of notes) {
    const battle = ev.k === 'battle'
    parts.push(
      battle
        ? `<circle cx="${GUTTER + STREAM_W + 10}" cy="${dotY.toFixed(1)}" r="3" fill="#fff" stroke="${INK}" stroke-width="1.6"/>`
        : `<circle cx="${GUTTER + STREAM_W + 10}" cy="${dotY.toFixed(1)}" r="2.8" fill="${INK}"/>`,
      `<line x1="${GUTTER + STREAM_W + 13}" y1="${dotY.toFixed(1)}" x2="${NOTES_X - 4}" y2="${y.toFixed(1)}" stroke="rgba(20,24,29,0.25)" stroke-width="0.6"/>`,
      `<text x="${NOTES_X}" y="${(y + 3.4).toFixed(1)}" font-family="${SANS}" font-size="10.5" fill="${INK}"><tspan fill="${INK_SOFT}">${esc(formatYear(ev.y))}</tspan>  ${esc(ev.t)}</text>`,
    )
  }

  // footer: family legend + attribution
  const legendY = H - FOOTER_H + 36
  const families = timeline.families
  const perRow = 7
  families.forEach((f, i) => {
    const col = i % perRow
    const row = Math.floor(i / perRow)
    const x = GUTTER + col * 200
    const y = legendY + row * 24
    parts.push(
      `<rect x="${x}" y="${y - 10}" width="12" height="12" rx="2" fill="${f.color}"/>`,
      `<text x="${x + 18}" y="${y}" font-family="${SANS}" font-size="11.5" fill="${INK}">${esc(f.label)}</text>`,
    )
  })
  parts.push(
    `<text x="${GUTTER}" y="${H - 26}" font-family="${SANS}" font-size="11" fill="${INK_SOFT}">States: Cliopatria, Seshat Databank (CC BY 4.0), adapted · Interactive version, methodology and errata: by32.github.io/interactive-histomap · GPL-3.0</text>`,
  )

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`
}

const inlined = async (url: string): Promise<string> => {
  const blob = await (await fetch(url)).blob()
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.readAsDataURL(blob)
  })
}

export async function downloadPoster(timeline: Timeline, entities: EntityIndex): Promise<void> {
  const svg = buildPosterSvg(timeline, entities, await inlined(typeface))
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('poster raster failed'))
      img.src = svgUrl
    })
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = img.width * scale
    canvas.height = img.height * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas context')
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('png encode failed')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'interactive-histomap-poster.png'
    a.click()
    URL.revokeObjectURL(a.href)
  } catch {
    // fall back to the raw SVG if rasterizing fails
    const a = document.createElement('a')
    a.href = svgUrl
    a.download = 'interactive-histomap-poster.svg'
    a.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(svgUrl), 5000)
  }
}
