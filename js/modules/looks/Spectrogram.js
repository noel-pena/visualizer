import * as THREE from 'three';
import { lookColor, blendColors } from './color.js';

const COLUMNS = 192; // moments
const ROWS = 64; // pitches
const SHADES = 256;
const _color = new THREE.Color();
const _background = new THREE.Color();

// The spectrum over time as a picture: pitch one way, time the other, and
// loudness as color. The newest moment is at the leading edge.
class SpectrogramLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.spectrum = new Float32Array(ROWS);
    this.shades = new Uint8Array(SHADES * 3);

    this.pixels = new Uint8Array(COLUMNS * ROWS * 4).fill(255);
    this.texture = new THREE.DataTexture(this.pixels, COLUMNS, ROWS, THREE.RGBAFormat);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = params.smooth ? THREE.LinearFilter : THREE.NearestFilter;
    this.texture.minFilter = THREE.LinearFilter;

    const material = new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }

  // Quiet is the background color, so the picture has no visible edge. It
  // warms into the first of the look's colors, then runs through to the last
  // for the loudest moments.
  shade(now, hue) {
    _background.set(this.palette?.background ?? '#000000');
    const shades = this.shades;
    for (let n = 0; n < SHADES; n++) {
      const level = Math.pow(n / (SHADES - 1), 1.6);
      const strength = Math.min(1, level / 0.45);
      lookColor(this.palette, Math.max(0, (level - 0.45) / 0.55), hue, now, _color).multiplyScalar(0.55 + 0.6 * level);
      _color.setRGB(
        _background.r + (_color.r - _background.r) * strength,
        _background.g + (_color.g - _background.g) * strength,
        _background.b + (_color.b - _background.b) * strength
      ).convertLinearToSRGB();
      shades[n * 3] = Math.min(255, _color.r * 255);
      shades[n * 3 + 1] = Math.min(255, _color.g * 255);
      shades[n * 3 + 2] = Math.min(255, _color.b * 255);
    }
  }

  update({ now, audio, view, baseScale, hue }) {
    this.group.scale.setScalar(baseScale);

    // Time runs along the texture's width, newest last; pitch up its height
    const { mesh, params, pixels, shades, spectrum } = this;
    if (params.layout === 'Waterfall') {
      // Turned so the newest moment is at the top and lows are on the left
      mesh.rotation.z = Math.PI / 2;
      mesh.scale.set(view.height * 0.84, -view.width * 0.84, 1);
    } else {
      mesh.rotation.z = 0;
      mesh.scale.set(view.width * 0.9, view.height * 0.7, 1);
    }

    this.shade(now, hue);
    const analysis = audio?.analysis;
    for (let column = 0; column < COLUMNS; column++) {
      const time = analysis ? audio.time - (1 - column / (COLUMNS - 1)) * params.span : -1;
      if (analysis) analysis.spectrogramAt(time, spectrum);
      else spectrum.fill(0);
      for (let row = 0; row < ROWS; row++) {
        const from = Math.round(spectrum[row] * (SHADES - 1)) * 3;
        const to = (row * COLUMNS + column) * 4;
        pixels[to] = shades[from];
        pixels[to + 1] = shades[from + 1];
        pixels[to + 2] = shades[from + 2];
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}

export default {
  id: 'Spectrogram',
  name: 'Spectrogram',
  params: [
    {
      id: 'layout', label: 'Arrangement', type: 'select', default: 'Scroll',
      options: [{ value: 'Scroll', label: 'Scrolling Sideways' }, { value: 'Waterfall', label: 'Falling' }],
    },
    { id: 'span', label: 'Seconds Shown', type: 'range', min: 1, max: 20, step: 1, default: 6, showValue: true },
    { id: 'smooth', label: 'Smooth', type: 'toggle', default: true },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ layout: pick(['Scroll', 'Scroll', 'Waterfall']), span: pick([3, 6, 10]), smooth: Math.random() < 0.7 }),
  create: (context) => new SpectrogramLook(context),
};
