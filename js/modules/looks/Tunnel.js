import * as THREE from 'three';
import { lookColor, blendColors, recede, settle } from './color.js';

const STEP = 1 / 60; // the scene is stepped at a fixed rate
const NEAR = 4.5; // just in front of the camera
const FAR = -70;
const _color = new THREE.Color();

// Flying down a tunnel of frames. They come faster the louder the music is,
// each is as wide as its slice of the spectrum is loud, and kicks twist the
// whole tunnel.
class TunnelLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.count = params.frames;
    this.sides = params.shape === 'Circle' ? 64 : Number(params.shape);
    this.levels = new Float32Array(this.count);
    this.travelled = 0;
    this.twist = 0;

    const segments = this.count * this.sides;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segments * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(segments * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }

  update({ now, audio, view, baseScale, scale, hue, rotationSpeed }) {
    this.group.scale.setScalar(1); // the tunnel has to reach the camera; Zoom widens it instead
    const { count, sides, levels, params } = this;
    if (audio?.analysis) audio.analysis.spectrumAt(audio.time, levels);
    else settle(levels);
    const loud = audio ? audio.avg : 0;
    const kick = audio ? audio.kick : 0;

    const gap = (NEAR - FAR) / count;
    this.travelled += STEP * params.speed * gap * (1.2 + 9 * loud + 5 * kick);
    this.twist += rotationSpeed * 0.6 + STEP * params.twist * kick * 2.5;

    const radius = Math.min(view.width, view.height) * 0.36 * baseScale * (1 + scale * 0.15);
    const position = this.mesh.geometry.attributes.position;
    const color = this.mesh.geometry.attributes.color;
    const passed = Math.floor(this.travelled / gap);
    for (let n = 0; n < count; n++) {
      // Frames keep their place in the line as they come: the one that
      // passes the camera goes to the back
      const z = NEAR - ((((n * gap - this.travelled) % (NEAR - FAR)) + (NEAR - FAR)) % (NEAR - FAR));
      const depth = (NEAR - z) / (NEAR - FAR); // 0 at the camera, 1 at the far end
      // Which frame of the endless line this is, so each keeps its slice
      const slice = (((n + passed) % count) + count) % count;
      const level = levels[slice];
      const size = radius * (0.75 + 0.5 * level);
      const turn = this.twist + depth * params.twist * 2.2 + (sides === 4 ? Math.PI / 4 : sides === 3 ? Math.PI / 2 : 0);

      lookColor(this.palette, depth, hue, now, _color).multiplyScalar(0.6 + 0.8 * level);
      // Fading into the distance, and in as it arrives so nothing pops
      recede(_color, this.palette, Math.min(1, 0.9 * depth * depth + Math.max(0, 1 - (NEAR - z) / 1.5)));

      for (let s = 0; s < sides; s++) {
        const a = turn + (s / sides) * Math.PI * 2;
        const b = turn + ((s + 1) / sides) * Math.PI * 2;
        const vertex = (n * sides + s) * 2;
        position.setXYZ(vertex, Math.cos(a) * size, Math.sin(a) * size, z);
        position.setXYZ(vertex + 1, Math.cos(b) * size, Math.sin(b) * size, z);
        color.setXYZ(vertex, _color.r, _color.g, _color.b);
        color.setXYZ(vertex + 1, _color.r, _color.g, _color.b);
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
  id: 'Tunnel',
  name: 'Tunnel',
  params: [
    {
      id: 'shape', label: 'Frames', type: 'select', default: '4',
      options: [{ value: '3', label: 'Triangles' }, { value: '4', label: 'Squares' }, { value: '6', label: 'Hexagons' }, { value: 'Circle', label: 'Circles' }],
    },
    { id: 'frames', label: 'How Many', type: 'range', min: 12, max: 96, step: 4, default: 44, showValue: true },
    { id: 'speed', label: 'Speed', type: 'range', min: 0.2, max: 3, step: 0.1, default: 1 },
    { id: 'twist', label: 'Twist', type: 'range', min: 0, max: 3, step: 0.1, default: 1 },
  ],
  colors: blendColors,
  randomize: ({ pick }) => ({ shape: pick(['3', '4', '4', '6', 'Circle']), frames: pick([28, 44, 64]), speed: pick([0.7, 1, 1.5]), twist: pick([0, 0.6, 1, 2]) }),
  create: (context) => new TunnelLook(context),
};
