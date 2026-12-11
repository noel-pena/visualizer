import * as THREE from 'three';
import { lookColor, blendColors, settle } from './color.js';

const POINTS = 1024;
const _color = new THREE.Color();

// The stereo picture, as a mastering engineer's vectorscope shows it: each
// moment is a point, up and down for what left and right share, sideways for
// what differs. Mono is a vertical line; a wide mix fills out into a cloud.
class VectorscopeLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.mid = new Float32Array(POINTS);
    this.side = new Float32Array(POINTS);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.trace = params.style === 'Dots'
      ? new THREE.Points(geometry, new THREE.PointsMaterial({ vertexColors: true, size: 0.03 }))
      : new THREE.Line(geometry, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.trace.frustumCulled = false;
    group.add(this.trace);

    // The frame of the scope: a diamond whose corners are full-scale mono
    // (top and bottom) and full-scale one-sided (left and right), with the
    // left-only and right-only diagonals through it
    this.guides = null;
    if (params.guides) {
      const corners = [0, 1, 0, 1, 0, 0, 1, 0, 0, 0, -1, 0, 0, -1, 0, -1, 0, 0, -1, 0, 0, 0, 1, 0];
      const diagonals = [-0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0];
      const guideGeometry = new THREE.BufferGeometry();
      guideGeometry.setAttribute('position', new THREE.Float32BufferAttribute([...corners, ...diagonals], 3));
      this.guides = new THREE.LineSegments(guideGeometry, new THREE.LineBasicMaterial());
      this.guides.frustumCulled = false;
      group.add(this.guides);
    }
  }

  update({ now, audio, view, baseScale, scale, hue }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.12));

    const { mid, side, params } = this;
    if (audio?.analysis) audio.analysis.stereoAt(audio.time, params.span / 1000, mid, side);
    else {
      settle(mid);
      settle(side);
    }

    const size = Math.min(view.width, view.height) * 0.42;
    const reach = size * params.zoom;
    const position = this.trace.geometry.attributes.position;
    const color = this.trace.geometry.attributes.color;
    for (let i = 0; i < POINTS; i++) {
      // Kept inside the diamond however far it's zoomed
      let x = side[i] * reach;
      let y = mid[i] * reach;
      const over = (Math.abs(x) + Math.abs(y)) / size;
      if (over > 1) {
        x /= over;
        y /= over;
      }
      position.setXYZ(i, x, y, 0);
      // Oldest faint, newest bright
      const age = i / (POINTS - 1);
      lookColor(this.palette, age, hue, now, _color).multiplyScalar(0.25 + 0.75 * age);
      color.setXYZ(i, _color.r, _color.g, _color.b);
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
    if (this.trace.isPoints) this.trace.material.size = size * 0.012 * view.dots;

    if (this.guides) {
      this.guides.scale.setScalar(size);
      lookColor(this.palette, 0, hue, now, this.guides.material.color).multiplyScalar(0.22);
    }
  }

  dispose() {
    this.trace.geometry.dispose();
    this.trace.material.dispose();
    this.guides?.geometry.dispose();
    this.guides?.material.dispose();
  }
}

export default {
  id: 'Vectorscope',
  name: 'Vectorscope',
  params: [
    {
      id: 'style', label: 'Drawn As', type: 'select', default: 'Lines',
      options: [{ value: 'Lines', label: 'Lines' }, { value: 'Dots', label: 'Dots' }],
    },
    { id: 'span', label: 'Time Shown (ms)', type: 'range', min: 10, max: 200, step: 10, default: 60, showValue: true },
    { id: 'zoom', label: 'Zoom', type: 'range', min: 1, max: 4, step: 0.1, default: 1.6 },
    { id: 'guides', label: 'Show Frame', type: 'toggle', default: true },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ style: pick(['Lines', 'Lines', 'Dots']), span: pick([40, 60, 100, 160]), zoom: pick([1.3, 1.6, 2.2]), guides: Math.random() < 0.6 }),
  create: (context) => new VectorscopeLook(context),
};
