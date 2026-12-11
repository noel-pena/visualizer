import * as THREE from 'three';
import { lookColor, blendColors, recede, strokeMesh, colorStroke, lift } from './color.js';

const _held = new THREE.Color();

const _color = new THREE.Color();

// The whole track on one sheet: its waveform set out in rows, read like a
// page of text from top left to bottom right. Made to be saved as a still;
// during playback the part already heard can stand out from the rest.
class WavePrintLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.rows = params.rows;
    this.columns = params.detail;
    this.drawn = null; // what the positions were last worked out for

    // One upright stroke per slice of time, from the wave's low to its high
    this.mesh = strokeMesh(this.rows * this.columns);
    this.mesh.visible = false;
    group.add(this.mesh);
  }

  layOut(analysis, view) {
    const { rows, columns, params } = this;
    const outline = analysis.envelope(rows * columns);
    const width = view.width * 0.8;
    const height = view.height * 0.78;
    const pitch = height / rows;
    const reach = pitch * 0.5 * params.height;
    const half = (width / columns) * 0.5 * params.weight;
    const position = this.mesh.geometry.attributes.position;
    for (let n = 0; n < rows * columns; n++) {
      const row = Math.floor(n / columns);
      const x = ((n % columns) / (columns - 1) - 0.5) * width;
      const y = height / 2 - (row + 0.5) * pitch;
      // Silence still leaves a mark, so the rows read as lines
      const low = y + Math.min(lift(outline[n * 2]), -0.03) * reach;
      const high = y + Math.max(lift(outline[n * 2 + 1]), 0.03) * reach;
      position.setXYZ(n * 4, x - half, low, 0);
      position.setXYZ(n * 4 + 1, x + half, low, 0);
      position.setXYZ(n * 4 + 2, x - half, high, 0);
      position.setXYZ(n * 4 + 3, x + half, high, 0);
    }
    position.needsUpdate = true;
  }

  update({ now, audio, view, baseScale, hue }) {
    this.group.scale.setScalar(baseScale);
    const analysis = audio?.analysis;
    this.mesh.visible = !!analysis;
    if (!analysis) return;

    if (this.drawn?.analysis !== analysis || this.drawn.width !== view.width || this.drawn.height !== view.height) {
      this.layOut(analysis, view);
      this.drawn = { analysis, width: view.width, height: view.height };
    }

    const { rows, columns, params } = this;
    const heard = params.follow ? Math.floor((audio.time / analysis.duration) * rows * columns) : Infinity;
    const color = this.mesh.geometry.attributes.color;
    for (let row = 0; row < rows; row++) {
      lookColor(this.palette, row / (rows - 1 || 1), hue, now, _color);
      recede(_held.copy(_color), this.palette, 0.62);
      for (let column = 0; column < columns; column++) {
        const n = row * columns + column;
        colorStroke(color, n, n < heard ? _color : _held);
      }
    }
    color.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export default {
  id: 'WavePrint',
  name: 'Waveform Print',
  params: [
    { id: 'rows', label: 'Rows', type: 'range', min: 1, max: 48, step: 1, default: 18, showValue: true },
    { id: 'detail', label: 'Strokes per Row', type: 'range', min: 60, max: 600, step: 20, default: 200, showValue: true },
    { id: 'height', label: 'Height', type: 'range', min: 0.5, max: 3, step: 0.1, default: 1.4 },
    { id: 'weight', label: 'Stroke Weight', type: 'range', min: 0.1, max: 1, step: 0.05, default: 0.5 },
    { id: 'follow', label: 'Follow Playback', type: 'toggle', default: true },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: false,
  randomWeight: 0.5,
  randomize: ({ pick }) => ({ rows: pick([8, 12, 18, 24, 36]), detail: pick([120, 200, 320]), height: pick([1, 1.4, 2]), weight: pick([0.3, 0.5, 0.8, 1]), follow: true }),
  create: (context) => new WavePrintLook(context),
};
