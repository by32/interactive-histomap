import { useStore } from '../store'
import { formatYear } from '../lib/format'
import { openEvent } from '../lib/openEvent'
import type { HistoricalEvent } from '../types'
import eventsJson from '../data/events.json'
import { ExternalIcon } from './icons'

/** the events of one year together, in order */
const YEARS: HistoricalEvent[][] = []
for (const e of (eventsJson as HistoricalEvent[]).toSorted((a, b) => a.y - b.y)) {
  const last = YEARS[YEARS.length - 1]
  if (last?.[0].y === e.y) last.push(e)
  else YEARS.push([e])
}

/** what happened around the year on the map: the last thing and the next */
export default function Nearby() {
  const year = useStore((s) => s.year)
  const playing = useStore((s) => s.playing)
  const next = YEARS.findIndex(([e]) => e.y > year)
  const at = next < 0 ? YEARS.length : next
  const around = [YEARS[at - 1], YEARS[at]].filter(Boolean)
  // a phone has room for one of the two
  const nearer = around.reduce((a, b) => (Math.abs(b[0].y - year) < Math.abs(a[0].y - year) ? b : a))
  return (
    <div className="nearby">
      {around.map((events) => {
        const [first] = events
        const past = first.y <= year
        const name = [past ? 'past' : 'next', events === nearer && 'nearer'].filter(Boolean).join(' ')
        return (
          // what comes next would only flicker by while history plays
          <button key={past ? 'past' : 'next'} className={name} hidden={playing && !past} title={events.map((e) => e.t).join(' · ')} onClick={() => openEvent(first)}>
            <b>{formatYear(first.y)}</b> {first.t}
            {events.length > 1 && <span className="more">+{events.length - 1} more</span>}
            {first.w && <ExternalIcon />}
          </button>
        )
      })}
    </div>
  )
}
