import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameSizes } from '../js/modules/frameSizes.mjs';

const pixels = ([w, h]) => w * h;

test('exports draw the same buffer for 1080p and 4K', () => {
  const hd = frameSizes({ outputWidth: 1920, outputHeight: 1080, isFull: true });
  const uhd = frameSizes({ outputWidth: 3840, outputHeight: 2160, isFull: true });
  assert.deepEqual(hd, { canvas: [1920, 1080], buffer: [3840, 2160] });
  assert.deepEqual(uhd, { canvas: [3840, 2160], buffer: [3840, 2160] });

  // 720p is supersampled 2x, not 3x
  assert.deepEqual(frameSizes({ outputWidth: 1280, outputHeight: 720, isFull: true }).buffer, [2560, 1440]);
  // Portrait measures its short side too
  assert.deepEqual(frameSizes({ outputWidth: 1080, outputHeight: 1920, isFull: true }).buffer, [2160, 3840]);
});

test('a large desktop preview is drawn exactly like the export', () => {
  const preview = frameSizes({ outputWidth: 1920, outputHeight: 1080, cssWidth: 1165, cssHeight: 655, pixelRatio: 2 });
  assert.deepEqual(preview, frameSizes({ outputWidth: 1920, outputHeight: 1080, isFull: true }));
});

test('a phone preview draws a fraction of the export', () => {
  const screen = { cssWidth: 393, cssHeight: 699, pixelRatio: 3 };
  const preview = frameSizes({ outputWidth: 1080, outputHeight: 1920, ...screen });
  const full = frameSizes({ outputWidth: 1080, outputHeight: 1920, isFull: true });
  assert.ok(pixels(preview.buffer) < pixels(full.buffer) / 3, `buffer was ${preview.buffer}`);
  // ...and the same whether the output is 1080p or 4K
  assert.deepEqual(frameSizes({ outputWidth: 2160, outputHeight: 3840, ...screen }).buffer, preview.buffer);
});

test('the preview never exceeds the output or the screen', () => {
  for (const [outputWidth, outputHeight] of [[1920, 1080], [3840, 2160], [1080, 1920], [1080, 1080], [1080, 2340]]) {
    for (const [cssWidth, pixelRatio] of [[200, 1], [393, 3], [900, 2], [3000, 2]]) {
      const cssHeight = (cssWidth * outputHeight) / outputWidth;
      const { canvas, buffer } = frameSizes({ outputWidth, outputHeight, cssWidth, cssHeight, pixelRatio });
      const full = frameSizes({ outputWidth, outputHeight, isFull: true });
      // Either the output itself, or no more than the screen can show
      assert.ok(canvas[0] === outputWidth || canvas[0] <= cssWidth * pixelRatio + 2, `canvas was ${canvas}`);
      assert.ok(buffer[0] <= full.buffer[0]);
      for (const v of [...canvas, ...buffer]) assert.ok(v >= 2 && v % 2 === 0, `${v} should be even`);
      // Same shape as the output, to within rounding
      assert.ok(Math.abs(buffer[0] / buffer[1] - outputWidth / outputHeight) < 0.02);
    }
  }
});
