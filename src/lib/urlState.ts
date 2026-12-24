import { useStore } from '../store'
import type { EntityIndex, Timeline } from '../types'

/** today's id for one from a shared link, or null if it was never ours */
export function resolveEntity(id: string, timeline: Timeline, entities: EntityIndex): string | null {
  let at: string | undefined = timeline.redirects[id] ?? id
  // a few names are never drawn themselves: open the state that holds their land
  for (let hops = 0; at && hops < 5; hops++) {
    const info: EntityIndex[string] | undefined = entities[at]
    if (!info) return null
    if (info.spans?.length || info.maps?.length || !info.in) return at
    at = info.in
  }
  return null
}

/** apply #y=<year>&e=<entityId> once after boot data is in the store */
export function initUrlState(): void {
  const params = new URLSearchParams(location.hash.slice(1))
  const y = params.get('y')
  const e = params.get('e')
  const { timeline, entities, setYear, setSelected } = useStore.getState()
  if (!timeline || !entities) return
  if (y && Number.isFinite(Number(y))) setYear(Number(y))
  if (e) setSelected(resolveEntity(e, timeline, entities))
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
