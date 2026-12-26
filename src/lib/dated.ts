// The lakes that were not always there, or not as they are today.
import type { ExpressionSpecification } from 'maplibre-gl'

interface Dated {
  /** the first and the last year it is on the map; null is no limit */
  from: number | null
  to: number | null
}
const [EVER, FOREVER] = [-99999, 99999]

/** the years a shape is on the map, as the filter below reads them */
export const lasting = ({ from, to }: Dated) => ({ from: from ?? EVER, to: to ?? FOREVER })
/** a filter for the shapes that were there in a year */
export const thereIn = (year: number): ExpressionSpecification => ['all', ['<=', ['get', 'from'], year], ['>=', ['get', 'to'], year]]

/** the years in which one of these shapes comes or goes */
export const changesOf = (shapes: Dated[]): number[] =>
  shapes.flatMap(({ from, to }) => [...(from === null ? [] : [from]), ...(to === null ? [] : [to + 1])])
/** the last of those years up to this one: whatever is there in one is there in the other */
export const sameSince = (changes: number[], year: number): number => Math.max(EVER, ...changes.filter((y) => y <= year))
