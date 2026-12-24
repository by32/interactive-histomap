import { useStore } from '../store'
import { makeAxis, zoomView } from './ribbonLayout'

/** zoom the ribbon by a step, around the playhead when it is on screen */
export function zoomBy(factor: number): void {
  const { timeline, timeScaleMode, view, year, setView } = useStore.getState()
  if (!timeline) return
  const at = (makeAxis(timeline, timeScaleMode).toUnit(year) - view.from) / (view.to - view.from)
  setView(zoomView(view, factor, at >= 0 && at <= 1 ? at : 0.5))
}
