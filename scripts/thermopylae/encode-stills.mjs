// Encodes the Cycles stills (scripts/blender/stills.py, 16-bit PNGs in
// .cache/thermopylae/stills) for the page: AVIF at full and half width with a
// WebP fallback, plus a manifest recording each step's fingerprint so the page
// never shows a still that no longer lines up. Fails if the stills outgrow
// their size budget, as build-data.mjs does for the map data.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const SRC = '.cache/thermopylae/stills'
const SCENE = '.cache/thermopylae/scene/scene.json'
const OUT = 'public/thermopylae/stills'
const BUDGET = 8 * 1024 * 1024

const scene = JSON.parse(readFileSync(SCENE, 'utf8'))
mkdirSync(OUT, { recursive: true })
const LIST = join(OUT, 'manifest.json')
const before = existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : { width: 0, height: 0, stages: {} }
const manifest = { width: before.width, height: before.height, stages: {} }
let total = 0, fresh = 0
/** the picture the page has already, if it still shows the step as it is */
const keepOld = (stage) => {
  const entry = before.stages[stage.stage]
  if (entry?.fingerprint !== stage.fingerprint) return false
  const files = [...Object.values(entry.avif), ...Object.values(entry.webp)].map((f) => join(OUT, f))
  if (!files.every((f) => existsSync(f))) return false
  manifest.stages[stage.stage] = entry
  for (const f of files) total += statSync(f).size
  return true
}
for (const stage of scene.stages) {
  const png = join(SRC, `${stage.id}.png`)
  // stills.py notes which step, as it then was, the picture shows
  const note = join(SRC, `${stage.id}.json`)
  const why = !existsSync(png) ? 'not rendered'
    : !existsSync(note) ? 'its render has no note of the scene it shows'
      : JSON.parse(readFileSync(note, 'utf8')).fingerprint !== stage.fingerprint ? 'its render is of an earlier scene' : null
  if (why) {
    console.warn(`  ${stage.id}: ${why}; ${keepOld(stage) ? 'the page keeps the picture it has' : 'the page goes without'}`)
    continue
  }
  fresh++
  const meta = await sharp(png).metadata()
  manifest.width = meta.width
  manifest.height = meta.height
  const entry = { fingerprint: stage.fingerprint, avif: {}, webp: {} }
  for (const w of [meta.width, Math.round(meta.width / 2)]) {
    const avif = `${stage.id}-${w}.avif`
    await sharp(png).resize({ width: w }).toColourspace('srgb').avif({ quality: 64, effort: 6, chromaSubsampling: '4:2:0' }).toFile(join(OUT, avif))
    entry.avif[w] = avif
    total += statSync(join(OUT, avif)).size
  }
  const w = Math.round(meta.width / 2)
  const webp = `${stage.id}-${w}.webp`
  await sharp(png).resize({ width: w }).toColourspace('srgb').webp({ quality: 82 }).toFile(join(OUT, webp))
  entry.webp[w] = webp
  total += statSync(join(OUT, webp)).size
  manifest.stages[stage.stage] = entry
  console.log(`  ${stage.id}`)
}
if (!Object.keys(manifest.stages).length) {
  console.error('no still fits the scene as it is; nothing was changed')
  process.exit(1)
}
// drop encodings of steps that were renamed or removed
const keep = new Set(Object.values(manifest.stages).flatMap((e) => [...Object.values(e.avif), ...Object.values(e.webp)]))
for (const f of readdirSync(OUT)) if (/\.(avif|webp)$/.test(f) && !keep.has(f)) unlinkSync(join(OUT, f))
writeFileSync(LIST, JSON.stringify(manifest, null, 1) + '\n')
console.log(`stills: ${fresh} encoded, ${Object.keys(manifest.stages).length} of ${scene.stages.length} steps have one, ${(total / 1024 / 1024).toFixed(1)} MB`)
if (total > BUDGET) {
  console.error(`stills exceed their ${BUDGET / 1024 / 1024} MB budget`)
  process.exit(1)
}
