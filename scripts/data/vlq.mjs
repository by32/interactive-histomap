// Base64 VLQ, the integer encoding used by source maps. Border coordinates and
// outline lists are small integers, so this is about a third the size of JSON.
// The matching decoder is src/data/eras.ts.
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function encode(values) {
  let out = ''
  for (const v of values) {
    let n = v < 0 ? (-v << 1) | 1 : v << 1
    do {
      const digit = n & 31
      n >>>= 5
      out += DIGITS[n ? digit | 32 : digit]
    } while (n)
  }
  return out
}
