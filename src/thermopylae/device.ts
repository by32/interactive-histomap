/** A phone, a low-resolution screen or little memory: such a device gets half-size textures, no grass and simpler plants. */
export function smallDevice(): boolean {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  // a phone packs as many pixels as a desktop screen into a hand's width
  return Math.min(screen.width, screen.height) < 600
    || Math.max(screen.width, screen.height) * devicePixelRatio < 1600
    || memory < 4
}

/** Long work in short parts, so the picture keeps moving meanwhile: `yield` wherever it could pause. */
export async function unhurried<T>(work: Generator<void, T>): Promise<T> {
  let since = performance.now(), slice = 6
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
    const now = performance.now()
    if (now - since < slice) continue
    await new Promise((go) => setTimeout(go))
    since = performance.now()
    // where a frame takes long, one does not wait on it for every few milliseconds of work
    slice = Math.max(6, (since - now) / 2)
  }
}
/** the same work all at once */
export function atOnce<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}
