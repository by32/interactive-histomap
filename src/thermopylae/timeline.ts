/** The film's chapters, in order, and how many seconds each lasts */
const LASTS = {
  camp: 12, gates: 16, shore: 10,
  medes: 16, immortals: 20, throne: 8, 'day-two': 12,
  night: 12, ridge: 12, dawn: 12, withdrawal: 12, stay: 12,
  advance: 16, leonidas: 12, kolonos: 16, missiles: 12, aftermath: 16,
} as const
export type ChapterId = keyof typeof LASTS
export const CHAPTER_IDS = Object.keys(LASTS) as ChapterId[]
const STARTS = new Map(CHAPTER_IDS.map((id, i) => [id, CHAPTER_IDS.slice(0, i).reduce((sum, before) => sum + LASTS[before], 0)]))
/** the film's time so many seconds into a chapter: whatever happens in one is timed from its beginning */
export const at = (id: ChapterId, seconds = 0) => STARTS.get(id)! + seconds
/** the last moment before the cut to the next */
export const ending = (id: ChapterId) => at(id, LASTS[id] - .001)
/** whether a moment falls in the chapters from one to another, both included; the last of the film belongs to its last chapter */
export const during = (time: number, from: ChapterId, to: ChapterId = from) => time >= at(from) && (time < at(to, LASTS[to]) || to === CHAPTER_IDS[CHAPTER_IDS.length - 1])
/** Shared, seekable time. Rendering never depends on which frames came before. */
export const FILM_DURATION = CHAPTER_IDS.reduce((sum, id) => sum + LASTS[id], 0)
export const clampTime = (time: number) => Number.isFinite(time) ? Math.max(0, Math.min(FILM_DURATION, time)) : 0
export const smoothstep = (t: number) => t * t * (3 - 2 * t)

export function interval<T extends { time: number }>(keys: readonly T[], time: number) {
  const t = clampTime(time)
  let index = 0
  while (index < keys.length - 2 && t >= keys[index + 1].time) index++
  const from = keys[index]
  const to = keys[Math.min(index + 1, keys.length - 1)]
  const span = to.time - from.time
  return { from, to, index, progress: span > 0 ? Math.max(0, Math.min(1, (t - from.time) / span)) : 0 }
}

export class FilmClock {
  time = 0
  playing = false
  speed = 1

  seek(time: number) {
    this.time = clampTime(time)
    if (this.time === FILM_DURATION) this.playing = false
  }

  play() {
    if (this.time === FILM_DURATION) this.time = 0
    this.playing = true
  }

  tick(dt: number) {
    if (this.playing && Number.isFinite(dt) && dt > 0) this.seek(this.time + dt * this.speed)
  }
}
