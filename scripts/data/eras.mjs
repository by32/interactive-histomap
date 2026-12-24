// Packs the state borders into one file per era. Neighbouring dates share about
// 95% of their borders, so each era stores every border once ("arcs"), every
// outline once as runs of borders ("rings"), and every state row as a list of
// outlines with the years it is valid for.
import { encode } from './vlq.mjs'

/** coordinates are stored in hundredths of a degree (about 1 km) */
export const SCALE = 100

/** cut the change dates into eras of roughly equal weight */
export function eraBounds(rows, dates, maxRows) {
  const eras = []
  let start = 0
  for (let d = 1; d < dates.length; d++) {
    const end = d + 1 < dates.length ? dates[d + 1] : Infinity
    let active = 0
    for (const r of rows) if (r.to >= dates[start] && r.from < end) active++
    if (active > maxRows) {
      eras.push([start, d - 1])
      start = d
    }
  }
  eras.push([start, dates.length - 1])
  return eras
}

const quantize = (arc) => {
  const flat = []
  let px = 0, py = 0
  let last = null
  for (const [lon, lat] of arc) {
    const x = Math.round(lon * SCALE), y = Math.round(lat * SCALE)
    if (last && x === last[0] && y === last[1]) continue
    flat.push(x - px, y - py)
    ;[px, py] = [x, y]
    last = [x, y]
  }
  if (flat.length === 2) flat.push(0, 0) // keep closed specks drawable
  return flat
}

/**
 * @param topo TopoJSON of the era's rows (no quantization), property `i` = row number
 * @param describe row number -> [polity, from, to, km2, labelLon, labelLat]
 */
export function packEra(topo, describe) {
  const arcs = topo.arcs.map((a) => encode(quantize(a)))
  const ringIds = new Map()
  const rings = []
  const ringId = (list) => {
    const k = list.join()
    let id = ringIds.get(k)
    if (id === undefined) {
      id = rings.length
      ringIds.set(k, id)
      const runs = []
      let prev = 0
      for (let i = 0; i < list.length; ) {
        let n = 1
        while (i + n < list.length && list[i + n] === list[i] + n) n++
        runs.push(list[i] - prev, n)
        prev = list[i] + n
        i += n
      }
      rings.push(encode(runs))
    }
    return id
  }
  const geometries = Object.values(topo.objects)[0].geometries
  const rows = geometries
    .filter((g) => g.arcs?.length)
    .map((g) => {
      const parts = (g.type === 'Polygon' ? [g.arcs] : g.arcs).map((p) =>
        p.length === 1 ? ringId(p[0]) : p.map(ringId),
      )
      return [...describe(g.properties.i), parts]
    })
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
  return { arcs: arcs.join(';'), rings: rings.join(';'), rows }
}
