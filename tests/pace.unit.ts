import { test, expect } from '@playwright/test'
import { Pace } from '../src/thermopylae/pace'

/** steps given up over a run of frames of these lengths, ms */
function run(frames: number[]) {
  const pace = new Pace()
  let now = 1000, steps = 0
  pace.frame(now)
  for (const ms of frames) steps += pace.frame((now += ms))
  return steps
}
const of = (n: number, ms: number) => Array.from({ length: n }, () => ms)

test('a fast machine keeps the whole picture, even after long waits as the page opens', () => {
  expect(run(of(2000, 16.7))).toBe(0)
  expect(run([...of(3, 16.7), 6000, 900, ...of(600, 16.7), 1500, ...of(600, 16.7)])).toBe(0)
  expect(run(of(1000, 33.4))).toBe(0)
})

test('a slow machine gives up a step at a time, and a very slow one three', () => {
  expect(run(of(120, 50))).toBe(1)
  expect(run(of(240, 50))).toBeGreaterThan(1)
  expect(run(of(7, 1500))).toBe(3)
})
