import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { heightAt, shoreline, cliffFoot } from './terrain'
import { mulberry, camps } from './scatter'
import { stoneMaterial } from './ground'
import { shaded } from './mountain-shade'

/** A box whose corners have been knocked about, flat-shaded: one undressed stone. */
function stone(rnd: () => number, w: number, h: number, d: number, knock: number) {
  const g = new THREE.BoxGeometry(w, h, d)
  const p = g.attributes.position as THREE.BufferAttribute
  const moved = new Map<string, number[]>()
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i) > 0}${p.getY(i) > 0}${p.getZ(i) > 0}`
    if (!moved.has(key)) moved.set(key, [0, 1, 2].map(() => (rnd() - 0.5) * knock))
    const [x, y, z] = moved.get(key)!
    p.setXYZ(i, p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z)
  }
  const flat = g.toNonIndexed()
  flat.computeVertexNormals()
  flat.deleteAttribute('uv')
  return flat
}

const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
  const n = g.attributes.position.count
  const colours = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colours.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return g
}

/** The Phocian wall: undressed limestone laid dry in rough courses around a rubble core. */
export function buildWall(): THREE.Mesh {
  const rnd = mulberry(480)
  const x = 60
  const z0 = shoreline(x) + 4
  const z1 = cliffFoot(x) + 14
  const gate = (z0 + z1) / 2
  const thick = 2.7
  const parts: THREE.BufferGeometry[] = []
  const tone = new THREE.Color()
  const lay = (cx: number, cy: number, cz: number, w: number, h: number, d: number) => {
    const g = stone(rnd, w, h, d, 0.17).rotateX((rnd() - 0.5) * 0.09).rotateY((rnd() - 0.5) * 0.09).translate(cx, cy, cz)
    const v = 0.72 + rnd() * 0.42
    parts.push(paint(g, tone.setRGB(v, v * (0.95 + rnd() * 0.05), v * (0.86 + rnd() * 0.09))))
  }
  for (const [a, b] of [[z0, gate - 2.6], [gate + 2.6, z1]]) {
    for (let z = a; z < b; z += 1.3) {
      // the rubble core, never quite as high as the facing
      const len = Math.min(1.3, b - z)
      const base = heightAt(x, z + len / 2)
      const g = stone(rnd, thick - 0.7, 3.3, len + 0.1, 0.25).translate(x, base + 1.1, z + len / 2)
      parts.push(paint(g, tone.setRGB(0.5, 0.47, 0.42)))
    }
    for (let course = 0; course < 6; course++) {
      const h = 0.52
      for (const side of [-1, 1]) {
        for (let z = a + rnd() * 0.3; z < b - 0.2;) {
          const len = Math.min(0.55 + rnd() * 0.85, b - z)
          // the top course has lost stones here and there
          if (course < 5 || rnd() > 0.3) {
            const base = heightAt(x, z + len / 2) - 0.35
            const batter = course * 0.05
            lay(x + side * (thick / 2 - 0.3 - batter + rnd() * 0.09), base + (course + 0.5) * h, z + len / 2, 0.62, h + 0.05, len + 0.03)
          }
          z += len
        }
      }
    }
    // capping slabs, and the squared ends either side of the gateway
    for (let z = a; z < b; z += 1.1 + rnd() * 0.6) if (rnd() > 0.12) lay(x + (rnd() - 0.5) * 0.3, heightAt(x, z) + 2.86, z + 0.5, thick - 0.6 + rnd() * 0.4, 0.3, 1.0 + rnd() * 0.35)
    const end = a === z0 ? b : a
    for (let course = 0; course < 6; course++) for (const o of [-0.8, 0, 0.8])
      lay(x + o, heightAt(x, end) - 0.35 + (course + 0.5) * 0.52, end, 0.84, 0.55, 0.6)
  }
  const material = stoneMaterial(0xc4baa2, 2.3)
  material.vertexColors = true
  const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = 'wall'
  return mesh
}

/** A ridge tent of heavy cloth on two poles: it sags between them and flares at the pegs. */
export function tentGeometry(): THREE.BufferGeometry {
  const long = 5.2, wide = 3.5, high = 2.35
  const nu = 6, nv = 5
  const pos: number[] = [], idx: number[] = []
  for (const side of [-1, 1]) {
    const base = pos.length / 3
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv // v: ridge to ground
      const sag = Math.sin(u * Math.PI)
      const z = (u - 0.5) * long * (1 + 0.08 * v)
      const across = wide / 2 * (v - 0.16 * Math.sin(v * Math.PI) - 0.07 * sag * Math.sin(v * Math.PI))
      const y = high * (1 - v) * (1 - 0.09 * sag * (1 - v)) - 0.05 * v
      pos.push(side * across, y, z)
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = base + i * (nv + 1) + j, b = a + nv + 1
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1)
      else idx.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  // the back is closed; the front is laced across all but a dark gap
  const wallAt = (z: number, from: number, to: number) => {
    const b = pos.length / 3
    pos.push(0, high * 0.99, z, from, -0.04, z * 1.06, to, -0.04, z * 1.06)
    if (z < 0) idx.push(b, b + 2, b + 1)
    else idx.push(b, b + 1, b + 2)
  }
  wallAt(-long / 2, -wide / 2, wide / 2)
  wallAt(long / 2, -wide / 2, -0.35)
  wallAt(long / 2, 0.3, wide / 2)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** undyed linen and wool, goat hair, and here and there a Persian dye */
const CLOTH = [0xa89a7c, 0x9b8c70, 0x8a7c66, 0xb0a287, 0x776a58, 0x92876f, 0x7a4b3c, 0x5f6a63]
export function tentTints(count: number): Float32Array {
  const rnd = mulberry(77)
  const out = new Float32Array(count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < count; i++) {
    c.setHex(CLOTH[Math.floor(rnd() ** 1.3 * CLOTH.length)]).multiplyScalar(0.8 + rnd() * 0.35)
    out.set([c.r, c.g, c.b], i * 3)
  }
  return out
}

/** Stones round a bed of ash with charred logs across it. */
export function hearthGeometry(): THREE.BufferGeometry {
  const rnd = mulberry(31)
  const parts: THREE.BufferGeometry[] = []
  const c = new THREE.Color()
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2
    const v = 0.24 + rnd() * 0.14
    parts.push(paint(stone(rnd, 0.32, 0.26, 0.24, 0.1).rotateY(-a).translate(Math.cos(a) * 0.72, 0.07, Math.sin(a) * 0.72), c.setRGB(v, v * 0.96, v * 0.88)))
  }
  const ash = new THREE.CircleGeometry(0.95, 14).rotateX(-Math.PI / 2).translate(0, 0.04, 0).toNonIndexed()
  ash.deleteAttribute('uv')
  parts.push(paint(ash, c.setRGB(0.055, 0.05, 0.046)))
  for (let k = 0; k < 4; k++) {
    const log = new THREE.CylinderGeometry(0.055, 0.075, 0.95, 5).rotateZ(1.15).translate(0.16, 0.19, 0).rotateY(k * 1.6 + rnd()).toNonIndexed()
    log.deleteAttribute('uv')
    parts.push(paint(log, c.setRGB(0.05, 0.036, 0.026)))
  }
  return mergeGeometries(parts, false)!
}

export interface Camp {
  root: THREE.Group
  tents: THREE.InstancedMesh
  hearths: THREE.InstancedMesh
  /** x, y, z of each fire on the ground */
  fires: Float32Array
}

export function buildCamps(): Camp {
  const { tents: matrices, fires } = camps()
  const count = matrices.length / 16
  const cloth = shaded(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }))
  const tents = new THREE.InstancedMesh(tentGeometry(), cloth, count)
  tents.instanceMatrix.array.set(matrices)
  tents.instanceColor = new THREE.InstancedBufferAttribute(tentTints(count), 3)
  tents.castShadow = tents.receiveShadow = true
  tents.name = 'tents'
  const hearths = new THREE.InstancedMesh(hearthGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), fires.length / 3)
  const m = new THREE.Matrix4()
  for (let i = 0; i < fires.length / 3; i++) hearths.setMatrixAt(i, m.makeRotationY(i * 2.4).setPosition(fires[i * 3], fires[i * 3 + 1], fires[i * 3 + 2]))
  hearths.receiveShadow = true
  hearths.name = 'hearths'
  const root = new THREE.Group()
  root.name = 'camps'
  root.add(tents, hearths)
  return { root, tents, hearths, fires }
}
