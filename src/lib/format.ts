export const formatYear = (year: number): string => {
  if (year <= -10000) return `${(-year).toLocaleString('en-US')} BC`
  if (year < 0) return `${-year} BC`
  if (year < 1000) return `AD ${year}`
  return String(year)
}

const areaFormat = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 })

/** to three figures: the sources are not good to more */
export const formatArea = (km2: number): string => {
  const rounded = Number(km2.toPrecision(3))
  return rounded >= 1e6 ? `${areaFormat.format(rounded / 1e6)} million km²` : `${areaFormat.format(rounded)} km²`
}

export const formatShare = (fraction: number): string =>
  fraction < 0.0005 ? 'under 0.1%'
  : fraction >= 0.1 ? `${(fraction * 100).toFixed(0)}%` : `${(fraction * 100).toFixed(1)}%`

/** how settled a border was, by date: neither source rates individual borders for every year */
export const precisionLabel = (year: number): string =>
  year < 1650 ? 'approximate zones' : year < 1815 ? 'partly surveyed' : 'mostly treaty-defined'

export const formatSpan = ([from, to]: [number, number]): string =>
  from === to ? formatYear(from) : `${formatYear(from)} – ${formatYear(to)}`

export const wikipediaUrl = (title: string | undefined, name: string): string =>
  title
    ? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
    : `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(name)}`
