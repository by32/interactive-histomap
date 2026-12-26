// The outlines of a map, told apart: borders, which run over land, and shore, where the
// sources' own coast lies a few km from the true one. The coastline is the border there.
import type { Position } from 'geojson'
import type { ExpressionSpecification } from 'maplibre-gl'
import { REACHES, type Step } from '../data/eras'

export interface Outlined {
  outlines: () => Step[][]
}
export interface Edges {
  /** where its land meets other land */
  border: Position[][]
  /** those of its borders that no shape before it on the map has */
  first: Position[][]
  /** for each of SHORE_WIDTHS, the shore that is drawn that wide */
  shore: Position[][][]
}

/**
 * A km takes more of the map the further it is from the equator. A line has one width,
 * so the shore is cut at these latitudes, and each band widened by its own amount.
 */
const BANDS = [35, 50, 60, 68]
const BAND_WIDTH = [1.1, 1.35, 1.75, 2.3, 3.4]
/** for each band, and each distance a shore can have to the water: 1 is 12.8 km at the equator, on either side */
export const SHORE_WIDTHS = BAND_WIDTH.flatMap((wide) => REACHES.map((km) => (wide * km) / 12.8))
const [W, KM]: ExpressionSpecification[] = [['get', 'w'], ['get', 'km']]
/**
 * The layers that draw the shores of states, each of which has its own width as `w` and its reach as `km`. Where
 * the colours of two reach the same land, the nearer one is to cover the other: so after all shores in their own
 * width come those that reach as far as each of the narrower ones, in that width. From afar no one could tell.
 */
export const STATE_SHORES: { id: string; minzoom: number; filter: ExpressionSpecification[]; width: ExpressionSpecification }[] = [
  { id: 'polities-shore', minzoom: 0, filter: [], width: W },
  ...REACHES.slice(0, -1).reverse().map((km) => ({
    id: `polities-shore-${km}`,
    minzoom: 4,
    filter: [['>=', KM, km]] satisfies ExpressionSpecification[],
    width: ['*', W, ['/', km, KM]] satisfies ExpressionSpecification,
  })),
]
/** of two states as near as each other, the same one is always on top, also after either changes its government */
export const orderOf = (entities: Record<string, unknown>): Map<string, number> => new Map(Object.keys(entities).map((id, i) => [id, i]))
const bandOf = ([, y]: Position): number => {
  const band = BANDS.findIndex((limit) => Math.abs(y) < limit)
  return band < 0 ? BANDS.length : band
}

/** add a piece to a line that it continues, or start another */
const extend = (lines: Position[][], piece: Position[], goesOn: boolean): void => {
  if (goesOn && lines.length) lines.at(-1)!.push(...piece.slice(1))
  else lines.push([...piece])
}

/** a place on the way from `a` to `b`, at most 5 km before `b` */
const before = ([ax, ay]: Position, [bx, by]: Position): Position => {
  const t = Math.min(1, 0.05 / (Math.hypot(bx - ax, by - ay) || 1))
  return [bx - (bx - ax) * t, by - (by - ay) * t]
}

/** the order for `edgesOf`: a line that a state shares with a people is the state's to draw */
export const statesFirst = <T>(shapes: T[], isState: (shape: T) => boolean): T[] => [...shapes.filter(isState), ...shapes.filter((s) => !isState(s))]

/**
 * The edges of all the shapes on a map. What two of them share is a border, however near the sea.
 * A map of them all draws it once: a dashed line drawn twice, from different ends, fills its gaps.
 * @param corners whether two stretches of shore overlap where they meet. In a colour that can be seen
 *   through, the overlap would show as a darker patch
 */
export function edgesOf(shapes: Outlined[], { corners = true } = {}): Edges[] {
  const outlines = shapes.map((s) => s.outlines())
  const uses = new Map<number, number>()
  for (const { border } of outlines.flat(2)) uses.set(border, (uses.get(border) ?? 0) + 1)
  const isShore = ({ border, shore }: Step) => shore > 0 && uses.get(border)! < 2
  const drawn = new Set<number>()
  return outlines.map((rings) => {
    const edges: Edges = { border: [], first: [], shore: SHORE_WIDTHS.map(() => []) }
    for (const ring of rings) {
      // a shore that goes on in another line starts a little earlier, or a wedge would stay bare where it turns
      const end = ring.at(-1)
      let corner = corners && end && isShore(end) ? before(end.line.at(-2)!, end.line.at(-1)!) : null
      let width = -1
      let border = false
      let fresh = false
      for (const step of ring) {
        const { line, shore } = step
        if (isShore(step)) {
          let from = 0
          border = fresh = false
          for (let i = 1; i < line.length; i++) {
            const band = bandOf(line[i])
            if (i < line.length - 1 && band === bandOf(line[i + 1])) continue
            const now = band * REACHES.length + shore - 1
            const piece = line.slice(from, i + 1)
            extend(edges.shore[now], now !== width && corner ? [corner, ...piece] : piece, now === width)
            corner = corners ? before(line[i - 1], line[i]) : null
            ;[width, from] = [now, i]
          }
        } else {
          extend(edges.border, line, border)
          const known = drawn.has(step.border)
          if (!known) extend(edges.first, line, fresh)
          drawn.add(step.border)
          ;[border, fresh, width, corner] = [true, !known, -1, null]
        }
      }
    }
    return edges
  })
}
