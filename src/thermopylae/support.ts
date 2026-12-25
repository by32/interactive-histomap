import * as THREE from 'three'
import { drawnHeight, slopeAt, shoreline, cliffFoot, stripZ, fbm } from './terrain'
import { CAMP_ROAD } from './script'
import { mulberry } from './placer'
import { during, type ChapterId } from './timeline'

/**
 * What the two armies lived on, and what stood round them: tents, wagons,
 * beasts and stores, the king's pavilion and his throne, the Greek despatch
 * boat, the villages. Pure data from fixed seeds: the page draws it
 * (gear.ts), the exporter hands the same copies to Blender, and the men, trees
 * and grass keep out of its way (`occupied`). The models are made by
 * scripts/blender/gear, at life size.
 *
 * From Herodotus: the king encamped in the plain of Trachis, the Greeks in the
 * pass (7.201); the Persians' covered wagons, and camels and beasts of burden
 * for their food (7.83); horses that cannot abide camels, which marched well
 * apart from them (7.87); the throne (7.212); Alpeni, where the Greeks meant to
 * get their food (7.176); the thirty-oared boat that waited by Leonidas (8.21);
 * the boats that brought the fleet to see the dead (8.25).
 *
 * Guesses: how the camps were laid out, where the galley lay and where the
 * throne stood, for no one says; and the soldiers' tents. On the march only the
 * king had one (7.119), though the Greeks found many at Plataea (9.80).
 */

/** Gear is drawn as much larger than life as the men who use it (soldier.ts: FIGURE_SIZE). */
export const GEAR_SIZE = 1.6

/** The ground each model covers at life size, metres: how far to either side, behind and in front. tests/support.unit.ts holds them to the models. */
export const MODELS = {
  tent1: [2, 3.5, 3.5], tent2: [4.5, 3.8, 4.8], tent3: [5.4, 4, 4.6], awning: [2.4, 2.3, 2.8], screen: [4, 0.4, 0.4],
  standard: [0.6, 0.4, 0.4], pavilion: [14.2, 9.6, 8.3], dais: [4.8, 3.2, 3.2], court: [4.8, 3.2, 3.2],
  cart1: [0.9, 1.9, 1.9], cart2: [1.2, 1.3, 2.1], cart3: [1.1, 2.4, 2], wagon1: [1, 2.4, 2.4], wagon2: [1.1, 2.8, 2.7],
  horse1: [0.4, 0.9, 1.4], horse2: [0.4, 0.9, 1.3], horse3: [0.4, 0.9, 1.4], mule1: [0.6, 0.8, 1.3], mule2: [0.4, 0.8, 1.1],
  camel1: [0.7, 1, 1.8], camel2: [0.6, 1, 1.8], ox1: [0.5, 0.9, 1.4], ox2: [0.7, 1, 1.4],
  galley: [4.5, 20.2, 11], boat1: [1.1, 4.5, 4.4], boat2: [1, 3, 3],
  arms1: [1.1, 0.9, 1.3], arms2: [2.3, 1, 0.4], jars: [1.3, 0.7, 1.2], sacks: [1.3, 0.8, 1.4], wood: [1.6, 0.3, 1],
  kettle: [1.6, 0.9, 1], trough: [1.9, 0.9, 0.9], picket: [4.6, 0.2, 1.2], house1: [4.3, 3.4, 3.5], house2: [5.6, 4.7, 4.6],
} as const satisfies Record<string, readonly [number, number, number]>
export type GearModel = keyof typeof MODELS

/** what comes and goes together */
export type GearSet = 'persian-camp' | 'greek-camp' | 'villages' | 'throne' | 'galley' | 'boats'

export interface Piece {
  model: GearModel
  set: GearSet
  x: number
  y: number
  z: number
  /** which way its front (+z of the model) looks: 0 south, π/2 east */
  turn: number
  scale: number
  /** multiplies the model's own colours, linear */
  tint: readonly [number, number, number]
}

/** the walkthrough's steps and the film's chapters that show what does not stand there throughout */
const THRONE = { steps: ['day1-medes', 'day1-immortals', 'day2'], from: 'medes', to: 'day-two' } as const
const AFTER = { step: 'aftermath', chapter: 'aftermath' } as const
const ALWAYS: readonly GearSet[] = ['persian-camp', 'greek-camp', 'villages']
/** what stands in a step of the walkthrough */
export const setsOfStep = (id: string): GearSet[] => [
  ...ALWAYS,
  ...((THRONE.steps as readonly string[]).includes(id) ? ['throne' as const] : []),
  id === AFTER.step ? 'boats' : 'galley',
]
/** what stands at a moment of the film */
export const setsAt = (time: number): GearSet[] => [
  ...ALWAYS,
  ...(during(time, THRONE.from as ChapterId, THRONE.to as ChapterId) ? ['throne' as const] : []),
  during(time, AFTER.chapter) ? 'boats' : 'galley',
]

/** An oblong on the ground: its middle, half its sides, and the way it is turned. */
interface Plot { x: number; z: number; w: number; d: number; sin: number; cos: number; set?: GearSet }
const plot = (x: number, z: number, w: number, d: number, turn: number): Plot => ({ x, z, w, d, sin: Math.sin(turn), cos: Math.cos(turn) })
const plotOf = (model: GearModel, x: number, z: number, turn: number, scale: number): Plot => {
  const [side, back, front] = MODELS[model], ahead = (front - back) / 2 * scale
  return plot(x + Math.sin(turn) * ahead, z + Math.cos(turn) * ahead, side * scale, (front + back) / 2 * scale, turn)
}
/** metres from a point to a plot, 0 on it */
function gap(p: Plot, x: number, z: number) {
  const dx = x - p.x, dz = z - p.z
  return Math.hypot(Math.max(0, Math.abs(dx * p.cos - dz * p.sin) - p.w), Math.max(0, Math.abs(dx * p.sin + dz * p.cos) - p.d))
}
/** whether two plots come within `room` metres of each other */
function meet(a: Plot, b: Plot, room: number) {
  const dx = b.x - a.x, dz = b.z - a.z
  for (const [p, q] of [[a, b], [b, a]]) {
    const cos = Math.abs(p.cos * q.cos + p.sin * q.sin), sin = Math.abs(p.sin * q.cos - p.cos * q.sin)
    if (Math.abs(dx * p.cos - dz * p.sin) > p.w + q.w * cos + q.d * sin + room) return false
    if (Math.abs(dx * p.sin + dz * p.cos) > p.d + q.w * sin + q.d * cos + room) return false
  }
  return true
}

const CELL = 16
const cellOf = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)
/** plots, found by where they lie */
class Ground {
  private cells = new Map<number, Plot[]>()
  add(p: Plot) {
    const reach = Math.hypot(p.w, p.d)
    for (let x = Math.floor((p.x - reach) / CELL); x <= (p.x + reach) / CELL; x++) for (let z = Math.floor((p.z - reach) / CELL); z <= (p.z + reach) / CELL; z++) {
      const list = this.cells.get(x * 65536 + z)
      if (list) list.push(p)
      else this.cells.set(x * 65536 + z, [p])
    }
  }
  /** whether a place lies within `clear` metres of anything; `clear` is less than a cell */
  near(x: number, z: number, clear: number, sets?: readonly GearSet[]) {
    for (const at of clear > 0 ? [[-clear, -clear], [-clear, clear], [clear, -clear], [clear, clear]] : [[0, 0]])
      for (const p of this.cells.get(cellOf(x + at[0], z + at[1])) ?? []) if ((!sets || (p.set && sets.includes(p.set))) && gap(p, x, z) <= clear) return true
    return false
  }
  crossed(p: Plot, room: number) {
    const reach = Math.hypot(p.w, p.d) + room
    for (let x = Math.floor((p.x - reach) / CELL); x <= (p.x + reach) / CELL; x++) for (let z = Math.floor((p.z - reach) / CELL); z <= (p.z + reach) / CELL; z++)
      for (const q of this.cells.get(x * 65536 + z) ?? []) if (meet(p, q, room)) return true
    return false
  }
}

/** the king's enclosure in the camp */
export const ROYAL = { x: -2800, z: -300, along: 10, deep: 8 }
/** the Greek camp behind the wall: clear of the mound and of the army that will close round it */
const GREEK = { x0: 548, x1: 940 }
/** the Greek despatch boat, run up on the beach by the camp (8.21) */
export const GALLEY = { x: 612 }
/** the king's seat on the slope over the pass, looking down to where the fronts meet */
export const THRONE_AT = { x: -140, behind: 24 }

const EAST = Math.PI / 2, WEST = -Math.PI / 2, SEA = Math.PI
/** undyed wool and linen, goat hair, and here and there a dye: what a tent's cloth is multiplied by */
const CLOTH = [[1, 1, 1], [0.86, 0.83, 0.78], [0.72, 0.66, 0.58], [1.05, 0.98, 0.86], [0.55, 0.47, 0.4], [0.78, 0.74, 0.68], [0.8, 0.5, 0.38], [0.6, 0.68, 0.66]] as const
const COATS = [[1, 1, 1], [0.8, 0.78, 0.76], [1.2, 1.1, 0.98], [0.62, 0.6, 0.6], [1.12, 0.95, 0.8]] as const

export interface Support {
  pieces: Piece[]
  /** x, y, z of every hearth, and which of them burn */
  hearths: Float32Array
  lit: boolean[]
}

function layOut() {
  const pieces: Piece[] = [], hearths: number[] = [], lit: boolean[] = []
  const taken = new Ground(), kept = new Ground()
  const rnd = mulberry(480_08)
  const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]
  const shade = (by: number, of: readonly number[] = [1, 1, 1]): Piece['tint'] => { const v = 1 - by / 2 + rnd() * by; return [of[0] * v, of[1] * v, of[2] * v] }

  interface Put { size?: number; tint?: Piece['tint']; room?: number; steep?: number; set?: GearSet; y?: number; /** put there whatever is in the way */ surely?: boolean }
  let set: GearSet = 'persian-camp'
  /** stands a model somewhere if there is room; whether it did */
  const put = (model: GearModel, x: number, z: number, turn: number, o: Put = {}): boolean => {
    const scale = GEAR_SIZE * (o.size ?? 1), p = plotOf(model, x, z, turn, scale)
    if (!o.surely) {
      if (drawnHeight(x, z) < 1.2 || slopeAt(x, z, Math.max(3, Math.min(p.w, p.d))) > (o.steep ?? 0.2)) return false
      if (taken.crossed(p, o.room ?? 0.4) || kept.crossed(p, 0)) return false
    }
    let y = o.y ?? Infinity
    // a large thing stands level on the lowest of its ground, sunk a little into the rest
    if (o.y === undefined) for (const a of [-0.8, 0, 0.8]) for (const b of [-0.8, 0, 0.8]) {
      const w = a * p.w, d = b * p.d
      y = Math.min(y, drawnHeight(p.x + w * p.cos + d * p.sin, p.z - w * p.sin + d * p.cos))
    }
    p.set = o.set ?? set
    pieces.push({ model, set: p.set, x, y, z, turn, scale, tint: o.tint ?? shade(0.16) })
    taken.add(p)
    return true
  }
  const hearth = (x: number, z: number, burns: boolean) => {
    if (drawnHeight(x, z) < 1.2 || taken.near(x, z, 1.5) || kept.near(x, z, 1.5)) return false
    hearths.push(x, drawnHeight(x, z), z)
    lit.push(burns)
    taken.add(plot(x, z, 1.3, 1.3, 0))
    return true
  }
  /** keeps a road clear: along the pass at f, `half` metres to either side */
  const road = (x0: number, x1: number, f: number, half: number) => {
    for (let x = x0; x < x1; x += 10) {
      const z = stripZ(x, f), to = stripZ(x + 10, f)
      kept.add(plot(x + 5, (z + to) / 2, half, Math.hypot(10, to - z) / 2 + 2, Math.atan2(10, to - z)))
    }
  }

  /** A mess: men who eat and sleep together, their tents round one fire. */
  const mess = (x: number, z: number, o: { tents: readonly GearModel[]; arms: GearModel; dye: readonly number[]; most: number; awnings: number }) => {
    if (!hearth(x, z, rnd() < 0.62)) return
    const warm = lit[lit.length - 1]
    if (warm && rnd() < 0.6) pieces.push({ model: 'kettle', set, x, y: drawnHeight(x, z), z, turn: rnd() * 6.28, scale: GEAR_SIZE, tint: shade(0.2) })
    const n = o.most - Math.floor(rnd() * 2), first = rnd() * Math.PI * 2, open = Math.floor(rnd() * n)
    for (let i = 0; i < n; i++) {
      const a = first + (i + (rnd() - 0.5) * 0.24) * Math.PI * 2 / Math.max(3, n)
      const model = rnd() < o.awnings ? 'awning' : pick(o.tents)
      const away = 4.6 + MODELS[model][2] * GEAR_SIZE + rnd() * 1.6
      put(model, x + Math.sin(a) * away, z + Math.cos(a) * away, a + Math.PI + (rnd() - 0.5) * 0.3,
        { size: 0.94 + rnd() * 0.12, tint: shade(0.22, rnd() < 0.62 ? o.dye : pick(CLOTH)), room: 0.8 })
      // what stands between one tent and the next
      const b = a + Math.PI / Math.max(3, n), by = 6.5 + rnd() * 4
      const what = i === open ? o.arms : rnd() < 0.45 ? pick(['sacks', 'jars', 'wood', o.arms] as const) : null
      if (what) put(what, x + Math.sin(b) * by, z + Math.cos(b) * by, b + Math.PI + (rnd() - 0.5) * 0.8)
    }
  }
  /** Messes over a stretch of ground, in rough lines, not quite level with each other. */
  const quarter = (x0: number, x1: number, z0: number, z1: number, step: number, turn: number, within: (x: number, z: number) => boolean, look: (x: number, z: number) => Parameters<typeof mess>[2]) => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = Math.hypot(x1 - x0, z1 - z0) / 2
    for (let u = -half; u < half; u += step) for (let v = -half; v < half; v += step) {
      const x = cx + u * Math.cos(turn) + v * Math.sin(turn) + (rnd() - 0.5) * step * 0.3, z = cz - u * Math.sin(turn) + v * Math.cos(turn) + (rnd() - 0.5) * step * 0.3
      const skip = rnd() < 0.1
      if (skip || x < x0 || x > x1 || z < z0 || z > z1 || !within(x, z)) continue
      mess(x, z, look(x, z))
    }
  }
  /** a stretch of picket rope with beasts tied along it, their heads to it */
  const line = (x: number, z: number, beasts: readonly GearModel[], full: number) => {
    if (!put('picket', x, z, 0)) return
    for (let i = 0; i < 5; i++) {
      if (rnd() > full) continue
      const model = pick(beasts), scale = 0.94 + rnd() * 0.1
      const out = (0.55 + MODELS[model][2] * scale) * GEAR_SIZE + rnd() * 0.5
      put(model, x + (i - 2) * 1.72 * GEAR_SIZE + (rnd() - 0.5) * 0.3, z + out, SEA + (rnd() - 0.5) * 0.24, { size: scale, tint: shade(0.2, pick(COATS)), room: -1.05 })
    }
  }

  /* ---------- the king's camp in the plain of Trachis ---------- */
  road(-3420, -2060, CAMP_ROAD, 24)
  {
    const { x, z, along, deep } = ROYAL, side = 8 * GEAR_SIZE, w = along * side / 2, d = deep * side / 2
    const royal: Put = { surely: true }
    // the tent looks east, as Xenophon has the Persian king's do (Cyropaedia 8.5.3)
    put('pavilion', x - 16, z, EAST, { ...royal, tint: [1, 1, 1] })
    for (let i = 0; i < along; i++) for (const s of [-1, 1]) put('screen', x - w + (i + 0.5) * side, z + s * d, s > 0 ? 0 : SEA, royal)
    for (let i = 0; i < deep; i++) {
      put('screen', x - w, z - d + (i + 0.5) * side, WEST, royal)
      // the way in is on the east, as the tent's door is
      if (i !== deep / 2 - 1 && i !== deep / 2) put('screen', x + w, z - d + (i + 0.5) * side, EAST, royal)
    }
    for (const s of [-1, 1]) {
      put('standard', x + w + 1, z + s * (side + 1.2), EAST, royal)
      put('standard', x + 6, z + s * 9, EAST, royal)
      put('tent2', x + 24, z + s * 32, s > 0 ? SEA : 0, { ...royal, tint: [1, 0.92, 0.86] })
      put('tent3', x + 44, z + s * 33, s > 0 ? SEA : 0, { ...royal, tint: [0.9, 0.62, 0.5] })
      put('awning', x + 2, z + s * 36, s > 0 ? SEA : 0, royal)
      put('jars', x - 8, z + s * 33, 0, royal)
    }
    kept.add(plot(x, z, w + 1, d + 1, 0))
    kept.add(plot(x + w + 14, z, 16, side + 4, 0))
  }
  // the Persians' covered wagons, their camels and their beasts of burden, by the road (7.83)
  for (let i = 0; i < 26; i++) {
    const along = -2740 + (i % 13) * 13.5, row = Math.floor(i / 13), s = stripZ(along + 4, CAMP_ROAD) - stripZ(along - 4, CAMP_ROAD)
    const turn = Math.atan2(8, s) + (rnd() - 0.5) * 0.16, off = 33 + row * 15
    const x = along, z = stripZ(x, CAMP_ROAD) + off / Math.sin(turn)
    const what = i % 13 < 8 ? (rnd() < 0.62 ? 'wagon1' : 'wagon2') : rnd() < 0.5 ? 'cart1' : 'cart3'
    if (!put(what, x, z, turn, { room: 0.6 }) || rnd() < 0.35) continue
    const beast = rnd() < 0.6 ? 'ox2' : 'ox1'
    put(beast, x + Math.cos(turn) * 4.6, z - Math.sin(turn) * 4.6, turn + (rnd() - 0.5) * 1.4, { tint: shade(0.25, pick(COATS)), room: 0.2 })
  }
  for (let i = 0; i < 34; i++) {
    const x = -2700 + (i % 9) * 9.5 + rnd() * 3, z = stripZ(x, CAMP_ROAD) + 74 + Math.floor(i / 9) * 9.5 + rnd() * 3
    put(rnd() < 0.55 ? 'camel2' : 'camel1', x, z, EAST + (rnd() - 0.5) * 1.6, { tint: shade(0.24), room: 0.5 })
  }
  // the horse, by the river, as far from the camels as the ground allows (7.87)
  for (let row = 0; row < 11; row++) for (let i = 0; i < 6; i++)
    line(-2580 + i * 15.2 + (i > 2 ? 9 : 0), -1000 + row * 17 + rnd() * 2, ['horse1', 'horse2', 'horse3'], 0.88)
  for (let i = 0; i < 7; i++) put(i % 2 ? 'trough' : 'sacks', -2590 + i * 16, -1016 + rnd() * 3, rnd() * 0.4)

  // the king's own ten thousand round him; the Medes nearest the pass; the rest of the host along the bay
  const royals = (x: number, z: number) => ((x + 2820) / 250) ** 2 + ((z + 300) / 240) ** 2 < 1
  quarter(-3070, -2560, -530, -40, 37, 0.06, royals, (x, z) => ({ tents: Math.hypot(x - ROYAL.x, z - ROYAL.z) < 120 ? ['tent3', 'tent2'] : ['tent3', 'tent1', 'tent3'], arms: 'arms2', dye: [0.92, 0.72, 0.6], most: 4, awnings: 0.12 }))
  quarter(-2650, -2270, -720, -330, 36, -0.32, (x, z) => ((x + 2455) / 180) ** 2 + ((z + 520) / 185) ** 2 < 1 && z > shoreline(x) + 24, () => ({ tents: ['tent1', 'tent3', 'tent1'], arms: 'arms2', dye: [0.95, 0.86, 0.66], most: 4, awnings: 0.2 }))
  const nation = (x: number, z: number) => Math.floor(fbm(x * 0.006 + 3.3, z * 0.006 + 8.1, 2) * 23.9) % CLOTH.length
  quarter(-3420, -2600, -1260, -640, 38, 0.17, (x, z) => ((x + 2990) / 420) ** 2 + ((z + 915) / 345) ** 2 < 1, (x, z) => {
    const n = nation(x, z)
    return { tents: n % 3 === 0 ? ['tent3', 'tent1'] : n % 3 === 1 ? ['tent1'] : ['tent1', 'tent3', 'tent2'], arms: 'arms2', dye: CLOTH[n], most: n % 2 ? 4 : 5, awnings: n % 3 === 1 ? 0.5 : 0.15 }
  })

  /* ---------- the Greek camp behind the wall ---------- */
  set = 'greek-camp'
  // the allies march away through it (7.220), and the king's army follows by the shore
  road(330, 2500, 0.4, 21)
  road(60, 1010, 0.78, 29)
  // and the Thebans give themselves up on its near side (7.233; script.ts: LAST_STAND)
  kept.add(plot(560, -190, 16, 13, 0))
  // the arms of those who hold the wall
  for (const [x, f] of [[72, 0.14], [78, 0.18], [74, 0.84], [80, 0.8], [86, 0.15]]) put('arms1', x, stripZ(x, f), rnd() * 6.28, { steep: 0.3 })
  // the boat first, for it needs the water's edge: her stern is run up on the beach, her bow to the sea
  {
    const { x } = GALLEY
    let edge = shoreline(x)
    while (drawnHeight(x, edge) < 0) edge += 0.1
    put('galley', x, edge - 13 * GEAR_SIZE, SEA, { surely: true, y: 0, set: 'galley', tint: [1, 1, 1] })
    put('jars', x + 9, edge + 13, 0.4, { room: 0 })
    put('sacks', x + 13, edge + 15.5, 0.9, { room: 0 })
    put('wood', x - 9, edge + 14, 2.6, { room: 0 })
  }
  // carts in from Alpeni, and the mules that drew them
  for (let i = 0; i < 11; i++) {
    const x = 690 + (i % 6) * 12.5 + rnd() * 2, z = stripZ(x, 0.4) + 29 + Math.floor(i / 6) * 13 + rnd() * 2
    put(pick(['cart1', 'cart2', 'cart3']), x, z, SEA + 0.1 + (rnd() - 0.5) * 0.5, { room: 0.5 })
  }
  for (let i = 0; i < 4; i++) line(702 + i * 15.6, stripZ(700, 0.4) + 58 + rnd() * 2, ['mule1', 'mule2', 'mule2'], 0.8)
  for (let i = 0; i < 9; i++) put(pick(['sacks', 'jars', 'wood']), 768 + (i % 3) * 5, stripZ(770, 0.4) + 30 + Math.floor(i / 3) * 4.6, rnd() * 0.5, { room: 0.2 })
  for (let i = 0; i < 3; i++) put('ox1', 764 + i * 6, stripZ(770, 0.4) + 50 + rnd() * 3, rnd() * 6.28, { tint: shade(0.25, pick(COATS)) })
  const greek = (): Parameters<typeof mess>[2] => ({ tents: ['tent1', 'tent1', 'tent1', 'tent2'], arms: 'arms1', dye: CLOTH[Math.floor(rnd() * 4)], most: 4, awnings: 0.22 })
  for (const [lo, hi] of [[0.04, 0.33], [0.47, 0.69]]) quarter(GREEK.x0, GREEK.x1, -360, 0, 31, 0.05, (x, z) => {
    const f = (z - cliffFoot(x)) / (shoreline(x) - cliffFoot(x))
    return f > lo && f < hi
  }, greek)

  /* ---------- the villages ---------- */
  set = 'villages'
  const village = (n: number, x0: number, x1: number, z: (x: number) => number, steep: number, room: number) => {
    for (let k = 0, stood = 0; k < n * 60 && stood < n; k++) {
      const x = x0 + rnd() * (x1 - x0)
      if (put(rnd() < 0.68 ? 'house1' : 'house2', x, z(x), Math.round(rnd() * 3) * EAST + (rnd() - 0.5) * 0.5, { steep, room, tint: shade(0.2), size: 0.9 + rnd() * 0.2 })) stood++
    }
  }
  // Alpeni, where the Greeks meant to get their food (7.176); Anthela (7.200); Trachis under its crags
  village(20, 1800, 1990, (x) => stripZ(x, rnd() < 0.4 ? 0.08 + rnd() * 0.2 : 0.5 + rnd() * 0.24), 0.2, 3)
  village(11, -1190, -1030, (x) => stripZ(x, 0.05 + rnd() * 0.17), 0.2, 3)
  village(34, -3480, -2960, () => 200 + rnd() * 160, 0.3, 2)
  for (const x of [1836, 1861, 1889, -1076, -1052, 655, 668]) {
    let edge = shoreline(x)
    while (drawnHeight(x, edge) < 0.75) edge += 0.1
    put('boat2', x, edge + 4, SEA + (rnd() - 0.5) * 0.5, { steep: 0.4, tint: shade(0.4), surely: true })
  }

  /* ---------- the king's seat on the slope (7.212) ---------- */
  {
    const { x, behind } = THRONE_AT, z = cliffFoot(x) + behind
    // it looks to where the fronts meet before the wall
    const turn = Math.atan2(-112 - x, stripZ(-112, 0.5) - z), y = drawnHeight(x, z)
    // he sits in the cliff's shade all morning, and under a canopy: lighter stuffs than the eye would guess, or he is a silhouette
    put('dais', x, z, turn, { set: 'throne', surely: true, y, tint: [1.8, 1.8, 1.8] })
    pieces.push({ ...pieces[pieces.length - 1], model: 'court', tint: [2.6, 2.6, 2.6] })
  }

  /* ---------- the fleet's sailors come to see the dead (8.25) ---------- */
  for (let i = 0; i < 13; i++) {
    const x = 262 + i * 15.5 + (rnd() - 0.5) * 7
    let edge = shoreline(x)
    while (drawnHeight(x, edge) < 0.5) edge += 0.1
    put('boat1', x, edge + 2.4 + rnd() * 2.4, SEA + (rnd() - 0.5) * 0.44, { steep: 0.5, tint: shade(0.35), set: 'boats', surely: true })
  }
  return { support: { pieces, hearths: Float32Array.from(hearths), lit } satisfies Support, taken, kept }
}

let laid: ReturnType<typeof layOut> | null = null
const all = () => (laid ??= layOut())
/** everything that stands in either camp, in the villages and on the shore */
export const support = (): Support => all().support
/** where everything of these sets stands, as one number (fingerprint.ts) */
export function gearHash(sets: readonly GearSet[]): number {
  const { pieces, hearths, lit } = support()
  let h = 0x811c9dc5
  const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v) & 0xffff), 0x01000193) }
  const names = Object.keys(MODELS)
  for (const p of pieces) if (sets.includes(p.set)) [names.indexOf(p.model), p.x, p.z, p.turn * 10, p.scale * 20].forEach(mix)
  hearths.forEach((v, i) => mix(i % 3 === 0 && lit[i / 3] ? v + 0x4000 : v))
  return h >>> 0
}
/** whether a place lies on, or within `clear` metres of, anything laid out here, at any time of the battle */
export const occupied = (x: number, z: number, clear: number) => all().taken.near(x, z, clear)
/** whether a place lies under something of these sets */
export const inTheWay = (x: number, z: number, sets: readonly GearSet[]) => all().taken.near(x, z, 0, sets)
/** whether a tree here would stand between the king and the fight he watches */
export function overlooked(x: number, z: number) {
  const from = THRONE_AT.x, seat = cliffFoot(from) + THRONE_AT.behind, to = stripZ(-105, 0.5), length = Math.hypot(-105 - from, to - seat)
  const ax = (-105 - from) / length, az = (to - seat) / length
  const ahead = (x - from) * ax + (z - seat) * az, aside = (z - seat) * ax - (x - from) * az
  return ahead > 4 && ahead < length && aside > -10 && aside < 22 - ahead * 0.1
}
/** whether a place is kept clear of idlers: the camp's road, the king's court */
export const keptClear = (x: number, z: number) => all().kept.near(x, z, 0)

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), at3 = new THREE.Vector3(), size3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
/** where a piece stands, as a matrix */
export const standing = (p: Piece, out = m) => out.compose(at3.set(p.x, p.y, p.z), q.setFromAxisAngle(UP, p.turn), size3.setScalar(p.scale))
