/**
 * The walkthrough: who stands where at each step, where the camera goes, and
 * what the narration says. Positions are in the terrain's metre coordinates
 * (x west→east, z north→south); heights are resolved against the heightfield
 * at runtime.
 */

import { at } from './timeline'
import type { GearSet } from './support'

export type Side = 'greek' | 'persian'

export interface GroupDef {
  id: string
  label: string
  side: Side
  /** tunic / cloak colour */
  color: number
  /** figures rendered; each figure stands for FIGURE_SCALE men */
  count: number
}

/** one rendered figure represents this many soldiers */
export const FIGURE_SCALE = 5

/** vertical field of view of the live camera, degrees; the Blender renders use the same */
export const CAMERA_FOV = 46

/** seconds after arriving at a step when its Cycles still takes over from the live view;
 * marching columns are rendered, and held, at this moment */
export const STILL_SECONDS = 4

export const GROUPS: GroupDef[] = [
  { id: 'spartans', label: 'Spartans — 300', side: 'greek', color: 0xa8262c, count: 60 },
  { id: 'thespians', label: 'Thespians — 700', side: 'greek', color: 0x2f5a9c, count: 140 },
  { id: 'thebans', label: 'Thebans — 400', side: 'greek', color: 0x4a8a40, count: 80 },
  {
    id: 'allies',
    label: 'Peloponnesians, Locrians & others — ~4,500',
    side: 'greek',
    color: 0x9c8a3a,
    count: 900,
  },
  { id: 'phocians', label: 'Phocians on the mountain — 1,000', side: 'greek', color: 0x5f93a6, count: 200 },
  {
    id: 'host',
    label: 'Persian host — schematic 30,000 shown',
    side: 'persian',
    color: 0xb9752f,
    count: 6000,
  },
  { id: 'medes', label: 'Medes & Cissians — schematic 10,000 shown', side: 'persian', color: 0xd6a03c, count: 2000 },
  { id: 'immortals', label: 'The Immortals — 10,000', side: 'persian', color: 0x6a3d9e, count: 2000 },
]

/**
 * Where a placement stands. On the coastal track give `f`, the fraction of
 * the strip's width measured from the cliff foot (0) to the shore (1); every
 * figure is then kept on the flat. On the mountain give an absolute `z`.
 */
interface Spot {
  x: number
  z?: number
  f?: number
}

export type Placement =
  | { kind: 'hidden' }
  | { kind: 'coastal-column'; head: number; tail: number; abreast: number; f: number }
  | (Spot & {
      kind: 'block'
      /** direction the front rank faces, radians (0 = +z south, π/2 = +x east) */
      heading: number
      cols: number
      spacing?: number
      /** metres from one rank to the next, when it differs from `spacing` */
      depth?: number
      /** the way the men face, when they turn about in their places (a feigned retreat) */
      face?: number
    })
  | (Spot & { kind: 'scatter'; rx: number; rz: number; /** a common facing; each man's own otherwise */ face?: number; /** in camp: most of them round the fires there (support.ts) */ camped?: true })
  | (Spot & { kind: 'ring'; rMin: number; rMax: number; facing?: 'in' | 'out'; startAngle?: number; endAngle?: number })
  | {
      kind: 'column'
      /** fraction of the Anopaea path covered by the head and tail of the column */
      t0: number
      t1: number
      abreast: number
      /** path fraction per second the column keeps marching after arriving */
      march?: number
    }

export type Lighting = 'day' | 'dawn' | 'night' | 'dusk'

export interface CameraSpot {
  /** x, z, metres above ground */
  pos: [number, number, number]
  target: [number, number, number]
}

export interface Stage {
  id: string
  kicker: string
  title: string
  /** narration; simple inline HTML */
  text: string
  camera: CameraSpot
  light: Lighting
  units: Record<string, Placement>
  /** light up the Anopaea path */
  path?: boolean
  /** the moment of the film this step's men are caught in, seconds: who fights, who has fallen */
  moment?: number
}

const WEST = -Math.PI / 2 // facing −x
const EAST = Math.PI / 2 // facing +x
const MID = 0.5

const block = (x: number, heading: number, cols: number, spacing = 2.4): Placement => ({
  kind: 'block',
  x,
  f: MID,
  heading,
  cols,
  spacing,
})
/** files abreast in the Persian columns of attack: as many as the ground lets through */
export const PERSIAN_FILES: Record<string, number> = { medes: 20, immortals: 20, host: 42 }
/** a formation set by where its front rank stands, not its centre */
export function line(id: string, front: number, heading: number, cols: number, spacing: number, depth: number, f = MID, face?: number): Placement {
  const rows = Math.ceil(GROUPS.find((g) => g.id === id)!.count / cols)
  return { kind: 'block', x: front - Math.sign(Math.sin(heading)) * (rows - 1) / 2 * depth, f, heading, cols, spacing, depth, face }
}
/** Hoplites in close order: shield by shield, the ranks a spear's reach apart. */
export const phalanx = (id: string, front: number, cols: number, f = MID, face?: number) => line(id, front, WEST, cols, 1.85, 2.15, f, face)
/** Persian foot, looser and very much deeper. */
export const column = (id: string, front: number, f = MID) => line(id, front, EAST, PERSIAN_FILES[id], 2.2, 2.25, f)
/** metres from where two fronts meet to either front rank: spears cross, men do not */
export const REACH = 1.95
/** where the fronts meet before the wall on the first two days, x */
export const GATE = -121
/**
 * The Spartans' feigned retreat (Herodotus 7.211), in seconds from the start of its chapter: they
 * break off, run, halt and face about, and the Immortals, slow to see it and then all in a rush,
 * come on to their spears. `ground`: how far back the fight has moved, metres. The open ground
 * between them and the ground lost are ours, so that the trick can be read: in Herodotus they turn
 * as they are being overtaken, and the Persians win no part of the pass.
 */
export const FEINT = { breaks: 2.5, runs: 3.6, chase: 5.6, halts: 10.2, faces: 11.3, meets: 15.4, ground: 19.5 } as const

/** the road through the Persian camp, kept clear of tents: how far across the plain it runs, from the foot of the mountain (0) to the sea (1) */
export const CAMP_ROAD = .24

const scatter = (x: number, f: number, rx: number, rz: number): Placement => ({ kind: 'scatter', x, f, rx, rz })
const camped = (x: number, f: number, rx: number, rz: number): Placement => ({ kind: 'scatter', x, f, rx, rz, camped: true })
const HIDDEN: Placement = { kind: 'hidden' }

const PHOCIAN_POST: Placement = { kind: 'scatter', x: 300, z: 1420, rx: 90, rz: 60 }
const PHOCIAN_REFUGE: Placement = { kind: 'scatter', x: 420, z: 1560, rx: 60, rz: 45 }

const greeksAtWall: Record<string, Placement> = {
  spartans: phalanx('spartans', -46, 12),
  thespians: block(130, WEST, 10),
  thebans: block(200, WEST, 8, 2.6),
  allies: camped(620, MID, 280, 120),
  phocians: PHOCIAN_POST,
}

// three camps side by side on the Spercheios plain, not one inside another: the king and his guard nearest the mountain (support.ts lays out their tents)
const CAMP = {
  host: camped(-2990, 0.36, 420, 345),
  medes: camped(-2455, 0.61, 175, 180),
  immortals: camped(-2820, 0.117, 240, 225),
}
const persianCamp: Record<string, Placement> = { ...CAMP }

/** Kolonos: the survivors packed on the mound, facing out, and the army closed round them. */
export const LAST_STAND: Record<string, Placement> = {
  spartans: { kind: 'ring', x: 350, z: -125, rMin: 0, rMax: 12, facing: 'out' },
  thespians: { kind: 'ring', x: 350, z: -125, rMin: 13, rMax: 25, facing: 'out' },
  // apart from both the defenders and the Immortals' arc: they have surrendered
  thebans: { kind: 'block', x: 560, z: -190, heading: EAST, cols: 8 },
  host: { kind: 'ring', x: 350, z: -125, rMin: 62, rMax: 250, startAngle: Math.PI * .52, endAngle: Math.PI * 1.48 },
  medes: block(-340, EAST, 30),
  immortals: { kind: 'ring', x: 350, z: -125, rMin: 62, rMax: 185, startAngle: -Math.PI * .48, endAngle: Math.PI * .48 },
}

/** How far from straight down the visitor's camera may tilt. A step that asks for more is thrown into the air to obey it. */
export const MOST_TILT = Math.PI * 0.49

export const STAGES: Stage[] = [
  {
    id: 'overview',
    kicker: 'August 480 BC',
    title: 'The Hot Gates',
    text:
      'Xerxes’ army has marched from the Hellespont through Thrace, Macedonia and Thessaly. The Greek alliance chooses to hold two bottlenecks at once: the fleet at Artemisium, and the army here, where Mount Kallidromo drops into the Malian Gulf and leaves a coastal track pinched into three narrow <em>gates</em>. In 480 BC the sea lapped almost at the foot of the cliffs; the wide plain there today is twenty-five centuries of river silt. Sulphur springs beside the middle gate gave the pass its name: <em>Thermopylae</em>, the Hot Gates.',
    camera: { pos: [1900, -2400, 1500], target: [-400, -250, 0] },
    light: 'day',
    units: { ...greeksAtWall, ...persianCamp },
  },
  {
    id: 'trachis',
    kicker: 'The Persian camp',
    title: 'Xerxes waits at Trachis',
    text:
      'The Great King camps on the Spercheios plain beneath Trachis, across the river Asopos. Herodotus counts 1,700,000 foot soldiers; modern estimates run from 70,000 to 300,000, and any of them dwarfs the 7,000 Greeks. The Persian troops, the Immortals among them, have brought covered wagons for their concubines and servants, and camels and pack animals to carry their food. A mounted scout rides up to the pass and reports Spartans exercising and combing their long hair. Demaratus, the exiled Spartan king in Xerxes’ train, explains what it means: they are preparing to die. Xerxes waits four days for the Greeks to run away.',
    camera: { pos: [-2540, -470, 48], target: [-2850, -345, 0] },
    light: 'day',
    units: { ...greeksAtWall, ...persianCamp },
  },
  {
    id: 'wall',
    kicker: 'The Greek position',
    title: 'The Middle Gate and the Phocian Wall',
    text:
      'Leonidas holds the middle gate. Herodotus describes even tighter, wagon-width approaches elsewhere along the pass. The Phocians had once built a wall here against Thessalian raids; the Greeks rebuild it and pitch camp behind. Roughly 7,000 hoplites: 300 Spartans, each chosen because he had a living son; 700 Thespians; 400 Thebans; some 2,800 other Peloponnesians; the Opuntian Locrians in full force; and 1,000 Phocians, posted on the mountain. The hot springs bubble a few hundred paces to the west. For food they count on the village of Alpeni, and a thirty-oared galley lies ready to carry news to the fleet at Artemisium.',
    camera: { pos: [-150, -450, 45], target: [50, -285, 5] },
    light: 'day',
    units: { ...greeksAtWall, ...persianCamp },
  },
  {
    id: 'day1-medes',
    kicker: 'Day one',
    title: 'The Medes are thrown back',
    text:
      'On the fifth day Xerxes attacks. The Medes and Cissians come first and, in Herodotus’ words, are <em>roughly handled</em>: on a front a few dozen men wide, numbers count for nothing, and Greek spears out-reach Persian ones. The allied contingents fight in rotation, city by city, and the Spartans stage feigned retreats that draw the Persians on to their spears. When told that Persian arrows would hide the sun, the Spartan Dieneces answered that they would fight in the shade.',
    camera: { pos: [-470, -560, 120], target: [-160, -250, 5] },
    light: 'day',
    moment: at('medes', 12),
    units: {
      spartans: phalanx('spartans', GATE + REACH, 20),
      thespians: phalanx('thespians', -103, 20),
      thebans: block(40, WEST, 8, 2.6),
      allies: camped(560, MID, 260, 110),
      phocians: PHOCIAN_POST,
      host: camped(-2750, 0.3, 550, 480),
      medes: column('medes', GATE - REACH),
      immortals: scatter(-1300, MID, 230, 120),
    },
  },
  {
    id: 'day1-immortals',
    kicker: 'Day one, afternoon',
    title: 'The Immortals fare no better',
    text:
      'Xerxes sends in the Immortals: Hydarnes’ 10,000, the royal guard, so called because a fallen man was replaced at once. In the gate their shorter spears and restricted frontage put them at a disadvantage, and the phalanx holds. The king, watching from a throne, is said to have leapt to his feet three times in fear for his army.',
    camera: { pos: [-380, -440, 38], target: [-170, -280, 6] },
    light: 'day',
    moment: at('immortals', 18),
    units: {
      spartans: phalanx('spartans', GATE + FEINT.ground + REACH, 20),
      thespians: block(10, WEST, 10),
      thebans: block(160, WEST, 8, 2.6),
      allies: camped(560, MID, 260, 110),
      phocians: PHOCIAN_POST,
      host: camped(-2750, 0.3, 550, 480),
      medes: scatter(-1200, MID, 300, 130),
      immortals: column('immortals', GATE + FEINT.ground - REACH),
    },
  },
  {
    id: 'day2',
    kicker: 'Day two',
    title: 'The assaults fail again',
    text:
      'The Persians try once more, hoping wounds and exhaustion will tell. They do not: the wall, the rotation of fresh contingents and the discipline of the phalanx hold. Xerxes is, Herodotus says, <em>at a loss</em> — until a Malian from Trachis, Ephialtes son of Eurydemus, asks to see him. He knows a path over the mountain, and he wants to be paid for it.',
    camera: { pos: [-140, 20, 160], target: [-220, -260, 5] },
    light: 'day',
    moment: at('day-two', 9),
    units: {
      spartans: block(100, WEST, 8),
      thespians: phalanx('thespians', GATE + REACH, 20),
      thebans: block(10, WEST, 8, 2.6),
      allies: camped(560, MID, 260, 110),
      phocians: PHOCIAN_POST,
      host: block(-760, EAST, 70, 2.8),
      medes: column('medes', GATE - REACH),
      immortals: scatter(-1300, MID, 230, 120),
    },
  },
  {
    id: 'anopaea',
    kicker: 'Night of day two',
    title: 'Ephialtes leads the Immortals over the mountain',
    text:
      'At the hour when the lamps are lit, Hydarnes and the Immortals leave camp with Ephialtes as their guide. The Anopaea path climbs from the gorge of the Asopos, follows the spine of Kallidromo through oak forest, and comes down behind the East Gate at Alpeni. They march all night. Leonidas knew of the path: it is why the 1,000 Phocians, who had offered to guard it, were posted near its summit.',
    camera: { pos: [-3520, -1640, 880], target: [-1500, 500, -40] },
    light: 'night',
    path: true,
    units: {
      ...greeksAtWall,
      host: CAMP.host,
      medes: CAMP.medes,
      immortals: { kind: 'column', t0: 0.02, t1: 0.36, abreast: 3, march: 0.004 },
    },
  },
  {
    id: 'dawn',
    kicker: 'Dawn, day three',
    title: 'The Phocians are surprised',
    text:
      'Near the summit, in the still air before sunrise, the Phocians hear the tread of thousands of feet on fallen oak leaves. They arm too late. Hydarnes at first fears they are Spartans; Ephialtes tells him otherwise, and the Persians shower them with arrows. The Phocians withdraw to a hilltop and brace themselves to die — but the Immortals ignore them and hurry on downhill. Behind them, lookouts are already running down toward the Greek camp.',
    camera: { pos: [-200, 1900, 300], target: [322, 1362, 15] },
    light: 'dawn',
    path: true,
    units: {
      ...greeksAtWall,
      phocians: PHOCIAN_REFUGE,
      host: CAMP.host,
      medes: CAMP.medes,
      immortals: { kind: 'column', t0: 0.42, t1: 0.72, abreast: 3, march: 0.004 },
    },
  },
  {
    id: 'dismissal',
    kicker: 'Morning, day three',
    title: 'Leonidas dismisses the allies',
    text:
      'A deserter from Xerxes’ camp, Tyrrhastiadas of Cyme, brings the same news the lookouts do: the pass is turned. At a hurried council most of the allies are released, and they march east through Alpeni while they still can. The 700 Thespians under Demophilus refuse to go. The Thebans stay too — as hostages, Herodotus insists. The Spartans remain because, in his words, it was not fitting for them to abandon the post they had come to guard.',
    camera: { pos: [-350, -700, 280], target: [600, -280, 8] },
    light: 'day',
    path: true,
    units: {
      spartans: block(40, WEST, 8),
      thespians: block(140, WEST, 10),
      thebans: block(230, WEST, 8, 2.6),
      allies: { kind: 'block', x: 2050, f: 0.4, heading: EAST, cols: 12, spacing: 2.6 },
      phocians: PHOCIAN_REFUGE,
      host: block(-900, EAST, 70, 2.8),
      medes: block(-1500, EAST, 44, 2.6),
      immortals: { kind: 'column', t0: 0.66, t1: 0.875, abreast: 3, march: 0.003 },
    },
  },
  {
    id: 'last-stand',
    kicker: 'The final fighting · day three',
    title: 'The last stand on Kolonos hill',
    text:
      'Knowing the end, the Greeks advance past the wall into the wider ground and fight Xerxes’ frontal assault until their spears splinter. Persian officers drive their men on with whips; many are trampled, or forced into the sea. Leonidas falls. The Greeks recover his body and, Herodotus says, drive back the attackers four times. When the Immortals appear at their backs the survivors retreat to this mound and fight with swords, then hands and teeth, until the Persians, Herodotus writes, <em>buried them under missiles</em>. The Thebans surrender. Xerxes has Leonidas’ head cut off and his body impaled.',
    camera: { pos: [230, -430, 70], target: [350, -140, 12] },
    light: 'day',
    moment: at('missiles', 2),
    units: {
      ...LAST_STAND,
      allies: HIDDEN,
      phocians: PHOCIAN_REFUGE,
    },
  },
  {
    id: 'aftermath',
    kicker: 'Aftermath',
    title: '“Go, tell the Spartans”',
    text:
      'The pass is open. The fleet withdraws from Artemisium, and Xerxes’ sailors take every boat they can find to come and look at the dead; Athens is evacuated and burned; the war is decided at Salamis that September and at Plataea the following summer. On this mound the Amphictyons later set up the epitaph that tradition gives to Simonides: <em>Stranger, tell the Spartans that here we lie, obedient to their words.</em> In 1939 Spyridon Marinatos found Persian bronze arrowheads scattered over Kolonos — the spot where the missiles fell.',
    camera: { pos: [432, -103, 20], target: [345, -108, 2] },
    light: 'dusk',
    moment: at('aftermath', 4),
    units: {
      spartans: LAST_STAND.spartans,
      thespians: LAST_STAND.thespians,
      thebans: HIDDEN,
      allies: HIDDEN,
      phocians: HIDDEN,
      host: scatter(-600, MID, 700, 150),
      medes: HIDDEN,
      immortals: scatter(900, MID, 350, 120),
    },
  },
]

export interface LabelDef {
  text: string
  x: number
  z: number
  /** metres above ground */
  up?: number
  /** de-emphasised place name */
  minor?: boolean
  /** shown only in one topography; both when omitted */
  mode?: 'ancient' | 'modern'
  /** shown only while this stands (support.ts) */
  set?: GearSet
}

export const LABELS: LabelDef[] = [
  { text: 'Malian Gulf', x: -300, z: -1700, up: 2, mode: 'ancient' },
  { text: 'coastline today', x: 400, z: -4040, up: 3, minor: true, mode: 'ancient' },
  { text: 'Malian Gulf', x: -300, z: -4500, up: 2, mode: 'modern' },
  { text: 'shoreline in 480 BC', x: -1100, z: -520, up: 4, minor: true, mode: 'modern' },
  { text: 'silted plain of the Spercheios', x: 300, z: -2600, up: 4, mode: 'modern' },
  { text: 'Spercheios', x: -2200, z: -2950, up: 4, minor: true, mode: 'modern' },
  { text: 'A1 motorway', x: 1200, z: -1730, up: 4, minor: true, mode: 'modern' },
  { text: 'old national road', x: -1500, z: -540, up: 4, minor: true, mode: 'modern' },
  { text: 'Leonidas monument (1955)', x: 330, z: -365, up: 16, mode: 'modern' },
  { text: 'Mount Kallidromo', x: 100, z: 1750, up: 40 },
  { text: 'West Gate', x: -2000, z: -235, up: 12 },
  { text: 'Middle Gate · Phocian Wall', x: 60, z: -285, up: 10 },
  { text: 'East Gate', x: 1500, z: -250, up: 12 },
  { text: 'Hot springs', x: -210, z: -213, up: 6, minor: true },
  { text: 'Kolonos hill', x: 350, z: -125, up: 20 },
  { text: 'Greek camp', x: 650, z: -180, up: 8, minor: true },
  { text: 'Alpeni', x: 1900, z: -300, up: 8, minor: true },
  { text: 'Anthela', x: -1100, z: -250, up: 8, minor: true },
  { text: 'Trachis', x: -3050, z: 220, up: 14 },
  { text: 'Persian camp', x: -2950, z: -700, up: 10, minor: true },
  { text: 'Xerxes’ pavilion', x: -2816, z: -300, up: 17, minor: true, mode: 'ancient', set: 'persian-camp' },
  { text: 'Xerxes’ throne', x: -140, z: -184, up: 9, minor: true, mode: 'ancient', set: 'throne' },
  { text: 'Galley for Artemisium', x: 612, z: -372, up: 15, minor: true, mode: 'ancient', set: 'galley' },
  { text: 'Asopos gorge', x: -2480, z: 420, up: 14, minor: true },
  { text: 'Anopaea path', x: -1300, z: 1280, up: 24 },
  { text: 'Phocian post', x: 300, z: 1420, up: 16, minor: true },
]
