import * as THREE from 'three'
import { Armies, keysOf } from './units'
import { FILM_CHAPTERS, UNIT_KEYS } from './film'
import { GROUPS } from './script'
import { FILM_DURATION } from './timeline'

/**
 * A quality audit of the film's troop movement, measured the way a viewer
 * sees it: every figure, sampled at the film's frame rate with the page's own
 * code. Jumps across a chapter change are the editor's cuts and are exempt;
 * everything within a shot must look like men walking, running and fighting.
 */
export const LIMITS = {
  /** m/s: no figure outruns a running man */
  speed: 5,
  /** m/s: men step back or sidle while fighting, but never walk backwards or sideways faster */
  offFacing: 1,
  /** m/s²: men set off and pull up like men, no faster than a sprinter's start */
  accel: 4,
  /** rad/s: a man turns about in a second, not in a frame */
  turn: 4,
  /** m/s: figures keep their places in a formation as it moves */
  shuffle: .5,
  /** m: no two men of one group closer than this, shoulder to shoulder */
  crowding: .6,
} as const

/** Groups whose movement historically reverses within a chapter: the Spartans'
 * feigned retreats against the Immortals (Herodotus 7.211). */
export const FEINTS: readonly { chapter: string; group: string }[] = [{ chapter: 'immortals', group: 'spartans' }]

export interface AuditRow {
  chapter: string
  group: string
  /** fastest figure, m/s */
  speed: number
  /** fastest backward or sideways movement relative to the way a figure faces, m/s */
  offFacing: number
  /** sharpest change of speed, m/s² */
  accel: number
  /** fastest turn, rad/s */
  turn: number
  /** fastest movement of a figure relative to the men around him (within 6 m), m/s */
  shuffle: number
  /** figures whose travel reverses in this chapter */
  reversals: number
  /** figures seen growing or shrinking out of the ground */
  growing: number
  /** figures standing in the sea */
  sea: number
  /** figures standing inside a figure of another group */
  overlaps: number
  /** figures pressed closer than LIMITS.crowding to a man of their own group */
  crowded: number
  /** fallen men who move */
  dragged: number
  /** men whose place or pose is not a number, and so vanish */
  broken: number
}

export interface Audit { rows: AuditRow[]; failures: string[] }

const chapterAt = (time: number) => FILM_CHAPTERS.findLastIndex((c) => time >= c.time)

interface Frame { x: Float32Array; z: Float32Array; y: Float32Array; fx: Float32Array; fz: Float32Array; s: Float32Array; down: Float32Array; /** men whose place or pose is not a number: the GPU draws them as nothing */ broken: number }

/** `chapters`: the first and last chapter to audit (all of them by default), so the work can be shared out */
export function auditFilm(fps = 24, chapters: readonly [number, number] = [0, FILM_CHAPTERS.length - 1]): Audit {
  const begins = FILM_CHAPTERS[chapters[0]].time, ends = FILM_CHAPTERS[chapters[1] + 1]?.time ?? FILM_DURATION + 1
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const meshes = GROUPS.map((g) => armies.root.getObjectByName(g.id) as THREE.InstancedMesh)
  const read = (time: number): Frame[] => {
    armies.sampleFilm(time)
    return meshes.map((mesh) => {
      const n = mesh.geometry.getAttribute('motion').count, e = mesh.instanceMatrix.array
      const f: Frame = { x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n), fx: new Float32Array(n), fz: new Float32Array(n), s: new Float32Array(n), down: new Float32Array(n), broken: 0 }
      const battle = mesh.geometry.getAttribute('battle'), motion = mesh.geometry.getAttribute('motion')
      for (let i = 0; i < (mesh.count ? n : 0); i++) {
        const o = i * 16, s = Math.hypot(e[o + 8], e[o + 9], e[o + 10])
        f.x[i] = e[o + 12]; f.y[i] = e[o + 13]; f.z[i] = e[o + 14]; f.s[i] = s
        const flat = Math.hypot(e[o + 8], e[o + 10])
        if (flat > 0) { f.fx[i] = e[o + 8] / flat; f.fz[i] = e[o + 10] / flat }
        f.down[i] = battle.getY(i)
        if (!Number.isFinite(f.x[i] + f.y[i] + f.z[i] + s + flat + battle.getX(i) + battle.getY(i) + battle.getZ(i) + battle.getW(i) + motion.getX(i) + motion.getY(i) + motion.getZ(i))) f.broken++
      }
      return f
    })
  }
  const rows = new Map<string, AuditRow>()
  const row = (chapter: number, group: number) => {
    const key = `${chapter}:${group}`
    if (!rows.has(key)) rows.set(key, { chapter: FILM_CHAPTERS[chapter].id, group: GROUPS[group].id, speed: 0, offFacing: 0, accel: 0, turn: 0, shuffle: 0, reversals: 0, growing: 0, sea: 0, overlaps: 0, crowded: 0, dragged: 0, broken: 0 })
    return rows.get(key)!
  }

  // frame by frame: speed, facing, turning, growing, the sea, other groups underfoot
  const frames = Math.min(Math.round(FILM_DURATION * fps), Math.ceil(ends * fps) - 1)
  let previous: Frame[] | null = null
  let velocity: Float32Array[] | null = null
  for (let k = Math.round(begins * fps); k <= frames; k++) {
    const time = k / fps, chapter = chapterAt(time)
    const now = read(time)
    const cut = previous === null || chapterAt((k - 1) / fps) !== chapter
    const speeds = GROUPS.map((g) => new Float32Array(g.count * 2).fill(NaN))
    const grid = k % Math.round(fps / 2) === 0 ? new Map<number, number[]>() : null
    now.forEach((f, g) => {
      let growing = 0, sea = 0, visible = 0
      for (let i = 0; i < f.s.length; i++) {
        if (f.s[i] <= .001) continue
        visible++
        if (f.s[i] < .99) growing++
        if (f.y[i] < 0) sea++
        // the living fight over the fallen: only standing men need room of their own
        if (grid && !f.down[i]) {
          const cell = Math.floor(f.x[i]) * 65536 + Math.floor(f.z[i])
          const list = grid.get(cell) ?? []
          list.push(g, i)
          grid.set(cell, list)
        }
      }
      if (!visible) return
      const r = row(chapter, g)
      r.growing = Math.max(r.growing, growing)
      r.sea = Math.max(r.sea, sea)
      r.broken = Math.max(r.broken, f.broken)
      if (cut) return
      const p = previous![g], dt = 1 / fps, v = speeds[g], before = velocity?.[g]
      let dragged = 0
      for (let i = 0; i < f.s.length; i++) {
        if (f.s[i] < .99 || p.s[i] < .99) continue
        // a body lies still: it neither slides nor swings about nor gets up again
        if (f.down[i] > 0 || p.down[i] > 0) {
          const slid = Math.hypot(f.x[i] - p.x[i], f.z[i] - p.z[i]) > .002
          const swung = f.fx[i] * p.fx[i] + f.fz[i] * p.fz[i] < Math.cos(.01)
          if (p.down[i] > 0 && (slid || swung || f.down[i] < p.down[i] - 1e-4)) dragged++
          continue
        }
        const vx = (f.x[i] - p.x[i]) / dt, vz = (f.z[i] - p.z[i]) / dt
        v[i * 2] = vx; v[i * 2 + 1] = vz
        if (before && !Number.isNaN(before[i * 2])) r.accel = Math.max(r.accel, Math.hypot(vx - before[i * 2], vz - before[i * 2 + 1]) / dt)
        const forward = Math.max(0, vx * f.fx[i] + vz * f.fz[i])
        r.speed = Math.max(r.speed, Math.hypot(vx, vz))
        r.offFacing = Math.max(r.offFacing, Math.hypot(vx - forward * f.fx[i], vz - forward * f.fz[i]))
        const turn = Math.atan2(p.fx[i] * f.fz[i] - p.fz[i] * f.fx[i], p.fx[i] * f.fx[i] + p.fz[i] * f.fz[i])
        r.turn = Math.max(r.turn, Math.abs(turn) / dt)
      }
      r.dragged = Math.max(r.dragged, dragged)
    })
    if (grid) {
      const hits = new Map<number, number>(), crowds = new Map<number, number>()
      for (const [cell, list] of grid) {
        for (let a = 0; a < list.length; a += 2) {
          const g = list[a], f = now[g], i = list[a + 1]
          let hit = false, crowd = false
          for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
            const other = grid.get(cell + dx * 65536 + dz)
            if (!other) continue
            for (let b = 0; b < other.length; b += 2) {
              const o = now[other[b]], j = other[b + 1], d = Math.hypot(o.x[j] - f.x[i], o.z[j] - f.z[i])
              if (other[b] !== g) hit ||= d < .7
              else if (j !== i) crowd ||= d < LIMITS.crowding
            }
          }
          if (hit) hits.set(g, (hits.get(g) ?? 0) + 1)
          if (crowd) crowds.set(g, (crowds.get(g) ?? 0) + 1)
        }
      }
      for (const [g, n] of hits) { const r = row(chapter, g); r.overlaps = Math.max(r.overlaps, n) }
      for (const [g, n] of crowds) { const r = row(chapter, g); r.crowded = Math.max(r.crowded, n) }
    }
    previous = now
    velocity = cut ? null : speeds
  }

  // key by key: formations hold together, and travel doesn't turn back
  const seen = new Map<number, Frame[]>()
  const standing = (time: number) => { const known = seen.get(time) ?? read(time); seen.set(time, known); return known }
  GROUPS.forEach((def, g) => {
    const last = new Float32Array(def.count * 2)
    let chapterSeen = -1
    const keys = keysOf(UNIT_KEYS, def.id)
    for (let k = 0; k + 1 < keys.length; k++) {
      const a = keys[k], b = keys[k + 1], span = b.time - a.time, chapter = chapterAt(a.time)
      if (span < .01 || a.time < begins || a.time >= ends) continue
      if (chapter !== chapterSeen) { last.fill(0); chapterSeen = chapter }
      const from = a.units[def.id] ?? { kind: 'hidden' }, to = b.units[def.id] ?? { kind: 'hidden' }
      if (from.kind === 'hidden' || to.kind === 'hidden') continue
      const s = standing(a.time)[g], e = standing(b.time)[g], n = def.count
      const r = row(chapter, g)
      if (from.kind === to.kind && (to.kind === 'block' || to.kind === 'ring' || to.kind === 'scatter')) {
        // each man against the mean of the men within 6 m of him as the move begins
        const near = new Map<number, number[]>(), cell = (x: number, z: number) => Math.floor(x / 6) * 65536 + Math.floor(z / 6)
        // the fallen stay behind: they are no part of the formation
        for (let i = 0; i < n; i++) { if (e.down[i] > 0) continue; const c = cell(s.x[i], s.z[i]); near.set(c, [...(near.get(c) ?? []), i]) }
        for (let i = 0; i < n; i++) {
          if (e.down[i] > 0) continue
          let mx = 0, mz = 0, m = 0
          const c = cell(s.x[i], s.z[i])
          for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of near.get(c + dx * 65536 + dz) ?? []) {
            if (Math.hypot(s.x[j] - s.x[i], s.z[j] - s.z[i]) > 6) continue
            mx += e.x[j] - s.x[j]; mz += e.z[j] - s.z[j]; m++
          }
          r.shuffle = Math.max(r.shuffle, Math.hypot(e.x[i] - s.x[i] - mx / m, e.z[i] - s.z[i] - mz / m) / span)
        }
      }
      const feint = FEINTS.some((f) => f.chapter === FILM_CHAPTERS[chapter].id && f.group === def.id)
      let reversals = 0
      for (let i = 0; i < n; i++) {
        const dx = e.x[i] - s.x[i], dz = e.z[i] - s.z[i], d = Math.hypot(dx, dz)
        if (d < 1 || d / span < .25) continue
        const lx = last[i * 2], lz = last[i * 2 + 1]
        if (lx * dx + lz * dz < -.5 * d) reversals++
        last[i * 2] = dx / d; last[i * 2 + 1] = dz / d
      }
      if (!feint) r.reversals += reversals
    }
  })

  const ordered = [...rows.values()]
  const failures: string[] = []
  for (const r of ordered) {
    const name = `${r.chapter}: ${r.group}`
    if (r.speed > LIMITS.speed) failures.push(`${name} move at ${r.speed.toFixed(1)} m/s (limit ${LIMITS.speed})`)
    if (r.offFacing > LIMITS.offFacing) failures.push(`${name} move backwards or sideways at ${r.offFacing.toFixed(1)} m/s (limit ${LIMITS.offFacing})`)
    if (r.accel > LIMITS.accel) failures.push(`${name} change speed at ${r.accel.toFixed(1)} m/s² (limit ${LIMITS.accel})`)
    if (r.turn > LIMITS.turn) failures.push(`${name} turn at ${r.turn.toFixed(1)} rad/s (limit ${LIMITS.turn})`)
    if (r.shuffle > LIMITS.shuffle) failures.push(`${name} shuffle within their formation at ${r.shuffle.toFixed(1)} m/s (limit ${LIMITS.shuffle})`)
    if (r.reversals) failures.push(`${name}: ${r.reversals} figures turn back`)
    if (r.growing) failures.push(`${name}: ${r.growing} figures grow out of or sink into the ground`)
    if (r.sea) failures.push(`${name}: ${r.sea} figures stand in the sea`)
    if (r.overlaps) failures.push(`${name}: ${r.overlaps} figures stand inside another group`)
    if (r.dragged) failures.push(`${name}: ${r.dragged} fallen men are dragged, turned or raised`)
    if (r.broken) failures.push(`${name}: ${r.broken} figures have a place or pose that is not a number`)
    if (r.crowded) failures.push(`${name}: ${r.crowded} figures stand closer than ${LIMITS.crowding} m to a comrade`)
  }
  return { rows: ordered, failures }
}

export function formatAudit({ rows }: Audit) {
  const head = ['chapter', 'group', 'speed', 'off-facing', 'accel', 'turn', 'shuffle', 'reversals', 'growing', 'sea', 'overlaps', 'crowded', 'dragged', 'broken']
  const flag = (v: number, limit: number) => (v > limit ? '✗ ' : '  ') + v.toFixed(1)
  const lines = rows.map((r) => [r.chapter, r.group, flag(r.speed, LIMITS.speed), flag(r.offFacing, LIMITS.offFacing), flag(r.accel, LIMITS.accel), flag(r.turn, LIMITS.turn), flag(r.shuffle, LIMITS.shuffle),
    ...[r.reversals, r.growing, r.sea, r.overlaps, r.crowded, r.dragged, r.broken].map((v) => (v ? '✗ ' : '  ') + v)])
  const widths = head.map((h, c) => Math.max(h.length, ...lines.map((l) => l[c].length)))
  return [head, ...lines].map((l) => l.map((v, c) => v.padEnd(widths[c])).join('  ')).join('\n')
}
