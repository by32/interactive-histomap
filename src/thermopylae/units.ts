import * as THREE from 'three'
import { soldierGeometry, soldierMaterial, soldierDepthMaterial, FIGURE_SIZE, STRIDE } from './soldier'
import { battlePose, standsAt, hash } from './battle'
import { heightAt, drawnHeight, stripZ, clampToStrip, shoreline, cliffFoot, slopeAt, fbm, smooth, ANOPAEA_XZ, BEACH, modernHeightAt } from './terrain'
import { GROUPS, type GroupDef, type Placement } from './script'
import { interval } from './timeline'
import { keptClear, occupied, support } from './support'
import type { UnitKeyframe } from './film'

/** the ground's upward direction at a point */
function groundUp(x: number, z: number, out: THREE.Vector3) {
  const e = 1.2
  return out.set(drawnHeight(x - e, z) - drawnHeight(x + e, z), 2 * e, drawnHeight(x, z - e) - drawnHeight(x, z + e)).normalize()
}

/* ---------- deterministic randomness ---------- */
const mulberry = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/* ---------- the Anopaea as an arc-length polyline ---------- */
const PATH_SAMPLES = 1500
export const anopaea = (() => {
  const pts = ANOPAEA_XZ.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 1.5, z))
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5)
  const spaced = curve.getSpacedPoints(PATH_SAMPLES)
  for (const p of spaced) p.y = drawnHeight(p.x, p.z) + 1.2
  // the direction of travel at each point, so it turns smoothly between them
  const tangents = spaced.map((_, i) => new THREE.Vector3().subVectors(spaced[Math.min(i + 1, PATH_SAMPLES)], spaced[Math.max(i - 1, 0)]).setY(0).normalize())
  const walked = [0]
  for (let i = 1; i <= PATH_SAMPLES; i++) walked.push(walked[i - 1] + Math.hypot(spaced[i].x - spaced[i - 1].x, spaced[i].z - spaced[i - 1].z))
  return { curve, points: spaced, tangents, walked }
})()

/** point and forward direction at fraction t of the path */
export function pathAt(t: number, out: THREE.Vector3, dir?: THREE.Vector3) {
  // fractions of the distance walked on the ground, measured over the ground as seen from above, so the march keeps a steady pace over rough ground
  const { points, walked } = anopaea
  const d = Math.min(Math.max(t, 0), 1) * walked[PATH_SAMPLES]
  let lo = 0, hi = PATH_SAMPLES - 1
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (walked[mid] <= d) lo = mid; else hi = mid - 1 }
  const i = lo, a = points[i], b = points[i + 1]
  const u = Math.min(1, (d - walked[i]) / Math.max(1e-6, walked[i + 1] - walked[i]))
  out.lerpVectors(a, b, u)
  if (dir) dir.lerpVectors(anopaea.tangents[i], anopaea.tangents[i + 1], u).normalize()
}

/* ---------- per-figure target layouts ---------- */
interface Layout {
  /** x, y, z, heading per figure */
  data: Float32Array
  visible: boolean
  /** how far grown its figures are, 0 to 1, where a move was cut short as they came or went */
  size?: number
  /** path fractions per figure for marching columns */
  t?: Float32Array
  march?: number
  abreast?: number
  coastal?: Extract<Placement, { kind: 'coastal-column' }>
  onStrip?: boolean
}

const tmpV = new THREE.Vector3()
const tmpD = new THREE.Vector3()
const tmpPose = new THREE.Vector4()

/** where each group stands in each placement it has been given; but for a column on the march, whose men walk on from there */
const layouts = new Map<string, Layout>()
function layoutFor(group: GroupDef, p: Placement, seed: number): Layout {
  const key = `${group.id} ${seed} ${JSON.stringify(p)}`
  const known = layouts.get(key)
  if (known) return known
  const layout = lay(group, p, seed)
  if (!layout.march) layouts.set(key, layout)
  return layout
}
function lay(group: GroupDef, p: Placement, seed: number): Layout {
  const n = group.count
  const data = new Float32Array(n * 4)
  const rnd = mulberry(seed)
  // strip placements resolve their centre from the strip fraction and keep every figure on the flat
  const spot = p.kind !== 'hidden' && p.kind !== 'column' && p.kind !== 'coastal-column' ? p : null
  const onStrip = spot !== null && spot.f !== undefined
  const cz = spot ? (spot.f !== undefined ? stripZ(spot.x, spot.f) : (spot.z ?? 0)) : 0
  const set = (i: number, x: number, z: number, heading: number) => {
    if (onStrip) z = clampToStrip(x, z)
    data[i * 4] = x
    data[i * 4 + 1] = drawnHeight(x, z)
    data[i * 4 + 2] = z
    data[i * 4 + 3] = heading
  }
  switch (p.kind) {
    case 'hidden':
      for (let i = 0; i < n; i++) set(i, 0, -5000, 0)
      return { data, visible: false }
    case 'block': {
      const s = p.spacing ?? 2.5
      const deep = p.depth ?? s
      // drilled men, not a grid: each a little off his file and rank, closer order kept closer
      const jitter = (gap: number) => (rnd() - 0.5) * Math.min(1.35, (gap - 0.9) * 0.95)
      const rows = Math.ceil(n / p.cols)
      const sinH = Math.sin(p.heading)
      const cosH = Math.cos(p.heading)
      // a block facing along the pass follows its bends, as a column follows a road
      const along = onStrip && Math.abs(cosH) < 1e-6
      const aside = along ? cz - stripZ(p.x, 0.5) : 0
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / p.cols)
        const col = i % p.cols
        // local: lateral (x) across the front, depth (z) behind the front rank
        let lx = (col - (p.cols - 1) / 2) * s + jitter(s)
        let lz = -(row - (rows - 1) / 2) * deep + jitter(deep)
        // behind the fighting ranks a mass of men drifts out of line, as no one there has a front to keep
        const loose = rows > 10 ? 6.5 * smooth(3, 12, row) : 0
        if (loose) {
          const [gx, gz] = [lx * 0.05 + seed, lz * 0.05]
          lx += loose * (fbm(gx + 3.1, gz + 9.2, 2) - 0.5)
          lz += loose * (fbm(gx + 71.7, gz + 4.4, 2) - 0.5) + (hash(col * 17 + seed) - 0.5) * deep * loose / 6.5
        }
        let x = p.x + lx * cosH + lz * sinH
        let z = cz - lx * sinH + lz * cosH
        let turn = 0
        if (along) {
          // two lines that meet bend together, so the front is never ruled
          x = p.x + lz * sinH + 5 * (fbm((aside - lx * sinH) * 0.09 + 7.7, 1.3, 2) - 0.5)
          const f = spot!.f!
          const dz = (stripZ(x + 1, f) - stripZ(x - 1, f)) / 2
          turn = -Math.atan(dz)  // the whole block turns with the pass, whichever way the men face
          z = stripZ(x, f) - lx * sinH / Math.cos(turn)
        }
        set(i, x, z, (p.face ?? p.heading) + turn + (rnd() - 0.5) * 0.34)
      }
      return { data, visible: true, onStrip }
    }
    case 'scatter': {
      const room = spacing()
      const stands = (x: number, z: number) => drawnHeight(x, z) > 0.4 && (!onStrip || clampToStrip(x, z) === z) && room.free(x, z) && !occupied(x, z, 0.5) && !keptClear(x, z)
      const fires = p.camped ? firesWithin(p.x, cz, p.rx, p.rz) : []
      for (let i = 0; i < n; i++) {
        let x = p.x
        let z = cz
        // in camp two men of three are at a fire, their own mess's, and look into it
        const fire = fires.length && hash(i * 3 + 19) < 0.66 ? fires[Math.floor(hash(i * 5 + 2) * fires.length)] : null
        if (fire) {
          let seat = false
          for (let k = 0; k < 14 && !seat; k++) {
            const a = rnd() * Math.PI * 2, r = 2.3 + rnd() * (1 + k * 0.16)
            x = fire[0] + Math.sin(a) * r
            z = fire[1] + Math.cos(a) * r
            seat = stands(x, z)
          }
          if (seat) {
            room.add(x, z)
            set(i, x, z, Math.atan2(fire[0] - x, fire[1] - z) + (rnd() - 0.5) * 0.7)
            continue
          }
        }
        // rejection-sample into the ellipse, out of the sea and clear of the others
        for (let k = 0; k < 160; k++) {
          const a = rnd() * Math.PI * 2
          const r = Math.sqrt(rnd())
          x = p.x + Math.cos(a) * r * p.rx
          z = cz + Math.sin(a) * r * p.rz
          if (stands(x, z)) break
        }
        room.add(x, z)
        const own = rnd()
        set(i, x, z, p.face === undefined ? own * Math.PI * 2 : p.face + (own - 0.5) * 0.3)
      }
      return { data, visible: true, onStrip }
    }
    case 'ring': {
      const room = spacing()
      for (let i = 0; i < n; i++) {
        let x = p.x, z = cz
        for (let k = 0; k < 160; k++) {
          const a = (p.startAngle ?? 0) + rnd() * ((p.endAngle ?? Math.PI * 2) - (p.startAngle ?? 0))
          const r = p.rMin + Math.sqrt(rnd()) * (p.rMax - p.rMin)
          x = p.x + Math.cos(a) * r
          z = cz + Math.sin(a) * r
          // on the flat: no one stands in the water or halfway up the cliff
          if (z < shoreline(x) + 4 || z > cliffFoot(x) + 6 || slopeAt(x, z, 4) > 0.55) continue
          if (room.free(x, z) && !occupied(x, z, 0.5)) break
        }
        room.add(x, z)
        set(i, x, z, Math.atan2(p.x - x, cz - z) + (p.facing === 'out' ? Math.PI : 0) + (rnd() - 0.5) * 0.6)
      }
      return { data, visible: true, onStrip }
    }
    case 'coastal-column': {
      for (let i = 0; i < n; i++) {
        coastalAt(p, i, n, tmpV, tmpD)
        set(i, tmpV.x, tmpV.z, Math.atan2(tmpD.x, tmpD.z))
      }
      return { data, visible: true, coastal: p, onStrip: true }
    }
    case 'column': {
      const rows = Math.ceil(n / p.abreast)
      const t = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / p.abreast)
        // head of the column (row 0) is at t1, the tail at t0
        // each man a little out of step, never out of his rank: at most 15% of the gap between ranks
        const gap = (p.t1 - p.t0) / Math.max(1, rows - 1)
        t[i] = p.t1 - row * gap + (rnd() - 0.5) * 0.3 * gap
      }
      const layout: Layout = { data, visible: true, t, march: p.march ?? 0, abreast: p.abreast }
      placeColumn(layout, 0, rnd)
      return layout
    }
  }
}

/** the camp fires in an ellipse on the ground */
function firesWithin(cx: number, cz: number, rx: number, rz: number): [number, number][] {
  const { hearths } = support(), found: [number, number][] = []
  for (let i = 0; i < hearths.length; i += 3) if (((hearths[i] - cx) / rx) ** 2 + ((hearths[i + 2] - cz) / rz) ** 2 < 1) found.push([hearths[i], hearths[i + 2]])
  return found
}

/** Where men already stand, so a crowd scattered at random still leaves each his room. */
function spacing(min = 0.9) {
  const cells = new Map<number, number[]>()
  const key = (x: number, z: number) => Math.floor(x / min) * 131072 + Math.floor(z / min)
  return {
    free(x: number, z: number) {
      const cx = Math.floor(x / min), cz = Math.floor(z / min)
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const list = cells.get((cx + dx) * 131072 + cz + dz)
        if (list) for (let j = 0; j < list.length; j += 2) if (Math.hypot(list[j] - x, list[j + 1] - z) < min) return false
      }
      return true
    },
    add(x: number, z: number) {
      const k = key(x, z)
      const list = cells.get(k) ?? []
      list.push(x, z)
      cells.set(k, list)
    },
  }
}

interface Company { first: number; ranks: number; /** where its middle marches, in ranks from the head */ middle: number }
const columns = new Map<number, Company[]>()
/** A column of so many ranks told off into companies, no two of a strength, with the road between them as uneven. */
function companies(rows: number): Company[] {
  let list = columns.get(rows)
  if (list) return list
  list = []
  const gaps: number[] = []
  for (let first = 0, k = 0; first < rows; k++) {
    const left = rows - first, ranks = Math.min(left, 13 + Math.floor(hash(k * 13 + 77) ** 1.5 * 34))
    const whole = left - ranks < 9 ? left : ranks
    list.push({ first, ranks: whole, middle: 0 })
    gaps.push(0.2 + hash(k * 29 + 5) ** 3 * 2.4)
    first += whole
  }
  // the room won by closing up the ranks is shared out among the gaps
  const room = rows * (1 - CLOSED), share = room / Math.max(1e-6, gaps.slice(0, -1).reduce((a, g) => a + g, 0))
  let at = 0
  list.forEach((c, k) => {
    c.middle = at + (c.ranks * CLOSED) / 2
    at += c.ranks * CLOSED + (k < gaps.length - 1 ? gaps[k] * share : 0)
  })
  columns.set(rows, list)
  return list
}
/** The lesser of two, coming round gradually where they cross, so no one is jerked aside. */
const lesser = (a: number, b: number, soft: number) => Math.min(a, b) - soft * Math.log1p(Math.exp(-Math.abs(a - b) / soft))
/** how much closer than an even spread the ranks of a company march */
const CLOSED = 0.95

/** Men on the road: by companies, closed up within and strung out between, their
 * files neither level nor ruled, the whole wandering a little as crowds do. */
function coastalAt(p: Extract<Placement, { kind: 'coastal-column' }>, i: number, count: number, out: THREE.Vector3, dir: THREE.Vector3) {
  const row = Math.floor(i / p.abreast), file = i % p.abreast
  const rows = Math.ceil(count / p.abreast)
  const gap = (p.tail - p.head) / Math.max(1, rows - 1)
  const told = companies(rows)
  let k = told.length - 1
  while (told[k].first > row) k--
  const { first, ranks, middle } = told[k]
  const rank = row - first + 0.5 - ranks / 2
  // a company is no oblong: its outer files fall in short, and no two files end level
  const flank = (file - (p.abreast - 1) / 2) / (p.abreast / 2)
  const slack = Math.min(1, Math.max(0, (Math.abs(gap * CLOSED) - 0.9) / 1.6))
  const stretch = 1 - slack * (0.36 * hash(k * 37 + file + (rank < 0 ? 911 : 1733)) + 0.26 * flank * flank)
  // each a little out of his rank, but never within arm's length of the man ahead
  const pace = Math.abs(gap * CLOSED * stretch)
  const jitter = (hash(i + 503) - 0.5) * Math.min(0.65, Math.max(0, 1 - 0.75 / pace))
  const x = p.head + gap * (middle + (rank + jitter) * stretch * CLOSED)
  // the wandering goes by where he marches, not by his rank: men abreast bend together
  const along = middle + rank * stretch
  // where the ground narrows the files close in together, and the whole width stays on it
  const lo = shoreline(x) + 4, hi = cliffFoot(x) - 4
  const wide = 1.95 + 0.6 * hash(k * 7 + 31) + 0.18 * Math.sin(along * 0.4 + k)
  const apart = lesser(wide, (hi - lo) / (p.abreast + 0.6), 0.12)
  const half = (p.abreast / 2 + 0.3) * apart
  const wander = 2.2 * Math.sin(along * 0.071 + 1.3) + 5 * (hash(k * 11 + 3) - 0.5)
  const lane = file - (p.abreast - 1) / 2 + (hash(i + 401) - 0.5) * Math.min(0.46, Math.max(0, 1 - 0.85 / apart))
  const z = -lesser(-lo - half, -lesser(hi - half, stripZ(x, p.f) + wander, 2.5), 2.5) + lane * apart
  out.set(x, drawnHeight(x, z), z)
  dir.set(2, 0, stripZ(x + 1, p.f) - stripZ(x - 1, p.f)).normalize()
}

function placeColumn(layout: Layout, offset: number, rnd?: () => number) {
  const { data, t, abreast } = layout
  if (!t || !abreast) return
  const n = t.length
  for (let i = 0; i < n; i++) {
    const f = Math.min(1, t[i] + offset)
    pathAt(f, tmpV, tmpD)
    const lane = (i % abreast) - (abreast - 1) / 2
    // perpendicular to the direction of travel
    const px = -tmpD.z
    const pz = tmpD.x
    const j = rnd ? (rnd() - 0.5) * 0.6 : 0
    const x = tmpV.x + px * (lane * 1.6 + j)
    const z = tmpV.z + pz * (lane * 1.6 + j)
    data[i * 4] = x
    data[i * 4 + 1] = drawnHeight(x, z)
    data[i * 4 + 2] = z
    data[i * 4 + 3] = Math.atan2(tmpD.x, tmpD.z)
  }
}

/** The keys that place a group: the film's own, less those meant for others. */
export const keysOf = (keys: readonly UnitKeyframe[], id: string) => keys.filter((key) => !key.only || key.only.includes(id))

/** each group's own random layout seed */
const seedOf = (group: number) => 1000 + group * 7919

/**
 * Folds where each figure of a group stands (to the metre) and faces (to a
 * tenth of a radian) into an FNV-1a hash, so a rendered picture of the
 * formations goes stale when the layout code, not only its settings, changes.
 */
export function layoutHash(group: number, placement: Placement, h = 0x811c9dc5): number {
  const def = GROUPS[group]
  const layout = layoutFor(def, placement, seedOf(group))
  const mix = (v: number) => { h = Math.imul(h ^ (v & 0xffff), 0x01000193) }
  mix(layout.visible ? 1 : 0)
  if (layout.visible) for (let i = 0; i < def.count; i++) {
    mix(Math.round(layout.data[i * 4])); mix(Math.round(layout.data[i * 4 + 2])); mix(Math.round(layout.data[i * 4 + 3] * 10))
  }
  return h >>> 0
}

/** layoutHash over every group of a step or film key */
export const formationHash = (units: Record<string, Placement>) =>
  GROUPS.reduce((h, def, g) => layoutHash(g, units[def.id] ?? { kind: 'hidden' }, h), 0x811c9dc5)

/** A line along the coast, looked up instead of worked out: every man asks for it in every frame of a move. */
function along(line: (x: number) => number) {
  const start = -4000, step = 2, last = 4000
  const known = Float32Array.from({ length: last + 1 }, (_, i) => line(start + i * step))
  return (x: number) => {
    const at = Math.min(last - 1e-3, Math.max(0, (x - start) / step)), i = Math.floor(at)
    return known[i] + (known[i + 1] - known[i]) * (at - i)
  }
}
const footAt = along(cliffFoot), shoreAt = along(shoreline)
/** how far across the pass a place is, from the foot of the cliff (0) to the sea (1); less than 0 is up the slope */
const across = (x: number, z: number) => (z - footAt(x)) / (shoreAt(x) - footAt(x))

/** how far along the path a marching column goes before it halts */
const COLUMN_REACH = 0.12

/* ---------- the armies ---------- */
/** A disc under each man, sharing his pose so it follows him down when he falls. */
function groundShade(motion: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, battle: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const g = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2)
  g.setAttribute('motion', motion)
  g.setAttribute('battle', battle)
  return g
}
/** The sky's light a body keeps off the ground right beneath it: what sets a figure down on the earth. */
function contactShade() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: `
      attribute vec3 motion; attribute vec4 battle; varying float vR; varying float vFade;
      void main() {
        vR = length(position.xz);
        // the way he falls, as the rig has it (soldier.ts)
        float way = (fract(motion.x * .3819660 + .25) - .5) * 5.4;
        vec2 d = vec2(sin(way), cos(way));
        vec2 q = position.xz * mix(.82, .95, battle.y);
        q += d * dot(q, d) * battle.y * 1.0 + d * battle.y * .35;
        vec4 at = modelViewMatrix * instanceMatrix * vec4(q.x, .06, q.y, 1.0);
        vFade = 1.0 - smoothstep(250.0, 700.0, -at.z);
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `varying float vR; varying float vFade; void main() { float a = clamp(1.0 - vR, 0.0, 1.0); /* a far disc's edge strays past its range, and alpha is not clamped for us */ gl_FragColor = vec4(.035, .03, .02, a * a * (3.0 - 2.0 * a) * .62 * vFade); }`,
  })
}
const TRANSITION_S = 3.0
/** radians of stride a second in the walkthrough, where men march on the spot's clock */
const WALK_CADENCE = 6.2
/** the ground a man covers at full stride in the time a step's move takes, metres */
const FULL_STRIDE = (STRIDE * WALK_CADENCE * TRANSITION_S) / (Math.PI * 2)
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
/** Film moves start from rest and come to rest, unless they run on into the next
 * move or a cut: speeding up from standing (starting speed 0, arriving at the
 * move's average speed), slowing to a stop, or both. */
const easeIn = (t: number) => t * t * (2 - t)
const easeOut = (t: number) => 1 - easeIn(1 - t)
const easeBoth = (t: number) => t * t * (3 - 2 * t)
const linear = (t: number) => t
/** how far grown the figures are `k` of the way from one arrangement to the next: an army comes and goes by its size */
const grown = (from: Layout, to: Layout, k: number) => {
  const a = from.visible ? from.size ?? 1 : 0, b = to.visible ? 1 : 0
  return a + (b - a) * k
}
/** where a placement stands, whichever way its men face */
const ground = (p: Placement | undefined) => JSON.stringify(p ? { ...p, face: undefined } : { kind: 'hidden' })

interface Army {
  def: GroupDef
  mesh: THREE.InstancedMesh
  /** the soft dark where each man meets the ground */
  shade: THREE.InstancedMesh
  from: Layout
  to: Layout
  /** how each man stood when the walkthrough's step began: four numbers a man, as battlePose gives */
  stance: Float32Array
  /** how much each man walked then, and where in their stride the men were, radians */
  strode: Float32Array
  phase: number
  seed: number
  /** progress of the current film move, eased */
  k: number
  detail: THREE.InstancedMesh
  matrices: Float32Array
}

export class Armies {
  readonly root = new THREE.Group()
  private shades = new THREE.Group()
  /** x, y, z of the flame each Immortal's torch would carry; y −5000 for those without */
  readonly torches: Float32Array
  private armies: Army[] = []
  private progress = 1
  private stageTime = 0
  private material: THREE.MeshStandardMaterial
  /** each army's own keys, and which of them it is at */
  private filmKeys: (readonly UnitKeyframe[])[] = []
  private filmLayouts: Layout[][] = []
  private filmEasing: ((t: number) => number)[][] = []
  private filming = false
  private filmIndex: number[] = []
  /** ground each figure has covered up to each film key, and within each move, metres */
  private filmWalked: Float32Array[][] = []
  private filmStep: Float32Array[][] = []
  private marchTime = { value: 0 }
  /** added to every figure's stride phase: the walkthrough's clock (the film
   * sets each man's phase from the ground he covers instead) */
  readonly strideClock = { value: 0 }
  private hold: number | null = null
  private moment: number | null = null

  constructor() {
    this.material = soldierMaterial(this.marchTime, this.strideClock)
    const depthMaterial = soldierDepthMaterial(this.marchTime, this.strideClock)
    const immortals = GROUPS.find((g) => g.id === 'immortals')!
    this.shades.name = 'contact-shade'
    this.root.add(this.shades)
    const shadeMaterial = contactShade()
    this.torches = new Float32Array(immortals.count * 3).fill(-5000)
    GROUPS.forEach((def, gi) => {
      const geom = soldierGeometry(def)
      const motion = new Float32Array(def.count * 3)
      for (let i = 0; i < def.count; i++) motion[i * 3] = i * 2.399963
      geom.setAttribute('motion', new THREE.InstancedBufferAttribute(motion, 3))
      geom.setAttribute('battle', new THREE.InstancedBufferAttribute(new Float32Array(def.count * 4), 4))
      const mesh = new THREE.InstancedMesh(geom, this.material, def.count)
      // culled by the bounds of where its figures stand, refreshed as they move
      mesh.boundingSphere = new THREE.Sphere()
      mesh.name = def.id
      const seed = seedOf(gi)
      const hidden = layoutFor(def, { kind: 'hidden' }, seed)
      const detailGeometry = soldierGeometry(def, true)
      detailGeometry.setAttribute('motion', new THREE.InstancedBufferAttribute(new Float32Array(96 * 3), 3))
      detailGeometry.setAttribute('battle', new THREE.InstancedBufferAttribute(new Float32Array(96 * 4), 4))
      const detail = new THREE.InstancedMesh(detailGeometry, this.material, 96)
      detail.name = def.id + '-detail'
      detail.count = 0
      detail.frustumCulled = false
      detail.castShadow = detail.receiveShadow = true
      detail.customDepthMaterial = depthMaterial
      // every man casts his shadow, not only the nearest few (the armies' own
      // bounds keep formations outside the light's view out of the shadow pass)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.customDepthMaterial = depthMaterial
      this.root.add(detail)
      const matrices = new Float32Array(def.count * 16)
      const shade = new THREE.InstancedMesh(groundShade(geom.getAttribute('motion'), geom.getAttribute('battle')), shadeMaterial, def.count)
      shade.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16)
      shade.boundingSphere = mesh.boundingSphere
      shade.renderOrder = 3
      this.shades.add(shade)
      this.armies.push({ def, mesh, shade, from: hidden, to: hidden, stance: new Float32Array(def.count * 4), strode: new Float32Array(def.count), phase: 0, seed, k: 1, detail, matrices })
      this.root.add(mesh)
    })
    this.apply()
  }

  /**
   * Swap in the Blender-modelled soldiers: `<group>_LOD1` for the crowd and
   * `<group>_LOD0` for the nearest figures. The primitive figures stay until
   * this is called, and remain if the models never arrive.
   */
  useModels(models: Map<string, THREE.BufferGeometry>) {
    const adopt = (model: THREE.BufferGeometry, old: THREE.BufferGeometry) => {
      const g = model.clone().scale(FIGURE_SIZE, FIGURE_SIZE, FIGURE_SIZE)
      // per-instance walking phase and combat pose carry over unchanged
      g.setAttribute('motion', old.getAttribute('motion'))
      g.setAttribute('battle', old.getAttribute('battle'))
      old.dispose()
      return g
    }
    for (const a of this.armies) {
      const far = models.get(`${a.def.id}_LOD1`)
      const near = models.get(`${a.def.id}_LOD0`)
      if (!far || !near) continue
      a.mesh.geometry = adopt(far, a.mesh.geometry)
      // disposing the old figure let go of the buffers its shade was bound to
      const shade = a.shade.geometry.clone()
      shade.setAttribute('motion', a.mesh.geometry.getAttribute('motion'))
      shade.setAttribute('battle', a.mesh.geometry.getAttribute('battle'))
      a.shade.geometry.dispose()
      a.shade.geometry = shade
      a.detail.geometry = adopt(near, a.detail.geometry)
    }
  }

  /** `moment` is the film time whose fighting and fallen the step shows */
  setStage(units: Record<string, Placement>, snap = false, moment: number | null = null) {
    this.filming = false
    this.moment = moment
    for (const a of this.armies) {
      // start from where the figures currently stand
      a.from = this.snapshot(a)
      a.stance.set(a.mesh.geometry.getAttribute('battle').array)
      const motion = a.mesh.geometry.getAttribute('motion')
      for (let i = 0; i < a.def.count; i++) a.strode[i] = motion.getY(i)
      const phase = this.strideClock.value + motion.getZ(0)
      a.phase = Math.atan2(Math.sin(phase), Math.cos(phase))
      a.to = layoutFor(a.def, units[a.def.id] ?? { kind: 'hidden' }, a.seed)
    }
    this.progress = snap ? 1 : 0
    this.stageTime = 0
    if (snap) this.apply()
  }

  /** Cache authored arrangements once. Sampling is independent of playback history. */
  prepareFilm(keys: readonly UnitKeyframe[]) {
    this.filmKeys = this.armies.map((a) => keysOf(keys, a.def.id))
    this.filmLayouts = this.armies.map((a, g) => this.filmKeys[g].map((key) => layoutFor(a.def, key.units[a.def.id] ?? { kind: 'hidden' }, a.seed)))
    this.filmEasing = this.armies.map((a, g) => this.filmKeys[g].map((_, k, keys) => {
      const next = keys[k + 1]
      if (!next) return linear
      const still = (i: number) => {
        const from = keys[i], to = keys[i + 1]
        // a cut is never a rest: a move that runs up to one keeps going
        return Boolean(from && to) && to.time - from.time >= .01 && ground(from.units[a.def.id]) === ground(to.units[a.def.id])
      }
      if (still(k)) return linear
      const start = still(k - 1), stop = still(k + 1)
      return start && stop ? easeBoth : start ? easeIn : stop ? easeOut : linear
    }))
    // how far each man walks in each move (nothing across a cut), and in all the moves before it
    this.filmStep = this.armies.map((a, g) => this.filmKeys[g].map((key, k, keys) => {
      const n = a.def.count, step = new Float32Array(n)
      const from = this.filmLayouts[g][k], to = this.filmLayouts[g][k + 1]
      if (!to || keys[k + 1].time - key.time < .01 || !from.visible || !to.visible) return step
      const path = anopaea.walked[PATH_SAMPLES]
      for (let i = 0; i < n; i++) {
        step[i] = from.t && to.t ? Math.abs(to.t[i] - from.t[i]) * path
          : Math.hypot(to.data[i * 4] - from.data[i * 4], to.data[i * 4 + 2] - from.data[i * 4 + 2])
      }
      return step
    }))
    this.filmWalked = this.filmStep.map((steps) => {
      const walked: Float32Array[] = []
      steps.forEach((step, k) => {
        const sum = new Float32Array(step.length)
        if (k) for (let i = 0; i < step.length; i++) sum[i] = walked[k - 1][i] + steps[k - 1][i]
        walked.push(sum)
      })
      return walked
    })
  }

  sampleFilm(time: number) {
    this.filming = true
    this.marchTime.value = time
    this.strideClock.value = 0
    this.armies.forEach((army, i) => {
      const { index, progress } = interval(this.filmKeys[i], time)
      this.filmIndex[i] = index
      army.from = this.filmLayouts[i][index]
      army.to = this.filmLayouts[i][index + 1]
      army.k = this.filmEasing[i][index](progress)
    })
    this.apply()
  }

  /** where the men now stand and how far grown they are, so an interrupted move continues smoothly */
  private snapshot(a: Army): Layout {
    const k = ease(this.progress), size = grown(a.from, a.to, k)
    const data = new Float32Array(a.def.count * 4), pos = new THREE.Vector3()
    for (let o = 0; o < data.length; o += 4) {
      data[o + 3] = this.place(a.from, a.to, k, o / 4, pos)
      pos.toArray(data, o)
    }
    return { data, visible: size > 0.001, size }
  }

  /** seconds since the walkthrough's step began, stopped while a still holds it */
  get sinceArrival(): number {
    return this.stageTime
  }

  get settled(): boolean {
    return this.progress >= 1
  }

  /** Stop the clock of marching columns and walking at `seconds` after the step
   * began (a rendered still shows that moment); null lets it run again. */
  holdAt(seconds: number | null) {
    this.hold = seconds
  }

  update(dt: number) {
    const wasDone = this.progress >= 1
    this.progress = Math.min(1, this.progress + dt / TRANSITION_S)
    this.stageTime += dt
    if (this.hold !== null) this.stageTime = Math.min(this.stageTime, this.hold)
    this.marchTime.value = this.stageTime
    this.strideClock.value = this.stageTime * WALK_CADENCE
    let marching = false
    for (const a of this.armies) {
      if (a.to.march && a.to.visible) {
        placeColumn(a.to, Math.min(COLUMN_REACH, a.to.march * this.stageTime))
        marching = true
      }
    }
    if (!wasDone || marching) this.apply()
  }

  /** Use detailed helmets, shield rims and wickerwork only within a useful viewing distance. */
  updateDetail(camera: THREE.Vector3) {
    const matrix = new THREE.Matrix4()
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
    for (const a of this.armies) {
      const { mesh, detail, matrices } = a
      detail.count = 0
      if (!mesh.count) continue
      mesh.instanceMatrix.array.set(matrices)
      const nearest: { i: number; d: number }[] = []
      for (let i = 0; i < mesh.count; i++) {
        const o = i * 16
        const d = (matrices[o+12]-camera.x)**2 + (matrices[o+13]-camera.y)**2 + (matrices[o+14]-camera.z)**2
        if (d < 320 * 320) nearest.push({ i, d })
      }
      nearest.sort((a,b) => a.d-b.d)
      const src = mesh.geometry.getAttribute('motion')
      const dst = detail.geometry.getAttribute('motion') as THREE.InstancedBufferAttribute
      const srcBattle = mesh.geometry.getAttribute('battle')
      const dstBattle = detail.geometry.getAttribute('battle') as THREE.InstancedBufferAttribute
      for (const { i } of nearest.slice(0, 96)) {
        const j = detail.count++
        matrix.fromArray(matrices, i * 16)
        detail.setMatrixAt(j, matrix)
        dst.setXYZ(j, src.getX(i), src.getY(i), src.getZ(i))
        dstBattle.setXYZW(j,srcBattle.getX(i),srcBattle.getY(i),srcBattle.getZ(i),srcBattle.getW(i))
        mesh.setMatrixAt(i, hidden)
      }
      dstBattle.needsUpdate = dst.needsUpdate = detail.instanceMatrix.needsUpdate = mesh.instanceMatrix.needsUpdate = true
    }
  }

  /** Where man i stands `k` of the way from one arrangement to the next; returns the way he faces. */
  private place(from: Layout, to: Layout, k: number, i: number, pos: THREE.Vector3): number {
    const o = i * 4
    // hidden layouts sit far away: don't drag figures across the map when appearing
    const a = from.visible ? from.data : to.data, b = to.visible ? to.data : a
    pos.set(a[o] + (b[o] - a[o]) * k, a[o + 1] + (b[o + 1] - a[o + 1]) * k, a[o + 2] + (b[o + 2] - a[o + 2]) * k)
    const turn = b[o + 3] - a[o + 3]
    const heading = a[o + 3] + Math.atan2(Math.sin(turn), Math.cos(turn)) * k
    if (!this.filming) {
      if (from.visible && to.visible && k > 0 && k < 1) {
        // the coast bends, and a straight line from one step's place to the next's runs over the bay:
        // he keeps his place between cliff and sea, and that is what goes from the one to the other
        const f = across(a[o], a[o + 2]), g = across(b[o], b[o + 2])
        if (Math.min(f, g) > -1 && Math.max(f, g) < 1) pos.z = footAt(pos.x) + (f + (g - f) * k) * (shoreAt(pos.x) - footAt(pos.x))
        // and he walks on the ground, not through the mountain
        pos.y = Math.max(0, drawnHeight(pos.x, pos.z)) + (a[o + 1] - Math.max(0, drawnHeight(a[o], a[o + 2]))) * (1 - k)
      }
      return heading
    }
    if (from.t && to.t) {
      // Interpolate distance along the trail, never a chord through the mountain.
      pathAt(from.t[i] + (to.t[i] - from.t[i]) * k, pos, tmpD)
      // the same file-to-file sway placeColumn gives, fixed per man
      const lane = (i % (to.abreast ?? 3)) - ((to.abreast ?? 3) - 1) / 2 + ((i * 0.618034) % 1 - 0.5) * 0.35
      pos.x -= tmpD.z * lane * 1.6
      pos.z += tmpD.x * lane * 1.6
      pos.y = drawnHeight(pos.x, pos.z)
      return Math.atan2(tmpD.x, tmpD.z)
    }
    if (from.coastal && to.coastal) {
      const { head, tail } = from.coastal
      coastalAt({ ...to.coastal, head: head + (to.coastal.head - head) * k, tail: tail + (to.coastal.tail - tail) * k }, i, from.data.length / 4, pos, tmpD)
      return Math.atan2(tmpD.x, tmpD.z)
    }
    if (from !== to) {
      if (from.onStrip && to.onStrip) pos.z = clampToStrip(pos.x, pos.z)
      pos.y = drawnHeight(pos.x, pos.z)
    }
    return heading
  }

  /** where man i of army `ai` stands at another moment of the film */
  private placeAt(ai: number, i: number, time: number, pos: THREE.Vector3): number {
    const { index, progress } = interval(this.filmKeys[ai], time)
    return this.place(this.filmLayouts[ai][index], this.filmLayouts[ai][index + 1], this.filmEasing[ai][index](progress), i, pos)
  }

  /**
   * How man i of a group was at a moment of the film, wherever playback is:
   * his place, his pace in m/s and how hard he fights. What he stirs up behind
   * him (effects.ts) is found from this. In the walkthrough, how he is now.
   */
  figureAt(ai: number, i: number, time: number, out: THREE.Vector3): { pace: number; fight: number; visible: boolean } {
    const a = this.armies[ai]
    if (!this.filming) {
      const o = i * 16
      out.set(a.matrices[o + 12], a.matrices[o + 13], a.matrices[o + 14])
      const battle = a.mesh.geometry.getAttribute('battle')
      return { pace: a.to.march ? 1.2 : 0, fight: battle.getX(i), visible: a.mesh.count > 0 && Math.hypot(a.matrices[o], a.matrices[o + 1], a.matrices[o + 2]) > 0.5 }
    }
    const { from, to, index } = interval(this.filmKeys[ai], time)
    const visible = this.filmLayouts[ai][index].visible && this.filmLayouts[ai][index + 1].visible
    if (!visible) return { pace: 0, fight: 0, visible }
    this.placeAt(ai, i, standsAt(time, a.def.id, i), out)
    battlePose(time, a.def.id, i, out.x, tmpPose)
    const span = to.time - from.time
    return { pace: span > 0.01 ? this.filmStep[ai][index][i] / span : 0, fight: tmpPose.x, visible }
  }

  private today = false
  /** today's plain lies higher than the beach and the shallows of 480 BC */
  standOnToday(on: boolean) {
    if (this.today === on) return
    this.today = on
    if (!this.filming) this.apply()
  }

  private apply() {
    const staged = ease(this.progress)
    const now = this.marchTime.value
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const pos = new THREE.Vector3()
    const scl = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const pose = new THREE.Vector4(), stance = new THREE.Vector4()
    const lo = new THREE.Vector3(), hi = new THREE.Vector3(), normal = new THREE.Vector3()
    const lie = new THREE.Quaternion(), slope = new THREE.Quaternion()
    // men set off within a few steps, and pull up before the move ends
    const setOff = Math.min(1, this.progress * 8), pullUp = Math.min(1, (1 - this.progress) * 6)
    for (const [ai, a] of this.armies.entries()) {
      const { from, to, mesh } = a
      const k = !this.filming ? staged : a.k
      const motion = mesh.geometry.getAttribute('motion') as THREE.InstancedBufferAttribute
      const battle = mesh.geometry.getAttribute('battle') as THREE.InstancedBufferAttribute
      const n = a.def.count
      const s = grown(from, to, k)
      if (s <= 0.001 && !to.visible) {
        mesh.count = a.shade.count = 0
        mesh.instanceMatrix.array.fill(0)
        a.matrices.fill(0)
        battle.array.fill(0)
        for(let i=0;i<n;i++)motion.setY(i,0)
        battle.needsUpdate = motion.needsUpdate = true
        if (a.def.id === 'immortals') this.torches.fill(-5000)
        mesh.instanceMatrix.needsUpdate = true
        continue
      }
      mesh.count = a.shade.count = n
      lo.set(Infinity, Infinity, Infinity); hi.set(-Infinity, -Infinity, -Infinity)
      for (let i = 0; i < n; i++) {
        const o = i * 4
        // the fallen stay where they fell, whatever their formation does next
        const stood = !this.filming ? now : standsAt(now, a.def.id, i)
        const heading = stood === now ? this.place(from, to, k, i, pos) : this.placeAt(ai, i, stood, pos)
        if (this.filming) battlePose(now, a.def.id, i, pos.x, pose)
        else {
          // he fights as he will where he is going: who is within reach is a matter of a pace, and must not turn on his way there
          if (this.moment !== null) battlePose(this.moment, a.def.id, i, to.data[o], pose)
          else pose.set(0, 0, 0, 0)
          // eased from the last step's stance; an army that comes into being is already in its new one, and one that goes keeps its old
          if (from.visible) pose.lerp(stance.fromArray(a.stance, i * 4), to.visible ? 1 - k : 1)
        }
        if (this.today && pos.z < shoreAt(pos.x) + BEACH) pos.y = Math.max(pos.y, modernHeightAt(pos.x, pos.z))
        battle.setXYZW(i,pose.x,pose.y,pose.z,pose.w)
        const covers = from.visible && to.visible ? Math.hypot(to.data[o]-from.data[o],to.data[o+2]-from.data[o+2]) : 0
        const free = (1-pose.y)*(1-pose.z)*(1-pose.x*.8)
        if (this.filming) motion.setY(i, covers > .1 ? free : 0)
        // a column marches until it halts at the end of its reach
        else if (to.march) motion.setY(i, free * Math.min(1, Math.max(0, COLUMN_REACH / to.march - this.stageTime)))
        else {
          // his steps are as long as the ground asks for, taken up from whatever his legs were doing before
          const walk = covers > .1 ? Math.min(1, covers / FULL_STRIDE) * pullUp * free : 0
          motion.setY(i, a.strode[i] + (walk - a.strode[i]) * setOff)
        }
        // the film: his legs keep pace with the ground he covers, so his feet never skate;
        // the walkthrough: each step's clock starts afresh, and his stride comes round to it from where it was
        motion.setZ(i, !this.filming ? (to.march ? 0 : a.phase * (1 - this.progress))
          : (this.filmWalked[ai][this.filmIndex[ai]][i] + k * this.filmStep[ai][this.filmIndex[ai]][i]) * Math.PI * 2 / STRIDE)
        // shortest-way heading interpolation
        q.setFromAxisAngle(up, heading)
        // a man on the ground lies along its slope
        if (pose.y > 0) q.premultiply(lie.identity().slerp(slope.setFromUnitVectors(up, groundUp(pos.x, pos.z, normal)), pose.y))
        scl.setScalar(s)
        m.compose(pos, q, scl)
        mesh.setMatrixAt(i, m)
        lo.min(pos); hi.max(pos)
        if (a.def.id === 'immortals') {
          // a man in most ranks of three carries a torch in his left hand, held up beside his head
          const rank = Math.floor(i / 3)
          const lit = i % 3 === Math.floor(hash(rank * 7 + 1) * 3) && hash(rank * 7 + 3) < 0.78 && s > 0.5
          this.torches[i * 3] = pos.x + 0.62 * Math.cos(heading) + 0.35 * Math.sin(heading)
          this.torches[i * 3 + 1] = lit ? pos.y + 3.1 + 0.3 * hash(rank * 7 + 5) : -5000
          this.torches[i * 3 + 2] = pos.z - 0.62 * Math.sin(heading) + 0.35 * Math.cos(heading)
        }
      }
      a.matrices.set(mesh.instanceMatrix.array)
      a.shade.instanceMatrix.needsUpdate = true
      // around every figure, with room for his height, spear and stride
      mesh.boundingSphere!.center.addVectors(lo, hi).multiplyScalar(.5)
      mesh.boundingSphere!.radius = lo.distanceTo(hi) / 2 + 6 * FIGURE_SIZE
      mesh.instanceMatrix.needsUpdate = true
      motion.needsUpdate = true
      battle.needsUpdate = true
    }
  }
}
