import * as THREE from 'three';
import { lookColor, blendColors, recede, strokeMesh, colorStroke, lift } from './color.js';

const STROKES_PER_TURN = 180;
const _color = new THREE.Color();
const _held = new THREE.Color();

// The whole track wound into a spiral like the groove of a record: it starts
// at the outer edge and plays inward, and the groove is as wide as the music
// is loud. Made to be saved as a still; during playback the part already
// heard can stand out from the rest.
class SpiralLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.strokes = params.turns * STROKES_PER_TURN;
    this.drawn = null;

    this.mesh = strokeMesh(this.strokes);
    this.mesh.visible = false;
    group.add(this.mesh);
  }

  layOut(analysis, view) {
    const { strokes, params } = this;
    const outline = analysis.envelope(strokes);
    const short = Math.min(view.width, view.height);
    const outer = short * 0.43;
    const inner = short * 0.07;
    const spacing = (outer - inner) / params.turns;
    const position = this.mesh.geometry.attributes.position;
    for (let n = 0; n < strokes; n++) {
      const through = n / strokes;
      const radius = outer - (outer - inner) * through;
      const angle = Math.PI / 2 - through * params.turns * Math.PI * 2; // clockwise from the top
      const loudness = Math.max(lift(Math.max(outline[n * 2 + 1], -outline[n * 2])), 0.04);
      const half = loudness * spacing * 0.5 * params.width;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Each stroke lies across the groove, as wide as its share of the turn
      const side = ((Math.PI * radius) / STROKES_PER_TURN) * params.weight;
      const sx = -sin * side;
      const sy = cos * side;
      position.setXYZ(n * 4, cos * (radius - half) - sx, sin * (radius - half) - sy, 0);
      position.setXYZ(n * 4 + 1, cos * (radius - half) + sx, sin * (radius - half) + sy, 0);
      position.setXYZ(n * 4 + 2, cos * (radius + half) - sx, sin * (radius + half) - sy, 0);
      position.setXYZ(n * 4 + 3, cos * (radius + half) + sx, sin * (radius + half) + sy, 0);
    }
    position.needsUpdate = true;
  }

  update({ now, audio, view, baseScale, scale, hue, rotationSpeed }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.06));
    this.mesh.rotation.z -= rotationSpeed * 0.5; // the way a record turns
    const analysis = audio?.analysis;
    this.mesh.visible = !!analysis;
    if (!analysis) return;

    if (this.drawn?.analysis !== analysis || this.drawn.width !== view.width || this.drawn.height !== view.height) {
      this.layOut(analysis, view);
      this.drawn = { analysis, width: view.width, height: view.height };
    }

    const { strokes, params } = this;
    const heard = params.follow ? Math.floor((audio.time / analysis.duration) * strokes) : Infinity;
    const color = this.mesh.geometry.attributes.color;
    // Color changes slowly along the groove, so work it out once per stretch
    const stretch = STROKES_PER_TURN / 8;
    for (let n = 0; n < strokes; n++) {
      if (n % stretch === 0) {
        lookColor(this.palette, n / strokes, hue, now, _color);
        recede(_held.copy(_color), this.palette, 0.62);
      }
      colorStroke(color, n, n < heard ? _color : _held);
    }
    color.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export default {
  id: 'Spiral',
  name: 'Spiral Print',
  params: [
    { id: 'turns', label: 'Turns', type: 'range', min: 3, max: 40, step: 1, default: 14, showValue: true },
    { id: 'width', label: 'Groove Width', type: 'range', min: 0.4, max: 3, step: 0.1, default: 1.5 },
    { id: 'weight', label: 'Stroke Weight', type: 'range', min: 0.1, max: 1, step: 0.05, default: 0.55 },
    { id: 'follow', label: 'Follow Playback', type: 'toggle', default: true },
  ],
  needsTrack: true,
  colors: blendColors,
  randomWeight: 0.5,
  randomize: ({ pick }) => ({ turns: pick([8, 14, 20, 30]), width: pick([1, 1.5, 2.2]), weight: pick([0.3, 0.55, 1]), follow: true }),
  create: (context) => new SpiralLook(context),
};
