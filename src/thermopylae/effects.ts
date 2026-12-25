import * as THREE from 'three'
import { heightAt, drawnHeight, fbm } from './terrain'
import { GROUPS } from './script'
import { FILM_CHAPTERS } from './film'
import { FilmCamera } from './film-camera'
import { FILM_DURATION } from './timeline'
import { hash } from './battle'
import { SPRINGS } from './scene'
import type { LightPreset } from './scene'
import type { Armies } from './units'
import { paintFirelight } from './firelight'
import { SHADE, GLSL_SHADE } from './mountain-shade'

/**
 * What hangs in the air: dust off marching and fighting feet, smoke from the
 * camp fires, steam off the hot springs, and the flames themselves. Every puff
 * is worked out afresh from the clock (who stood where when it rose), so
 * scrubbing restores it exactly and Blender is handed the very same puffs.
 */
export const DUST = 0, SMOKE = 1, STEAM = 2
/** a puff of dust is this wide and this tall for its size (finish.py uses the same) */
export const DUST_SHAPE = [1.15, 0.62] as const
/** x, y, z, size (m), opacity, turn, kind, seed */
export const PUFF_STRIDE = 8
/** x, y, z, height (m), the fire's own number in 0..1 */
export const FLAME_STRIDE = 5
const DUST_SLOTS = 460
/** puffs of dust this near each other lie over the same men, metres; and the most opacity they may add up to */
const DUST_ROOM = 4, DUST_MOST = 0.25
// (the thickest of the camp with all the dust and steam there can be comes to some 2,010)
const MAX_PUFFS = 2048
/** a camp fire's smoke: how many puffs near by, how far off it can still be made out (m), and the cosine of the widest angle off the camera's line a picture can hold */
const COLUMN = 8, SMOKE_REACH = 1500, SMOKE_CONE = 0.5
const MAX_FLAMES = 1100
/** the breeze off the gulf, m/s */
const WIND = { x: 1.15, z: 0.55 }

/** a torch's stave: its length and how far off it can still be seen, metres (build.py hangs the same ones) */
const POLE = 1.35, POLE_REACH = 170, MAX_POLES = 240
/** how many pixels apart two distant torches must be to be told apart, and how much road lies between them, metres */
const TORCH_PIXELS = 11, TORCH_GAP = 2.8
/** One of every two torches goes out first, then one of every two that are left, and so on: how many rounds this one lasts. */
const lasts = (k: number) => {
  let round = 0
  for (let of = k; round < 8; round++, of >>= 1) if ((of & 1) !== (hash((of >> 1) * 7.3 + round * 31.7 + 5) < 0.5 ? 0 : 1)) break
  return round
}

export interface Moment {
  time: number
  film: boolean
  /** changes when the walkthrough moves to another step */
  scene: string
  eye: THREE.Vector3
  target: THREE.Vector3
  /** how far night has fallen, 0 to 1: the light preset's `fires` */
  fires: number
  /** metres a pixel spans, a metre from the eye */
  pixel: number
}

interface Candidate { army: number; man: number }

/** Works out the air's contents; `Effects` draws them and the exporter writes them down. */
export class Air {
  readonly puffs = new Float32Array(MAX_PUFFS * PUFF_STRIDE)
  readonly flames = new Float32Array(MAX_FLAMES * FLAME_STRIDE)
  puffCount = 0
  flameCount = 0
  /** puffs there was still room for once every camp fire had its smoke; below nothing, some went without */
  spare = 0
  private stirring: Candidate[] = []
  private known = ''
  private camera = new FilmCamera()
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()

  private armies: Armies
  private hearths: Float32Array

  constructor(armies: Armies, hearths: Float32Array) {
    this.armies = armies
    this.hearths = hearths
  }

  /** the men who might raise dust in this shot, front ranks and fighters several times over */
  private survey(m: Moment, from: number, to: number) {
    this.stirring = []
    const looks: THREE.Vector3[] = []
    if (m.film) for (const t of [from, (from + to) / 2, to - 0.05]) {
      const target = new THREE.Vector3()
      this.camera.sample(t, this.a, target)
      looks.push(target)
    } else looks.push(m.target.clone())
    GROUPS.forEach((g, army) => {
      const step = g.count > 1000 ? 3 : 1
      for (let man = 0; man < g.count; man += step) {
        let best = 0
        for (const [k, look] of looks.entries()) {
          const t = m.film ? [from, (from + to) / 2, to - 0.05][k] : m.time
          const { pace, fight, visible } = this.armies.figureAt(army, man, t, this.a)
          if (!visible || this.a.distanceTo(look) > 240) continue
          best = Math.max(best, fight > 0.9 ? 6 : fight > 0 ? 3 : pace > 0.3 ? 1 : 0)
        }
        for (let k = 0; k < best; k++) this.stirring.push({ army, man })
      }
    })
  }

  private puff(x: number, y: number, z: number, size: number, opacity: number, turn: number, kind: number, seed: number) {
    if (this.puffCount >= MAX_PUFFS || opacity < 0.004) return
    this.puffs.set([x, y, z, size, opacity, turn, kind, seed], this.puffCount++ * PUFF_STRIDE)
  }

  sample(m: Moment) {
    this.puffCount = this.flameCount = 0
    const t = m.time
    const chapter = FILM_CHAPTERS.findLastIndex((c) => t >= c.time)
    const from = m.film ? FILM_CHAPTERS[chapter].time : 0
    const to = m.film ? (FILM_CHAPTERS[chapter + 1]?.time ?? FILM_DURATION) : Infinity
    // a step and a chapter may share a name
    const scene = m.film ? `film-${FILM_CHAPTERS[chapter].id}` : m.scene
    if (scene !== this.known) { this.survey(m, from, to); this.known = scene }

    /* dust */
    if (this.stirring.length) for (let j = 0; j < DUST_SLOTS; j++) {
      const life = 3.6 + hash(j + 11) * 4.2
      const offset = hash(j + 17) * life
      const cycle = Math.floor((t + offset) / life)
      const born = cycle * life - offset, age = t - born, u = age / life
      const pick = hash(j * 3.7 + cycle * 13.1)
      const { army, man } = this.stirring[Math.floor(pick * this.stirring.length)]
      // what was already in the air when the shot began rose from where men stood then
      const { pace, fight, visible } = this.armies.figureAt(army, man, m.film ? Math.max(born, from) : t, this.a)
      if (!visible) continue
      const stir = Math.max(Math.min(1, pace / 1.8), fight * 0.95)
      if (stir < 0.05 || this.a.distanceTo(m.eye) > 420) continue
      const spread = hash(pick * 91 + 3) - 0.5
      const x = this.a.x + spread * 1.6 + WIND.x * age * (0.6 + hash(pick * 57) * 0.8)
      const z = this.a.z + (hash(pick * 31) - 0.5) * 1.6 + WIND.z * age * (0.6 + hash(pick * 43) * 0.8)
      const size = 1.1 + 4.2 * Math.pow(u, 0.6) * (0.7 + 0.6 * hash(pick * 77))
      const fade = Math.min(1, u * 7) * Math.pow(1 - u, 1.4)
      // the mountain path is leaf mould and rock: little rises from it
      const dry = this.a.y > 60 ? 0.3 : 1
      this.puff(x, Math.max(this.a.y, drawnHeight(x, z)) + 0.1 + size * 0.15 + 0.35 * u, z, size, 0.16 * stir * dry * fade, hash(pick * 19) * 6.28 + u * (spread > 0 ? 0.7 : -0.7), DUST, pick)
    }

    this.thin()

    /* steam off the hot springs */
    for (let j = 0; j < 34; j++) {
      const [sx, sz, r] = SPRINGS[j % SPRINGS.length]
      if (Math.hypot(sx - m.eye.x, sz - m.eye.z) > 900) break
      const life = 6 + hash(j + 211) * 5, offset = hash(j + 217) * life
      const cycle = Math.floor((t + offset) / life), u = (t + offset) / life - cycle, seed = hash(j * 5.3 + cycle * 7.9)
      const a = seed * 40, d = Math.sqrt(hash(seed * 83)) * r * 0.8, age = u * life
      const x = sx + Math.cos(a) * d + WIND.x * age * 0.8, z = sz + Math.sin(a) * d + WIND.z * age * 0.8
      this.puff(x, heightAt(sx, sz) + 0.4 + 6.5 * Math.pow(u, 0.8), z, 1.6 + 5 * u, 0.2 * Math.min(1, u * 5) * (1 - u), seed * 6.28 + u, STEAM, seed)
    }

    /* camp fires: flames by night, and their smoke at any hour */
    const smoking: [fire: number, away: number][] = []
    const look = this.b.copy(m.target).sub(m.eye).normalize()
    const reach = 500 + 6500 * Math.min(1, m.fires / 0.25)
    for (let f = 0; f < this.hearths.length; f += 3) {
      const x = this.hearths[f] - m.eye.x, y = this.hearths[f + 1] - m.eye.y, z = this.hearths[f + 2] - m.eye.z, d = Math.hypot(x, y, z)
      // the farthest burn low, so that none goes out at a stroke
      if (d < reach) this.flame(this.hearths[f], this.hearths[f + 1] + 0.12, this.hearths[f + 2], (1.0 + 0.5 * hash(f + 5)) * Math.min(1, (reach - d) / 90), hash(f + 23))
      // no room is spent on smoke behind the camera or well to the side of the picture
      if (d < SMOKE_REACH && x * look.x + y * look.y + z * look.z > d * SMOKE_CONE - 45) smoking.push([f, d])
    }
    smoking.sort((p, q) => p[1] - q[1])
    // Should there ever be too many, the farthest do without: `most` is where they begin.
    let room = MAX_PUFFS - this.puffCount, most = SMOKE_REACH
    for (const [, d] of smoking) if ((room -= d < 300 ? COLUMN : COLUMN / 2) < 0) { most = d; break }
    this.spare = room
    for (const [f, d] of smoking) {
      if (d >= most) break
      // a far column is half as many puffs, broader; it thins away towards the end of its reach
      const far = Math.min(1, Math.max(0, (d - 200) / 100)), seen = Math.min(1, (most - d) / (0.2 * most))
      for (let j = 0; j < COLUMN; j++) {
        const share = j % 2 ? 1 - far : 1 + 0.4 * far
        if (!share) continue
        const life = 13, offset = (j / COLUMN + hash(f + 3)) * life
        const cycle = Math.floor((t + offset) / life), u = (t + offset) / life - cycle, seed = hash(f * 1.7 + j * 9.1 + cycle * 3.3)
        const age = u * life
        this.puff(this.hearths[f] + WIND.x * age * (0.5 + u) + (seed - 0.5) * 3 * u, this.hearths[f + 1] + 1.2 + 25 * Math.pow(u, 0.85),
          this.hearths[f + 2] + WIND.z * age * (0.5 + u), (1.1 + 9 * u) * (j % 2 ? 1 : 1 + 0.35 * far), 0.32 * share * seen * Math.min(1, u * 9) * Math.pow(1 - u, 1.4), seed * 6.28 + u * 0.8, SMOKE, seed)
      }
    }
    if (m.fires > 0.05) {
      const torches = this.armies.torches
      for (let i = 0; i < torches.length; i += 3) {
        if (torches[i + 1] <= -1000) continue
        // Far off, where the next flame is only a few pixels away, one of every
        // two fades out, and then one of every two of those: a string of lights
        // stays a string, unevenly spaced, and never fuses into a rope.
        const least = Math.hypot(torches[i] - m.eye.x, torches[i + 1] - m.eye.y, torches[i + 2] - m.eye.z) * m.pixel * TORCH_PIXELS
        const bearer = Math.floor(i / 9) // one to a rank
        const kept = Math.min(1, Math.max(0, lasts(bearer) + 1 - Math.log2(Math.max(1, least / TORCH_GAP))))
        if (kept > 0) this.flame(torches[i], torches[i + 1] - 0.2, torches[i + 2], 0.62 * kept, hash(bearer + 301))
      }
    }

    this.farToNear(this.puffs, PUFF_STRIDE, this.puffCount, m.eye)
    this.farToNear(this.flames, FLAME_STRIDE, this.flameCount, m.eye)
  }

  /** Where few men run, the dust of the whole field would rise off their feet and swallow their legs: no spot holds more than so much. */
  private thin() {
    const p = this.puffs, n = this.puffCount
    const thick = Float32Array.from({ length: n }, (_, i) => {
      let sum = 0
      for (let k = 0; k < n; k++) {
        const near = 1 - Math.hypot(p[k * PUFF_STRIDE] - p[i * PUFF_STRIDE], p[k * PUFF_STRIDE + 2] - p[i * PUFF_STRIDE + 2]) / DUST_ROOM
        if (near > 0) sum += p[k * PUFF_STRIDE + 4] * near
      }
      return sum
    })
    for (let i = 0; i < n; i++) p[i * PUFF_STRIDE + 4] *= Math.min(1, DUST_MOST / thick[i])
  }

  /** so each lies over what is behind it */
  private farToNear(rows: Float32Array, stride: number, n: number, eye: THREE.Vector3) {
    const depth = Array.from({ length: n }, (_, i) => this.b.fromArray(rows, i * stride).distanceToSquared(eye))
    const sorted = depth.map((_, i) => i).sort((p, q) => depth[q] - depth[p])
    const copy = rows.slice(0, n * stride)
    sorted.forEach((i, k) => rows.set(copy.subarray(i * stride, (i + 1) * stride), k * stride))
  }

  private flame(x: number, y: number, z: number, height: number, own: number) {
    if (this.flameCount < MAX_FLAMES) this.flames.set([x, y, z, height, own], this.flameCount++ * FLAME_STRIDE)
  }
}

/** Four billows in one sheet: soft density with ragged edges, 8 bits. */
export const PUFF_SHEET = 256
let sheet: Uint8Array | null = null
export function puffSheet(): Uint8Array {
  if (sheet) return sheet
  const n = PUFF_SHEET, half = n / 2
  sheet = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cell = (i >= half ? 1 : 0) + (j >= half ? 2 : 0)
    const u = ((i % half) + 0.5) / half * 2 - 1, v = ((j % half) + 0.5) / half * 2 - 1
    const billow = fbm(u * 1.9 + cell * 17.3 + 40, v * 1.9 + cell * 5.1 + 40, 5)
    const r = Math.hypot(u, v) + (billow - 0.5) * 0.95
    const edge = Math.max(0, 1 - Math.max(Math.abs(u), Math.abs(v)) ** 4)
    const d = Math.max(0, Math.min(1, (0.92 - r) / 0.8))
    sheet[j * n + i] = Math.round(255 * d * d * (3 - 2 * d) * (0.45 + 0.9 * Math.max(0, billow - 0.12)) * edge * 0.98)
  }
  return sheet
}

const quad = () => {
  const g = new THREE.InstancedBufferGeometry()
  const p = new THREE.PlaneGeometry(1, 1)
  g.setIndex(p.index)
  g.setAttribute('position', p.getAttribute('position'))
  g.setAttribute('uv', p.getAttribute('uv'))
  g.instanceCount = 0
  return g
}
const instanced = (g: THREE.InstancedBufferGeometry, name: string, data: Float32Array, stride: number, size: number, offset: number, shared?: THREE.InstancedInterleavedBuffer) => {
  const buffer = shared ?? new THREE.InstancedInterleavedBuffer(data, stride).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer
  g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset))
  return buffer
}

/** Draws the air: lit billboards for dust, smoke and steam, burning ones for flame, and firelight on the ground. */
export class Effects {
  readonly root = new THREE.Group()
  readonly air: Air
  /** the staves the nearer torches burn on */
  private poles: THREE.InstancedMesh
  private at = new THREE.Vector3()
  private stand = new THREE.Matrix4()
  private puffMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private flameMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private puffBuffer: THREE.InstancedInterleavedBuffer
  private flameBuffer: THREE.InstancedInterleavedBuffer

  constructor(armies: Armies, hearths: Float32Array) {
    this.root.name = 'effects'
    this.air = new Air(armies, hearths)
    const map = new THREE.DataTexture(puffSheet(), PUFF_SHEET, PUFF_SHEET, THREE.RedFormat)
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.magFilter = THREE.LinearFilter
    map.generateMipmaps = true
    map.needsUpdate = true
    const fog = { fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1 } }
    const puffs = quad()
    this.puffBuffer = instanced(puffs, 'place', this.air.puffs, PUFF_STRIDE, 4, 0)
    instanced(puffs, 'look', this.air.puffs, PUFF_STRIDE, 4, 4, this.puffBuffer)
    this.puffMesh = new THREE.Mesh(puffs, new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, lit: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, ...SHADE, ...fog },
      transparent: true, depthWrite: false, fog: true,
      vertexShader: `
        attribute vec4 place, look;
        varying vec2 vUv, vAt; varying float vOpacity, vKind, vSun; varying vec3 vRay;
        #include <fog_pars_vertex>${GLSL_SHADE}
        void main() {
          float c = cos(look.y), s = sin(look.y);
          vec2 q = mat2(c, s, -s, c) * position.xy;
          // dust lies wider than it is tall: it hides a man's feet, not the man
          if (look.z < .5) q *= vec2(${DUST_SHAPE.join(', ')});
          vec4 mvPosition = viewMatrix * vec4(place.xyz, 1.0);
          // toward the eye by its own radius, so a puff wraps round what stands in it instead of being cut by it
          mvPosition.xyz += normalize(-mvPosition.xyz) * place.w * .35;
          mvPosition.xy += q * place.w;
          vRay = place.xyz - cameraPosition;
          vSun = sunAt(place.xyz);
          float cell = floor(look.w * 3.999);
          vUv = (uv * .96 + .02 + vec2(mod(cell, 2.0), floor(cell / 2.0))) * .5;
          vAt = position.xy * 2.0;
          // thin out right in front of the lens
          vOpacity = look.x * smoothstep(3.0, 14.0, length(mvPosition.xyz)); vKind = look.z;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 lit, shade, sunDir;
        varying vec2 vUv, vAt; varying float vOpacity, vKind, vSun; varying vec3 vRay;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          float d = texture2D(map, vUv).r;
          float a = d * vOpacity * 1.9;
          if (a < .003) discard;
          vec3 body = vKind < .5 ? vec3(.66, .55, .40) : vKind < 1.5 ? vec3(.40, .38, .36) : vec3(.93, .95, .96);
          // brighter toward the light, and glowing when the sun is behind it
          float up = .5 + .5 * dot(normalize(vec3(vAt, .6)), normalize((viewMatrix * vec4(sunDir, 0.0)).xyz));
          float through = pow(max(0.0, dot(normalize(vRay), sunDir)), 5.0) * (1.0 - d);
          gl_FragColor = vec4(body * (shade + lit * vSun * (up * .75 + through * 1.4)), min(a, .92));
          #include <fog_fragment>
        }`,
    }))
    this.puffMesh.frustumCulled = false
    this.puffMesh.renderOrder = 5
    this.puffMesh.name = 'air'

    const flames = quad()
    this.flameBuffer = instanced(flames, 'place', this.air.flames, FLAME_STRIDE, 4, 0)
    instanced(flames, 'own', this.air.flames, FLAME_STRIDE, 1, 4, this.flameBuffer)
    this.flameMesh = new THREE.Mesh(flames, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, strength: { value: 1 }, pixel: { value: 1 / 500 } },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec4 place; attribute float own; uniform float pixel;
        varying vec2 vAt, vDot; varying float vSeed, vFar, vKept, vDim;
        void main() {
          vSeed = own; vKept = smoothstep(0.0, .5, place.w);
          vec4 mv = viewMatrix * vec4(place.xyz + vec3(0.0, place.w * .5, 0.0), 1.0);
          float d = -mv.z;
          // from eight pixels tall down to three, the tongue of flame gives way to a point of light
          float tall = place.w / (d * pixel);
          vFar = 1.0 - smoothstep(3.0, 8.0, tall);
          // which never shrinks below what the eye can hold, but dims as it recedes
          float core = max(place.w * .26, d * pixel * 1.1);
          vDim = (.35 + 1.0 * own) * mix(.55, 1.0, smoothstep(.8, 4.0, tall));
          // the card spans four flame heights to hold the glow round it, or four cores each way round a point
          float across = max(place.w * 2.0 * step(vFar, .999), core * 4.0);
          vec2 at = position.xy * 2.0 * across;
          vAt = at / place.w;
          vDot = at / core;
          // a point stands clear of the head of the man who carries it
          mv.xyz += normalize(-mv.xyz) * 1.2 * vFar;
          mv.xy += at;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float time, strength;
        varying vec2 vAt, vDot; varying float vSeed, vFar, vKept, vDim;
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
          return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        void main() {
          float t = time * 2.2 + vSeed * 50.0;
          float v = vAt.y + .5;                    // 0 at the root, 1 at the tip
          float x = vAt.x + (n(vec2(vSeed * 9.0, v * 2.6 - t * 1.7)) - .5) * .42 * smoothstep(0.0, 1.0, v);
          float lick = v + (n(vec2(x * 5.0 + vSeed * 7.0, v * 3.0 - t * 2.4)) - .5) * .5;
          float w = .27 * sqrt(clamp(v * 5.0, 0.0, 1.0)) * (1.0 - smoothstep(.15, 1.0, lick));
          // no width, no flame: smoothstep between equal edges is 0 / 0, and one such pixel blooms into a flare
          float body = (1.0 - smoothstep(w * .35, w + .001, abs(x))) * step(0.001, w) * (1.0 - vFar);
          float flicker = .86 + .14 * n(vec2(t * 3.0, vSeed * 9.0));
          float halo = pow(max(0.0, 1.0 - length(vec2(vAt.x, vAt.y + .12)) / 1.9), 3.0) * .16 * (1.0 - vFar);
          // small, hot and soft-edged: bright enough to bloom, where a flat disc reads as a bead
          float r = length(vDot), glow = pow(max(0.0, 1.0 - r / 4.0), 3.0) * .12 * vFar;
          // taller than wide, white-hot only at the heart, with a red edge
          float s = vDot.x * vDot.x * 1.5 + vDot.y * vDot.y * .7;
          float heart = exp(-s * 2.6) * vFar, edge = exp(-s * 1.1) * vFar;
          vec3 hot = mix(vec3(1.0, .22, .03), vec3(1.0, .78, .34), smoothstep(.0, .8, body * (1.2 - v * .8)));
          vec3 colour = hot * body * 2.3 + vec3(1.0, .42, .12) * (halo + glow * vDim)
            + (vec3(1.0, .34, .07) * edge * 1.5 + vec3(1.0, .62, .26) * heart * 4.0) * vDim;
          float a = clamp(body * .85 + edge * .8, 0.0, 1.0);
          if (a + halo + glow < .003) discard;
          gl_FragColor = vec4(colour * flicker * strength, a * strength) * vKept;
        }`,
    }))
    this.flameMesh.frustumCulled = false
    this.flameMesh.renderOrder = 6
    this.flameMesh.name = 'flames'

    const stave = new THREE.CylinderGeometry(0.045, 0.035, POLE, 5).translate(0, -POLE / 2, 0)
    this.poles = new THREE.InstancedMesh(stave, new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.9 }), MAX_POLES)
    this.poles.frustumCulled = false
    this.poles.name = 'torch-staves'
    this.root.add(this.puffMesh, this.flameMesh, this.poles)
  }

  sample(m: Moment, light: LightPreset) {
    this.air.sample(m)
    const { puffMesh, flameMesh, air } = this
    puffMesh.geometry.instanceCount = air.puffCount
    this.puffBuffer.needsUpdate = true
    const u = puffMesh.material.uniforms
    u.lit.value.copy(light.sunColor).multiplyScalar(light.sunIntensity * 0.42)
    u.shade.value.copy(light.hemiSky).multiplyScalar(light.hemiIntensity * 0.42)
    u.sunDir.value.copy(light.sunDir)
    flameMesh.geometry.instanceCount = air.flameCount
    this.flameBuffer.needsUpdate = true
    flameMesh.material.uniforms.time.value = m.time
    flameMesh.material.uniforms.strength.value = Math.max(0.5, m.fires)
    flameMesh.material.uniforms.pixel.value = m.pixel
    // a stave is seen only near by; flames come far to near
    let staves = 0
    for (let i = air.flameCount - 1; i >= 0 && staves < MAX_POLES; i--) {
      const o = i * FLAME_STRIDE
      if (air.flames[o + 3] > 0.7 || m.eye.distanceTo(this.at.fromArray(air.flames, o)) > POLE_REACH) continue
      this.poles.setMatrixAt(staves++, this.stand.makeTranslation(this.at.x, this.at.y + 0.08, this.at.z))
    }
    this.poles.count = staves
    this.poles.instanceMatrix.needsUpdate = true
    paintFirelight(air.flames, FLAME_STRIDE, air.flameCount, m.eye, m.target, light, m.time)
  }
}
