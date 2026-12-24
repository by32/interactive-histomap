export const formatYear = (year: number): string => {
  if (year <= -10000) return `${(-year).toLocaleString('en-US')} BC`
  if (year < 0) return `${-year} BC`
  if (year < 1000) return `AD ${year}`
  return String(year)
}

const numberFormat = new Intl.NumberFormat('en-US')

export const formatArea = (km2: number): string => `${numberFormat.format(Math.round(km2))} km²`

export const formatShare = (fraction: number): string =>
  fraction >= 0.1 ? `${(fraction * 100).toFixed(0)}%` : `${(fraction * 100).toFixed(1)}%`

/** how settled a border was, by date: neither source rates individual borders for every year */
export const precisionLabel = (year: number): string =>
  year < 1650 ? 'approximate zones' : year < 1815 ? 'partly surveyed' : 'mostly treaty-defined'

export const formatSpan = ([from, to]: [number, number]): string =>
  from === to ? formatYear(from) : `${formatYear(from)} – ${formatYear(to)}`

export const wikipediaUrl = (title: string | undefined, name: string): string =>
  title
    ? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
    : `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(name)}`
