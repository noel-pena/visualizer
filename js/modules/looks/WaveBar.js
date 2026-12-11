import * as THREE from 'three';
import { lookColor, blendColors, recede, strokeMesh, colorStroke } from './color.js';

const MAX_BARS = 400;
const _color = new THREE.Color();
const _held = new THREE.Color();

// Which of a digit's seven strokes are lit: top, top right, bottom right,
// bottom, bottom left, top left, middle
const STROKES = { 0: '1111110', 1: '0110000', 2: '1101101', 3: '1111001', 4: '0110011', 5: '1011011', 6: '1011111', 7: '1110000', 8: '1111111', 9: '1111011' };
const GHOST = 0.09; // how much an unlit stroke shows, as on a real display

// Draw `text` (digits and colons) as a seven-stroke display, `height` tall
// with its top left at x, y. Returns the x where it ends.
function writeDigits(context, text, x, y, height, strength) {
  const width = height * 0.52;
  const thick = height * 0.115;
  const gap = thick * 0.16; // between strokes where they meet
  // A stroke: a bar with pointed ends, lying along its length
  const stroke = (x1, y1, x2, y2, lit) => {
    const flat = y1 === y2;
    const t = thick / 2;
    context.globalAlpha = strength * (lit ? 1 : GHOST);
    context.beginPath();
    if (flat) {
      context.moveTo(x1 + gap, y1);
      context.lineTo(x1 + gap + t, y1 - t);
      context.lineTo(x2 - gap - t, y1 - t);
      context.lineTo(x2 - gap, y1);
      context.lineTo(x2 - gap - t, y1 + t);
      context.lineTo(x1 + gap + t, y1 + t);
    } else {
      context.moveTo(x1, y1 + gap);
      context.lineTo(x1 + t, y1 + gap + t);
      context.lineTo(x1 + t, y2 - gap - t);
      context.lineTo(x1, y2 - gap);
      context.lineTo(x1 - t, y2 - gap - t);
      context.lineTo(x1 - t, y1 + gap + t);
    }
    context.fill();
  };

  for (const character of text) {
    if (character === ':') {
      context.globalAlpha = strength;
      const dot = thick * 1.05;
      context.fillRect(x + thick * 0.5, y + height * 0.3 - dot / 2, dot, dot);
      context.fillRect(x + thick * 0.5, y + height * 0.7 - dot / 2, dot, dot);
      x += thick * 2.9;
      continue;
    }
    const lit = STROKES[character] ?? '0000000';
    const left = x + thick / 2;
    const right = x + width - thick / 2;
    const top = y + thick / 2;
    const middle = y + height / 2;
    const bottom = y + height - thick / 2;
    stroke(left, top, right, top, lit[0] === '1');
    stroke(right, top, right, middle, lit[1] === '1');
    stroke(right, middle, right, bottom, lit[2] === '1');
    stroke(left, bottom, right, bottom, lit[3] === '1');
    stroke(left, middle, left, bottom, lit[4] === '1');
    stroke(left, top, left, middle, lit[5] === '1');
    stroke(left, middle, right, middle, lit[6] === '1');
    x += width + thick * 1.5;
  }
  context.globalAlpha = 1;
  return x;
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;

// The track as a music player draws it: one row of bars, each as tall as
// that moment is loud, with a playhead and the time on a digital display. Either the bars slide
// past a playhead that stays put, or the whole track is laid out and the
// playhead crosses it.
class WaveBarLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.isWhole = params.view === 'Whole';
    this.measured = null; // the track's shape, and what it was worked out for

    this.bars = strokeMesh(MAX_BARS);
    this.bars.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);

    // The playhead: a hairline held between two arrowheads that point in at
    // the bars, like the cursor on a tape machine
    this.needle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    const arrowhead = new THREE.CircleGeometry(1, 3); // a triangle
    this.capTop = new THREE.Mesh(arrowhead, this.needle.material);
    this.capBottom = new THREE.Mesh(arrowhead, this.needle.material);
    this.capTop.rotation.z = -Math.PI / 2; // pointing down
    this.capBottom.rotation.z = Math.PI / 2; // pointing up

    // The time, drawn as text into a picture whenever the second changes
    this.page = document.createElement('canvas');
    this.page.width = 640;
    this.page.height = 128;
    this.text = new THREE.CanvasTexture(this.page);
    this.text.colorSpace = THREE.SRGBColorSpace;
    this.readout = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.text, transparent: true, depthWrite: false }));
    this.written = '';
    this.inked = 1;

    for (const part of [this.bars, this.needle, this.capTop, this.capBottom, this.readout]) {
      part.frustumCulled = false;
      part.visible = false;
      group.add(part);
    }
  }

  // The time as a digital display: elapsed large and in full strength, the
  // track's length smaller and fainter after it, leaning the way such
  // displays do. Drawn in white: the material gives it its color.
  write(elapsed, total) {
    const written = `${elapsed} ${total}`;
    if (written === this.written) return;
    this.written = written;
    const context = this.page.getContext('2d');
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.page.width, this.page.height);
    context.setTransform(1, 0, -0.1, 1, 12, 0); // the lean
    context.fillStyle = '#ffffff';
    const tall = this.page.height * 0.78;
    const top = (this.page.height - tall) / 2;
    const end = writeDigits(context, elapsed, 4, top, tall, 1);
    const inked = writeDigits(context, total, end + tall * 0.2, top + tall * 0.36, tall * 0.64, 0.62);
    this.inked = (inked + 12) / this.page.width; // how much of the picture's width is used
    this.text.needsUpdate = true;
  }

  update({ now, audio, view, baseScale, hue }) {
    this.group.scale.setScalar(baseScale);
    const analysis = audio?.analysis;
    const { params, isWhole } = this;
    this.bars.visible = !!analysis;
    this.needle.visible = this.capTop.visible = this.capBottom.visible = !!analysis && params.playhead;
    this.readout.visible = !!analysis && params.time;
    if (!analysis) return;

    // One bar per slice of time. Sliding: slices of a fixed length, enough
    // of them to cover the seconds shown. Whole track: the track cut into
    // as many slices as there are bars.
    const shown = isWhole ? params.bars : Math.min(MAX_BARS - 2, params.bars);
    const slice = isWhole ? analysis.duration / shown : params.span / shown;
    const slices = isWhole ? shown : Math.max(1, Math.ceil(analysis.duration / slice));
    if (this.measured?.analysis !== analysis || this.measured.slices !== slices) {
      this.measured = { analysis, slices, shape: analysis.shape(slices) };
    }
    const shape = this.measured.shape;

    const width = view.width;
    const height = view.height;
    const middle = -height * 0.06;
    const tallest = height * 0.27 * params.height;
    const pitch = isWhole ? (width * 0.84) / shown : width / shown;
    const half = pitch * 0.5 * params.weight;
    // Where the playhead is, and where the track's first moment is
    const through = Math.min(1, Math.max(0, audio.time / analysis.duration));
    const playheadX = isWhole ? (through - 0.5) * width * 0.84 : -width * 0.36;
    const startX = isWhole ? -width * 0.42 : playheadX - (audio.time / slice) * pitch;

    lookColor(this.palette, 0, hue, now, _color);
    recede(_held.copy(_color), this.palette, params.dim ? 0.6 : 0);

    // Only the slices that fall inside the frame are drawn
    const first = Math.max(0, Math.floor((-width / 2 - startX) / pitch) - 1);
    const position = this.bars.geometry.attributes.position;
    const color = this.bars.geometry.attributes.color;
    let drawn = 0;
    for (let n = first; n < slices && drawn < MAX_BARS; n++) {
      const x = startX + (n + 0.5) * pitch;
      if (x - half > width / 2) break;
      // Silence still leaves a dash, so the row never breaks
      const tall = Math.max(shape[n] * tallest, height * 0.012);
      position.setXYZ(drawn * 4, x - half, middle - tall, 0);
      position.setXYZ(drawn * 4 + 1, x + half, middle - tall, 0);
      position.setXYZ(drawn * 4 + 2, x - half, middle + tall, 0);
      position.setXYZ(drawn * 4 + 3, x + half, middle + tall, 0);
      colorStroke(color, drawn, x <= playheadX ? _color : _held);
      drawn++;
    }
    this.bars.geometry.setDrawRange(0, drawn * 6);
    position.needsUpdate = true;
    color.needsUpdate = true;

    const short = Math.min(width, height);
    const top = middle + height * 0.36;
    const bottom = middle - height * 0.32;
    lookColor(this.palette, 1, hue, now, this.needle.material.color);
    this.needle.position.set(playheadX, (top + bottom) / 2, 0.01);
    this.needle.scale.set(short * 0.004, top - bottom, 1);
    const cap = short * 0.026;
    this.capTop.position.set(playheadX, top, 0.01);
    this.capBottom.position.set(playheadX, bottom, 0.01);
    this.capTop.scale.setScalar(cap);
    this.capBottom.scale.setScalar(cap);

    if (params.time) {
      this.write(clock(audio.time), clock(analysis.duration));
      const textHeight = short * 0.1;
      const textWidth = textHeight * (this.page.width / this.page.height);
      // Beside the top arrowhead; on the other side of it once there's no room left
      const gap = short * 0.05;
      const fits = playheadX + gap + textWidth * this.inked < width / 2;
      this.readout.scale.set(textWidth, textHeight, 1);
      this.readout.position.set(fits ? playheadX + gap + textWidth / 2 : playheadX - gap - textWidth * this.inked + textWidth / 2, top + textHeight * 0.1, 0.01);
      lookColor(this.palette, 0, hue, now, this.readout.material.color);
    }
  }

  dispose() {
    this.bars.geometry.dispose();
    this.bars.material.dispose();
    this.needle.geometry.dispose();
    this.needle.material.dispose();
    this.capTop.geometry.dispose();
    this.readout.geometry.dispose();
    this.readout.material.dispose();
    this.text.dispose();
  }
}

export default {
  id: 'WaveBar',
  name: 'Player Waveform',
  params: [
    {
      id: 'view', label: 'Shows', type: 'select', default: 'Slide',
      options: [{ value: 'Slide', label: 'A Stretch, Sliding Past' }, { value: 'Whole', label: 'The Whole Track' }],
    },
    { id: 'span', label: 'Seconds Shown', type: 'range', min: 4, max: 60, step: 1, default: 16, showValue: true, visible: (p) => p.view === 'Slide' },
    { id: 'bars', label: 'Bars', type: 'range', min: 20, max: 240, step: 4, default: 72, showValue: true },
    { id: 'weight', label: 'Bar Weight', type: 'range', min: 0.15, max: 0.95, step: 0.05, default: 0.5 },
    { id: 'height', label: 'Height', type: 'range', min: 0.3, max: 1.6, step: 0.1, default: 1 },
    { id: 'playhead', label: 'Playhead', type: 'toggle', default: true },
    { id: 'time', label: 'Time', type: 'toggle', default: true },
    { id: 'dim', label: 'Dim What Is Still to Come', type: 'toggle', default: false },
  ],
  needsTrack: true,
  colors: blendColors,
  rotates: false,
  randomize: ({ pick }) => ({ view: pick(['Slide', 'Slide', 'Whole']), span: pick([8, 16, 30]), bars: pick([48, 72, 120]), weight: pick([0.3, 0.5, 0.7]), height: pick([0.7, 1]), playhead: true, time: Math.random() < 0.7, dim: Math.random() < 0.4 }),
  create: (context) => new WaveBarLook(context),
};
