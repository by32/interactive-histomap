import { useStore } from '../store'
import { zoomOf } from '../lib/ribbonLayout'
import Overview from './Overview'
import Popover from './Popover'
import Ribbon from './Ribbon'
import TimeControls, { ViewControls } from './TimeControls'
import { OptionsIcon } from './icons'

/** the timeline under the map: transport, then the histomap itself */
export default function RibbonPanel() {
  const zoomed = useStore((s) => zoomOf(s.view) > 1.001)
  return (
    <aside className="ribbon-panel" aria-label="Histomap timeline">
      <div className={`transport${zoomed ? ' with-overview' : ''}`}>
        <TimeControls />
        <span className="ribbon-title">Share of all <span>state-held land</span></span>
        {/* the whole of history is on screen until the timeline is zoomed: only then
            is there a part of it to show, and to move along */}
        {zoomed && <Overview />}
        {/* on a phone these fold into the button; elsewhere they sit in the bar */}
        <Popover className="view-menu" label="Timeline options" icon={<OptionsIcon />}>
          {() => <ViewControls />}
        </Popover>
      </div>
      <Ribbon />
    </aside>
  )
}
