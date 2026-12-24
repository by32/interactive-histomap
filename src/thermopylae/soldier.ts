import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { GroupDef } from './script'
import { FIRELIGHT, GLSL_FIRELIGHT } from './firelight'

// Forms follow late-Archaic Greek equipment and Herodotus 7.61 for Persian
// dress. These primitive figures show until the Blender models load.
export const FIGURE_SIZE = 1.6

/**
 * The joints the rig turns limbs about, in the page's scaled units: hips and
 * shoulders (y, z) and the weapon hand (x, y, z). These are the primitive
 * figures' joints; `useRig` swaps in the Blender models' own once they load.
 */
export const RIG = {
  rigHip: { value: new THREE.Vector2(0.78, 0).multiplyScalar(FIGURE_SIZE) },
  rigShoulder: { value: new THREE.Vector2(1.325, 0).multiplyScalar(FIGURE_SIZE) },
  rigHand: { value: new THREE.Vector3(-0.36, 1.1125, 0.075).multiplyScalar(FIGURE_SIZE) },
}
/**
 * A formation's accent as the Blender models wear it (models.py `muted`): its
 * legend colour desaturated and darkened to a plausible dye.
 */
export function accentColour(hex: number) {
  const c = new THREE.Color(hex)
  const grey = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
  return new THREE.Color(grey + (c.r - grey) * 0.72, grey + (c.g - grey) * 0.72, grey + (c.b - grey) * 0.72).multiplyScalar(0.72)
}

export interface RigJoints { hip: number[]; shoulder: number[]; hand: number[] }
export function useRig(joints: RigJoints) {
  RIG.rigHip.value.fromArray(joints.hip).multiplyScalar(FIGURE_SIZE)
  RIG.rigShoulder.value.fromArray(joints.shoulder).multiplyScalar(FIGURE_SIZE)
  RIG.rigHand.value.fromArray(joints.hand).multiplyScalar(FIGURE_SIZE)
}
const BRONZE = 0xb59057
const DARK_BRONZE = 0x78613e
const SKIN = 0xb38463
const LEATHER = 0x4b3426

/**
 * Herodotus (7.61-62) gives the Persians and Medes tunics "of many colours".
 * Under half of a levy wears its formation's own; the rest are madder, weld,
 * undyed wool, indigo, walnut, olive and a dull purple, all greyer than they
 * should look here: the grade brings colour back. Sent on to Blender.
 */
export const DYES = [0x774c3f, 0x8f7e55, 0x9e9178, 0x4a525c, 0x594b3d, 0x565a48, 0x584b4c]
export const OWN_DYE = 0.42
const GLSL_DYES = `vec3[${DYES.length}](${DYES.map((d) => `vec3(${new THREE.Color(d).toArray().map((v) => v.toFixed(4)).join(', ')})`).join(', ')})`

function part(g: THREE.BufferGeometry, colour: number, gait = 0, metal = 0) {
  const c = new THREE.Color(colour)
  const n = g.attributes.position.count
  const colours = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colours.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  g.setAttribute('gait', new THREE.BufferAttribute(new Float32Array(n).fill(gait), 1))
  g.setAttribute('metal', new THREE.BufferAttribute(new Float32Array(n).fill(metal), 1))
  g.setAttribute('weight', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1))
  return g.index ? g.toNonIndexed() : g
}

/**
 * Metres before the atlas exaggeration. Local +z is the soldier's front, so his
 * right is -x. The parts are laid out with the spear at +x and mirrored at the
 * end; every label stays with its limb (gait +1 is the leg on the spear side).
 */
export function soldierGeometry(group: GroupDef, detailed = false) {
  const pieces: THREE.BufferGeometry[] = []
  const greek = group.side === 'greek'
  const segments = detailed ? 10 : 5
  const add = (g: THREE.BufferGeometry, c: number, gait = 0, metal = 0) => pieces.push(part(g, c, gait, metal))
  const cylinder = (r1: number, r2: number, h: number, x: number, y: number, z: number) =>
    new THREE.CylinderGeometry(r1, r2, h, segments).translate(x, y, z)

  // Separate articulated legs and shoes. The vertex rig rotates about the hips.
  for (const side of [-1, 1]) {
    add(cylinder(0.09, 0.075, 0.70, side * 0.12, 0.42, 0), greek ? SKIN : group.color, side)
    add(new THREE.BoxGeometry(0.17, 0.09, 0.29).translate(side * 0.12, 0.07, 0.065), LEATHER, side)
    if (greek && detailed) add(cylinder(0.095, 0.075, 0.39, side * 0.12, 0.34, 0.015), BRONZE, side, 0.72)
  }
  add(cylinder(0.23, 0.30, 0.40, 0, 0.87, 0), group.color)
  add(cylinder(0.245, 0.215, 0.48, 0, 1.25, 0), greek ? 0xd6c9ac : group.color)
  add(new THREE.SphereGeometry(0.148, segments, detailed ? 8 : 4).scale(0.9, 1.15, 0.95).translate(0, 1.72, 0), SKIN)
  add(cylinder(0.085, 0.08, 0.13, 0, 1.53, 0), SKIN)

  // Arms and equipment share the arm rig, with a restrained walking counter-swing.
  for (const side of [-1, 1]) {
    add(cylinder(0.086, 0.065, 0.38, side * 0.30, 1.22, 0.025), greek ? SKIN : group.color, side * 2)
    add(new THREE.SphereGeometry(0.069, segments, 4).translate(side * 0.31, 1.00, 0.07), SKIN, side * 2)
  }

  if (greek) {
    // Corinthian dome, neck protection, cheek plates and narrow nose guard.
    add(new THREE.SphereGeometry(0.174, segments, detailed ? 8 : 4, 0, Math.PI * 2, 0, Math.PI * 0.55)
      .scale(0.98, 1.13, 1.07).translate(0, 1.76, 0), BRONZE, 0, 0.78)
    add(new THREE.CylinderGeometry(0.17, 0.195, 0.16, segments, 1, true, Math.PI * 0.45, Math.PI * 1.1)
      .translate(0, 1.69, -0.005), BRONZE, 0, 0.78)
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.10, 0.16, 0.045).rotateZ(side * -0.13)
        .translate(side * 0.114, 1.66, 0.11), BRONZE, 0, 0.78)
    }
    add(new THREE.BoxGeometry(0.028, 0.15, 0.035).translate(0, 1.72, 0.167), BRONZE, 0, 0.78)
    if (detailed) {
      // A low longitudinal horsehair crest, rather than a tall fantasy headdress.
      add(new THREE.TorusGeometry(0.20, 0.043, 4, 12, Math.PI).rotateY(Math.PI / 2)
        .translate(0, 1.89, 0), 0x342b25)
      for (const side of [-1, 1]) {
        add(new THREE.BoxGeometry(0.115, 0.065, 0.37).translate(side * 0.14, 1.49, 0), 0xe1d5b8)
      }
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2
        add(new THREE.BoxGeometry(0.105, 0.19, 0.025).rotateY(a)
          .translate(Math.sin(a) * 0.27, 0.98, Math.cos(a) * 0.27), 0xc3b696)
      }
    }
    // Convex, wood-cored round aspis with a bronze rim. No universal lambda.
    add(new THREE.SphereGeometry(0.46, detailed ? 20 : 10, detailed ? 10 : 5)
      .scale(1, 1, 0.19).translate(-0.34, 1.14, 0.31), DARK_BRONZE, -2, 0.5)
    if (detailed) {
      add(new THREE.TorusGeometry(0.447, 0.024, 4, 24).translate(-0.34, 1.14, 0.32), BRONZE, -2, 0.8)
      add(new THREE.CircleGeometry(0.32, 24).translate(-0.34, 1.14, 0.403), 0x6d3928, -2)
    }
    const spear = cylinder(0.018, 0.022, 2.42, 0, 0, 0).rotateX(-0.15).translate(0.36, 1.55, 0.08)
    add(spear, 0x6b4d2e, 3)
    add(new THREE.ConeGeometry(0.047, 0.22, 4).rotateX(-0.15).translate(0.36, 2.85, -0.11), 0x93958d, 3, 0.8)
    // The short blade is drawn only in the final fighting, when spears break.
    add(new THREE.BoxGeometry(.065,.55,.028).translate(.36,1.47,.10),0xb1b4aa,4,.85)
    add(new THREE.ConeGeometry(.044,.12,4).translate(.36,1.80,.10),0xb1b4aa,4,.85)
    add(new THREE.BoxGeometry(.13,.04,.05).translate(.36,1.19,.10),BRONZE,4,.7)
    if (detailed) add(new THREE.BoxGeometry(0.05, 0.52, 0.07).rotateZ(-0.25).translate(0.22, 0.88, -0.10), LEATHER)
  } else {
    // Soft tiara with an ear/neck flap, long sleeves, trousers and bow case.
    add(new THREE.SphereGeometry(0.17, segments, 5).scale(1, 1.5, 1.05)
      .rotateZ(-0.24).translate(0.025, 1.88, -0.015), 0x9c8964)
    add(new THREE.BoxGeometry(0.33, 0.17, 0.04).translate(0, 1.65, -0.10), 0x9c8964)
    add(cylinder(0.08, 0.07, 0.58, 0.22, 1.27, -0.21), LEATHER)
    const wicker = new THREE.BoxGeometry(0.46, 0.92, 0.055).translate(-0.30, 0.93, 0.32)
    add(wicker, 0xa78a50, -2)
    add(cylinder(0.017, 0.021, 1.80, 0.35, 1.37, 0.055), 0x785534, 3)
    add(new THREE.ConeGeometry(0.039, 0.16, 4).translate(0.35, 2.35, 0.055), 0x95928a, 3, 0.7)
    if (detailed) {
      for (let row = 0; row < 12; row++) {
        add(new THREE.BoxGeometry(0.47, 0.021, 0.017).translate(-0.30, 0.51 + row * 0.073, 0.357), 0xc4aa6e, -2)
      }
      for (let col = 0; col < 5; col++) {
        add(new THREE.BoxGeometry(0.013, 0.91, 0.014).translate(-0.51 + col * 0.105, 0.93, 0.367), 0x71603f, -2)
      }
      const bowPoints = Array.from({ length: 13 }, (_, i) => {
        const y = -0.57 + i / 12 * 1.14
        return new THREE.Vector3(0.26 + 0.13 * Math.cos(y * 3.1), 1.16 + y, -0.28)
      })
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bowPoints), 12, 0.016, 4, false), 0xb79760)
      for (let i = 0; i < 4; i++) add(cylinder(0.009, 0.009, 0.32, 0.18 + i * 0.028, 1.65, -0.23), 0xd3bc8e)
      add(new THREE.BoxGeometry(0.45, 0.035, 0.36).translate(0, 1.07, 0), 0xc5a363)
    }
  }
  const merged = mergeGeometries(pieces, false)!
  for (const p of pieces) p.dispose()
  merged.scale(-FIGURE_SIZE, FIGURE_SIZE, FIGURE_SIZE)
  // mirrored, so every triangle is wound the other way about
  for (const a of Object.values(merged.attributes) as THREE.BufferAttribute[]) {
    const n = a.itemSize, v = a.array
    for (let t = 0; t < v.length; t += n * 3) for (let k = 0; k < n; k++) {
      const swap = v[t + n + k]
      v[t + n + k] = v[t + 2 * n + k]
      v[t + 2 * n + k] = swap
    }
  }
  return merged
}

/**
 * The rig. One man differs from the next by his seed: how he carries his spear
 * when he stands, whether he fights overhand or underhand, how far he leans,
 * which way he falls. scripts/blender/common/armies.py `pose` is the same
 * arithmetic; change both together. Angles turn the (y, z) plane: positive
 * swings a hanging limb forward and up, negative tips an upright spear forward.
 */
const RIG_GLSL = `
      attribute float gait;
      attribute float metal;
      attribute float weight;
      // x: the man's own seed; y: how much he walks; z: his stride phase, radians
      attribute vec3 motion;
      // x: engaged; y: fallen; z: surrendered; w: spear broken, sword drawn
      attribute vec4 battle;
      varying float vMetal;
      varying vec3 vTint;
      varying float vTorch;${GLSL_FIRELIGHT}
      uniform float marchTime;
      // added to every man's stride phase: a clock where the phase is not the ground covered
      uniform float strideClock;
      uniform vec2 rigHip;
      uniform vec2 rigShoulder;
      uniform vec3 rigHand;
      mat2 joint(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
      void about(inout vec3 p, inout vec3 n, vec2 pivot, float a) {
        mat2 r = joint(a);
        p.yz = r * (p.yz - pivot) + pivot;
        n.yz = r * n.yz;
      }
      void rigFigure(inout vec3 p, inout vec3 n) {
        vec4 h = fract(motion.x * vec4(.7548777, .5698403, .3819660, .2360680) + vec4(0.0, 0.0, .25, .6));
        float rest = p.y;
        float phase = strideClock + motion.z + motion.x;
        float walk = motion.y, fight = battle.x, fall = battle.y;
        // a thrust is quick out and slow back, each man in his own time
        float beat = fract(marchTime * (.36 + .24 * h.x) + h.y * 5.0);
        float jab = smoothstep(0.0, .13, beat) * (1.0 - smoothstep(.2, .62, beat));
        float overhand = step(.42, h.w);
        // the weapon arm: underhand at the hip, overhand above the rim, or a sword cut
        float arm = mix(mix(-.35 + .6 * jab, 1.75 - .8 * jab, overhand), 1.6 - 1.45 * jab, battle.w) * fight;
        arm += -sin(phase) * .1 * walk;
        arm = mix(arm, .3 + 1.3 * h.y, fall) + 1.7 * battle.z;
        if (gait > 2.5) {
          float shown = (gait > 3.5 ? battle.w : 1.0 - battle.w) * (1.0 - battle.z);
          p = rigHand + (p - rigHand) * shown;
          float carry = (h.x - .5) * .2 - .08 * walk;
          float spear = mix(carry, mix(-1.46, -1.7, overhand) - .08 * jab, fight);
          float sword = mix(-.45, mix(.5, -1.7, jab), fight);
          // the weapon turns in the fist, and the fist goes where the arm takes it
          about(p, n, rigHand.yz, gait > 3.5 ? sword : spear);
          vec2 fist = joint(arm) * (rigHand.yz - rigShoulder) + rigShoulder;
          p.yz += fist - rigHand.yz;
        } else if (gait > 1.5) {
          about(p, n, rigShoulder, arm * weight);
        } else if (gait < -1.5) {
          float shield = fight * (.1 + .16 * h.z + .1 * jab) + sin(phase) * .06 * walk;
          about(p, n, rigShoulder, (mix(shield, h.w * .8, fall) + 1.7 * battle.z) * weight);
        } else if (gait != 0.0) {
          // cloth carries less than 1: it sways after the leg, and only the leg has a knee
          float side = sign(gait), follow = abs(gait);
          // the knee folds as the leg swings through, and gives a little in a fighting stance
          vec2 knee = vec2(rigHip.x * .53, rigHip.y + .02);
          float below = 1.0 - smoothstep(knee.x - .1, knee.x + .1, rest);
          float bend = max(0.0, cos(phase) * side) * 1.0 * walk + .1 * walk + .26 * fight;
          bend = mix(bend, 1.1 * fract(h.x * 3.0 + side * .3), fall);
          about(p, n, knee, -bend * below * smoothstep(.75, 1.0, follow) * weight);
          float swing = sin(phase) * side * .42 * walk - side * .3 * fight - side * .07 * h.z * (1.0 - walk);
          swing = mix(swing, side * (h.x - .35) * .7 + .15, fall);
          about(p, n, rigHip, swing * follow * weight);
        } else if (rest < rigHip.x) {
          // skirts and robes part and swing with the stride instead of gliding
          float hang = (rigHip.x - rest) / rigHip.x * walk;
          p.z = p.z * (1.0 + .55 * abs(sin(phase)) * hang) - sin(phase) * .07 * hang * sign(p.x);
        }
        // leaning into the blow from the hips, braced on the back foot
        float torso = gait == 0.0 || abs(gait) > 1.5 ? smoothstep(rigHip.x - .12, rigHip.x + .3, max(rest, abs(gait) > 1.5 ? 9.0 : 0.0)) : 0.0;
        float lean = fight * (.08 + .17 * jab + .06 * h.z) + .06 * walk + (h.y - .5) * .05 + sin(marchTime * 1.3 + motion.x) * .008;
        about(p, n, rigHip, -lean * torso * (1.0 - fall));
        p.y += (1.0 + cos(2.0 * phase)) * .035 * walk - .05 * fight;
        p.z += (.3 * jab - .06 + sin(marchTime * 1.1 + motion.x) * .07) * fight;
        p.x += sin(marchTime * .7 + motion.x * 1.7) * .06 * fight;
        // struck down: he drops at the knees and goes over, forward, back or to one side
        float way = (h.z - .5) * 5.4;
        vec2 d = vec2(sin(way), cos(way));
        float a = fall * 1.5, c = cos(a), s = sin(a);
        float along = dot(p.xz, d), nalong = dot(n.xz, d);
        p.xz += d * (along * (c - 1.0) + p.y * s);
        p.y = p.y * c - along * s;
        n.xz += d * (nalong * (c - 1.0) + n.y * s);
        n.y = n.y * c - nalong * s;
        p.y += fall * .3 - sin(fall * 3.14159) * .3 * smoothstep(0.0, 1.0, rest);
        p.xz -= d * fall * 1.1;
        // no two men the same height
        p *= .95 + .1 * fract(h.x * 7.0 + h.y * 3.0);
      }`
/** The colour pass and shadow pass use exactly the same joint deformation. */
function rigShader(vertex: string, shadow = false) {
    vertex = vertex.replace('#include <common>', `#include <common>${RIG_GLSL}`)
    if (!shadow) vertex = vertex.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vec3 posed = position;
      rigFigure(posed, objectNormal);`)
    vertex = vertex.replace('#include <begin_vertex>', `#include <begin_vertex>
      ${shadow ? 'vec3 posed = position, unused = vec3(0.0, 1.0, 0.0); rigFigure(posed, unused);' : ''}
      transformed = posed;
      vMetal = metal;
      // each soldier's own dye and complexion: a stable hash of his seed
      float tone = .76 + .46 * fract(motion.x * .7548777);
      float warm = (fract(motion.x * .5698403) - .5) * .2;
      vTint = tone * vec3(1.0 + warm, 1.0, 1.0 - warm);
      ${shadow ? '' : `if (metal < -.5) {
        // a levy's tunic (-1) and trousers (-2), each man's his own
        bool legs = metal < -1.5;
        vec2 lot = fract(motion.x * vec2(.7071068, .4142136));
        float own = fract(dot(lot, legs ? vec2(37.1, 53.9) : vec2(43.7, 27.3)));
        float pick = fract(dot(lot, legs ? vec2(71.3, 19.7) : vec2(61.3, 89.9)));
        vec3 dyes[${DYES.length}] = ${GLSL_DYES};
        if (own > ${OWN_DYE}) vColor.rgb = dyes[int(pick * ${DYES.length}.0)] * (legs ? .55 : 1.0);
      }`}
      ${shadow ? '' : `// the torches and camp fires about him: brighter on the side the light comes from
      vTorch = fireAt(instanceMatrix[3].xz);
      if (vTorch > 0.0) {
        vec2 at = instanceMatrix[3].xz, e = vec2(1.5, 0.0);
        vec2 rise = vec2(fireAt(at + e.xy) - fireAt(at - e.xy), fireAt(at + e.yx) - fireAt(at - e.yx)) / vTorch;
        vec3 flame = normalize(vec3(rise.x * 2.5, .6, rise.y * 2.5));
        vTorch *= (.2 + .8 * max(0.0, dot(normalize(mat3(instanceMatrix) * objectNormal), flame)))
          * mix(.45, 1.0, smoothstep(.2, 2.0, posed.y)) * (.85 + .15 * sin(marchTime * 9.0 + motion.x) * sin(marchTime * 5.3 + motion.x * 2.0));
      }`}`)
    return vertex
}

/** A man covers this much ground, metres, in one full cycle of his legs (two steps). */
export const STRIDE = 2.4

export function soldierDepthMaterial(time: {value:number}, stride: {value:number}) {
  const material=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking})
  material.onBeforeCompile=shader=>{Object.assign(shader.uniforms,RIG,{marchTime:time,strideClock:stride});shader.vertexShader=rigShader(shader.vertexShader,true)}
  material.customProgramCacheKey=()=> 'thermopylae-battle-depth-v8'
  return material
}

/** Walking, combat poses and the different reflectance of bronze and cloth. */
export function soldierMaterial(time: { value: number }, stride: { value: number }) {
  // a shield is a shell: seen from behind, its hollow has to be drawn
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.83, metalness: 0.1, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, RIG, FIRELIGHT, { marchTime: time, strideClock: stride })
    shader.vertexShader = rigShader(shader.vertexShader)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMetal;\nvarying vec3 vTint;\nvarying float vTorch;')
    // dyes and skin vary from man to man; bronze a little less
    // a distant man's triangles are smaller than a pixel, and what is interpolated
    // over them strays far outside its range: hold it there, or he sparks and blacks out
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat metalHere = clamp(vMetal, 0.0, 1.0);\ndiffuseColor.rgb = clamp(diffuseColor.rgb * mix(vec3(1.0), vTint, 1.0 - .7 * metalHere), 0.0, 1.0);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.89, .5, metalHere);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, .46, .16) * clamp(vTorch, 0.0, 1.6) * .9;')
    // a glint off a spearhead the size of a pixel must not bloom into a flare
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nfloat sum = gl_FragColor.r + gl_FragColor.g + gl_FragColor.b;\ngl_FragColor.rgb = sum >= 0.0 && sum < 1e3 ? clamp(gl_FragColor.rgb, 0.0, 2.0) : vec3(.12, .1, .08);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metalHere;')
  }
  material.customProgramCacheKey = () => 'thermopylae-battle-v14'
  return material
}
