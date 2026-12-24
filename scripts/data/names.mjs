// Name handling shared by both data sources: normalisation, year-scoped alias
// lookup, and the state / culture / unclaimed classification of
// historical-basemaps labels.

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
 * carry `said`, the name the source uses for them (spelling corrected).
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

  return (props, year, geometry) => {
    // SUBJECTO is a fallback name only when it looks like one (year 100 has a
    // giant unclaimed polygon with SUBJECTO "1" — junk metadata, see ERRATA.md)
    const subj = norm(props.SUBJECTO)
    const rawName = norm(props.NAME) || (/[a-z]/i.test(subj) ? subj : '')
    if (!rawName) return { eid: '_unclaimed', nm: 'Unclaimed / uninhabited', kind: 'u' }
    const k = key(rawName)
    const said = stateLabels.get(k) ?? rawName
    const legacy = 'x-' + slug(rawName)
    const curatedId = resolveAlias(rawName, year) ?? resolveAlias(said, year)
    if (curatedId) return { eid: curatedId, nm: curation.entities[curatedId].label, kind: 's', legacy, said }
    if (aggregates.has(k)) return { eid: '_minor', nm: 'Minor states', kind: 's' }
    // cultural zones: correct upstream typos for display (variants merge into one zone)
    const cultureName = cultureLabels.get(k) ?? rawName
    if (cultureAliases.has(k) || zoneAliases.has(k) || culturePatterns.some((p) => k.includes(p)))
      return { eid: 'z-' + slug(cultureName), nm: cultureName, kind: 'c' }
    if (inIndigenousZone(rawName, year, centroidOf(geometry)))
      return { eid: 'z-' + slug(rawName), nm: rawName, kind: 'c' }
    return { eid: 'x-' + slug(said), nm: said, kind: 's', legacy, said }
  }
}
