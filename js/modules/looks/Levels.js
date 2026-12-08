import * as THREE from 'three';
import { lookColor, blendColors, settle } from './color.js';

const _segment = new THREE.Object3D();
const _color = new THREE.Color();

// A stereo level meter: left and right as two segmented bars across the
// bottom 60 dB of the scale, with a marker left at the recent peak.
class LevelsLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.segments = params.segments;
    this.readings = new Float32Array(6);

    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, this.segments * 2);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.segments * 2; i++) this.mesh.setColorAt(i, _color.set(0xffffff));
    group.add(this.mesh);
  }

  update({ now, audio, view, baseScale, scale, hue }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.08));

    const { segments, readings, params, mesh } = this;
    if (audio?.analysis) audio.analysis.metersAt(audio.time, readings);
    else settle(readings);

    // Laid out upright, then turned on its side if asked: `length` is the
    // way the level runs, `across` the way the two bars sit side by side
    const isSideways = params.layout === 'Sideways';
    const length = (isSideways ? view.width : view.height) * 0.76;
    const thickness = Math.min(view.width, view.height) * 0.11;
    const pitch = length / segments;

    for (let bar = 0; bar < 2; bar++) {
      const level = readings[bar];
      const held = params.hold ? Math.min(segments - 1, Math.floor(readings[4 + bar] * segments)) : -1;
      const across = (bar - 0.5) * thickness * 1.35;
      for (let n = 0; n < segments; n++) {
        const along = (n + 0.5) * pitch - length / 2;
        if (isSideways) {
          _segment.position.set(along, -across, 0);
          _segment.scale.set(pitch * 0.72, thickness, 1);
        } else {
          _segment.position.set(across, along, 0);
          _segment.scale.set(thickness, pitch * 0.72, 1);
        }
        _segment.updateMatrix();
        mesh.setMatrixAt(bar * segments + n, _segment.matrix);

        // Lit up to the level, part-lit where the level ends inside a segment
        const lit = Math.min(1, Math.max(0, level * segments - n));
        const isHeld = n === held && readings[4 + bar] > 0.02;
        lookColor(this.palette, n / (segments - 1 || 1), hue, now, _color)
          .multiplyScalar(isHeld ? 1.1 : 0.1 + 0.9 * lit);
        mesh.setColorAt(bar * segments + n, _color);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

export default {
  id: 'Levels',
  name: 'Level Meter',
  params: [
    {
      id: 'layout', label: 'Arrangement', type: 'select', default: 'Upright',
      options: [{ value: 'Upright', label: 'Upright' }, { value: 'Sideways', label: 'Sideways' }],
    },
    { id: 'segments', label: 'Segments', type: 'range', min: 8, max: 64, step: 2, default: 30, showValue: true },
    { id: 'hold', label: 'Peak Marker', type: 'toggle', default: true },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ layout: pick(['Upright', 'Sideways']), segments: pick([16, 24, 30, 48]), hold: Math.random() < 0.8 }),
  create: (context) => new LevelsLook(context),
};
