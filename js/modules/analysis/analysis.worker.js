import { analyseTrack, transferables } from './analyseTrack.js';

// Runs the track analysis off the main thread so the page keeps drawing.
// In: { channels: Float32Array[], sampleRate }. Out: { result } or { error }.
self.onmessage = (event) => {
  try {
    const { channels, sampleRate } = event.data;
    const result = analyseTrack(channels, sampleRate);
    self.postMessage({ result }, transferables(result));
  } catch (e) {
    self.postMessage({ error: e?.message || String(e) });
  }
};
