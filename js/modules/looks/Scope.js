import * as THREE from 'three';
import { lookColor, blendColors, settle } from './color.js';

const POINTS = 512;
const _color = new THREE.Color();

// The waveform itself, as an oscilloscope draws it: a line across the frame,
// or wrapped into a circle.
class ScopeLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.isCircle = params.shape === 'Circle';
    this.wave = new Float32Array(POINTS);
    this.centre = new Float32Array(POINTS * 2);

    // A ribbon: two vertices per point, so the line has a width (GL lines
    // are always one pixel)
    const segments = this.isCircle ? POINTS : POINTS - 1;
    const index = new Uint16Array(segments * 6);
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = ((i + 1) % POINTS) * 2;
      index.set([a, a + 1, b, a + 1, b + 1, b], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));

    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }

  update({ now, audio, view, baseScale, scale, hue, rotationSpeed }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.12));

    const { wave, centre, params, isCircle } = this;
    if (audio?.analysis) audio.analysis.waveAt(audio.time, params.span / 1000, wave);
    else settle(wave);

    const short = Math.min(view.width, view.height);
    if (isCircle) {
      this.mesh.rotation.z += rotationSpeed * 0.3;
      const radius = short * 0.26;
      for (let i = 0; i < POINTS; i++) {
        // Fade the ends so the circle closes without a step
        const taper = Math.min(1, i / 24, (POINTS - 1 - i) / 24);
        const r = radius + wave[i] * taper * short * 0.14;
        const angle = Math.PI / 2 - (i / POINTS) * Math.PI * 2;
        centre[i * 2] = Math.cos(angle) * r;
        centre[i * 2 + 1] = Math.sin(angle) * r;
      }
    } else {
      for (let i = 0; i < POINTS; i++) {
        centre[i * 2] = (i / (POINTS - 1) - 0.5) * view.width * 0.92;
        centre[i * 2 + 1] = wave[i] * view.height * 0.3;
      }
    }

    // Widen the centre line into a ribbon, at right angles to its direction
    const half = (params.thickness * view.height) / 1000;
    const position = this.mesh.geometry.attributes.position;
    const color = this.mesh.geometry.attributes.color;
    for (let i = 0; i < POINTS; i++) {
      const before = isCircle ? (i + POINTS - 1) % POINTS : Math.max(0, i - 1);
      const after = isCircle ? (i + 1) % POINTS : Math.min(POINTS - 1, i + 1);
      const dx = centre[after * 2] - centre[before * 2];
      const dy = centre[after * 2 + 1] - centre[before * 2 + 1];
      const length = Math.hypot(dx, dy) || 1;
      const nx = (-dy / length) * half;
      const ny = (dx / length) * half;
      const x = centre[i * 2];
      const y = centre[i * 2 + 1];
      position.setXYZ(i * 2, x + nx, y + ny, 0);
      position.setXYZ(i * 2 + 1, x - nx, y - ny, 0);

      lookColor(this.palette, i / (POINTS - 1), hue, now, _color);
      color.setXYZ(i * 2, _color.r, _color.g, _color.b);
      color.setXYZ(i * 2 + 1, _color.r, _color.g, _color.b);
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export default {
  id: 'Scope',
  name: 'Oscilloscope',
  params: [
    {
      id: 'shape', label: 'Arrangement', type: 'select', default: 'Line',
      options: [{ value: 'Line', label: 'Line' }, { value: 'Circle', label: 'Circle' }],
    },
    { id: 'span', label: 'Time Shown (ms)', type: 'range', min: 10, max: 120, step: 5, default: 40, showValue: true },
    { id: 'thickness', label: 'Line Weight', type: 'range', min: 1, max: 12, step: 1, default: 3 },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: (p) => p.shape === 'Circle',
  randomize: ({ pick }) => ({ shape: pick(['Line', 'Line', 'Circle']), span: pick([20, 40, 60, 90]), thickness: pick([2, 3, 4, 6]) }),
  create: (context) => new ScopeLook(context),
};
