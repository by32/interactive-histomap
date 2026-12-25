import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { familyColour, LAND, oklch, INK, quiet, retune, SHADES, WATER } from '../src/lib/colour'
import { unpack } from '../src/data/eras'
import type { EntityIndex, Timeline } from '../src/types'

// The colours of the states, checked against every map there is: states that share a
// border, or that are both large in the same year, have to look different, and every
// colour has to carry a name in black.
const json = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, 'utf8'))
const raw = json('entities.json') as EntityIndex
const [timeline, entities] = retune(json('timeline.json') as Timeline, raw)
const polities = json('polities.json') as [string, unknown, string][]
const eras = readdirSync('public/data/states').map((file) => json(`states/${file}`) as { arcs: string; rings: string; rows: [number, number, number, number, ...unknown[]][] })
const shades = JSON.parse(readFileSync('src/data/shades.json', 'utf8')) as Record<string, number>

const lab = (hex: string) => {
  const [l, c, h] = oklch(hex)
  return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
}
/** distance in OKLab: 0.02 is about the least anyone sees side by side */
const apart = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]))
const luminance = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** every two states with a stretch of border in common in some year */
function neighbours(): [string, string][] {
  const found = new Set<string>()
  for (const packed of eras) {
    const shape = unpack(packed)
    const along = new Map<string, number[]>()
    packed.rows.forEach((_, row) => {
      const stretches = new Set<string>()
      for (const ring of shape(row).coordinates.flat())
        for (let i = 1; i < ring.length; i++) stretches.add([ring[i - 1].join(), ring[i].join()].sort().join(' '))
      for (const s of stretches) along.set(s, [...(along.get(s) ?? []), row])
    })
    for (const rows of along.values())
      for (const a of rows)
        for (const b of rows) {
          const [p, q] = [packed.rows[a], packed.rows[b]]
          if (a < b && p[1] <= q[2] && q[1] <= p[2]) found.add([polities[p[0]][2], polities[q[0]][2]].sort().join('|'))
        }
  }
  return [...found].map((pair) => pair.split('|') as [string, string]).filter(([a, b]) => a !== b)
}

test('states that share a border can be told apart', () => {
  test.setTimeout(120_000)
  const pairs = neighbours()
  expect(pairs.length).toBeGreaterThan(1500)
  const alike = (limit: number, area: number) =>
    pairs
      .filter(([a, b]) => Math.min(entities[a].peak, entities[b].peak) >= area && apart(entities[a].c, entities[b].c) < limit)
      .map((pair) => pair.join(' / '))
  // no two states of any size are even close, and few of the small ones are
  expect(alike(0.045, 200_000)).toEqual([])
  expect(alike(0.045, 0).length / pairs.length).toBeLessThan(0.005)
})

test('two states that are both large in the same year are never the same colour', () => {
  const alike = new Set<string>()
  let most = 0
  timeline.dates.forEach((year, d) => {
    const held = new Map<string, number>()
    for (const { rows } of eras)
      for (const [polity, from, to, km2] of rows) {
        const id = polities[polity][2]
        if (from <= year && year <= to) held.set(id, (held.get(id) ?? 0) + km2)
      }
    const large = [...held].filter(([, km2]) => km2 >= 0.01 * timeline.stateArea[d]).map(([id]) => id)
    most = Math.max(most, large.length)
    for (const a of large) for (const b of large) if (a < b && apart(entities[a].c, entities[b].c) < 0.02) alike.add(`${a} / ${b}`)
  })
  expect(most).toBeGreaterThan(20)
  expect([...alike]).toEqual([])
})

test('no two families have the same colour', () => {
  const alike = timeline.families.flatMap((a, i) => timeline.families.slice(i + 1).filter((b) => apart(a.color, b.color) < 0.03).map((b) => `${a.id} / ${b.id}`))
  expect(alike).toEqual([])
})

test('every state colour carries black type and stands off the water and empty land', () => {
  for (const [id, state] of Object.entries(entities)) {
    if (id === '_other' || shades[id] === undefined) continue
    expect(contrast(state.c, INK), id).toBeGreaterThanOrEqual(4.5)
    expect(contrast(quiet(state.c), '#4a545e'), `${id}, unselected`).toBeGreaterThanOrEqual(4.5)
    expect(apart(state.c, WATER), `${id} on water`).toBeGreaterThan(0.05)
    expect(apart(state.c, LAND), `${id} on land`).toBeGreaterThan(0.07)
  }
})

test('the table of shades names every state with a family, and nothing else', () => {
  const states = Object.keys(raw).filter((id) => raw[id].k === 's' && raw[id].f && raw[id].spans)
  expect(Object.keys(shades).sort()).toEqual(states.sort())
  for (const shade of Object.values(shades)) expect(shade >= 0 && shade < SHADES && Number.isInteger(shade)).toBe(true)
  for (const family of timeline.families) expect(family.color).toBe(familyColour(family.id))
})

test('the table of shades is what npm run build:shades writes for this data', () => {
  execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/shades.mjs', '--check'], { stdio: 'pipe' })
})
