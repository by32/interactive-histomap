import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { heightAt } from './terrain'
import { trees, shrubs, stones, grassAround, GRASS_TILE, type Scatter } from './scatter'
import { stoneMaterial } from './ground'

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

/** Leaf cards cut from the atlas and lit through; solid parts (trunks) carry uv -1. */
function leafMaterial(atlas: THREE.Texture, options: { sway: number; fade?: { value: THREE.Vector4 }; tint: THREE.ColorRepresentation }) {
  const material = new THREE.MeshStandardMaterial({ map: atlas, color: options.tint, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, alphaTest: 0.38, envMapIntensity: 0.6 })
  material.alphaToCoverage = true
  const vertex = (source: string) => source
    .replace('#include <common>', `#include <common>\nuniform float wind;\nvarying float vSolid; varying float vLeafTint;${options.fade ? '\nuniform vec4 fade;' : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSolid = step(uv.x, -.5);
      vec3 stand = instanceMatrix[3].xyz;
      vLeafTint = fract(sin(dot(stand.xz, vec2(12.9898, 78.233))) * 43758.5453);
      ${options.fade ? 'transformed *= 1.0 - smoothstep(fade.z * .72, fade.z, distance(stand.xz, fade.xy));' : ''}
      transformed.xz += (1.0 - vSolid) * position.y * ${options.sway.toFixed(3)} * vec2(sin(wind * 1.3 + stand.x * .11 + position.x), cos(wind * 1.1 + stand.z * .13 + position.z));`)
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.38, side: THREE.DoubleSide })
  for (const m of [material, depth]) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.wind = WIND
      if (options.fade) shader.uniforms.fade = options.fade
      shader.vertexShader = vertex(shader.vertexShader)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vSolid; varying float vLeafTint;')
        // small leaves vanish in the mipmaps: hold their coverage as they shrink
        .replace('#include <map_fragment>', `
          vec4 leaf = texture2D(map, vMapUv);
          vec2 texel = vMapUv * vec2(textureSize(map, 0));
          float level = max(0.0, .5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
          leaf.a *= 1.0 + level * .28;
          diffuseColor *= mix(leaf, vec4(1.0), vSolid);`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vec3(.82 + .36 * vLeafTint, .88 + .2 * vLeafTint, .8 + .2 * vLeafTint);')
        // both faces of a leaf take the light the crown does, and some comes through
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
    }
    m.customProgramCacheKey = () => `leaf-v1-${options.sway}-${Boolean(options.fade)}-${m.type}`
  }
  return { material, depth }
}

/** Trees, shrubs, stones and grass: the scans, planted where scatter.ts says. */
export class Scenery {
  readonly root = new THREE.Group()
  private patches: Patch[] = []
  private grass: THREE.InstancedMesh[] = []
  private fade = { value: new THREE.Vector4(0, 0, 1, 0) }
  private planted = ''

  constructor() {
    this.root.name = 'scenery'
  }

  /** the wind's clock, seconds */
  set time(t: number) { WIND.value = t }

  async load(base: string, light: boolean) {
    const [gltf, atlas] = await Promise.all([
      new GLTFLoader().loadAsync(`${base}scenery.glb`),
      new THREE.TextureLoader().loadAsync(`${base}foliage.webp`),
    ])
    atlas.colorSpace = THREE.SRGBColorSpace
    atlas.flipY = false
    atlas.anisotropy = 4
    const models = new Map<string, THREE.BufferGeometry>()
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) models.set(o.name, (o as THREE.Mesh).geometry) })
    const crown = leafMaterial(atlas, { sway: 0.006, tint: 0xa9ab8a })
    const maquis = leafMaterial(atlas, { sway: 0.02, tint: 0x9a9c80 })
    const blades = leafMaterial(atlas, { sway: 0.09, fade: this.fade, tint: 0xe2cf9c })
    const stone = stoneMaterial(0xaba693, 1.1)
    this.plant(trees(), models, crown, light ? 160 : 330, Infinity)
    this.plant(shrubs(), models, maquis, light ? 90 : 190, light ? 900 : 1900)
    this.plant(stones(), models, { material: stone }, light ? 70 : 150, light ? 500 : 1100)
    if (!light) for (const kind of ['grass1', 'grass2']) {
      const mesh = new THREE.InstancedMesh(models.get(`${kind}_LOD0`)!, blades.material, 16000)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.name = kind
      this.grass.push(mesh)
      this.root.add(mesh)
    }
  }

  private plant(scatter: Scatter, models: Map<string, THREE.BufferGeometry>, look: { material: THREE.Material; depth?: THREE.Material }, detailWithin: number, seenWithin: number) {
    for (const [kind, matrices] of Object.entries(scatter)) {
      const near = models.get(`${kind}_LOD0`), far = models.get(`${kind}_LOD1`)
      if (!near || !far) throw new Error(`the scenery has no ${kind}`)
      const cells = new Map<string, number[]>()
      for (let i = 0; i < matrices.length; i += 16) {
        const key = `${Math.floor(matrices[i + 12] / PATCH)},${Math.floor(matrices[i + 14] / PATCH)}`
        const list = cells.get(key) ?? []
        list.push(i)
        cells.set(key, list)
      }
      for (const list of cells.values()) {
        const mesh = new THREE.InstancedMesh(far, look.material, list.length)
        list.forEach((i, j) => mesh.instanceMatrix.array.set(matrices.subarray(i, i + 16), j * 16))
        mesh.castShadow = mesh.receiveShadow = true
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
      p.mesh.visible = d < p.seenWithin
      p.mesh.geometry = d < p.detailWithin ? p.near : p.far
    }
    if (!this.grass.length) return
    // the patch of ground in view: between the eye's foot and what it looks at, and nearer the eye
    const away = Math.hypot(target.x - camera.x, target.z - camera.z)
    const k = Math.min(1, 55 / Math.max(1, away))
    const x = camera.x + (target.x - camera.x) * k, z = camera.z + (target.z - camera.z) * k
    const above = camera.y - Math.max(0, heightAt(x, z))
    const show = above < 130
    for (const g of this.grass) g.visible = show
    if (!show) return
    const radius = 104
    const cx = (Math.floor(x / GRASS_TILE) + 0.5) * GRASS_TILE, cz = (Math.floor(z / GRASS_TILE) + 0.5) * GRASS_TILE
    this.fade.value.set(x, z, radius - GRASS_TILE, 0)
    const id = `${cx},${cz}`
    if (id === this.planted) return
    this.planted = id
    const tufts = grassAround(cx, cz, radius)
    for (const g of this.grass) {
      const m = tufts[g.name]
      g.count = Math.min(16000, m ? m.length / 16 : 0)
      if (m) (g.instanceMatrix.array as Float32Array).set(m.subarray(0, g.count * 16))
      g.instanceMatrix.needsUpdate = true
    }
  }
}
