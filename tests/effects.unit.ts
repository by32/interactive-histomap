import { test, expect } from '@playwright/test'
import * as THREE from 'three'
import { Air, FLAME_STRIDE, PUFF_STRIDE } from '../src/thermopylae/effects'
import { Armies } from '../src/thermopylae/units'
import { UNIT_KEYS } from '../src/thermopylae/film'
import { FilmCamera } from '../src/thermopylae/film-camera'
import { clonePreset, filmLight, LIGHTS } from '../src/thermopylae/scene'
import { STAGES } from '../src/thermopylae/script'
import { battlePose } from '../src/thermopylae/battle'
import { FIRELIGHT, paintFirelight } from '../src/thermopylae/firelight'
import { camps, grassAlong, grassOf, grassTiles, GRASS_TILE } from '../src/thermopylae/scatter'

const PIXEL = 0.00118
function set() {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const air = new Air(armies, Float32Array.from(camps().fires)), camera = new FilmCamera()
  const eye = new THREE.Vector3(), target = new THREE.Vector3()
  const light = clonePreset(LIGHTS.day)
  const film = (time: number) => {
    filmLight(time, light)
    armies.sampleFilm(time)
    camera.sample(time, eye, target)
    air.sample({ time, film: true, scene: '', eye, target, fires: light.fires, pixel: PIXEL })
    return {
      puffs: Array.from(air.puffs.subarray(0, air.puffCount * PUFF_STRIDE)),
      flames: Array.from(air.flames.subarray(0, air.flameCount * FLAME_STRIDE)),
    }
  }
  return { armies, air, film, eye, target }
}

test('dust, smoke and flames depend only on the moment, whatever was shown before it', () => {
  const { film } = set()
  const seen = new Map([26, 66, 80, 126, 178.8].map((t) => [t, film(t)]))
  for (const t of [126, 178.8, 26, 80, 66]) expect(film(t), `at ${t} s`).toEqual(seen.get(t))
})

test('a step and a chapter of one name do not share their dust', () => {
  // the exporter draws every still, the last of them the aftermath's, before its first film frame
  const { armies, air, film, eye, target } = set()
  const last = STAGES[STAGES.length - 1]
  armies.setStage(last.units, true, last.moment ?? null)
  air.sample({ time: 20, film: false, scene: last.id, eye: eye.set(0, 200, 0), target: target.set(300, 0, 0), fires: 0, pixel: PIXEL })
  const after = film(4292 / 24)
  expect(after.puffs.length).toBeGreaterThan(0)
  expect(after).toEqual(set().film(4292 / 24))
})

test('far torches thin out into a string of lights, unevenly spaced', () => {
  const { armies, air, target } = set()
  armies.sampleFilm(78)
  const lit = (away: number) => {
    // straight above the middle of the column
    const at = armies.torches.findIndex((_, i) => i % 3 === 1 && i > armies.torches.length / 2 && armies.torches[i] > -1000)
    target.set(armies.torches[at - 1], armies.torches[at], armies.torches[at + 1])
    air.sample({ time: 78, film: true, scene: '', eye: target.clone().setY(target.y + away), target, fires: 1, pixel: PIXEL })
    return Array.from({ length: air.flameCount }, (_, i) => air.flames[i * FLAME_STRIDE + 3]).filter((h) => h < 0.7).length
  }
  const near = lit(60), far = lit(700), farthest = lit(2500)
  expect(near).toBeGreaterThan(100)
  expect(far).toBeLessThan(near * 0.8)
  expect(farthest).toBeLessThan(far)
  expect(farthest).toBeGreaterThan(5)
})

test('fires light the ground about them and nothing by day', () => {
  const eye = new THREE.Vector3(0, 40, 60), target = new THREE.Vector3()
  const bytes = FIRELIGHT.fireMap.value.image.data as Uint8Array
  paintFirelight(Float32Array.of(0, 3, 0, 0.62, 0.5), FLAME_STRIDE, 1, eye, target, LIGHTS.night, 0)
  const frame = FIRELIGHT.fireFrame.value
  const at = (x: number, z: number) => bytes[Math.floor((z - frame.y) * frame.z * 512) * 512 + Math.floor((x - frame.x) * frame.z * 512)]
  expect(frame.w).toBeGreaterThan(0.5)
  expect(at(0, 0)).toBeGreaterThan(100)
  expect(at(6, 0)).toBeLessThan(at(2, 0))
  expect(at(20, 0)).toBe(0)
  paintFirelight(new Float32Array(), FLAME_STRIDE, 0, eye, target, LIGHTS.day, 0)
  expect(frame.w).toBe(0)
})

test('men ease from the stance of one step into the next, never at a stroke', () => {
  const armies = new Armies()
  const stand = STAGES.find((s) => s.moment !== undefined && s.moment > 130)!
  const pose = (id: string) => {
    const mesh = armies.root.getObjectByName(id) as THREE.InstancedMesh
    return Float32Array.from(mesh.geometry.getAttribute('battle').array)
  }
  armies.setStage(stand.units, true, stand.moment)
  const fighting = pose('spartans')
  expect(Math.max(...fighting)).toBeGreaterThan(0.5)
  // to a step with no battle, over its three seconds
  const quiet = STAGES.find((s) => s.moment === undefined && s.units.spartans)!
  armies.setStage(quiet.units, false, null)
  let before = fighting, most = 0
  for (let t = 0; t < 3.2; t += 1 / 60) {
    armies.update(1 / 60)
    const now = pose('spartans')
    for (let i = 0; i < now.length; i++) most = Math.max(most, Math.abs(now[i] - before[i]))
    before = now
  }
  expect(most).toBeLessThan(0.06)
  expect(Math.max(...before)).toBe(0)
  // and back: they settle in the very pose the step's still shows
  armies.setStage(stand.units, false, stand.moment)
  for (let t = 0; t < 3.2; t += 1 / 60) armies.update(1 / 60)
  const x = new THREE.Matrix4(), settled = pose('spartans'), want = new THREE.Vector4()
  ;(armies.root.getObjectByName('spartans') as THREE.InstancedMesh).getMatrixAt(7, x)
  battlePose(stand.moment!, 'spartans', 7, x.elements[12], want)
  want.toArray().forEach((v, k) => expect(settled[28 + k]).toBeCloseTo(v, 5))
})

test('the page and Blender plant the same grass', () => {
  const tiles = grassTiles(-120, -180, 40)
  // nearest first, so the ground at the viewer's feet is never the last to be planted
  const away = tiles.map(([x, z]) => Math.hypot((x + 0.5) * GRASS_TILE + 120, (z + 0.5) * GRASS_TILE + 180))
  expect(away).toEqual([...away].sort((a, b) => a - b))
  const page = new Set<string>()
  for (const [x, z] of tiles) { const m = grassOf(x, z); for (let i = 0; i < m.length; i += 16) page.add(`${m[i + 12]},${m[i + 14]}`) }
  const film = grassAlong([[-120, -180]], 30).grass1
  expect(film.length).toBeGreaterThan(16)
  for (let i = 0; i < film.length; i += 16) expect(page.has(`${film[i + 12]},${film[i + 14]}`)).toBe(true)
})
