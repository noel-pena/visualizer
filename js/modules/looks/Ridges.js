import * as THREE from 'three';
import { lookColor, blendColors } from './color.js';

const POINTS = 96; // per line
const _color = new THREE.Color();

// The last few seconds of the spectrum as a stack of lines: the front line is
// now, each one behind it a moment earlier. Each line hides the ones behind
// it, the way a ridge hides the valley beyond.
class RidgesLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.lines = params.lines;
    this.spectrum = new Float32Array(params.mirror ? POINTS / 2 : POINTS);

    const vertices = this.lines * POINTS;
    const lineIndex = new Uint16Array(this.lines * (POINTS - 1) * 2);
    // Under each line, a sheet in the background color down to below the
    // frame: vertex v is on the line, v + vertices is straight beneath it
    const sheetIndex = new Uint16Array(this.lines * (POINTS - 1) * 6);
    let n = 0;
    let m = 0;
    for (let line = 0; line < this.lines; line++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const a = line * POINTS + i;
        lineIndex[n++] = a;
        lineIndex[n++] = a + 1;
        sheetIndex.set([a, a + vertices, a + 1, a + 1, a + vertices, a + 1 + vertices], m);
        m += 6;
      }
    }

    const position = new THREE.BufferAttribute(new Float32Array(vertices * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const color = new THREE.BufferAttribute(new Float32Array(vertices * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);

    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', position);
    lineGeometry.setAttribute('color', color);
    lineGeometry.setIndex(new THREE.BufferAttribute(lineIndex, 1));
    this.mesh = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.mesh.frustumCulled = false;
    group.add(this.mesh);

    this.sheets = null;
    if (params.solid) {
      const sheetGeometry = new THREE.BufferGeometry();
      sheetGeometry.setAttribute('position', position);
      sheetGeometry.setIndex(new THREE.BufferAttribute(sheetIndex, 1));
      // Pushed back a touch in depth so a sheet never covers its own line
      const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
      this.sheets = new THREE.Mesh(sheetGeometry, material);
      this.sheets.frustumCulled = false;
      group.add(this.sheets);
    }
  }

  update({ now, audio, view, baseScale, scale, hue }) {
    this.group.scale.setScalar(baseScale);
    if (this.sheets && this.palette) this.sheets.material.color.set(this.palette.background);

    const { lines, spectrum, params } = this;
    const position = this.mesh.geometry.attributes.position;
    const color = this.mesh.geometry.attributes.color;
    const analysis = audio?.analysis;
    const vertices = lines * POINTS;

    const bottom = -view.height * 0.36;
    const stack = view.height * 0.56; // from the front line's base to the back line's
    const below = -view.height * 2; // where the sheets end, well out of frame
    const rise = params.height * Math.min(view.height, view.width) * 0.24 * (1 + scale * 0.5);

    for (let line = 0; line < lines; line++) {
      const back = line / (lines - 1 || 1); // 0 at the front, 1 at the back
      if (analysis) analysis.spectrumAt(audio.time - back * params.history, spectrum, true);
      else spectrum.fill(0);

      const base = bottom + back * stack;
      const z = -back * 1.5; // behind the lines in front of it
      const width = view.width * (0.8 - 0.14 * back);
      lookColor(this.palette, back, hue, now, _color).multiplyScalar(1 - 0.6 * back);

      for (let i = 0; i < POINTS; i++) {
        const across = (i / (POINTS - 1)) * 2 - 1; // -1..1
        // Mirrored: lows in the middle, rising in pitch towards both edges
        const band = params.mirror
          ? Math.min(spectrum.length - 1, Math.round((0.05 + 0.95 * Math.abs(across)) * (spectrum.length - 1)))
          : i;
        // Eased down over the outer fifth so each line starts and ends on its base
        const edge = Math.min(1, (1 - Math.abs(across)) / 0.2);
        const shoulder = edge * edge * (3 - 2 * edge);
        const level = spectrum[band];
        const vertex = line * POINTS + i;
        const x = (across * width) / 2;
        position.setXYZ(vertex, x, base + level * shoulder * rise, z);
        position.setXYZ(vertex + vertices, x, below, z);
        color.setXYZ(vertex, _color.r, _color.g, _color.b);
      }
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.sheets?.geometry.dispose();
    this.sheets?.material.dispose();
  }
}

export default {
  id: 'Ridges',
  name: 'Ridge Lines',
  params: [
    { id: 'lines', label: 'Lines', type: 'range', min: 8, max: 64, step: 2, default: 28, showValue: true },
    { id: 'history', label: 'Seconds Shown', type: 'range', min: 0.5, max: 8, step: 0.5, default: 3, showValue: true },
    { id: 'height', label: 'Height', type: 'range', min: 0.2, max: 2, step: 0.1, default: 1 },
    { id: 'mirror', label: 'Lows in the Middle', type: 'toggle', default: true },
    { id: 'solid', label: 'Hide Lines Behind', type: 'toggle', default: true },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ lines: pick([16, 24, 28, 40, 56]), history: pick([1.5, 3, 5]), height: pick([0.7, 1, 1.4]), mirror: Math.random() < 0.7, solid: Math.random() < 0.8 }),
  create: (context) => new RidgesLook(context),
};
