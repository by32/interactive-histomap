import { create } from 'zustand'
import type { EntityIndex, HistoricalEvent, Polity, Timeline, TimeScaleMode } from './types'
import { FULL_VIEW, type View } from './lib/ribbonLayout'
import { clampYear, stepStop } from './lib/time'

/** how long each map stays up during playback at each speed, ms */
export const SPEEDS = { '½×': 4000, '1×': 2000, '2×': 1000, '4×': 500 }
export type Speed = keyof typeof SPEEDS
const speeds = Object.keys(SPEEDS) as Speed[]

interface HistomapState {
  timeline: Timeline | null
  entities: EntityIndex | null
  polities: Polity[]
  year: number
  hoveredId: string | null
  /** the exact state under the pointer, when the map knows it */
  hoveredPolity: number | null
  /** a ribbon band can be hovered in a year other than the one on the map */
  hoveredOn: 'map' | 'ribbon'
  /** which year that is */
  hoveredYear: number | null
  selectedId: string | null
  selectedPolity: number | null
  /** km² of the peoples and basemap-only states now on the map */
  peoplesNow: { year: number; km2: Map<string, number> } | null
  playing: boolean
  speed: Speed
  timeScaleMode: TimeScaleMode
  /** the part of the time axis the ribbon shows */
  view: View
  aboutOpen: boolean
  showCities: boolean
  showBattles: boolean
  /** hatch the ribbon where the two sources disagree */
  showDisputes: boolean
  /** hovered historical city (map) */
  hoveredCity: { n: string; f: number; t?: number; w?: string } | null
  /** hovered events (ribbon or map); too close together to choose between, there are several */
  hoveredEvents: HistoricalEvent[]
  /** those events were tapped, not hovered: nothing in their note is clickable */
  tapped: boolean
  /** empire-focus mode: trace the selected polity across its whole history */
  focusOn: boolean
  setData: (timeline: Timeline, entities: EntityIndex, polities: Polity[]) => void
  setPeoplesNow: (peoples: HistomapState['peoplesNow']) => void
  setYear: (year: number) => void
  /** go to the previous or next year in which the map changes */
  step: (delta: 1 | -1) => void
  setHovered: (id: string | null, polity?: number | null, on?: 'map' | 'ribbon', year?: number | null) => void
  setSelected: (id: string | null, polity?: number | null) => void
  setPlaying: (playing: boolean) => void
  togglePlay: () => void
  cycleSpeed: () => void
  setTimeScaleMode: (mode: TimeScaleMode) => void
  setView: (view: View) => void
  setAboutOpen: (open: boolean) => void
  setShowCities: (show: boolean) => void
  setShowBattles: (show: boolean) => void
  setShowDisputes: (show: boolean) => void
  setHoveredCity: (city: HistomapState['hoveredCity']) => void
  setHoveredEvents: (events: HistoricalEvent[]) => void
  /** show events after a tap, for a few seconds or until the next one: touch screens never hover */
  noteEvents: (events: HistoricalEvent[]) => void
  /** the same for a city */
  noteCity: (city: NonNullable<HistomapState['hoveredCity']>) => void
  setFocusOn: (on: boolean) => void
}

/** a finger never hovers: what it taps would otherwise keep a note over the details it opens */
export const fingers = () => window.matchMedia('(hover: none)').matches

const NONE: HistoricalEvent[] = []
/** how long a tapped event's note stays up, ms */
const NOTE_MS = 3000
let noteTimer: ReturnType<typeof setTimeout> | undefined

export const useStore = create<HistomapState>((set, get) => ({
  timeline: null,
  entities: null,
  polities: [],
  year: 1700,
  hoveredId: null,
  hoveredPolity: null,
  hoveredOn: 'map',
  hoveredYear: null,
  selectedId: null,
  selectedPolity: null,
  peoplesNow: null,
  playing: false,
  speed: '1×',
  timeScaleMode: 'recent',
  view: FULL_VIEW,
  aboutOpen: false,
  showCities: true,
  showBattles: true,
  showDisputes: true,
  hoveredCity: null,
  hoveredEvents: NONE,
  tapped: false,
  focusOn: false,
  setData: (timeline, entities, polities) => set({ timeline, entities, polities }),
  setPeoplesNow: (peoplesNow) => set({ peoplesNow }),
  setYear: (year) => {
    const { timeline } = get()
    if (timeline) set({ year: clampYear(timeline, year) })
  },
  step: (delta) => {
    const { timeline, year } = get()
    if (timeline) set({ year: stepStop(timeline, year, delta), playing: false })
  },
  setHovered: (hoveredId, hoveredPolity = null, hoveredOn = 'map', hoveredYear = null) => {
    const s = get()
    if (s.hoveredId !== hoveredId || s.hoveredPolity !== hoveredPolity || s.hoveredOn !== hoveredOn || s.hoveredYear !== hoveredYear)
      set({ hoveredId, hoveredPolity, hoveredOn, hoveredYear })
  },
  setSelected: (selectedId, selectedPolity = null) => set({ selectedId, selectedPolity, focusOn: false }),
  setPlaying: (playing) => set({ playing }),
  togglePlay: () => {
    const { playing, year, timeline } = get()
    // restarting from the last map rewinds to the beginning
    if (!playing && timeline && year >= timeline.stops[timeline.stops.length - 1])
      set({ year: timeline.first, playing: true })
    else set({ playing: !playing })
  },
  cycleSpeed: () => set({ speed: speeds[(speeds.indexOf(get().speed) + 1) % speeds.length] }),
  setTimeScaleMode: (timeScaleMode) => set({ timeScaleMode, view: FULL_VIEW }),
  setView: (view) => set({ view }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  setShowCities: (showCities) => set({ showCities }),
  setShowBattles: (showBattles) => set({ showBattles }),
  setShowDisputes: (showDisputes) => set({ showDisputes }),
  setHoveredCity: (hoveredCity) => set({ hoveredCity }),
  setHoveredEvents: (events) => {
    const { hoveredEvents: now, tapped } = get()
    const same = events.length === now.length && events.every((e, i) => e === now[i])
    if (!same || (tapped && now.length)) set({ hoveredEvents: events.length ? events : NONE, tapped: false })
  },
  noteEvents: (events) => {
    clearTimeout(noteTimer)
    set({ hoveredEvents: events, tapped: true })
    noteTimer = setTimeout(() => get().tapped && get().setHoveredEvents([]), NOTE_MS)
  },
  noteCity: (city) => {
    set({ hoveredCity: city })
    setTimeout(() => get().hoveredCity === city && set({ hoveredCity: null }), NOTE_MS)
  },
  setFocusOn: (focusOn) => set({ focusOn }),
}))
