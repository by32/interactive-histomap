import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// MapLibre v6 spawns its worker as a sibling ES module resolved at runtime
// (new URL('./maplibre-gl-worker.mjs', import.meta.url)), which bundlers
// cannot see statically — without help the built site serves index.html for
// the worker request and every GeoJSON source hangs forever. Ship the two
// self-contained dist files at a stable path; MapView points setWorkerUrl
// at them.
const WORKER_FILES = ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']
const workerDir = () => path.resolve(import.meta.dirname, 'node_modules/maplibre-gl/dist')

function maplibreWorkerAssets(): Plugin {
  return {
    name: 'maplibre-worker-assets',
    buildStart() {
      for (const file of WORKER_FILES) {
        this.emitFile({
          type: 'asset',
          fileName: `maplibre-worker/${file}`,
          source: fs.readFileSync(path.join(workerDir(), file)),
        })
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = WORKER_FILES.find((f) =>
          req.url?.split('?')[0].endsWith(`/maplibre-worker/${f}`),
        )
        if (!match) return next()
        res.setHeader('Content-Type', 'text/javascript')
        fs.createReadStream(path.join(workerDir(), match)).pipe(res)
      })
    },
  }
}

/** changes whenever anything in public/data does */
function dataVersion(): string {
  const root = path.resolve(import.meta.dirname, 'public/data')
  const hash = createHash('sha256')
  for (const file of fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).sort()) {
    const full = path.join(root, file)
    if (fs.statSync(full).isFile()) hash.update(file).update(fs.readFileSync(full))
  }
  return hash.digest('hex').slice(0, 10)
}

// src/thermopylae/asset.ts: each model and texture's address carries a mark of its contents
function assetMarks(): Record<string, string> {
  const root = path.resolve(import.meta.dirname, 'public/thermopylae')
  const files = ['models', 'scenery'].flatMap((dir) => fs.readdirSync(path.join(root, dir)).map((name) => `${dir}/${name}`))
  return Object.fromEntries(files.map((f) => [f, createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 10)]))
}

// https://vite.dev/config/
export default defineConfig({
  base: '/interactive-histomap/',
  plugins: [react(), maplibreWorkerAssets()],
  define: { __DATA_VERSION__: JSON.stringify(dataVersion()), __ASSET_MARKS__: JSON.stringify(assetMarks()) },
  build: {
    // MapLibre is ~1 MB minified and needed on first paint; splitting it buys nothing
    chunkSizeWarningLimit: 1400,
    // two pages: the histomap, and the Thermopylae 3D walkthrough (three.js, no React)
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'index.html'),
        thermopylae: path.resolve(import.meta.dirname, 'thermopylae.html'),
      },
    },
  },
})
