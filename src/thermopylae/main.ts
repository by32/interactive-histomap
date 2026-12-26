import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { flowingWater, nightSky, focusLight, naturalHaze } from './atmosphere'
import { CLOUD_DRIFT } from './clouds'
import { smallDevice } from './device'
import { Effects } from './effects'
import { GRADE } from './grade'
import { frugalGround, loadGround } from './ground'
import { Pace } from './pace'
import { Scenery } from './scenery'
import { buildHearths, buildWall, campFires } from './props'
import { Gear } from './gear'
import { setsAt, setsOfStep } from './support'
import { BattleEffects } from './battle'
import { arrowTime } from './arrow-time'
import { AtlasRenderer } from './atlas-renderer'
import { setupEvidence } from './evidence'
import './style.css'
import { heightAt, modernHeightAt } from './terrain'
import { GROUPS, STAGES, MOST_TILT, LABELS, FIGURE_SCALE, CAMERA_FOV, STILL_SECONDS, type Stage } from './script'
import { loadSoldierModels } from './models'
import { accentColour, useRig } from './soldier'
import { asset } from './asset'
import { applyBakedTerrain } from './baked'
import { castMountainShade } from './mountain-shade'
import { Cinematic } from './cinematic'
import { setupRenderedFilm } from './rendered-film'
import { Armies } from './units'
import { FILM_CHAPTERS, UNIT_KEYS } from './film'
import { FilmCamera } from './film-camera'
import { FilmClock, FILM_DURATION, clampTime } from './timeline'
import {
  buildTerrain,
  buildCountry,
  buildModernFeatures,
  buildModernCoastGhost,
  buildSky,
  buildPath,
  PATH_OPACITY,
  buildSprings,
  LIGHTS, cloudLight,
  lerpPreset,
  filmLight,
  clonePreset,
  type LightPreset,
} from './scene'

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!

/* ---------- renderer & scene ---------- */
naturalHaze()
const canvas = $<HTMLCanvasElement>('#scene')
let gpu: THREE.WebGLRenderer | null = null
try { gpu = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }) } catch { /* The relief atlas keeps the story usable on devices without WebGL. */ }
const renderer = gpu ?? new AtlasRenderer(canvas)
const SHARPNESS = Math.min(window.devicePixelRatio, window.innerWidth < 760 ? 1.35 : 1.75)
renderer.setPixelRatio(SHARPNESS)
renderer.outputColorSpace = THREE.SRGBColorSpace
// the film's own response (Blender's AgX), so the page and the render agree
renderer.toneMapping = THREE.AgXToneMapping
renderer.toneMappingExposure = 1.3

const scene = new THREE.Scene()
scene.fog = new THREE.Fog(0xcdd9e4, 1800, 10500)

const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 2, 50000)
let composer: EffectComposer | null = null
if (gpu) {
  gpu.shadowMap.enabled = true
  gpu.shadowMap.type = THREE.PCFSoftShadowMap
  // The composer renders offscreen, so renderer antialias alone cannot smooth
  // the sea/terrain intersection. Multisample the actual scene target.
  const target = new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:Math.min(4,gpu.capabilities.maxSamples)})
  composer = new EffectComposer(gpu,target)
  composer.addPass(new RenderPass(scene,camera))
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1,1),.19,.5,1.05))
  composer.addPass(new OutputPass())
  composer.addPass(new ShaderPass(GRADE))
}
setupEvidence()

const controls = new OrbitControls(camera, canvas)
controls.enabled = Boolean(gpu)
controls.enableDamping = true
controls.dampingFactor = 0.08
controls.minDistance = 12
controls.maxDistance = 9000
controls.maxPolarAngle = MOST_TILT
controls.screenSpacePanning = false

const sun = new THREE.DirectionalLight(0xffffff, 2.4)
// a cool fill from over the gulf so north-facing cliffs are not pitch black
const fill = new THREE.DirectionalLight(0xcfdcec, 0.55)
fill.position.set(-1500, 3000, -6000)
const hemi = new THREE.HemisphereLight(0xbcd6ee, 0x6b6046, 0.75)
const ambient = new THREE.AmbientLight(0xffffff, 0.3)
const WHITE = new THREE.Color(0xffffff)
sun.castShadow = true
const small = smallDevice()
const SHADOW_TEXELS = small || !gpu || gpu.capabilities.maxTextureSize < 8192 ? 2048 : 4096
sun.shadow.mapSize.setScalar(SHADOW_TEXELS)
sun.shadow.radius = 2
scene.add(sun, sun.target, fill, hemi, ambient)

const sky = buildSky()
scene.add(sky.mesh)
const terrainAncient = buildTerrain(false)
terrainAncient.add(buildCountry(false))
scene.add(terrainAncient)
/** drape the Blender-baked texture over a terrain mesh when one matches it */
function bakeTerrain(mesh: THREE.Mesh, isModern: boolean) {
  if (!gpu) return
  applyBakedTerrain(mesh, isModern, gpu)
    .then((ok) => { if (ok) document.body.dataset[isModern ? 'terrainToday' : 'terrain'] = 'baked' })
    .catch((err) => console.warn('baked terrain unavailable', err))
}
document.body.dataset.terrain = 'vertex'
bakeTerrain(terrainAncient, false)
const modernCoastGhost = buildModernCoastGhost()
scene.add(modernCoastGhost)
// today's ground is built the first time it is asked for
let terrainModern: THREE.Mesh | null = null
let modernFeatures: THREE.Group | null = null
let modern = false
/** the ground under the current topography */
let groundAt: (x: number, z: number) => number = heightAt
const water = flowingWater(sky.uniforms)
const stars = nightSky()
scene.add(water.mesh, stars.mesh)
scene.add(buildHearths())
const gear = new Gear()
scene.add(gear.root)
// scanned ground, trees, shrubs, stones and grass arrive after the first frame
const scenery = new Scenery()
scene.add(scenery.root)
document.body.dataset.scenery = 'loading'
let campsCome: Promise<void> = Promise.resolve()
if (gpu) {
  gear.oneByOne = !gpu.extensions.has('WEBGL_multi_draw')
  // the camps first: the film opens among their tents
  const camps = gear.load()
    // a dropped connection gets a second chance
    .catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => gear.load()))
  campsCome = camps.catch((err) => { console.warn('the camps are unavailable', err) })
  Promise.all([loadGround(Math.min(4, gpu.capabilities.getMaxAnisotropy())), scenery.load(small), camps])
    .then(() => { document.body.dataset.scenery = 'ready' })
    .catch((err) => {
      console.warn('scanned scenery unavailable', err)
      document.body.dataset.scenery = 'failed'
    })
}
scene.add(buildWall())
scene.add(buildSprings())
const path = buildPath()
scene.add(path)
const armies = new Armies()
scene.add(armies.root)
// Blender-modelled soldiers replace the primitive figures once they arrive
// Cycles stills of each step, crossfaded in once the live view settles on them
const cinematic = new Cinematic($<HTMLPictureElement>('#still'))
cinematic.enabled = new URLSearchParams(location.hash.slice(1)).get('c') !== '0'
// No one sees the primitive figures unless the models fail to load
document.body.dataset.soldiers = 'loading'
armies.root.visible = false
const fetchSoldiers = () => loadSoldierModels(asset('models/soldiers.glb'))
const menCome = fetchSoldiers()
  // a dropped connection gets a second chance
  .catch(() => new Promise((r) => setTimeout(r, 1500)).then(fetchSoldiers))
  .then(({ models, rig }) => {
    useRig(rig)
    armies.useModels(models)
    document.body.dataset.soldiers = 'blender'
  })
  .catch((err) => {
    console.warn('soldier models unavailable, showing primitive figures', err)
    document.body.dataset.soldiers = 'failed'
  })
  .finally(() => { armies.root.visible = true })
/** the film waits at its first moment until the men and their tents are there, though never longer than this, s */
const LONGEST_WAIT = 8
// (the relief atlas draws the men as marks, and needs neither)
let castReady = !gpu
Promise.race([Promise.all([menCome, campsCome]), new Promise((r) => setTimeout(r, LONGEST_WAIT * 1000))]).then(() => { castReady = true })
const battleEffects = new BattleEffects()
scene.add(battleEffects.root)
const effects = new Effects(armies, campFires())
scene.add(effects.root)
const film = new FilmClock()
let filmActive = false
let followCamera = true
let previousTopography = false
let filmChapter = -1
let renderedFilmTime = -1
let hashSecond = -1
let filmPrepared = false
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

/* ---------- lighting transitions ---------- */
let lightFrom: LightPreset = clonePreset(LIGHTS.day)
let lightTo: LightPreset = LIGHTS.day
let lightK = 1
const lightNow: LightPreset = clonePreset(LIGHTS.day)
const LIGHT_S = 2.4

function applyLight(p: LightPreset) {
  sun.position.copy(p.sunDir).multiplyScalar(5000)
  stars.material.opacity = p.fires * .8
  const night = THREE.MathUtils.smoothstep(p.fires, .5, 1)
  // the sky's reflected light scales with the sun: it is a day sky, and must not light the night
  scene.environmentIntensity = .4 * Math.min(1, p.sunIntensity / 3.1) * (1 - .75 * night)
  sun.color.copy(p.sunColor)
  sun.intensity = p.sunIntensity
  // What fills the shade is measured against the film, where the sky alone does it: any more and
  // shadows wash out. Under the moon there is less still, and torches are what lights the night.
  const dark = 1 - .5 * night
  fill.intensity = 0.09 * p.sunIntensity * dark
  hemi.color.copy(p.hemiSky)
  hemi.groundColor.copy(p.hemiGround)
  hemi.intensity = .7 * p.hemiIntensity * dark
  ambient.color.copy(p.hemiSky).lerp(WHITE, .5)
  ambient.intensity = 0.05 * p.sunIntensity * dark
  castMountainShade(p.sunDir, lightK >= 1)
  sky.uniforms.top.value.copy(p.skyTop)
  sky.uniforms.bottom.value.copy(p.skyBottom)
  sky.uniforms.fog.value.copy(p.fog)
  sky.uniforms.sun.value.copy(p.sunDir)
  sky.uniforms.glow.value = 1 - p.fires * .94
  sky.uniforms.lit.value.copy(p.sunColor).multiplyScalar(cloudLight(p))
  const fog = scene.fog as THREE.Fog
  fog.color.copy(p.fog)
  fog.near = p.fogNear
  fog.far = p.fogFar
}

/* ---------- camera tour ---------- */
const camFrom = { pos: new THREE.Vector3(), target: new THREE.Vector3() }
const camTo = { pos: new THREE.Vector3(), target: new THREE.Vector3() }
let camK = 1
const CAM_S = 3.2
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

const resolve = ([x, z, up]: [number, number, number], out: THREE.Vector3) =>
  out.set(x, heightAt(x, z) + up, z)

function flyTo(stage: Stage) {
  camFrom.pos.copy(camera.position)
  camFrom.target.copy(controls.target)
  resolve(stage.camera.pos, camTo.pos)
  resolve(stage.camera.target, camTo.target)
  camK = 0
}

// any pointer interaction hands the camera back to the viewer
canvas.addEventListener('pointerdown', () => {
  camK = 1
  leaveStill()
  exploreFilm()
})
canvas.addEventListener('wheel', () => {
  camK = 1
  leaveStill()
  exploreFilm()
}, { passive: true })
/** the viewer moved the camera: back to the live view, and let columns march on */
function leaveStill() {
  cinematic.interrupt()
  armies.holdAt(null)
}
/** (re)enter the current step's still: columns hold at the moment it was rendered */
function arriveStill(stage: Stage) {
  const hasStill = cinematic.arrive(stage)
  armies.holdAt(hasStill && cinematic.enabled ? STILL_SECONDS : null)
}

/* ---------- labels ---------- */
const labelLayer = $('#labels')
const labelEls = LABELS.map((l) => {
  const el = document.createElement('div')
  el.className = 'label' + (l.minor ? ' minor' : '')
  el.textContent = l.text
  labelLayer.appendChild(el)
  const ground = l.mode === 'modern' ? modernHeightAt : heightAt
  return { el, minor: l.minor ?? false, set: l.set, size: null as [number, number] | null, mode: l.mode, pos: new THREE.Vector3(l.x, ground(l.x, l.z) + (l.up ?? 6), l.z) }
})
// the places the story turns on get their names first; a lesser one gives way
labelEls.sort((a, b) => Number(a.minor) - Number(b.minor))
const labelKeepOut = ['.topbar h1', '.topbar .back', '.topbar .tools'].map((s) => $(s))
const storyBoxes = ['#panel', '#cinema'].map((s) => $(s))
let labelsOn = true

const projected = new THREE.Vector3()
const march = new THREE.Vector3()
function occluded(p: THREE.Vector3): boolean {
  // march from the camera toward the label; hidden if the ground is above the ray
  const steps = 28
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    march.lerpVectors(camera.position, p, t)
    if (groundAt(march.x, march.z) > march.y + 4) return true
  }
  return false
}

function updateLabels() {
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  // names already written, and the title and the buttons, keep their room
  const taken = labelKeepOut.map((el) => el.getBoundingClientRect()).filter((r) => r.width)
  const story = storyBoxes.map((el) => el.getBoundingClientRect()).filter((r) => r.width)
  for (const label of labelEls) {
    const { el, pos, mode } = label
    if (!labelsOn || (mode && mode !== (modern ? 'modern' : 'ancient')) || (label.set && !gear.shows(label.set))) {
      el.style.display = 'none'
      continue
    }
    projected.copy(pos).project(camera)
    const dist = camera.position.distanceTo(pos)
    const inFront = projected.z < 1 && projected.z > -1
    const onScreen = projected.x > -1.05 && projected.x < 1.05 && projected.y > -1.05 && projected.y < 1.05
    const show = inFront && onScreen && dist < 9000 && !occluded(pos)
    el.style.display = show ? 'block' : 'none'
    if (!show) continue
    const [wide, high] = (label.size ??= [el.offsetWidth, el.offsetHeight])
    const x = ((projected.x + 1) / 2) * w, y = ((1 - projected.y) / 2) * h
    const box = new DOMRect(x - wide / 2 - 4, y - high, wide + 8, high)
    const crowded = box.left < 0 || box.top < 0 || box.right > w || box.bottom > h
      || taken.some((r) => box.left < r.right && box.right > r.left && box.top < r.bottom && box.bottom > r.top)
      // the story's box is mostly empty at its right: a name may overhang it, not stand in it
      || story.some((r) => x > r.left - 10 && x < r.right + 10 && box.bottom > r.top && box.top < r.bottom)
    if (crowded) {
      el.style.display = 'none'
      continue
    }
    taken.push(box)
    el.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`
    el.style.opacity = String(Math.max(0.35, 1 - dist / 12000))
  }
}

/* ---------- stage UI ---------- */
let current = -1
let autoplay = false
let autoTimer = 0
const AUTO_S = 16

const kickerEl = $('#kicker')
const titleEl = $('#stage-title')
const textEl = $('#stage-text')
const counterEl = $('#counter')
const dotsEl = $('#dots')
const prevBtn = $<HTMLButtonElement>('#prev')
const nextBtn = $<HTMLButtonElement>('#next')
const autoBtn = $<HTMLButtonElement>('#auto')

STAGES.forEach((s, i) => {
  const b = document.createElement('button')
  b.className = 'dot'
  b.title = s.title
  b.setAttribute('aria-label', `Step ${i + 1}: ${s.title}`)
  b.addEventListener('click', () => go(i))
  dotsEl.appendChild(b)
})

function go(i: number, fly = true) {
  const idx = Number.isFinite(i) ? Math.max(0, Math.min(STAGES.length - 1, Math.floor(i))) : 0
  if (idx === current) return
  current = idx
  const stage = STAGES[idx]
  kickerEl.textContent = stage.kicker
  titleEl.textContent = stage.title
  textEl.innerHTML = stage.text
  counterEl.textContent = `${String(idx + 1).padStart(2, '0')} / ${STAGES.length}`
  Array.from(dotsEl.children).forEach((d, k) => d.classList.toggle('on', k === idx))
  prevBtn.disabled = idx === 0
  nextBtn.disabled = idx === STAGES.length - 1
  armies.setStage(stage.units, false, stage.moment ?? null)
  gear.show(setsOfStep(stage.id))
  arriveStill(stage)
  lightFrom = clonePreset(lightNow)
  lightTo = LIGHTS[stage.light]
  lightK = 0
  const pm = path.material as THREE.MeshStandardMaterial
  // the step about the path shows it plainly; elsewhere it is a faint worn track
  pm.emissiveIntensity = stage.path ? 0.6 : 0
  pm.opacity = stage.path ? 0.9 : PATH_OPACITY
  if (fly) flyTo(stage)
  autoTimer = 0
  document.body.dataset.stage = stage.id
  const params = new URLSearchParams(location.hash.slice(1))
  params.set('s', String(idx + 1))
  history.replaceState(null, '', `#${params.toString()}`)
}

prevBtn.addEventListener('click', () => go(current - 1))
nextBtn.addEventListener('click', () => go(current + 1))
function setAutoplay(on: boolean) {
  autoplay = on
  autoBtn.classList.toggle('on', on)
  autoBtn.setAttribute('aria-pressed', String(on))
  autoTimer = 0
}
autoBtn.addEventListener('click', () => setAutoplay(!autoplay))
$('#refly').addEventListener('click', () => {
  if (!gpu) (renderer as AtlasRenderer).resetView()
  if (filmActive) {
    followCamera = true
    renderFilm(true)
  } else {
    flyTo(STAGES[current])
    // the columns may have marched on: re-form the step so the still lines up again
    armies.setStage(STAGES[current].units, false, STAGES[current].moment ?? null)
    arriveStill(STAGES[current])
  }
})
$('#cinematic-toggle').addEventListener('click', (e) => {
  cinematic.enabled = !cinematic.enabled
  ;(e.currentTarget as HTMLElement).classList.toggle('on', cinematic.enabled)
  if (!cinematic.enabled) armies.holdAt(null)
  const params = new URLSearchParams(location.hash.slice(1))
  if (cinematic.enabled) params.delete('c')
  else params.set('c', '0')
  history.replaceState(null, '', `#${params.toString()}`)
})
$('#cinematic-toggle').classList.toggle('on', cinematic.enabled)
/* ---------- topography: 480 BC or today ---------- */
function setModern(on: boolean) {
  if (on && !terrainModern) {
    terrainModern = buildTerrain(true)
    terrainModern.add(buildCountry(true))
    bakeTerrain(terrainModern, true)
    modernFeatures = buildModernFeatures()
    scene.add(terrainModern, modernFeatures)
  }
  modern = on
  armies.standOnToday(on)
  gear.standOnToday(on)
  groundAt = on ? modernHeightAt : heightAt
  terrainAncient.visible = !on
  modernCoastGhost.visible = !on && !filmActive
  water.modern.value = on ? 1 : 0
  if (terrainModern) terrainModern.visible = on
  if (modernFeatures) modernFeatures.visible = on
  $('#topo-ancient').classList.toggle('on', !on)
  $('#topo-modern').classList.toggle('on', on)
  document.body.dataset.topo = on ? 'today' : '480bc'
  const params = new URLSearchParams(location.hash.slice(1))
  if (on) params.set('t', 'today')
  else params.delete('t')
  history.replaceState(null, '', `#${params.toString()}`)
}
$('#topo-ancient').addEventListener('click', () => { if (filmActive) exitFilm(); setModern(false) })
$('#topo-modern').addEventListener('click', () => { if (filmActive) exitFilm(); setModern(true) })

$('#labels-toggle').addEventListener('click', (e) => {
  labelsOn = !labelsOn
  ;(e.currentTarget as HTMLElement).classList.toggle('on', labelsOn)
})
$('#legend-toggle').addEventListener('click', (e) => {
  const open = $('#legend').classList.toggle('open')
  ;(e.currentTarget as HTMLElement).classList.toggle('on', open)
  if (open) setMenu(false)
})
$('#legend-close').addEventListener('click', () => $('#legend-toggle').click())

/* ---------- options: everything beyond the story and playback ---------- */
const menu = $('#menu')
const menuToggle = $('#menu-toggle')
function setMenu(open: boolean) {
  menu.hidden = !open
  menuToggle.classList.toggle('on', open)
  menuToggle.setAttribute('aria-expanded', String(open))
}
menuToggle.addEventListener('click', () => setMenu(Boolean(menu.hidden)))
// actions close the menu; switches leave it open to try another
for (const el of menu.querySelectorAll('.menu-link')) el.addEventListener('click', () => setMenu(false))
document.addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !(e.target as HTMLElement).closest('#menu, #menu-toggle')) setMenu(false)
})

window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return
  if (e.key === 'Escape' && !menu.hidden) {
    setMenu(false)
    menuToggle.focus()
    return
  }
  // Escape must also work while the scrubber or speed selector has focus.
  if (filmActive && e.key === 'Escape') {
    e.preventDefault()
    exitFilm()
    return
  }
  if ((e.target as HTMLElement).closest('input, select, textarea, [contenteditable="true"]')) return
  if (filmActive) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      film.playing = false
      film.seek(film.time + (e.key === 'ArrowRight' ? 5 : -5))
      renderFilm(true)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      film.playing = false
      film.seek(e.key === 'Home' ? 0 : FILM_DURATION)
      renderFilm(true)
    } else if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') {
      e.preventDefault()
      toggleFilm()
    } else if (e.key === 'r') replayFilm()
    else if (e.key === 'l') $('#labels-toggle').click()
    else if (e.key === 't') {
      const nextModern = !modern
      exitFilm()
      setModern(nextModern)
    }
    return
  }
  if (e.key === 'ArrowRight' || e.key === 'PageDown') go(current + 1)
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(current - 1)
  else if (e.key === 'Home') go(0)
  else if (e.key === 'End') go(STAGES.length - 1)
  else if (e.key === 'r') $('#refly').click()
  else if (e.key === 'l') $('#labels-toggle').click()
  else if (e.key === 'c') $('#cinematic-toggle').click()
  else if (e.key === 't') setModern(!modern)
  else if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') {
    e.preventDefault()
    setAutoplay(!autoplay)
  }
})

// editing #s=… in the address bar jumps to that step
window.addEventListener('hashchange', () => {
  const params = new URLSearchParams(location.hash.slice(1))
  if (params.has('film')) {
    enterFilm(Number(params.get('film')), false)
    return
  }
  if (filmActive) exitFilm()
  const n = Number(params.get('s'))
  if (Number.isFinite(n) && n >= 1) go(n - 1)
  setModern(params.get('t') === 'today')
})

/* ---------- complete battle: one clock drives every layer ---------- */
const filmPanel = $('#cinema')
const scrub = $<HTMLInputElement>('#film-scrub')
const playFilmBtn = $<HTMLButtonElement>('#film-play')
const filmCamera = new FilmCamera()
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2,'0')}`
scrub.max = String(FILM_DURATION)

function jumpToChapter(index: number) {
  const chapter = FILM_CHAPTERS[Math.max(0, Math.min(FILM_CHAPTERS.length - 1, index))]
  film.playing = false
  film.seek(chapter.time)
  followCamera = !reducedMotion.matches
  renderFilm(true)
}
const chapterAt = (time: number) => FILM_CHAPTERS.findLastIndex((chapter) => time >= chapter.time)
// back goes to the start of this chapter, or to the previous one when already there
$('#film-prev').addEventListener('click', () => {
  const index = chapterAt(film.time)
  jumpToChapter(film.time - FILM_CHAPTERS[index].time > 2 ? index : index - 1)
})
$('#film-next').addEventListener('click', () => jumpToChapter(chapterAt(film.time) + 1))

function updateFilmControls() {
  playFilmBtn.textContent = film.playing ? '❚❚' : film.time === FILM_DURATION ? '↺' : '▶'
  playFilmBtn.setAttribute('aria-label', film.playing ? 'Pause film' : film.time === FILM_DURATION ? 'Replay film from beginning' : 'Play film')
  playFilmBtn.setAttribute('aria-pressed', String(film.playing))
  const follow = $('#film-follow')
  follow.classList.toggle('on', followCamera)
  follow.setAttribute('aria-pressed', String(followCamera))
  document.body.dataset.playing = String(film.playing)
  if (film.playing && !castReady && film.time === 0) $('#film-time').textContent = 'Loading…'
}

function renderFilm(force = false) {
  if (!filmActive) return
  updateFilmControls()
  if (!force && renderedFilmTime === film.time) return
  renderedFilmTime = film.time
  armies.sampleFilm(film.time)
  filmLight(film.time, lightNow)
  applyLight(lightNow)
  if (followCamera) {
    filmCamera.sample(film.time, camera.position, controls.target)
    controls.update()
  }
  battleEffects.sample(film.time,true,camera.position)
  gear.show(setsAt(film.time))
  const chapterIndex = FILM_CHAPTERS.findLastIndex((chapter) => film.time >= chapter.time)
  const chapter = FILM_CHAPTERS[chapterIndex]
  if (filmChapter !== chapterIndex) {
    if (!reducedMotion.matches) {
      $('#film-narration').getAnimations().forEach(animation => animation.cancel())
      $('#film-narration').animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 650, easing: 'ease-out' })
      if (filmChapter >= 0 && followCamera) $('#shot-transition').animate([{ opacity: .96 }, { opacity: 0 }], { duration: 620, easing: 'ease-out' })
    }
    filmChapter = chapterIndex
    $('#film-number').textContent = `${String(chapterIndex+1).padStart(2, '0')} / ${FILM_CHAPTERS.length}`
    $('#film-kicker').textContent = STAGES[chapter.stage].kicker
    $('#film-title').textContent = chapter.title
    $('#film-caption').textContent = chapter.caption
    const source = $<HTMLAnchorElement>('#film-source')
    source.href = `https://lexundria.com/hdt/${chapter.source}/mcly`
    source.textContent = `Herodotus ${chapter.source} ↗`
    document.body.dataset.stage = STAGES[chapter.stage].id
    document.body.dataset.chapter = chapter.id
  }
  scrub.value = String(film.time)
  scrub.style.setProperty('--progress', `${film.time / FILM_DURATION * 100}%`)
  const seconds = Math.floor(film.time)
  const stamp = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  $('#film-time').textContent = `${stamp} / ${formatTime(FILM_DURATION)}`
  scrub.setAttribute('aria-valuetext', `${stamp} of ${formatTime(FILM_DURATION)}, ${chapter.label}`)
  if (force || hashSecond !== seconds) {
    hashSecond = seconds
    const params = new URLSearchParams(location.hash.slice(1))
    params.set('s', String(chapter.stage + 1))
    params.set('film', film.time.toFixed(1))
    params.delete('cam')
    history.replaceState(null, '', `#${params.toString()}`)
  }
}

function enterFilm(time = 0, play = true) {
  if (!filmActive) previousTopography = modern
  tryAgain()
  if (!filmPrepared) {
    armies.prepareFilm(UNIT_KEYS)
    filmPrepared = true
  }
  filmActive = true
  setAutoplay(false)
  camK = lightK = 1
  controls.update()
  controls.enableDamping = false
  setModern(false)
  followCamera = !reducedMotion.matches
  film.seek(clampTime(time))
  film.playing = false
  if (play) film.play()
  filmChapter = -1
  document.body.dataset.mode = 'film'
  $('#panel').hidden = true
  filmPanel.hidden = false
  const material = path.material as THREE.MeshStandardMaterial
  material.emissiveIntensity = 0
  material.opacity = PATH_OPACITY
  // Reduced-motion mode uses the existing overview while the viewer controls the camera.
  if (!followCamera) {
    resolve(STAGES[0].camera.pos, camera.position)
    resolve(STAGES[0].camera.target, controls.target)
    controls.update()
  }
  renderFilm(true)
}

function exitFilm() {
  tryAgain()
  const stage = FILM_CHAPTERS[Math.max(0, filmChapter)].stage
  filmActive = false
  film.playing = false
  battleEffects.sample(0,false)
  filmPanel.hidden = true
  $('#panel').hidden = false
  delete document.body.dataset.mode
  delete document.body.dataset.playing
  delete document.body.dataset.chapter
  controls.enableDamping = true
  const params = new URLSearchParams(location.hash.slice(1))
  params.delete('film')
  history.replaceState(null, '', `#${params.toString()}`)
  current = -1
  go(stage, !reducedMotion.matches)
  armies.setStage(STAGES[stage].units, true, STAGES[stage].moment ?? null)
  setModern(previousTopography)
  $('#watch-film').focus({ preventScroll: true })
}

function exploreFilm() {
  if (!filmActive) return
  film.playing = false
  followCamera = false
  renderFilm(true)
}

function toggleFilm() {
  if (film.playing) film.playing = false
  else film.play()
  renderFilm(true)
}

$('#watch-film').addEventListener('click', () => { enterFilm(); playFilmBtn.focus({ preventScroll: true }) })
$('#exit-film').addEventListener('click', exitFilm)
playFilmBtn.addEventListener('click', toggleFilm)
function replayFilm() { tryAgain(); followCamera = !reducedMotion.matches; film.seek(0); film.play(); renderFilm(true) }
setupRenderedFilm(() => film.time, () => { film.playing = false; renderFilm(true) })
$('#film-follow').addEventListener('click', () => { followCamera = !followCamera; renderFilm(true) })
$('#film-speed').addEventListener('change', (event) => { film.speed = Number((event.target as HTMLSelectElement).value) })
scrub.addEventListener('input', () => { film.playing = false; film.seek(Number(scrub.value)); renderFilm(true) })
document.addEventListener('evidence-open', () => { if (filmActive) { film.playing = false; renderFilm(true) } setAutoplay(false) })
document.addEventListener('visibilitychange', () => { if (document.hidden && filmActive) { film.playing = false; renderFilm(true) } })

/* ---------- legend ---------- */
const legendList = $('#legend-list')
for (const g of GROUPS) {
  const li = document.createElement('li')
  const sw = document.createElement('i')
  sw.style.background = '#' + accentColour(g.color).getHexString()
  li.append(sw, g.label)
  li.className = g.side
  legendList.appendChild(li)
}
$('#figure-scale').textContent = String(FIGURE_SCALE)

/* ---------- loop ---------- */
function resize() {
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    composer?.setSize(w,h)
    for (const label of labelEls) label.size = null
  }
}

const stillEye = new THREE.Vector3()
const stillTarget = new THREE.Vector3()
const timer = new THREE.Timer()
let environmentTime = 0
/* ---------- keeping up ---------- */
/** Gives up a little of the picture: sharpness down to one pixel a pixel, then small detail, then sharpness again. */
function easeOff() {
  const ratio = renderer.getPixelRatio()
  if (ratio <= 1 && !scenery.frugal) {
    scenery.frugal = gear.frugal = true
    frugalGround.value = 1
    shadowTexels(1024)
  } else if (ratio > 0.5) {
    renderer.setPixelRatio(Math.max(ratio > 1 ? 1 : 0.5, ratio - 0.25))
    composer!.setPixelRatio(renderer.getPixelRatio())
  } else return
  document.body.dataset.eased = String(Number(document.body.dataset.eased ?? 0) + 1)
}
/** The whole picture once more, when the viewer starts something new: the machine
 * may only have been busy. One that falls behind again has had its chance. */
function tryAgain() {
  pace.restart()
  if (!gpu || inSoftware || secondChance || !document.body.dataset.eased) return
  secondChance = true
  scenery.frugal = gear.frugal = false
  frugalGround.value = 0
  renderer.setPixelRatio(SHARPNESS)
  composer!.setPixelRatio(SHARPNESS)
  shadowTexels(SHADOW_TEXELS)
  delete document.body.dataset.eased
}
let secondChance = false
function shadowTexels(n: number) {
  sun.shadow.mapSize.setScalar(n)
  sun.shadow.map?.dispose()
  sun.shadow.map = null
}
// `q=full` holds the whole picture however slow the machine: the review clips are recorded with it
const holdQuality = new URLSearchParams(location.hash.slice(1)).get('q') === 'full'
scenery.atOnce = holdQuality
const pace = new Pace()
document.addEventListener('visibilitychange', () => pace.restart())
/** a browser without a graphics card draws every pixel on the processor */
function drawnInSoftware() {
  const gl = gpu!.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
}
const inSoftware = Boolean(gpu) && drawnInSoftware()
if (gpu && !holdQuality && inSoftware) while (renderer.getPixelRatio() > 0.5) easeOff()

const videoDialog = $<HTMLDialogElement>('#rendered-film')
function frame() {
  timer.update()
  // the rendered film covers the view: leave the machine to the video
  if (videoDialog.open) { requestAnimationFrame(frame); return }
  const dt = Math.min(0.1, timer.getDelta())
  resize()
  if (!reducedMotion.matches) environmentTime += dt
  const time = filmActive ? film.time : environmentTime
  water.time.value = time
  sky.uniforms.drift.value = time * CLOUD_DRIFT

  if (camK < 1) {
    camK = Math.min(1, camK + dt / CAM_S)
    const k = easeInOut(camK)
    camera.position.lerpVectors(camFrom.pos, camTo.pos, k)
    controls.target.lerpVectors(camFrom.target, camTo.target, k)
  }
  // never let the eye sink under the ground
  // (the film's own camera keeps its own distance)
  const floor = groundAt(camera.position.x, camera.position.z) + 3
  if (camera.position.y < floor && !(filmActive && followCamera)) camera.position.y = floor
  controls.update()

  if (lightK < 1) {
    lightK = Math.min(1, lightK + dt / LIGHT_S)
    lerpPreset(lightFrom, lightTo, easeInOut(lightK), lightNow)
    applyLight(lightNow)
  }

  if (filmActive) {
    if (castReady || film.time > 0) film.tick(dt)
    renderFilm()
  } else armies.update(dt)

  if (autoplay) {
    autoTimer += dt
    if (autoTimer > AUTO_S) {
      if (current < STAGES.length - 1) go(current + 1)
      else setAutoplay(false)
    }
  }

  if (gpu) updateLabels()
  else (renderer as AtlasRenderer).showLabels = labelsOn
  // flag quiet frames for tests and screenshots
  const settled = filmActive ? !film.playing : camK >= 1 && lightK >= 1 && armies.settled
  if (document.body.dataset.settled !== String(settled)) document.body.dataset.settled = String(settled)
  if (gpu && current >= 0) {
    resolve(STAGES[current].camera.pos, stillEye)
    resolve(STAGES[current].camera.target, stillTarget)
    cinematic.update({
      film: filmActive,
      modern,
      settled,
      cameraAtStage: camera.position.distanceTo(stillEye) < 0.5 && controls.target.distanceTo(stillTarget) < 0.5,
      width: canvas.clientWidth,
      height: canvas.clientHeight,
    })
  }
  if (gpu) {
    armies.updateDetail(camera.position)
    scenery.time = time
    scenery.update(camera.position, controls.target)
    gear.update(camera.position)
    const moment = STAGES[current]?.moment
    if (!filmActive) battleEffects.sample(arrowTime(moment ?? 0, armies.sinceArrival), moment !== undefined, camera.position)
    effects.sample({
      time, film: filmActive, scene: `${current}${armies.settled}`, eye: camera.position, target: controls.target, fires: lightNow.fires,
      pixel: 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / canvas.clientHeight,
    }, lightNow)
    focusLight(sun, controls.target, camera.position, lightNow)
    // High above the pass, a near plane of 2 m leaves the depth buffer too coarse
    // to tell the sea from the beach: the waterline crept up and down the sand.
    // Little lies closer to the camera than a sixth of its height above the ground.
    const near = THREE.MathUtils.clamp((camera.position.y - Math.max(0, groundAt(camera.position.x, camera.position.z))) / 6, 2, 30)
    if (Math.abs(camera.near - near) > .25) { camera.near = near; camera.updateProjectionMatrix() }
    composer!.render()
    if (!holdQuality) for (let steps = pace.frame(performance.now()); steps > 0; steps--) easeOff()
  } else renderer.render(scene, camera)
  requestAnimationFrame(frame)
}

/* ---------- boot ---------- */
applyLight(lightNow)
if (gpu) {
  const environmentScene = new THREE.Scene()
  environmentScene.add(sky.mesh.clone())
  const pmrem = new THREE.PMREMGenerator(gpu)
  scene.environment = pmrem.fromScene(environmentScene,.06,.1,50000).texture
  pmrem.dispose()
}
const params = new URLSearchParams(location.hash.slice(1))
const fromHash = Number(params.get('s'))
const start = Number.isFinite(fromHash) && fromHash >= 1 ? Math.min(STAGES.length - 1, Math.floor(fromHash) - 1) : 0
go(start, false)
// snap the camera to the opening view, then let the loop take over
resolve(STAGES[start].camera.pos, camera.position)
resolve(STAGES[start].camera.target, controls.target)
// #cam=x,z,up,tx,tz,tup overrides the viewpoint (handy when tuning a step)
const cam = params.get('cam')?.split(',').map(Number)
if (cam && cam.length === 6 && cam.every(Number.isFinite)) {
  resolve([cam[0], cam[1], cam[2]], camera.position)
  resolve([cam[3], cam[4], cam[5]], controls.target)
}
setModern(params.get('t') === 'today')
if (params.has('film')) enterFilm(Number(params.get('film')), false)
else if (!params.has('s') && !params.has('t')) enterFilm(0, !reducedMotion.matches)
document.body.classList.add('ready')
frame()
