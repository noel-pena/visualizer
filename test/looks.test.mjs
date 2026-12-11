import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_KEY, coerce, defaultValues, fromState, migrateState, paramKey, toState } from '../js/modules/looks/params.js';

const look = {
  id: 'Demo',
  params: [
    { id: 'shape', type: 'select', default: 'a', options: [{ value: 'a' }, { value: 'b' }] },
    { id: 'count', type: 'range', min: 1, max: 50, step: 1, default: 1 },
    { id: 'smooth', type: 'toggle', default: false },
  ],
};
const [shape, count, smooth] = look.params;

test('coerce makes stored values safe', () => {
  assert.equal(coerce(count, '12'), 12); // presets store slider values as text
  assert.equal(coerce(count, 999), 50);
  assert.equal(coerce(count, -4), 1);
  assert.equal(coerce(count, 'lots'), 1);
  assert.equal(coerce(count, undefined), 1);

  assert.equal(coerce(shape, 'b'), 'b');
  assert.equal(coerce(shape, 'gone'), 'a'); // an option that no longer exists

  assert.equal(coerce(smooth, true), true);
  assert.equal(coerce(smooth, 'true'), true);
  assert.equal(coerce(smooth, 0), false);
});

test('values survive a round trip through a preset', () => {
  const values = { shape: 'b', count: 7, smooth: true };
  const state = toState(look, values);
  assert.equal(state[LOOK_KEY], 'Demo');
  assert.equal(state[paramKey('Demo', 'count')], 7);
  assert.deepEqual(fromState(look, JSON.parse(JSON.stringify(state))), values);
});

test('a preset only sets what it mentions', () => {
  assert.deepEqual(fromState(look, { [paramKey('Demo', 'count')]: '3', unrelated: 1 }), { count: 3 });
  assert.deepEqual(defaultValues(look), { shape: 'a', count: 1, smooth: false });
  assert.deepEqual(defaultValues({ id: 'Bare' }), {});
});

test('presets saved before v2 still load', () => {
  const saved = { 'scene-mode-select': 'Shapes', 'shape-select': 'TorusKnot', 'shape-count-slider': '6', 'smooth-surface-toggle': true, 'bloom-toggle': false };
  const state = migrateState(saved);
  assert.equal(state['look-Shapes-shape'], 'TorusKnot');
  assert.equal(state['look-Shapes-count'], '6');
  assert.equal(state['look-Shapes-smooth'], true);
  assert.equal(state['bloom-toggle'], false); // everything else passes through
  assert.ok(!('shape-select' in state));

  // If both spellings are present the new one wins
  assert.equal(migrateState({ 'shape-select': 'Box', 'look-Shapes-shape': 'Cone' })['look-Shapes-shape'], 'Cone');
});

test('layouts divide the frame into cells that meet exactly', async () => {
  const { LAYOUTS, cellRect, cellAt, cellCount } = await import('../js/modules/looks/layouts.js');
  for (const layout of LAYOUTS) {
    // An awkward size, so the divisions don't come out even
    const width = 1081;
    const height = 1921;
    let area = 0;
    for (let index = 0; index < cellCount(layout); index++) {
      const rect = cellRect(layout, index, width, height);
      area += rect.width * rect.height;
      assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width && rect.y + rect.height <= height, `${layout.id} cell ${index} is inside the frame`);
      // The middle of a cell is found to be in that cell; y is measured from the bottom
      const across = (rect.x + rect.width / 2) / width;
      const down = 1 - (rect.y + rect.height / 2) / height;
      assert.equal(cellAt(layout, across, down), index, `${layout.id} cell ${index}`);
    }
    assert.equal(area, width * height, `${layout.id} covers the frame with no gaps or overlaps`);
  }
  // The first cell is top left
  const grid = LAYOUTS.find((layout) => layout.id === 'grid4');
  assert.deepEqual(cellRect(grid, 0, 100, 100), { x: 0, y: 50, width: 50, height: 50 });
  assert.equal(cellAt(grid, 0.9, 0.9), 3);
});
