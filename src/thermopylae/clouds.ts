import * as THREE from 'three'
import { fbm, smooth } from './terrain'

/**
 * Fair-weather cumulus over the gulf with high streaks above, as a map of the
 * sky: across, the full circle of bearings (0 = +x, turning toward +z); up, the
 * height of the view ray from the horizon to overhead. Red is how much cloud,
 * green how thick (and so how grey) it is. Blender paints the same map.
 */
export const CLOUD_SIZE = [1024, 256] as const
let known: Uint8Array | null = null
export function cloudMap(): Uint8Array {
  if (known) return known
  const [w, h] = CLOUD_SIZE
  known = new Uint8Array(w * h * 4)
  const heap = (x: number, z: number) => {
    const bend = fbm(x * 0.7 + 31, z * 0.7 + 12, 3) - 0.5
    return fbm(x * 1.25 + bend * 1.6 + 60, z * 1.25 + bend * 1.6 + 60, 5)
  }
  for (let j = 0; j < h; j++) {
    const up = (j + 0.5) / h, flat = Math.sqrt(1 - up * up)
    // looking up at a layer: far cloud crowds down on the horizon
    const reach = 1.5 / (up + 0.11)
    for (let i = 0; i < w; i++) {
      const a = ((i + 0.5) / w) * Math.PI * 2
      const x = Math.cos(a) * flat * reach, z = Math.sin(a) * flat * reach
      const d = heap(x, z)
      // clear overhead, building toward the mountains and the horizon
      const cut = 0.5 + 0.09 * smooth(0.15, 0.8, up)
      const cumulus = smooth(cut, cut + 0.13, d)
      const streak = smooth(0.5, 0.85, fbm(x * 0.5 + 9, z * 2.3 + 80, 4)) * 0.4 * smooth(0.12, 0.4, up)
      const amount = Math.max(cumulus, streak)
      const thick = cumulus * smooth(cut + 0.05, cut + 0.24, d + 0.5 * (d - heap(x * 1.05, z * 1.05)))
      known.set([Math.round(255 * amount), Math.round(255 * thick), 0, 255], (j * w + i) * 4)
    }
  }
  return known
}

export function cloudTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(cloudMap(), CLOUD_SIZE[0], CLOUD_SIZE[1])
  t.wrapS = THREE.RepeatWrapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** the cloud deck's slow turn, radians of bearing a second */
export const CLOUD_DRIFT = 0.0009
