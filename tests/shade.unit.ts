import { test, expect } from '@playwright/test'
import { shadeTops, sunAt } from '../src/thermopylae/mountain-shade'
import { EXTENT, GRID, gridRow, rowShare, drawnHeight, heightAt } from '../src/thermopylae/terrain'
import { clonePreset, filmLight, LIGHTS } from '../src/thermopylae/scene'
import { FILM_CHAPTERS } from '../src/thermopylae/film'

const W = GRID.nx + 1
const column = (ix: number) => EXTENT.xMin + (ix / GRID.nx) * (EXTENT.xMax - EXTENT.xMin)

/** Whether the land stands between this point and the sun, found the slow way: by walking there. */
function hidden(x: number, y: number, z: number, sun: { x: number; y: number; z: number }): boolean {
  const flat = Math.hypot(sun.x, sun.z)
  // from beyond the next corner on: how a slope itself faces the sun is its material's affair
  for (let d = 12; ; d += 3) {
    const at = [x + (sun.x / flat) * d, z + (sun.z / flat) * d], ray = y + (d * sun.y) / flat
    if (ray > 1700 || at[0] < EXTENT.xMin || at[0] > EXTENT.xMax || at[1] < EXTENT.zMin || at[1] > EXTENT.zMax) return false
    if (drawnHeight(at[0], at[1]) > ray) return true
  }
}

test('the mountain shades the ground the sun cannot reach, and no other', () => {
  const light = clonePreset(LIGHTS.day)
  let shaded = 0, lit = 0
  const wrong: string[] = []
  for (const chapter of FILM_CHAPTERS) {
    filmLight(chapter.time + 1, light)
    const tops = shadeTops(light.sunDir)
    for (let n = 0; n < 500; n++) {
      // the pass and the slopes over it, where the film is shot
      const ix = Math.round(((n * 0.6180339) % 1) * 460) + 150, iz = 120 + ((n * 37) % 300)
      const x = column(ix), z = gridRow(iz), y = drawnHeight(x, z)
      const over = tops[iz * W + ix] - y
      if (Math.abs(over) < 4) continue // the edge itself is soft
      const slow = hidden(x, y, z, light.sunDir)
      if (slow) shaded++
      else lit++
      if (slow === over > 0) continue
      expect(Math.abs(over), `${chapter.id} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(8)
      wrong.push(`${chapter.id} at ${x.toFixed(0)}, ${z.toFixed(0)}: shade stands ${over.toFixed(1)} m over it, walked: ${slow}`)
    }
  }
  expect(shaded).toBeGreaterThan(400)
  expect(lit).toBeGreaterThan(1000)
  // where a crest runs between two of the sweep's rows it can miss by some metres: one corner in several thousand, on this mesh and the one before
  expect(wrong.length, wrong.join('\n')).toBeLessThan((shaded + lit) / 500)
})

test('a point in the air loses the sun where the mountain hides it', () => {
  const light = clonePreset(LIGHTS.day)
  let shaded = 0, lit = 0
  for (const chapter of FILM_CHAPTERS) {
    filmLight(chapter.time + 1, light)
    const tops = shadeTops(light.sunDir)
    for (let n = 0; n < 200; n++) {
      // between the terrain's corners, and a man's height over it
      const x = -900 + ((n * 0.6180339) % 1) * 1800, z = -420 + ((n * 0.7548777) % 1) * 460, y = drawnHeight(x, z) + 2
      const sun = sunAt(tops, x, y, z)
      if (sun > .02 && sun < .98) continue // the soft edge
      if (sun < .5) shaded++
      else lit++
      // the shade is drawn from the corners about: allow it a corner's width
      if ([-16, 0, 16].every((d) => hidden(x + d, y, z, light.sunDir)) || ![-16, 0, 16].some((d) => hidden(x + d, y, z, light.sunDir)))
        expect(sun < .5, `${chapter.id} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(hidden(x, y, z, light.sunDir))
    }
  }
  expect(shaded).toBeGreaterThan(100)
  expect(lit).toBeGreaterThan(300)
})

test('sunny slopes beyond the map stay sunny', () => {
  const { sunDir: sun } = LIGHTS.day, tops = shadeTops(sun), flat = Math.hypot(sun.x, sun.z)
  const inside = (x: number, z: number) => x > EXTENT.xMin && x < EXTENT.xMax && z > EXTENT.zMin && z < EXTENT.zMax
  const ground = (x: number, z: number) => inside(x, z) ? drawnHeight(x, z) : heightAt(x, z)
  let sunny = 0, dark = 0
  for (let n = 0; n < 1500; n++) {
    const off = 2 + ((n * 0.7548777) % 1) * 300, along = (n * 0.6180339) % 1
    const [x, z] = n % 3 === 0 ? [EXTENT.xMin - off, along * 1900] : n % 3 === 1 ? [EXTENT.xMax + off, along * 1900] : [EXTENT.xMin + along * (EXTENT.xMax - EXTENT.xMin), EXTENT.zMax + off]
    const y = ground(x, z), slope = [ground(x + 6, z) - ground(x - 6, z), ground(x, z + 6) - ground(x, z - 6)]
    let open = sun.y - (slope[0] * sun.x + slope[1] * sun.z) / 12 > .1 // it faces the sun
    for (let d = 12; open && d < 2500; d += 6) open = ground(x + sun.x / flat * d, z + sun.z / flat * d) < y + d * sun.y / flat
    if (!open) continue
    sunny++
    if (sunAt(tops, x, y, z) < .5) dark++
  }
  expect(sunny).toBeGreaterThan(700)
  expect(dark / sunny).toBeLessThan(.03)
})

test('a row of the terrain mesh is found again from where it lies, and no row is a jump from the last', () => {
  for (let iz = 0; iz <= GRID.nz; iz++) expect(rowShare(gridRow(iz)) * GRID.nz).toBeCloseTo(iz, 6)
  // where the cliff stands and climbs steepest, a bed of rock 27 m high takes several rows to draw
  for (let iz = 1; iz < GRID.nz; iz++) {
    const wide = gridRow(iz + 1) - gridRow(iz), before = gridRow(iz) - gridRow(iz - 1)
    if (gridRow(iz) > -650) expect(wide - before, `row ${iz}`).toBeLessThan(0.3)
    if (gridRow(iz) > -650 && gridRow(iz) < 200) expect(wide).toBeLessThan(8)
  }
})
