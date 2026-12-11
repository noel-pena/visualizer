import * as THREE from 'three';

// A sheet across the whole frame (or cell) that a fragment shader paints,
// pixel by pixel. The shader gets `vUv` (0..1 across and up), `uAspect`
// (width / height) and whatever `uniforms` it is given, and writes
// gl_FragColor with alpha: where alpha is 0 the background shows through.
// Colors are in the renderer's working (linear) space, as THREE.Color holds
// them; the output pass converts for the screen.
export function paintedSheet(fragmentShader, uniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uAspect: { value: 1 }, ...uniforms },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uAspect;\n${fragmentShader}`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.frustumCulled = false;
  return mesh;
}

// Lay the sheet over the visible area
export function coverView(mesh, view) {
  mesh.scale.set(view.width, view.height, 1);
  mesh.material.uniforms.uAspect.value = view.width / view.height;
}

// Shared by shaders that need randomness or smooth noise
export const NOISE_GLSL = `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0;
  float weight = 0.5;
  for (int i = 0; i < 4; i++) {
    value += weight * noise(p);
    p = p * 2.02 + vec2(17.0, 9.0);
    weight *= 0.5;
  }
  return value;
}
`;
