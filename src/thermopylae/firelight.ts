import * as THREE from 'three'
import type { LightPreset } from './scene'

/**
 * Firelight on the land. Every torch and camp fire near the eye is painted, as
 * seen from above, into a small map of the ground in view; the ground, stones,
 * leaves and men read it by where they are. So the light follows every fold
 * of the slope, where a card laid on the ground would sink into it.
 * (Blender hangs a real lamp at each fire: world.py.)
 */
const TEXELS = 512
/** metres across the map */
const SPAN = 512
/** fires farther from the eye than this light nothing anyone could see */
export const FIRE_REACH = 420
/** a torch is held this high over the ground, metres: how wide its light falls */
const HELD = 3
const TORCH_WIDTH = 15, HEARTH_WIDTH = 20
/** the brightest the map holds, in torches */
const BRIGHTEST = 3

/** how the light of a fire falls off along the ground, by the square of the distance over its reach */
const FALL = Float32Array.from({ length: 257 }, (_, i) => {
  const s = i / 256, r = Math.sqrt(s) * TORCH_WIDTH
  return Math.pow(1 + (r / HELD) ** 2, -1.5) * (1 - s) ** 2
})

const light = new Float32Array(TEXELS * TEXELS)
const bytes = new Uint8Array(TEXELS * TEXELS)
const map = new THREE.DataTexture(bytes, TEXELS, TEXELS, THREE.RedFormat)
map.minFilter = map.magFilter = THREE.LinearFilter
map.unpackAlignment = 1
map.needsUpdate = true
/** the map; its west and north edges, one over its span, and how strongly the fires burn (0 by day) */
export const FIRELIGHT = { fireMap: { value: map }, fireFrame: { value: new THREE.Vector4(0, 0, 1 / SPAN, 0) } }

/** for a shader: how strongly fires light a place, and the light itself */
export const GLSL_FIRELIGHT = `
  uniform sampler2D fireMap; uniform vec4 fireFrame;
  float fireAt(vec2 xz) {
    if (fireFrame.w <= 0.0) return 0.0;
    vec2 at = (xz - fireFrame.xy) * fireFrame.z;
    float s = texture2D(fireMap, at).r * step(abs(at.x - .5), .5) * step(abs(at.y - .5), .5);
    return s * s * ${BRIGHTEST.toFixed(1)} * fireFrame.w;
  }
  vec3 firelight(vec3 p) { return vec3(1.0, .42, .13) * .62 * fireAt(p.xz); }`

/** Paint the fires: `flames` as effects.ts lists them, far to near, `stride` numbers each. */
export function paintFirelight(flames: Float32Array, stride: number, count: number, eye: THREE.Vector3, target: THREE.Vector3, preset: LightPreset, time: number) {
  const frame = FIRELIGHT.fireFrame.value
  frame.w = preset.fires > 0.05 ? preset.fires * (0.93 + 0.07 * Math.sin(time * 9)) : 0
  if (!frame.w) return
  // over what the eye looks at, stepping a whole texel at a time so still light never shimmers
  const cell = SPAN / TEXELS
  const away = Math.hypot(target.x - eye.x, target.z - eye.z), k = Math.min(1, (SPAN * 0.36) / Math.max(1, away))
  const west = Math.round((eye.x + (target.x - eye.x) * k - SPAN / 2) / cell) * cell
  const north = Math.round((eye.z + (target.z - eye.z) * k - SPAN / 2) / cell) * cell
  frame.x = west
  frame.y = north
  light.fill(0)
  for (let i = 0; i < count; i++) {
    const o = i * stride, x = flames[o], z = flames[o + 2]
    const d = Math.hypot(x - eye.x, flames[o + 1] - eye.y, z - eye.z)
    if (d > FIRE_REACH) continue
    const hearth = flames[o + 3] > 0.8
    const reach = hearth ? HEARTH_WIDTH : TORCH_WIDTH
    // each fades out before the edge of what is lit, never at a stroke
    const power = (hearth ? 1.5 : Math.min(1, flames[o + 3] / 0.62)) * Math.min(1, (FIRE_REACH - d) / 60)
    const cx = (x - west) / cell - 0.5, cz = (z - north) / cell - 0.5, r = reach / cell, r2 = r * r
    for (let j = Math.max(0, Math.ceil(cz - r)); j <= Math.min(TEXELS - 1, Math.floor(cz + r)); j++) {
      for (let n = Math.max(0, Math.ceil(cx - r)); n <= Math.min(TEXELS - 1, Math.floor(cx + r)); n++) {
        const s = ((n - cx) ** 2 + (j - cz) ** 2) / r2
        if (s < 1) light[j * TEXELS + n] += FALL[(s * 256) | 0] * power
      }
    }
  }
  // stored as its root, which keeps the faint edges smooth in eight bits
  for (let i = 0; i < light.length; i++) bytes[i] = light[i] > 0 ? Math.min(255, Math.sqrt(light[i] / BRIGHTEST) * 255 + 0.5) : 0
  map.needsUpdate = true
}
