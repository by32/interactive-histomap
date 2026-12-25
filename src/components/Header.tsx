import type { ReactNode } from 'react'
import { useStore } from '../store'
import { downloadPoster } from '../lib/poster'
import Popover from './Popover'
import SearchBox from './SearchBox'
import { BattleIcon, CityIcon, ExternalIcon, InfoIcon, MenuIcon, PosterIcon, WalkIcon } from './icons'

function Switch({ on, onChange, icon, title, children }: { on: boolean; onChange: (on: boolean) => void; icon: ReactNode; title: string; children: string }) {
  return (
    <button className="menu-item" role="switch" aria-checked={on} onClick={() => onChange(!on)} title={title}>
      {icon}
      <span>{children}</span>
      <span className="switch" />
    </button>
  )
}

function MenuItems({ close }: { close: () => void }) {
  const showCities = useStore((s) => s.showCities)
  const showBattles = useStore((s) => s.showBattles)
  const { setShowCities, setShowBattles, setAboutOpen } = useStore.getState()
  return (
    <div className="popover">
      <p className="menu-title">
        <strong>The Interactive Histomap</strong>
        twelve thousand years of territorial history
      </p>
      <Switch on={showCities} onChange={setShowCities} icon={<CityIcon />} title="Toggle historical cities (dots appear when a city exists; zoom in for names)">
        Cities
      </Switch>
      <Switch on={showBattles} onChange={setShowBattles} icon={<BattleIcon />} title="Toggle battle markers (each appears at its moment in time)">
        Battles
      </Switch>
      <hr />
      <a
        className="menu-item"
        href={`${import.meta.env.BASE_URL}thermopylae.html`}
        target="_blank"
        rel="noreferrer"
        title="Walk the pass of Thermopylae, 480 BC, in 3D"
        onClick={close}
      >
        <WalkIcon />
        <span>Thermopylae 3D</span>
        <ExternalIcon />
      </a>
      <button
        className="menu-item"
        title="Download the full ribbon as a printable wall chart"
        onClick={() => {
          const { timeline, entities } = useStore.getState()
          if (timeline && entities) void downloadPoster(timeline, entities)
          close()
        }}
      >
        <PosterIcon />
        <span>Poster</span>
      </button>
      <button
        className="menu-item"
        onClick={() => {
          setAboutOpen(true)
          close()
        }}
      >
        <InfoIcon />
        <span>About &amp; sources</span>
      </button>
    </div>
  )
}

/** the one surface over the map: what this is, finding a state, and everything used now and then */
export default function Header() {
  return (
    <header className="header">
      <h1>
        <span className="sr-only">The Interactive </span>Histomap
      </h1>
      <SearchBox />
      <Popover className="main-menu" label="Menu" icon={<MenuIcon />}>
        {(open, close) => open && <MenuItems close={close} />}
      </Popover>
    </header>
  )
}
