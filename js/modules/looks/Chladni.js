import * as THREE from 'three';
import { lookColor, blendColors } from './color.js';
import { paintedSheet, coverView, NOISE_GLSL } from './shader.js';

const SPECTRUM = 32;

// Sand on a vibrating plate. Sprinkle sand on a metal plate and bow its
// edge, and the sand gathers along the lines that stay still, in a figure
// that depends on the pitch. Here the figure follows the music: its
// complexity rises with how bright the sound is, and hits make the sand jump.
const FRAGMENT = `
uniform vec2 uModes;
uniform float uWeight;
uniform float uJump;
uniform float uGrain;
uniform float uPlate;
uniform vec3 uInner;
uniform vec3 uOuter;
${NOISE_GLSL}
const float PI = 3.14159265;

void main() {
  // -1..1 up the frame, the same scale across so the figure isn't stretched
  vec2 p = (vUv - 0.5) * 2.0 * vec2(uAspect, 1.0);
  if (uPlate > 0.5) {
    p /= 0.86 * min(uAspect, 1.0);
    if (abs(p.x) > 1.0 || abs(p.y) > 1.0) discard;
  }

  // How far the plate moves here; sand collects where it doesn't
  float movement = cos(uModes.x * PI * p.x) * cos(uModes.y * PI * p.y) - cos(uModes.y * PI * p.x) * cos(uModes.x * PI * p.y);
  float speck = hash(floor(gl_FragCoord.xy / 2.0));
  movement += (speck - 0.5) * uJump;

  float sand = smoothstep(uWeight, 0.0, abs(movement));
  sand *= mix(1.0, 0.35 + 0.65 * speck, uGrain);
  vec3 color = mix(uInner, uOuter, clamp(length(p) * 0.75, 0.0, 1.0));
  gl_FragColor = vec4(color * (0.6 + 0.6 * sand), sand);
}
`;

class ChladniLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.spectrum = new Float32Array(SPECTRUM);
    this.modes = new THREE.Vector2(2, 3);
    this.started = null;
    this.sheet = paintedSheet(FRAGMENT, {
      uModes: { value: this.modes },
      uWeight: { value: 0.1 },
      uJump: { value: 0 },
      uGrain: { value: params.grain ? 1 : 0 },
      uPlate: { value: params.shape === 'Plate' ? 1 : 0 },
      uInner: { value: new THREE.Color() },
      uOuter: { value: new THREE.Color() },
    });
    group.add(this.sheet);
  }

  update({ now, audio, view, hue }) {
    this.group.scale.setScalar(1); // fills the frame; Zoom doesn't apply
    coverView(this.sheet, view);
    const uniforms = this.sheet.material.uniforms;
    const { params, spectrum } = this;

    // Brightness of the sound: where along the spectrum its weight sits
    let brightness = 0.3;
    let loud = 0;
    if (audio?.analysis) {
      audio.analysis.spectrumAt(audio.time, spectrum);
      let total = 0;
      let weighted = 0;
      for (let i = 0; i < SPECTRUM; i++) {
        total += spectrum[i];
        weighted += spectrum[i] * (i / (SPECTRUM - 1));
      }
      if (total > 0.01) brightness = weighted / total;
      loud = audio.avg;
    }

    // The figure eases towards the one the sound calls for, and never quite
    // rests, so a held chord still breathes
    this.started ??= now;
    const seconds = (now - this.started) / 1000;
    const low = audio ? audio.bass : 0;
    const across = 1 + params.complexity * (1 + 5 * brightness + 0.25 * Math.sin(seconds * 0.23));
    const up = 1 + params.complexity * (0.6 + 3 * low + 2.5 * loud + 0.25 * Math.cos(seconds * 0.17));
    this.modes.x += (across - this.modes.x) * 0.06;
    this.modes.y += (up - this.modes.y) * 0.06;

    uniforms.uWeight.value = params.weight * (0.7 + 0.8 * loud);
    uniforms.uJump.value = audio ? audio.kick * 0.9 : 0;
    lookColor(this.palette, 0, hue, now, uniforms.uInner.value);
    lookColor(this.palette, 1, hue, now, uniforms.uOuter.value);
  }

  dispose() {
    this.sheet.geometry.dispose();
    this.sheet.material.dispose();
  }
}

export default {
  id: 'Chladni',
  name: 'Sand Plate',
  params: [
    {
      id: 'shape', label: 'Arrangement', type: 'select', default: 'Fill',
      options: [{ value: 'Fill', label: 'Fill the Frame' }, { value: 'Plate', label: 'Square Plate' }],
    },
    { id: 'complexity', label: 'Complexity', type: 'range', min: 0.3, max: 2.5, step: 0.1, default: 1 },
    { id: 'weight', label: 'Line Weight', type: 'range', min: 0.03, max: 0.4, step: 0.01, default: 0.12 },
    { id: 'grain', label: 'Grain', type: 'toggle', default: true },
  ],
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ shape: pick(['Fill', 'Fill', 'Plate']), complexity: pick([0.6, 1, 1.5, 2]), weight: pick([0.08, 0.12, 0.2]), grain: Math.random() < 0.7 }),
  create: (context) => new ChladniLook(context),
};
