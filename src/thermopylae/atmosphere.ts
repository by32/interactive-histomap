import * as THREE from 'three'
import { shoreline, modernShore, EXTENT } from './terrain'
import type { LightPreset } from './scene'

/** the sea's tiles a side: 300 m each */
export const SEA_TILES = 200

export function flowingWater() {
  const time = { value: 0 }
  const modern = { value: 0 }
  // Store both coastlines in one linearly filtered, 16-bit-per-coast texture.
  // Foam belongs to the water shader: no almost-coplanar transparent overlay.
  const samples = 2048
  const data = new Uint8Array(samples * 4)
  for (let i = 0; i < samples; i++) {
    const x = EXTENT.xMin + i / (samples - 1) * (EXTENT.xMax - EXTENT.xMin)
    for (const [j, coast] of [shoreline(x), modernShore(x)].entries()) {
      const value = Math.round((coast + 6000) / 9000 * 65535)
      data[i * 4 + j * 2] = value >> 8
      data[i * 4 + j * 2 + 1] = value & 255
    }
  }
  const coastMap = new THREE.DataTexture(data, samples, 1, THREE.RGBAFormat)
  coastMap.minFilter = coastMap.magFilter = THREE.LinearFilter
  coastMap.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({ color: 0x28736e, roughness: 0.48, metalness: 0.12 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = time
    shader.uniforms.coastMap = { value: coastMap }
    shader.uniforms.modernCoast = modern
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWater;')
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = (modelMatrix * vec4(position,1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWater;
      uniform float waterTime;
      uniform sampler2D coastMap;
      uniform float modernCoast;
      // Average away ripples smaller than a pixel rather than letting specular
      // highlights shimmer as the camera or adaptive pixel ratio changes.
      float filteredCos(float phase) { return cos(phase) * (1.0 - smoothstep(.7, 3.0, fwidth(phase))); }
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      // a gentle warp keeps the wave trains from ruling straight lines, and far
      // off, where a pixel covers metres of sea, ripples give way to a calm
      // surface instead of drawing regular stripes across it
      vec2 p = vWater.xz + 16.0 * sin(vWater.zx * vec2(.021, .017) + vec2(1.7, 4.1)) + 5.0 * sin(vWater.zx * vec2(.061, .053));
      float t = waterTime;
      float calm = 1.0 - smoothstep(150.0, 600.0, distance(cameraPosition, vWater));
      // several short wave trains from different quarters: a choppy gulf, never ruled lines of glitter
      float waveX = (filteredCos(p.x*.14 + p.y*.07 + t*.7)*.012 + filteredCos(p.x*.63-p.y*.21+t*1.2)*.011
        + filteredCos(p.x*.31+p.y*.37-t*.8)*.009 + filteredCos(-p.x*.43+p.y*.19+t*1.1)*.008) * calm;
      float waveZ = (filteredCos(p.y*.18-p.x*.04+t*.6)*.011 + filteredCos(p.y*.49+p.x*.29-t*.9)*.010
        + filteredCos(p.y*.27-p.x*.33+t*.95)*.009 + filteredCos(p.y*.58+p.x*.11-t*1.3)*.007) * calm;
      normal = normalize((viewMatrix * vec4(-waveX, 1.0, -waveZ, 0.0)).xyz);
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float coastU = clamp((vWater.x + 3600.0) / 6600.0, 0.0, 1.0);
      vec4 encoded = texture2D(coastMap, vec2((coastU * 2047.0 + .5) / 2048.0, .5));
      vec2 pair = mix(encoded.rg, encoded.ba, modernCoast);
      float coastZ = dot(pair, vec2(256.0, 1.0)) * (255.0 / 65535.0) * 9000.0 - 6000.0;
      float offshore = coastZ - vWater.z;
      float footprint = max(1.0, fwidth(offshore));
      float shoreWidth = 4.5 + footprint;
      float foam = (1.0 - smoothstep(1.5, shoreWidth, abs(offshore - 4.0))) * (4.5 / shoreWidth);
      foam *= .30 + .04 * filteredCos(vWater.x * .055 + waterTime * .38) + .03 * filteredCos(vWater.x * .0213 - waterTime * .23);
      float inMap = step(-3600.0, vWater.x) * step(vWater.x, 3000.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19,.40,.34), (1.0 - smoothstep(0.0,45.0,offshore)) * .35 * inMap);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.64,.73,.63), foam * inMap);
    `)
  }
  material.customProgramCacheKey = () => 'water-integrated-coast-v6'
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

/** Round, soft-edged points. Additive for sparse lights (camp fires); a torch
 * column blends normally, or distant torches stack into a flare. */
export function softenPoints(material: THREE.PointsMaterial, additive = true) {
  material.blending=additive ? THREE.AdditiveBlending : THREE.NormalBlending
  material.onBeforeCompile=(shader)=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float radius=length(gl_PointCoord-.5)*2.0;
      if(radius>1.0) discard;
      diffuseColor.a *= pow(1.0-radius,2.0);
      diffuseColor.rgb *= 1.0 + 2.0*pow(1.0-radius,8.0);`)
  }
}

export function focusLight(light: THREE.DirectionalLight, target: THREE.Vector3, eye: THREE.Vector3, preset: LightPreset) {
  const radius=THREE.MathUtils.clamp(eye.distanceTo(target)*.7,95,1400)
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
  // a texel and a half of slack: enough that nothing shadows itself, never a man's height
  const texel=2*radius/light.shadow.mapSize.x
  light.shadow.bias=-Math.max(SHADOW_GAP,1.5*texel)/(c.far-c.near)
  light.shadow.normalBias=texel
}

/** metres between a caster and the shadow it may leave out, at most */
export const SHADOW_GAP=.05
