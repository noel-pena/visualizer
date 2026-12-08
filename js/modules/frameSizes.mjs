// Short side of the internal effects buffer at full resolution
const BUFFER_SHORT_SIDE = 2160;
// ...but never more than this many times the output (720p doesn't need 3x)
const MAX_SUPERSAMPLE = 2;
// The preview's buffer, relative to the screen pixels it covers (counting a
// screen as at most MAX_PREVIEW_PIXEL_RATIO pixels per CSS pixel). Raising
// either brings the preview's line weight closer to the export's, at a cost
// in frame rate and battery.
const PREVIEW_SUPERSAMPLE = 1.5;
const MAX_PREVIEW_PIXEL_RATIO = 2;

// Two sizes are in play. The canvas is what's shown, recorded and encoded.
// The effects run in a larger internal buffer and are scaled down onto it,
// which is what keeps wireframe lines fine and edges smooth.
//
// At full resolution the canvas is the output size and the buffer's short
// side is BUFFER_SHORT_SIDE (so 1080p and 4K draw the same picture, lines
// and all). The preview uses fewer pixels for both when the screen couldn't
// show the difference: on a phone that is several times less work.
//
// Returns { canvas: [width, height], buffer: [width, height] }, all even.
export function frameSizes({ outputWidth, outputHeight, cssWidth, cssHeight, pixelRatio = 1, isFull = false }) {
  const outputShort = Math.min(outputWidth, outputHeight);
  const sized = (short) => {
    const scale = short / outputShort;
    const even = (value) => Math.max(2, Math.round((value * scale) / 2) * 2);
    return [even(outputWidth), even(outputHeight)];
  };
  const fullBufferShort = Math.min(BUFFER_SHORT_SIDE, outputShort * MAX_SUPERSAMPLE);

  let canvasShort = outputShort;
  let bufferShort = fullBufferShort;
  if (!isFull) {
    const cssShort = Math.min(cssWidth, cssHeight);
    const screenShort = cssShort * pixelRatio;
    // Phone screens are denser than the eye resolves; count at most 2x
    const previewBufferShort = cssShort * Math.min(pixelRatio, MAX_PREVIEW_PIXEL_RATIO) * PREVIEW_SUPERSAMPLE;
    // Within 10% isn't worth looking different from the export
    if (screenShort < outputShort * 0.9) canvasShort = screenShort;
    if (previewBufferShort < fullBufferShort * 0.9) bufferShort = previewBufferShort;
  }
  return { canvas: sized(canvasShort), buffer: sized(bufferShort) };
}
