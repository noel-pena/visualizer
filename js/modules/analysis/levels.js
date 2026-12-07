import { FFT } from './fft.js';

// The bass / mid / high / average levels every existing scene and preset is
// tuned against. They used to come from a live Web Audio AnalyserNode read
// once per display frame; this reproduces that reading from the samples
// (Blackman window -> 256-point FFT -> smoothing over time -> decibels ->
// bytes, as the Web Audio spec defines it), followed by the same per-frame
// smoothing, so the visuals move as they always have.
const FFT_SIZE = 256;
const BINS = FFT_SIZE / 2;
const ANALYSER_SMOOTHING = 0.7;
const MIN_DB = -100;
const MAX_DB = -30;
const LEVEL_SMOOTHING = 0.85;

export const LEVEL_COUNT = 4; // bass, mid, high, average

// Returns frameCount * 4 values in 0..1: [bass, mid, high, avg] per frame.
export function computeLevels(mono, sampleRate, frameRate, frameCount) {
  const fft = new FFT(FFT_SIZE);
  const window = new Float32Array(FFT_SIZE);
  for (let n = 0; n < FFT_SIZE; n++) {
    const a = (2 * Math.PI * n) / FFT_SIZE;
    window[n] = 0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a);
  }

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const state = new Float32Array(BINS);
  const bytes = new Uint8Array(BINS);
  const out = new Float32Array(frameCount * LEVEL_COUNT);
  const dbScale = 255 / (MAX_DB - MIN_DB);

  const energy = (from, to) => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += bytes[i];
    return sum / ((to - from) * 255);
  };

  let bass = 0, mid = 0, high = 0, avg = 0;
  for (let frame = 0; frame < frameCount; frame++) {
    // The most recent FFT_SIZE samples, as a live analyser would hold them
    const end = Math.floor((frame / frameRate) * sampleRate);
    for (let n = 0; n < FFT_SIZE; n++) {
      const index = end - FFT_SIZE + n;
      const sample = index >= 0 && index < mono.length ? mono[index] : 0;
      re[fft.reversed[n]] = sample * window[n];
      im[fft.reversed[n]] = 0;
    }
    fft.transform(re, im);

    for (let k = 0; k < BINS; k++) {
      const magnitude = Math.sqrt(re[k] * re[k] + im[k] * im[k]) / FFT_SIZE;
      const smoothed = ANALYSER_SMOOTHING * state[k] + (1 - ANALYSER_SMOOTHING) * magnitude;
      state[k] = smoothed;
      const scaled = dbScale * (20 * Math.log10(smoothed) - MIN_DB);
      bytes[k] = scaled > 0 ? Math.min(255, Math.floor(scaled)) : 0; // -Infinity/NaN -> 0
    }

    bass = bass * LEVEL_SMOOTHING + energy(0, 5) * (1 - LEVEL_SMOOTHING);
    mid = mid * LEVEL_SMOOTHING + energy(5, 40) * (1 - LEVEL_SMOOTHING);
    high = high * LEVEL_SMOOTHING + energy(40, BINS) * (1 - LEVEL_SMOOTHING);
    avg = avg * LEVEL_SMOOTHING + energy(0, BINS) * (1 - LEVEL_SMOOTHING);

    const o = frame * LEVEL_COUNT;
    out[o] = bass;
    out[o + 1] = mid;
    out[o + 2] = high;
    out[o + 3] = avg;
  }
  return out;
}
