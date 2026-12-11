import * as THREE from 'three';
import { lookColor, blendColors, settle } from './color.js';

const STEP = 1 / 60; // the scene is stepped at a fixed rate
const _color = new THREE.Color();

// Thousands of short streaks carried along an invisible, slowly shifting
// current. Each streak listens to one slice of the spectrum, lows to highs:
// it runs faster and glows brighter with its slice, and kicks give the
// whole current a shove.
class FlowLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    const count = (this.count = params.count);
    this.levels = new Float32Array(64);
    this.started = null;

    // Position in units of half the frame (so -1..1 is the visible area
    // whatever its shape), and seconds left before starting again elsewhere
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.life = new Float32Array(count);
    for (let i = 0; i < count; i++) this.spawn(i, Math.random());

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }

  spawn(i, lifeLeft = 1) {
    this.x[i] = Math.random() * 2.2 - 1.1;
    this.y[i] = Math.random() * 2.2 - 1.1;
    this.life[i] = (2 + Math.random() * 5) * lifeLeft;
  }

  update({ now, audio, view, baseScale, scale, hue }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.08));

    const { count, levels, x, y, life, params } = this;
    if (audio?.analysis) audio.analysis.spectrumAt(audio.time, levels);
    else settle(levels);
    const kick = audio ? audio.kick : 0;
    const bass = audio ? audio.bass : 0;

    this.started ??= now;
    const seconds = (now - this.started) / 1000;
    const halfWidth = view.width / 2;
    const halfHeight = view.height / 2;
    const aspect = view.width / view.height;
    const detail = params.swirl * 1.6;
    const turn = Math.PI * (1 + bass * 0.4);

    const position = this.mesh.geometry.attributes.position;
    const color = this.mesh.geometry.attributes.color;
    for (let i = 0; i < count; i++) {
      const band = i / (count - 1 || 1);
      const level = levels[Math.round(band * (levels.length - 1))];

      // The current's direction here and now. Measured in the frame's own
      // proportions so the pattern isn't stretched on a wide or tall frame.
      const fx = x[i] * aspect * detail;
      const fy = y[i] * detail;
      const angle = turn * (
        Math.sin(fx * 1.1 + seconds * 0.21) +
        Math.cos(fy * 1.4 - seconds * 0.17) +
        Math.sin((fx + fy) * 0.7 + seconds * 0.11)
      );
      const speed = params.speed * (0.07 + level * 0.5 + kick * 0.35);
      const dx = (Math.cos(angle) * speed * STEP) / aspect;
      const dy = Math.sin(angle) * speed * STEP;

      x[i] += dx;
      y[i] += dy;
      life[i] -= STEP;
      if (life[i] <= 0 || Math.abs(x[i]) > 1.15 || Math.abs(y[i]) > 1.15) {
        this.spawn(i);
        // No streak across the jump
        position.setXYZ(i * 2, 0, 0, 0);
        position.setXYZ(i * 2 + 1, 0, 0, 0);
        continue;
      }

      // Head at the particle, tail back the way it came
      position.setXYZ(i * 2, x[i] * halfWidth, y[i] * halfHeight, 0);
      position.setXYZ(i * 2 + 1, (x[i] - dx * params.streak) * halfWidth, (y[i] - dy * params.streak) * halfHeight, 0);
      // Fading in after it appears and out before it goes
      const fade = Math.min(1, life[i] * 2);
      lookColor(this.palette, band, hue, now, _color).multiplyScalar((0.18 + 0.9 * level) * fade);
      color.setXYZ(i * 2, _color.r, _color.g, _color.b);
      color.setXYZ(i * 2 + 1, _color.r * 0.15, _color.g * 0.15, _color.b * 0.15);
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
  id: 'Flow',
  name: 'Flow Field',
  params: [
    { id: 'count', label: 'Streaks', type: 'range', min: 500, max: 8000, step: 500, default: 3500, showValue: true },
    { id: 'speed', label: 'Speed', type: 'range', min: 0.2, max: 3, step: 0.1, default: 1 },
    { id: 'swirl', label: 'Swirl', type: 'range', min: 0.3, max: 3, step: 0.1, default: 1 },
    { id: 'streak', label: 'Streak Length', type: 'range', min: 1, max: 12, step: 1, default: 5 },
  ],
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ count: pick([2000, 3500, 5000, 8000]), speed: pick([0.7, 1, 1.5]), swirl: pick([0.6, 1, 1.6, 2.4]), streak: pick([3, 5, 8]) }),
  create: (context) => new FlowLook(context),
};
