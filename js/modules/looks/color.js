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
