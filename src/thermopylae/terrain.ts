/**
 * A schematic heightfield of the pass of Thermopylae as it was in 480 BC.
 *
 * Not survey data: the shape follows the published descriptions (Herodotus
 * 7.176, 7.198–200, 7.216) and the geological reconstruction of the ancient
 * shoreline by Kraft, Rapp, Szemler, Tziavos & Kase (1987), in which the
 * Malian Gulf lapped within tens of metres of the cliffs of Kallidromo and
 * left a coastal track pinched into three "gates". Units are metres.
 *
 * Axes: x runs west (−) → east (+) along the pass; z runs north (−, the sea)
 * → south (+, the mountain); y is elevation.
 */

export const EXTENT = { xMin: -3600, xMax: 3000, zMin: -4700, zMax: 2000 }
/** how far out the land goes on beyond the map, drawn coarsely, metres */
export const COUNTRY_REACH = 12000

/** half-width of the gentle ramp between land and water, metres */
export const BEACH = 25

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const smooth = (a: number, b: number, t: number) => {
  const u = clamp((t - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}
const gauss = (x: number, c: number, s: number) => Math.exp(-((x - c) * (x - c)) / (2 * s * s))

/* ---------- deterministic value noise ---------- */
function hash2(ix: number, iy: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
function noise2(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy)
  const b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1)
  const d = hash2(ix + 1, iy + 1)
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
}
/** fractal noise in [0, 1] */
export function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0
  let amp = 1
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq + 17.1 * i, y * freq - 9.7 * i)
    norm += amp
    amp *= 0.5
    freq *= 2.07
  }
  return sum / norm
}

/* ---------- the pass ---------- */

/** z of the foot of the mountain: spurs at the three gates reach toward the sea */
export function cliffFoot(x: number): number {
  const spurs = 200 * gauss(x, -2000, 260) + 280 * gauss(x, 0, 190) + 220 * gauss(x, 1500, 230)
  return -spurs + 30 * (fbm(x * 0.0014, 7.3, 3) - 0.5)
}

/** width of the flat strip between cliff foot and shore, by control points */
const STRIP: [number, number][] = [
  [-3600, 2700],
  [-2800, 2500],
  [-2400, 700],
  [-2150, 120],
  [-2000, 48],
  [-1800, 160],
  [-1450, 380],
  [-1000, 520],
  [-500, 300],
  [-200, 110],
  [-60, 40],
  [0, 24],
  [90, 45],
  [300, 210],
  [700, 380],
  [1100, 260],
  [1350, 110],
  [1500, 50],
  [1650, 130],
  [1900, 500],
  [2300, 1100],
  [3000, 1700],
]
/** west of the narrows the shore is silt the rivers have brought down: points and coves, by the same measure */
const SILT: [number, number][] = [
  [-3600, 2650],
  [-3330, 2130],
  [-3100, 2500],
  [-2960, 2400],
  [-2860, 1900],
  [-2740, 1830],
  [-2650, 1290],
  [-2560, 1240],
  [-2470, 930],
  [-2400, 700],
]
/** what a list of control points gives at x: eased from each to the next, level beyond the ends */
function along(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [x1, w1] = points[i]
    if (x <= x1) {
      const [x0, w0] = points[i - 1]
      const t = (x - x0) / (x1 - x0)
      const u = 0.5 - 0.5 * Math.cos(Math.PI * t)
      return w0 + (w1 - w0) * u
    }
  }
  return points[points.length - 1][1]
}
/** the width the camps and the road are laid out by; the water's edge itself wanders about it (`shoreline`) */
export const stripWidth = (x: number) => along(STRIP, x)

const plainShore = (x: number) => cliffFoot(x) - stripWidth(x) + 24 * (fbm(x * 0.002, 3.1, 3) - 0.5)
/** z of the ancient shoreline */
export function shoreline(x: number): number {
  if (x > SILT[SILT.length - 1][0]) return plainShore(x)
  // off the west of the map the bays grow longer, out to the haze
  const off = (SILT[SILT.length - 1][0] - x) / 1000
  const wander = 150 * smooth(0, 0.4, off) * (fbm(x / 240, 21.4, 3) - 0.5) + 1500 * smooth(1.2, 2.8, off) * (fbm(x / 1700, 5.2, 3) - 0.5)
  return cliffFoot(x) - along(SILT, x) + 24 * (fbm(x * 0.002, 3.1, 3) - 0.5) - wander
}

/** z at fraction f across the coastal strip: 0 = cliff foot, 1 = the shore */
export function stripZ(x: number, f: number): number {
  const cf = cliffFoot(x)
  return cf + f * (plainShore(x) - cf)
}

/** pull a point onto the flat strip, `margin` metres in from the water and the slope */
export function clampToStrip(x: number, z: number, margin = 3): number {
  const lo = shoreline(x) + margin
  const hi = cliffFoot(x) - margin
  if (hi <= lo) return (lo + hi) / 2
  return Math.max(lo, Math.min(hi, z))
}

/** Kolonos, the low mound of the last stand, just east of the wall */
export const KOLONOS = { x: 350, z: -125, r: 62, h: 15 }

/** metres from the Anopaea path, up to `limit` */
function pathDistance(x: number, z: number, limit: number): number {
  let best = limit * limit
  for (let i = 1; i < ANOPAEA_XZ.length; i++) {
    const [ax, az] = ANOPAEA_XZ[i - 1]
    const [bx, bz] = ANOPAEA_XZ[i]
    // most points are nowhere near most legs of the path
    if (x < Math.min(ax, bx) - limit || x > Math.max(ax, bx) + limit || z < Math.min(az, bz) - limit || z > Math.max(az, bz) + limit) continue
    const dx = bx - ax
    const dz = bz - az
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    best = Math.min(best, (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2)
  }
  return Math.sqrt(best)
}

/** Thickness of a limestone bed, metres: a cliff band with a ledge above it. */
const BED = 27

/**
 * The face of Kallidromo is bedded limestone: near-vertical bands a few men
 * high broken by sloping ledges, cut by chimneys and buttresses. This is what
 * it adds to the smooth mountain at `d` metres behind the cliff foot; nothing
 * at the foot itself, up on the wooded shoulder or along the Anopaea.
 */
function crags(x: number, z: number, d: number, h: number): number {
  const w = smooth(6, 45, d) * (1 - smooth(380, 820, d)) * smooth(45, 130, pathDistance(x, z, 130))
  if (w <= 0) return 0
  const level = (h + 0.035 * x + 30 * (fbm(x * 0.0045, z * 0.0045 + 3.7, 3) - 0.5)) / BED
  // beds of uneven thickness, never evenly ruled (the wobble stays below the slope of `level`)
  const bed = level + 0.3 * Math.sin(level * 1.7 + 0.6) + 0.1 * Math.sin(level * 4.1 + x * 0.004)
  const f = bed - Math.floor(bed)
  // which beds stand out varies along the face
  const bold = 0.35 + 0.65 * smooth(0.35, 0.65, fbm(x * 0.006 + 9.1, Math.floor(bed) * 3.3, 2))
  const terrace = (smooth(0.42, 0.9, f) - f) * BED * 0.72 * bold
  const cut = 1 - Math.abs(2 * fbm(x * 0.019 + 2.2, z * 0.008, 3) - 1)
  return w * (terrace - 11 * cut ** 5 + 9 * (fbm(x * 0.028, z * 0.028, 3) - 0.5))
}

export function heightAt(x: number, z: number): number {
  const cf = cliffFoot(x)
  const sh = shoreline(x)
  if (z < sh - BEACH) {
    const d = sh - BEACH - z
    return Math.max(-70, -1.0 - d * 0.035 - 4 * fbm(x * 0.003, z * 0.003, 2))
  }
  if (z < cf) {
    // a gentle, continuous beach ramp keeps the waterline smooth on the mesh
    const s = z - sh
    if (s < BEACH) return -1.0 + 2.2 * smooth(-BEACH, BEACH, s)
    const t = (s - BEACH) / Math.max(1, cf - sh - BEACH)
    let h = 1.2 + 4.5 * t * t + 1.8 * fbm(x * 0.012, z * 0.012, 3) * smooth(BEACH, BEACH + 60, s)
    const dk = Math.hypot(x - KOLONOS.x, z - KOLONOS.z)
    h += KOLONOS.h * smooth(KOLONOS.r, 0, dk) ** 1.2
    // hot springs: a slight hollow by the middle gate
    h -= 1.2 * gauss(x, -210, 40) * gauss(z, -213, 25)
    return h
  }
  // the mountain wall of Kallidromo
  const d = z - cf
  let h =
    6 +
    250 * smooth(0, 230, d) +
    680 * smooth(160, 1450, d) +
    360 * smooth(900, 2050, d)
  h *= 0.82 + 0.36 * fbm(x * 0.00055 + 1.3, z * 0.00035, 3)
  const ridge = fbm(x * 0.0011, z * 0.0011, 5) - 0.5
  h += (40 + 0.2 * h) * ridge * smooth(0, 120, d)
  // gullies: valley lines where a second noise field crosses its midpoint
  const g2 = fbm(x * 0.0026 + 5.1, z * 0.0026, 3)
  h -= (20 + 0.07 * h) * (1 - Math.abs(2 * g2 - 1)) ** 2 * smooth(0, 220, d)
  h += 10 * (fbm(x * 0.007, z * 0.007, 2) - 0.5) * smooth(0, 60, d)
  h += crags(x, z, d, h)
  // the Asopos gorge cuts the mountain south-west of the West Gate
  const gorge = gauss(x, -2480, 120) * smooth(0, 250, d)
  h *= 1 - 0.62 * gorge
  // the western massif (Oeta) recedes from the Spercheios plain
  h *= 1 - 0.35 * smooth(-2600, -3600, x)
  return h
}

/* ---------- the ground as it is drawn ---------- */
/** the terrain mesh: cells along x and rows along z */
export const GRID = { nx: 760, nz: 460 } as const
/** Rows are spent unevenly: from the first of these shares to the second they
 * cover the coastal strip, where the gates are a few metres wide, and the rest
 * are left for the gulf and the mountain. Behind the strip they begin as close
 * and draw apart little by little: at one wide step the beds of the cliff came
 * out as flat slabs. */
export const STRIP_ROWS = { from: 108 / GRID.nz, to: 292 / GRID.nz, z0: -700, z1: 80 }
/** metres those last rows would cover if they stayed as close as the strip's */
export const CLOSE_ROWS = ((STRIP_ROWS.z1 - STRIP_ROWS.z0) / (STRIP_ROWS.to - STRIP_ROWS.from)) * (1 - STRIP_ROWS.to)
/** z of the mesh's row `iz` */
export function gridRow(iz: number, extent = EXTENT): number {
  const u = iz / GRID.nz, { from, to, z0, z1 } = STRIP_ROWS
  if (u < from) return extent.zMin + (u / from) * (z0 - extent.zMin)
  if (u < to) return z0 + ((u - from) / (to - from)) * (z1 - z0)
  const s = (u - to) / (1 - to)
  return z1 + s * (CLOSE_ROWS + s * (extent.zMax - z1 - CLOSE_ROWS))
}
const MAPPED = { ...EXTENT }
/** The share of the mesh's rows that lie before `z`: gridRow the other way round. (mountain-shade.ts has it as a shader too.) */
export function rowShare(z: number): number {
  const { from, to, z0, z1 } = STRIP_ROWS
  if (z < z0) return ((z - MAPPED.zMin) / (z0 - MAPPED.zMin)) * from
  if (z < z1) return from + ((z - z0) / (z1 - z0)) * (to - from)
  const spread = MAPPED.zMax - z1 - CLOSE_ROWS
  return to + ((Math.sqrt(CLOSE_ROWS ** 2 + 4 * spread * (z - z1)) - CLOSE_ROWS) / (2 * spread)) * (1 - to)
}
let corners: Float32Array | null = null
/** The ground at a corner of the terrain mesh, worked out once */
export function cornerHeight(ix: number, iz: number): number {
  const { nx, nz } = GRID
  corners ??= new Float32Array((nx + 1) * (nz + 1)).fill(NaN)
  const k = iz * (nx + 1) + ix
  if (corners[k] !== corners[k]) corners[k] = heightAt(MAPPED.xMin + (ix / nx) * (MAPPED.xMax - MAPPED.xMin), gridRow(iz, MAPPED))
  return corners[k]
}
/** whether EXTENT is the mapped ground, and not the country round about that the exporter widens it to */
export const onTheMap = () => EXTENT.xMin === MAPPED.xMin && EXTENT.xMax === MAPPED.xMax && EXTENT.zMin === MAPPED.zMin && EXTENT.zMax === MAPPED.zMax
/**
 * The ground under a point as the mesh draws it: flat triangles between corners
 * 9 m apart and more. On the mountain's creases they stand a metre or two off
 * `heightAt`, so whatever rests on the ground asks here where that is.
 */
export function drawnHeight(x: number, z: number): number {
  const { nx, nz } = GRID
  if (x < MAPPED.xMin || x > MAPPED.xMax || z < MAPPED.zMin || z > MAPPED.zMax) return heightAt(x, z)
  const gx = ((x - MAPPED.xMin) / (MAPPED.xMax - MAPPED.xMin)) * nx
  const gz = nz * rowShare(z)
  const ix = Math.min(nx - 1, Math.floor(gx)), iz = Math.min(nz - 1, Math.floor(gz))
  const near = gridRow(iz, MAPPED), u = gx - ix, v = (z - near) / (gridRow(iz + 1, MAPPED) - near)
  const b = cornerHeight(ix + 1, iz), c = cornerHeight(ix, iz + 1)
  // each cell is two triangles, parted from its east corner to its south one
  if (u + v <= 1) {
    const a = cornerHeight(ix, iz)
    return a + u * (b - a) + v * (c - a)
  }
  const d = cornerHeight(ix + 1, iz + 1)
  return d + (1 - u) * (c - d) + (1 - v) * (b - d)
}

/* ---------- the pass today ---------- */

/**
 * The Spercheios has filled the head of the gulf: today's coast lies 3–5 km
 * north of the cliffs, bulging furthest where the river's delta builds out.
 * A schematic line, not a survey.
 */
export function modernShore(x: number): number {
  return -4050 - 380 * gauss(x, -1800, 1300) + 70 * (fbm(x * 0.0015, 11.7, 3) - 0.5)
}

/**
 * Today's surface: the mountain and the old coastal strip are unchanged, the
 * ancient gulf is a flat alluvial plain that falls from ~1.6 m at the old
 * shore to the beach on the modern coast.
 */
export function modernHeightAt(x: number, z: number): number {
  const sh = shoreline(x)
  if (z >= sh + BEACH) return heightAt(x, z)
  const ms = modernShore(x)
  if (z < ms - BEACH) {
    const d = ms - BEACH - z
    return Math.max(-70, -1.0 - d * 0.03 - 4 * fbm(x * 0.003, z * 0.003, 2))
  }
  const s = z - ms
  if (s < BEACH) return -1.0 + 1.8 * smooth(-BEACH, BEACH, s)
  const t = (z - ms - BEACH) / Math.max(1, sh + BEACH - ms - BEACH)
  return 0.8 + 0.8 * t + 0.5 * (fbm(x * 0.004, z * 0.004, 2) - 0.5)
}

/** the Spercheios channel across the plain, west to its mouth (x, z) */
export const SPERCHEIOS_XZ: [number, number][] = [
  [-15000, -700],
  [-9500, -1050],
  [-6000, -850],
  [-3600, -1150],
  [-3200, -1500],
  [-2850, -1950],
  [-2550, -2500],
  [-2200, -2950],
  [-1750, -3400],
  [-1250, -3850],
  [-700, -4350],
]

/** the old national road along the foot of the hills, past the monument */
export const OLD_ROAD_XZ: [number, number][] = (() => {
  const pts: [number, number][] = []
  for (let x = -15000; x <= 14700; x += 100) pts.push([x, stripZ(x, 1) - 130 - 60 * gauss(x, 300, 500)])
  return pts
})()

/** the A1 motorway, straight across the plain */
export const MOTORWAY_XZ: [number, number][] = [
  [-15000, -1600],
  [-7000, -1450],
  [-3600, -1250],
  [-2000, -1450],
  [0, -1650],
  [1500, -1750],
  [3000, -1900],
  [7500, -2150],
  [14700, -2300],
]

/** the 1955 Leonidas monument, beside the old road opposite Kolonos */
export const MONUMENT: [number, number] = [330, shoreline(330) - 95]

export function slopeAt(x: number, z: number, e = 8): number {
  const dx = heightAt(x + e, z) - heightAt(x - e, z)
  const dz = heightAt(x, z + e) - heightAt(x, z - e)
  return Math.hypot(dx, dz) / (2 * e)
}

/* ---------- the Anopaea path over the mountain ---------- */
export const ANOPAEA_XZ: [number, number][] = [
  [-2560, -200],
  [-2470, 180],
  [-2340, 520],
  [-2050, 830],
  [-1700, 1080],
  [-1300, 1280],
  [-850, 1430],
  [-350, 1500],
  [180, 1470],
  [520, 1380],
  [900, 1210],
  [1300, 940],
  [1620, 560],
  [1780, 240],
  [1840, -80],
]
export const ANOPAEA_SUMMIT: [number, number] = [300, 1420]
