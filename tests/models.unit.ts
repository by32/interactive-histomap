import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { GROUPS } from '../src/thermopylae/script'
import type { RigJoints } from '../src/thermopylae/soldier'
import { Armies } from '../src/thermopylae/units'
import { UNIT_KEYS } from '../src/thermopylae/film'
import { at } from '../src/thermopylae/timeline'

// The soldiers modelled in Blender (scripts/blender/models.py) must keep the
// contract of the page's vertex rig in src/thermopylae/soldier.ts.
async function loadModels() {
  const file = readFileSync('public/thermopylae/models/soldiers.glb')
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const gltf = await new GLTFLoader().parseAsync(buffer, '')
  const meshes = new Map<string, THREE.BufferGeometry>()
  const rigs: unknown[] = []
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    meshes.set(m.name, m.geometry)
    rigs.push(m.userData.rig)
  })
  return Object.assign(meshes, { rigs })
}

test('every formation has a near and far model with the rig attributes', async () => {
  const meshes = await loadModels()
  for (const g of GROUPS) {
    for (const [lod, budget] of [['LOD0', 2500], ['LOD1', 540]] as const) {
      const geo = meshes.get(`${g.id}_${lod}`)
      expect(geo, `${g.id}_${lod}`).toBeTruthy()
      for (const name of ['position', 'normal', 'color', '_gait', '_metal', '_weight'])
        expect(geo!.getAttribute(name), `${g.id}_${lod}.${name}`).toBeTruthy()
      const tris = (geo!.index?.count ?? geo!.getAttribute('position').count) / 3
      expect(tris, `${g.id}_${lod} triangles`).toBeLessThanOrEqual(budget)
      // feet on the ground, about a man's height before the page's exaggeration
      geo!.computeBoundingBox()
      const b = geo!.boundingBox!
      expect(b.min.y).toBeGreaterThan(-0.05)
      expect(b.min.y).toBeLessThan(0.05)
      const weight = Array.from(geo!.getAttribute('_weight').array as Float32Array)
      expect(Math.min(...weight)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...weight)).toBeLessThanOrEqual(1)
      const gait = new Set(Array.from(geo!.getAttribute('_gait').array as Float32Array))
      // legs and arms on both sides, plus the spear and any shield, are rigged. A leg under a
      // robe carries less than the .85 from which the rig bends a knee, or it comes out through the cloth
      const robed = g.id === 'immortals', leg = robed ? Math.fround(.84) : 1
      for (const joint of [-2, -leg, leg, 2, 3]) expect(gait.has(joint), `${g.id}_${lod} gait ${joint}`).toBe(true)
      expect(gait.has(1), `${g.id}_${lod} bends his knees`).toBe(!robed)
      expect(gait.has(-3), `${g.id}_${lod} shield`).toBe(!robed)
    }
  }
})

test('a levy\'s tunics and trousers are marked for dyeing, and no one else\'s are', async () => {
  const meshes = await loadModels()
  for (const g of GROUPS) for (const lod of ['LOD0', 'LOD1']) {
    const metal = new Set(Array.from(meshes.get(`${g.id}_${lod}`)!.getAttribute('_metal').array as Float32Array))
    const levy = g.id === 'host' || g.id === 'medes'
    expect([metal.has(-1), metal.has(-2)], `${g.id}_${lod}`).toEqual([levy, levy])
    expect([...metal].filter((m) => m < 0 && m !== -1 && m !== -2)).toEqual([])
  }
})

/** The figure as a distant viewer sees it: the extent of the body and its
 * shield (not the spear or the hidden sword) and its mean colour by area. */
function appearance(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position'), c = geo.getAttribute('color'), gait = geo.getAttribute('_gait'), index = geo.index!
  const box = new THREE.Box3(), colour = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3()
  let area = 0
  for (let t = 0; t < index.count; t += 3) {
    const tri = [index.getX(t), index.getX(t + 1), index.getX(t + 2)]
    if (tri.some((v) => Math.abs(gait.getX(v)) > 2.5)) continue
    a.fromBufferAttribute(p, tri[0]); b.fromBufferAttribute(p, tri[1]); d.fromBufferAttribute(p, tri[2])
    box.expandByPoint(a).expandByPoint(b).expandByPoint(d)
    const s = b.sub(a).cross(d.sub(a)).length() / 2
    area += s
    for (const v of tri) colour.add(new THREE.Vector3(c.getX(v), c.getY(v), c.getZ(v)).multiplyScalar(s / 3))
  }
  return { size: box.getSize(new THREE.Vector3()), colour: colour.divideScalar(area) }
}

test('near and far models look alike, so figures do not change as the camera passes', async () => {
  const meshes = await loadModels()
  for (const g of GROUPS) {
    const near = appearance(meshes.get(`${g.id}_LOD0`)!), far = appearance(meshes.get(`${g.id}_LOD1`)!)
    for (const axis of ['x', 'y', 'z'] as const)
      expect(Math.abs(far.size[axis] / near.size[axis] - 1), `${g.id} ${axis} extent`).toBeLessThan(.08)
    const sum = (v: THREE.Vector3) => v.x + v.y + v.z
    expect(Math.abs(sum(far.colour) / sum(near.colour) - 1), `${g.id} brightness`).toBeLessThan(.08)
    for (const channel of ['x', 'y', 'z'] as const)
      expect(Math.abs(far.colour[channel] / sum(far.colour) - near.colour[channel] / sum(near.colour)), `${g.id} hue`).toBeLessThan(.02)
  }
})

test('the models carry the joints the rig turns them about', async () => {
  const { rigs } = await loadModels()
  expect(rigs.length).toBe(GROUPS.length * 2)
  for (const rig of rigs as RigJoints[]) {
    expect(rig.hip).toHaveLength(2)
    expect(rig.shoulder).toHaveLength(2)
    expect(rig.hand).toHaveLength(3)
    expect(rig.shield).toHaveLength(3)
    // a man's proportions: hips a little above half his height, shoulders near 0.8
    expect(rig.hip[0]).toBeGreaterThan(0.8)
    expect(rig.hip[0]).toBeLessThan(1.0)
    expect(rig.shoulder[0]).toBeGreaterThan(1.3)
    expect(rig.shoulder[0]).toBeLessThan(1.5)
    expect(rig.hand[1]).toBeGreaterThan(rig.hip[0])
    // +y is up and +z ahead, so a man's right hand is on -x
    expect(rig.hand[0], 'the spear is in the right hand').toBeLessThan(-0.2)
    expect(rig.shield[0], 'the shield hand is to the left of it').toBeGreaterThan(rig.hand[0] + 0.1)
    expect(rig.shield[1]).toBeGreaterThan(rig.hip[0])
  }
})

test('every man carries his spear on the right and his shield on the left', async () => {
  const meshes = await loadModels()
  for (const [name, geo] of meshes) {
    const p = geo.getAttribute('position'), gait = geo.getAttribute('_gait')
    // where a limb is across his body, above a height: the arms cross his front lower down
    const across = (joint: number, above = -1) => {
      let sum = 0, n = 0
      for (let i = 0; i < p.count; i++) if (gait.getX(i) === joint && p.getY(i) > above) { sum += p.getX(i); n++ }
      return sum / n
    }
    expect(across(3), `${name} spear`).toBeLessThan(-0.2)
    expect(across(2, 1.3), `${name} spear arm`).toBeLessThan(-0.1)
    expect(across(-2, 1.3), `${name} shield arm`).toBeGreaterThan(0.1)
    if (!name.startsWith('immortals')) expect(across(-3), `${name} shield`).toBeGreaterThan(0.1)
  }
})

test('the arms are joined to the body: no gap opens at the shoulder as they swing', async () => {
  const meshes = await loadModels()
  for (const [name, geo] of meshes) {
    const gait = geo.getAttribute('_gait'), index = geo.index!
    const joined = { 2: 0, [-2]: 0 } as Record<number, number>
    for (let t = 0; t < index.count; t += 3) {
      const g = [0, 1, 2].map((k) => gait.getX(index.getX(t + k)))
      for (const arm of [2, -2]) if (g.includes(arm) && g.some((v) => Math.abs(v) < 1.5)) joined[arm]++
    }
    // the garment runs from trunk to sleeve in one piece, all the way round
    for (const arm of [2, -2]) expect(joined[arm], `${name} arm ${arm}`).toBeGreaterThan(name.endsWith('LOD0') ? 15 : 6)
  }
})

test('the armies adopt the models and the film still samples', async () => {
  const meshes = await loadModels()
  for (const [name, g] of meshes) {
    for (const a of ['gait', 'metal', 'weight']) {
      g.setAttribute(a, g.getAttribute(`_${a}`))
      g.deleteAttribute(`_${a}`)
    }
    meshes.set(name, g)
  }
  const armies = new Armies()
  armies.useModels(meshes)
  armies.prepareFilm(UNIT_KEYS)
  armies.sampleFilm(at('advance', 10))
  for (const g of GROUPS) {
    const mesh = armies.root.getObjectByName(g.id) as THREE.InstancedMesh
    for (const a of ['gait', 'metal', 'weight', 'motion', 'battle']) expect(mesh.geometry.getAttribute(a), `${g.id}.${a}`).toBeTruthy()
    expect((mesh.geometry.getAttribute('motion') as THREE.InstancedBufferAttribute).count).toBe(g.count)
  }
})
