# The Interactive Histomap

**Live: https://by32.github.io/interactive-histomap/**

A modern, accurate, interactive, map-based homage to John B. Sparks' 1931 **Histomap**
("Four Thousand Years of World History — Relative Power of Contemporary States, Nations and
Empires", Rand McNally) — the five-foot chart whose colored bands traced civilizations from
2000 BC to the 1930s.

This version keeps the ribbon and adds the map:

- **A world map** (MapLibre GL) that changes on **508 recorded dates from 3400 BC to 2024**, with
  four prehistoric maps back to 10,000 BC. It fills the window and opens at 1700. There is no
  tile server, API key or external request.
- **A histomap as its timeline**, running under the map, where each band's height is that state's
  **share of all land held by states**. Sparks sized his bands by an undefined feeling of "relative
  power"; these are measured. Drag it to move through time; scroll, pinch or press +/− to zoom from
  twelve millennia down to single years. Recent centuries, where far more is recorded, are drawn
  wider; a linear scale is one click away.
- **Two sources, cross-checked.** State areas from [Cliopatria](https://zenodo.org/records/24518977)
  are compared with [historical-basemaps](https://github.com/aourednik/historical-basemaps) at 48
  shared dates. *Hatch where sources differ* marks the bands where they are more than 25% apart, and
  the details panel shows both figures.
- **Honest uncertainty.** Edges blur where the record has a gap of more than 50 years, pre-modern
  borders are dashed, and peoples and cultures are on the map but not counted as states. The
  checks, corrections and known errors are in the in-app *About* panel and [ERRATA.md](ERRATA.md).
- **Search** every one of the 1,551 states in the source, plus peoples and cultures. Type a year
  ("480 BC") to go there. Share any moment by its URL (`#y=1279&s=mongol-empire`).
- **Play** through history at four speeds, each map staying up from half a second to four seconds,
  **focus** on one state to see its footprint through time, and export the whole timeline as a
  printable **poster**.
- **136 events** under the timeline, each at its own year and named beside the year on the map; 41
  are battles, which also appear on the map. About 100 **historical cities**, each under the name
  an atlas of that year would give it, or its modern name where no older one is known.

## The Thermopylae walkthrough

**Live: https://by32.github.io/interactive-histomap/thermopylae.html**

The Thermopylae battle marker (480 BC) opens a second page: a narrated, browser-native 3D
walkthrough of the pass, built with three.js. Eleven steps carry the camera from Xerxes'
camp at Trachis to the last stand on Kolonos hill — the three gates, the Phocian wall, the
hot springs, the night march of the Immortals along the Anopaea path (torches and all), the
Phocians surprised at dawn, the dismissal of the allies. Armies are drawn as instanced
figures, one per five soldiers, that redeploy between steps; the camera is free to orbit at
any time (`reset view` returns it). `#s=7` deep-links to a step. A **480 BC / today** switch
swaps the gulf for the silted plain as it is now — coast 3–5 km further north, the
Spercheios, the old national road and the A1, the 1955 Leonidas monument — and dashes the
other era's shoreline across each view so the two can be reconciled (`#t=today`).

The terrain is a schematic heightfield generated in the browser from the ancient
descriptions (Herodotus 7.176, 7.198–200, 7.216), not survey data. The shoreline follows the
geological reconstruction of Kraft, Rapp, Szemler, Tziavos & Kase (*Journal of Field
Archaeology* 14, 1987): in 480 BC the Malian Gulf lapped within tens of metres of the cliffs;
the wide plain there today is river silt. West of the pass, by the Persian camp, the bays are our
own. The course of the Anopaea is debated; army sizes
are Herodotus' where the narration says so and modern estimates otherwise. All of it is
stated in the page's legend. Source lives in `src/thermopylae/` (`terrain.ts` is the
heightfield, `script.ts` the steps and narration, `units.ts` the armies).

**Watch the whole battle** opens a 226-second film in seventeen chapters. It covers the two
camps, the first two days of assaults, the night march, the allies' withdrawal, the final advance, Leonidas's
death, the retreat to Kolonos, the missile volleys and the Persian victory. Directed shots,
articulated combat, marching, falling defenders and changing light share one seekable clock.
Play/pause, scrub, replay, select 0.5–2× speed or drag the scene to pause and explore;
**Follow camera** rejoins the directed view. Arrow keys seek five seconds, Home/End seek
the endpoints, Space plays/pauses and Escape returns to the walkthrough. Shared links
such as `thermopylae.html#s=10&film=198` open paused at that moment. Reduced-motion settings
start with a stationary overview and free camera. The contemporary terrain remains
available in the walkthrough and its previous setting is restored when leaving the film.

A device that cannot keep up gives up sharpness first, then grass and fine ground detail, a
step at a time (`pace.ts`); browsers without a graphics card start that way. Add `q=full` to
the link's hash to hold the whole picture however slow it is.

The film compresses historical time; troop routes and choreography are schematic, not
exact reconstructions of individual movements. Each caption links to its passage in Herodotus;
there is no recorded voice track. `film.ts` holds the authored tracks, `timeline.ts` the
shared seekable clock. `npm run test:film` checks time controls, deterministic rewinding,
troop grounding and returning to the walkthrough, without starting a browser.

### Blender pipeline

The soldiers are modelled in Blender, and the same scene can be rendered in Cycles. The
page stays the single source of truth: `npm run export:scene` runs the page's own modules in
Node (terrain, scenery builders, army layouts, the film clock, camera and lighting) and writes
the scene as data to `.cache/thermopylae/scene/`. The Python side in `scripts/blender/` only
builds from that data; it never re-implements terrain or troop logic.

```sh
npm run setup:blender      # one-time: a venv with the pinned bpy wheel (Blender 4.5 LTS as a Python module)
npm run blender:selftest   # Cycles + OpenImageDenoise, the glTF exporter, camera alignment with three.js
npm run build:models       # re-model the soldiers -> public/thermopylae/models/soldiers.glb
node scripts/thermopylae/blender.mjs scenery   # rebuild the scanned ground, plants and rocks -> public/thermopylae/scenery/
node scripts/thermopylae/blender.mjs gear      # re-model the tents, wagons, animals and boats -> public/thermopylae/scenery/gear.glb
```

The ground, trees, shrubs, grass and boulders come from CC0 scans by Poly Haven, reduced to a
2 MB set the page and the renders share (`public/thermopylae/scenery/SOURCES.md`).

Every soldier is built on a real body: Blender Studio's realistic male base mesh (CC0, from the
[Human Base Meshes](https://www.blender.org/download/demo/asset-bundles/) bundle, downloaded into
`.cache/assets/` and checked by SHA-256; see `public/thermopylae/models/SOURCES.md`).
`scripts/blender/common/body.py` poses it in numpy, with the right hand on the spear and the left
forearm across the body behind the shield. `common/dress.py` cuts clothing and armour from the
body's own surface, so sleeves, greaves and trousers move with the limbs beneath them, removes
the skin they cover, and ray-casts ambient occlusion into the vertex colours.
`scripts/blender/models.py` dresses a hoplite, a Persian spearman and an Immortal for every
formation at two levels of detail (at most 2,400 and 500 triangles). Dress is naturalistic and
varies from man to man; a formation shows in one muted accent (the shield's blazon, the tiara,
the robe's borders), which the legend uses as its key. The Persian and Median levies wear
tunics of many colours (Herodotus 7.61-62), over trousers whose colours are our own choice: the
models mark dyed cloth with a negative `metal`, and the page and Blender pick each man's dye the
same way. The models carry the page's vertex rig
(`src/thermopylae/soldier.ts`): `gait` groups for legs, arms, shield, spear and sword, a
`metal` and a `weight` value per vertex (soft shoulders and hips), and the body's joints, which
replace the rig's pivots when the models load. The primitive figures remain as a fallback until
then.
`npm run test:film` checks the models' attributes, triangle budgets and that the armies still
sample the film with them. Set `$BLENDER` to a Blender binary (for example a GPU machine's
install) to run the same scripts under full Blender instead of the Python module.

**The camps.** `scripts/blender/gear/` models what the armies brought with them, one file to a
trade: tents and the king's pavilion (`cloth.py`), wagons and carts, animals, boats, and stores.
Each is a few hundred to a few thousand triangles, coloured by vertex, with a plain version for
far off. `src/thermopylae/support.ts` lays them out: both camps, the picket lines, the villages, the
galley that waited to carry news to the fleet (Herodotus 8.21) and the seat the king watched from
(7.212). The plans of the camps, the soldiers' tents and the places of the galley and the throne are
guesses, and the page says so. Men, trees and grass keep out of
their way, and each step or chapter names the sets it shows. `gear.ts` draws them on the page and
the exporter hands the same list to Blender.

```sh
npm run bake:terrain       # terrain colour + ambient occlusion -> public/thermopylae/terrain/ (about 4 min on 4 cores)
npm run render:stills      # Cycles stills of every step -> .cache/thermopylae/stills/ (-- --only wall for one)
npm run encode:stills      # AVIF + WebP for the page -> public/thermopylae/stills/ (a step not rendered anew keeps the picture it has, if that still fits)
```

**Baked terrain.** `bake.py` bakes the live terrain's colours, multiplied by ambient
occlusion with the trees, shrubs and boulders as occluders, into a 4096 px texture for 480 BC and for today (a 2048 px version for small or
low-memory devices). Its UVs follow the terrain grid, so about 40% of the texels cover the
coastal strip. The page drapes it over the terrain only while the terrain fingerprint recorded
in `manifest.json` still matches `terrain.ts`; otherwise it keeps the vertex colours.

**Cinematic stills.** `stills.py` renders each walkthrough step in Cycles from the page's own
camera, field of view and step armies. The soldiers are posed by a numpy port of the page's
vertex rig, so every figure stands, walks or fights as it does live. Cycles renders plain linear
light with the page's own sun, sky, ground, plants and sea; `common/finish.py` then adds the
page's haze, dust, smoke, flames, bloom, tone curve and grade to each picture. When a step settles and the camera has not been
touched, the still fades in over the live view (**Cinematic** chip, `C` key, `#c=0` to turn it
off); any drag or scroll returns to the live scene. A still is shown only while it lines up:
its step fingerprint (camera, formations, the camps, terrain, field of view, the moment it shows, the dyes
and the look) must match, the camera must be at the step's viewpoint, and the window may be no
wider than the render (1920×810, 2.37:1). Marching columns hold at the moment the still was taken.

**After changing the look**, raise `LOOK` in `src/thermopylae/fingerprint.ts` by one, then render
both the stills and the film again. That means any change to models, materials, light or effects,
on the page or only in `scripts/blender/`. It is the one part of the fingerprints that must be
changed by hand: without it, old pictures still count as current and are shown over the new scene.

**The rendered film.** `.github/workflows/render-film.yml` renders the page's 226-second
battle film in Cycles on a farm of GitHub-hosted runners. It is manually dispatched from the
Actions tab. The 5,424 frames are split into 40 ranges, rendered 20 at a time (an
estimated 40 to 80 seconds a frame on a 4-core runner, night scenes the slowest,
with a lighter path budget than the stills; about five hours for the whole film), then stitched into MP4 and WebM with a poster and chapter track, published as the
`thermopylae-film` release and deployed with the site (a cut with `frames` set is never
published; `publish-film.yml` publishes a finished run's film later). The Pages deploy downloads
that release into the site, and the film controls then offer a **Cycles render** button, as long as
the film's fingerprint (its keys, chapters, formations, camera path, field of view, light keys, terrain, the dyes
and the look) still matches the page. Try a short cut first (frames `2256-2495`, the
night march, with 4 shards). On a machine with a GPU the same frames render locally:

```sh
npm run export:scene -- --film 0-5423
node scripts/thermopylae/blender.mjs film --start 0 --end 5423 --device OPTIX   # or CUDA, HIP, METAL
node scripts/thermopylae/stitch.mjs    # needs ffmpeg
```

To render at a height other than 720, add the same `--height` to both the export and the `film`
command, and the matching `--width` to `film`: far torches are thinned to suit the height, and
`film` stops if the two differ. Frames rendered on several machines go into one folder, along with the
`render.json` that `film` writes beside them: `stitch.mjs` reads there which battle they show.

## Development

```sh
npm ci
npm run dev        # dev server
npm run build      # typecheck + production build to dist/
npm run test:film  # data, ribbon and film checks, no browser needed
npm run test       # Playwright smoke tests (builds are served via `vite preview`)
```

Node 22 (`.nvmrc`). The MapLibre worker files are served by a small plugin in
`vite.config.ts` — see the comment there before touching MapLibre versions. The site is a
two-page Vite build: `index.html` (the histomap) and `thermopylae.html` (the walkthrough).

## Data

`public/data/` is generated and committed (about 6.3 MB, fetched as needed): the ribbon's areas (`timeline.json`), every
state and people (`entities.json`, `polities.json`), state borders in ten files by era
(`states/`), 52 maps of peoples (`peoples/`), the coast and lakes at two levels of detail (`land.json`,
`land-fine.json`), rivers (`rivers.json`), and the two sources' figures side by side (`disputes.json`).

To regenerate it:

```sh
scripts/fetch-sources.sh .cache/sources     # the three sources, pinned and checked; prints the next command
npm run build:data -- --src .cache/sources/historical-basemaps/geojson --clio .cache/sources/cliopatria.geojson --ne .cache/sources/natural-earth
node --experimental-strip-types scripts/errata.mjs    # rewrite the tables in ERRATA.md
npm run build:shades                        # give new or moved states a shade unlike their neighbours'
npm run test:film                           # includes tests/data.unit.ts
```

The pipeline (`scripts/build-data.mjs`, a few minutes):

1. corrects documented errors in both sources of borders (`scripts/corrections.json`, each with its reason and
   source) and gives land claimed twice to the smaller state,
2. groups Cliopatria's 1,551 states into 502 (`scripts/cliopatria.json`), named and put in 21 families
   by `scripts/curation.json` (their colours are in `src/lib/colour.ts`, and each state's shade comes
   from `npm run build:shades`),
3. resolves historical-basemaps' labels, separating states from peoples and cultures,
4. compares both sources' areas at the 48 dates they share. A large conflict must be explained by the
   data or by a written ruling (`scripts/rulings.json`),
5. writes borders once each, in files by era, with every shape tagged with the years it held, and
   marks which stretches are shore, where the coastline takes over as the border,
6. makes the coast, lakes and rivers from Natural Earth. Which lakes and rivers, and in which years, is
   decided in `scripts/lakes.json` and `scripts/rivers.json`, each exception with its reason and source,
7. fails if a name on a BC map falls outside its accepted dates (`scripts/early-names.json`), a large
   state is uncurated, a band vanishes without a reason (`scripts/gaps.json`), a
   conflict has no ruling, or the files exceed their size budget.

Accuracy methodology, the QA checklist, and every known limitation are logged in
[ERRATA.md](ERRATA.md).

## Deploying

GitHub Pages via Actions — see [docs/DEPLOY.md](docs/DEPLOY.md) (one-time setup: repo
Settings → Pages → Source: *GitHub Actions*).

## License & attribution

- States: [Cliopatria v0.2.2](https://zenodo.org/records/24518977), Seshat: Global History Databank,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Described in Bennett et al.,
  [*Scientific Data* 12:247 (2025)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11822181/). We
  corrected and regrouped it, and rounded its outlines to about 1 km; see [ERRATA.md](ERRATA.md).
- Coastline, lakes and rivers: made with [Natural Earth](https://www.naturalearthdata.com) v5.1.2, public
  domain.
- Peoples and cultures, and the second opinion on areas:
  [historical-basemaps](https://github.com/aourednik/historical-basemaps) by **André Ourednik**,
  GPL-3.0.
- This project (code, curation tables, generated data): **GPL-3.0** — see [LICENSE](LICENSE).
- Inspired by *The Histomap*, John B. Sparks, Rand McNally, 1931.


### Thermopylae visual reconstruction

The Thermopylae page opens on the complete three-day battle in seventeen shots. Chapter cuts compress elapsed historical time while each close tracking shot keeps the troops moving at walking speed. The original eleven-step walkthrough and ancient/modern coast comparison remain available.

The landscape uses world-space limestone detail, water with integrated, filtered shoreline foam, multisampled scene edges, soft shadows, a sky with atmospheric sunlight, and night-time torch lighting. Near the camera, detailed Greek and Persian models replace distant figures; the colour and shadow rigs animate legs, thrusting spears, drawn swords, surrender and falling figures. Final-stand groups face outwards, with opposing Persian formations on either side. Losses are illustrative, not numerical casualty estimates. On devices without WebGL, an animated shaded-relief atlas preserves the story, playback controls and evidence gallery.

The **Art & evidence** gallery contains institution-supplied photographs of an early-fifth-century Corinthian helmet, an Attic Greek/Persian combat vase (ca. 480–470 BC), and the Susa archer frieze (522–486 BC). Museum records, original image URLs and reuse details are in `public/art/thermopylae/sources.json`. Met images are CC0; the Susa photograph is public domain. The objects inform the visual reconstruction and are not claimed as finds from Thermopylae. Formation colours, figure scale and the schematic geography are explained on the page.
