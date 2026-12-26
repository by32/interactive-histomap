import { useStore } from '../store'
import { drawnAs, valueIn } from './search'
import type { EntityIndex, Timeline } from '../types'

/** today's id for one from an old link shared in `year`, or null if it was never ours */
export function resolveEntity(id: string, timeline: Timeline, entities: EntityIndex, year: number): string | null {
  // one old name can mean different states at different times ("India", "Bavaria")
  return drawnAs(valueIn(timeline.redirects[id] ?? id, year), timeline, entities, year)
}

/** the link to a state in a year; `e=` was the same before states were redrawn, and may need translating */
export const linkTo = (year: number, id: string | null): string =>
  `#${new URLSearchParams({ y: String(year), ...(id ? { s: id } : {}) })}`

/** the state a link names */
export function linkedState(params: URLSearchParams, timeline: Timeline, entities: EntityIndex, year: number): string | null {
  const id = params.get('s')
  // some are kept only for their old name, and are drawn in no year
  const known = id ? entities[id] : undefined
  if (known?.spans?.length || known?.maps?.length) return id
  const old = id ?? params.get('e')
  return old ? resolveEntity(old, timeline, entities, year) : null
}

/** apply the link: after boot data is in the store, and when another is pasted over it */
export function initUrlState(hash = location.hash): void {
  const params = new URLSearchParams(hash.slice(1))
  const y = params.get('y')
  const { timeline, entities, setYear, setSelected } = useStore.getState()
  if (!timeline || !entities) return
  if (y && Number.isFinite(Number(y))) setYear(Number(y))
  const id = linkedState(params, timeline, entities, useStore.getState().year)
  if (id !== useStore.getState().selectedId) setSelected(id)
}

/** keep the hash in sync (debounced) so any moment is shareable */
export function syncUrlState(): () => void {
  let timer: number | undefined
  /** the address as last written here or followed */
  let known = location.hash
  // our own updates do not count as a change of address
  const follow = (e: HashChangeEvent) => {
    known = new URL(e.newURL).hash
    useStore.getState().setPlaying(false)
    initUrlState(known)
  }
  window.addEventListener('hashchange', follow)
  const unsubscribe = useStore.subscribe((state, prev) => {
    if (state.year === prev.year && state.selectedId === prev.selectedId) return
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      // a link that has just been opened is about to be followed: it is not written over
      if (location.hash !== known) return
      const { year, selectedId } = useStore.getState()
      history.replaceState(null, '', linkTo(year, selectedId))
      known = location.hash
    }, 250)
  })
  return () => {
    window.removeEventListener('hashchange', follow)
    unsubscribe()
  }
}
