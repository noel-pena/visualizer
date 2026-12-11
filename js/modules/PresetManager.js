import { PRESET_THUMBS } from './presetThumbs.js';
import { renderGallery, markGallery } from './gallery.js';

const STORAGE_KEY = 'visualizer-presets-v1';
const THUMBS_KEY = 'visualizer-preset-thumbs-v1'; // pictures of the presets you saved
const THUMB_WIDTH = 240;
const THUMB_HEIGHT = 135;

// The preset-managed controls that are part of the page, grouped by how
// they're read/applied. The look and its settings are saved alongside them by
// LookManager, under the look's own keys.
const SELECTS = [
  'color-mode-select',
  'route-scale-band', 'route-rotation-band', 'route-hue-band',
  'route-glitch-band', 'route-bloom-band', 'route-kaleido-band',
];
const CHECKBOXES = [
  'auto-rotate-toggle', 'auto-camera-toggle',
  'bloom-toggle', 'sobel-toggle', 'halftone-toggle', 'pulse-effects-toggle',
  'random-glitch-toggle', 'afterimage-toggle', 'kaleidoscope-toggle',
  'ascii-toggle', 'dot-screen-toggle',
];
const RANGES = [
  'rotation-slider', 'scale-slider', 'afterimage-damp-slider', 'film-noise-slider',
  'route-scale-amount', 'route-rotation-amount', 'route-hue-amount',
  'route-glitch-amount', 'route-bloom-amount', 'route-kaleido-amount',
  // color inputs behave like ranges: value + 'input' event
  'primary-color-input', 'secondary-color-input', 'background-color-input',
];

// A preset that names a look resets that look's settings to their defaults
// before applying its own, so only the differences are listed below. The
// shape keys are the pre-v2 names; LookManager still reads them.
const DEFAULTS = {
  'scene-mode-select': 'Shapes',
  'auto-rotate-toggle': true, 'auto-camera-toggle': false,
  'bloom-toggle': true, 'sobel-toggle': false, 'halftone-toggle': false, 'pulse-effects-toggle': true,
  'random-glitch-toggle': false, 'afterimage-toggle': true, 'kaleidoscope-toggle': false,
  'ascii-toggle': false, 'dot-screen-toggle': false,
  'rotation-slider': 0.005, 'scale-slider': 1, 'afterimage-damp-slider': 0.9, 'film-noise-slider': 0.2,
  'route-scale-band': 'bass', 'route-rotation-band': 'high', 'route-hue-band': 'mid',
  'route-glitch-band': 'bass', 'route-bloom-band': 'off', 'route-kaleido-band': 'off',
  'route-scale-amount': 1, 'route-rotation-amount': 1, 'route-hue-amount': 1,
  'route-glitch-amount': 1, 'route-bloom-amount': 1, 'route-kaleido-amount': 1,
  'color-mode-select': 'spectrum',
  'primary-color-input': '#ffffff', 'secondary-color-input': '#c084fc', 'background-color-input': '#000000',
};

const FACTORY_PRESETS = {
  'Classic Holo': { ...DEFAULTS },
  'Pastel Orb': { ...DEFAULTS, 'smooth-surface-toggle': true, 'afterimage-toggle': false, 'film-noise-slider': 0.1, 'detail-slider': 4 },
  'Neon Knot': { ...DEFAULTS, 'shape-select': 'TorusKnot', 'material-select': 'Monochrome', 'rotation-slider': 0.012, 'torus-tubular-slider': 150, 'afterimage-damp-slider': 0.94, 'primary-color-input': '#00ffd0', 'background-color-input': '#03120f' },
  'Gyroscope': { ...DEFAULTS, 'shape-select': 'Torus', 'shape-count-slider': 6, 'rotation-slider': 0.01, 'torus-radial-slider': 8, 'torus-tubular-slider': 60 },
  'Kaleido Dream': { ...DEFAULTS, 'kaleidoscope-toggle': true, 'smooth-surface-toggle': true, 'shape-count-slider': 4, 'auto-camera-toggle': true, 'route-kaleido-band': 'mid' },
  'Synthwave Drive': { ...DEFAULTS, 'scene-mode-select': 'Synthwave', 'film-noise-slider': 0.35, 'rotation-slider': 0.008, 'color-mode-select': 'palette', 'primary-color-input': '#ff2d95', 'secondary-color-input': '#00e5ff', 'background-color-input': '#12032e' },
  'Galaxy Dust': { ...DEFAULTS, 'scene-mode-select': 'Particles', 'afterimage-damp-slider': 0.95, 'rotation-slider': 0.015, 'route-bloom-band': 'bass', 'color-mode-select': 'palette', 'primary-color-input': '#7dd3fc', 'secondary-color-input': '#f0abfc', 'background-color-input': '#020617' },
  'Retro Terminal': { ...DEFAULTS, 'ascii-toggle': true, 'shape-select': 'Box', 'material-select': 'Monochrome', 'random-glitch-toggle': true },
  'Spectrum Wall': { ...DEFAULTS, 'scene-mode-select': 'Spectrum', 'look-Spectrum-bars': 64, 'afterimage-toggle': false, 'film-noise-slider': 0.1, 'color-mode-select': 'palette', 'primary-color-input': '#22d3ee', 'secondary-color-input': '#e879f9', 'background-color-input': '#050510' },
  'Halo Meter': { ...DEFAULTS, 'scene-mode-select': 'Spectrum', 'look-Spectrum-shape': 'Radial', 'look-Spectrum-bars': 96, 'rotation-slider': 0.003, 'afterimage-damp-slider': 0.8, 'route-bloom-band': 'kick' },
  'Scope Trace': { ...DEFAULTS, 'scene-mode-select': 'Scope', 'look-Scope-span': 50, 'afterimage-damp-slider': 0.72, 'film-noise-slider': 0.15, 'color-mode-select': 'palette', 'primary-color-input': '#a7f3d0', 'secondary-color-input': '#34d399', 'background-color-input': '#03100b' },
  'Ridgeline': { ...DEFAULTS, 'scene-mode-select': 'Ridges', 'afterimage-toggle': false, 'film-noise-slider': 0.25, 'color-mode-select': 'palette', 'primary-color-input': '#ffffff', 'secondary-color-input': '#9ca3af', 'background-color-input': '#000000' },
  'Pulse Rings': { ...DEFAULTS, 'scene-mode-select': 'Rings', 'look-Rings-rings': 8, 'rotation-slider': 0.004, 'afterimage-damp-slider': 0.88, 'route-bloom-band': 'kick', 'color-mode-select': 'palette', 'primary-color-input': '#fb7185', 'secondary-color-input': '#fbbf24', 'background-color-input': '#0c0407' },
  'Heat Map': { ...DEFAULTS, 'scene-mode-select': 'Spectrogram', 'afterimage-toggle': false, 'bloom-toggle': false, 'film-noise-slider': 0.12, 'color-mode-select': 'palette', 'primary-color-input': '#7c3aed', 'secondary-color-input': '#fde047', 'background-color-input': '#05030f' },
  'Stereo Field': { ...DEFAULTS, 'scene-mode-select': 'Vectorscope', 'afterimage-damp-slider': 0.86, 'film-noise-slider': 0.12, 'color-mode-select': 'palette', 'primary-color-input': '#0ea5e9', 'secondary-color-input': '#a7f3d0', 'background-color-input': '#020a12' },
  'Studio Meter': { ...DEFAULTS, 'scene-mode-select': 'Levels', 'afterimage-toggle': false, 'film-noise-slider': 0.1, 'color-mode-select': 'palette', 'primary-color-input': '#4ade80', 'secondary-color-input': '#f43f5e', 'background-color-input': '#060606' },
  'Constellation': { ...DEFAULTS, 'scene-mode-select': 'Plexus', 'rotation-slider': 0.002, 'afterimage-damp-slider': 0.7, 'route-bloom-band': 'kick', 'film-noise-slider': 0.15, 'color-mode-select': 'palette', 'primary-color-input': '#60a5fa', 'secondary-color-input': '#f0abfc', 'background-color-input': '#04040c' },
  'Slipstream': { ...DEFAULTS, 'scene-mode-select': 'Flow', 'afterimage-damp-slider': 0.93, 'film-noise-slider': 0.12, 'color-mode-select': 'palette', 'primary-color-input': '#f97316', 'secondary-color-input': '#38bdf8', 'background-color-input': '#050608' },
  'Liner Notes': { ...DEFAULTS, 'route-hue-band': 'off', 'scene-mode-select': 'WavePrint', 'bloom-toggle': false, 'afterimage-toggle': false, 'pulse-effects-toggle': false, 'film-noise-slider': 0.12, 'color-mode-select': 'palette', 'primary-color-input': '#1c1917', 'secondary-color-input': '#b91c1c', 'background-color-input': '#f1ece1' },
  'Long Player': { ...DEFAULTS, 'scene-mode-select': 'Spiral', 'rotation-slider': 0, 'bloom-toggle': false, 'afterimage-toggle': false, 'pulse-effects-toggle': false, 'film-noise-slider': 0.15, 'color-mode-select': 'palette', 'primary-color-input': '#fde68a', 'secondary-color-input': '#f97316', 'background-color-input': '#0b0a09' },
  'Fingerprint': { ...DEFAULTS, 'scene-mode-select': 'Disc', 'bloom-toggle': false, 'afterimage-toggle': false, 'pulse-effects-toggle': false, 'film-noise-slider': 0.1, 'color-mode-select': 'palette', 'primary-color-input': '#0f766e', 'secondary-color-input': '#fef08a', 'background-color-input': '#04090a' },
  'Singing Plate': { ...DEFAULTS, 'scene-mode-select': 'Chladni', 'afterimage-damp-slider': 0.8, 'film-noise-slider': 0.15, 'color-mode-select': 'palette', 'primary-color-input': '#fef3c7', 'secondary-color-input': '#f59e0b', 'background-color-input': '#0a0806' },
  'Ink Bloom': { ...DEFAULTS, 'scene-mode-select': 'Ink', 'afterimage-toggle': false, 'bloom-toggle': false, 'film-noise-slider': 0.15, 'color-mode-select': 'palette', 'primary-color-input': '#1d4ed8', 'secondary-color-input': '#f472b6', 'background-color-input': '#f4efe6' },
  'Soft Body': { ...DEFAULTS, 'scene-mode-select': 'Blob', 'rotation-slider': 0.004, 'afterimage-toggle': false, 'film-noise-slider': 0.15, 'route-bloom-band': 'kick', 'color-mode-select': 'palette', 'primary-color-input': '#312e81', 'secondary-color-input': '#67e8f9', 'background-color-input': '#03030a' },
  'Warp Gate': { ...DEFAULTS, 'scene-mode-select': 'Tunnel', 'rotation-slider': 0.003, 'afterimage-damp-slider': 0.82, 'route-bloom-band': 'kick', 'film-noise-slider': 0.12, 'color-mode-select': 'palette', 'primary-color-input': '#f0abfc', 'secondary-color-input': '#22d3ee', 'background-color-input': '#04020a' },
  'Tape Counter': { ...DEFAULTS, 'route-hue-band': 'off', 'scene-mode-select': 'WaveBar', 'bloom-toggle': false, 'afterimage-toggle': false, 'pulse-effects-toggle': false, 'auto-camera-toggle': false, 'film-noise-slider': 0.1, 'color-mode-select': 'palette', 'primary-color-input': '#16130f', 'secondary-color-input': '#e8562a', 'background-color-input': '#e4e0d4' },
  'Newsprint Ring': { ...DEFAULTS, 'dot-screen-toggle': true, 'material-select': 'Lit', 'smooth-surface-toggle': true, 'shape-select': 'Dodecahedron', 'shape-count-slider': 8, 'layout-select': 'Radial', 'auto-camera-toggle': true },
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rand = (min, max) => min + Math.random() * (max - min);

const hslToHex = (h, s, l) => {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

export class PresetManager {
  constructor(app) {
    this.app = app;
    this.autopilotEnabled = false;
    this.autopilotSync = 'timer'; // 'timer' | 'beats'
    this.autopilotTimer = null;
    this.beatCounter = 0;
  }

  init() {
    this.refreshPresetList();

    const presetSelect = document.getElementById('preset-select');
    if (presetSelect) {
      presetSelect.addEventListener('change', (e) => {
        const state = this.getPreset(e.target.value);
        if (state) this.applyState(state);
        this.markSelected();
      });
    }

    document.getElementById('preset-save-btn')?.addEventListener('click', () => this.saveCurrentAsPreset());
    document.getElementById('preset-delete-btn')?.addEventListener('click', () => this.deleteSelectedPreset());
    document.getElementById('randomize-btn')?.addEventListener('click', () => this.applyState(this.randomState()));

    const autopilotToggle = document.getElementById('autopilot-toggle');
    if (autopilotToggle) {
      autopilotToggle.addEventListener('change', (e) => {
        this.autopilotEnabled = e.target.checked;
        this.beatCounter = 0;
        this.restartAutopilotTimer();
      });
    }

    const syncSelect = document.getElementById('autopilot-sync-select');
    const timerControl = document.getElementById('autopilot-timer-control');
    const barsControl = document.getElementById('autopilot-bars-control');
    if (syncSelect) {
      syncSelect.addEventListener('change', (e) => {
        this.autopilotSync = e.target.value;
        this.beatCounter = 0;
        this.restartAutopilotTimer();
        if (timerControl) timerControl.style.display = this.autopilotSync === 'timer' ? 'block' : 'none';
        if (barsControl) barsControl.style.display = this.autopilotSync === 'beats' ? 'block' : 'none';
      });
    }

    const intervalSlider = document.getElementById('autopilot-interval-slider');
    const intervalValue = document.getElementById('autopilot-interval-value');
    if (intervalSlider) {
      intervalSlider.addEventListener('input', (e) => {
        if (intervalValue) intervalValue.textContent = `${e.target.value}s`;
        this.restartAutopilotTimer();
      });
    }

    const barsSlider = document.getElementById('autopilot-bars-slider');
    const barsValue = document.getElementById('autopilot-bars-value');
    if (barsSlider) {
      barsSlider.addEventListener('input', (e) => {
        if (barsValue) barsValue.textContent = `${e.target.value} bar${e.target.value === '1' ? '' : 's'}`;
        this.beatCounter = 0;
      });
    }

    // Beat-synced mode: tick on bar boundaries (4 beats of the track's tempo
    // grid = 1 bar)
    this.app.audioManager?.gridBeatCallbacks.push(() => {
      if (!this.autopilotEnabled || this.autopilotSync !== 'beats') return;
      this.beatCounter++;
      const bars = parseInt(document.getElementById('autopilot-bars-slider')?.value || '4');
      if (this.beatCounter >= bars * 4) {
        this.beatCounter = 0;
        this.autopilotTick();
      }
    });
  }

  // --- State capture & apply -------------------------------------------------

  getState() {
    const state = { ...this.app.lookManager.getState() };
    const read = (id, prop) => {
      const el = document.getElementById(id);
      if (el) state[id] = prop === 'checked' ? el.checked : el.value;
    };
    SELECTS.forEach(id => read(id, 'value'));
    CHECKBOXES.forEach(id => read(id, 'checked'));
    RANGES.forEach(id => read(id, 'value'));
    return state;
  }

  // The look goes first, in one rebuild. Everything else is applied by driving
  // the real DOM controls and firing their events, so all existing
  // UIController wiring (pass toggles, visibility) just works.
  applyState(state) {
    this.app.lookManager.applyState(state);

    const apply = (id, isCheckbox, eventName) => {
      if (!(id in state)) return;
      const el = document.getElementById(id);
      if (!el) return;
      if (isCheckbox) {
        const target = !!state[id];
        if (el.checked === target) return;
        el.checked = target;
      } else {
        if (String(el.value) === String(state[id])) return;
        el.value = state[id];
      }
      el.dispatchEvent(new Event(eventName, { bubbles: true }));
    };
    SELECTS.forEach(id => apply(id, false, 'change'));
    CHECKBOXES.forEach(id => apply(id, true, 'change'));
    RANGES.forEach(id => apply(id, false, 'input'));
  }

  // --- Presets ---------------------------------------------------------------

  getUserPresets() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  setUserPresets(presets) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  }

  getPreset(name) {
    if (name in FACTORY_PRESETS) return FACTORY_PRESETS[name];
    return this.getUserPresets()[name] || null;
  }

  getAllPresetNames() {
    return [...Object.keys(FACTORY_PRESETS), ...Object.keys(this.getUserPresets())];
  }

  saveCurrentAsPreset() {
    const nameInput = document.getElementById('preset-name-input');
    let name = nameInput?.value.trim();
    if (!name) name = `Preset ${Object.keys(this.getUserPresets()).length + 1}`;
    if (name in FACTORY_PRESETS) name = `${name} (mine)`;

    const presets = this.getUserPresets();
    presets[name] = this.getState();
    this.setUserPresets(presets);
    this.setUserThumb(name, this.photograph());

    if (nameInput) nameInput.value = '';
    this.refreshPresetList(name);
  }

  deleteSelectedPreset() {
    const presetSelect = document.getElementById('preset-select');
    const name = presetSelect?.value;
    if (!name || name in FACTORY_PRESETS) return; // factory presets can't be deleted

    const presets = this.getUserPresets();
    delete presets[name];
    this.setUserPresets(presets);
    this.setUserThumb(name, null);
    this.refreshPresetList();
  }

  refreshPresetList(selectName = '') {
    const presetSelect = document.getElementById('preset-select');
    if (!presetSelect) return;

    presetSelect.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '— Select Preset —';
    presetSelect.appendChild(placeholder);

    const addGroup = (label, names) => {
      if (names.length === 0) return;
      const group = document.createElement('optgroup');
      group.label = label;
      names.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        group.appendChild(opt);
      });
      presetSelect.appendChild(group);
    };
    addGroup('Factory', Object.keys(FACTORY_PRESETS));
    addGroup('My Presets', Object.keys(this.getUserPresets()));

    presetSelect.value = selectName;
    this.renderGallery();
  }

  // --- Gallery ---------------------------------------------------------------

  getUserThumbs() {
    try {
      return JSON.parse(localStorage.getItem(THUMBS_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  setUserThumb(name, picture) {
    const thumbs = this.getUserThumbs();
    if (picture) thumbs[name] = picture;
    else delete thumbs[name];
    try {
      localStorage.setItem(THUMBS_KEY, JSON.stringify(thumbs));
    } catch (e) {
      // Out of room: the preset is still saved, and gets a color swatch instead
    }
  }

  // A small picture of what's on screen now, cropped to the gallery's shape
  photograph() {
    const canvas = this.app.rendererManager?.renderer?.domElement;
    if (!canvas?.width) return null;
    try {
      this.app.postProcessor.render(); // a fresh frame, or the canvas may read back empty
      const small = document.createElement('canvas');
      small.width = THUMB_WIDTH;
      small.height = THUMB_HEIGHT;
      const scale = Math.max(THUMB_WIDTH / canvas.width, THUMB_HEIGHT / canvas.height);
      const width = canvas.width * scale;
      const height = canvas.height * scale;
      small.getContext('2d').drawImage(canvas, (THUMB_WIDTH - width) / 2, (THUMB_HEIGHT - height) / 2, width, height);
      return small.toDataURL('image/jpeg', 0.72);
    } catch (e) {
      return null;
    }
  }

  // For a preset with no picture: its background and two colors
  swatch(state) {
    const background = state['background-color-input'] || '#000000';
    if (state['color-mode-select'] !== 'palette') {
      return `linear-gradient(135deg, ${background} 0 55%, #f472b6 55% 66%, #facc15 66% 77%, #34d399 77% 88%, #60a5fa 88%)`;
    }
    const primary = state['primary-color-input'] || '#ffffff';
    const secondary = state['secondary-color-input'] || '#c084fc';
    return `linear-gradient(135deg, ${background} 0 55%, ${primary} 55% 78%, ${secondary} 78%)`;
  }

  // One tile per preset: its picture with its name across the bottom
  renderGallery() {
    const gallery = document.getElementById('preset-gallery');
    if (!gallery) return;
    const userThumbs = this.getUserThumbs();
    const tiles = (names, thumbs) => names.map((name) => ({ id: name, name, picture: thumbs[name], swatch: this.swatch(this.getPreset(name) || {}) }));
    const mine = Object.keys(this.getUserPresets());
    renderGallery(gallery, [
      { label: 'Yours', items: tiles(mine, userThumbs) },
      { label: mine.length ? 'Built in' : '', items: tiles(Object.keys(FACTORY_PRESETS), PRESET_THUMBS) },
    ], (name) => {
      const presetSelect = document.getElementById('preset-select');
      presetSelect.value = name;
      presetSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    this.markSelected();
  }

  // Outline the chosen preset's tile; only presets you saved can be deleted
  markSelected() {
    const name = document.getElementById('preset-select')?.value || '';
    const gallery = document.getElementById('preset-gallery');
    if (gallery) markGallery(gallery, name);
    const deleteButton = document.getElementById('preset-delete-btn');
    if (deleteButton) deleteButton.disabled = !name || name in FACTORY_PRESETS;
  }

  // --- Randomizer ------------------------------------------------------------

  // Full random look. Curated rather than uniform: looks weight themselves,
  // at most a couple of full-screen stylizer passes at once.
  randomState() {
    // Each look randomizes its own settings
    const state = { ...DEFAULTS, ...this.app.lookManager.randomState() };

    state['rotation-slider'] = rand(0.002, 0.025).toFixed(3);
    state['scale-slider'] = rand(0.6, 1.6).toFixed(1);
    state['auto-camera-toggle'] = Math.random() < 0.3;

    Object.assign(state, this.randomEffectsState());
    return state;
  }

  // Effects-only random: safe to apply mid-recording — never rebuilds geometry,
  // so there's no visual pop, just an evolving treatment of the same scene.
  randomEffectsState() {
    const state = {};
    state['bloom-toggle'] = Math.random() < 0.8;
    state['afterimage-toggle'] = Math.random() < 0.5;
    state['afterimage-damp-slider'] = rand(0.7, 0.96).toFixed(2);
    state['film-noise-slider'] = rand(0, 0.5).toFixed(2);
    state['pulse-effects-toggle'] = Math.random() < 0.7;
    state['random-glitch-toggle'] = Math.random() < 0.3;

    // Full-screen stylizers muddy each other when stacked — allow 0-2
    const stylizers = ['sobel-toggle', 'halftone-toggle', 'kaleidoscope-toggle', 'ascii-toggle', 'dot-screen-toggle'];
    stylizers.forEach(id => { state[id] = false; });
    const roll = Math.random();
    if (roll > 0.5) state[pick(stylizers)] = true;
    if (roll > 0.9) state[pick(stylizers)] = true;

    // Colors — half the time pick a harmonious random palette
    if (Math.random() < 0.5) {
      const h = Math.random();
      const spread = pick([0.08, 0.33, 0.5]); // analogous, triadic, complementary
      state['color-mode-select'] = 'palette';
      state['primary-color-input'] = hslToHex(h, 0.85, 0.62);
      state['secondary-color-input'] = hslToHex((h + spread) % 1, 0.85, 0.62);
      state['background-color-input'] = hslToHex((h + 0.5) % 1, 0.45, 0.06);
    } else {
      state['color-mode-select'] = 'spectrum';
      state['primary-color-input'] = pick(['#ffffff', '#ffffff', hslToHex(Math.random(), 0.9, 0.7)]);
      state['secondary-color-input'] = DEFAULTS['secondary-color-input'];
      state['background-color-input'] = pick([DEFAULTS['background-color-input'], '#000000', hslToHex(Math.random(), 0.4, 0.05)]);
    }

    // Audio routing — bias toward the classic mapping, occasionally rewire
    state['route-scale-band'] = pick(['bass', 'bass', 'bass', 'mid', 'avg']);
    state['route-rotation-band'] = pick(['high', 'high', 'mid', 'bass']);
    state['route-hue-band'] = pick(['mid', 'mid', 'high', 'bass']);
    state['route-glitch-band'] = pick(['bass', 'bass', 'high', 'off']);
    state['route-bloom-band'] = pick(['off', 'off', 'bass', 'avg']);
    state['route-kaleido-band'] = state['kaleidoscope-toggle'] ? pick(['mid', 'high', 'bass']) : 'off';
    ['route-scale-amount', 'route-rotation-amount', 'route-hue-amount', 'route-glitch-amount', 'route-bloom-amount', 'route-kaleido-amount']
      .forEach(id => { state[id] = rand(0.6, 1.6).toFixed(2); });

    return state;
  }

  // --- Auto-Pilot ------------------------------------------------------------

  // The interval timer only runs in 'timer' sync mode; 'beats' mode ticks
  // from the beat callback registered in init().
  restartAutopilotTimer() {
    if (this.autopilotTimer) {
      clearInterval(this.autopilotTimer);
      this.autopilotTimer = null;
    }
    if (this.autopilotEnabled && this.autopilotSync === 'timer') {
      const intervalSlider = document.getElementById('autopilot-interval-slider');
      const seconds = intervalSlider ? parseInt(intervalSlider.value) : 8;
      this.autopilotTimer = setInterval(() => this.autopilotTick(), seconds * 1000);
    }
  }

  autopilotTick() {
    const mode = document.getElementById('autopilot-mode-select')?.value || 'effects';
    if (mode === 'presets') {
      const names = this.getAllPresetNames();
      const name = pick(names);
      this.applyState(this.getPreset(name));
      const presetSelect = document.getElementById('preset-select');
      if (presetSelect) presetSelect.value = name;
      this.markSelected();
    } else if (mode === 'full') {
      this.applyState(this.randomState());
    } else {
      this.applyState(this.randomEffectsState());
    }
  }
}
