import { test, expect } from '@playwright/test'
import * as THREE from 'three'
import { Air, DUST, FLAME_STRIDE, PUFF_STRIDE, SMOKE } from '../src/thermopylae/effects'
import { Armies } from '../src/thermopylae/units'
import { UNIT_KEYS } from '../src/thermopylae/film'
import { at, ending } from '../src/thermopylae/timeline'
import { FilmCamera } from '../src/thermopylae/film-camera'
import { clonePreset, filmLight, LIGHTS } from '../src/thermopylae/scene'
import { CAMERA_FOV, GROUPS, STAGES } from '../src/thermopylae/script'
import { battlePose } from '../src/thermopylae/battle'
import { FIRELIGHT, paintFirelight } from '../src/thermopylae/firelight'
import { drawnHeight, shoreline } from '../src/thermopylae/terrain'
import { campFires } from '../src/thermopylae/props'
import { grassAlong, grassOf, grassTiles, GRASS_TILE } from '../src/thermopylae/scatter'

const PIXEL = 0.00118
function set() {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const air = new Air(armies, campFires()), camera = new FilmCamera()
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
  /** the film's moment, but seen by a visitor who has walked round it by `turn` */
  const from = (time: number, turn: number) => {
    film(time)
    const x = eye.x - target.x, z = eye.z - target.z
    eye.set(target.x + x * Math.cos(turn) - z * Math.sin(turn), eye.y, target.z + x * Math.sin(turn) + z * Math.cos(turn))
    air.sample({ time, film: true, scene: '', eye, target, fires: light.fires, pixel: PIXEL })
  }
  return { armies, air, film, from, eye, target }
}

const MOMENTS = [at('medes', 10), at('night', 6), at('ridge', 8), at('advance', 6), at('aftermath', 2.8)]
test('dust, smoke and flames depend only on the moment, whatever was shown before it', () => {
  const { film } = set()
  const seen = new Map(MOMENTS.map((t) => [t, film(t)]))
  for (const t of [3, 4, 0, 2, 1].map((k) => MOMENTS[k])) expect(film(t), `at ${t} s`).toEqual(seen.get(t))
})

test('dust never gathers so thick that a man fades into it', () => {
  const { film } = set()
  let most = 0, puffs = 0
  for (let t = at('medes', 1); t < at('kolonos', 12); t += 1.5) {
    const rows = film(t).puffs, dust: number[][] = []
    for (let i = 0; i < rows.length; i += PUFF_STRIDE) if (rows[i + 6] === DUST) dust.push(rows.slice(i, i + PUFF_STRIDE))
    puffs += dust.length
    // the opacity that lies about each puff, less the farther off it is, to four metres
    for (const [x, , z] of dust) most = Math.max(most, dust.reduce((sum, p) => sum + p[4] * Math.max(0, 1 - Math.hypot(p[0] - x, p[2] - z) / 4), 0))
  }
  expect(puffs).toBeGreaterThan(5000)
  // one pass thins it, so neighbours still overlap a little; unthinned it comes to 1.4
  expect(most).toBeLessThan(0.4)
})

for (const id of ['camp', 'gates', 'shore', 'aftermath'] as const) test(`no smoke or flame of a camp comes or goes at a stroke while it is in the picture: ${id}`, () => {
  const { film, air, eye, target } = set()
  const lens = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9, 1, 20000), spot = new THREE.Vector3()
  let before: Map<string, number[]> | null = null, smoke = 0, spare = Infinity
  const gone: string[] = []
  for (let t = at(id); t < ending(id); t += 1 / 24) {
    const { puffs, flames } = film(t), now = new Map<string, number[]>()
    // a puff is known by its seed, a fire by its own number: both keep them for life
    for (let i = 0; i < puffs.length; i += PUFF_STRIDE) if (puffs[i + 6] === SMOKE) now.set(`smoke ${puffs[i + 7]}`, [puffs[i], puffs[i + 1], puffs[i + 2], puffs[i + 4]])
    for (let i = 0; i < flames.length; i += FLAME_STRIDE) now.set(`flame ${flames[i + 4]}`, [flames[i], flames[i + 1], flames[i + 2], flames[i + 3] / 4])
    lens.position.copy(eye); lens.lookAt(target); lens.updateMatrixWorld(); lens.updateProjectionMatrix()
    const shown = (p: number[]) => { spot.set(p[0], p[1], p[2]).project(lens); return Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1 && spot.z < 1 }
    if (before) for (const [from, to] of [[before, now], [now, before]]) for (const [key, p] of from) if (p[3] > 0.05 && shown(p) && !to.has(key)) gone.push(`${key} at ${t.toFixed(2)} s`)
    smoke = Math.max(smoke, [...now].filter(([key, p]) => key.startsWith('smoke') && shown(p)).length)
    spare = Math.min(spare, air.spare)
    before = now
  }
  expect(gone).toEqual([])
  if (id === 'camp') expect(smoke).toBeGreaterThan(250)
  // there is room for them all, so none is left out for want of it
  expect(spare).toBeGreaterThanOrEqual(0)
})

test('no fire of the camp goes without its smoke, wherever a visitor turns the camera', () => {
  const { air, from } = set()
  let spare = Infinity
  for (let t = 1; t < 12; t += 2) for (let turn = 0; turn < 360; turn += 6) {
    from(at('camp', t), turn * Math.PI / 180)
    spare = Math.min(spare, air.spare)
  }
  expect(spare).toBeGreaterThanOrEqual(0)
})

test('a step and a chapter of one name do not share their dust', () => {
  // the exporter draws every still, the last of them the aftermath's, before its first film frame
  const { armies, air, film, eye, target } = set()
  const last = STAGES[STAGES.length - 1]
  armies.setStage(last.units, true, last.moment ?? null)
  air.sample({ time: 20, film: false, scene: last.id, eye: eye.set(0, 200, 0), target: target.set(300, 0, 0), fires: 0, pixel: PIXEL })
  const after = film(at('aftermath', 2.75))
  expect(after.puffs.length).toBeGreaterThan(0)
  expect(after).toEqual(set().film(at('aftermath', 2.75)))
})

test('far torches thin out into a string of lights, unevenly spaced', () => {
  const { armies, air, target } = set()
  armies.sampleFilm(at('ridge', 6))
  const lit = (away: number) => {
    // straight above the middle of the column
    const mid = armies.torches.findIndex((_, i) => i % 3 === 1 && i > armies.torches.length / 2 && armies.torches[i] > -1000)
    target.set(armies.torches[mid - 1], armies.torches[mid], armies.torches[mid + 1])
    air.sample({ time: at('ridge', 6), film: true, scene: '', eye: target.clone().setY(target.y + away), target, fires: 1, pixel: PIXEL })
    return Array.from({ length: air.flameCount }, (_, i) => air.flames[i * FLAME_STRIDE + 3]).filter((h) => h < 0.7).length
  }
  const near = lit(60), far = lit(700)
  // the ranks whose torch still burns at that distance: a torch in every second one, however many lack theirs, leaves only even gaps
  const rankAt = new Map(Array.from({ length: armies.torches.length / 3 }, (_, i) => [`${armies.torches[i * 3]},${armies.torches[i * 3 + 2]}`, Math.floor(i / 3)]))
  const ranks = Array.from({ length: air.flameCount }, (_, i) => air.flames.subarray(i * FLAME_STRIDE, (i + 1) * FLAME_STRIDE))
    .filter((f) => f[3] > 0.05 && f[3] < 0.7).map((f) => rankAt.get(`${f[0]},${f[2]}`)!).sort((a, b) => a - b)
  const gaps = ranks.slice(1).map((r, i) => r - ranks[i])
  expect(gaps.filter((g) => g % 2 === 1).length).toBeGreaterThan(40)
  expect(gaps.filter((g) => g % 2 === 0).length).toBeGreaterThan(40)
  const farthest = lit(2500)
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
  const stand = STAGES.find((s) => s.id === 'last-stand')!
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

/** The numbers every man is drawn by in one frame, by group. */
const drawn = (armies: Armies) => Object.fromEntries(GROUPS.map((g) => {
  const mesh = armies.root.getObjectByName(g.id) as THREE.InstancedMesh
  const numbers = (name: string) => Float32Array.from(mesh.geometry.getAttribute(name).array)
  return [g.id, { count: mesh.count, matrix: Float32Array.from(mesh.instanceMatrix.array), motion: numbers('motion'), stance: numbers('battle'), clock: armies.strideClock.value }]
}))
type Frame = ReturnType<typeof drawn>
type Drawn = Frame[string]
const column = (a: Drawn, i: number, k: number, out: THREE.Vector3) => out.fromArray(a.matrix, i * 16 + k * 4)
const u = new THREE.Vector3(), v = new THREE.Vector3()
const size = (a: Drawn, i: number) => (a.count ? column(a, i, 2, u).length() : 0)
const walk = (a: Drawn, i: number) => a.motion[i * 3 + 1]
/** how far forward his leg swings, -1 to 1 */
const leg = (a: Drawn, i: number) => walk(a, i) * Math.sin(a.clock + a.motion[i * 3] + a.motion[i * 3 + 2])
const moved = (a: Drawn, b: Drawn, i: number) => column(a, i, 3, u).distanceTo(column(b, i, 3, v))
const turned = (a: Drawn, b: Drawn, i: number) => column(a, i, 2, u).angleTo(column(b, i, 2, v))
const shifted = (a: Drawn, b: Drawn, i: number) => {
  let most = 0
  for (let k = i * 4; k < i * 4 + 4; k++) most = Math.max(most, Math.abs(a.stance[k] - b.stance[k]))
  return most
}

/** The most that `change` finds in anyone drawn in both frames. */
function most(now: Frame, before: Frame, change: (a: Drawn, b: Drawn, i: number) => number) {
  let worst = 0
  for (const [id, a] of Object.entries(now)) for (let i = 0; i < a.motion.length / 3; i++)
    if (size(a, i) > 0.05 && size(before[id], i) > 0.05) worst = Math.max(worst, change(a, before[id], i))
  return worst
}
/** Plays steps of the walkthrough at 60 frames a second, the first already settled, showing `look` each frame and the one before it. */
function play(steps: [id: string, seconds: number][], look: (now: Frame, before: Frame, step: string, frame: number) => void) {
  const armies = new Armies()
  let before: Frame = {}
  steps.forEach(([id, seconds], k) => {
    const stage = STAGES.find((s) => s.id === id)!
    armies.setStage(stage.units, k === 0, stage.moment ?? null)
    if (k === 0) { armies.update(seconds); before = drawn(armies); return }
    for (let f = 1; f <= Math.round(seconds * 60); f++) {
      armies.update(1 / 60)
      const now = drawn(armies)
      look(now, before, id, f)
      before = now
    }
  })
  return before
}

for (const [from, to, fighters] of [
  ['wall', 'day1-medes', ['spartans', 'medes']], ['day1-medes', 'day1-immortals', ['spartans', 'immortals']],
  ['day1-immortals', 'day2', ['thespians', 'medes']],
] as [string, string, string[]][]) test(`men ease into the fight on the way from ${from} to ${to}`, () => {
  let worst = 0
  const settled = play([[from, 4], [to, 3.1]], (now, before) => { worst = Math.max(worst, most(now, before, shifted)) })
  expect(worst).toBeLessThan(0.05)
  // and each ends in the stance of the place he has come to, as the step's still has him
  const moment = STAGES.find((s) => s.id === to)!.moment!, want = new THREE.Vector4()
  for (const id of fighters) {
    const { matrix, stance } = settled[id]
    let fighting = 0, off = 0
    for (let i = 0; i < stance.length / 4; i++) {
      battlePose(moment, id, i, matrix[i * 16 + 12], want).toArray().forEach((v, k) => { off = Math.max(off, Math.abs(v - stance[i * 4 + k])) })
      if (stance[i * 4] > 0.9) fighting++
    }
    expect(off, id).toBeLessThan(1e-5)
    expect(fighting, id).toBeGreaterThan(10)
  }
})

for (const steps of [
  [['dismissal', 4], ['last-stand', 1.5], ['dismissal', 1]],
  [['aftermath', 4], ['last-stand', 1.5], ['dismissal', 1]],
  [['aftermath', 4], ['last-stand', 0.3], ['dismissal', 1.8]],
] as [string, number][][]) test(`a step cut short throws no one about: ${steps.map(([id, s]) => `${id} ${s} s`).join(', ')}`, () => {
  play(steps, (now, before, step, frame) => {
    const at = `${step}, frame ${frame}`
    // armies cross a kilometre in the three seconds, so 50 m a frame at most; as they set off, hardly any
    expect(most(now, before, moved), at).toBeLessThan(frame === 1 ? 0.5 : 60)
    if (frame === 1) expect(most(now, before, turned), at).toBeLessThan(0.05)
    // and one half come or gone goes on from the size it had
    for (const id of Object.keys(now)) expect(Math.abs(size(now[id], 0) - size(before[id], 0)), `${id}: ${at}`).toBeLessThan(0.05)
  })
})

test('only men who change places walk, and their legs stop as they started: over a few steps', () => {
  const walking = (a: Drawn) => a.motion.reduce((m, v, k) => (k % 3 === 1 ? Math.max(m, v) : m), 0)
  // the same formations seen from elsewhere: no one stirs
  play([['trachis', 4], ['wall', 1]], (now) => { for (const [id, a] of Object.entries(now)) expect(walking(a), id).toBe(0) })
  let strode = 0
  const smooth = (now: Frame, before: Frame, step: string, frame: number) => {
    const at = `${step}, frame ${frame}`
    expect(most(now, before, (a, b, i) => Math.abs(walk(a, i) - walk(b, i))), at).toBeLessThan(0.08)
    expect(most(now, before, (a, b, i) => Math.abs(leg(a, i) - leg(b, i))), at).toBeLessThan(0.25)
    if (step !== 'day1-medes') return
    strode = Math.max(strode, walk(now.medes, 1900))
    expect(walking(now.phocians), `the Phocians at their post: ${at}`).toBe(0)
  }
  const arrived = play([['wall', 4], ['day1-medes', 3.1]], smooth)
  expect(strode).toBeGreaterThan(0.9)
  for (const [id, a] of Object.entries(arrived)) expect(walking(a), id).toBe(0)
  // from a marching column, and out of a step cut short
  play([['anopaea', 7.3], ['day2', 1.3], ['day1-immortals', 1]], smooth)
})

for (const [from, to] of [['wall', 'day1-medes'], ['day1-immortals', 'day2'], ['dawn', 'dismissal'], ['dismissal', 'last-stand'], ['last-stand', 'aftermath']])
  test(`armies keep to the land on the way from ${from} to ${to}`, () => {
    play([[from, 4], [to, 3.1]], (now, _, step, frame) => {
      if (frame % 6) return
      let wading = 0, buried = 0
      for (const a of Object.values(now)) for (let i = 0; i < a.motion.length / 3; i++) {
        if (size(a, i) < 0.05) continue
        const { x, y, z } = column(a, i, 3, u)
        if (z < shoreline(x) - 2) wading++
        if (y < drawnHeight(x, z) - 0.3) buried++
      }
      expect({ wading, buried }, `${step}, frame ${frame}`).toEqual({ wading: 0, buried: 0 })
    })
  })

test('a marching column walks on, as its still has it', () => {
  const armies = new Armies(), column = STAGES.find((s) => s.id === 'anopaea')!
  armies.setStage(STAGES[0].units, true)
  armies.setStage(column.units, false)
  const motion = (armies.root.getObjectByName('immortals') as THREE.InstancedMesh).geometry.getAttribute('motion')
  for (let f = 0; f < 240; f++) {
    armies.update(1 / 60)
    for (let i = 0; i < motion.count; i += 397) expect([motion.getY(i), motion.getZ(i)]).toEqual([1, 0])
  }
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
