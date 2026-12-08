import * as THREE from 'three';
import { lookColor, blendColors, settle } from './color.js';

const _bar = new THREE.Object3D();
const _color = new THREE.Color();

// The spectrum as bars, lows first: in a row, mirrored about the middle, or
// standing around a circle.
class SpectrumLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.levels = new Float32Array(params.bars);

    const geometry = new THREE.PlaneGeometry(1, 1);
    if (params.shape !== 'Mirror') geometry.translate(0, 0.5, 0); // grow from the base
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(geometry, material, params.bars);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < params.bars; i++) this.mesh.setColorAt(i, _color.set(0xffffff));
    group.add(this.mesh);
  }

  update({ now, audio, view, baseScale, scale, hue, rotationSpeed }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.12));

    const { levels, mesh, params } = this;
    if (audio?.analysis) audio.analysis.spectrumAt(audio.time, levels);
    else settle(levels);

    const count = levels.length;
    const short = Math.min(view.width, view.height);
    const isRadial = params.shape === 'Radial';
    if (isRadial) mesh.rotation.z += rotationSpeed * 0.3;

    for (let i = 0; i < count; i++) {
      let level;
      let along; // 0..1 through the colors

      if (isRadial) {
        // Lows at the top, rising in pitch down both sides
        const fromTop = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2 || 1);
        level = levels[Math.round(fromTop * (count - 1))];
        along = fromTop;
        const radius = short * 0.16;
        const angle = Math.PI / 2 + ((i + 0.5) / count - 0.5) * Math.PI * 2;
        _bar.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
        _bar.rotation.z = angle - Math.PI / 2;
        _bar.scale.set(((2 * Math.PI * radius) / count) * 0.7, short * (0.006 + level * 0.23), 1);
      } else {
        level = levels[i];
        along = count > 1 ? i / (count - 1) : 0;
        const slot = (view.width * 0.86) / count;
        const isMirror = params.shape === 'Mirror';
        _bar.position.set((i - (count - 1) / 2) * slot, isMirror ? 0 : -view.height * 0.28, 0);
        _bar.rotation.z = 0;
        _bar.scale.set(slot * 0.7, view.height * (0.006 + level * (isMirror ? 0.7 : 0.56)), 1);
      }

      _bar.updateMatrix();
      mesh.setMatrixAt(i, _bar.matrix);
      mesh.setColorAt(i, lookColor(this.palette, along, hue, now, _color).multiplyScalar(0.5 + 0.6 * level));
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
  id: 'Spectrum',
  name: 'Spectrum Bars',
  params: [
    {
      id: 'shape', label: 'Arrangement', type: 'select', default: 'Bars',
      options: [{ value: 'Bars', label: 'Row' }, { value: 'Mirror', label: 'Mirrored' }, { value: 'Radial', label: 'Circle' }],
    },
    { id: 'bars', label: 'Bars', type: 'range', min: 8, max: 96, step: 4, default: 48, showValue: true },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: (p) => p.shape === 'Radial',
  randomize: ({ pick }) => ({ shape: pick(['Bars', 'Bars', 'Mirror', 'Radial']), bars: pick([16, 24, 32, 48, 64, 96]) }),
  create: (context) => new SpectrumLook(context),
};
