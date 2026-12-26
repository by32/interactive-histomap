// The coastline both sources are drawn on: Natural Earth's, with the lakes of history
// cut out of it. The app paints the water over the states, so a border that strays
// offshore is trimmed on screen without changing any area.
import area from '@turf/area'
import { packEra } from './eras.mjs'
import { inRing } from './shore.mjs'

const collection = (geometries) =>
  JSON.stringify({ type: 'FeatureCollection', features: geometries.map((geometry, i) => ({ type: 'Feature', properties: { i }, geometry })) })
const km2 = (geometry) => area({ type: 'Feature', properties: {}, geometry }) / 1e6
const partsOf = (geometry) =>
  (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map((coordinates) => ({ type: 'Polygon', coordinates }))
const boxOf = ({ coordinates: [shore] }) => [Math.min(...shore.map((p) => p[0])), Math.min(...shore.map((p) => p[1])), Math.max(...shore.map((p) => p[0])), Math.max(...shore.map((p) => p[1]))]

/** islands and lakes from this size on are on the map at every zoom */
export const LEAST_KM2 = 300
/** specks smaller than this cannot be seen at the closest zoom */
const SPECK_KM2 = 2
/** the most points of coast in one piece of water */
const PIECE_POINTS = 1500

/**
 * The world in squares, smaller where the coast is busy. One shape for all the water, with a hole for
 * every island, is more than the map can fill: where two holes come to touch it floods whole countries.
 */
function squares(land) {
  const points = land.flat(2)
  const split = (w, s, size, inIt) => {
    if (inIt.length <= PIECE_POINTS) return [[w, s, size]]
    const half = size / 2
    return [[w, s], [w + half, s], [w, s + half], [w + half, s + half]].flatMap(([a, b]) =>
      split(a, b, half, inIt.filter(([x, y]) => x >= a && x < a + half && y >= b && y < b + half)),
    )
  }
  const start = 45
  const out = []
  for (let w = -180; w < 180; w += start)
    for (let s = -90; s < 90; s += start) out.push(...split(w, s, start, points.filter(([x, y]) => x >= w && x < w + start && y >= s && y < s + start)))
  // an edge has the corners of smaller neighbours on it: where the coast crosses, both must cut at one point
  const corners = out.flatMap(([w, s, size]) => [[w, s], [w, s + size], [w + size, s], [w + size, s + size]])
  return out.map(([w, s, size]) => {
    const [e, n] = [w + size, s + size]
    const along = (on, from, step) => {
      const values = new Set(corners.filter(on).map((c) => c[from]))
      return [...values].sort((a, b) => (a - b) * step)
    }
    const up = (x, step) => along((c) => c[0] === x && c[1] >= s && c[1] <= n, 1, step).map((y) => [x, y])
    const across = (y, step) => along((c) => c[1] === y && c[0] >= w && c[0] <= e, 0, step).map((x) => [x, y])
    return { type: 'Polygon', coordinates: [[...up(w, 1), ...across(n, 1).slice(1), ...up(e, -1).slice(1), ...across(s, -1).slice(1)]] }
  })
}

/**
 * @param sources land50, land10, lakes10 and historic: Natural Earth's own collections
 * @param rules scripts/lakes.json: which lakes to leave out, to take in, and to change by year
 */
export async function buildCoast({ land50, land10, lakes10, historic }, rules, msRun) {
  const lakeAt = ([x, y]) => {
    const hits = lakes10.features.filter(({ geometry }) => partsOf(geometry).some((p) => inside([x, y], p.coordinates)))
    if (hits.length !== 1) throw new Error(`lakes.json: ${hits.length} lakes at ${x}, ${y}`)
    return hits[0]
  }
  const out = new Set(rules.leaveOut.map(({ at }) => lakeAt(at)))
  const dated = rules.changed.map((r) => ({ ...r, feature: r.at ? lakeAt(r.at) : historic.features.find((f) => f.properties.name === r.historic) }))
  for (const r of dated) if (!r.feature) throw new Error(`lakes.json: no historic lake ${r.historic}`)
  const natural = new Set(rules.takeIn.map(({ at }) => lakeAt(at)))
  const lakes = lakes10.features
    .filter((f) => (natural.has(f) || f.properties.featurecla !== 'Reservoir') && !out.has(f) && !dated.some((r) => r.feature === f) && km2(f.geometry) >= LEAST_KM2)
    .map((f) => f.geometry)
  // where a dam has drowned the valley beside an old lake, only the lake is wanted
  for (const { at, within } of rules.takeIn.filter((r) => r.within)) {
    const { 'out.json': part } = await msRun(`-i in.json -clip bbox=${within} -o out.json format=geojson`, { 'in.json': collection([lakeAt(at).geometry]) })
    lakes[lakes.indexOf(lakeAt(at).geometry)] = JSON.parse(part).features[0].geometry
  }

  // 1:50 million leaves out a few islands of this size
  const world = land50.features.flatMap((f) => partsOf(f.geometry))
  const closer = land10.features.flatMap((f) => partsOf(f.geometry))
  const boxed = world.map((p) => ({ rings: p.coordinates, box: boxOf(p) }))
  const isOn = ([x, y]) => boxed.some(({ rings, box: [w, s, e, n] }) => x >= w && x <= e && y >= s && y <= n && inside([x, y], rings))
  const islands = closer.filter((p) => {
    if (km2(p) < LEAST_KM2) return false
    const [w, s, e, n] = boxOf(p)
    const spots = Array.from({ length: 400 }, (_, i) => [w + ((e - w) * ((i % 20) + 0.5)) / 20, s + ((n - s) * (Math.floor(i / 20) + 0.5)) / 20]).filter((at) => inside(at, p.coordinates))
    return spots.filter(isOn).length < spots.length / 4
  })

  const pack = async (land, keepLand, keepIslands, keepLakes, scale) => {
    const { 'lakes.json': holes } = await msRun(`-i lakes.json -dissolve2 -explode -simplify ${keepLakes} weighted keep-shapes -o lakes.json format=geojson`, {
      'lakes.json': collection(lakes),
    })
    const { 'land.json': shore } = await msRun(`-i land.json -explode -filter "this.area > ${SPECK_KM2 * 1e6}" -simplify variable percentage='this.area > 5e9 ? "${keepLand}" : "${keepIslands}"' weighted keep-shapes -erase lakes.json -o land.json format=geojson`, {
      'land.json': collection(land),
      'lakes.json': holes,
    })
    // on the grid of the file before the water is cut: squares are lost where outlines nearly touch
    const onGrid = (ring) => ring.map((at) => at.map((v) => Math.round(v * scale) / scale)).filter((at, i, all) => !i || at.join() !== all[i - 1].join())
    const whole = JSON.parse(shore).features.flatMap((f) =>
      partsOf(f.geometry).flatMap(({ coordinates }) => {
        const [coast, ...holes] = coordinates.map(onGrid)
        return coast.length > 3 ? [[coast, ...holes.filter((hole) => hole.length > 3)]] : []
      }),
    )
    // in one topology, so that land and water share every point along the coast
    const { 'out.json': text } = await msRun(
      '-i land.json squares.json combine-files -erase target=squares source=land -o target=land,squares out.json format=topojson no-quantization',
      { 'land.json': collection([{ type: 'MultiPolygon', coordinates: whole }]), 'squares.json': collection(squares(whole)) },
    )
    const topo = JSON.parse(text)
    const { land: ground, squares: cut } = topo.objects
    const water = cut.geometries.flatMap((g) => (g.type === 'Polygon' ? [g.arcs] : (g.arcs ?? [])))
    const missing = 360 * 180 - degreesOf(topo, ground.geometries.flatMap((g) => g.arcs)) - degreesOf(topo, water)
    if (Math.abs(missing) > 0.1) throw new Error(`land and water leave ${missing.toFixed(2)} square degrees of the world out`)
    // the lakes that changed overlap the land, and would only confuse the cutting
    const { 'out.json': changing } = await msRun(`-i dated.json -simplify ${keepLakes} weighted keep-shapes -o out.json format=topojson no-quantization`, {
      'dated.json': collection(dated.map((r) => r.feature.geometry)),
    })
    const others = JSON.parse(changing)
    const moved = (arcs) => arcs.map((id) => (Array.isArray(id) ? moved(id) : id < 0 ? id - topo.arcs.length : id + topo.arcs.length))
    const geometries = [
      ...ground.geometries,
      { type: 'MultiPolygon', arcs: water },
      ...Object.values(others.objects)[0].geometries.map((g) => ({ ...g, arcs: moved(g.arcs) })),
    ].map((g, i) => ({ ...g, properties: { i } }))
    const spans = [[null, null], [null, null], ...dated.map((r) => [r.from, r.to])]
    const packed = packEra({ arcs: [...topo.arcs, ...others.arcs], objects: { all: { geometries } } }, (i) => spans[i], { scale })
    return { packed, land: whole }
  }
  const [wide, fine] = await Promise.all([
    // a pixel is 6 km or more where this one is used, and every point has to be drawn again in each frame
    pack([...world, ...islands], '40%', '100%', '6%', 100),
    pack(closer, '25%', '25%', '25%', 400),
  ])
  const changed = dated.map(({ from, to, open = false, feature }) => ({ from, to, open, polygons: partsOf(feature.geometry).map((p) => p.coordinates) }))
  return { wide: wide.packed, fine: fine.packed, land: fine.land, changed, lakes: lakes.length, islands: islands.length }
}

/** the area of polygons on the flat map, in square degrees */
const degreesOf = (topo, polygons) => {
  const areaOf = (ring) => {
    let sum = 0
    for (const id of ring) {
      const line = topo.arcs[id < 0 ? ~id : id]
      let twice = 0
      for (let i = 1; i < line.length; i++) twice += line[i - 1][0] * line[i][1] - line[i][0] * line[i - 1][1]
      sum += id < 0 ? -twice : twice
    }
    return Math.abs(sum) / 2
  }
  return polygons.reduce((sum, [coast, ...holes]) => sum + areaOf(coast) - holes.reduce((s, hole) => s + areaOf(hole), 0), 0)
}

export const inside = (at, [shore, ...holes]) => inRing(at, shore) && !holes.some((hole) => inRing(at, hole))
