import * as THREE from 'three'
import { fbm, smooth, shoreline, stripZ, KOLONOS } from './terrain'
import { asset } from './asset'
import { FIRELIGHT, GLSL_FIRELIGHT } from './firelight'
import { inMountainShade } from './mountain-shade'

/**
 * What lies on the ground: how much bare rock and how much worn earth or
 * shingle (dry grass is the rest). One function answers for the terrain's
 * colours, its textures on the page and in Blender, and where grass grows.
 */
export interface Cover { rock: number; dirt: number }

const bell = (v: number, c: number, s: number) => Math.exp(-((v - c) ** 2) / (2 * s * s))

export function coverAt(x: number, z: number, y: number, slope: number, out: Cover = { rock: 0, dirt: 0 }): Cover {
  const patch = fbm(x * 0.021 + 4.4, z * 0.021, 3)
  const fine = fbm(x * 0.11, z * 0.11 + 8.3, 2)
  out.rock = Math.max(smooth(0.5, 0.95, slope + (fine - 0.5) * 0.3), smooth(0.62, 0.74, patch) * smooth(30, 160, y) * 0.8)
  const beach = 1 - smooth(1.1, 2.9, y + (fine - 0.5) * 1.6)
  let worn = smooth(0.55, 0.72, patch) * 0.75
  if (y < 40) {
    // the coast road, and the ground the armies fought over, are trodden bare
    const road = Math.abs(z - stripZ(x, 0.5) - 6 * (patch - 0.5))
    worn = Math.max(worn, bell(road, 0, 7) * 0.85)
    const fought = Math.max(bell(x, -125, 42), bell(x, -335, 55)) * (z > shoreline(x) ? 1 : 0)
    worn = Math.max(worn, fought * (0.45 + 0.9 * (fine - 0.25)))
    // the mound keeps its grass on the flanks and loses it on the crown
    const mound = Math.hypot(x - KOLONOS.x, z - KOLONOS.z)
    if (mound < KOLONOS.r * 1.6) worn = Math.max(worn * 0.6, (1 - smooth(10, 40, mound)) * (0.4 + fine * 0.7))
  }
  out.dirt = Math.min(1, Math.max(beach, worn)) * (1 - out.rock)
  return out
}

/** the tiling scans, and how many metres one tile covers */
export const GROUND_LAYERS = {
  cliff: 31,
  rock: 5.5,
  grass: 7.5,
  dirt: 4.6,
} as const
export type GroundLayer = keyof typeof GROUND_LAYERS

/** mid-grey in linear light: the detail maps multiply by twice their value */
const plain = (rgb: [number, number, number], srgb: boolean) => {
  const t = new THREE.DataTexture(new Uint8Array([...rgb, 255]), 1, 1)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}
const uniforms: Record<string, { value: THREE.Texture }> = {}
for (const layer of Object.keys(GROUND_LAYERS)) {
  uniforms[`${layer}Map`] = { value: plain([188, 188, 188], true) }
  uniforms[`${layer}Bump`] = { value: plain([128, 128, 255], false) }
}

/** Bring in the scanned ground; until it arrives, and without it, the plain colours show. */
export async function loadGround(anisotropy: number) {
  const loader = new THREE.TextureLoader()
  await Promise.all(Object.keys(GROUND_LAYERS).flatMap((layer) => [['Map', ''], ['Bump', '-n']].map(async ([kind, suffix]) => {
    const texture = await loader.loadAsync(asset(`scenery/${layer}${suffix}.webp`))
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = anisotropy
    if (kind === 'Map') texture.colorSpace = THREE.SRGBColorSpace
    uniforms[`${layer}${kind}`].value = texture
  })))
}

/** a tile starts to fade at this many of its own widths from the eye, and is gone at the second */
export const TILE_FADE = [16, 56] as const
/** how upright the ground's normal is where the bedded cliff begins, and where it has taken over */
export const STEEP = [0.71, 0.55] as const
const GLSL_BEDS = (p: string) => `(.035 * ${p}.x + 2.6 * sin(${p}.x * .037 + ${p}.z * .021) + 1.2 * sin(${p}.x * .113 - ${p}.z * .087))`
const f = (n: number) => n.toFixed(4)
/** the sea's clock, seconds: the waves run up the sand by it */
export const SEA_TIME = { value: 0 }
/** heights over the sea, metres: how far up the sand is wet, from soaked to dry, and how high a wave runs, on the whole and either way */
export const WET = [0.2, 0.46] as const
export const RUN = [0.11, 0.075] as const
/** the sea's colour where it thins to nothing (atmosphere.ts) */
export const SHALLOWS = [0.24, 0.225, 0.165] as const
/** The hollow round the hot springs lies as low as the beach, and the sea never comes there: its middle and reach, metres */
export const SPRING_HOLLOW = [-202, -182, 59] as const
/** The strip the sea wets. `gritty` is the scan's own light and dark there, which frays every edge. */
const GLSL_SHORE = `
  float shoreWet = 0.0;
  void shore(inout vec3 colour, vec3 P, float gritty) {
    if (P.y > .8 || distance(P.xz, vec2(${f(SPRING_HOLLOW[0])}, ${f(SPRING_HOLLOW[1])})) < ${f(SPRING_HOLLOW[2])}) return;
    float wander = sin(P.x * .11 + 2.1 * sin(P.x * .043));
    float tide = P.y - .035 * wander - .05 * gritty;
    float run = ${f(RUN[0])} + ${f(RUN[1])} * sin(waterTime * .62 + P.x * .06 + 1.7 * wander);
    float foot = max(.012, fwidth(P.y));
    shoreWet = 1.0 - smoothstep(${f(WET[0])}, ${f(WET[1])}, tide);
    // wet sand is darker; the last of the wave lies on it as a film of water, with foam at its lip
    colour *= mix(1.0, .56, shoreWet);
    float under = 1.0 - smoothstep(run - foot, run + foot, tide);
    // at the water's edge that film is the sea's own colour there, so neither shows where the other ends
    colour = mix(colour, vec3(${SHALLOWS.join(', ')}), under * mix(.9, .3, smoothstep(0.0, run, tide)));
    float lip = under * smoothstep(run - .045 - foot, run - foot * .5, tide) * smoothstep(-.35, .25, gritty + .3 * wander);
    colour = mix(colour, vec3(.78, .80, .76), lip * .7 * min(1.0, .06 / foot));
  }
`
const GLSL_COMMON = `
  varying vec3 vGround; varying vec3 vGroundNormal; varying vec2 vCover;
  uniform sampler2D cliffMap, cliffBump, rockMap, rockBump, grassMap, grassBump, dirtMap, dirtBump;
  uniform float frugal, waterTime;
  vec3 groundOffset; float groundFar;
  // Tiles are picked apart by blending two sizes of the same scan, the larger turned on its side.
  // Each size fades to plain colour once it is too far off to show anything but its repeats.
  float seen(float size) { return 1.0 - smoothstep(size * ${f(TILE_FADE[0])}, size * ${f(TILE_FADE[1])}, groundFar); }
  vec3 tileColour(sampler2D map, vec2 p, vec2 dx, vec2 dy, float size, float broad) {
    // each read costs, and most of a wide view lies beyond both sizes
    vec3 c = vec3(1.0);
    float s = size * 6.7, near = seen(size), far = frugal > .5 ? 0.0 : broad * seen(s);
    if (near > 0.0) c = mix(c, textureGrad(map, p / size, dx / size, dy / size).rgb * 2.0, near);
    if (far > 0.0) c *= mix(vec3(1.0), textureGrad(map, p.yx / s + .37, dx.yx / s, dy.yx / s).rgb * 2.0, far);
    return c;
  }
  vec2 tileBump(sampler2D map, vec2 p, vec2 dx, vec2 dy, float size) {
    // by then its smallest copies are flat
    if (frugal > .5 || groundFar > size * ${f(TILE_FADE[1])}) return vec2(0.0);
    return textureGrad(map, p / size, dx / size, dy / size).rg * 2.0 - 1.0;
  }
  float courseShift(float y) { return ${f(GROUND_LAYERS.cliff)} * fract(sin(floor(y / ${f(GROUND_LAYERS.cliff)}) * 12.9898) * 43758.5453); }
  // Along a course the scan would still repeat like wallpaper: here and there it is laid mirrored, and a little wider
  void cliffFace(vec2 p, vec2 dx, vec2 dy, float weight, inout vec3 colour, out vec2 bump) {
    float course = floor(p.y / ${f(GROUND_LAYERS.cliff)});
    float patched = smoothstep(-.35, .35, sin(p.x * .071 + course * 2.4) + sin(p.x * .0297 + course * 1.1));
    if (frugal > .5) patched = step(.5, patched);
    bump = vec2(0.0);
    if (patched < .99) {
      colour += tileColour(cliffMap, p, dx, dy, ${f(GROUND_LAYERS.cliff)}, .35) * weight * (1.0 - patched);
      bump += tileBump(cliffBump, p, dx, dy, ${f(GROUND_LAYERS.cliff)}) * (1.0 - patched);
    }
    if (patched > .01) {
      const vec2 turn = vec2(-.79, 1.0);
      colour += tileColour(cliffMap, p * turn + vec2(11.0, 13.0), dx * turn, dy * turn, ${f(GROUND_LAYERS.cliff)}, .35) * weight * patched;
      bump += tileBump(cliffBump, p * turn + vec2(11.0, 13.0), dx * turn, dy * turn, ${f(GROUND_LAYERS.cliff)}) * vec2(-1.0, 1.0) * patched;
    }
  }
  float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
${GLSL_SHORE}`
const GLSL_COLOUR = `
  {
    vec3 P = vGround, N = normalize(vGroundNormal);
    groundFar = distance(cameraPosition, P);
    vec3 dPx = dFdx(P), dPy = dFdy(P);
    float rockW = vCover.x, dirtW = vCover.y;
    vec3 soft = vec3(1.0), rock = vec3(1.0);
    vec3 softN = vec3(0.0), rockN = vec3(0.0);
    if (rockW < .93) {
      // where one of the two is all there is, the other need not be read
      vec3 g = vec3(1.0), d = vec3(1.0);
      if (dirtW < .9) g = tileColour(grassMap, P.xz, dPx.xz, dPy.xz, ${f(GROUND_LAYERS.grass)}, .55);
      if (dirtW > .1) d = tileColour(dirtMap, P.xz, dPx.xz, dPy.xz, ${f(GROUND_LAYERS.dirt)}, .45);
      // grass gives way to earth along its own edges, not in a wash
      float k = smoothstep(.3, .7, dirtW + (lum(d) - lum(g)) * .28);
      soft = mix(g, d, k);
      vec2 b = vec2(0.0);
      if (k < .99) b = tileBump(grassBump, P.xz, dPx.xz, dPy.xz, ${f(GROUND_LAYERS.grass)}) * (1.0 - k);
      if (k > .01) b += tileBump(dirtBump, P.xz, dPx.xz, dPy.xz, ${f(GROUND_LAYERS.dirt)}) * k;
      softN = vec3(b.x, 0.0, b.y) * .9;
    }
    if (rockW > .07) {
      // the bedded face where it is steep; on the slopes above, broken rock seen from overhead
      float steep = 1.0 - smoothstep(${f(STEEP[1])}, ${f(STEEP[0])}, N.y);
      vec2 w = pow(abs(N.xz) + 1e-4, vec2(4.0)); w /= w.x + w.y; w *= steep;
      if (steep < .98) {
        vec3 close = tileColour(rockMap, P.xz, dPx.xz, dPy.xz, ${f(GROUND_LAYERS.rock)}, .5);
        vec2 cb = tileBump(rockBump, P.xz, dPx.xz, dPy.xz, ${f(GROUND_LAYERS.rock)});
        rock = close * (1.0 - steep); rockN = vec3(cb.x, 0.0, cb.y) * .8 * (1.0 - steep);
      } else rock = vec3(0.0);
      // the beds dip gently east, as the crags in the terrain do, and buckle on the way
      vec3 Q = vec3(P.x, P.y + ${GLSL_BEDS('P')}, P.z);
      // and each course of them lies its own way along, or the scan's cracks line up from foot to crest
      Q.xz += courseShift(Q.y);
      vec3 dQx = vec3(dPx.x, dPx.y + .035 * dPx.x, dPx.z), dQy = vec3(dPy.x, dPy.y + .035 * dPy.x, dPy.z);
      if (w.x > .02) {
        vec2 b; cliffFace(Q.zy, dQx.zy, dQy.zy, w.x, rock, b);
        rockN += vec3(0.0, b.y, b.x) * 1.5 * w.x;
      }
      if (w.y > .02) {
        vec2 b; cliffFace(Q.xy, dQx.xy, dQy.xy, w.y, rock, b);
        rockN += vec3(b.x, b.y, 0.0) * 1.5 * w.y;
      }
    }
    float r = smoothstep(.25, .75, rockW + (lum(rock) - lum(soft)) * .22);
    diffuseColor.rgb *= mix(soft, rock, r);
    shore(diffuseColor.rgb, P, lum(soft) - 1.0);
    groundOffset = mix(softN, rockN, r);
  }
`

/** 1 where the device cannot keep up: one read a layer, and no relief */
export const frugalGround = { value: 0 }

/** metres along the light within which something may shade the ground */
export const SHADOW_REACH = 22
/** the same, as a share of the shadow camera's depth: set with the light (atmosphere.ts) */
export const shadowReach = { value: 1 }

/** Scanned rock, earth and dry grass over the terrain's own broad colours. */
export function groundMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, FIRELIGHT, { shadowReach, frugal: frugalGround, waterTime: SEA_TIME })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 cover;\nvarying vec3 vGround; varying vec3 vGroundNormal; varying vec2 vCover;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz; vGroundNormal = normalize(mat3(modelMatrix) * normal); vCover = cover;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float shadowReach;\n${GLSL_COMMON}${GLSL_FIRELIGHT}`)
      // The mountain casts no shadow, so nothing stops a column on the ridge from
      // striping the hill across the valley: only what stands close by shades the ground.
      .replace('#include <shadowmap_pars_fragment>', THREE.ShaderChunk.shadowmap_pars_fragment.replace('return mix( 1.0, shadow, shadowIntensity );', `
        #if defined( SHADOWMAP_TYPE_PCF )
          if (frustumTest && shadow < 1.0) shadow = max(shadow, 1.0 - texture(shadowMap, vec3(shadowCoord.xy, shadowCoord.z - shadowReach)));
        #endif
        return mix( 1.0, shadow, shadowIntensity );`))
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GLSL_COLOUR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .42, shoreWet);')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize((viewMatrix * vec4(normalize(normalize(vGroundNormal) + groundOffset), 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * firelight(vGround);\n#include <opaque_fragment>')
    inMountainShade(shader, 'vGround')
  }
  material.customProgramCacheKey = () => 'scanned-ground-v10'
  return material
}

/** Limestone for loose stones and masonry: the scanned rock wrapped round each piece. */
export function stoneMaterial(color: number, size = 1.6) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, FIRELIGHT)
    shader.uniforms.rockMap = uniforms.rockMap
    shader.uniforms.rockBump = uniforms.rockBump
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStone; varying vec3 vStoneNormal; varying float vShade;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 stoneAt = vec4(transformed, 1.0);
        vStoneNormal = objectNormal; vShade = 1.0;
        #ifdef USE_INSTANCING
          stoneAt = instanceMatrix * stoneAt;
          vStoneNormal = mat3(instanceMatrix) * objectNormal;
          vShade = .8 + .4 * fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        #endif
        vStone = (modelMatrix * stoneAt).xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vStone; varying vec3 vStoneNormal; varying float vShade;\nuniform sampler2D rockMap, rockBump;${GLSL_FIRELIGHT}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 sw = pow(abs(normalize(vStoneNormal)), vec3(4.0)); sw /= sw.x + sw.y + sw.z;
        vec3 sp = vStone / ${f(size)};
        diffuseColor.rgb *= vShade * 2.0 * (texture2D(rockMap, sp.zy).rgb * sw.x + texture2D(rockMap, sp.xz).rgb * sw.y + texture2D(rockMap, sp.xy).rgb * sw.z);
        // wet to the height the waves reach
        diffuseColor.rgb *= mix(.58, 1.0, smoothstep(.25, .5, vStone.y));`)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * firelight(vStone);\n#include <opaque_fragment>')
    inMountainShade(shader, 'vStone')
  }
  material.customProgramCacheKey = () => `stone-v3-${size}`
  return material
}
