import * as THREE from 'three';
import { lookColor, blendColors, settle } from './color.js';

const SEGMENTS = 180; // per ring
const _color = new THREE.Color();

// Concentric rings, one per slice of the spectrum from lows (inside) to highs
// (outside). Each swells with its slice and ripples with the waveform; kicks
// push them all outward.
class RingsLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.rings = params.rings;
    this.levels = new Float32Array(this.rings);
    this.wave = new Float32Array(SEGMENTS);

    const index = new Uint16Array(this.rings * SEGMENTS * 2);
    let n = 0;
    for (let ring = 0; ring < this.rings; ring++) {
      for (let i = 0; i < SEGMENTS; i++) {
        index[n++] = ring * SEGMENTS + i;
        index[n++] = ring * SEGMENTS + ((i + 1) % SEGMENTS);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.rings * SEGMENTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.rings * SEGMENTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));

    this.mesh = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }

  update({ now, audio, view, baseScale, scale, hue, rotationSpeed }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.12));
    this.mesh.rotation.z += rotationSpeed * 0.4;

    const { rings, levels, wave, params } = this;
    if (audio?.analysis) {
      audio.analysis.spectrumAt(audio.time, levels);
      audio.analysis.waveAt(audio.time, 0.06, wave);
    } else {
      settle(levels);
      settle(wave);
    }
    const kick = audio ? audio.kick : 0;

    const short = Math.min(view.width, view.height);
    const inner = short * 0.07;
    const spacing = (short * 0.38 - inner) / (rings - 1 || 1);
    const position = this.mesh.geometry.attributes.position;
    const color = this.mesh.geometry.attributes.color;

    for (let ring = 0; ring < rings; ring++) {
      const level = levels[ring];
      const radius = (inner + ring * spacing) * (1 + kick * 0.1) + level * spacing * 0.4;
      const ripple = params.wobble * (0.2 + 0.8 * level) * spacing * 1.8;
      const offset = ring * 37; // each ring reads the wave from a different point
      lookColor(this.palette, ring / (rings - 1 || 1), hue, now, _color).multiplyScalar(0.12 + 0.88 * level * level);

      for (let i = 0; i < SEGMENTS; i++) {
        // Fade the ends of the wave so the ring closes without a step
        const taper = Math.min(1, i / 12, (SEGMENTS - 1 - i) / 12);
        const r = radius + wave[i] * taper * ripple;
        const angle = ((i + offset) / SEGMENTS) * Math.PI * 2;
        const vertex = ring * SEGMENTS + i;
        position.setXYZ(vertex, Math.cos(angle) * r, Math.sin(angle) * r, 0);
        color.setXYZ(vertex, _color.r, _color.g, _color.b);
      }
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
  id: 'Rings',
  name: 'Pulse Rings',
  params: [
    { id: 'rings', label: 'Rings', type: 'range', min: 3, max: 24, step: 1, default: 7, showValue: true },
    { id: 'wobble', label: 'Ripple', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5 },
  ],
  needsTrack: true,
  colors: blendColors,
  randomize: ({ pick }) => ({ rings: pick([5, 7, 9, 12, 18]), wobble: pick([0, 0.3, 0.5, 0.8]) }),
  create: (context) => new RingsLook(context),
};
