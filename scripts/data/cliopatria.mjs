// Reader for Cliopatria (Seshat / Bennett et al. 2025, CC BY 4.0): the primary
// source for which states existed, when, and how much land they held.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { aliasIndex, norm } from './names.mjs'

/** the dataset ends with a "still current" year; everything past this is one slice */
export const LAST_YEAR = 2024

// The calendar has no year 0. Five rows end in 0; they mean "through 1 BC".
export const fixYear = (y) => (y === 0 ? -1 : y)
/** the year after y, skipping the year 0 that never existed */
export const nextYear = (y) => (y === -1 ? 1 : y + 1)
export const prevYear = (y) => (y === 1 ? -1 : y - 1)

/**
 * Load the single-state rows. Rows whose name is in parentheses are unions
 * ("(British Empire)") that repeat the land of their members, so they are never
 * counted; their names survive as each member's `part`.
 */
export function loadCliopatria(file, table) {
  const bytes = fs.readFileSync(file)
  const sha = createHash('sha256').update(bytes).digest('hex')
  if (sha !== table.source.sha256)
    throw new Error(`${file} is not the pinned Cliopatria ${table.source.version} (sha256 ${sha})`)
  const all = JSON.parse(bytes).features

  const groups = [
    ...Object.entries(table.entities),
    ...Object.entries(table.families).map(([fam, names]) => [`=${fam}`, names]),
    ['=', table.none],
  ]
  const resolve = aliasIndex(groups, 'cliopatria.json')

  const rows = []
  const problems = []
  const used = new Set()
  for (const f of all) {
    const p = f.properties
    const name = norm(p.Name)
    if (name.startsWith('(')) continue
    const from = fixYear(p.FromYear)
    const to = Math.min(fixYear(p.ToYear), LAST_YEAR)
    if (from > LAST_YEAR || from > to) continue
    const home = resolve(name, from)
    if (!home || resolve(name, to) !== home) {
      problems.push(`${name} ${from}..${to}: ${home ? 'changes state mid-row' : 'not assigned to any state'}`)
      continue
    }
    used.add(name)
    rows.push({
      name,
      from,
      to,
      home,
      km2: p.Area, // the dataset's own figure, checked against its shapes
      wiki: table.articles[norm(p.Wikipedia)] ?? (norm(p.Wikipedia) || null),
      part: norm(p.MemberOf).replace(/^\(|\)$/g, '') || null,
      geometry: f.geometry,
    })
  }
  for (const [, names] of groups)
    for (const n of names) {
      const name = typeof n === 'string' ? n : n.n
      if (!used.has(name)) problems.push(`"${name}" is listed in cliopatria.json but not in the dataset`)
    }
  if (problems.length) throw new Error(`Cliopatria name table:\n  ${[...new Set(problems)].join('\n  ')}`)

  // every year in which anything on the map changes
  const dates = new Set()
  for (const r of rows) {
    dates.add(r.from)
    const end = nextYear(r.to)
    if (end <= LAST_YEAR) dates.add(end)
  }
  return {
    rows,
    dates: [...dates].sort((a, b) => a - b),
    skipped: all.length - rows.length,
    homeOf: resolve,
  }
}
