import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  EXTENT,
  COUNTRY_REACH,
  BEACH,
  GRID,
  gridRow,
  heightAt,
  drawnHeight,
  cornerHeight,
  onTheMap,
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
import { cloudTexture } from './clouds'
import { FIRELIGHT, GLSL_FIRELIGHT } from './firelight'
import { shaded } from './mountain-shade'

/* ---------- terrain ---------- */
const C = {
  seabed: new THREE.Color(0x7d8f74),
  seabedDeep: new THREE.Color(0x3d5a5c),
  // late summer: shingle and pale dust, straw-dry grass, grey-green maquis, weathered limestone
  sand: new THREE.Color(0xa69879),
  earth: new THREE.Color(0x8f7a5a),
  grass: new THREE.Color(0x777350),
  dry: new THREE.Color(0xa1946f),
  scrub: new THREE.Color(0x646648),
  rock: new THREE.Color(0xa49e90),
  rockPale: new THREE.Color(0xc4bdac),
  rockDark: new THREE.Color(0x938a7b),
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
  const mesh = groundMesh(modern, GRID.nx, GRID.nz, (ix) => EXTENT.xMin + (ix / GRID.nx) * (EXTENT.xMax - EXTENT.xMin), gridRow)
  mesh.name = modern ? 'terrain-today' : 'terrain-480bc'
  return mesh
}

/** width of the strip that joins the map's close-set corners to the country's wide ones, metres */
const FRINGE = 18
/** the country takes every eighth column of the map's and every second row */
const EIGHTH = 8, SECOND = 2

/**
 * The country beyond the map, coarser the farther it lies, out to where the haze
 * takes it. Without it the plain ends in a ruled edge with open sea behind. Along
 * the map it is a fringe of narrow triangles that uses every corner of the map's
 * own edge: a coarser edge would stand over it or under it, and leave holes.
 */
export function buildCountry(modern = false): THREE.Mesh {
  const steps = [0]
  for (let d = FRINGE, step = FRINGE * 1.22; d < COUNTRY_REACH; d += step, step = Math.min(300, step * 1.22)) steps.push(d)
  const column = (ix: number) => EXTENT.xMin + (ix / GRID.nx) * (EXTENT.xMax - EXTENT.xMin)
  const xs = steps.map((d) => EXTENT.xMin - d).reverse(), zs: number[] = []
  for (let ix = EIGHTH; ix < GRID.nx; ix += EIGHTH) xs.push(column(ix))
  for (const d of steps) xs.push(EXTENT.xMax + d)
  for (let iz = 0; iz <= GRID.nz; iz += SECOND) zs.push(gridRow(iz))
  for (const d of steps) if (d && d < 9000) zs.push(EXTENT.zMax + d)
  const beside = (x: number, z: number, dx: number, dz: number) => x > EXTENT.xMin - dx && x < EXTENT.xMax + dx && z > EXTENT.zMin && z < EXTENT.zMax + dz
  const mesh = groundMesh(modern, xs.length - 1, zs.length - 1, (ix) => xs[ix], (iz) => zs[iz], (x, z) => beside(x, z, FRINGE, 0) || beside(x, z, 0, FRINGE))

  const parts = [mesh.geometry]
  // `at` numbers the corners of a strip two corners wide: along it, and 0 on the map's edge or 1 off it
  const fringe = (strip: THREE.Mesh, along: number, every: number, at: (i: number, off: 0 | 1) => number, turned: boolean) => {
    const index: number[] = []
    const add = (a: number, b: number, c: number) => index.push(a, ...(turned ? [c, b] : [b, c]))
    for (let i = 0; i < along; i += every) {
      const middle = i + every / 2
      for (let j = i; j < i + every; j++) add(at(j < middle ? i : i + every, 1), at(j + 1, 0), at(j, 0))
      add(at(i, 1), at(i + every, 1), at(middle, 0))
    }
    parts.push(strip.geometry.setIndex(index))
    strip.geometry.computeVertexNormals()
  }
  const { nx, nz } = GRID
  fringe(groundMesh(modern, nx, 1, column, (iz) => EXTENT.zMax + iz * FRINGE), nx, EIGHTH, (i, off) => off * (nx + 1) + i, false)
  fringe(groundMesh(modern, 1, nz, (ix) => EXTENT.xMin - FRINGE + ix * FRINGE, gridRow), nz, SECOND, (i, off) => i * 2 + 1 - off, false)
  fringe(groundMesh(modern, 1, nz, (ix) => EXTENT.xMax + ix * FRINGE, gridRow), nz, SECOND, (i, off) => i * 2 + off, true)
  mesh.geometry = mergeGeometries(parts)
  mesh.name = 'country'
  return mesh
}

/** Ground drawn over the given lines, but for the cells whose middle `without` names. */
function groundMesh(modern: boolean, nx: number, nz: number, xAt: (ix: number) => number, zRow: (iz: number) => number, without?: (x: number, z: number) => boolean): THREE.Mesh {
  const known = !modern && nx === GRID.nx && nz === GRID.nz && onTheMap()
  const hAtXZ = modern ? modernHeightAt : heightAt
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
      const x = xAt(ix)
      positions[p] = x
      positions[p + 1] = known ? cornerHeight(ix, iz) : hAtXZ(x, z)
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
      const x = xAt(ix)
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
        const dx = xAt(Math.min(nx, ix + 1)) - xAt(Math.max(0, ix - 1))
        const sx = (hAt(Math.min(nx, ix + 1), iz) - hAt(Math.max(0, ix - 1), iz)) / dx
        const sz = (hAt(ix, Math.min(nz, iz + 1)) - hAt(ix, Math.max(0, iz - 1))) / dz
        const slope = Math.hypot(sx, sz)
        coverAt(x, z, y, slope, cover)
        const broad = fbm(x * 0.013 + 3.3, z * 0.013, 3)
        col.copy(C.grass).lerp(C.dry, smooth(0.3, 0.75, broad))
        // the wooded mountain darkens with maquis and leaf litter between its trees
        col.lerp(C.scrub, smooth(12, 90, y) * smooth(0.36, 0.62, n) * 0.8)
        tmp.copy(C.sand).lerp(C.earth, smooth(1.2, 3.2, y))
        // stony grey where the soil is thin, darker where it is trodden damp
        const soil = fbm(x * 0.045 + 71, z * 0.045 + 13, 3)
        tmp.lerp(C.rockDark, smooth(0.5, 0.68, soil) * 0.55).lerp(C.scrub, smooth(0.46, 0.3, soil) * 0.4)
        col.lerp(tmp, cover.dirt)
        tmp.copy(C.rock).lerp(C.rockPale, smooth(0.35, 0.7, n)).lerp(C.rockDark, smooth(0.55, 0.8, broad) * 0.7)
        col.lerp(tmp, cover.rock)
        col.lerp(C.rockPale, smooth(850, 1300, y) * 0.45)
        covers[(p / 3) * 2] = cover.rock
        covers[(p / 3) * 2 + 1] = cover.dirt
      }
      const grain = 0.8 + 0.4 * fbm(x * 0.035, z * 0.035, 3)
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
      if (without?.((xAt(ix) + xAt(ix + 1)) / 2, (zRow(iz) + zRow(iz + 1)) / 2)) continue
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
  geom.setIndex(new THREE.BufferAttribute(k < index.length ? index.slice(0, k) : index, 1))
  geom.computeVertexNormals()
  const mat = groundMaterial()
  const mesh = new THREE.Mesh(geom, mat)
  // The ground takes the shadows of men, trees and walls but casts none of its
  // own: a camera-sized shadow map on a mountainside draws a striped, swimming
  // patch (it read as water), and its relief is already in the shading.
  mesh.receiveShadow = true
  return mesh
}

/* ---------- ribbons and dashes on the ground ---------- */
type Ground = (x: number, z: number) => number

/** a flat strip following a polyline, draped on the ground */
function ribbon(xz: [number, number][], width: number, color: number, ground: Ground, lift = 0.4): THREE.Mesh {
  const pts = xz.map(([x, z]) => new THREE.Vector3(x, 0, z))
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5)
  curve.arcLengthDivisions = Math.max(200, pts.length * 4)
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
    // the coarse country beyond the map stands up to a metre off the true height
    const y = Math.max(ground(c.x, c.z), 0) + lift + smooth(0, 150, Math.max(EXTENT.xMin - c.x, c.x - EXTENT.xMax))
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
  const ghost = dashedAlongX(shoreline, 0x2f8fc9, ground, 0.15, 9)
  ghost.name = 'ghost-ancient-shore'
  g.add(ghost)
  return g
}

/* ---------- sky ---------- */
export interface SkyUniforms {
  top: { value: THREE.Color }
  bottom: { value: THREE.Color }
  fog: { value: THREE.Color }
  sun: { value: THREE.Vector3 }
  glow: { value: number }
  /** the light on the clouds */
  lit: { value: THREE.Color }
  drift: { value: number }
}

export function buildSky(): { mesh: THREE.Mesh; uniforms: SkyUniforms } {
  const uniforms: SkyUniforms = {
    top: { value: LIGHTS.day.skyTop.clone() },
    bottom: { value: LIGHTS.day.skyBottom.clone() },
    fog: { value: LIGHTS.day.fog.clone() },
    sun: { value: LIGHTS.day.sunDir.clone() },
    glow: { value: 1 },
    lit: { value: new THREE.Color(1, 1, 1) },
    drift: { value: 0 },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, clouds: { value: cloudTexture() } },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 top, bottom, fog, sun, lit; uniform float glow, drift; uniform sampler2D clouds; varying vec3 vW;
      void main(){
        vec3 ray = normalize(vW);
        float h = ray.y;
        float t = pow(max(h + 0.03, 0.0), 0.5);
        vec3 c = mix(bottom, top, clamp(t * 1.12, 0.0, 1.0));
        float toSun = max(0.0, dot(ray, sun));
        c += lit * (pow(toSun, 7.0) * .10 + pow(toSun, 90.0) * .35) * glow;
        // the bearing wraps round: take the gradients from either side of the seam
        float bearing = atan(ray.z, ray.x) / 6.2831853 + drift;
        vec2 at = vec2(bearing, clamp(h, .004, .996));
        vec2 dx = dFdx(at), dy = dFdy(at); dx.x -= floor(dx.x + .5); dy.x -= floor(dy.x + .5);
        vec4 cloud = textureGrad(clouds, at, dx, dy);
        vec3 sunny = lit * (.62 + .5 * pow(toSun, 3.0)) + bottom * .28;
        vec3 shaded = lit * .22 + mix(bottom, top, .35) * .5;
        c = mix(c, mix(sunny, shaded, cloud.g * .85), cloud.r * smoothstep(.015, .13, h) * .92);
        c += lit * smoothstep(.99945, .9998, toSun) * 2.2 * glow * (1.0 - cloud.r);
        // dissolve into the haze at the horizon so sea and sky meet without a seam
        c = mix(fog, c, smoothstep(0.0, 0.11, h));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(26000, 48, 24), mat)
  mesh.name = 'sky'
  return { mesh, uniforms }
}

/* ---------- the Anopaea path ---------- */
/** The Anopaea as a worn track draped on the ground, along the very points the
 * column walks: never a tube cutting across the hollows between its control
 * points. Its edges fade into the hillside and it comes and goes as feet have
 * used it. Drawn after the ground and never hiding what stands on it. */
export function buildPath(): THREE.Mesh {
  const { points, tangents } = anopaea
  const across: [number, number][] = [[-1.9, 0], [-0.9, 1], [0, 0.8], [0.9, 1], [1.9, 0]] // metres from the centre line, and how worn
  const pos: number[] = [], shade: number[] = [], index: number[] = []
  // steps short enough to follow the mesh over its creases
  const STEPS = 4
  const p = new THREE.Vector3(), t = new THREE.Vector3()
  const count = (points.length - 1) * STEPS
  const earth = new THREE.Color(0xb59a70)
  for (let i = 0; i <= count; i++) {
    const k = Math.min(points.length - 2, Math.floor(i / STEPS)), u = i / STEPS - k
    p.lerpVectors(points[k], points[k + 1], u)
    t.lerpVectors(tangents[k], tangents[k + 1], u).normalize()
    const worn = 0.45 + 0.55 * smooth(0.32, 0.6, fbm(p.x * 0.045 + 6.1, p.z * 0.045, 2))
    for (const [d, on] of across) {
      const wide = d * (0.85 + 0.45 * fbm(p.x * 0.09, p.z * 0.09 + (d < 0 ? 3.7 : 9.1), 2))
      const x = p.x - t.z * wide, z = p.z + t.x * wide
      pos.push(x, drawnHeight(x, z) + PATH_LIFT, z)
      shade.push(earth.r, earth.g, earth.b, on * worn)
    }
    if (i) {
      const a = (i - 1) * across.length, b = i * across.length
      for (let m = 0; m + 1 < across.length; m++) index.push(a + m, b + m, a + m + 1, a + m + 1, b + m, b + m + 1)
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setAttribute('color', new THREE.Float32BufferAttribute(shade, 4))
  geom.setIndex(index)
  geom.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0x5b462b,
    emissiveIntensity: 0,
    roughness: 0.95,
    transparent: true,
    opacity: PATH_OPACITY,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
  })
  draped(mat)
  const mesh = new THREE.Mesh(geom, mat)
  mesh.renderOrder = 1
  mesh.name = 'anopaea'
  return mesh
}

/** how plainly the worn track shows, where no step is about it */
export const PATH_OPACITY = 0.5
/** how far the track sits above the ground, metres */
export const PATH_LIFT = 0.12

/** What lies in a thin skin on the ground takes the light the ground takes: the mountain's shade and the fires'. */
function draped<M extends THREE.MeshStandardMaterial>(material: M): M {
  shaded(material)
  const base = material.onBeforeCompile
  material.onBeforeCompile = (shader, r) => {
    base.call(material, shader, r)
    Object.assign(shader.uniforms, FIRELIGHT)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>' + GLSL_FIRELIGHT)
      // on a triangle thinner than a pixel the colours and the clearness stray outside their range, and spark
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor = clamp(diffuseColor, 0.0, 1.0);')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * firelight(vWhere);\n#include <opaque_fragment>')
  }
  material.customProgramCacheKey = () => 'draped-v1'
  return material
}

/* ---------- the hot springs ---------- */
/** x, z and radius of each pool, metres */
export const SPRINGS: readonly [number, number, number][] = [[-215, -215, 9], [-195, -205, 6], [-232, -222, 5]]
/** Shallow mineral pools draped over the hollow by the middle gate: men who
 * stand in them wade, and a pool never floats over the ground or cuts
 * through legs. Each has its own ragged outline, a pale crust where the water
 * thins, and no hard edge. Drawn after the ground, never hiding what stands in it. */
export function buildSprings(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  draped(mat)
  const water = new THREE.Color(0x4e6459), crust = new THREE.Color(0xb9ad8e), c = new THREE.Color()
  for (const [x, z, r] of SPRINGS) {
    const geom = new THREE.RingGeometry(0, r, 48, 14).rotateX(-Math.PI / 2)
    const p = geom.getAttribute('position') as THREE.BufferAttribute
    const shade = new Float32Array(p.count * 4)
    for (let i = 0; i < p.count; i++) {
      const out = Math.hypot(p.getX(i), p.getZ(i)) / r, a = Math.atan2(p.getZ(i), p.getX(i))
      const rim = 1 + 1.1 * (fbm(x + 1.6 * Math.cos(a), z + 1.6 * Math.sin(a), 3) - 0.5)
      p.setX(i, p.getX(i) * rim).setZ(i, p.getZ(i) * rim)
      p.setY(i, drawnHeight(x + p.getX(i), z + p.getZ(i)) + 0.03)
      c.copy(water).lerp(crust, smooth(0.55, 0.85, out))
      shade.set([c.r, c.g, c.b, 1 - smooth(0.66, 1, out)], i * 4)
    }
    geom.setAttribute('color', new THREE.BufferAttribute(shade, 4))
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
/** how brightly the clouds take the sun; by moonlight they barely show */
export const cloudLight = (p: LightPreset) => 0.3 * p.sunIntensity * (1 - 0.72 * Math.min(1, Math.max(0, (p.fires - 0.65) / 0.35)))

export const LIGHTS: Record<Lighting, LightPreset> = {
  day: preset([.55,.62,.3], 0xffeedb, 3.9, 0xb6c6da, 0x756a55, .8, 0x2c62a6, 0xbcd3e6, 0xb4c6d4, 600, 16500, 0),
  // a low sun carries the dawn: the sky's fill stays dimmer and greyer than day's
  dawn: preset([0.9, 0.2, 0.3], 0xffb173, 2.7, 0xa9a0ab, 0x3d3830, 0.62, 0x3b5f96, 0xf0bb94, 0xbfa99c, 900, 14500, 0.3),
  dusk: preset([-0.9, 0.14, 0.28], 0xff8d4d, 1.9, 0xc9a0a4, 0x36302a, 0.8, 0x2b3869, 0xf69d72, 0xcf9a86, 900, 12500, 0.6),
  // moonlight: some two stops under the day, cool, the pass lit by torches
  night: preset([-.3,.7,.5], 0x9ab4dc, .95, 0x55709a, 0x171c26, .3, 0x070f1f, 0x1e2b40, 0x182331, 250, 7000, 1),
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
