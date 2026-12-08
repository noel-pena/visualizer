// A look declares its settings as a list of params:
//
//   { id, label, type: 'select', options: [{ value, label }], default }
//   { id, label, type: 'range', min, max, step, default, showValue? }
//   { id, label, type: 'toggle', default }
//
// plus optionally `visible: (params) => boolean`, to hide a setting that
// can't affect the look as currently set.
//
// These helpers turn that list into values, and into the flat
// { controlId: value } objects presets are stored as.

export const LOOK_KEY = 'scene-mode-select'; // preset key holding the look's id

export const paramKey = (lookId, paramId) => `look-${lookId}-${paramId}`;

// Preset keys from before looks declared their own settings
const LEGACY_KEYS = {
  'shape-select': paramKey('Shapes', 'shape'),
  'material-select': paramKey('Shapes', 'material'),
  'layout-select': paramKey('Shapes', 'layout'),
  'smooth-surface-toggle': paramKey('Shapes', 'smooth'),
  'detail-slider': paramKey('Shapes', 'detail'),
  'box-segments-slider': paramKey('Shapes', 'boxSegments'),
  'torus-radial-slider': paramKey('Shapes', 'torusRadial'),
  'torus-tubular-slider': paramKey('Shapes', 'torusTubular'),
  'cone-segments-slider': paramKey('Shapes', 'coneSegments'),
  'shape-count-slider': paramKey('Shapes', 'count'),
};

// A copy of `state` with old keys renamed. A new key wins over its old one.
export function migrateState(state) {
  const out = {};
  for (const [key, value] of Object.entries(state)) {
    const renamed = LEGACY_KEYS[key];
    if (!renamed) out[key] = value;
    else if (!(renamed in state)) out[renamed] = value;
  }
  return out;
}

// Make a stored or typed value safe for a param: the right type, in range,
// one of the options. Anything unusable becomes the default.
export function coerce(param, value) {
  if (param.type === 'toggle') return value === true || value === 'true';

  if (param.type === 'range') {
    const number = typeof value === 'number' ? value : parseFloat(value);
    if (!Number.isFinite(number)) return param.default;
    return Math.min(param.max, Math.max(param.min, number));
  }

  const text = String(value);
  return param.options.some((option) => option.value === text) ? text : param.default;
}

export function defaultValues(look) {
  const values = {};
  for (const param of look.params ?? []) values[param.id] = param.default;
  return values;
}

// The look's values as preset entries
export function toState(look, values) {
  const state = { [LOOK_KEY]: look.id };
  for (const param of look.params ?? []) state[paramKey(look.id, param.id)] = values[param.id];
  return state;
}

// The values a preset holds for `look`, coerced; settings it doesn't mention
// are left out
export function fromState(look, state) {
  const values = {};
  for (const param of look.params ?? []) {
    const key = paramKey(look.id, param.id);
    if (key in state) values[param.id] = coerce(param, state[key]);
  }
  return values;
}
