// One set of colours for the whole app. Each family of states keeps one hue; within
// it, a state's shade (src/data/shades.json, written by npm run build:shades) is chosen
// so that states which share a border, on the map or in the timeline, can be told apart.
// The colours are worked out once, as the data is loaded, so the map, the timeline, the
// swatches, the charts and the poster cannot drift apart.
//
// Every state colour is light enough to carry black type (at least 4.5:1), and none
// comes near the pale blue of the water or the pale grey of land without a state.
import type { EntityIndex, EntityInfo, Timeline } from '../types'
import shades from '../data/shades.json' with { type: 'json' }

export const INK = '#14181d'
export const WATER = '#cfe4ef'
export const SHORE = '#9fc1d3'
/** land no state holds, whoever lives there */
export const LAND = '#eeedea'
/** the timeline's "other states" band */
export const OTHER = '#ccd0d3'
/** a state without a family: nearly always one that only the second source draws */
const STONE = '#cfc7bb'

type Oklch = [l: number, c: number, h: number]

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

/** hex to OKLCH (Björn Ottosson's matrices); hue in degrees */
export function oklch(hex: string): Oklch {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(a, bb),
    ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  ]
}

const rgbOf = ([L, C, H]: Oklch): number[] => {
  const [a, b] = [C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)]
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** OKLCH to hex, giving up chroma rather than hue or lightness when the screen cannot show it */
export function hexOf([L, C, H]: Oklch): string {
  let c = C
  let rgb = rgbOf([L, c, H])
  while (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) rgb = rgbOf([L, (c -= 0.004), H])
  return `#${rgb.map((v) => Math.round(toGamma(Math.max(0, Math.min(1, v))) * 255).toString(16).padStart(2, '0')).join('')}`
}

const mix = (from: number, to: number, share: number) => from + (to - from) * share

/**
 * Each family's hue, how far its members lean to either side of it, its chroma, and its
 * darkest and lightest shade. The clear shades lean down the colour wheel and the muted
 * ones up it; India's lean is the other way round, so that its clear shades are gold and
 * keep away from the oranges of Iberia.
 */
const FAMILIES: Record<string, [hue: number, lean: number, chroma: number, dark: number, light: number]> = {
  americas: [248, 11, 0.115, 0.64, 0.82],
  iberia: [60, 7, 0.135, 0.7, 0.85],
  britain: [11, 5, 0.135, 0.68, 0.84],
  france: [289, 10, 0.115, 0.64, 0.82],
  germany: [119, 10, 0.112, 0.78, 0.91],
  'north-europe': [219, 12, 0.077, 0.63, 0.81],
  italy: [27, 5, 0.14, 0.64, 0.8],
  greece: [233, 8, 0.1, 0.72, 0.84],
  byzantium: [335, 5, 0.12, 0.69, 0.77],
  russia: [138, 9, 0.11, 0.66, 0.84],
  turks: [46, 6, 0.145, 0.64, 0.77],
  egypt: [99, 5, 0.135, 0.84, 0.91],
  mesopotamia: [72, 10, 0.075, 0.68, 0.88],
  arabia: [182, 10, 0.1, 0.63, 0.82],
  persia: [311, 10, 0.11, 0.66, 0.86],
  india: [75, -8, 0.135, 0.74, 0.9],
  steppe: [269, 14, 0.115, 0.65, 0.86],
  china: [162, 10, 0.105, 0.7, 0.87],
  japan: [353, 6, 0.105, 0.73, 0.86],
  seasia: [201, 11, 0.1, 0.67, 0.86],
  africa: [42, 12, 0.077, 0.64, 0.85],
}
/** shades per family: six steps of lightness, each clear (even) or muted (odd) */
export const SHADES = 12

/** a family's own colour, or one of its shades: the lighter ones are also paler, as tints are */
export function familyColour(family: string, shade?: number): string {
  const [hue, lean, chroma, dark, light] = FAMILIES[family]
  if (shade === undefined) return hexOf([mix(dark, light, 0.5), chroma * 0.9, hue])
  const step = (shade >> 1) / (SHADES / 2 - 1)
  const muted = shade % 2 === 1
  return hexOf([mix(dark, light, step), chroma * (1.06 - 0.3 * step) * (muted ? 0.82 : 1.08), hue + (muted ? lean : -lean)])
}

/** a published state as the app colours it */
export function stateColour(id: string, info: EntityInfo): string {
  if (id === '_other') return OTHER
  if (info.k === 'c') return hexOf([0.885 + (oklch(info.c)[0] - 0.86) * 0.4, 0.004, 90])
  if (!info.f || !FAMILIES[info.f]) return STONE
  return familyColour(info.f, (shades as Record<string, number>)[id] ?? id.length % SHADES)
}
/** the same colour, darker: a line around a field of it */
export function deep(hex: string): string {
  const [l, c, h] = oklch(hex)
  return hexOf([l * 0.62, c, h])
}
/** the same colour, nearly white: a ground to draw it on */
export function pale(hex: string): string {
  const [, c, h] = oklch(hex)
  return hexOf([0.965, c * 0.13, h])
}
/** what becomes of every other state while one is selected: grey, but still told from its neighbours */
export function quiet(hex: string): string {
  const [l, c, h] = oklch(hex)
  return hexOf([mix(0.87, l + 0.12, 0.35), c * 0.1, h])
}

/** the data files with the colours the app shows, for everything that draws */
export function retune(timeline: Timeline, entities: EntityIndex): [Timeline, EntityIndex] {
  return [
    { ...timeline, families: timeline.families.map((f) => ({ ...f, color: FAMILIES[f.id] ? familyColour(f.id) : f.color })) },
    Object.fromEntries(Object.entries(entities).map(([id, e]) => [id, { ...e, c: stateColour(id, e) }])),
  ]
}

export const colourOf = (entities: EntityIndex, id: string): string => entities[id]?.c ?? OTHER
