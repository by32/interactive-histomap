import { useEffect, useRef } from 'react'
import { useStore } from '../store'
import { CloseIcon } from './icons'

export default function AboutModal() {
  const open = useStore((s) => s.aboutOpen)
  const setAboutOpen = useStore((s) => s.setAboutOpen)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!open) return
    // the browser keeps Tab inside, closes it on Escape and leaves everything behind it alone
    ref.current!.showModal()
    // the text itself has the focus, so that Space and the arrows scroll it
    ref.current!.querySelector<HTMLElement>('.modal')!.focus()
    // what opened it has gone with its menu
    return () => document.querySelector<HTMLElement>('.main-menu > button')?.focus()
  }, [open])
  if (!open) return null
  const close = () => setAboutOpen(false)
  return (
    <dialog ref={ref} className="modal-backdrop" aria-label="About and sources" onClose={close} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="modal" tabIndex={-1}>
        <button className="icon-btn close-btn" onClick={close} aria-label="Close">
          <CloseIcon />
        </button>
        <h2>About this map</h2>
        <p>
          A modern, interactive homage to John B. Sparks&rsquo;{' '}
          <a
            href="https://www.davidrumsey.com/luna/servlet/s/0kkg0q"
            target="_blank"
            rel="noreferrer"
          >
            <em>Histomap</em> (Rand&nbsp;McNally, 1931)
          </a>
          &nbsp;&mdash; the five-foot chart of &ldquo;four thousand years of world history.&rdquo;
          Sparks sized each civilization&rsquo;s band by an undefined feeling of &ldquo;relative
          power.&rdquo; This version replaces that judgment with something measurable:{' '}
          <strong>territorial extent</strong>, computed from open historical border data, on a real
          map you can scrub through time.
        </p>

        <h3>How the timeline is computed</h3>
        <ul>
          <li>
            Each band&rsquo;s height is that state&rsquo;s{' '}
            <strong>share of all the land held by states</strong> at the time. The map and the
            timeline change on 508 dates between 3400&nbsp;BC and 2024, and each change is drawn at
            the date it is recorded.
          </li>
          <li>
            Far more is recorded of recent centuries, so they are drawn wider: the time scale is
            halfway between real time and one equal step per recorded change. <em>Linear</em> shows
            real time from 3400&nbsp;BC on.
          </li>
          <li>
            Peoples, cultures and tribal areas are on the map in pale greys, but are not in the
            timeline. Where that line falls is a judgment call. States that only
            historical-basemaps draws are hatched on the map and not counted.
          </li>
          <li>
            Bands are grouped into families of related states, one hue each, as in the 1931
            original. With all of history on screen, bands too thin to see share their
            family&rsquo;s colour; zoom in for their own. Every state that ever held 1.5% of state land has a band, and so do some
            pivotal smaller ones (Prussia, Venice, the Netherlands, the Aztecs&hellip;). The rest add up to
            &ldquo;Other states&rdquo;, and search finds them all.
          </li>
          <li>
            Territory is not power. Ming China mattered more than its area suggests. No single
            number captures what Sparks was after.
          </li>
        </ul>

        <h3>How far to trust it</h3>
        <ul>
          <li>
            <strong>Two sources, cross-checked.</strong> States come from{' '}
            <a href="https://zenodo.org/records/24518977" target="_blank" rel="noreferrer">
              Cliopatria
            </a>
            , a{' '}
            <a
              href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11822181/"
              target="_blank"
              rel="noreferrer"
            >
              peer-reviewed
            </a>{' '}
            dataset. At 48 dates we compare them with a second,{' '}
            <a
              href="https://github.com/aourednik/historical-basemaps"
              target="_blank"
              rel="noreferrer"
            >
              historical-basemaps
            </a>
            , which also supplies the peoples, and the maps before 3400&nbsp;BC. The{' '}
            <em>Hatch where sources differ</em> switch marks the bands where they differ by more than
            25%, and each state&rsquo;s details show both figures. Areas are rounded to three
            figures.
          </li>
          <li>
            <strong>Gaps stay visible.</strong> Before 1000&nbsp;BC the record has only 23 dates.
            Where more than 50 years pass between two maps, the edges that moved are blurred,
            because the change could have come at any time in between.
          </li>
          <li>
            <strong>Dashed borders are approximate.</strong> Before about 1650 a frontier was
            usually a zone, not a line, so all of them are dashed; finer dashes run to 1815, and
            solid lines after that. This follows the period. The source does not rate each border.
          </li>
          <li>
            <strong>The coast is today&rsquo;s, at every date.</strong> In 10,000&nbsp;BC the sea was
            far lower and Britain was joined to the continent; the map does not show that. Rivers
            follow today&rsquo;s courses too. Where one is known to have run about 100&nbsp;km away or
            more, as the lower Yellow River did, that stretch is left out for those years.
            Reservoirs are never shown. The Aral Sea has its old size until 1989, and from 1990 it is
            what was left of it later. No area figure depends on any of this. Many small islands have
            no colour, because the source does not say whose they were.
          </li>
          <li>
            Land claimed by two states is counted once. We corrected a few clear errors in both
            sources and left others alone. Every correction, known error and comparison with
            published estimates is in{' '}
            <a
              href="https://github.com/by32/interactive-histomap/blob/HEAD/ERRATA.md"
              target="_blank"
              rel="noreferrer"
            >
              the accuracy log
            </a>
            .
          </li>
          <li>
            Events, battles and cities use conventional dates and traditional sites from common
            reference works. Thermopylae (480&nbsp;BC) also opens a narrated 3D walkthrough, a
            schematic model with its own caveats.
          </li>
          <li>
            Treat it as a guide to the shape of history, not as a reference for any particular
            border.
          </li>
        </ul>

        <h3>Sources & code</h3>
        <p>
          States:{' '}
          <a href="https://zenodo.org/records/24518977" target="_blank" rel="noreferrer">
            Cliopatria v0.2.2
          </a>
          , Seshat: Global History Databank (
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          ), adapted: corrected, regrouped and rounded to about 1 km. Coastline, lakes and rivers:{' '}
          <a href="https://www.naturalearthdata.com" target="_blank" rel="noreferrer">
            Natural Earth
          </a>{' '}
          v5.1.2 (public domain). Peoples and cultures:{' '}
          <a
            href="https://github.com/aourednik/historical-basemaps"
            target="_blank"
            rel="noreferrer"
          >
            historical-basemaps
          </a>{' '}
          by André Ourednik (GPL-3.0). This project&rsquo;s code and tables:{' '}
          <a
            href="https://github.com/by32/interactive-histomap"
            target="_blank"
            rel="noreferrer"
          >
            by32/interactive-histomap
          </a>{' '}
          (GPL-3.0). Inspired by the original <em>Histomap</em>, John B. Sparks, 1931.
        </p>
      </div>
    </dialog>
  )
}
