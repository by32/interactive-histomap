/**
 * Writes the Thermopylae scene as data for Blender, from the very modules the
 * page runs: terrain, scenery builders, army layouts, the film clock, camera
 * and lighting. Blender never re-implements any of it.
 *
 *   node --experimental-strip-types --import ./scripts/thermopylae/ts-hook.mjs \
 *     scripts/thermopylae/export-scene.mts [--film a-b] [--height 720] [--fps 24] [--out dir]
 *
 * Coordinates stay in three.js space (x east, y up, z south; metres); the
 * Python side maps them to Blender's Z-up frame in one place.
 */
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { EXTENT, heightAt, shoreline, BEACH } from '../../src/thermopylae/terrain.ts'
import { GROUPS, STAGES, CAMERA_FOV, FIGURE_SCALE, STILL_SECONDS } from '../../src/thermopylae/script.ts'
import {
  buildTerrain,
  buildPath,
  buildSprings,
  buildModernFeatures,
  LIGHTS,
  cloudLight,
  filmLight,
  clonePreset,
  type LightPreset,
} from '../../src/thermopylae/scene.ts'
import { buildHearths, buildWall, campFires } from '../../src/thermopylae/props.ts'
import { trees, shrubs, stones, grassAlong } from '../../src/thermopylae/scatter.ts'
import type { Scatter } from '../../src/thermopylae/placer.ts'
import { MODELS, setsAt, setsOfStep, standing, support, type Piece } from '../../src/thermopylae/support.ts'
import { DYES, OWN_DYE } from '../../src/thermopylae/soldier.ts'
import { Armies } from '../../src/thermopylae/units.ts'
import { terrainFingerprint, stageFingerprint, filmFingerprint } from '../../src/thermopylae/fingerprint.ts'
import { UNIT_KEYS, LIGHT_KEYS, FILM_CHAPTERS } from '../../src/thermopylae/film.ts'
import { FilmCamera } from '../../src/thermopylae/film-camera.ts'
import { BattleEffects } from '../../src/thermopylae/battle.ts'
import { shadeTops, sunAt } from '../../src/thermopylae/mountain-shade.ts'
import { Air, puffSheet, PUFF_SHEET, PUFF_STRIDE, FLAME_STRIDE } from '../../src/thermopylae/effects.ts'
import { cloudMap, CLOUD_SIZE, CLOUD_DRIFT } from '../../src/thermopylae/clouds.ts'
import { GROUND_LAYERS, TILE_FADE, STEEP, WET, RUN, SHALLOWS, SPRING_HOLLOW } from '../../src/thermopylae/ground.ts'
import { FOLIAGE, STRAW } from '../../src/thermopylae/scenery.ts'
import { waveTile, WAVE_TILE } from '../../src/thermopylae/atmosphere.ts'
import { FILM_DURATION, interval, smoothstep } from '../../src/thermopylae/timeline.ts'

const args = process.argv.slice(2)
const arg = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const OUT = arg('out', '.cache/thermopylae/scene')!
const FPS = Number(arg('fps', '24'))
const STILL_T = STILL_SECONDS
/** how many rows of pixels the film and the stills are drawn in (film.py's --height, stills.py): how far apart torches must be to tell them apart */
const FILM_ROWS = Number(arg('height', '720')), STILL_ROWS = 810
const pixelOf = (rows: number) => 2 * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2)) / rows

mkdirSync(OUT, { recursive: true })
const write = (name: string, data: Float32Array | Uint32Array) => {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  // Node writes 2 GB at most in one go, and the armies of the whole film are more
  const file = openSync(join(OUT, name), 'w')
  for (let at = 0; at < bytes.length;) at += writeSync(file, bytes, at, Math.min(1 << 30, bytes.length - at))
  closeSync(file)
  return name
}
const hex = (c: THREE.Color) => '#' + c.getHexString()
const lin = (c: THREE.Color) => [c.r, c.g, c.b].map((v) => +v.toFixed(6))

/* ---------- generic meshes: world-space triangles with a flat colour ---------- */
interface MeshEntry {
  name: string
  pos: string
  idx?: string
  col?: string
  /** opacity by point, where a mesh fades at its edges */
  alpha?: string
  color: number[]
  opacity: number
  emissive?: number[]
}
function meshEntries(root: THREE.Object3D, prefix: string): MeshEntry[] {
  root.updateMatrixWorld(true)
  const out: MeshEntry[] = []
  let n = 0
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
    const name = `${prefix}-${n++}`
    const mat = mesh.material as THREE.MeshStandardMaterial
    const entry: MeshEntry = {
      name,
      pos: write(`${name}.pos.f32`, g.attributes.position.array as Float32Array),
      color: lin(mat.color ?? new THREE.Color(1, 1, 1)),
      opacity: mat.transparent ? mat.opacity : 1,
    }
    if (g.index) entry.idx = write(`${name}.idx.u32`, Uint32Array.from(g.index.array))
    const shade = g.attributes.color
    if (shade) {
      const points = Array.from({ length: shade.count }, (_, i) => i)
      entry.col = write(`${name}.col.f32`, Float32Array.from(points.flatMap((i) => [shade.getX(i), shade.getY(i), shade.getZ(i)])))
      if (shade.itemSize > 3) entry.alpha = write(`${name}.alpha.f32`, Float32Array.from(points, (i) => shade.getW(i)))
    }
    if (mat.emissive && mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0)
      entry.emissive = lin(mat.emissive.clone().multiplyScalar(mat.emissiveIntensity))
    out.push(entry)
  })
  return out
}

/* ---------- terrain: the live mesh, exactly ---------- */
function terrainEntry(modern: boolean) {
  const mesh = buildTerrain(modern)
  const g = mesh.geometry
  const pos = g.attributes.position.array as Float32Array
  // the grid is row-major in x; find the row length where z first changes
  let nx = 0
  while (pos[(nx + 1) * 3 + 2] === pos[2]) nx++
  const cols = nx + 1
  const rows = pos.length / 3 / cols
  const name = modern ? 'terrain-today' : 'terrain-480bc'
  return {
    name,
    cols,
    rows,
    pos: write(`${name}.pos.f32`, pos),
    col: write(`${name}.col.f32`, Float32Array.from(g.attributes.color.array)),
    uv: write(`${name}.uv.f32`, Float32Array.from(g.attributes.uv.array)),
    cover: write(`${name}.cover.f32`, Float32Array.from(g.attributes.cover.array)),
    // every so many corners' normals, for the self-test to hold Blender's against
    normals: { every: 101, data: write(`${name}.nor.f32`, Float32Array.from({ length: Math.ceil(pos.length / 303) * 3 }, (_, i) => g.attributes.normal.array[Math.floor(i / 3) * 303 + (i % 3)])) },
    fingerprint: terrainFingerprint(modern),
    idx: write(`${name}.idx.u32`, Uint32Array.from(g.index!.array)),
  }
}

/* ---------- instanced scenery: matrices ---------- */
/** a repeated model: its shape (three.js-local), where each copy stands and, if they differ, their colours */
function instances(mesh: THREE.InstancedMesh, name: string) {
  const g = mesh.geometry
  return {
    name,
    count: mesh.count,
    mat: write(`${name}.mat.f32`, mesh.instanceMatrix.array.slice(0, mesh.count * 16) as Float32Array),
    pos: write(`${name}.pos.f32`, Float32Array.from(g.attributes.position.array)),
    idx: g.index ? write(`${name}.idx.u32`, Uint32Array.from(g.index.array)) : undefined,
    col: g.attributes.color ? write(`${name}.col.f32`, Float32Array.from(g.attributes.color.array)) : undefined,
    tint: mesh.instanceColor ? write(`${name}.tint.f32`, Float32Array.from(mesh.instanceColor.array)) : undefined,
  }
}
/** where the film's camera and the walkthrough's steps look from */
const eyes: THREE.Vector3[] = STAGES.map((s) => new THREE.Vector3(s.camera.pos[0], heightAt(s.camera.pos[0], s.camera.pos[1]) + s.camera.pos[2], s.camera.pos[1]))
{
  const cam = new FilmCamera(), to = new THREE.Vector3()
  for (let t = 0; t < FILM_DURATION; t += 0.5) {
    const e = new THREE.Vector3()
    cam.sample(t, e, to)
    eyes.push(e)
  }
}
/** copies of the models in scenery.glb: matrices by model name, and which ever come within `detail` metres of an eye */
const scattered = (s: Scatter, tag: string, detail?: number) =>
  Object.entries(s).map(([model, mat]) => ({
    model,
    count: mat.length / 16,
    mat: write(`${tag}-${model}.mat.f32`, mat),
    near: detail === undefined ? undefined : write(`${tag}-${model}.near.u32`, Uint32Array.from({ length: mat.length / 16 }, (_, i) =>
      eyes.some((e) => (e.x - mat[i * 16 + 12]) ** 2 + (e.y - mat[i * 16 + 13]) ** 2 + (e.z - mat[i * 16 + 14]) ** 2 < detail * detail) ? 1 : 0)),
  }))

/** the camps' tents, wagons, beasts and boats (gear.glb): one entry for each model in each set, `near` as above */
const GEAR_DETAIL = 40
function gear() {
  const kinds = new Map<string, Piece[]>()
  for (const p of support().pieces) {
    const key = `${p.set}-${p.model}`
    kinds.set(key, [...(kinds.get(key) ?? []), p])
  }
  return [...kinds].map(([key, pieces]) => ({
    model: pieces[0].model,
    set: pieces[0].set,
    count: pieces.length,
    mat: write(`gear-${key}.mat.f32`, Float32Array.from(pieces.flatMap((p) => standing(p).elements))),
    tint: write(`gear-${key}.tint.f32`, Float32Array.from(pieces.flatMap((p) => p.tint))),
    near: write(`gear-${key}.near.u32`, Uint32Array.from(pieces, (p) => {
      const [side, back, front] = MODELS[p.model], far = Math.hypot(side, Math.max(back, front)) * p.scale * GEAR_DETAIL
      return eyes.some((e) => (e.x - p.x) ** 2 + (e.y - p.y) ** 2 + (e.z - p.z) ** 2 < far * far) ? 1 : 0
    })),
  }))
}

/* ---------- armies ---------- */
/** per figure: x, y, z, heading, scale, battle.xyzw, motion.xy, the stride phase
 * (the page's per-figure phase plus its stride clock) and the x and z of his
 * upward direction (0, 0 upright; the fallen lie along the slope), GROUPS order */
const ARMY_STRIDE = 14
const TOTAL_FIGURES = GROUPS.reduce((a, g) => a + g.count, 0)
function armyState(armies: Armies, out: Float32Array, offset = 0) {
  let o = offset
  const e = new THREE.Matrix4(), upright = new THREE.Quaternion(), up = new THREE.Vector3(), front = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0)
  for (const def of GROUPS) {
    const mesh = armies.root.getObjectByName(def.id) as THREE.InstancedMesh
    const battle = mesh.geometry.getAttribute('battle')
    const motion = mesh.geometry.getAttribute('motion')
    for (let i = 0; i < def.count; i++) {
      if (i < mesh.count) {
        e.fromArray(mesh.instanceMatrix.array, i * 16)
        const m = e.elements
        out[o] = m[12]
        out[o + 1] = m[13]
        out[o + 2] = m[14]
        // the matrix turns him by his heading, then leans him onto the slope
        up.setFromMatrixColumn(e, 1).normalize()
        front.setFromMatrixColumn(e, 2).applyQuaternion(upright.setFromUnitVectors(up, Y))
        out[o + 3] = Math.atan2(front.x, front.z)
        out[o + 4] = Math.hypot(m[0], m[1], m[2])
        out[o + 5] = battle.getX(i)
        out[o + 6] = battle.getY(i)
        out[o + 7] = battle.getZ(i)
        out[o + 8] = battle.getW(i)
        out[o + 9] = motion.getX(i)
        out[o + 10] = motion.getY(i)
        out[o + 11] = motion.getZ(i) + armies.strideClock.value
        out[o + 12] = Math.abs(up.x) + Math.abs(up.z) > 1e-6 ? up.x : 0
        out[o + 13] = Math.abs(up.x) + Math.abs(up.z) > 1e-6 ? up.z : 0
      } else out.fill(0, o, o + ARMY_STRIDE)
      o += ARMY_STRIDE
    }
  }
  return o
}

/* ---------- what hangs in the air, arrows and flames, for one moment ---------- */
interface AirState { puffs: Float32Array; flames: Float32Array; arrows: Float32Array }
/** each puff's own numbers, and how much of the sun the mountain leaves it */
const LIT_PUFF = PUFF_STRIDE + 1
let shadeFor = '', shadeOver: ReturnType<typeof shadeTops> = new Float32Array(0)
function airState(air: Air, effects: BattleEffects, sun: THREE.Vector3): AirState {
  const key = sun.toArray().map((v) => v.toFixed(4)).join()
  if (key !== shadeFor) { shadeOver = shadeTops(sun); shadeFor = key }
  const puffs = new Float32Array(air.puffCount * LIT_PUFF)
  for (let i = 0; i < air.puffCount; i++) {
    const row = air.puffs.subarray(i * PUFF_STRIDE, (i + 1) * PUFF_STRIDE)
    puffs.set(row, i * LIT_PUFF)
    puffs[i * LIT_PUFF + PUFF_STRIDE] = sunAt(shadeOver, row[0], row[1], row[2])
  }
  return {
    puffs,
    flames: air.flames.slice(0, air.flameCount * FLAME_STRIDE),
    arrows: (effects.arrows.instanceMatrix.array as Float32Array).slice(0, effects.arrows.count * 16),
  }
}
/** frames of varying length laid end to end, with where each begins */
class Reel {
  private parts: Float32Array[] = []
  private starts = [0]
  private stride: number
  constructor(stride: number) { this.stride = stride }
  add(part: Float32Array) {
    this.parts.push(part)
    this.starts.push(this.starts[this.starts.length - 1] + part.length / this.stride)
  }
  write(name: string) {
    const all = new Float32Array(this.starts[this.starts.length - 1] * this.stride)
    this.parts.forEach((p, i) => all.set(p, this.starts[i] * this.stride))
    return { data: write(`${name}.f32`, all), offsets: write(`${name}.off.u32`, Uint32Array.from(this.starts)), stride: this.stride }
  }
}

/* ---------- lighting as plain numbers ---------- */
const lightJson = (p: LightPreset) => ({
  sunDir: p.sunDir.toArray().map((v) => +v.toFixed(6)),
  sunColor: lin(p.sunColor),
  sunIntensity: p.sunIntensity,
  hemiSky: lin(p.hemiSky),
  hemiGround: lin(p.hemiGround),
  hemiIntensity: p.hemiIntensity,
  skyTop: lin(p.skyTop),
  skyBottom: lin(p.skyBottom),
  fog: lin(p.fog),
  fogNear: p.fogNear,
  fogFar: p.fogFar,
  fires: p.fires,
  clouds: cloudLight(p),
})

const resolve = ([x, z, up]: [number, number, number]) => [x, heightAt(x, z) + up, z]

/* ---------- camera probes: where known points land on screen, per three.js ---------- */
function probes(pos: number[], target: number[], aspect: number) {
  const cam = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, 2, 50000)
  cam.position.fromArray(pos)
  cam.lookAt(new THREE.Vector3().fromArray(target))
  cam.updateMatrixWorld()
  const pts: { world: number[]; ndc: number[] }[] = []
  const t = new THREE.Vector3().fromArray(target)
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
  const d = cam.position.distanceTo(t)
  for (const [a, b] of [[0, 0], [0.25, 0.1], [-0.3, -0.15], [0.1, 0.25]]) {
    const w = t.clone().addScaledVector(right, a * d).addScaledVector(up, b * d)
    const n = w.clone().project(cam)
    pts.push({ world: w.toArray(), ndc: [n.x, n.y] })
  }
  return pts
}

/* ---------- run ---------- */
const scene: Record<string, unknown> = {
  version: 1,
  note: 'three.js coordinates: x east, y up, z south, metres. heading rotates about +y; 0 faces +z.',
  extent: EXTENT,
  beach: BEACH,
  camera: { fovV: CAMERA_FOV, near: 2, far: 50000 },
  figureScale: FIGURE_SCALE,
  stillSeconds: STILL_T,
  dyes: DYES.map((d) => lin(new THREE.Color(d))), ownDye: OWN_DYE,
  groups: GROUPS.map((g) => ({ id: g.id, side: g.side, count: g.count, color: lin(new THREE.Color(g.color)), hex: hex(new THREE.Color(g.color)) })),
  armyStride: ARMY_STRIDE,
  figures: TOTAL_FIGURES,
  lights: Object.fromEntries(Object.entries(LIGHTS).map(([k, v]) => [k, lightJson(v)])),
}

scene.terrain = { ancient: terrainEntry(false), modern: terrainEntry(true) }

// Around the modelled extent, a ring of the same terrain for wide renders: the
// page's own buildTerrain (heights and palette) run over a larger area at about
// 30 m resolution. Under the detailed extent it takes the lowest ground within
// 60 m (more than a cell's diagonal), so it stays beneath the detailed mesh even
// at the concave cliff foot; outside it is the ground.
const RING = { xMin: -12000, xMax: 12000, zMin: -11000, zMax: 10000 }
function ring() {
  const saved = { ...EXTENT }
  Object.assign(EXTENT, RING)
  const mesh = buildTerrain(false)
  Object.assign(EXTENT, saved)
  const g = mesh.geometry
  const pos = Float32Array.from(g.attributes.position.array)
  // The ring's nearest grid lines are drawn onto the edges of the detailed
  // ground, so the two meet along a line; within it the ring sinks out of sight.
  const lines = (axis: 0 | 2) => [...new Set(pos.filter((_, i) => i % 3 === axis))]
  for (const [axis, edges] of [[0, [EXTENT.xMin, EXTENT.xMax]], [2, [EXTENT.zMin, EXTENT.zMax]]] as const) for (const edge of edges) {
    const from = lines(axis).reduce((a, b) => (Math.abs(b - edge) < Math.abs(a - edge) ? b : a))
    for (let i = 0; i < pos.length; i += 3) if (pos[i + axis] === from) {
      pos[i + axis] = Math.fround(edge)
      pos[i + 1] = heightAt(pos[i], pos[i + 2])
    }
  }
  seam(pos)
  const inside = (x: number, z: number) => Math.min(x - EXTENT.xMin, EXTENT.xMax - x, z - EXTENT.zMin, EXTENT.zMax - z) > 1
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]
    const z = pos[i + 2]
    if (!inside(x, z)) continue
    let h = Infinity
    for (let dx = -60; dx <= 60; dx += 15) for (let dz = -60; dz <= 60; dz += 15) h = Math.min(h, heightAt(x + dx, z + dz))
    pos[i + 1] = h - 3
  }
  return {
    pos: write('ring.pos.f32', pos),
    col: write('ring.col.f32', Float32Array.from(g.attributes.color.array)),
    cover: write('ring.cover.f32', Float32Array.from(g.attributes.cover.array)),
    idx: write('ring.idx.u32', Uint32Array.from(g.index!.array)),
  }
}
/** Eases the rim of the detailed ground onto the ring's coarser surface, so the two meet without a step for a low sun to catch. */
function seam(ring: Float32Array) {
  const xs = [...new Set(ring.filter((_, i) => i % 3 === 0))].sort((a, b) => a - b), zs = [...new Set(ring.filter((_, i) => i % 3 === 2))].sort((a, b) => a - b)
  const widest = (list: number[]) => list.reduce((m, v, i) => i ? Math.max(m, v - list[i - 1]) : m, 0)
  const size = Math.max(widest(xs), widest(zs)), reach = Math.max(80, size * 2.2)
  const y = new Map<number, number>()
  const cell = (list: number[], v: number) => { let lo = 0, hi = list.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (list[m] <= v) lo = m; else hi = m } return lo }
  for (let i = 0; i < ring.length; i += 3) y.set(cell(xs, ring[i]) * 100000 + cell(zs, ring[i + 2]) + (ring[i] === xs[xs.length - 1] ? 100000 : 0) + (ring[i + 2] === zs[zs.length - 1] ? 1 : 0), ring[i + 1])
  for (const entry of Object.values(scene.terrain as Record<string, { pos: string }>)) {
    const file = readFileSync(join(OUT, entry.pos))
    const p = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
    for (let i = 0; i < p.length; i += 3) {
      const [px, pz] = [p[i], p[i + 2]]
      const rim = Math.min(px - EXTENT.xMin, EXTENT.xMax - px, pz - EXTENT.zMin, EXTENT.zMax - pz)
      if (rim > reach || p[i + 1] < 6) continue
      const a = cell(xs, px), b = cell(zs, pz), u = (px - xs[a]) / (xs[a + 1] - xs[a]), v = (pz - zs[b]) / (zs[b + 1] - zs[b])
      const at = (da: number, db: number) => y.get((a + da) * 100000 + b + db)!
      const coarse = (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
      const k = Math.max(0, 1 - rim / reach)
      p[i + 1] += (coarse - p[i + 1]) * k * k * (3 - 2 * k)
    }
    write(entry.pos, p)
  }
}
scene.ring = ring()

// Beyond the ring, a coarse skirt out to the horizon; under the ring it drops away.
function skirt() {
  const step = 200
  const [x0, x1, z0, z1] = [-30000, 30000, -30000, 30000]
  const cols = (x1 - x0) / step + 1
  const rows = (z1 - z0) / step + 1
  const pos = new Float32Array(cols * rows * 3)
  const underRing = (x: number, z: number) => x > RING.xMin + 400 && x < RING.xMax - 400 && z > RING.zMin + 400 && z < RING.zMax - 400
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = x0 + i * step
      const z = z0 + j * step
      pos.set([x, underRing(x, z) ? -500 : heightAt(x, z) - 2, z], (j * cols + i) * 3)
    }
  const idx = new Uint32Array((cols - 1) * (rows - 1) * 6)
  let k = 0
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i
      idx.set([a, a + cols, a + 1, a + 1, a + cols, a + cols + 1], k)
      k += 6
    }
  return { cols, rows, pos: write('skirt.pos.f32', pos), idx: write('skirt.idx.u32', idx) }
}
scene.skirt = skirt()

// the scans' scale and the maps the page draws itself, so Blender draws the same
const sheet = puffSheet(), clouds = cloudMap()
scene.look = {
  ground: GROUND_LAYERS, tileFade: TILE_FADE, steep: STEEP, wet: WET, run: RUN, shallows: SHALLOWS, springHollow: SPRING_HOLLOW,
  puffs: { size: PUFF_SHEET, data: write('puffs.f32', Float32Array.from(sheet, (v) => v / 255)) },
  foliage: FOLIAGE, straw: STRAW,
  waves: { size: WAVE_TILE, data: write('waves.f32', Float32Array.from(waveTile(), (v) => v / 255)) },
  clouds: { width: CLOUD_SIZE[0], height: CLOUD_SIZE[1], drift: CLOUD_DRIFT, data: write('clouds.f32', Float32Array.from(clouds, (v) => v / 255)) },
}
// where the shore runs, every 3 m
scene.coast = { x0: -12000, step: 3, z: write('coast.f32', Float32Array.from({ length: 8001 }, (_, i) => shoreline(-12000 + i * 3))) }
const effects = new BattleEffects()
{
  const g = effects.arrows.geometry
  scene.arrow = { pos: write('arrow.pos.f32', Float32Array.from(g.attributes.position.array)), col: write('arrow.col.f32', Float32Array.from(g.attributes.color.array)) }
}

const fires = campFires()
scene.scenery = {
  scatter: [...scattered(trees(), 'trees', 260), ...scattered(shrubs(), 'shrubs', 190), ...scattered(stones(), 'stones', 60)],
  gear: gear(),
  hearths: instances(buildHearths(), 'hearths'),
  wall: meshEntries(buildWall(), 'wall'),
  path: meshEntries(buildPath(), 'path'),
  springs: meshEntries(buildSprings(), 'springs'),
  modern: meshEntries(buildModernFeatures(), 'modern'),
}

// stills: each stage's settled army, as the page shows it STILL_T seconds after arriving
const armies = new Armies()
const air = new Air(armies, fires)
const eye = new THREE.Vector3(), target3 = new THREE.Vector3()
/** tufts of grass near enough to a lens to show, and no further */
const GRASS_REACH = 95
const tufts = (points: [number, number][], tag: string) => scattered(grassAlong(points, GRASS_REACH), tag)
/** the ground in view: the foot of the eye, and the way to what it looks at */
const inView = (e: THREE.Vector3, to: THREE.Vector3): [number, number][] => {
  const k = Math.min(1, 55 / Math.max(1, Math.hypot(to.x - e.x, to.z - e.z)))
  return e.y - Math.max(0, heightAt(e.x, e.z)) > 130 ? [] : [[e.x + (to.x - e.x) * k, e.z + (to.z - e.z) * k]]
}
scene.stages = STAGES.map((stage, i) => {
  armies.setStage(stage.units, true, stage.moment ?? null)
  armies.update(STILL_T)
  eye.fromArray(resolve(stage.camera.pos)); target3.fromArray(resolve(stage.camera.target))
  effects.sample((stage.moment ?? 0) + STILL_T, stage.moment !== undefined, eye)
  air.sample({ time: STILL_T, film: false, scene: stage.id, eye, target: target3, fires: LIGHTS[stage.light].fires, pixel: pixelOf(STILL_ROWS) })
  const { puffs, flames, arrows } = airState(air, effects, LIGHTS[stage.light].sunDir)
  const state = new Float32Array(TOTAL_FIGURES * ARMY_STRIDE)
  armyState(armies, state)
  const id = `${String(i + 1).padStart(2, '0')}-${stage.id}`
  const pos = resolve(stage.camera.pos)
  const target = resolve(stage.camera.target)
  return {
    id,
    stage: stage.id,
    title: stage.title,
    fingerprint: stageFingerprint(stage),
    light: stage.light,
    path: Boolean(stage.path),
    sets: setsOfStep(stage.id),
    camera: { pos, target },
    marchTime: STILL_T,
    armies: write(`stage-${id}.army.f32`, state),
    puffs: write(`stage-${id}.puff.f32`, puffs),
    flames: write(`stage-${id}.flame.f32`, flames),
    arrows: write(`stage-${id}.arrow.f32`, arrows),
    grass: tufts(inView(eye, target3), `stage-${id}-grass`),
    probes: probes(pos, target, 2560 / 1080),
  }
})

// the film: the page's own seekable clock, camera, lighting and battle effects
const frames = Math.round(FILM_DURATION * FPS)
scene.film = {
  fps: FPS,
  frames,
  duration: FILM_DURATION,
  fingerprint: filmFingerprint(),
  chapters: FILM_CHAPTERS.map((c) => ({ id: c.id, time: c.time, frame: Math.round(c.time * FPS), label: c.label, title: c.title })),
}
const range = arg('film')
if (range) {
  const [a, b] = range.split('-').map(Number)
  const first = Math.max(0, a)
  const last = Math.min(frames - 1, b)
  const count = last - first + 1
  armies.prepareFilm(UNIT_KEYS)
  const cam = new FilmCamera()
  const lightNow = clonePreset(LIGHTS.day)
  const army = new Float32Array(count * TOTAL_FIGURES * ARMY_STRIDE)
  const cams = new Float32Array(count * 6)
  const reels = { puffs: new Reel(LIT_PUFF), flames: new Reel(FLAME_STRIDE), arrows: new Reel(16) }
  const perFrame: unknown[] = []
  // the grass of each chapter the range touches: the same tufts whichever shard renders it
  const grass = FILM_CHAPTERS.flatMap((c, i) => {
    const end = FILM_CHAPTERS[i + 1]?.time ?? FILM_DURATION
    if (end * FPS <= first || c.time * FPS > last) return []
    const points: [number, number][] = []
    for (let t = c.time; t < end; t += 0.5) {
      cam.sample(t, eye, target3)
      points.push(...inView(eye, target3))
    }
    return [{ first: Math.round(c.time * FPS), last: Math.round(end * FPS) - 1, scatter: tufts(points, `film-grass-${c.id}`) }]
  })
  for (let f = first; f <= last; f++) {
    const k = f - first
    const t = f / FPS
    armies.sampleFilm(t)
    cam.sample(t, eye, target3)
    effects.sample(t, true, eye)
    cams.set([...eye.toArray(), ...target3.toArray()], k * 6)
    armyState(armies, army, k * TOTAL_FIGURES * ARMY_STRIDE)
    const light = interval(LIGHT_KEYS, t)
    filmLight(t, lightNow)
    air.sample({ time: t, film: true, scene: '', eye, target: target3, fires: lightNow.fires, pixel: pixelOf(FILM_ROWS) })
    const state = airState(air, effects, lightNow.sunDir)
    reels.puffs.add(state.puffs); reels.flames.add(state.flames); reels.arrows.add(state.arrows)
    perFrame.push({
      frame: f,
      time: +t.toFixed(4),
      light: lightJson(lightNow),
      sets: setsAt(t),
      from: light.from.light,
      to: light.to.light,
      blend: +smoothstep(light.progress).toFixed(5),
    })
  }
  const tag = `film-${first}-${last}`
  scene.filmRange = {
    first,
    last,
    height: FILM_ROWS,
    camera: write(`${tag}.cam.f32`, cams),
    armies: write(`${tag}.army.f32`, army),
    puffs: reels.puffs.write(`${tag}.puff`),
    flames: reels.flames.write(`${tag}.flame`),
    arrows: reels.arrows.write(`${tag}.arrow`),
    grass,
    frames: perFrame,
  }
}

writeFileSync(join(OUT, 'scene.json'), JSON.stringify(scene, null, 1))
console.log(`scene written to ${OUT}: ${STAGES.length} stages, ${TOTAL_FIGURES} figures${range ? `, film frames ${range}` : ''}`)
