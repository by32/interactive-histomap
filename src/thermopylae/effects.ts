import * as THREE from 'three'
import { heightAt, fbm } from './terrain'
import { GROUPS } from './script'
import { FILM_CHAPTERS } from './film'
import { FilmCamera } from './film-camera'
import { FILM_DURATION } from './timeline'
import { hash } from './battle'
import { SPRINGS } from './scene'
import type { LightPreset } from './scene'
import type { Armies } from './units'

/**
 * What hangs in the air: dust off marching and fighting feet, smoke from the
 * camp fires, steam off the hot springs, and the flames themselves. Every puff
 * is worked out afresh from the clock (who stood where when it rose), so
 * scrubbing restores it exactly and Blender is handed the very same puffs.
 */
export const DUST = 0, SMOKE = 1, STEAM = 2
/** x, y, z, size (m), opacity, turn, kind, seed */
export const PUFF_STRIDE = 8
/** x, y, z, height (m) */
export const FLAME_STRIDE = 4
const DUST_SLOTS = 460
const MAX_PUFFS = 1100
const MAX_FLAMES = 1100
const MAX_POOLS = 260
/** the breeze off the gulf, m/s */
const WIND = { x: 1.15, z: 0.55 }

/** what a distant flame spans, metres for each metre away, and how much road each needs to be seen apart from the next */
const TORCH_ARC = 0.0085, TORCH_GAP = 2.2
/** how many times a number halves evenly */
const halvings = (k: number) => k ? 31 - Math.clz32(k & -k) : 8

export interface Moment {
  time: number
  film: boolean
  /** changes when the walkthrough moves to another step */
  scene: string
  eye: THREE.Vector3
  target: THREE.Vector3
  /** how far night has fallen, 0 to 1: the light preset's `fires` */
  fires: number
}

interface Candidate { army: number; man: number }

/** Works out the air's contents; `Effects` draws them and the exporter writes them down. */
export class Air {
  readonly puffs = new Float32Array(MAX_PUFFS * PUFF_STRIDE)
  readonly flames = new Float32Array(MAX_FLAMES * FLAME_STRIDE)
  puffCount = 0
  flameCount = 0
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
    const scene = m.film ? FILM_CHAPTERS[chapter].id : m.scene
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
      this.puff(x, Math.max(this.a.y, heightAt(x, z)) + 0.25 + size * 0.24 + 0.5 * u, z, size, 0.42 * stir * dry * fade, hash(pick * 19) * 6.28 + u * (spread > 0 ? 0.7 : -0.7), DUST, pick)
    }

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
    const near: number[] = []
    for (let f = 0; f < this.hearths.length; f += 3) {
      const d = Math.hypot(this.hearths[f] - m.eye.x, this.hearths[f + 1] - m.eye.y, this.hearths[f + 2] - m.eye.z)
      if (d < (m.fires > 0.05 ? 7000 : 500)) this.flame(this.hearths[f], this.hearths[f + 1] + 0.12, this.hearths[f + 2], 1.0 + 0.5 * hash(f + 5))
      if (d < 1500) near.push(f, d)
    }
    const order = Array.from({ length: near.length / 2 }, (_, k) => k).sort((p, q) => near[p * 2 + 1] - near[q * 2 + 1]).slice(0, 64)
    for (const k of order) {
      const f = near[k * 2]
      for (let j = 0; j < 7; j++) {
        const life = 13, offset = (j / 7 + hash(f + 3)) * life
        const cycle = Math.floor((t + offset) / life), u = (t + offset) / life - cycle, seed = hash(f * 1.7 + j * 9.1 + cycle * 3.3)
        const age = u * life
        this.puff(this.hearths[f] + WIND.x * age * (0.5 + u) + (seed - 0.5) * 3 * u, this.hearths[f + 1] + 1.2 + 17 * Math.pow(u, 0.85),
          this.hearths[f + 2] + WIND.z * age * (0.5 + u), 1 + 7.5 * u, 0.2 * Math.min(1, u * 9) * Math.pow(1 - u, 1.6), seed * 6.28 + u * 0.8, SMOKE, seed)
      }
    }
    if (m.fires > 0.05) {
      const torches = this.armies.torches
      for (let i = 0; i < torches.length; i += 3) {
        if (torches[i + 1] <= -1000) continue
        // Far off, where the least a flame can show is wider than the gap to the
        // next, every other torch fades out, and then every other one of those:
        // a string of lights stays a string and never fuses into a rope.
        const least = Math.hypot(torches[i] - m.eye.x, torches[i + 1] - m.eye.y, torches[i + 2] - m.eye.z) * TORCH_ARC
        const kept = Math.min(1, Math.max(0, halvings(i / 3) + 1 - Math.log2(Math.max(1, least / TORCH_GAP))))
        if (kept > 0) this.flame(torches[i], torches[i + 1] - 0.2, torches[i + 2], 0.62 * kept)
      }
    }

    // far to near, so each lies over what is behind it
    const n = this.puffCount
    const depth = Array.from({ length: n }, (_, i) => {
      const o = i * PUFF_STRIDE
      return this.b.set(this.puffs[o], this.puffs[o + 1], this.puffs[o + 2]).distanceToSquared(m.eye)
    })
    const sorted = depth.map((_, i) => i).sort((p, q) => depth[q] - depth[p])
    const copy = this.puffs.slice(0, n * PUFF_STRIDE)
    sorted.forEach((i, k) => this.puffs.set(copy.subarray(i * PUFF_STRIDE, (i + 1) * PUFF_STRIDE), k * PUFF_STRIDE))
  }

  private flame(x: number, y: number, z: number, height: number) {
    if (this.flameCount < MAX_FLAMES) this.flames.set([x, y, z, height], this.flameCount++ * FLAME_STRIDE)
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
  private puffMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private flameMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private pools: THREE.InstancedMesh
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
      uniforms: { map: { value: map }, lit: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, ...fog },
      transparent: true, depthWrite: false, fog: true,
      vertexShader: `
        attribute vec4 place, look;
        varying vec2 vUv, vAt; varying float vOpacity, vKind; varying vec3 vRay;
        #include <fog_pars_vertex>
        void main() {
          float c = cos(look.y), s = sin(look.y);
          vec2 q = mat2(c, s, -s, c) * position.xy;
          vec4 mvPosition = viewMatrix * vec4(place.xyz, 1.0);
          // toward the eye by its own radius, so a puff wraps round what stands in it instead of being cut by it
          mvPosition.xyz += normalize(-mvPosition.xyz) * place.w * .35;
          mvPosition.xy += q * place.w;
          vRay = place.xyz - cameraPosition;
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
        varying vec2 vUv, vAt; varying float vOpacity, vKind; varying vec3 vRay;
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
          gl_FragColor = vec4(body * (shade + lit * (up * .75 + through * 1.4)), min(a, .92));
          #include <fog_fragment>
        }`,
    }))
    this.puffMesh.frustumCulled = false
    this.puffMesh.renderOrder = 5
    this.puffMesh.name = 'air'

    const flames = quad()
    this.flameBuffer = instanced(flames, 'place', this.air.flames, FLAME_STRIDE, 4, 0)
    this.flameMesh = new THREE.Mesh(flames, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, strength: { value: 1 }, pixel: { value: 1 / 500 } },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec4 place; uniform float pixel;
        varying vec2 vAt; varying float vSeed, vFar, vKept;
        void main() {
          vKept = smoothstep(0.0, .5, place.w);
          vec4 mv = viewMatrix * vec4(place.xyz + vec3(0.0, place.w * .5, 0.0), 1.0);
          float d = -mv.z;
          // a distant fire never shrinks below a point the eye can hold
          float least = d * pixel * 3.2;
          float size = max(place.w, least);
          vFar = smoothstep(place.w * .5, place.w * 2.0, least);
          // the card is four flame heights across to hold the glow round it
          mv.xy += position.xy * size * mix(4.0, 2.0, vFar);
          vAt = position.xy * mix(4.0, 2.0, vFar);
          vSeed = fract(sin(dot(floor(place.xz * .5 + place.w * 7.0), vec2(12.9898, 78.233))) * 43758.5453);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float time, strength;
        varying vec2 vAt; varying float vSeed, vFar, vKept;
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
          float r = length(vec2(vAt.x, vAt.y + .12));
          float flicker = .86 + .14 * n(vec2(t * 3.0, vSeed * 9.0));
          float halo = pow(max(0.0, 1.0 - r / 1.9), 3.0) * .16 * (1.0 - vFar);
          float dot_ = pow(max(0.0, 1.0 - r), 1.5) * vFar;
          vec3 hot = mix(vec3(1.0, .22, .03), vec3(1.0, .78, .34), smoothstep(.0, .8, body * (1.2 - v * .8)));
          vec3 colour = hot * body * 2.3 + vec3(1.0, .42, .12) * halo + vec3(1.0, .55, .2) * dot_ * 1.25;
          float a = clamp(body * .85 + dot_ * .8, 0.0, 1.0);
          if (a + halo < .003) discard;
          gl_FragColor = vec4(colour * flicker * strength, a * strength) * vKept;
        }`,
    }))
    this.flameMesh.frustumCulled = false
    this.flameMesh.renderOrder = 6
    this.flameMesh.name = 'flames'

    // the ground a fire lights: a soft pool of its colour laid on the slope
    const pool = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.pools = new THREE.InstancedMesh(pool, new THREE.ShaderMaterial({
      uniforms: { strength: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
      vertexShader: `varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vAt; uniform float strength; void main() { float r = dot(vAt, vAt); float g = max(0.0, 1.0 - r); gl_FragColor = vec4(vec3(.17, .072, .022) * g * g * strength, 1.0); }`,
    }), MAX_POOLS)
    this.pools.frustumCulled = false
    this.pools.count = 0
    this.pools.renderOrder = 2
    this.pools.name = 'firelight'
    this.root.add(this.pools, this.puffMesh, this.flameMesh)
  }

  sample(m: Moment, light: LightPreset, pixel: number) {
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
    flameMesh.material.uniforms.pixel.value = pixel
    this.light(m)
  }

  private light(m: Moment) {
    const material = this.pools.material as THREE.ShaderMaterial
    this.pools.visible = m.fires > 0.05
    if (!this.pools.visible) return
    material.uniforms.strength.value = m.fires * (0.93 + 0.07 * Math.sin(m.time * 9))
    const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3()
    let count = 0
    const f = this.air.flames
    for (let i = 0; i < this.air.flameCount && count < MAX_POOLS; i++) {
      const x = f[i * 4], z = f[i * 4 + 2]
      if (Math.hypot(x - m.eye.x, f[i * 4 + 1] - m.eye.y, z - m.eye.z) > 420) continue
      const e = 2
      n.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize()
      matrix.compose(p.set(x, heightAt(x, z), z).addScaledVector(n, 0.3), q.setFromUnitVectors(up, n), s.setScalar(f[i * 4 + 3] > 0.8 ? 8 : 5.2))
      this.pools.setMatrixAt(count++, matrix)
    }
    this.pools.count = count
    this.pools.instanceMatrix.needsUpdate = true
  }
}
