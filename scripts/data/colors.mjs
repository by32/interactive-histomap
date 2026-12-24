// Deterministic colours: every curated state takes a shade of its family hue.
const hexToHsl = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / d + 2) / 6
  else h = ((r - g) / d + 4) / 6
  return [h, s, l]
}
const hslToHex = (h, s, l) => {
  const f = (p, q, t) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  let r, g, b
  if (s === 0) r = g = b = l
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q
    r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3)
  }
  const to = (v) => Math.round(v * 255).toString(16).padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`
}
export const shade = (hex, step) => {
  // deterministic lightness/hue ladder, cycling so large families never
  // run off into white or black: 9 shade steps, then a small hue nudge
  const [h, s, l] = hexToHsl(hex)
  const DL = [0, 0.06, -0.06, 0.12, -0.12, 0.17, -0.17, 0.09, -0.09]
  const cycle = Math.floor(step / DL.length)
  const dh = (cycle % 3) * 0.022 * (cycle % 2 === 0 ? 1 : -1)
  return hslToHex((h + dh + 1) % 1, s, Math.min(0.78, Math.max(0.24, l + DL[step % DL.length])))
}
export const hashStr = (s) => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h
}
