import * as THREE from 'three';
import { LOOKS } from './looks/index.js';
import { LOOK_KEY, coerce, defaultValues, fromState, migrateState, toState } from './looks/params.js';
import { LAYOUTS, LAYOUT_KEY, CELLS_KEY, findLayout, cellCount, cellAt } from './looks/layouts.js';

// What a newly opened cell shows, in order of preference
const NEW_CELL_LOOKS = ['Spectrum', 'Scope', 'Rings', 'Flow', 'Plexus', 'Ridges', 'Spectrogram', 'Vectorscope', 'Levels'];

const CAMERA_DISTANCE = 5; // where EffectController keeps the camera

const SELECT_CLASS = 'w-full bg-lr-field border border-lr-line rounded py-1.5 px-3 text-sm focus:outline-none focus:border-lr-accent';

// Owns the looks (see looks/index.js): how the frame is divided into cells,
// which look each cell shows and its settings, the controls for the cell
// being edited, and how all of it is saved in presets.
//
// Most of the app only ever asks about "the look", meaning the cell being
// edited: lookId, look, params, instance and group all refer to it.
export class LookManager {
  constructor(app) {
    this.app = app;
    this.root = null; // holds every cell's group
    this.baseScale = 1.0;

    this.looks = new Map();
    this.layout = LAYOUTS[0];
    // Cells keep their look when a smaller layout hides them, so going back
    // to a bigger one brings them back as they were
    this.cells = []; // { lookId, values: { look id: { param id: value } }, group, instance }
    this.active = 0; // the cell the sidebar is editing

    this.select = null; // the Scene menu
    this.layoutSelect = null;
    this.cellMap = null; // a small plan of the cells, for choosing which to edit
    this.section = null; // the settings section, hidden for looks without any
    this.container = null; // where the settings controls go
    this.controls = []; // { param, row, input, valueLabel }

    this.frame = { now: 0, audio: null, view: { width: 1, height: 1, dots: 1 }, rotationSpeed: 0, baseScale: 1, scale: 0, rotation: 0, hue: 0 };

    LOOKS.forEach((look) => this.register(look));
  }

  register(look) {
    this.looks.set(look.id, look);
    if (this.select) this.fillSelect();
  }

  init() {
    this.root = new THREE.Group();
    this.app.rendererManager.scene.add(this.root);
    this.baseScale = parseFloat(document.getElementById('scale-slider')?.value || '1.0');

    this.select = document.getElementById(LOOK_KEY);
    this.layoutSelect = document.getElementById('look-layout-select');
    this.cellMap = document.getElementById('look-cell-map');
    this.section = document.getElementById('look-settings-section');
    this.container = document.getElementById('look-settings');

    this.cells = [this.makeCell(this.looks.keys().next().value)];
    this.fillSelect();
    this.select?.addEventListener('change', (e) => this.setLook(e.target.value));

    if (this.layoutSelect) {
      this.layoutSelect.replaceChildren(...LAYOUTS.map((layout) => new Option(layout.name, layout.id)));
      this.layoutSelect.addEventListener('change', (e) => this.setLayout(e.target.value));
    }
    // Clicking a cell in the picture chooses it for editing
    this.app.rendererManager.renderer?.domElement.addEventListener('click', (e) => {
      if (this.shownCells.length < 2) return;
      const box = e.currentTarget.getBoundingClientRect();
      this.setActive(cellAt(this.layout, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height));
    });

    this.renderControls();
    this.renderCellMap();
    this.build();
  }

  // --- Cells ------------------------------------------------------------------

  makeCell(lookId) {
    const group = new THREE.Group();
    this.root?.add(group);
    return { lookId, values: {}, group, instance: null };
  }

  // A cell's settings for a look, starting from the look's defaults
  paramsOf(cell, lookId = cell.lookId) {
    return (cell.values[lookId] ??= defaultValues(this.looks.get(lookId)));
  }

  // The cells the layout has room for
  get shownCells() {
    return this.cells.slice(0, cellCount(this.layout));
  }

  get cell() {
    return this.cells[this.active];
  }

  get lookId() {
    return this.cell?.lookId ?? null;
  }

  get look() {
    return this.looks.get(this.lookId);
  }

  get params() {
    return this.paramsOf(this.cell);
  }

  get instance() {
    return this.cell?.instance ?? null;
  }

  get group() {
    return this.cell?.group ?? null;
  }

  // A look for a newly opened cell: the first of these not already showing,
  // so a fresh grid is a spread of looks rather than one repeated
  nextLook() {
    const showing = new Set(this.cells.map((cell) => cell.lookId));
    const order = [...NEW_CELL_LOOKS, ...this.looks.keys()].filter((id) => this.looks.has(id));
    return order.find((id) => !showing.has(id)) ?? order[this.cells.length % order.length];
  }

  // Make the cells match the layout: open any that are missing, build the
  // ones now showing and put away the rest
  fitCells() {
    const count = cellCount(this.layout);
    while (this.cells.length < count) this.cells.push(this.makeCell(this.nextLook()));
    this.cells.forEach((cell, index) => {
      if (index < count) {
        if (!cell.instance) this.build(cell);
      } else if (cell.instance) {
        cell.instance.dispose();
        cell.instance = null;
        cell.group.clear();
      }
    });
    if (this.active >= count) this.active = 0;
  }

  setLayout(id) {
    const layout = findLayout(id);
    if (!layout || layout === this.layout) return;
    this.layout = layout;
    this.fitCells();
    this.syncSidebar();
    this.announce();
  }

  setActive(index) {
    if (index === this.active || index < 0 || index >= this.shownCells.length) return;
    this.active = index;
    this.syncSidebar();
    this.announce();
  }

  setLook(id) {
    if (!this.looks.has(id) || id === this.lookId) return;
    this.cell.lookId = id;
    this.syncSidebar();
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

  // Tear a cell's look down and build it again from its settings
  build(cell = this.cell) {
    if (!cell?.group) return;
    cell.instance?.dispose();
    cell.group.clear();
    cell.group.rotation.set(0, 0, 0);
    cell.group.position.set(0, 0, 0);
    cell.group.scale.setScalar(this.baseScale);
    cell.instance = this.looks.get(cell.lookId).create({ group: cell.group, params: this.paramsOf(cell), palette: this.app.colorPalette });
  }

  // `audioData` is the playing track (null when nothing is playing) and
  // drives everything that pulses. `stillData` is the paused moment, which
  // looks may draw but which doesn't pulse anything.
  update(rotationSpeed, audioData, now = Date.now(), stillData = null) {
    const routing = this.app.audioRouting;
    const frame = this.frame;
    frame.now = now;
    frame.audio = audioData ?? stillData;

    // The area visible at the origin from the camera's usual distance. Each
    // cell is drawn through a camera shaped to it (see CellsPass), so that
    // area is the cell's share of the frame.
    const camera = this.app.rendererManager.camera;
    frame.view.height = 2 * CAMERA_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    frame.view.width = (frame.view.height * camera.aspect * this.layout.rows) / this.layout.columns;
    // Dots are sized against the whole frame's height, not the cell's
    frame.view.dots = 1 / this.layout.rows;
    frame.rotationSpeed = rotationSpeed;
    frame.baseScale = this.baseScale;
    frame.scale = routing ? routing.value('scalePulse', audioData) : 0;
    frame.rotation = routing ? routing.value('rotationBoost', audioData) : 0;
    frame.hue = routing ? routing.value('hueShift', audioData) : 0;
    for (const cell of this.shownCells) cell.instance?.update(frame);
  }

  applyPalette() {
    for (const cell of this.shownCells) cell.instance?.applyPalette?.();
  }

  get tallOrbit() {
    return this.shownCells.length === 1 && !!this.instance?.tallOrbit;
  }

  // Which of the shared controls the looks on screen respond to: a control
  // shows if any cell uses it
  controlUse() {
    const use = { colorMode: false, primary: false, secondary: false, hueRouting: false, hint: '', rotation: false, needsTrack: false };
    for (const cell of this.shownCells) {
      const look = this.looks.get(cell.lookId);
      const params = this.paramsOf(cell);
      const rotates = look.rotates ?? true;
      const mine = {
        colorMode: true,
        primary: true,
        secondary: true,
        hueRouting: true,
        hint: '',
        rotation: typeof rotates === 'function' ? rotates(params) : rotates,
        needsTrack: !!look.needsTrack,
        ...look.colors?.(params, this.app.colorPalette),
      };
      for (const key of Object.keys(use)) {
        if (key === 'hint') use.hint = cell === this.cell ? mine.hint : use.hint;
        else use[key] = use[key] || !!mine[key];
      }
    }
    return use;
  }

  // --- Controls ---------------------------------------------------------------

  fillSelect() {
    if (!this.select) return;
    this.select.replaceChildren(...[...this.looks.values()].map((look) => new Option(look.name, look.id)));
    this.select.value = this.lookId;
  }

  // Bring everything in the sidebar in line with the cell being edited
  syncSidebar() {
    if (this.select) this.select.value = this.lookId;
    if (this.layoutSelect) this.layoutSelect.value = this.layout.id;
    this.renderControls();
    this.renderCellMap();
  }

  // Lets the rest of the sidebar react (which color controls apply, etc.)
  announce() {
    this.select?.dispatchEvent(new Event('lookchange', { bubbles: true }));
  }

  // A plan of the frame with a button per cell, hidden when there is one
  renderCellMap() {
    if (!this.cellMap) return;
    const cells = this.shownCells;
    this.cellMap.style.display = cells.length > 1 ? 'grid' : 'none';
    this.cellMap.style.gridTemplateColumns = `repeat(${this.layout.columns}, minmax(0, 1fr))`;
    this.cellMap.replaceChildren(...cells.map((cell, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = this.looks.get(cell.lookId).name;
      button.title = `Edit cell ${index + 1}`;
      button.className = index === this.active
        ? 'rounded border border-lr-accent bg-lr-button text-white text-[11px] leading-tight py-2 px-1 truncate'
        : 'rounded border border-lr-line bg-lr-field text-lr-dim text-[11px] leading-tight py-2 px-1 truncate';
      button.addEventListener('click', () => this.setActive(index));
      return button;
    }));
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

  cellState(cell) {
    return toState(this.looks.get(cell.lookId), this.paramsOf(cell));
  }

  // The layout and every cell's look and settings, as preset entries. The
  // first cell is stored the way a single look always was; the rest follow
  // as a list.
  getState() {
    const [first, ...rest] = this.shownCells;
    return { ...this.cellState(first), [LAYOUT_KEY]: this.layout.id, [CELLS_KEY]: rest.map((cell) => this.cellState(cell)) };
  }

  // Set a cell from preset entries. A preset that names a look sets every
  // setting of it (ones it doesn't mention go back to their defaults).
  // Returns whether anything changed.
  applyCellState(cell, rawState) {
    const state = migrateState(rawState ?? {});
    const id = state[LOOK_KEY];
    if (!this.looks.has(id)) return false;

    const look = this.looks.get(id);
    const next = { ...defaultValues(look), ...fromState(look, state) };
    const current = this.paramsOf(cell, id);
    const changed = id !== cell.lookId || look.params.some((p) => current[p.id] !== next[p.id]);
    if (!changed) return false;

    cell.values[id] = next;
    cell.lookId = id;
    if (cell.instance || this.shownCells.includes(cell)) this.build(cell);
    return true;
  }

  // Apply the look entries of a preset.
  // - One that names a layout sets the whole frame: the layout and every cell.
  // - One that names only a look (every preset from before there were
  //   layouts, and the built-in ones) goes into the cell being edited and
  //   leaves the others alone, so a grid can be filled preset by preset.
  // - One that names neither leaves the looks alone, so effects-only changes
  //   never rebuild the scene.
  applyState(rawState) {
    const layout = findLayout(rawState[LAYOUT_KEY]);
    let changed = false;

    if (layout) {
      if (layout !== this.layout) {
        this.layout = layout;
        changed = true;
      }
      const states = [rawState, ...(Array.isArray(rawState[CELLS_KEY]) ? rawState[CELLS_KEY] : [])];
      const count = cellCount(layout);
      while (this.cells.length < count) this.cells.push(this.makeCell(this.nextLook()));
      for (let index = 0; index < count; index++) {
        if (this.applyCellState(this.cells[index], states[index])) changed = true;
      }
      this.fitCells();
    } else {
      changed = this.applyCellState(this.cell, rawState);
    }

    if (!changed) return;
    this.syncSidebar();
    this.announce();
  }

  randomCellState() {
    const looks = [...this.looks.values()];
    let roll = Math.random() * looks.reduce((sum, look) => sum + (look.randomWeight ?? 1), 0);
    const look = looks.find((candidate) => (roll -= candidate.randomWeight ?? 1) < 0) ?? looks[0];

    const pick = (items) => items[Math.floor(Math.random() * items.length)];
    const rand = (min, max) => min + Math.random() * (max - min);
    return toState(look, { ...defaultValues(look), ...look.randomize?.({ pick, rand }) });
  }

  // A random look with random settings for every cell of the current
  // layout, as preset entries
  randomState() {
    const [first, ...rest] = this.shownCells.map(() => this.randomCellState());
    return { ...first, [LAYOUT_KEY]: this.layout.id, [CELLS_KEY]: rest };
  }
}
