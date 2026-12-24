/**
 * The finish, over the tone-mapped picture: a little contrast and colour back
 * into AgX's soft response, warm lights over cool shadows, corners held down.
 * scripts/blender/common/finish.py's grade() repeats it for the renders.
 */
export const GRADE = {
  name: 'grade',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec3 c = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), .5);
      float l = dot(c, vec3(.2126, .7152, .0722));
      // the eye loses colour in the dark
      c = mix(vec3(l), c, mix(.72, 1.22, smoothstep(.03, .3, l)));
      c += mix(vec3(-.008, .0, .016), vec3(.006, .002, -.004), smoothstep(.15, .75, l));
      vec2 q = (vUv - .5) * vec2(1.05, 1.0);
      c *= 1.0 - .55 * dot(q, q) * smoothstep(.25, .75, length(q));
      // The edges of leaves reach here partly see-through (alpha to coverage), and
      // a browser would lay them over the page: every tuft had a bright outline.
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
}
