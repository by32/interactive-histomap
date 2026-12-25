import * as THREE from 'three'
import { FIRELIGHT, GLSL_FIRELIGHT } from './firelight'
import { CLOSE_ROWS, EXTENT, GRID, STRIP_ROWS, cornerHeight, gridRow, rowShare } from './terrain'

/**
 * The mountain's own shadow. It is far too big for the shadow map that follows
 * the camera, so the land carries it instead: over every corner of the terrain
 * mesh, how high the shade stands. Whatever is lower than that is out of the
 * sun, be it ground, a tree's foot or a man. (Cycles finds it by itself.)
 */
const W = GRID.nx + 1, H = GRID.nz + 1
/** where nothing stands between the land and the sun, metres */
const NONE = -200
/** metres of shade over a thing before it starts to lose the sun, and when it has lost it all: a soft edge, and no speckle on slopes the light only grazes */
const EDGE = [0.3, 3] as const
/** metres the shade of the map's edge sinks for each metre beyond it */
const SINK = 0.5

const rows = Float64Array.from({ length: H }, (_, iz) => gridRow(iz))

/**
 * How high the shade stands over each corner, for a sun in this direction. One
 * sweep away from the sun: the shade over a corner is what the ground or the
 * shade reaches a step nearer the sun, less how far the light falls in that step.
 */
export function shadeTops(sun: { x: number; y: number; z: number }, height: (ix: number, iz: number) => number = cornerHeight, out = new Float32Array(W * H)): Float32Array {
  const flat = Math.hypot(sun.x, sun.z) || 1e-6, fall = sun.y / flat
  const ux = Math.abs(sun.x) / flat, uz = Math.abs(sun.z) / flat, sx = sun.x < 0 ? -1 : 1, sz = sun.z < 0 ? -1 : 1
  const toColumn = ux > 1e-6 ? (EXTENT.xMax - EXTENT.xMin) / GRID.nx / ux : Infinity
  const reach = (ix: number, iz: number) => Math.max(height(ix, iz), out[iz * W + ix])
  for (let j = 0; j < H; j++) {
    const iz = sz > 0 ? H - 1 - j : j, nextRow = iz + sz
    const toRow = j && uz > 1e-6 ? Math.abs(rows[nextRow] - rows[iz]) / uz : Infinity
    for (let i = 0; i < W; i++) {
      const ix = sx > 0 ? W - 1 - i : i, next = i ? ix + sx : ix
      let top = NONE
      // whichever comes first, the next column or the next row, between two corners already swept
      if (toColumn <= toRow) {
        if (i) {
          const a = reach(next, iz), b = j ? reach(next, nextRow) : a
          top = a + (b - a) * (j ? toColumn / toRow : 0) - toColumn * fall
        }
      } else if (j) {
        const a = reach(ix, nextRow)
        top = a + (reach(next, nextRow) - a) * (toRow / toColumn) - toRow * fall
      }
      out[iz * W + ix] = Math.max(NONE, top)
    }
  }
  return out
}

const tops = new Float32Array(W * H)
const texels = new Uint16Array(W * H).fill(THREE.DataUtils.toHalfFloat(NONE))
const map = new THREE.DataTexture(texels, W, H, THREE.RedFormat, THREE.HalfFloatType)
map.minFilter = map.magFilter = THREE.LinearFilter
map.unpackAlignment = 1
map.needsUpdate = true
export const SHADE = { shadeMap: { value: map } }

const swept = new THREE.Vector3()
/** Sweeps the shade for this sun, unless it has hardly moved. `resting`: it will move no more, so every last bit counts. */
export function castMountainShade(sun: THREE.Vector3, resting: boolean) {
  // on the way from one light to the next it follows in steps of some two degrees: a sweep takes several milliseconds
  if (swept.distanceTo(sun) < (resting ? 1e-4 : 0.04)) return
  swept.copy(sun)
  shadeTops(sun, cornerHeight, tops.fill(NONE))
  for (let i = 0; i < tops.length; i++) texels[i] = THREE.DataUtils.toHalfFloat(tops[i])
  map.needsUpdate = true
}

const f = (n: number) => n.toFixed(4)
const { from, to, z0, z1 } = STRIP_ROWS, spread = EXTENT.zMax - z1 - CLOSE_ROWS
export const GLSL_SHADE = `
  uniform sampler2D shadeMap;
  float sunAt(vec3 p) {
    float row = p.z < ${f(z0)} ? (p.z - ${f(EXTENT.zMin)}) * ${(from / (z0 - EXTENT.zMin)).toExponential(6)}
      : p.z < ${f(z1)} ? ${f(from)} + (p.z - ${f(z0)}) * ${((to - from) / (z1 - z0)).toExponential(6)}
      : ${f(to)} + (sqrt(${f(CLOSE_ROWS ** 2)} + ${f(4 * spread)} * (p.z - ${f(z1)})) - ${f(CLOSE_ROWS)}) * ${((1 - to) / (2 * spread)).toExponential(6)};
    vec2 at = vec2((p.x - ${f(EXTENT.xMin)}) * ${(GRID.nx / (EXTENT.xMax - EXTENT.xMin)).toExponential(6)}, row * ${f(GRID.nz)});
    // the shade is known only on the map: beyond it, the edge's own sinks away, or it would lie on every sunny slope that falls from there
    float beyond = max(0.0, max(max(${f(EXTENT.xMin)} - p.x, p.x - ${f(EXTENT.xMax)}), p.z - ${f(EXTENT.zMax)}));
    return 1.0 - smoothstep(${f(EDGE[0])}, ${f(EDGE[1])}, texture2D(shadeMap, (at + .5) / vec2(${f(W)}, ${f(H)})).r - p.y - ${f(SINK)} * beyond);
  }`

/** The same out of the shader, for the dust and steam the film's exporter writes out: `over` is from shadeTops. */
export function sunAt(over: Float32Array, x: number, y: number, z: number): number {
  const row = rowShare(z)
  const u = Math.min(W - 1.001, Math.max(0, ((x - EXTENT.xMin) * GRID.nx) / (EXTENT.xMax - EXTENT.xMin))), v = Math.min(H - 1.001, Math.max(0, row * GRID.nz))
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * W + i
  const top = (over[k] * (1 - a) + over[k + 1] * a) * (1 - b) + (over[k + W] * (1 - a) + over[k + W + 1] * a) * b
  const beyond = Math.max(0, EXTENT.xMin - x, x - EXTENT.xMax, z - EXTENT.zMax)
  const t = Math.min(1, Math.max(0, (top - y - SINK * beyond - EDGE[0]) / (EDGE[1] - EDGE[0])))
  return 1 - t * t * (3 - 2 * t)
}

/** the sun is the scene's one light that casts shadows, and three.js puts those first */
const LIT = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `$&
    if (UNROLLED_LOOP_INDEX == 0) directLight.color *= sunHere;`)

/** Puts whatever a shader draws in the mountain's shade; `at` is the GLSL for where in the world it is. */
export function inMountainShade(shader: THREE.WebGLProgramParametersWithUniforms, at: string) {
  Object.assign(shader.uniforms, SHADE)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>${GLSL_SHADE}`)
    .replace('#include <lights_fragment_begin>', `float sunHere = sunAt(${at});\n${LIT}`)
}

/** The same for a plain material that has no shader of its own; `warmed`: camp fires light it by night, too */
export function shaded<M extends THREE.MeshStandardMaterial>(material: M, warmed = false): M {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWhere; varying float vRise;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 where = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          where = instanceMatrix * where;
          vRise = where.y - instanceMatrix[3].y;
        #elif defined( USE_BATCHING )
          where = batchingMatrix * where;
          vRise = where.y - batchingMatrix[3].y;
        #else
          vRise = 0.0;
        #endif
        vWhere = (modelMatrix * where).xyz;`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWhere; varying float vRise;${warmed ? GLSL_FIRELIGHT : ''}`)
    if (warmed) {
      Object.assign(shader.uniforms, FIRELIGHT)
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * firelight(vWhere) * 1.5 * exp(-max(0.0, vRise - 1.5) / 4.0);\n#include <opaque_fragment>')
    }
    inMountainShade(shader, 'vWhere')
  }
  material.customProgramCacheKey = () => `in-mountain-shade-v2${warmed ? '-warmed' : ''}`
  return material
}
