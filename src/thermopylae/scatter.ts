import * as THREE from 'three'
import { EXTENT, heightAt, drawnHeight, slopeAt, shoreline, cliffFoot, stripZ, fbm, smooth, KOLONOS } from './terrain'
import { coverAt } from './ground'
import { FilmCamera } from './film-camera'
import { FILM_DURATION } from './timeline'
import { anopaea } from './units'
import { atOnce } from './device'

/**
 * Where every tree, shrub, stone and tuft of grass stands. Pure data from fixed
 * seeds: the page draws it and the exporter hands the same matrices to Blender.
 */
export const mulberry = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** model name in scenery.glb -> column-major instance matrices */
export type Scatter = Record<string, Float32Array>

const UP = new THREE.Vector3(0, 1, 0)
class Placer {
  private lists = new Map<string, number[]>()
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private tilt = new THREE.Quaternion()
  private p = new THREE.Vector3()
  private s = new THREE.Vector3()
  private axis = new THREE.Vector3()
  put(kind: string, x: number, y: number, z: number, turn: number, sx: number, sy = sx, sz = sx, lean = 0, leanTo = 0) {
    this.q.setFromAxisAngle(UP, turn)
    if (lean) this.q.premultiply(this.tilt.setFromAxisAngle(this.axis.set(Math.cos(leanTo), 0, Math.sin(leanTo)), lean))
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sy, sz))
    const list = this.lists.get(kind) ?? []
    list.push(...this.m.elements)
    this.lists.set(kind, list)
  }
  done(): Scatter {
    return Object.fromEntries([...this.lists].map(([k, v]) => [k, new Float32Array(v)]))
  }
}

/** The film camera's way through the air, so no tree is planted in front of the lens. */
function sightlines() {
  const camera = new FilmCamera()
  const eye = new THREE.Vector3(), target = new THREE.Vector3()
  const lines: number[] = []
  for (let t = 0; t <= FILM_DURATION; t += 0.5) {
    camera.sample(t, eye, target)
    lines.push(eye.x, eye.y, eye.z, target.x, target.y, target.z)
  }
  return lines
}
/** whether something `tall` metres high at (x, y, z) would stand in a shot */
function inShot(lines: number[], x: number, y: number, z: number, tall: number) {
  for (let i = 0; i < lines.length; i += 6) {
    const dx = lines[i + 3] - lines[i], dz = lines[i + 5] - lines[i + 2]
    const len2 = dx * dx + dz * dz
    const t = Math.max(0, Math.min(1, ((x - lines[i]) * dx + (z - lines[i + 2]) * dz) / len2))
    const reach = 5 + 9 * (1 - t)
    const ox = x - lines[i] - dx * t, oz = z - lines[i + 2] - dz * t
    if (ox * ox + oz * oz > reach * reach) continue
    if (y + tall > lines[i + 1] + (lines[i + 4] - lines[i + 1]) * t - 2.5) return true
  }
  return false
}

/** whether something would grow within `clear` metres of the track over the mountain, where the column marches */
function onPath(x: number, z: number, clear: number) {
  if (!trackside) {
    trackside = new Set()
    for (const p of anopaea.points) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) trackside.add(cellOf(p.x + i * CELL, p.z + j * CELL))
  }
  // the track's points lie 4 m apart
  return trackside.has(cellOf(x, z)) && anopaea.points.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (clear + 2) ** 2)
}
const CELL = 8
const cellOf = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)
let trackside: Set<number> | null = null

/** the oak wood on the mountain and the scattered trees below it */
export const trees = () => atOnce(plantTrees())
export function* plantTrees(): Generator<void, Scatter> {
  const rnd = mulberry(4242)
  const out = new Placer()
  const lines = sightlines()
  const plant = (x: number, z: number, size: number) => {
    const wide = size * (0.9 + rnd() * 0.3)
    // the scans stand about five metres tall
    const kind = rnd() < 0.55 ? 'tree1' : 'tree2', turn = rnd() * Math.PI * 2, tall = size * (0.85 + rnd() * 0.35)
    if (!onPath(x, z, 6)) out.put(kind, x, drawnHeight(x, z) - 0.25 * size, z, turn, wide, tall, wide)
  }
  let placed = 0
  for (let k = 0; k < 126000 && placed < 4400; k++) {
    if (k % 400 === 0) yield
    const x = EXTENT.xMin + rnd() * (EXTENT.xMax - EXTENT.xMin)
    const z = -400 + rnd() * (EXTENT.zMax + 400)
    const y = heightAt(x, z)
    if (y < 90 || y > 1050) continue
    if (slopeAt(x, z, 12) > 0.8) continue
    // densest along the Anopaea (Herodotus' oak forest), in stands elsewhere
    const nearPath = Math.abs(z - 1350) < 260 ? 1 : 0.35
    if (rnd() > nearPath * smooth(0.25, 0.75, fbm(x * 0.004, z * 0.004, 2)) * 1.25) continue
    if (inShot(lines, x, y, z, 11)) continue
    plant(x, z, 1.35 + rnd() * 1.0)
    placed++
  }
  // wild olive and oak at the foot of the slope, never out where men stand
  for (let k = 0; k < 3400; k++) {
    if (k % 400 === 0) yield
    const x = -2700 + rnd() * 5300
    const z = cliffFoot(x) + 6 + rnd() ** 1.6 * 260
    const y = heightAt(x, z)
    if (y > 110 || slopeAt(x, z, 6) > 0.62) continue
    if (rnd() > 0.3 + 0.7 * smooth(0.4, 0.65, fbm(x * 0.009, z * 0.009 + 5, 2))) continue
    if (inShot(lines, x, y, z, 7)) continue
    plant(x, z, 0.7 + rnd() * 0.75)
  }
  return out.done()
}

/** maquis on the slopes and at the edges of the strip */
export const shrubs = () => atOnce(plantShrubs())
export function* plantShrubs(): Generator<void, Scatter> {
  const rnd = mulberry(733)
  const out = new Placer()
  const lines = sightlines()
  let placed = 0
  for (let k = 0; k < 60000 && placed < 11000; k++) {
    if (k % 400 === 0) yield
    const x = -2900 + rnd() * 5700
    const d = -9 + rnd() ** 1.7 * 520
    const z = cliffFoot(x) + d
    const y = heightAt(x, z)
    if (y < 1.6) continue
    const slope = slopeAt(x, z, 4)
    if (slope > 1.25) continue
    if (rnd() > smooth(0.3, 0.62, fbm(x * 0.016, z * 0.016 + 11, 2)) + 0.12) continue
    const size = (0.7 + rnd() ** 2 * 2.1) * (d < 4 ? 0.55 : 1)
    if (inShot(lines, x, y, z, size * 1.1)) continue
    const turn = rnd() * Math.PI * 2, tall = size * (0.65 + rnd() * 0.45)
    if (!onPath(x, z, 3)) out.put('shrub', x, drawnHeight(x, z) - 0.12 * size, z, turn, size, tall, size)
    placed++
  }
  return out.done()
}

const ROCKS = 5
/** Stones on the strip, shingle at the waterline and talus under the crags.
 * Where men stand and march they are small enough to step over. */
export const stones = () => atOnce(plantStones())
export function* plantStones(): Generator<void, Scatter> {
  const rnd = mulberry(115)
  const out = new Placer()
  const drop = (x: number, z: number, size: number) => {
    // on a slope it sits deeper, or its lower side stands clear of the ground
    const y = drawnHeight(x, z) - size * 0.45 * Math.min(1, slopeAt(x, z, 3))
    out.put(`rock${1 + Math.floor(rnd() * ROCKS)}`, x, y - size * (0.1 + rnd() * 0.12), z, rnd() * Math.PI * 2,
      size, size * (0.75 + rnd() * 0.5), size * (0.75 + rnd() * 0.5), rnd() * 0.35, rnd() * Math.PI * 2)
  }
  for (let k = 0; k < 9000; k++) {
    const x = rnd() < 0.45 ? -480 + rnd() * 980 : -2700 + rnd() * 5300
    const lo = shoreline(x) - 2, hi = cliffFoot(x)
    drop(x, lo + rnd() * (hi - lo), 0.1 + rnd() ** 3 * 0.34)
  }
  for (let k = 0; k < 2600; k++) {
    // boulders along the water, clear of the line of march
    const x = rnd() < 0.4 ? -480 + rnd() * 980 : -2700 + rnd() * 5300
    drop(x, shoreline(x) - 3 + rnd() ** 2 * 4, 0.25 + rnd() ** 3 * 1.5)
  }
  for (let k = 0; k < 5200; k++) {
    if (k % 400 === 0) yield
    const x = rnd() < 0.45 ? -480 + rnd() * 980 : -2700 + rnd() * 5300
    const d = -1.5 + rnd() ** 1.8 * 120
    drop(x, cliffFoot(x) + d, (0.3 + rnd() ** 4 * 3.4) * (d < 3 ? 0.6 : 1))
  }
  return out.done()
}

/* ---------- grass: far too much to draw at once, so it is planted by the tile ---------- */
export const GRASS_TILE = 12
/** the tiles that reach within `radius` metres of (x, z), nearest first */
export function grassTiles(x: number, z: number, radius: number): [number, number][] {
  const lo = [Math.floor((x - radius) / GRASS_TILE), Math.floor((z - radius) / GRASS_TILE)]
  const hi = [Math.floor((x + radius) / GRASS_TILE), Math.floor((z + radius) / GRASS_TILE)]
  const tiles: [number, number, number][] = []
  for (let tx = lo[0]; tx <= hi[0]; tx++) for (let tz = lo[1]; tz <= hi[1]; tz++) {
    const away = Math.hypot((tx + 0.5) * GRASS_TILE - x, (tz + 0.5) * GRASS_TILE - z)
    if (away <= radius + GRASS_TILE) tiles.push([tx, tz, away])
  }
  return tiles.sort((a, b) => a[2] - b[2]).map(([tx, tz]) => [tx, tz])
}
/** one tile's tufts, the same ones every time */
export function grassOf(tx: number, tz: number): Float32Array {
  const out = new Placer()
  plantTile(out, tx, tz)
  return out.done().grass1 ?? new Float32Array()
}

const cover = { rock: 0, dirt: 0 }
function plantTile(out: Placer, tx: number, tz: number) {
  const rnd = mulberry(Math.imul(tx, 73856093) ^ Math.imul(tz, 19349663))
  for (let k = 0; k < 90; k++) {
    const x = (tx + rnd()) * GRASS_TILE, z = (tz + rnd()) * GRASS_TILE
    const pick = rnd(), turn = rnd() * Math.PI * 2, size = rnd(), kind = rnd()
    // clumped, thinning out into earth and rock; the cheap tests first
    const clump = smooth(0.3, 0.6, fbm(x * 0.13, z * 0.13, 2))
    if (pick > clump) continue
    const y = drawnHeight(x, z)
    if (y < 1.7 || y > 700) continue
    coverAt(x, z, y, slopeAt(x, z, 3), cover)
    if (pick > (1 - 0.9 * cover.dirt) * (1 - cover.rock) * clump) continue
    // the men are drawn larger than life, and the grass with them
    const s = 0.8 + size * size * 0.95
    out.put('grass1', x, y - 0.03, z, turn, s, s * (0.75 + kind * 0.5), s)
  }
}

/** every tuft a stretch of the film can see close by, for Blender */
export function grassAlong(points: [number, number][], radius: number): Scatter {
  const out = new Placer()
  const seen = new Set<string>()
  for (const [x, z] of points) {
    const r = Math.ceil(radius / GRASS_TILE)
    const cx = Math.floor(x / GRASS_TILE), cz = Math.floor(z / GRASS_TILE)
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.hypot(dx, dz) * GRASS_TILE > radius) continue
      const id = `${cx + dx},${cz + dz}`
      if (seen.has(id)) continue
      seen.add(id)
      plantTile(out, cx + dx, cz + dz)
    }
  }
  return out.done()
}

/** Tents of the two camps, with the fires between them. The last value is each
 * tent's shade, so no two rows match. */
export function camps() {
  const rnd = mulberry(99)
  const out = new Placer()
  const fires: number[] = []
  const spots: [number, number, number, number, number][] = [
    // cx, cz, rx, rz, count
    [-2950, -450, 620, 520, 720],
    [-2450, -900, 230, 220, 90],
    [-3000, -1300, 260, 200, 90],
    [640, -150, 280, 70, 48],
  ]
  for (const [cx, cz, rx, rz, n] of spots) {
    const stood: number[] = []
    for (let k = 0; k < n; k++) {
      let x = cx, z = cz
      for (let t = 0; t < 30; t++) {
        const a = rnd() * Math.PI * 2
        const r = Math.sqrt(rnd())
        x = cx + Math.cos(a) * r * rx
        z = cz + Math.sin(a) * r * rz
        if (heightAt(x, z) < 1.7 || slopeAt(x, z, 4) > 0.3) continue
        // guy ropes need room, and the road and the mound stay clear
        if (cx > 0 && (Math.abs(z - stripZ(x, 0.5)) < 16 || Math.hypot(x - KOLONOS.x, z - KOLONOS.z) < 95)) continue
        let clear = true
        for (let j = 0; j < stood.length && clear; j += 2) clear = Math.hypot(stood[j] - x, stood[j + 1] - z) > 8.5
        if (clear) break
      }
      stood.push(x, z)
      const turn = Math.round(rnd() * 4) * Math.PI / 4 + (rnd() - 0.5) * 0.5
      const s = 0.85 + rnd() * 0.45
      out.put('tent', x, drawnHeight(x, z), z, turn, s, s * (0.9 + rnd() * 0.2), s * (0.9 + rnd() * 0.5))
      if (k % 3 === 0) fires.push(x + Math.sin(turn) * 6.5, drawnHeight(x + Math.sin(turn) * 6.5, z + Math.cos(turn) * 6.5), z + Math.cos(turn) * 6.5)
    }
  }
  return { tents: out.done().tent, fires: new Float32Array(fires) }
}
