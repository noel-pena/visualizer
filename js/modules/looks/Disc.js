import * as THREE from 'three';
import { lookColor, blendColors, loudnessShades, paletteKey } from './color.js';

const MOMENTS = 1024; // across the track
const PITCHES = 64;
const SPOKES = 360; // how finely the disc is cut around
const _color = new THREE.Color();

// The whole track's spectrum as one picture: time runs once around a disc
// (clockwise from the top, lows at the centre), or along a strip. Made to be
// saved as a still; a needle shows where playback is.
class DiscLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.isDisc = params.layout === 'Disc';
    this.painted = null; // what the picture was last painted for
    this.spectrum = new Float32Array(PITCHES);
    this.shades = new Uint8Array(256 * 3);

    this.pixels = new Uint8Array(MOMENTS * PITCHES * 4).fill(255);
    this.texture = new THREE.DataTexture(this.pixels, MOMENTS, PITCHES, THREE.RGBAFormat);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;

    this.mesh = new THREE.Mesh(this.isDisc ? this.discGeometry() : new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    group.add(this.mesh);

    const needle = new THREE.BufferGeometry();
    needle.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage));
    this.needle = new THREE.Line(needle, new THREE.LineBasicMaterial());
    this.needle.frustumCulled = false;
    this.needle.visible = false;
    group.add(this.needle);
  }

  // A ring of unit outer radius whose texture runs around it (time) and
  // outward (pitch)
  discGeometry() {
    const inner = 0.16;
    const positions = [];
    const uvs = [];
    const index = [];
    for (let s = 0; s <= SPOKES; s++) {
      const angle = Math.PI / 2 - (s / SPOKES) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(cos * inner, sin * inner, 0, cos, sin, 0);
      uvs.push(s / SPOKES, 0, s / SPOKES, 1);
      if (s < SPOKES) index.push(s * 2, s * 2 + 1, s * 2 + 2, s * 2 + 1, s * 2 + 3, s * 2 + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    return geometry;
  }

  paint(analysis) {
    const { pixels, shades, spectrum } = this;
    // Still colors: the picture is painted once, not every frame
    loudnessShades(this.palette, 0, 0, shades);
    for (let moment = 0; moment < MOMENTS; moment++) {
      analysis.spectrogramAt(((moment + 0.5) / MOMENTS) * analysis.duration, spectrum);
      for (let pitch = 0; pitch < PITCHES; pitch++) {
        const from = Math.round(spectrum[pitch] * 255) * 3;
        const to = (pitch * MOMENTS + moment) * 4;
        pixels[to] = shades[from];
        pixels[to + 1] = shades[from + 1];
        pixels[to + 2] = shades[from + 2];
      }
    }
    this.texture.needsUpdate = true;
  }

  update({ now, audio, view, baseScale, hue }) {
    this.group.scale.setScalar(baseScale);
    const analysis = audio?.analysis;
    this.mesh.visible = !!analysis;
    this.needle.visible = !!analysis && this.params.needle;
    if (!analysis) return;

    const key = paletteKey(this.palette);
    if (this.painted?.analysis !== analysis || this.painted.key !== key) {
      this.paint(analysis);
      this.painted = { analysis, key };
    }

    const through = Math.min(1, Math.max(0, audio.time / analysis.duration));
    const position = this.needle.geometry.attributes.position;
    if (this.isDisc) {
      const radius = Math.min(view.width, view.height) * 0.43;
      this.mesh.scale.setScalar(radius);
      const angle = Math.PI / 2 - through * Math.PI * 2;
      position.setXYZ(0, Math.cos(angle) * radius * 0.1, Math.sin(angle) * radius * 0.1, 0.01);
      position.setXYZ(1, Math.cos(angle) * radius * 1.06, Math.sin(angle) * radius * 1.06, 0.01);
    } else {
      const width = view.width * 0.86;
      const height = view.height * 0.5;
      this.mesh.scale.set(width, height, 1);
      const x = (through - 0.5) * width;
      position.setXYZ(0, x, -height * 0.56, 0.01);
      position.setXYZ(1, x, height * 0.56, 0.01);
    }
    position.needsUpdate = true;
    lookColor(this.palette, 1, hue, now, this.needle.material.color);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
    this.needle.geometry.dispose();
    this.needle.material.dispose();
  }
}

export default {
  id: 'Disc',
  name: 'Spectrum Print',
  params: [
    {
      id: 'layout', label: 'Arrangement', type: 'select', default: 'Disc',
      options: [{ value: 'Disc', label: 'Disc' }, { value: 'Strip', label: 'Strip' }],
    },
    { id: 'needle', label: 'Show Playhead', type: 'toggle', default: true },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: false,
  randomWeight: 0.5,
  randomize: ({ pick }) => ({ layout: pick(['Disc', 'Disc', 'Strip']), needle: true }),
  create: (context) => new DiscLook(context),
};
