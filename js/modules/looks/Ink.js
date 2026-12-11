import * as THREE from 'three';
import { lookColor, blendColors } from './color.js';
import { paintedSheet, coverView, NOISE_GLSL } from './shader.js';

const STEP = 1 / 60; // the scene is stepped at a fixed rate

// Ink in water: soft clouds of color that fold into themselves. The louder
// the music the more ink there is and the faster it moves; bass folds it
// harder, and kicks push a surge through it.
const FRAGMENT = `
uniform float uTime;
uniform float uScale;
uniform float uFold;
uniform float uAmount;
uniform float uEdge;
uniform vec3 uFirst;
uniform vec3 uSecond;
${NOISE_GLSL}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * uScale;

  // Noise bent by noise bent by noise: the folds of ink in water
  vec2 q = vec2(fbm(p + uTime * 0.11), fbm(p + vec2(5.2, 1.3) - uTime * 0.09));
  vec2 r = vec2(fbm(p + uFold * q + vec2(1.7, 9.2) + uTime * 0.05), fbm(p + uFold * q + vec2(8.3, 2.8) - uTime * 0.04));
  float density = fbm(p + uFold * r);

  float ink = smoothstep(uAmount - uEdge, uAmount + uEdge, density);
  vec3 color = mix(uFirst, uSecond, clamp(length(r - 0.5) * 2.2, 0.0, 1.0));
  color *= 0.55 + 0.9 * density;
  gl_FragColor = vec4(color, ink);
}
`;

class InkLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.time = Math.random() * 100; // a different pour each time
    this.amount = 0.55;
    this.sheet = paintedSheet(FRAGMENT, {
      uTime: { value: 0 },
      uScale: { value: 3 },
      uFold: { value: 2 },
      uAmount: { value: 0.55 },
      uEdge: { value: 0.1 },
      uFirst: { value: new THREE.Color() },
      uSecond: { value: new THREE.Color() },
    });
    group.add(this.sheet);
  }

  update({ now, audio, view, hue }) {
    this.group.scale.setScalar(1); // fills the frame; Zoom doesn't apply
    coverView(this.sheet, view);
    const uniforms = this.sheet.material.uniforms;
    const { params } = this;
    const loud = audio ? audio.avg : 0;
    const bass = audio ? audio.bass : 0;
    const kick = audio ? audio.kick : 0;

    this.time += STEP * params.speed * (0.25 + 1.6 * loud + 1.2 * kick);
    // More of the frame fills with ink as the music gets louder
    const amount = 0.62 - params.amount * (0.12 + 0.2 * loud + 0.08 * kick);
    this.amount += (amount - this.amount) * 0.15;

    uniforms.uTime.value = this.time;
    uniforms.uScale.value = params.scale;
    uniforms.uFold.value = 1.6 + 2.6 * bass;
    uniforms.uAmount.value = this.amount;
    uniforms.uEdge.value = params.soft ? 0.14 : 0.012;
    lookColor(this.palette, 0, hue, now, uniforms.uFirst.value);
    lookColor(this.palette, 1, hue, now, uniforms.uSecond.value);
  }

  dispose() {
    this.sheet.geometry.dispose();
    this.sheet.material.dispose();
  }
}

export default {
  id: 'Ink',
  name: 'Ink',
  params: [
    { id: 'scale', label: 'Scale', type: 'range', min: 1, max: 8, step: 0.5, default: 3 },
    { id: 'speed', label: 'Speed', type: 'range', min: 0.2, max: 3, step: 0.1, default: 1 },
    { id: 'amount', label: 'Amount of Ink', type: 'range', min: 0.3, max: 2, step: 0.1, default: 1 },
    { id: 'soft', label: 'Soft Edges', type: 'toggle', default: true },
  ],
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ scale: pick([2, 3, 4.5, 6]), speed: pick([0.6, 1, 1.6]), amount: pick([0.7, 1, 1.4]), soft: Math.random() < 0.6 }),
  create: (context) => new InkLook(context),
};
