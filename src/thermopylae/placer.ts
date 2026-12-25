import * as THREE from 'three'

/** a stream of numbers from 0 to 1, the same for the same seed */
export const mulberry = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** model name -> column-major instance matrices */
export type Scatter = Record<string, Float32Array>

const UP = new THREE.Vector3(0, 1, 0)
/** Collects copies of models, each where and however it stands. */
export class Placer {
  private lists = new Map<string, number[]>()
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private tilt = new THREE.Quaternion()
  private p = new THREE.Vector3()
  private s = new THREE.Vector3()
  private axis = new THREE.Vector3()
  put(kind: string, x: number, y: number, z: number, turn: number, sx: number, sy = sx, sz = sx, lean = 0, leanTo = 0) {
    this.q.setFromAxisAngle(UP, turn)
    if (lean) this.q.premultiply(this.tilt.setFromAxisAngle(this.axis.set(Math.cos(leanTo), 0, Math.sin(leanTo)), lean))
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sy, sz))
    const list = this.lists.get(kind) ?? []
    list.push(...this.m.elements)
    this.lists.set(kind, list)
  }
  done(): Scatter {
    return Object.fromEntries([...this.lists].map(([k, v]) => [k, new Float32Array(v)]))
  }
}
