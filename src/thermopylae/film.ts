import { STAGES, LAST_STAND, CAMP_ROAD, FEINT, GATE, REACH, column, phalanx, type Lighting, type Placement } from './script'
import { FILM_DURATION, at, ending } from './timeline'

/** Chapter cuts compress historical time; movement within shots stays human-scale. */
export const FILM_CHAPTERS = [
  { id: 'camp', time: at('camp'), stage: 1, label: 'The Persian camp', title: 'The Great King comes to Trachis', caption: 'Xerxes pitches camp on the plain below Trachis; the Greeks hold the middle of the pass. His Persian troops have brought covered wagons for their women and servants, and camels to carry their food (7.83).', source: '7.201' },
  { id: 'gates', time: at('gates'), stage: 2, label: 'The gates', title: 'An army holds the narrow road', caption: 'A Greek coalition under Leonidas guards the rebuilt Phocian wall. The mountain and the Malian Gulf funnel the much larger Persian army into a narrow front.', source: '7.176' },
  { id: 'shore', time: at('shore'), stage: 2, label: 'The Greek camp', title: 'A ship stands ready behind the wall', caption: 'Abronichus of Athens waits by Leonidas with a thirty-oared galley, to carry word of the army to the fleet at Artemisium. For food the Greeks count on the village of Alpeni, behind them (7.176).', source: '8.21' },
  { id: 'medes', time: at('medes'), stage: 3, label: 'First assault', title: 'The first assault meets the phalanx', caption: 'The Medes and Cissians attack. The Greek line holds the passage; fresh attackers replace those who fall. Fighting lasts through the day.', source: '7.210' },
  { id: 'immortals', time: at('immortals'), stage: 4, label: 'The Immortals', title: 'The royal troops cannot break through', caption: 'Hydarnes brings up the Immortals. Their numbers cannot spread out in the pass. Herodotus describes Spartan feigned retreats followed by sudden turns against the pursuing troops.', source: '7.211' },
  { id: 'throne', time: at('throne'), stage: 4, label: 'The throne', title: 'The king watches from his throne', caption: 'Xerxes has a seat set up to watch the assaults. Three times, the story went, he sprang up from it in fear for his army.', source: '7.212' },
  { id: 'day-two', time: at('day-two'), stage: 5, label: 'Day two', title: 'Fresh contingents take their turn', caption: 'The Persian assaults resume. Greek contingents fight in rotation, while the Phocians guard the mountain. The road remains closed for a second day.', source: '7.212' },
  { id: 'night', time: at('night'), stage: 6, label: 'Night march', title: 'A way around the gates', caption: 'Ephialtes guides Hydarnes and the Immortals onto the mountain path. Below them, the Greeks still hold the pass.', source: '7.215' },
  { id: 'ridge', time: at('ridge'), stage: 6, label: 'The ridge', title: 'Through the oak forest', caption: 'The column marches through the night along Kallidromo. Leonidas has posted 1,000 Phocians to guard the route.', source: '7.217' },
  { id: 'dawn', time: at('dawn'), stage: 7, label: 'Dawn', title: 'The Phocians are surprised', caption: 'Arrows force the Phocians back to higher ground. The Immortals bypass them and continue downhill toward the Greek rear.', source: '7.218' },
  { id: 'withdrawal', time: at('withdrawal'), stage: 8, label: 'Withdrawal', title: 'Most of the allies leave', caption: 'Deserters and lookouts bring the warning: the pass has been turned. After a divided council, most allies withdraw. Herodotus favours the account that Leonidas sent them away.', source: '7.220' },
  { id: 'stay', time: at('stay'), stage: 8, label: 'Those who stay', title: 'The Thespians stay with the Spartans', caption: 'Demophilus and the Thespians choose to remain. The Thebans also stay; Herodotus calls them hostages. Their motives are known through his account, not their own testimony.', source: '7.222' },
  { id: 'advance', time: at('advance'), stage: 9, label: 'Final assault', title: 'Out beyond the narrows', caption: 'On the third morning Xerxes renews the attack. The remaining Greeks advance into the broader ground west of the wall and meet the Persian front.', source: '7.223' },
  { id: 'leonidas', time: at('leonidas'), stage: 9, label: 'Leonidas falls', title: 'The struggle for the fallen king', caption: 'Leonidas is killed in the fighting. With many spears broken, the Greeks fight with swords. They recover his body and repeatedly drive back the attackers.', source: '7.224' },
  { id: 'kolonos', time: at('kolonos'), stage: 9, label: 'Kolonos', title: 'The surviving defenders pull back', caption: 'As the mountain force arrives, the Spartans and Thespians retreat behind the wall to the hillock. The Thebans separate from them and surrender, according to Herodotus.', source: '7.233' },
  { id: 'missiles', time: at('missiles'), stage: 9, label: 'The last stand', title: 'The hill is surrounded', caption: 'Persian forces close in from both directions. The remaining Greeks make their stand together on the mound, where the ancient account says they are overwhelmed by missiles.', source: '7.225' },
  { id: 'aftermath', time: at('aftermath'), stage: 10, label: 'Aftermath', title: 'The pass is open', caption: 'Persia has won, and the army marches on. News of the defeat reaches the Greek fleet at Artemisium, and it withdraws. Xerxes’ own sailors cross by boat to see the dead (8.25). The wider war is not yet decided.', source: '8.21' },
] as const

export const LIGHT_KEYS: readonly { time: number; light: Lighting }[] = [
  { time: 0, light: 'day' }, { time: ending('day-two'), light: 'day' },
  { time: at('night'), light: 'night' }, { time: at('ridge', 4), light: 'night' },
  { time: at('dawn', 4), light: 'dawn' }, { time: at('withdrawal', 8), light: 'day' },
  { time: at('aftermath'), light: 'day' }, { time: FILM_DURATION, light: 'dusk' },
]

export interface UnitKeyframe {
  time: number
  units: Record<string, Placement>
  /** the only groups this key is for: the rest pass it by, on their way from the key before to the key after */
  only?: readonly string[]
}
const WEST = -Math.PI / 2, EAST = Math.PI / 2
const hidden: Placement = { kind: 'hidden' }
const post = STAGES[6].units
const refuge = STAGES[7].units.phocians
const block = (x: number, heading: number, cols: number, f = .5, face?: number): Placement => ({ kind: 'block', x, f, heading, cols, spacing: 2.4, face })
const eastbound = (head: number, f = .4, abreast = 12, length = 470): Placement => ({ kind: 'coastal-column', head, tail: head - length, abreast, f })
const mountain = (t0: number, t1: number): Placement => ({ kind: 'column', t0, t1, abreast: 3 })
const departed = { ...post, allies: hidden, phocians: refuge }
// Driven off their post, the Phocians run the last stretch up to their hilltop.
type Scatter = Extract<Placement, { kind: 'scatter' }>
const POST = post.phocians as Scatter, REFUGE = refuge as Scatter
const phocians = (face?: number): Placement => ({ ...REFUGE, x: POST.x + (REFUGE.x - POST.x) * .8, z: POST.z! + (REFUGE.z! - POST.z!) * .8, face })
const uphill = Math.atan2(REFUGE.x - POST.x, REFUGE.z! - POST.z!)

// The two front ranks, not the blocks' centres, meet. A wave walks up to the
// Greek line and fights there; it is not drawn falling back.
const greeks = (contact: number) => contact + REACH, persians = (contact: number) => contact - REACH
const dayOne = (back: number) => ({ ...STAGES[3].units, medes: column('medes', persians(GATE) - back) })
/** the feigned retreat: how far each side has come from where they first fought, and the way the Spartans face */
const royal = (chased: number, retreat: number, face = WEST) => ({
  ...STAGES[4].units,
  spartans: phalanx('spartans', greeks(GATE) + retreat, 20, .5, face),
  immortals: column('immortals', persians(GATE) + chased),
})
const dayTwo = (back: number) => ({ ...STAGES[5].units, medes: column('medes', persians(GATE) - back) })
// one line across the wider ground: the Spartans on the right, by the slope, the Thespians beside them
const advance = (contact: number, apart = 0) => ({
  ...departed,
  spartans: phalanx('spartans', greeks(contact) + apart * .6, 15, .37),
  thespians: phalanx('thespians', greeks(contact) + apart * .6, 20, .57),
  thebans: block(contact + 70 + apart * .6, WEST, 8),
  host: column('host', persians(contact) - apart * .4),
  immortals: mountain(.75, .997),
})
const mound: Record<string, Placement> = { ...departed, ...LAST_STAND }

const arrived = STAGES[2].units
/** the Medes on the road through the camp, `on` metres further along it */
const marching = (on: number) => ({ ...arrived, medes: eastbound(-2440 + on, CAMP_ROAD) })

export const UNIT_KEYS: readonly UnitKeyframe[] = [
  { time: 0, units: marching(0) }, { time: ending('camp'), units: marching(18) },
  { time: at('gates'), units: arrived }, { time: ending('gates'), units: arrived },
  { time: at('shore'), units: arrived }, { time: ending('shore'), units: arrived },
  // the Medes walk up to the Greek line and fight there
  { time: at('medes'), units: dayOne(13) }, { time: at('medes', 7), units: dayOne(0) },
  { time: ending('medes'), units: dayOne(0) },
  // Fighting; the Spartans turn about and run, and are well away before the Immortals come after
  // them (the wide gap is our staging: Herodotus has them turn as they are overtaken); they halt, turn again and stand, and the Immortals run on to their spears.
  { time: at('immortals'), units: royal(0, 0) }, { time: at('immortals', FEINT.breaks), units: royal(0, 0) },
  { time: at('immortals', FEINT.runs), units: royal(0, 0, EAST), only: ['spartans'] },
  { time: at('immortals', FEINT.chase), units: royal(0, 0), only: ['immortals'] },
  { time: at('immortals', FEINT.halts), units: royal(0, FEINT.ground, EAST), only: ['spartans'] },
  { time: at('immortals', FEINT.faces), units: royal(0, FEINT.ground), only: ['spartans'] },
  { time: at('immortals', FEINT.meets), units: royal(FEINT.ground, FEINT.ground) }, { time: ending('immortals'), units: royal(FEINT.ground, FEINT.ground) },
  { time: at('throne'), units: royal(FEINT.ground, FEINT.ground) }, { time: ending('throne'), units: royal(FEINT.ground, FEINT.ground) },
  { time: at('day-two'), units: dayTwo(10) }, { time: at('day-two', 6), units: dayTwo(0) },
  { time: ending('day-two'), units: dayTwo(0) },
  { time: at('night'), units: { ...post, immortals: mountain(.01,.22) } },
  { time: ending('night'), units: { ...post, immortals: mountain(.013,.223) } },
  { time: at('ridge'), units: { ...post, immortals: mountain(.17,.40) } },
  { time: ending('ridge'), units: { ...post, immortals: mountain(.173,.403) } },
  { time: at('dawn'), units: { ...post, phocians: phocians(), immortals: mountain(.40,.70) } },
  { time: at('dawn', 2), units: { ...post, phocians: phocians(uphill), immortals: mountain(.4005,.7005) } },
  { time: ending('dawn'), units: { ...post, phocians: { ...REFUGE, face: uphill }, immortals: mountain(.403,.703) } },
  { time: at('withdrawal'), units: { ...post, phocians: refuge, allies: eastbound(1050), immortals: mountain(.55,.83) } },
  { time: ending('withdrawal'), units: { ...post, phocians: refuge, allies: eastbound(1070), immortals: mountain(.553,.833) } },
  { time: at('stay'), units: { ...post, phocians: refuge, allies: eastbound(2320), immortals: mountain(.71,.99) } },
  { time: ending('stay'), units: { ...post, phocians: refuge, allies: eastbound(2340), immortals: mountain(.713,.993) } },
  // both fronts advance into the wider ground and meet
  { time: at('advance'), units: advance(-338,16) }, { time: at('advance', 6), units: advance(-338) },
  { time: ending('advance'), units: advance(-338) },
  // the fight over Leonidas: the Greeks drive the Persian front back a few paces
  { time: at('leonidas'), units: advance(-338) }, { time: at('leonidas', 4), units: advance(-338) },
  { time: ending('leonidas'), units: advance(-343) },
  // the survivors hold the mound
  { time: at('kolonos'), units: mound }, { time: ending('kolonos'), units: mound },
  { time: at('missiles'), units: mound }, { time: ending('missiles'), units: mound },
  // the army marches on past the mound, by the shore
  { time: at('aftermath'), units: { ...mound, phocians: hidden, medes: hidden, host: eastbound(750,.78,18,665), immortals: eastbound(1520) } },
  { time: FILM_DURATION, units: { ...mound, phocians: hidden, medes: hidden, host: eastbound(774,.78,18,665), immortals: eastbound(1544) } },
]
