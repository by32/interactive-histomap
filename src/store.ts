import { create } from 'zustand'
import type { EntityIndex, HistoricalEvent, Polity, Timeline, TimeScaleMode } from './types'
import { FULL_VIEW, type View } from './lib/ribbonLayout'
import { clampYear, stepStop } from './lib/time'

/** the playback speeds: ms spent per basemap snapshot interval */
export const SPEEDS = [3000, 1500, 700]

interface HistomapState {
  timeline: Timeline | null
  entities: EntityIndex | null
  polities: Polity[]
  year: number
  hoveredId: string | null
  /** the exact state under the pointer, when the map knows it */
  hoveredPolity: number | null
  selectedId: string | null
  selectedPolity: number | null
  /** km² of the peoples and basemap-only states now on the map */
  peoplesNow: { year: number; km2: Map<string, number> } | null
  playing: boolean
  speedMs: number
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
  /** hovered event markers (ribbon or map); a cluster holds several */
  hoveredEvents: HistoricalEvent[]
  /** empire-focus mode: trace the selected polity across its whole history */
  focusOn: boolean
  setData: (timeline: Timeline, entities: EntityIndex, polities: Polity[]) => void
  setPeoplesNow: (peoples: HistomapState['peoplesNow']) => void
  setYear: (year: number) => void
  /** go to the previous or next year in which the map changes */
  step: (delta: 1 | -1) => void
  setHovered: (id: string | null, polity?: number | null) => void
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
  setFocusOn: (on: boolean) => void
}

const NONE: HistoricalEvent[] = []

export const useStore = create<HistomapState>((set, get) => ({
  timeline: null,
  entities: null,
  polities: [],
  year: -2000,
  hoveredId: null,
  hoveredPolity: null,
  selectedId: null,
  selectedPolity: null,
  peoplesNow: null,
  playing: false,
  speedMs: 1500,
  timeScaleMode: 'linear',
  view: FULL_VIEW,
  aboutOpen: false,
  showCities: true,
  showBattles: true,
  showDisputes: true,
  hoveredCity: null,
  hoveredEvents: NONE,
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
  setHovered: (hoveredId, hoveredPolity = null) => {
    const s = get()
    if (s.hoveredId !== hoveredId || s.hoveredPolity !== hoveredPolity) set({ hoveredId, hoveredPolity })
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
  cycleSpeed: () => set({ speedMs: SPEEDS[(SPEEDS.indexOf(get().speedMs) + 1) % SPEEDS.length] }),
  setTimeScaleMode: (timeScaleMode) => set({ timeScaleMode, view: FULL_VIEW }),
  setView: (view) => set({ view }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  setShowCities: (showCities) => set({ showCities }),
  setShowBattles: (showBattles) => set({ showBattles }),
  setShowDisputes: (showDisputes) => set({ showDisputes }),
  setHoveredCity: (hoveredCity) => set({ hoveredCity }),
  setHoveredEvents: (events) => {
    if (events.length || get().hoveredEvents.length) set({ hoveredEvents: events.length ? events : NONE })
  },
  setFocusOn: (focusOn) => set({ focusOn }),
}))
