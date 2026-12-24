/** A phone, a low-resolution screen or little memory: such a device gets half-size textures, no grass and simpler plants. */
export function smallDevice(): boolean {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  // a phone packs as many pixels as a desktop screen into a hand's width
  return Math.min(screen.width, screen.height) < 600
    || Math.max(screen.width, screen.height) * devicePixelRatio < 1600
    || memory < 4
}

/** Long work in short parts, so the picture keeps moving meanwhile: `yield` wherever it could pause. */
export async function unhurried<T>(work: Generator<void, T>, slice = 6): Promise<T> {
  let since = performance.now()
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
    if (performance.now() - since > slice) {
      await new Promise((go) => setTimeout(go))
      since = performance.now()
    }
  }
}
/** the same work all at once */
export function atOnce<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}
