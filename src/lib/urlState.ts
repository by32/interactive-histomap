import { useStore } from '../store'
import { drawnAs, valueIn } from './search'
import type { EntityIndex, Timeline } from '../types'

/** today's id for one from a link shared in `year`, or null if it was never ours */
export function resolveEntity(id: string, timeline: Timeline, entities: EntityIndex, year: number): string | null {
  // one old name can mean different states at different times ("India", "Bavaria")
  return drawnAs(valueIn(timeline.redirects[id] ?? id, year), timeline, entities, year)
}

/** apply #y=<year>&e=<entityId> once after boot data is in the store */
export function initUrlState(): void {
  const params = new URLSearchParams(location.hash.slice(1))
  const y = params.get('y')
  const e = params.get('e')
  const { timeline, entities, setYear, setSelected } = useStore.getState()
  if (!timeline || !entities) return
  if (y && Number.isFinite(Number(y))) setYear(Number(y))
  if (e) setSelected(resolveEntity(e, timeline, entities, useStore.getState().year))
}

/** keep the hash in sync (debounced) so any moment is shareable */
export function syncUrlState(): () => void {
  let timer: number | undefined
  return useStore.subscribe((state, prev) => {
    if (state.year === prev.year && state.selectedId === prev.selectedId) return
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      const { year, selectedId } = useStore.getState()
      const params = new URLSearchParams({ y: String(year) })
      if (selectedId) params.set('e', selectedId)
      history.replaceState(null, '', `#${params.toString()}`)
    }, 250)
  })
}
