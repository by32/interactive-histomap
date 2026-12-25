// Scans an encoded review clip for frames that flash: used by review-clips.mts.
//   node --experimental-strip-types scripts/thermopylae/flashes.mts clip.mp4 [...]
import { execFileSync } from 'node:child_process'

/** How many of these pixels touch each other, in the largest group; empties the set. */
function largestPatch(pixels: Set<number>, W: number) {
  let largest = 0
  for (const start of pixels) {
    const group = [start]
    pixels.delete(start)
    for (const i of group) for (const dy of [-W, 0, W]) for (const dx of [-1, 0, 1]) {
      const j = i + dy + dx
      if (Math.abs((j % W) - (i % W)) <= 1 && pixels.delete(j)) group.push(j)
    }
    largest = Math.max(largest, group.length)
  }
  return largest
}

/**
 * Frames a viewer would see flash: the sea suddenly covering more of the
 * picture than in the frames either side (it once jumped over the land), or a
 * patch of the picture much brighter than either neighbour (a flare). Specks
 * that come and go by themselves are the sun on the waves, unless they are many.
 */
export function flashes(clip: string, ffmpeg = process.env.FFMPEG ?? 'ffmpeg') {
  const W = 160, H = 90, size = W * H * 3
  const raw = execFileSync(ffmpeg, ['-loglevel', 'error', '-i', clip, '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 30 })
  const frames = raw.length / size, sea: number[] = [], found: string[] = []
  const at = (k: number, i: number) => raw[k * size + i]
  for (let k = 0; k < frames; k++) {
    let n = 0
    for (let i = 0; i < W * H; i++) { const r = at(k, i * 3), g = at(k, i * 3 + 1), b = at(k, i * 3 + 2); if (g - r > 25 && b - r > 15) n++ }
    sea.push(n / (W * H))
  }
  for (let k = 1; k + 1 < frames; k++) {
    const jump = sea[k] - Math.max(sea[k - 1], sea[k + 1])
    if (jump > .02) found.push(`sea +${(jump * 100).toFixed(0)}% at frame ${k}`)
    const bright = new Set<number>()
    for (let i = 0; i < W * H; i++) {
      const lum = (k2: number) => at(k2, i * 3) + at(k2, i * 3 + 1) + at(k2, i * 3 + 2)
      // near white, and well above the same pixel in both neighbouring frames
      if (lum(k) > 640 && lum(k) - Math.max(lum(k - 1), lum(k + 1)) > 120) bright.add(i)
    }
    const all = bright.size, patch = largestPatch(bright, W)
    if (patch >= 4 || all >= 40) found.push(`flare of ${patch} px (${all} in all) at frame ${k}`)
  }
  return found
}

if (import.meta.url === `file://${process.argv[1]}`)
  for (const clip of process.argv.slice(2)) console.log(clip.split('/').pop(), flashes(clip).join(', ') || 'no flashes')
