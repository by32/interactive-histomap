import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { heightAt } from './terrain'
import { LIGHTS } from './scene'
import { plantTrees, plantShrubs, plantStones, grassTiles, grassOf, GRASS_TILE } from './scatter'
import type { Scatter } from './placer'
import { unhurried } from './device'
import { stoneMaterial } from './ground'
import { asset } from './asset'
import { FIRELIGHT, GLSL_FIRELIGHT } from './firelight'
import { inMountainShade } from './mountain-shade'

/** Metres on a side of one patch of scenery: the unit that is culled and changes detail. */
const PATCH = 320

interface Patch {
  mesh: THREE.InstancedMesh
  near: THREE.BufferGeometry
  far: THREE.BufferGeometry
  centre: THREE.Vector3
  detailWithin: number
  seenWithin: number
}

const WIND = { value: 0 }
/** dry grass, linear */
export const STRAW = [0.21, 0.178, 0.083] as const
/** what each kind of plant's scan is multiplied by, and how far summer has turned it to straw; Blender uses the same */
export const FOLIAGE = {
  tree: { tint: [1.5, 1.5, 1.45], dry: 0.05 },
  shrub: { tint: [0.98, 1.02, 0.98], dry: 0.12 },
  grass1: { tint: [1, 1, 1], dry: 1 },
  grass2: { tint: [0.86, 0.9, 0.85], dry: 1 },
} as const

/**
 * Whether a plant's shadow lies on the ground beside it. The mountain itself
 * casts none, so off a ledge or a steep slope a bush's shadow would land by
 * itself on the plain far below.
 */
function throwsShadow(p: THREE.Vector3) {
  const { sunDir } = LIGHTS.day
  for (const d of [4, 12, 30]) {
    if (p.y - heightAt(p.x - sunDir.x * d, p.z - sunDir.z * d) > sunDir.y * d * 0.55 + 0.6) return false
  }
  // from high on the mountain the light may only come out into the open much further down
  if (p.y > 15) for (let d = 45; d < 420; d *= 1.3) {
    if (p.y - heightAt(p.x - sunDir.x * d, p.z - sunDir.z * d) > sunDir.y * d * 0.9 - 6) return false
  }
  return true
}

/** Leaf cards cut from the atlas and lit through; solid parts (trunks) carry uv -1. */
function leafMaterial(atlas: THREE.Texture, options: { sway: number; fade?: { value: THREE.Vector4 }; tint: readonly [number, number, number]; /** keeps thin blades from vanishing as they shrink */ hold?: number; /** lit as the ground it stands on is, not card by card */ upright?: boolean; /** how far summer has turned it to straw */ dry: number }) {
  const material = new THREE.MeshStandardMaterial({ map: atlas, color: new THREE.Color(...options.tint), vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, alphaTest: 0.38, envMapIntensity: options.upright ? 1 : 0.6 })
  material.alphaToCoverage = true
  const vertex = (source: string) => source
    .replace('#include <common>', `#include <common>\nuniform float wind;\nvarying float vSolid; varying float vLeafTint; varying float vTall; varying vec4 vStand;${options.fade ? '\nuniform vec4 fade;' : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSolid = step(uv.x, -.5); vTall = position.y;
      vec3 stand = instanceMatrix[3].xyz;
      float rise = position.y * length(instanceMatrix[1].xyz);
      vStand = vec4(stand.x, rise, stand.z, stand.y + rise);
      vLeafTint = fract(sin(dot(stand.xz, vec2(12.9898, 78.233))) * 43758.5453);
      ${options.fade ? 'transformed *= 1.0 - smoothstep(fade.z * .72, fade.z, distance(stand.xz, fade.xy));' : ''}
      transformed.xz += (1.0 - vSolid) * position.y * ${options.sway.toFixed(3)} * vec2(sin(wind * 1.3 + stand.x * .11 + position.x), cos(wind * 1.1 + stand.z * .13 + position.z));`)
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.38, side: THREE.DoubleSide })
  for (const m of [material, depth]) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.wind = WIND
      if (options.fade) shader.uniforms.fade = options.fade
      if (m === material) Object.assign(shader.uniforms, FIRELIGHT)
      shader.vertexShader = vertex(shader.vertexShader)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vSolid; varying float vLeafTint; varying float vTall; varying vec4 vStand;${m === material ? GLSL_FIRELIGHT : ''}`)
        // torches below light the undersides of a crown, less the higher it goes
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * firelight(vStand.xyz) * 1.6 * exp(-max(0.0, vStand.y - 3.0) / 4.5);\n#include <opaque_fragment>')
        // small leaves vanish in the mipmaps: hold their coverage as they shrink
        .replace('#include <map_fragment>', `
          vec4 leaf = texture2D(map, vMapUv);
          vec2 texel = vMapUv * vec2(textureSize(map, 0));
          float level = max(0.0, .5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
          leaf.a *= 1.0 + level * ${(options.hold ?? 0.28).toFixed(2)};
          float tone = dot(leaf.rgb, vec3(.25, .65, .1));
          leaf.rgb = ${options.upright
    // summer straw: the scan lends its light and dark, and a tuft is darker at its foot
    ? `mix(vec3(tone), vec3(1.0), .4) * mix(vec3(.8, .8, .7), vec3(2.1, 1.9, 1.45), smoothstep(0.0, .5, vTall)) * vec3(${STRAW.map((v) => v.toFixed(3)).join(', ')})`
    : `mix(leaf.rgb, tone * vec3(1.35, 1.05, .58), ${options.dry.toFixed(2)})`};
          diffuseColor *= mix(leaf, vec4(1.0), vSolid);`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vec3(.82 + .36 * vLeafTint, .88 + .2 * vLeafTint, .8 + .2 * vLeafTint);')
        // blades a pixel can't hold thin out into the ground behind them, where a hard cut would fill the tuft in
        .replace('#include <alphatest_fragment>', options.upright && m === material ? 'diffuseColor.a = smoothstep(.1, .75, diffuseColor.a);\nif (diffuseColor.a < .04) discard;' : '#include <alphatest_fragment>')
        // both faces of a leaf take the light the crown does, and some comes through
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\nnormal = ${options.upright ? 'normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)' : 'normalize(vNormal)'};`)
      if (m === material) inMountainShade(shader, 'vStand.xwz')
    }
    m.customProgramCacheKey = () => `leaf-v10-${options.sway}-${options.hold}-${Boolean(options.fade)}-${m.type}`
  }
  return { material, depth }
}

/** how far the grass reaches from the middle of the view, metres, and the most tufts drawn */
const MEADOW = 104, TUFTS = 20000
interface Look { material: THREE.Material; depth?: THREE.Material }

/** Trees, shrubs, stones and grass: the scans, planted where scatter.ts says. */
export class Scenery {
  readonly root = new THREE.Group()
  private patches: Patch[] = []
  private grass: THREE.InstancedMesh | null = null
  private fade = { value: new THREE.Vector4(0, 0, 1, 0) }
  /** the tile the meadow is centred on, the tiles it needs, those still to be planted, and every one planted so far */
  private meadow = ''
  private wanted: [number, number][] = []
  private missing: [number, number][] = []
  private tiles = new Map<string, Float32Array>()

  constructor() {
    this.root.name = 'scenery'
  }

  /** for a device that cannot keep up: no grass, and the simple models at half the distance */
  frugal = false

  /** whether each frame waits for all its grass, however long that takes: for recording */
  atOnce = false

  /** the wind's clock, seconds */
  set time(t: number) { WIND.value = t }

  async load(light: boolean) {
    const [gltf, atlas] = await Promise.all([
      new GLTFLoader().loadAsync(asset('scenery/scenery.glb')),
      new THREE.TextureLoader().loadAsync(asset('scenery/foliage.webp')),
    ])
    atlas.colorSpace = THREE.SRGBColorSpace
    atlas.flipY = false
    atlas.anisotropy = 4
    const models = new Map<string, THREE.BufferGeometry>()
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) models.set(o.name, (o as THREE.Mesh).geometry) })
    const crown = leafMaterial(atlas, { sway: 0.006, ...FOLIAGE.tree })
    const maquis = leafMaterial(atlas, { sway: 0.02, ...FOLIAGE.shrub })
    const stone = stoneMaterial(0xc2b8a2, 1.1)
    // a few milliseconds at a time, for the film may be playing already
    const plant = async (what: () => Generator<void, Scatter>, look: Look, detailWithin: number, seenWithin: number) =>
      unhurried(this.plant(await unhurried(what()), models, look, detailWithin, seenWithin))
    await plant(plantTrees, crown, light ? 160 : 330, Infinity)
    await plant(plantShrubs, maquis, light ? 90 : 190, light ? 900 : 1900)
    await plant(plantStones, { material: stone }, light ? 70 : 150, light ? 500 : 1100)
    if (light) return
    const blades = leafMaterial(atlas, { sway: 0.09, fade: this.fade, ...FOLIAGE.grass1, hold: 0.12, upright: true })
    this.grass = new THREE.InstancedMesh(models.get('grass1_LOD0')!, blades.material, TUFTS)
    this.grass.count = 0
    this.grass.frustumCulled = false
    this.grass.receiveShadow = true
    this.grass.name = 'grass'
    this.root.add(this.grass)
  }

  private* plant(scatter: Scatter, models: Map<string, THREE.BufferGeometry>, look: Look, detailWithin: number, seenWithin: number): Generator<void, void> {
    for (const [kind, matrices] of Object.entries(scatter)) {
      const near = models.get(`${kind}_LOD0`), far = models.get(`${kind}_LOD1`)
      if (!near || !far) throw new Error(`the scenery has no ${kind}`)
      const cells = new Map<string, number[]>()
      const p = new THREE.Vector3()
      for (let i = 0; i < matrices.length; i += 16) {
        p.set(matrices[i + 12], matrices[i + 13], matrices[i + 14])
        const key = `${Math.floor(p.x / PATCH)},${Math.floor(p.z / PATCH)}${throwsShadow(p) ? ',shadow' : ''}`
        const list = cells.get(key) ?? []
        list.push(i)
        cells.set(key, list)
      }
      for (const [key, list] of cells) {
        yield
        const mesh = new THREE.InstancedMesh(far, look.material, list.length)
        list.forEach((i, j) => mesh.instanceMatrix.array.set(matrices.subarray(i, i + 16), j * 16))
        mesh.receiveShadow = true
        mesh.castShadow = key.endsWith('shadow')
        if (look.depth) mesh.customDepthMaterial = look.depth
        mesh.computeBoundingSphere()
        mesh.name = kind
        this.root.add(mesh)
        this.patches.push({ mesh, near, far, centre: mesh.boundingSphere!.center, detailWithin, seenWithin })
      }
    }
  }

  /** Choose each patch's detail for this camera, and keep the grass planted where it looks. */
  update(camera: THREE.Vector3, target: THREE.Vector3) {
    for (const p of this.patches) {
      const d = Math.max(0, camera.distanceTo(p.centre) - p.mesh.boundingSphere!.radius)
      p.mesh.visible = d < (this.frugal ? p.seenWithin / 2 : p.seenWithin)
      p.mesh.geometry = d < p.detailWithin && !this.frugal ? p.near : p.far
    }
    if (!this.grass) return
    // the patch of ground in view: between the eye's foot and what it looks at, and nearer the eye
    const away = Math.hypot(target.x - camera.x, target.z - camera.z)
    const k = Math.min(1, 55 / Math.max(1, away))
    const x = camera.x + (target.x - camera.x) * k, z = camera.z + (target.z - camera.z) * k
    const above = camera.y - Math.max(0, heightAt(x, z))
    this.grass.visible = above < 130 && !this.frugal
    if (!this.grass.visible) return
    this.fade.value.set(x, z, MEADOW - GRASS_TILE, 0)
    const cx = Math.floor(x / GRASS_TILE), cz = Math.floor(z / GRASS_TILE), centre = `${cx},${cz}`
    if (centre !== this.meadow) {
      this.meadow = centre
      this.wanted = grassTiles((cx + 0.5) * GRASS_TILE, (cz + 0.5) * GRASS_TILE, MEADOW)
      this.missing = this.wanted.filter(([tx, tz]) => !this.tiles.has(`${tx},${tz}`))
      // kept for a while, lest a camera that turns back wait for them again
      if (this.tiles.size > 1500) {
        const near = new Set(this.wanted.map(([tx, tz]) => `${tx},${tz}`))
        for (const id of this.tiles.keys()) if (!near.has(id)) this.tiles.delete(id)
      }
    } else if (!this.missing.length) return
    // As the eye moves, the new tiles at the rim are planted a few to a frame,
    // the nearest first, while they are still faded out. After a cut they are all wanted now.
    const cut = this.missing.length > this.wanted.length / 2
    const since = performance.now()
    let done = 0
    while (done < this.missing.length && (cut || this.atOnce || performance.now() - since < 2)) {
      const [tx, tz] = this.missing[done++]
      this.tiles.set(`${tx},${tz}`, grassOf(tx, tz))
    }
    this.missing.splice(0, done)
    const into = this.grass.instanceMatrix.array as Float32Array
    let n = 0
    for (const [tx, tz] of this.wanted) {
      const tufts = this.tiles.get(`${tx},${tz}`)
      if (!tufts) continue
      if (n + tufts.length > into.length) break
      into.set(tufts, n)
      n += tufts.length
    }
    this.grass.count = n / 16
    this.grass.instanceMatrix.clearUpdateRanges()
    this.grass.instanceMatrix.addUpdateRange(0, n)
    this.grass.instanceMatrix.needsUpdate = true
  }
}
