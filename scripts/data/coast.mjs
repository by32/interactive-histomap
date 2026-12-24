// The coastline both sources are drawn on: historical-basemaps' 2010 land, plus
// the small islands only Cliopatria has. The app masks the sea with it, so a
// border that strays offshore is trimmed on screen without changing any area.
import area from '@turf/area'

const collection = (geometries) => ({
  type: 'FeatureCollection',
  features: geometries.map((geometry, id) => ({ type: 'Feature', properties: { id }, geometry })),
})

export async function buildCoast(basemapLand, modernRows, msRun, simplify) {
  const parts = modernRows.flatMap((r) =>
    (r.geometry.type === 'Polygon' ? [r.geometry.coordinates] : r.geometry.coordinates).map(
      (coordinates) => ({ type: 'Polygon', coordinates }),
    ),
  )
  const erased = await msRun('-i parts.json -erase land.json -o out.json format=geojson', {
    'parts.json': JSON.stringify(collection(parts)),
    'land.json': JSON.stringify(basemapLand),
  })
  // a part that keeps nearly all its land offshore is an island the basemap lacks
  const islands = JSON.parse(erased['out.json'])
    .features.filter((f) => f.geometry && area(f) > 0.9 * area({ type: 'Feature', properties: {}, geometry: parts[f.properties.id] }))
    .map((f) => parts[f.properties.id])
  const all = collection([...basemapLand.features.map((f) => f.geometry), ...islands])
  const out = await msRun(
    `-i land.json -simplify ${simplify} weighted keep-shapes -dissolve2 -o out.json format=topojson quantization=36000`,
    { 'land.json': JSON.stringify(all) },
  )
  return { topo: out['out.json'], islands: islands.length }
}
