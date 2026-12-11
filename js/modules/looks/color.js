import * as THREE from 'three';

const _shade = new THREE.Color();
const _background = new THREE.Color();

// Color for a point `t` (0..1) of the way along a look: across the palette's
// two colors in palette mode, around the hue wheel otherwise. `hue` is the
// routed hue band, which pushes the color along.
export function lookColor(palette, t, hue, now, target) {
  if (palette?.isPalette()) return palette.mix(t + hue * 0.5, target);
  const cycle = (t * 0.6 + now * 0.00005 + hue * 0.5) % 1;
  return target.setHSL(cycle, 0.8, 0.6);
}

// What most looks need from the color controls: primary and secondary only
// matter when blending between them
export const blendColors = (params, palette) => ({ primary: palette.isPalette(), secondary: palette.isPalette() });

// Ease `values` towards zero; used when there's no sound to draw
export function settle(values) {
  for (let i = 0; i < values.length; i++) values[i] *= 0.9;
}

// Fill `shades` (3 bytes each, sRGB) with the colors for loudness 0..1 in a
// picture of the spectrum. Quiet is the background color, so the picture has
// no visible edge; it warms into the first of the look's colors, then runs
// through to the last for the loudest moments.
export function loudnessShades(palette, hue, now, shades) {
  _background.set(palette?.background ?? '#000000');
  const count = shades.length / 3;
  for (let n = 0; n < count; n++) {
    const level = Math.pow(n / (count - 1), 1.6);
    const strength = Math.min(1, level / 0.45);
    lookColor(palette, Math.max(0, (level - 0.45) / 0.55), hue, now, _shade).multiplyScalar(0.55 + 0.6 * level);
    _shade.setRGB(
      _background.r + (_shade.r - _background.r) * strength,
      _background.g + (_shade.g - _background.g) * strength,
      _background.b + (_shade.b - _background.b) * strength
    ).convertLinearToSRGB();
    shades[n * 3] = Math.min(255, _shade.r * 255);
    shades[n * 3 + 1] = Math.min(255, _shade.g * 255);
    shades[n * 3 + 2] = Math.min(255, _shade.b * 255);
  }
}

// Move `color` `amount` (0..1) of the way to the background. For holding
// something back on any background: darkening only works on a dark one.
export function recede(color, palette, amount) {
  _background.set(palette?.background ?? '#000000');
  return color.lerp(_background, amount);
}

// Changes whenever the color controls do, for looks that draw once and keep it
export function paletteKey(palette) {
  if (!palette) return '';
  return [palette.mode, palette.primary?.getHex(), palette.secondary?.getHex(), palette.background].join();
}

// A mesh of `count` solid strokes (a four-cornered shape each), for looks
// that draw with lines that need a real width. Corners of stroke n are
// vertices n*4 .. n*4+3, in the order: start-left, start-right, end-left,
// end-right.
export function strokeMesh(count) {
  const index = new Uint32Array(count * 6);
  for (let n = 0; n < count; n++) index.set([n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 1, n * 4 + 3, n * 4 + 2], n * 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 12), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

// Paint all four corners of stroke `n`
export function colorStroke(attribute, n, color) {
  for (let corner = 0; corner < 4; corner++) attribute.setXYZ(n * 4 + corner, color.r, color.g, color.b);
}

// Lift quiet passages so a whole track reads as a shape rather than a few
// spikes: its loudest moment stays at 1
export const lift = (amplitude) => Math.sign(amplitude) * Math.pow(Math.abs(amplitude), 0.65);
