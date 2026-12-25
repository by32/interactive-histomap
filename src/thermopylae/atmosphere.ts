import * as THREE from 'three'
import { SEA_TIME, SHADOW_REACH, SHALLOWS, shadowReach } from './ground'
import { inMountainShade } from './mountain-shade'
import { shoreline, modernShore, EXTENT, COUNTRY_REACH } from './terrain'
import type { LightPreset } from './scene'

/** the sea's tiles a side: 300 m each */
export const SEA_TILES = 200

/**
 * Haze that thickens the way air does, exponentially with distance, instead of
 * three.js' straight ramp. Call before any material compiles.
 */
export function naturalHaze() {
  THREE.ShaderChunk.fog_fragment = `
    #ifdef USE_FOG
      float fogFactor = 1.0 - exp(-1.55 * max(0.0, vFogDepth - fogNear) / (fogFar - fogNear));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
    #endif`
}

/** A tile of choppy sea: the slope of many small waves from a spread of quarters, which repeats without a seam. */
export const WAVE_TILE = 256
export function waveTile(): Uint8Array {
  const n = WAVE_TILE
  const slope = new Float32Array(n * n * 2)
  let seed = 11
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const sin = Float32Array.from({ length: 4096 }, (_, i) => Math.cos(i / 4096 * Math.PI * 2))
  for (let w = 0; w < 46; w++) {
    const k = 2 + 26 * random() ** 1.6, a = -0.6 + (random() + random() + random() - 1.5) * 1.5
    const kx = Math.round(Math.cos(a) * k), kz = Math.round(Math.sin(a) * k)
    const size = Math.pow(Math.hypot(kx, kz) || 1, -0.62), phase = random()
    if (!kx && !kz) continue
    const len = Math.hypot(kx, kz)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = sin[Math.floor(((kx * i + kz * j) / n + phase) * 4096) & 4095] * size
      slope[(j * n + i) * 2] += v * kx / len
      slope[(j * n + i) * 2 + 1] += v * kz / len
    }
  }
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) data.set([128 + slope[i * 2] * 52, 128 + slope[i * 2 + 1] * 52, 0, 255].map((v) => Math.max(0, Math.min(255, Math.round(v)))), i * 4)
  return data
}

function chop(): THREE.DataTexture {
  const t = new THREE.DataTexture(waveTile(), WAVE_TILE, WAVE_TILE)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

interface Reflected { top: { value: THREE.Color }; bottom: { value: THREE.Color }; fog: { value: THREE.Color } }

export function flowingWater(sky: Reflected = { top: { value: new THREE.Color(0x2c62a6) }, bottom: { value: new THREE.Color(0xbcd3e6) }, fog: { value: new THREE.Color(0xb4c6d4) } }) {
  const time = SEA_TIME
  const modern = { value: 0 }
  // Store both coastlines in one linearly filtered, 16-bit-per-coast texture.
  // Foam belongs to the water shader: no almost-coplanar transparent overlay.
  const samples = 4096, west = EXTENT.xMin - COUNTRY_REACH, east = EXTENT.xMax + COUNTRY_REACH
  const data = new Uint8Array(samples * 4)
  for (let i = 0; i < samples; i++) {
    const x = west + i / (samples - 1) * (east - west)
    for (const [j, coast] of [shoreline(x), modernShore(x)].entries()) {
      const value = Math.round((coast + 6000) / 9000 * 65535)
      data[i * 4 + j * 2] = value >> 8
      data[i * 4 + j * 2 + 1] = value & 255
    }
  }
  const coastMap = new THREE.DataTexture(data, samples, 1, THREE.RGBAFormat)
  coastMap.minFilter = coastMap.magFilter = THREE.LinearFilter
  coastMap.needsUpdate = true
  const waves = chop()
  const material = new THREE.MeshStandardMaterial({ color: 0x124650, roughness: 0.2, metalness: 0, envMapIntensity: 0 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { waterTime: time, coastMap: { value: coastMap }, modernCoast: modern, waves: { value: waves }, skyTop: sky.top, skyBottom: sky.bottom, skyFog: sky.fog })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWater;')
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = (modelMatrix * vec4(position,1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWater;
      uniform float waterTime, modernCoast;
      uniform sampler2D coastMap, waves;
      uniform vec3 skyTop, skyBottom, skyFog;
      float waterFoam;
      vec2 swell(vec2 p, float size, vec2 drift) { return texture2D(waves, p / size + drift * waterTime / size).rg * 2.0 - 1.0; }
    `)
    // Every size of wave is filtered by its mipmaps: near by it is chop, far
    // off it averages to a calm sheen, and nowhere does it shimmer or stripe.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      // the breeze lies on the water in patches, which also breaks up the repeats of the tile
      vec2 gust = texture2D(waves, vWater.zx / 1370.0 + waterTime * vec2(.0009, .0004)).rg + texture2D(waves, vWater.xz / 610.0 - waterTime * vec2(.0011, .0005)).gr;
      float breeze = .45 + 1.1 * smoothstep(.72, 1.28, gust.x);
      // Each size of wave runs its own way, or their repeats line up and weave a
      // cloth far off; and each stills as it recedes, the sheen roughening instead.
      // The wandering of the breeze bends the rows that can be told apart far out.
      float off = distance(cameraPosition, vWater);
      vec2 slope = swell(vWater.xz * mat2(.939, .343, -.343, .939), 11.0, vec2(.55, .35)) * .10 * (1.0 - smoothstep(90.0, 420.0, off))
        + swell(vWater.xz * mat2(-.323, .946, -.946, -.323) + 9.0 * (gust.yx - 1.0), 27.0, vec2(-.4, .7)) * .11 * (1.0 - smoothstep(160.0, 700.0, off))
        + swell(vWater.xz * mat2(.8, .6, -.6, .8) + 22.0 * (gust - 1.0), 83.0, vec2(1.1, .5)) * .10 * (1.0 - smoothstep(250.0, 1300.0, off))
        + swell(vWater.xz * mat2(.362, .932, -.932, .362), 390.0, vec2(1.9, 1.2)) * .05 * (1.0 - smoothstep(3000.0, 14000.0, off));
      slope *= breeze;
      vec3 waterNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
      normal = normalize((viewMatrix * vec4(waterNormal, 0.0)).xyz);
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float coastU = clamp((vWater.x - ${west.toFixed(1)}) / ${(east - west).toFixed(1)}, 0.0, 1.0);
      vec4 encoded = texture2D(coastMap, vec2((coastU * ${samples - 1}.0 + .5) / ${samples}.0, .5));
      vec2 pair = mix(encoded.rg, encoded.ba, modernCoast);
      float coastZ = dot(pair, vec2(256.0, 1.0)) * (255.0 / 65535.0) * 9000.0 - 6000.0;
      float offshore = coastZ - vWater.z;
      float footprint = max(.5, fwidth(offshore));
      vec2 ragged = texture2D(waves, vWater.xz / 46.0 + waterTime * vec2(.004, .002)).rg - .5;
      vec2 lace = texture2D(waves, vWater.xz / 9.0 - waterTime * vec2(.011, .006)).rg - .5;
      // the terrain meets the water a little way out from the line the coast is mapped by
      float away = max(0.0, offshore - 1.5);
      float o = offshore + ragged.x * 4.5;
      // the wash runs up the shingle and back, and low breakers roll in behind it
      float wash = 2.6 + 1.5 * sin(waterTime * .62 + ragged.y * 9.0);
      float width = 1.5 + footprint;
      waterFoam = (1.0 - smoothstep(.4, width, abs(o - wash))) * (1.5 / width) * .75;
      float roll = o * .42 + waterTime * .75 + ragged.y * 4.0;
      float crest = smoothstep(.72, 1.0, sin(roll)) * smoothstep(3.0, 7.0, o) * (1.0 - smoothstep(14.0, 27.0, o));
      waterFoam += crest * smoothstep(-.06, .16, lace.x + ragged.y * .5) * .75 * (1.0 - smoothstep(1.0, 7.0, footprint));
      waterFoam += smoothstep(.02, .2, lace.y + lace.x * .4) * .3 * (1.0 - smoothstep(4.0, 15.0, o)) * (1.0 - smoothstep(.8, 4.0, footprint));
      // foam is lace, not paint: near by it is full of holes
      vec2 holes = texture2D(waves, vWater.zx / 3.7 + waterTime * vec2(.017, -.012)).rg - .5;
      waterFoam *= mix(.3 + .95 * smoothstep(-.1, .16, holes.x + lace.y * .6), 1.0, smoothstep(.15, 1.2, fwidth(vWater.x) + fwidth(vWater.z)));
      // and none of it is cut off where the water ends: the sand carries the last of the wave from there
      waterFoam = clamp(waterFoam, 0.0, 1.0) * smoothstep(0.0, 3.0, away);
      // sand shows through the shallows; the gulf darkens as the bottom drops away
      float shallow = exp(-max(0.0, offshore) / 24.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.010, .052, .092), smoothstep(40.0, 420.0, offshore));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .36, .27), shallow * .85);
      // the last of it is a skin over wet sand, so the edge is nowhere to be seen
      float skin = exp(-away / 2.2);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SHALLOWS.join(', ')}), skin * .9);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .82, .78), waterFoam);
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(.17, .4, smoothstep(60.0, 1800.0, distance(cameraPosition, vWater))) + waterFoam * .5;`)
    // the sky in the water, stronger the more it is seen edge-on
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      {
        vec3 look = normalize(vWater - cameraPosition);
        float far = smoothstep(100.0, 2500.0, distance(cameraPosition, vWater));
        vec3 n = normalize(mix(waterNormal, vec3(0.0, 1.0, 0.0), far * .7));
        float edge = .02 + .98 * pow(1.0 - max(0.0, dot(-look, n)), 5.0);
        // rough water never turns quite edge-on
        edge = min(edge, mix(.75, .5, far)) * (1.0 - waterFoam) * (1.0 - skin);
        vec3 up = reflect(look, n);
        vec3 sky = mix(mix(skyFog, skyBottom, smoothstep(0.0, .1, up.y)), skyTop, clamp(pow(max(up.y, 0.0), .5) * 1.12, 0.0, 1.0));
        // the sun on the waves rolls off softly: cut flat, its sparkle ran together into white blots
        vec3 lit = min(outgoingLight, vec3(.6)) + .75 * (1.0 - exp(-max(outgoingLight - .6, vec3(0.0)) / 1.3));
        outgoingLight = lit * (1.0 - edge) + sky * edge;
      }
      #include <opaque_fragment>`)
    inMountainShade(shader, 'vWater')
    // the lamp that fills the cliffs' shade stands for the whole sky, and leaves no glint of its own
    shader.fragmentShader = shader.fragmentShader.replace(/(NUM_DIR_LIGHTS; i \+\+ \)[\s\S]*?)(RE_Direct\([^;]*;)/, `$1{
        vec3 glint = reflectedLight.directSpecular;
        $2
        if (UNROLLED_LOOP_INDEX > 0) reflectedLight.directSpecular = glint;
      }`)
  }
  material.customProgramCacheKey = () => 'water-reflecting-sky-v14'
  // Tiled, not two vast triangles: depth interpolated across a triangle 60 km
  // wide is too coarse near the camera, and the sea flashed over the beach and
  // the men standing on it for a frame at a time.
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000, SEA_TILES, SEA_TILES).rotateX(-Math.PI / 2), material)
  mesh.name = 'sea'
  return { mesh, time, modern }
}

/** Stars and sparse fireflies/embers are particles, not an image of the sky. */
export function nightSky() {
  const positions: number[] = []
  let seed = 37
  const random = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed / 4294967296 }
  for (let i=0;i<900;i++) {
    const a=random()*Math.PI*2, h=.12+random()*.88, r=Math.sqrt(1-h*h)
    positions.push(Math.cos(a)*r*19000,h*19000,Math.sin(a)*r*19000)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  const material=new THREE.PointsMaterial({color:0xbbcce4,size:1.5,sizeAttenuation:false,transparent:true,opacity:0,depthWrite:false})
  const mesh=new THREE.Points(g,material)
  return {mesh,material}
}

export function focusLight(light: THREE.DirectionalLight, target: THREE.Vector3, eye: THREE.Vector3, preset: LightPreset) {
  // as tight as the shot allows: every metre saved is sharper shadows
  const radius=THREE.MathUtils.clamp(eye.distanceTo(target)*.72,90,1400)
  light.target.position.copy(target)
  light.position.copy(target).addScaledVector(preset.sunDir,2500)
  const c=light.shadow.camera
  c.left=c.bottom=-radius
  c.right=c.top=radius
  // depth spans only what can cast onto the view, so the bias is centimetres,
  // not metres: shadows start at a man's feet
  c.near=10
  c.far=2500+radius*1.5
  c.updateProjectionMatrix()
  shadowReach.value=SHADOW_REACH/(c.far-c.near)
  // a texel and a half of slack: enough that nothing shadows itself, never a man's height
  const texel=2*radius/light.shadow.mapSize.x
  light.shadow.bias=-Math.max(SHADOW_GAP,1.5*texel)/(c.far-c.near)
  light.shadow.normalBias=texel
}

/** metres between a caster and the shadow it may leave out, at most */
export const SHADOW_GAP=.05
