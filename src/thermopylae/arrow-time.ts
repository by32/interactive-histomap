import { FILM_CHAPTERS } from './film'
import { FILM_DURATION } from './timeline'

/**
 * The film time a step's arrows are drawn at, `since` seconds after the viewer
 * came to it. The volley in the air as the step opens comes down and stays
 * where it lands; the clock then stops within the film chapter the step's
 * moment belongs to, so a long look never brings on a later fight's arrows.
 */
export function arrowTime(moment: number, since: number): number {
  const next = FILM_CHAPTERS.find((c) => c.time > moment)
  return Math.min(moment + since, next ? next.time - 0.001 : FILM_DURATION)
}
