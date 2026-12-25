import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { asset } from './asset'
import { shaded } from './mountain-shade'
import { support, standing, type GearSet, type Piece } from './support'
import { BEACH, modernHeightAt, shoreline } from './terrain'

/** how many times its own size away a thing is still drawn in full, and how many before it is too small to see */
const DETAIL = 34, SEEN = 620

/** Tents, wagons, beasts, boats and stores: the models of gear.glb, where support.ts stands them. */
export class Gear {
  readonly root = new THREE.Group()
  /** for a device that cannot keep up: the simple models but for what is close by, and small things gone sooner */
  frugal = false
  /** for a browser that must be asked for each piece by itself (Firefox has no WEBGL_multi_draw): small things gone sooner */
  oneByOne = false
  private batch: THREE.BatchedMesh | null = null
  private pieces: Piece[] = []
  private near: number[] = []
  private far: number[] = []
  /** how big each piece is, metres from its middle to its farthest corner */
  private reach: number[] = []
  /** what each piece is drawn as now: 0 not at all, 1 simply, 2 in full */
  private drawn = new Uint8Array(0)
  private sets = new Set<GearSet>()
  private today = false

  constructor() {
    this.root.name = 'gear'
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync(asset('scenery/gear.glb'))
    const models = new Map<string, THREE.BufferGeometry>()
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) models.set(o.name, (o as THREE.Mesh).geometry) })
    this.useModels(models)
  }

  useModels(models: Map<string, THREE.BufferGeometry>) {
    this.pieces = support().pieces
    const kinds = [...new Set(this.pieces.map((p) => p.model))]
    const shapes = kinds.flatMap((kind) => ['LOD0', 'LOD1'].map((lod) => {
      const g = models.get(`${kind}_${lod}`)
      if (!g) throw new Error(`the gear has no ${kind}`)
      g.computeVertexNormals()
      g.computeBoundingSphere()
      return g
    }))
    const count = (of: (g: THREE.BufferGeometry) => number) => shapes.reduce((n, g) => n + of(g), 0)
    const material = shaded(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, envMapIntensity: 0.8 }), true)
    const batch = new THREE.BatchedMesh(this.pieces.length, count((g) => g.attributes.position.count), count((g) => g.index!.count), material)
    batch.sortObjects = false
    batch.castShadow = batch.receiveShadow = true
    batch.name = 'gear'
    const ids = shapes.map((g) => batch.addGeometry(g))
    const tint = new THREE.Color()
    for (const p of this.pieces) {
      const k = kinds.indexOf(p.model) * 2
      this.near.push(ids[k]); this.far.push(ids[k + 1])
      const { center, radius } = shapes[k].boundingSphere!
      this.reach.push((center.length() + radius) * p.scale)
      const i = batch.addInstance(ids[k + 1])
      batch.setMatrixAt(i, standing(p))
      batch.setColorAt(i, tint.setRGB(...p.tint))
      batch.setVisibleAt(i, false)
    }
    this.drawn = new Uint8Array(this.pieces.length)
    this.batch = batch
    this.root.add(batch)
  }

  /** shows these sets and no others */
  show(sets: readonly GearSet[]) {
    if (sets.length !== this.sets.size || sets.some((s) => !this.sets.has(s))) this.sets = new Set(sets)
  }

  /** whether a set is there to be seen: asked for, and its models come */
  shows(set: GearSet) {
    return this.batch !== null && this.sets.has(set)
  }

  /** today's plain lies higher than the beach of 480 BC, and no boat comes near */
  standOnToday(on: boolean) {
    if (this.today === on) return
    this.today = on
    if (this.batch) this.pieces.forEach((p, i) => {
      if (p.z < shoreline(p.x) + BEACH) this.batch!.setMatrixAt(i, standing(on ? { ...p, y: Math.max(p.y, modernHeightAt(p.x, p.z)) } : p))
    })
  }

  /** Chooses how each piece is drawn for this camera. */
  update(eye: THREE.Vector3) {
    const { batch, drawn, reach, pieces } = this
    if (!batch) return
    const seen = this.frugal || this.oneByOne ? SEEN / 3 : SEEN, close = this.frugal ? DETAIL / 5 : DETAIL
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i], size = reach[i]
      const away = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
      const there = this.sets.has(p.set) && !(this.today && (p.set === 'galley' || p.set === 'boats' || p.model === 'boat2'))
      const how = !there || away > size * seen ? 0 : away < size * close ? 2 : 1
      if (how === drawn[i]) continue
      if (!how !== !drawn[i]) batch.setVisibleAt(i, how > 0)
      if (how) batch.setGeometryIdAt(i, how === 2 ? this.near[i] : this.far[i])
      drawn[i] = how
    }
  }
}
