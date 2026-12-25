import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { Armies } from '../src/thermopylae/units'
import { FILM_CHAPTERS, UNIT_KEYS } from '../src/thermopylae/film'
import { FilmCamera } from '../src/thermopylae/film-camera'
import { FILM_DURATION, at, ending } from '../src/thermopylae/timeline'
import { GROUPS, STAGES } from '../src/thermopylae/script'
import { drawnHeight } from '../src/thermopylae/terrain'
import { shrubs, trees } from '../src/thermopylae/scatter'
import { GALLEY, MODELS, inTheWay, setsAt, setsOfStep, support, type GearModel, type GearSet } from '../src/thermopylae/support'

/** the meshes of gear.glb: how far each reaches, and how many triangles it has */
function meshes() {
  const raw = readFileSync('public/thermopylae/scenery/gear.glb')
  const doc = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString())
  return new Map<string, { min: number[]; max: number[]; triangles: number }>(doc.meshes.map((m: { name: string; primitives: { attributes: { POSITION: number }; indices: number }[] }) => {
    const { min, max } = doc.accessors[m.primitives[0].attributes.POSITION]
    return [m.name, { min, max, triangles: doc.accessors[m.primitives[0].indices].count / 3 }]
  }))
}

test('every model of the camps is there, near and far, and covers the ground it is laid out by', () => {
  const made = meshes()
  for (const [name, [side, back, front]] of Object.entries(MODELS)) {
    const near = made.get(`${name}_LOD0`)!, far = made.get(`${name}_LOD1`)!
    expect(near && far, name).toBeTruthy()
    expect(far.triangles, name).toBeLessThan(near.triangles / 3)
    // the court stands on the dais, and has its ground
    if (name === 'court') continue
    const reach = [Math.max(-near.min[0], near.max[0]), -near.min[2], near.max[2]]
    ;[side, back, front].forEach((claimed, k) => {
      expect(reach[k], `${name}, ${['side', 'back', 'front'][k]}`).toBeLessThan(claimed + 0.15)
      expect(reach[k], `${name}, ${['side', 'back', 'front'][k]}`).toBeGreaterThan(claimed - 0.45)
    })
  }
  expect(new Set(support().pieces.map((p) => p.model))).toEqual(new Set(Object.keys(MODELS) as GearModel[]))
})

test('nothing in the camps hangs over its ground or lies under the sea', () => {
  for (const p of support().pieces) {
    if (p.model === 'galley') continue
    expect(p.y, `${p.model} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeGreaterThan(0.2)
    expect(p.y - drawnHeight(p.x, p.z), `${p.model} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(0.05)
  }
})

const m = new THREE.Matrix4()
/** the men who stand in a tent, a wagon, a boat */
function amiss(armies: Armies, sets: readonly GearSet[]) {
  const found: string[] = []
  for (const g of GROUPS) {
    const mesh = armies.root.getObjectByName(g.id) as THREE.InstancedMesh
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      const [x, z] = [m.elements[12], m.elements[14]]
      if (Math.hypot(m.elements[0], m.elements[1], m.elements[2]) > 0.05 && inTheWay(x, z, sets)) found.push(`${g.id} ${i} at ${x.toFixed(0)}, ${z.toFixed(0)}`)
    }
  }
  return found
}
test('no man stands in a tent, a wagon or a boat at any step', () => {
  const armies = new Armies()
  for (const stage of STAGES) {
    armies.setStage(stage.units, true, stage.moment ?? null)
    armies.update(4)
    expect(amiss(armies, setsOfStep(stage.id)), stage.id).toEqual([])
  }
})
test('no man walks through a tent, a wagon or a boat in the film', () => {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  for (const c of FILM_CHAPTERS) for (let t = c.time; t <= ending(c.id); t += 2) {
    armies.sampleFilm(t)
    expect(amiss(armies, setsAt(t)), `${c.id} at ${t} s`).toEqual([])
  }
})

test('no tree or shrub grows through a tent', () => {
  let hits = 0
  for (const planted of [trees(), shrubs()]) for (const list of Object.values(planted))
    for (let i = 0; i < list.length; i += 16) if (inTheWay(list[i + 12], list[i + 14], setsAt(0))) hits++
  expect(hits).toBe(0)
})

test('the film never flies through a tent', () => {
  const camera = new FilmCamera(), eye = new THREE.Vector3(), to = new THREE.Vector3()
  for (let t = 0; t <= FILM_DURATION; t += 0.25) {
    camera.sample(t, eye, to)
    // the tallest of them, the pavilion, stands sixteen metres
    if (inTheWay(eye.x, eye.z, setsAt(t))) expect(eye.y - drawnHeight(eye.x, eye.z), `at ${t} s`).toBeGreaterThan(17)
  }
})

test('the king watches only the first two days, and boats come only when the galley has gone', () => {
  for (const stage of STAGES) {
    const sets = setsOfStep(stage.id)
    expect(sets.includes('throne'), stage.id).toBe(['day1-medes', 'day1-immortals', 'day2'].includes(stage.id))
    expect(sets.includes('boats'), stage.id).toBe(!sets.includes('galley'))
  }
  expect(setsAt(at('throne', 1))).toContain('throne')
  expect(setsAt(at('night'))).not.toContain('throne')
  expect(setsAt(at('missiles'))).toContain('galley')
  expect(setsAt(FILM_DURATION)).toContain('boats')
  const galley = support().pieces.find((p) => p.model === 'galley')!
  // she floats: her bow is over the sea, her stern on the sand
  expect(drawnHeight(GALLEY.x, galley.z - 10)).toBeLessThan(-0.5)
  expect(drawnHeight(GALLEY.x, galley.z + 30)).toBeGreaterThan(0.2)
})
