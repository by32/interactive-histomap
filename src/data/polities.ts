import type { ByYear, Polity } from '../types'

/** a row of public/data/polities.json: 0 stands for "same as the label" or "none" */
export type PolityRow = [0 | string, string, string, 0 | ByYear, 0 | string, number[], number, number]

export const parsePolities = (rows: PolityRow[]): Polity[] =>
  rows.map(([name, label, entity, wiki, part, spans, peak, peakYear]) => ({
    name: name || label,
    label,
    entity,
    wiki: wiki || undefined,
    part: part || undefined,
    spans: Array.from({ length: spans.length / 2 }, (_, i): [number, number] => [spans[i * 2], spans[i * 2 + 1]]),
    peak,
    peakYear,
  }))
