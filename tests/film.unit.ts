import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import * as THREE from 'three'
import { FilmClock, clampTime, at, FILM_DURATION } from '../src/thermopylae/timeline'
import { UNIT_KEYS, FILM_CHAPTERS } from '../src/thermopylae/film'
import { FilmCamera } from '../src/thermopylae/film-camera'
import { Armies, anopaea, pathAt } from '../src/thermopylae/units'
import { shrubs, trees } from '../src/thermopylae/scatter'
import type { Scatter } from '../src/thermopylae/placer'
import { heightAt, modernHeightAt, drawnHeight, cliffFoot, shoreline, BEACH, EXTENT, GRID } from '../src/thermopylae/terrain'
import { ARROWS, BattleEffects, battlePose } from '../src/thermopylae/battle'
import { arrowTime } from '../src/thermopylae/arrow-time'
import { filmFingerprint } from '../src/thermopylae/fingerprint'
import { STAGES, MOST_TILT } from '../src/thermopylae/script'
import { buildCountry, buildPath, buildSprings, buildTerrain, clonePreset, filmLight, LIGHTS } from '../src/thermopylae/scene'
import { focusLight, flowingWater } from '../src/thermopylae/atmosphere'
import { DYES, STRIDE } from '../src/thermopylae/soldier'
import { SPRING_HOLLOW, WET } from '../src/thermopylae/ground'

test('camera focal points and sightlines remain above the terrain between shots', () => {
  const path = new FilmCamera()
  const eye = new THREE.Vector3()
  const target = new THREE.Vector3()
  const ray = new THREE.Vector3()
  for (let time = 0; time <= FILM_DURATION; time += 0.25) {
    path.sample(time, eye, target)
    expect(target.y).toBeGreaterThan(heightAt(target.x, target.z))
    expect(eye.y).toBeGreaterThan(heightAt(eye.x, eye.z))
    expect(eye.distanceTo(target)).toBeLessThan(9000)
    for (let i = 1; i < 31; i++) {
      ray.lerpVectors(eye, target, i / 31)
      expect(ray.y, `sightline at ${time}s, segment ${i}`).toBeGreaterThan(heightAt(ray.x, ray.z))
    }
  }
  path.sample(at('medes', 11), eye, target)
  const before = [eye.clone(), target.clone()]
  path.sample(at('day-two', 11), eye, target)
  path.sample(at('medes', 11), eye, target)
  expect([eye, target]).toEqual(before)
})

test('wherever the page or the README gives the length of the film, it is the length of the film', () => {
  const page = readFileSync('thermopylae.html', 'utf8'), readme = readFileSync('README.md', 'utf8')
  const words = [...page.matchAll(/(\d+) minutes (\d+) seconds/g)].map((m) => +m[1] * 60 + +m[2])
  const clock = page.match(/0:00 \/ (\d+):(\d\d)/)!, scrub = page.match(/id="film-scrub"[^>]*max="(\d+)"/)!
  const told = [...readme.matchAll(/(\d+)-second\s+film/g)].map((m) => +m[1])
  expect(words.length).toBeGreaterThanOrEqual(2)
  expect(told.length).toBeGreaterThanOrEqual(1)
  expect([...words, +clock[1] * 60 + +clock[2], +scrub[1], ...told].filter((s) => s !== FILM_DURATION)).toEqual([])
  expect(page.match(/battle: (\d+) chapters/)![1]).toBe(String(FILM_CHAPTERS.length))
  expect(page.match(/id="film-number"[^>]*>01 \/ (\d+)</)![1]).toBe(String(FILM_CHAPTERS.length))
})

test('every caption can be read before its chapter is over', () => {
  FILM_CHAPTERS.forEach((c, i) => {
    const words = `${c.title} ${c.caption}`.split(/\s+/).length, minutes = ((FILM_CHAPTERS[i + 1]?.time ?? FILM_DURATION) - c.time) / 60
    expect(words / minutes, c.id).toBeLessThanOrEqual(165)
  })
})

test('the clock pauses, seeks, changes speed and stops at the end', () => {
  const clock = new FilmClock()
  clock.tick(10)
  expect(clock.time).toBe(0)
  clock.play()
  clock.speed = 2
  clock.tick(4)
  expect(clock.time).toBe(8)
  clock.playing = false
  clock.tick(10)
  expect(clock.time).toBe(8)
  clock.seek(FILM_DURATION-1)
  clock.play()
  clock.tick(1)
  expect(clock.time).toBe(FILM_DURATION)
  expect(clock.playing).toBe(false)
  clock.play()
  expect(clock.time).toBe(0)
  expect(clampTime(NaN)).toBe(0)
  expect(clampTime(Infinity)).toBe(0)
  expect(clampTime(-10)).toBe(0)
  expect(clampTime(FILM_DURATION + 8)).toBe(FILM_DURATION)
})

test('rewinding restores identical troop matrices, gait and torches', () => {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const snapshot = () => armies.root.children.filter((child) => child instanceof THREE.InstancedMesh)
    .map((child) => ({
      name: child.name,
      matrix: Array.from(child.instanceMatrix.array),
      motion: Array.from(child.geometry.getAttribute('motion').array),
      battle: Array.from(child.geometry.getAttribute('battle').array),
    }))
  armies.sampleFilm(at('missiles', 4.5))
  const before = snapshot()
  const torchBefore = Array.from(armies.torches)
  armies.sampleFilm(FILM_DURATION)
  armies.sampleFilm(0)
  armies.sampleFilm(at('missiles', 4.5))
  expect(snapshot()).toEqual(before)
  expect(Array.from(armies.torches)).toEqual(torchBefore)
})

test('each army is culled only when every one of its figures is out of view', () => {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3()
  for (const time of [0, ...FILM_CHAPTERS.map((c) => c.time + 5)]) {
    armies.sampleFilm(time)
    for (const mesh of armies.root.children.filter((c) => c instanceof THREE.InstancedMesh && !c.name.endsWith('-detail')) as THREE.InstancedMesh[]) {
      expect(mesh.frustumCulled).toBe(true)
      // how close the figure nearest the edge comes to it, inside (negative)
      let edge = -Infinity
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        edge = Math.max(edge, mesh.boundingSphere!.distanceToPoint(position.setFromMatrixPosition(matrix)))
      }
      expect(edge, `${mesh.name} at ${time}s`).toBeLessThan(-5)
    }
  }
})

test('the ground under a point is the very mesh that is drawn', () => {
  // the terrain's own triangles against drawnHeight, at points inside them
  const mesh = buildTerrain()
  const p = mesh.geometry.getAttribute('position'), index = mesh.geometry.index!
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  let worst = 0
  for (let t = 0; t < index.count; t += 3 * 997) {
    a.fromBufferAttribute(p, index.getX(t)); b.fromBufferAttribute(p, index.getX(t + 1)); c.fromBufferAttribute(p, index.getX(t + 2))
    a.multiplyScalar(.5).addScaledVector(b, .3).addScaledVector(c, .2)
    worst = Math.max(worst, Math.abs(a.y - drawnHeight(a.x, a.z)))
  }
  expect(worst).toBeLessThan(.02)
})

test('nothing grows in the way of the column on the mountain', () => {
  const near = (planted: Scatter, clear: number) => {
    let hits = 0
    for (const m of Object.values(planted)) for (let i = 0; i < m.length; i += 16) {
      if (anopaea.points.some((q) => (q.x - m[i + 12]) ** 2 + (q.z - m[i + 14]) ** 2 < clear * clear)) hits++
    }
    return hits
  }
  expect(near(trees(), 5.5)).toBe(0)
  expect(near(shrubs(), 2.5)).toBe(0)
})

/** How far a mesh draped on the ground lies over it, least and most, between its points: at the middle of each triangle and of each side. */
function hang(mesh: THREE.Mesh) {
  const p = mesh.geometry.getAttribute('position'), index = mesh.geometry.index!
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], at = new THREE.Vector3()
  let least = Infinity, most = -Infinity
  mesh.updateWorldMatrix(true, false)
  for (let t = 0; t < index.count; t += 3) {
    corners.forEach((c, k) => c.fromBufferAttribute(p, index.getX(t + k)).applyMatrix4(mesh.matrixWorld))
    const [a, b, c] = corners
    for (const [i, j, k] of [[1 / 3, 1 / 3, 1 / 3], [.5, .5, 0], [0, .5, .5], [.5, 0, .5]]) {
      at.set(0, 0, 0).addScaledVector(a, i).addScaledVector(b, j).addScaledVector(c, k)
      const over = at.y - drawnHeight(at.x, at.z)
      least = Math.min(least, over); most = Math.max(most, over)
    }
  }
  return { least, most }
}

test('every step of the walkthrough asks for a view its camera can take', () => {
  const eye = new THREE.Vector3(), look = new THREE.Vector3()
  const place = ([x, z, up]: readonly number[], out: THREE.Vector3) => out.set(x, heightAt(x, z) + up, z)
  for (const { id, camera } of STAGES) {
    place(camera.pos, eye).sub(place(camera.target, look))
    expect(new THREE.Spherical().setFromVector3(eye).phi, id).toBeLessThan(MOST_TILT)
  }
})

test('in no step do men stand crushed together or strung along the edge of the land', () => {
  const armies = new Armies() as unknown as { setStage: Armies['setStage']; armies: { def: { id: string }; to: { data: Float32Array } }[] }
  let seen = 0
  for (const stage of STAGES) {
    armies.setStage(stage.units, true, stage.moment ?? null)
    for (const { def, to } of armies.armies) {
      if (stage.units[def.id].kind !== 'scatter') continue
      seen++
      const men = Array.from({ length: to.data.length / 4 }, (_, i) => [to.data[i * 4], to.data[i * 4 + 2]]).sort((a, b) => a[0] - b[0])
      const edge = men.filter(([x, z]) => Math.abs(z - cliffFoot(x) + 3) < .05).length
      let crushed = 0
      for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length && men[j][0] - men[i][0] < .7; j++)
        if (Math.hypot(men[j][0] - men[i][0], men[j][1] - men[i][1]) < .7) crushed++
      expect([crushed, edge < men.length * .02], `${stage.id}: ${def.id}, ${edge} on the edge`).toEqual([0, true])
    }
  }
  expect(seen).toBeGreaterThan(1)
})

test('men stand on today\'s plain, not in it', () => {
  const armies = new Armies(), m = new THREE.Matrix4(), at = new THREE.Vector3()
  const last = STAGES.find((s) => s.id === 'last-stand')!
  const sunk = () => {
    let n = 0
    for (const mesh of armies.root.children) if (mesh instanceof THREE.InstancedMesh) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      at.setFromMatrixPosition(m)
      if (at.y > -1000 && at.z < shoreline(at.x) + BEACH && at.y < modernHeightAt(at.x, at.z) - .3) n++
    }
    return n
  }
  armies.setStage(last.units, true, last.moment ?? null)
  expect(sunk()).toBeGreaterThan(300)
  armies.standOnToday(true)
  expect(sunk()).toBeLessThan(10)
  armies.standOnToday(false)
  expect(sunk()).toBeGreaterThan(300)
})

test('the country round about shares every corner of the map\'s edge and leaves the inside to it', () => {
  for (const modern of [false, true]) {
    const country = buildCountry(modern).geometry, p = country.getAttribute('position'), index = country.index!.array
    const map = buildTerrain(modern).geometry.getAttribute('position'), W = GRID.nx + 1
    const name = (at: { getX(i: number): number; getY(i: number): number; getZ(i: number): number }, i: number) => `${at.getX(i)} ${at.getY(i)} ${at.getZ(i)}`
    // each side of a triangle, and how many share it
    const sides = new Map<string, number>(), ends = new Map<string, [number, number]>()
    let inside = 0, under = 0
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]]
      for (const [i, j] of [[a, b], [b, c], [c, a]]) {
        const side = [name(p, i), name(p, j)].sort().join()
        sides.set(side, (sides.get(side) ?? 0) + 1)
        ends.set(side, [i, j])
      }
      const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3
      if (x > EXTENT.xMin && x < EXTENT.xMax && z > EXTENT.zMin && z < EXTENT.zMax) inside++
      if ((p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) <= 0) under++
    }
    expect([inside, under], 'triangles on the map, and any that face down').toEqual([0, 0])
    const south = Array.from({ length: W }, (_, i) => GRID.nz * W + i), west = Array.from({ length: GRID.nz + 1 }, (_, i) => i * W), east = west.map((i) => i + GRID.nx)
    let open = 0
    for (const edge of [south, west, east]) for (let i = 1; i < edge.length; i++)
      if (!sides.has([name(map, edge[i - 1]), name(map, edge[i])].sort().join())) open++
    expect(open, 'stretches of the edge left open').toBe(0)
    // and off the map no side is without a neighbour, but at the world's end
    const far = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute)
    const end = (i: number, j: number) => [[p.getX(i), p.getX(j), far.min.x, far.max.x, EXTENT.xMin, EXTENT.xMax], [p.getZ(i), p.getZ(j), far.min.z, far.max.z, EXTENT.zMin, EXTENT.zMax]]
      .some(([a, b, ...lines]) => lines.some((line) => Math.abs(a - line) < .01 && Math.abs(b - line) < .01))
    expect([...sides].filter(([side, n]) => n === 1 && !end(...ends.get(side)!)).length, 'sides off the map without a neighbour').toBe(0)
  }
})

test('the sea wets the beach and never the hollow round the hot springs', () => {
  const [cx, cz, reach] = SPRING_HOLLOW
  let beach = 0, hollow = 0
  for (let x = cx - 100; x <= cx + 100; x += 2) for (let z = cz - 100; z <= cz + 100; z += 2) {
    // as low as the highest wave can wet
    if (drawnHeight(x, z) > WET[1] + .09 || z < shoreline(x)) continue
    const nearSea = z < shoreline(x) + 25
    if (nearSea) beach++
    else hollow++
    expect(Math.hypot(x - cx, z - cz) < reach, `low ground at ${x}, ${z}`).toBe(!nearSea)
  }
  expect(beach).toBeGreaterThan(20)
  expect(hollow).toBeGreaterThan(20)
})

test('the hot springs lie on the ground: no pool floats over it or cuts through legs', () => {
  const springs = buildSprings()
  const v = new THREE.Vector3()
  springs.updateMatrixWorld(true)
  for (const pool of springs.children as THREE.Mesh[]) {
    const p = pool.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(pool.matrixWorld)
      expect(Math.abs(v.y - drawnHeight(v.x, v.z)), `pool vertex ${i}`).toBeLessThan(.05)
    }
    const { least, most } = hang(pool)
    expect(least).toBeGreaterThan(-.05)
    expect(most).toBeLessThan(.15)
    expect((pool.material as THREE.Material).depthWrite).toBe(false)
  }
})

test('the sea is tiled finely enough that depth never lets it over the land', () => {
  const sea = flowingWater().mesh
  const p = sea.geometry.getAttribute('position'), index = sea.geometry.index!
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  let longest = 0
  for (let t = 0; t < index.count; t += 3) for (let k = 0; k < 3; k++) {
    a.fromBufferAttribute(p, index.getX(t + k)); b.fromBufferAttribute(p, index.getX(t + (k + 1) % 3))
    longest = Math.max(longest, a.distanceTo(b))
  }
  expect(longest).toBeLessThan(500)
})

test('the Anopaea track lies on the ground the column walks, never across the hollows', () => {
  const path = buildPath()
  const p = path.geometry.getAttribute('position')
  let worst = 0
  for (let i = 0; i < p.count; i++) worst = Math.max(worst, Math.abs(p.getY(i) - drawnHeight(p.getX(i), p.getZ(i))))
  expect(worst).toBeLessThan(.3)
  const { least, most } = hang(path)
  expect(least).toBeGreaterThan(-.1)
  expect(most).toBeLessThan(.5)
  expect((path.material as THREE.Material).depthWrite).toBe(false)
})

test('shadows start at the feet, and every soldier casts one', () => {
  const sun = new THREE.DirectionalLight()
  sun.shadow.mapSize.set(2048, 2048)
  for (const distance of [40, 90, 400, 2500]) {
    focusLight(sun, new THREE.Vector3(0, 0, 0), new THREE.Vector3(distance, distance, 0), LIGHTS.day)
    const c = sun.shadow.camera
    // the depth bias, in metres along the light: a texel and a half at most, and
    // in a close shot (where a man is many texels tall) well under his ankle
    const texel = (c.right - c.left) / 2048
    expect(Math.abs(sun.shadow.bias) * (c.far - c.near)).toBeLessThanOrEqual(Math.max(.05, 1.5 * texel) + 1e-6)
    if (distance <= 90) expect(Math.abs(sun.shadow.bias) * (c.far - c.near)).toBeLessThan(.15)
    expect(sun.shadow.normalBias).toBeLessThanOrEqual(texel)
  }
  const armies = new Armies()
  for (const mesh of armies.root.children.filter((c) => c instanceof THREE.InstancedMesh) as THREE.InstancedMesh[])
    expect(mesh.castShadow, mesh.name).toBe(true)
  // the mountain shadowing itself drew a striped, swimming patch that read as water
  expect(buildTerrain(false).castShadow).toBe(false)
})

test('the sun holds still within each shot and moves only at the cuts', () => {
  const light = clonePreset(LIGHTS.day), first = new THREE.Vector3()
  for (const [c, chapter] of FILM_CHAPTERS.entries()) {
    const end = FILM_CHAPTERS[c + 1]?.time ?? FILM_DURATION
    filmLight(chapter.time, light)
    first.copy(light.sunDir)
    for (let t = chapter.time; t < end; t += .5) expect(filmLight(t, light).sunDir.angleTo(first), `${chapter.id} at ${t}s`).toBeLessThan(1e-6)
  }
})

test('marching legs keep pace with the ground covered, so feet do not skate', () => {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const allies = armies.root.getObjectByName('allies') as THREE.InstancedMesh
  const motion = allies.geometry.getAttribute('motion')
  const m = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3()
  armies.sampleFilm(at('withdrawal', 3)); allies.getMatrixAt(5, m); a.setFromMatrixPosition(m)
  const before = motion.getZ(5)
  armies.sampleFilm(at('withdrawal', 8)); allies.getMatrixAt(5, m); b.setFromMatrixPosition(m)
  const walked = Math.hypot(b.x - a.x, b.z - a.z)
  expect(walked).toBeGreaterThan(5)
  expect(Math.abs((motion.getZ(5) - before) * STRIDE / (Math.PI * 2) / walked - 1)).toBeLessThan(.02)
})

test('marchers remain on their routes and ground throughout the sequence', () => {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const immortals = armies.root.getObjectByName('immortals') as THREE.InstancedMesh
  const allies = armies.root.getObjectByName('allies') as THREE.InstancedMesh
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const trail = new THREE.Vector3()
  const landmarks = Array.from({ length: 501 }, (_, i) => { pathAt(i / 500, trail); return trail.clone() })
  for (let second = at('night'); second < at('advance'); second += 2) {
    armies.sampleFilm(second)
    for (let i = 0; i < immortals.count; i += 101) {
      immortals.getMatrixAt(i, matrix)
      position.setFromMatrixPosition(matrix)
      expect(Math.abs(position.y - drawnHeight(position.x, position.z))).toBeLessThan(0.1)
      expect(Math.min(...landmarks.map((p) => Math.hypot(p.x - position.x, p.z - position.z)))).toBeLessThan(15)
    }
    if (second < at('withdrawal')) continue
    for (let i = 0; i < allies.count; i += 37) {
      allies.getMatrixAt(i, matrix)
      position.setFromMatrixPosition(matrix)
      expect(position.z).toBeGreaterThan(shoreline(position.x))
      expect(position.z).toBeLessThan(cliffFoot(position.x))
      expect(Math.abs(position.y - drawnHeight(position.x, position.z))).toBeLessThan(0.1)
    }
  }
})

test('the original walkthrough can resume after an arbitrary film seek', () => {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  armies.sampleFilm(at('kolonos', 3))
  armies.setStage(STAGES[8].units, true)
  expect(armies.settled).toBe(true)
  const mesh = armies.root.getObjectByName('spartans') as THREE.InstancedMesh
  const snapshot = Array.from(mesh.instanceMatrix.array)
  const fresh = new Armies()
  fresh.setStage(STAGES[8].units, true)
  const expected = fresh.root.getObjectByName('spartans') as THREE.InstancedMesh
  expect(snapshot).toEqual(Array.from(expected.instanceMatrix.array))
})

test('detailed soldiers replace nearby figures without losing them when the camera leaves', () => {
  const armies = new Armies()
  armies.prepareFilm(UNIT_KEYS)
  armies.sampleFilm(at('night', 5))
  const mesh=armies.root.getObjectByName('immortals') as THREE.InstancedMesh
  const detail=armies.root.getObjectByName('immortals-detail') as THREE.InstancedMesh
  const original=Array.from(mesh.instanceMatrix.array)
  const matrix=new THREE.Matrix4()
  mesh.getMatrixAt(0,matrix)
  const eye=new THREE.Vector3().setFromMatrixPosition(matrix).add(new THREE.Vector3(10,12,10))
  armies.updateDetail(eye)
  expect(detail.count).toBeGreaterThan(0)
  expect(detail.count).toBeLessThanOrEqual(96)
  for(let i=0;i<detail.count;i++) {
    detail.getMatrixAt(i,matrix)
    expect(new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(eye)).toBeLessThan(320)
  }
  armies.updateDetail(new THREE.Vector3(20000,20000,20000))
  expect(detail.count).toBe(0)
  expect(Array.from(mesh.instanceMatrix.array)).toEqual(original)
})

test('close-shot marching covers human walking distances between editorial cuts', () => {
  const armies=new Armies()
  armies.prepareFilm(UNIT_KEYS)
  const mesh=armies.root.getObjectByName('immortals') as THREE.InstancedMesh
  const m=new THREE.Matrix4(), before=new THREE.Vector3(), after=new THREE.Vector3()
  for(const start of [at('night'),at('ridge'),at('dawn')]) {
    armies.sampleFilm(start);mesh.getMatrixAt(0,m);before.setFromMatrixPosition(m)
    armies.sampleFilm(start+10);mesh.getMatrixAt(0,m);after.setFromMatrixPosition(m)
    expect(after.distanceTo(before)).toBeGreaterThan(5)
    expect(after.distanceTo(before)).toBeLessThan(30)
  }
})

test('the complete battle is chronological and the last defenders fall before the aftermath', () => {
  expect(FILM_CHAPTERS[0].time).toBe(0)
  expect(FILM_CHAPTERS.map(c=>c.id)).toEqual(['camp','gates','shore','medes','immortals','throne','day-two','night','ridge','dawn','withdrawal','stay','advance','leonidas','kolonos','missiles','aftermath'])
  expect(UNIT_KEYS.at(-1)!.time).toBe(FILM_DURATION)
  for(let i=1;i<UNIT_KEYS.length;i++)expect(UNIT_KEYS[i].time).toBeGreaterThan(UNIT_KEYS[i-1].time)
  const pose=new THREE.Vector4()
  expect(battlePose(at('medes',8),'spartans',0,-119,pose).x).toBeGreaterThan(.9)
  expect(battlePose(at('night',6),'spartans',0,-40,pose).x).toBe(0)
  expect(battlePose(at('kolonos',7),'thebans',0,465,pose).z).toBe(1)
  for(const id of ['spartans','thespians'])for(let i=0;i<140;i++) {
    expect(battlePose(at('aftermath'),id,i,350,pose).y).toBe(1)
    expect(battlePose(at('stay'),id,i,-40,pose).y).toBe(0)
  }
})

test('missile volleys are deterministic, limited to documented scenes and cleared on exit', () => {
  const effects=new BattleEffects()
  effects.sample(at('missiles',4),true)
  expect(effects.arrows.count).toBeGreaterThan(0)
  // only the arrows drawn: what lies past the count is never seen
  const drawn=()=>Array.from(effects.arrows.instanceMatrix.array.slice(0,effects.arrows.count*16))
  const before=drawn()
  effects.sample(at('missiles',6),true)
  effects.sample(at('missiles',4),true)
  expect(drawn()).toEqual(before)
  effects.sample(at('medes',4),true)
  expect(effects.arrows.count).toBe(0)
  effects.sample(at('missiles',4),false)
  expect(effects.root.visible).toBe(false)
})

test('a step shows only the arrows of its own fight, and they stay where they fell', () => {
  const effects=new BattleEffects()
  const shown=(id:string,since:number)=>{
    effects.sample(arrowTime(STAGES.find(s=>s.id===id)!.moment!,since),true)
    return effects.arrows.count
  }
  // long after the viewer came, whatever the film goes on to
  for(const since of [0,4,30,60,140,600]) {
    for(const id of ['day1-medes','day1-immortals','day2'])expect(shown(id,since),`${id} after ${since} s`).toBe(0)
    if(since>=30)for(const id of ['last-stand','aftermath'])expect(shown(id,since),`${id} after ${since} s`).toBe(ARROWS)
  }
  // the volley in the air as the last stand opens runs on until it has come down
  expect(arrowTime(at('missiles',2),3)).toBe(at('missiles',5))
  expect(shown('last-stand',0)).toBeLessThan(shown('last-stand',3))
})

test('a rendered film goes stale when the men are dressed in other colours', () => {
  const now=filmFingerprint(), first=DYES[0]
  DYES[0]=first^1
  try { expect(filmFingerprint()).not.toBe(now) } finally { DYES[0]=first }
  expect(filmFingerprint()).toBe(now)
})

test('final-stand defenders face outward and both encircling armies remain on land', () => {
  const armies=new Armies();armies.prepareFilm(UNIT_KEYS);armies.sampleFilm(at('missiles'))
  const m=new THREE.Matrix4(),p=new THREE.Vector3(),f=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3()
  for(const id of ['spartans','thespians','host','immortals']) {
    const mesh=armies.root.getObjectByName(id) as THREE.InstancedMesh
    for(let i=0;i<mesh.count;i+=7) {
      mesh.getMatrixAt(i,m);m.decompose(p,q,s)
      expect(p.y).toBeGreaterThanOrEqual(0)
      if(id==='spartans'||id==='thespians') {
        f.set(0,0,1).applyQuaternion(q)
        expect(f.x*(p.x-350)+f.z*(p.z+125)).toBeGreaterThan(0)
      }
    }
  }
})
