import * as THREE from 'three';
import { LOOKS } from './looks/index.js';
import { LOOK_KEY, coerce, defaultValues, fromState, migrateState, toState } from './looks/params.js';

const CAMERA_DISTANCE = 5; // where EffectController keeps the camera

const SELECT_CLASS = 'w-full bg-lr-field border border-lr-line rounded py-1.5 px-3 text-sm focus:outline-none focus:border-lr-accent';

// Owns the looks (see looks/index.js): which one is showing, its settings,
// the controls for them, and how both are saved in presets.
export class LookManager {
  constructor(app) {
    this.app = app;
    this.group = null;
    this.baseScale = 1.0;

    this.looks = new Map();
    this.values = {}; // look id -> { param id: value }; each look remembers its own
    this.lookId = null;
    this.instance = null;

    this.select = null; // the Scene menu
    this.section = null; // the settings section, hidden for looks without any
    this.container = null; // where the settings controls go
    this.controls = []; // { param, row, input, valueLabel }

    this.frame = { now: 0, audio: null, view: { width: 1, height: 1 }, rotationSpeed: 0, baseScale: 1, scale: 0, rotation: 0, hue: 0 };

    LOOKS.forEach((look) => this.register(look));
  }

  register(look) {
    this.looks.set(look.id, look);
    this.values[look.id] = defaultValues(look);
    if (this.select) this.fillSelect();
  }

  init() {
    this.group = new THREE.Group();
    this.app.rendererManager.scene.add(this.group);
    this.baseScale = parseFloat(document.getElementById('scale-slider')?.value || '1.0');

    this.select = document.getElementById(LOOK_KEY);
    this.section = document.getElementById('look-settings-section');
    this.container = document.getElementById('look-settings');

    this.lookId = this.looks.keys().next().value;
    this.fillSelect();
    this.select?.addEventListener('change', (e) => this.setLook(e.target.value));

    this.renderControls();
    this.build();
  }

  get look() {
    return this.looks.get(this.lookId);
  }

  get params() {
    return this.values[this.lookId];
  }

  setLook(id) {
    if (!this.looks.has(id) || id === this.lookId) return;
    this.lookId = id;
    if (this.select) this.select.value = id;
    this.renderControls();
    this.build();
  }

  setParam(paramId, value) {
    const param = this.look.params.find((p) => p.id === paramId);
    if (!param) return;
    const next = coerce(param, value);
    if (this.params[paramId] === next) return;
    this.params[paramId] = next;
    this.refreshControls();
    this.build();
  }

  // Tear the current look down and build it again from its settings
  build() {
    if (!this.group) return;
    this.instance?.dispose();
    this.group.clear();
    this.group.rotation.set(0, 0, 0);
    this.group.position.set(0, 0, 0);
    this.group.scale.setScalar(this.baseScale);
    this.instance = this.look.create({ group: this.group, params: this.params, palette: this.app.colorPalette });
  }

  // `audioData` is the playing track (null when nothing is playing) and
  // drives everything that pulses. `stillData` is the paused moment, which
  // looks may draw but which doesn't pulse anything.
  update(rotationSpeed, audioData, now = Date.now(), stillData = null) {
    if (!this.instance) return;
    const routing = this.app.audioRouting;
    const frame = this.frame;
    frame.now = now;
    frame.audio = audioData ?? stillData;

    // The area visible at the origin from the camera's usual distance
    const camera = this.app.rendererManager.camera;
    frame.view.height = 2 * CAMERA_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    frame.view.width = frame.view.height * camera.aspect;
    frame.rotationSpeed = rotationSpeed;
    frame.baseScale = this.baseScale;
    frame.scale = routing ? routing.value('scalePulse', audioData) : 0;
    frame.rotation = routing ? routing.value('rotationBoost', audioData) : 0;
    frame.hue = routing ? routing.value('hueShift', audioData) : 0;
    this.instance.update(frame);
  }

  applyPalette() {
    this.instance?.applyPalette?.();
  }

  get tallOrbit() {
    return !!this.instance?.tallOrbit;
  }

  // Which of the shared controls the current look responds to
  controlUse() {
    const rotates = this.look.rotates ?? true;
    return {
      colorMode: true,
      primary: true,
      secondary: true,
      hueRouting: true,
      hint: '',
      rotation: typeof rotates === 'function' ? rotates(this.params) : rotates,
      needsTrack: !!this.look.needsTrack,
      ...this.look.colors?.(this.params, this.app.colorPalette),
    };
  }

  // --- Controls ---------------------------------------------------------------

  fillSelect() {
    if (!this.select) return;
    this.select.replaceChildren(...[...this.looks.values()].map((look) => new Option(look.name, look.id)));
    this.select.value = this.lookId;
  }

  renderControls() {
    if (!this.container) return;
    const look = this.look;
    this.controls = look.params.map((param) => this.makeControl(param));
    this.container.replaceChildren(...this.controls.map((control) => control.row));

    if (this.section) {
      this.section.style.display = look.params.length ? '' : 'none';
      const summary = this.section.querySelector('summary');
      if (summary) summary.textContent = `${look.name} Settings`;
    }
    this.refreshControls();
  }

  makeControl(param) {
    const id = `look-${this.lookId}-${param.id}`;
    const row = document.createElement(param.type === 'toggle' ? 'label' : 'div');
    let input;
    let valueLabel = null;

    if (param.type === 'toggle') {
      row.className = 'flex items-center justify-between mb-3 cursor-pointer';
      row.innerHTML = `
        <span class="text-sm"></span>
        <div class="relative">
          <input type="checkbox" class="sr-only peer">
          <div class="w-11 h-6 bg-lr-button rounded-full peer-checked:bg-lr-accent transition-colors"></div>
          <div class="absolute left-1 top-1 w-4 h-4 bg-white rounded-full transition-transform peer-checked:translate-x-5"></div>
        </div>`;
      row.querySelector('span').textContent = param.label;
      input = row.querySelector('input');
      input.addEventListener('change', () => this.setParam(param.id, input.checked));
    } else {
      row.className = 'mb-3';
      const label = document.createElement('label');
      label.className = 'flex justify-between text-xs text-lr-dim mb-1';
      label.htmlFor = id;
      label.append(Object.assign(document.createElement('span'), { textContent: param.label }));
      if (param.showValue) {
        valueLabel = document.createElement('span');
        label.append(valueLabel);
      }

      if (param.type === 'range') {
        input = Object.assign(document.createElement('input'), { type: 'range', min: param.min, max: param.max, step: param.step });
        input.addEventListener('input', () => this.setParam(param.id, input.value));
      } else {
        input = document.createElement('select');
        input.className = SELECT_CLASS;
        input.append(...param.options.map((o) => new Option(o.label, o.value)));
        input.addEventListener('change', () => this.setParam(param.id, input.value));
      }
      row.append(label, input);
    }

    input.id = id;
    return { param, row, input, valueLabel };
  }

  // Bring the controls in line with the values: what they show, and which of
  // them apply right now
  refreshControls() {
    const params = this.params;
    for (const { param, row, input, valueLabel } of this.controls) {
      const value = params[param.id];
      if (param.type === 'toggle') input.checked = value;
      else input.value = value;
      if (valueLabel) valueLabel.textContent = value;
      row.style.display = !param.visible || param.visible(params) ? '' : 'none';
    }
  }

  // --- Presets ----------------------------------------------------------------

  // The current look and its settings, as preset entries
  getState() {
    return toState(this.look, this.params);
  }

  // Apply the look entries of a preset. A preset that names a look sets every
  // setting of it (ones it doesn't mention go back to their defaults); one
  // that names none leaves the look alone, so effects-only changes never
  // rebuild the scene.
  applyState(rawState) {
    const state = migrateState(rawState);
    const id = state[LOOK_KEY];
    if (!this.looks.has(id)) return;

    const look = this.looks.get(id);
    const next = { ...defaultValues(look), ...fromState(look, state) };
    const current = this.values[id];
    const changed = id !== this.lookId || look.params.some((p) => current[p.id] !== next[p.id]);
    if (!changed) return;

    const lookChanged = id !== this.lookId;
    this.values[id] = next;
    this.lookId = id;
    if (this.select) this.select.value = id;
    if (lookChanged) this.renderControls();
    else this.refreshControls();
    this.build();

    // Lets the rest of the sidebar react (which color controls apply, etc.)
    this.select?.dispatchEvent(new Event('lookchange', { bubbles: true }));
  }

  // A random look with random settings, as preset entries
  randomState() {
    const looks = [...this.looks.values()];
    let roll = Math.random() * looks.reduce((sum, look) => sum + (look.randomWeight ?? 1), 0);
    const look = looks.find((candidate) => (roll -= candidate.randomWeight ?? 1) < 0) ?? looks[0];

    const pick = (items) => items[Math.floor(Math.random() * items.length)];
    const rand = (min, max) => min + Math.random() * (max - min);
    return toState(look, { ...defaultValues(look), ...look.randomize?.({ pick, rand }) });
  }
}
