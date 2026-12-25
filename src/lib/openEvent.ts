import { useStore } from '../store'
import type { HistoricalEvent } from '../types'

/** go to an event's year and the state it happened to; a battle with a walkthrough opens it alongside */
export function openEvent(event: HistoricalEvent): void {
  const { setPlaying, setYear, setSelected } = useStore.getState()
  setPlaying(false)
  setYear(event.y)
  if (event.e) setSelected(event.e)
  if (event.w) window.open(`${import.meta.env.BASE_URL}${event.w}`, '_blank', 'noreferrer')
}
