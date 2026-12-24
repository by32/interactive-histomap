import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  EXTENT,
  BEACH,
  heightAt,
  modernHeightAt,
  modernShore,
  shoreline,
  fbm,
  smooth,
  SPERCHEIOS_XZ,
  OLD_ROAD_XZ,
  MOTORWAY_XZ,
  MONUMENT,
} from './terrain'
import { anopaea } from './units'
import type { Lighting } from './script'
import { FILM_CHAPTERS, LIGHT_KEYS } from './film'
import { interval, smoothstep, FILM_DURATION } from './timeline'
import { groundMaterial, coverAt } from './ground'

/* ---------- terrain ---------- */
const C = {
  seabed: new THREE.Color(0x7d8f74),
  seabedDeep: new THREE.Color(0x3d5a5c),
  // late summer: shingle and pale dust, straw-dry grass, grey-green maquis, weathered limestone
  sand: new THREE.Color(0xb9a883),
  earth: new THREE.Color(0xa38d69),
  grass: new THREE.Color(0x7d7b4b),
  dry: new THREE.Color(0xa3945f),
  scrub: new THREE.Color(0x555c3a),
  rock: new THREE.Color(0x9c9789),
  rockPale: new THREE.Color(0xbdb6a4),
  rockDark: new THREE.Color(0x7b7264),
}

const FIELD_COLORS = [0x8fa257, 0xa9a862, 0x7d9346, 0xb5a56a, 0x9aa86b, 0x86995a].map((c) => new THREE.Color(c))
function hash2(ix: number, iy: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/**
 * The ground. `modern` swaps the ancient gulf for today's silted plain; the
 * mountain and the coastal strip are shared.
 */
export function buildTerrain(modern = false): THREE.Mesh {
  const hAtXZ = modern ? modernHeightAt : heightAt
  const nx = 760
  const nz = 460
  const w = EXTENT.xMax - EXTENT.xMin
  // z rows are spent unevenly: most of them across the coastal strip, where the
  // gates are a few metres wide, and the rest over the gulf and the mountain
  const zRow = (iz: number): number => {
    const u = iz / nz
    const seaEnd = 0.3
    const stripEnd = 0.7
    const z0 = -700
    const z1 = 80
    if (u < seaEnd) return EXTENT.zMin + (u / seaEnd) * (z0 - EXTENT.zMin)
    if (u < stripEnd) return z0 + ((u - seaEnd) / (stripEnd - seaEnd)) * (z1 - z0)
    return z1 + ((u - stripEnd) / (1 - stripEnd)) * (EXTENT.zMax - z1)
  }
  const positions = new Float32Array((nx + 1) * (nz + 1) * 3)
  const colors = new Float32Array((nx + 1) * (nz + 1) * 3)
  // UVs follow the grid, so a baked texture spends its texels where the rows are:
  // about 40% of it covers the few hundred metres of the coastal strip
  const uvs = new Float32Array((nx + 1) * (nz + 1) * 2)
  // bare rock and worn earth at each vertex, for the scanned ground textures
  const covers = new Float32Array((nx + 1) * (nz + 1) * 2)
  const cover = { rock: 0, dirt: 0 }
  for (let iz = 0; iz <= nz; iz++)
    for (let ix = 0; ix <= nx; ix++) uvs.set([ix / nx, iz / nz], (iz * (nx + 1) + ix) * 2)
  const col = new THREE.Color()
  const tmp = new THREE.Color()
  let p = 0
  for (let iz = 0; iz <= nz; iz++) {
    const z = zRow(iz)
    for (let ix = 0; ix <= nx; ix++) {
      const x = EXTENT.xMin + (ix / nx) * w
      positions[p] = x
      positions[p + 1] = hAtXZ(x, z)
      positions[p + 2] = z
      p += 3
    }
  }
  // colour by height and slope; slope comes from the grid itself
  const hAt = (ix: number, iz: number) => positions[(iz * (nx + 1) + ix) * 3 + 1]
  p = 0
  for (let iz = 0; iz <= nz; iz++) {
    const z = zRow(iz)
    const dz = (zRow(Math.min(nz, iz + 1)) - zRow(Math.max(0, iz - 1))) || 1
    for (let ix = 0; ix <= nx; ix++) {
      const x = EXTENT.xMin + (ix / nx) * w
      const y = positions[p + 1]
      const n = fbm(x * 0.004, z * 0.004, 3)
      const onPlain = modern && z < shoreline(x) + BEACH && z > modernShore(x) + BEACH
      if (onPlain) {
        // farmland: a patchwork of fields on the silt
        const f = hash2(Math.floor((x + 100000) / 170), Math.floor((z + 100000) / 130))
        col.copy(FIELD_COLORS[Math.floor(f * FIELD_COLORS.length)]).lerp(C.dry, 0.25 * n)
      } else if (y < 0) {
        col.copy(C.seabed).lerp(C.seabedDeep, smooth(0, -45, y))
        covers[(p / 3) * 2 + 1] = 1
      } else {
        const sx = (hAt(Math.min(nx, ix + 1), iz) - hAt(Math.max(0, ix - 1), iz)) / (2 * (w / nx))
        const sz = (hAt(ix, Math.min(nz, iz + 1)) - hAt(ix, Math.max(0, iz - 1))) / dz
        const slope = Math.hypot(sx, sz)
        coverAt(x, z, y, slope, cover)
        const broad = fbm(x * 0.013 + 3.3, z * 0.013, 3)
        col.copy(C.grass).lerp(C.dry, smooth(0.3, 0.75, broad))
        // the wooded mountain darkens with maquis and leaf litter between its trees
        col.lerp(C.scrub, smooth(12, 90, y) * smooth(0.36, 0.62, n) * 0.8)
        tmp.copy(C.sand).lerp(C.earth, smooth(1.2, 3.2, y))
        col.lerp(tmp, cover.dirt)
        tmp.copy(C.rock).lerp(C.rockPale, smooth(0.35, 0.7, n)).lerp(C.rockDark, smooth(0.55, 0.8, broad) * 0.7)
        col.lerp(tmp, cover.rock)
        col.lerp(C.rockPale, smooth(850, 1300, y) * 0.45)
        covers[(p / 3) * 2] = cover.rock
        covers[(p / 3) * 2 + 1] = cover.dirt
      }
      const grain = 0.9 + 0.2 * fbm(x * 0.035, z * 0.035, 2)
      colors[p] = col.r * grain
      colors[p + 1] = col.g * grain
      colors[p + 2] = col.b * grain
      p += 3
    }
  }
  const index = new Uint32Array(nx * nz * 6)
  let k = 0
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * (nx + 1) + ix
      const b = a + 1
      const c = a + nx + 1
      const dd = c + 1
      index[k++] = a
      index[k++] = c
      index[k++] = b
      index[k++] = b
      index[k++] = c
      index[k++] = dd
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setAttribute('cover', new THREE.BufferAttribute(covers, 2))
  geom.setIndex(new THREE.BufferAttribute(index, 1))
  geom.computeVertexNormals()
  const mat = groundMaterial()
  const mesh = new THREE.Mesh(geom, mat)
  // The ground takes the shadows of men, trees and walls but casts none of its
  // own: a camera-sized shadow map on a mountainside draws a striped, swimming
  // patch (it read as water), and its relief is already in the shading.
  mesh.receiveShadow = true
  mesh.name = modern ? 'terrain-today' : 'terrain-480bc'
  return mesh
}

/* ---------- ribbons and dashes on the ground ---------- */
type Ground = (x: number, z: number) => number

/** a flat strip following a polyline, draped on the ground */
function ribbon(xz: [number, number][], width: number, color: number, ground: Ground, lift = 0.4): THREE.Mesh {
  const pts = xz.map(([x, z]) => new THREE.Vector3(x, 0, z))
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5)
  const n = Math.max(8, Math.round(curve.getLength() / 25))
  const spaced = curve.getSpacedPoints(n)
  const pos = new Float32Array((n + 1) * 2 * 3)
  const idx: number[] = []
  const dir = new THREE.Vector3()
  for (let i = 0; i <= n; i++) {
    const a = spaced[Math.max(0, i - 1)]
    const b = spaced[Math.min(n, i + 1)]
    dir.subVectors(b, a).normalize()
    const px = -dir.z * width * 0.5
    const pz = dir.x * width * 0.5
    const c = spaced[i]
    const y = Math.max(ground(c.x, c.z), 0) + lift
    pos.set([c.x + px, y, c.z + pz, c.x - px, y, c.z - pz], i * 6)
    if (i < n) {
      const o = i * 2
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3)
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geom.setIndex(idx)
  geom.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
  return new THREE.Mesh(geom, mat)
}

/** a dashed line along z = f(x), draped on the ground: the ghost of a coastline */
function dashedAlongX(zOf: (x: number) => number, color: number, ground: Ground, lift: number, width = 7): THREE.Mesh {
  const segs: THREE.BufferGeometry[] = []
  const dash = 70
  const gap = 45
  for (let x = EXTENT.xMin; x < EXTENT.xMax; x += dash + gap) {
    const x1 = Math.min(EXTENT.xMax, x + dash)
    const z0 = zOf(x)
    const z1 = zOf(x1)
    const cx = (x + x1) / 2
    const cz = (z0 + z1) / 2
    const len = Math.hypot(x1 - x, z1 - z0)
    const y = Math.max(ground(cx, cz), 0) + lift
    const g = new THREE.BoxGeometry(len, 0.4, width)
      .rotateY(-Math.atan2(z1 - z0, x1 - x))
      .translate(cx, y, cz)
    segs.push(g)
  }
  const geom = mergeGeometries(segs, false)!
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.5,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  })
  return new THREE.Mesh(geom, mat)
}

/** what the 480 BC view shows of today: where the coast is now, drawn over the water */
export function buildModernCoastGhost(): THREE.Mesh {
  const m = dashedAlongX(modernShore, 0xf4e6c8, () => 0, 0.8, 9)
  m.name = 'ghost-modern-coast'
  return m
}

/** what the present-day view carries: the plain's features and the ghost of the ancient shore */
export function buildModernFeatures(): THREE.Group {
  const g = new THREE.Group()
  g.name = 'today'
  const ground = modernHeightAt
  g.add(ribbon(SPERCHEIOS_XZ, 48, 0x3b7591, ground, 0.25))
  g.add(ribbon(OLD_ROAD_XZ, 9, 0x5c5f63, ground, 0.5))
  g.add(ribbon(MOTORWAY_XZ, 24, 0x4b4f55, ground, 0.6))
  // the Leonidas monument: a plinth, a stele and a figure, roughly to scale
  const stone = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.7 })
  const [mx, mz] = MONUMENT
  const my = ground(mx, mz)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(22, 2, 9), stone)
  plinth.position.set(mx, my + 1, mz)
  const stele = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 3), stone)
  stele.position.set(mx, my + 4.5, mz + 2.5)
  const figure = new THREE.Mesh(new THREE.BoxGeometry(2.2, 6, 2.2), new THREE.MeshStandardMaterial({ color: 0x6b5a3e, roughness: 0.5, metalness: 0.4 }))
  figure.position.set(mx, my + 10, mz + 2.5)
  g.add(plinth, stele, figure)
  const ghost = dashedAlongX(shoreline, 0x2f8fc9, ground, 0.5, 9)
  ghost.name = 'ghost-ancient-shore'
  g.add(ghost)
  return g
}

/* ---------- sea ---------- */
export function buildSea(): THREE.Mesh {
  const geom = new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2)
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2c6a8a,
    roughness: 0.55,
    metalness: 0.05,
    transparent: true,
    opacity: 0.86,
  })
  const mesh = new THREE.Mesh(geom, mat)
  mesh.position.y = 0
  mesh.name = 'sea'
  return mesh
}

/* ---------- sky ---------- */
export function buildSky(): {
  mesh: THREE.Mesh
  uniforms: { top: { value: THREE.Color }; bottom: { value: THREE.Color }; fog: { value: THREE.Color }; sun: { value: THREE.Vector3 }; glow: { value: number } }
} {
  const uniforms = {
    top: { value: new THREE.Color(0x4a7fc4) },
    bottom: { value: new THREE.Color(0xcfe0f0) },
    fog: { value: new THREE.Color(0xcdd9e4) },
    sun: { value: new THREE.Vector3(.5,.3,.2).normalize() },
    glow: { value: 1 },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 fog; uniform vec3 sun; uniform float glow; varying vec3 vW;
      void main(){
        float h = normalize(vW).y;
        float t = pow(max(h + 0.05, 0.0), 0.55);
        vec3 c = mix(bottom, top, clamp(t, 0.0, 1.0));
        // dissolve into the fog at the horizon so sea and sky meet without a seam
        c = mix(fog, c, smoothstep(0.0, 0.14, h));
        vec3 ray = normalize(vW);
        float lightDot = max(0.0,dot(ray,sun));
        c += vec3(1.0,.62,.28)*pow(lightDot,18.0)*.22*glow;
        c += vec3(1.0,.88,.63)*smoothstep(.9994,.9998,lightDot)*1.8*glow;
        float cloud = sin(ray.x*21.0+sin(ray.z*17.0))*sin(ray.z*29.0+ray.x*12.0);
        c = mix(c, bottom*.9, smoothstep(.35,.82,cloud)*smoothstep(.04,.21,h)*(1.0-smoothstep(.3,.7,h))*.16);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(26000, 24, 12), mat)
  mesh.name = 'sky'
  return { mesh, uniforms }
}

/* ---------- the Anopaea path ---------- */
/** The Anopaea as a worn track draped on the ground, along the very points the
 * column walks: never a tube cutting across the hollows between its control
 * points. Drawn after the ground and never hiding what stands on it. */
export function buildPath(): THREE.Mesh {
  const { points, tangents } = anopaea
  const across = [-1.5, -0.5, 0.5, 1.5] // metres from the centre line
  const pos: number[] = []
  const index: number[] = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i], t = tangents[i]
    for (const d of across) {
      const x = p.x - t.z * d, z = p.z + t.x * d
      pos.push(x, heightAt(x, z) + PATH_LIFT, z)
    }
    if (i) {
      const a = (i - 1) * across.length, b = i * across.length
      for (let k = 0; k + 1 < across.length; k++) index.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1)
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setIndex(index)
  geom.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({
    color: 0xb59a70,
    emissive: 0x5b462b,
    emissiveIntensity: 0,
    roughness: 0.95,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geom, mat)
  mesh.renderOrder = 1
  mesh.name = 'anopaea'
  return mesh
}

/** how far the track sits above the analytic ground, clear of the coarser terrain mesh */
export const PATH_LIFT = 0.15

/* ---------- the hot springs ---------- */
/** Shallow mineral pools draped over the hollow by the middle gate: men who
 * stand in them wade, and a pool never floats over the ground or cuts
 * through legs. Drawn after the ground, never hiding what stands in it. */
export function buildSprings(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    color: 0x4a8580,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  for (const [x, z, r] of [
    [-215, -215, 9],
    [-195, -205, 6],
    [-232, -222, 5],
  ]) {
    const geom = new THREE.RingGeometry(0, r, 24, 6).rotateX(-Math.PI / 2)
    const p = geom.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(x + p.getX(i), z + p.getZ(i)) + 0.03)
    geom.computeVertexNormals()
    const m = new THREE.Mesh(geom, mat)
    m.position.set(x, 0, z)
    m.renderOrder = 1
    g.add(m)
  }
  g.name = 'springs'
  return g
}

/* ---------- lighting presets ---------- */
export interface LightPreset {
  sunDir: THREE.Vector3
  sunColor: THREE.Color
  sunIntensity: number
  hemiSky: THREE.Color
  hemiGround: THREE.Color
  hemiIntensity: number
  skyTop: THREE.Color
  skyBottom: THREE.Color
  fog: THREE.Color
  fogNear: number
  fogFar: number
  fires: number
}

const preset = (
  sun: [number, number, number],
  sunColor: number,
  sunIntensity: number,
  hemiSky: number,
  hemiGround: number,
  hemiIntensity: number,
  skyTop: number,
  skyBottom: number,
  fog: number,
  fogNear: number,
  fogFar: number,
  fires: number,
): LightPreset => ({
  sunDir: new THREE.Vector3(...sun).normalize(),
  sunColor: new THREE.Color(sunColor),
  sunIntensity,
  hemiSky: new THREE.Color(hemiSky),
  hemiGround: new THREE.Color(hemiGround),
  hemiIntensity,
  skyTop: new THREE.Color(skyTop),
  skyBottom: new THREE.Color(skyBottom),
  fog: new THREE.Color(fog),
  fogNear,
  fogFar,
  fires,
})

// the sun sits to the south (+z); dawn in the east (+x), dusk in the west (−x)
export const LIGHTS: Record<Lighting, LightPreset> = {
  day: preset([.55,.62,.3], 0xffe2ba, 3.1, 0x9ab7bb, 0x595941, 1.05, 0x396b7f, 0xd8d9c1, 0xaabbb6, 550, 8200, 0),
  // a low sun carries the dawn: the sky's fill stays dimmer and greyer than day's
  dawn: preset([0.9, 0.2, 0.3], 0xffb173, 1.9, 0xb89e8c, 0x3d3830, 0.5, 0x3a5c93, 0xffbd8c, 0xc9a58a, 1500, 9000, 0.35),
  dusk: preset([-0.9, 0.14, 0.28], 0xff8d4d, 1.6, 0xe9a888, 0x36302a, 0.75, 0x2f3a68, 0xff9f6a, 0xd99a7c, 1400, 9000, 0.6),
  // moonlight: some two stops under the day, cool, the pass lit by torches
  night: preset([-.3,.7,.5], 0x8fa9cf, .72, 0x4a5f7e, 0x151a22, .42, 0x071321, 0x263a50, 0x1d2b39, 180, 6200, 1),
}

const midShot = clonePresetLazy()
/**
 * The film's light at time t. Light and colour change as the keys say, but the
 * sun holds its place within a shot, where it would otherwise swing across the
 * sky in a few seconds and drag every shadow with it: it takes its direction
 * from the middle of the chapter, and moves only at the cuts.
 */
export function filmLight(t: number, out: LightPreset) {
  const key = interval(LIGHT_KEYS, t)
  lerpPreset(LIGHTS[key.from.light], LIGHTS[key.to.light], smoothstep(key.progress), out)
  const chapter = FILM_CHAPTERS.findLastIndex((c) => t >= c.time)
  const mid = (FILM_CHAPTERS[chapter].time + (FILM_CHAPTERS[chapter + 1]?.time ?? FILM_DURATION)) / 2
  const at = interval(LIGHT_KEYS, mid)
  const m = midShot()
  lerpPreset(LIGHTS[at.from.light], LIGHTS[at.to.light], smoothstep(at.progress), m)
  out.sunDir.copy(m.sunDir)
  return out
}

function clonePresetLazy() {
  let p: LightPreset | null = null
  return () => (p ??= clonePreset(LIGHTS.day))
}

export function lerpPreset(a: LightPreset, b: LightPreset, t: number, out: LightPreset) {
  out.sunDir.lerpVectors(a.sunDir, b.sunDir, t).normalize()
  out.sunColor.lerpColors(a.sunColor, b.sunColor, t)
  out.sunIntensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t
  out.hemiSky.lerpColors(a.hemiSky, b.hemiSky, t)
  out.hemiGround.lerpColors(a.hemiGround, b.hemiGround, t)
  out.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t
  out.skyTop.lerpColors(a.skyTop, b.skyTop, t)
  out.skyBottom.lerpColors(a.skyBottom, b.skyBottom, t)
  out.fog.lerpColors(a.fog, b.fog, t)
  out.fogNear = a.fogNear + (b.fogNear - a.fogNear) * t
  out.fogFar = a.fogFar + (b.fogFar - a.fogFar) * t
  out.fires = a.fires + (b.fires - a.fires) * t
}

export function clonePreset(p: LightPreset): LightPreset {
  return {
    sunDir: p.sunDir.clone(),
    sunColor: p.sunColor.clone(),
    sunIntensity: p.sunIntensity,
    hemiSky: p.hemiSky.clone(),
    hemiGround: p.hemiGround.clone(),
    hemiIntensity: p.hemiIntensity,
    skyTop: p.skyTop.clone(),
    skyBottom: p.skyBottom.clone(),
    fog: p.fog.clone(),
    fogNear: p.fogNear,
    fogFar: p.fogFar,
    fires: p.fires,
  }
}
