// A 0.1° land-use grid. Good enough to measure how much of one source's state
// lies inside another's, and to prove that no land is counted twice.
const N = 3600
const M = 1800
const RAD = Math.PI / 180
const R2 = 6371.0088 ** 2
/** km² of one cell in each row */
export const cellArea = Float64Array.from({ length: M }, (_, r) => {
  const lat = -90 + r * 0.1
  return R2 * 0.1 * RAD * (Math.sin((lat + 0.1) * RAD) - Math.sin(lat * RAD))
})

/** call visit(cell, row) for every cell whose centre lies inside the geometry */
export function eachCell(geometry, visit) {
  const polys =
    geometry.type === 'Polygon' ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates
    : []
  for (const rings of polys) {
    const cross = new Map()
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        let [x0, y0] = ring[i - 1]
        let [x1, y1] = ring[i]
        if (y0 === y1) continue
        if (y0 > y1) { [x0, y0, x1, y1] = [x1, y1, x0, y0] }
        // row centres sit at -89.95, -89.85, …
        const r0 = Math.max(0, Math.ceil((y0 + 89.95) * 10 - 1e-9))
        const r1 = Math.min(M - 1, Math.ceil((y1 + 89.95) * 10 - 1e-9) - 1)
        for (let r = r0; r <= r1; r++) {
          const y = -89.95 + r / 10
          const x = x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)
          const list = cross.get(r)
          if (list) list.push(x)
          else cross.set(r, [x])
        }
      }
    for (const [r, xs] of cross) {
      xs.sort((a, b) => a - b)
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const c0 = Math.max(0, Math.ceil((xs[i] + 179.95) * 10))
        const c1 = Math.min(N - 1, Math.ceil((xs[i + 1] + 179.95) * 10) - 1)
        for (let c = c0; c <= c1; c++) visit(r * N + c, r)
      }
    }
  }
}
export const GRID_SIZE = N * M
