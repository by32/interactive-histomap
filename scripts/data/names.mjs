// Name handling shared by both data sources: normalisation, year-scoped alias
// lookup, corrected names, and the state / culture / unclaimed classification
// of historical-basemaps labels.

export const norm = (s) => (s ?? '').toString().trim().replace(/\s+/g, ' ')
export const key = (s) => norm(s).toLowerCase()
export const slug = (s) =>
  key(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unnamed'

/** A year-scoped index: names map to an id for an inclusive range of years. */
export function aliasIndex(entries, what) {
  const index = new Map()
  for (const [id, names] of entries) {
    for (const name of names) {
      const a = typeof name === 'string' ? { n: name } : name
      const k = key(a.n)
      if (!k) continue
      const list = index.get(k) ?? []
      const from = a.from ?? -Infinity
      const to = a.to ?? Infinity
      for (const prev of list)
        if (from <= prev.to && prev.from <= to && prev.id !== id)
          throw new Error(`${what}: "${a.n}" is claimed by both ${prev.id} and ${id} in overlapping years`)
      list.push({ id, from, to })
      index.set(k, list)
    }
  }
  return (name, year) => index.get(key(name))?.find((a) => year >= a.from && year <= a.to)?.id ?? null
}

/**
 * A label's name in historical-basemaps. SUBJECTO is a fallback only when it looks
 * like a name (year 100 has a giant unclaimed polygon with SUBJECTO "1": see ERRATA.md)
 */
const rawNameOf = (props) => {
  const subject = norm(props?.SUBJECTO)
  return norm(props?.NAME) || (/[a-z]/i.test(subject) ? subject : '')
}

/** the box round one polygon: [west, south, east, north] */
const boxOf = ([ring]) => ring.reduce(([w, s, e, n], [x, y]) => [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)], [Infinity, Infinity, -Infinity, -Infinity])
const EDGE = 0.06 // degrees: the boxes are written to one decimal place
const isWithin = ([w, s, e, n]) => (polygon) => {
  const box = boxOf(polygon)
  return box[0] >= w - EDGE && box[1] >= s - EDGE && box[2] <= e + EDGE && box[3] <= n + EDGE
}

/**
 * Applies the corrected names of corrections.json to one map. The first entry that
 * fits a shape wins, so an entry for one piece of a shape (`within`) comes before
 * the entry for the rest of it. A corrected shape carries `kind` where the entry
 * says whether it is a state or a culture, and `was`, what the source called it.
 * Every shape keeps its place in the list, because the first of two that match is
 * drawn; where two overlap in part, the larger one is. `entry` is the number of the entry that corrected a shape, and `used`
 * collects "entry number|name" for each name that was found.
 */
export function correctNames(features, entries, year, used = new Set()) {
  let left = features.map((f, order) => ({ ...f, order }))
  const done = []
  for (const [i, e] of entries.entries()) {
    if (year < e.from || year > e.to) continue
    const names = new Set([e.whereName].flat().map(key))
    left = left.flatMap((f) => {
      const name = key(rawNameOf(f.properties))
      if (!f.geometry || !names.has(name)) return [f]
      const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
      const mine = e.within ? polygons.filter(isWithin(e.within)) : polygons
      if (!mine.length) return [f]
      used.add(`${i}|${name}`)
      const part = (coordinates) => ({ ...f, geometry: { type: 'MultiPolygon', coordinates } })
      if (!e.drop) done.push({ ...part(mine), properties: { ...f.properties, ...e.set }, kind: e.kind, was: f.properties, entry: i })
      return mine.length < polygons.length ? [part(polygons.filter((p) => !mine.includes(p)))] : []
    })
  }
  return [...left, ...done].sort((a, b) => a.order - b.order)
}

/**
 * What is wrong with the names on the BC maps, by early-names.json. `drawn` lists
 * every name from historical-basemaps on every map: {year, name, said: what the
 * source calls it}. A BC name has to fall within its accepted dates or carry a
 * note, unless it is a plain description, and a state shown under another name
 * than its own needs a reason. Entries that no longer apply are reported too.
 */
export function earlyNameProblems({ dates, plain, notes, under }, drawn) {
  const problems = []
  const early = drawn.filter((d) => d.year < 0)
  const noted = (name, year) => notes.some((n) => n.name === name && n.from <= year && year <= n.to)
  for (const { year, name, said = [] } of early) {
    const at = `${name} on the map of ${-year} BC`
    if (!plain.includes(name)) {
      if (!dates[name]) problems.push(`${at} has no accepted dates in early-names.json`)
      else if ((year < dates[name].from || year > dates[name].to) && !noted(name, year)) problems.push(`${at} is outside its accepted dates (${dates[name].from} to ${dates[name].to})`)
    }
    for (const s of said) if (key(s) !== key(name) && !under[s]) problems.push(`${at} is called "${s}" in the source: give a reason in early-names.json`)
  }
  const shown = new Set(early.map((d) => d.name))
  for (const name of [...Object.keys(dates), ...plain]) if (!shown.has(name)) problems.push(`early-names.json: ${name} is on no BC map`)
  for (const s of Object.keys(under)) if (!early.some((d) => d.said?.includes(s))) problems.push(`early-names.json: nothing on a BC map is called "${s}" in the source`)
  for (const n of notes) for (const year of new Set([n.from, n.to])) if (!drawn.some((d) => d.name === n.name && d.year === year)) problems.push(`early-names.json: ${n.name} has a note but is not on the map of ${year}`)
  return problems
}

function centroidOf(geometry) {
  const rings =
    geometry.type === 'Polygon' ? [geometry.coordinates[0]]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates.map((p) => p[0])
    : []
  const ring = rings.sort((a, b) => b.length - a.length)[0]
  if (!ring?.length) return null
  let sx = 0, sy = 0
  for (const [x, y] of ring) { sx += x; sy += y }
  return [sx / ring.length, sy / ring.length]
}

/**
 * Classifier for historical-basemaps features.
 * kind: 's' curated/uncurated state, 'c' culture or zone, 'u' unclaimed. States also
 * carry `said`, the name the source uses for them (spelling corrected). A corrected
 * name that says which it is (`known`) stands for itself, not for a curated state.
 */
export function basemapClassifier(curation) {
  const resolveAlias = aliasIndex(
    Object.entries(curation.entities).map(([id, e]) => [id, e.aliases]),
    'curation.json aliases',
  )
  const stateLabels = new Map(Object.entries(curation.stateLabels ?? {}).map(([from, to]) => [key(from), to]))
  const aggregates = new Set((curation.aggregates ?? []).map(key))
  const cultureLabels = new Map(
    Object.entries(curation.cultureLabels ?? {}).map(([from, to]) => [key(from), to]),
  )
  const cultureAliases = new Set([
    ...curation.cultures.aliases.map(key),
    ...cultureLabels.keys(), // a typo listed for correction is by definition a culture
  ])
  const zoneAliases = new Set((curation.zones ?? []).map(key))
  const culturePatterns = curation.cultures.patterns.map((p) => p.toLowerCase())
  // Indigenous-nation mosaics: regions and eras in which the dataset names peoples
  // (Ute, Crow, Arrernte, Chukchi…) as if they were polities. Uncurated polygons
  // whose centroid falls inside one of these boxes are cultural zones, not states;
  // real states inside a box are listed in its `except` (or curated by alias).
  const indigenousZones = (curation.indigenousZones ?? []).map((z) => ({
    ...z,
    except: new Set((z.except ?? []).map(key)),
  }))
  const inIndigenousZone = (rawName, year, c) => {
    if (!c) return false
    const k = key(rawName)
    return indigenousZones.some(
      (z) =>
        (z.from == null || year >= z.from) &&
        (z.to == null || year <= z.to) &&
        c[0] >= z.bbox[0] && c[0] <= z.bbox[2] && c[1] >= z.bbox[1] && c[1] <= z.bbox[3] &&
        !z.except.has(k),
    )
  }

  return (props, year, geometry, known) => {
    const rawName = rawNameOf(props)
    if (!rawName) return { eid: '_unclaimed', nm: 'Unclaimed / uninhabited', kind: 'u' }
    const k = key(rawName)
    const said = stateLabels.get(k) ?? rawName
    const legacy = 'x-' + slug(rawName)
    // cultural zones: correct upstream typos for display (variants merge into one zone)
    const cultureName = cultureLabels.get(k) ?? rawName
    if (known === 'c') return { eid: 'z-' + slug(cultureName), nm: cultureName, kind: 'c' }
    if (known === 's') return { eid: 'x-' + slug(said), nm: said, kind: 's', legacy, said }
    const curatedId = resolveAlias(rawName, year) ?? resolveAlias(said, year)
    if (curatedId) return { eid: curatedId, nm: curation.entities[curatedId].label, kind: 's', legacy, said }
    if (aggregates.has(k)) return { eid: '_minor', nm: 'Minor states', kind: 's' }
    if (cultureAliases.has(k) || zoneAliases.has(k) || culturePatterns.some((p) => k.includes(p)))
      return { eid: 'z-' + slug(cultureName), nm: cultureName, kind: 'c' }
    if (inIndigenousZone(rawName, year, centroidOf(geometry)))
      return { eid: 'z-' + slug(rawName), nm: rawName, kind: 'c' }
    return { eid: 'x-' + slug(said), nm: said, kind: 's', legacy, said }
  }
}
