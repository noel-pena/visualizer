import { FFT } from './fft.js';

const FFT_SIZE = 2048;
export const BAND_COUNT = 48;
const BAND_LOW_HZ = 30;
const BAND_HIGH_HZ = 16000;
const BAND_FLOOR_DB = -60; // band value 0; a full-scale sine is 1
// Bands jump up at once and fall back at this rate, like a meter's needle,
// so a bar or a ridge holds a hit long enough to be seen
const BAND_FALL_PER_SECOND = 0.7;

// Where each drum's attack shows up. These are frequency ranges, not source
// separation: a bass note can read as a kick and a vocal consonant as a hat.
const ONSET_RANGES_HZ = {
  kick: [30, 150],
  snare: [180, 3000],
  hat: [6000, 16000],
  full: [30, 16000],
};

// One pass over the track with a 2048-point FFT centred on each frame.
// Returns the band spectrum per frame (with and without the meter's fall) and, per onset range, how much the
// spectrum rose since the previous frame ("spectral flux"). `bandEdges` are
// the frequencies the bands really cover: at the low end a band can't be
// narrower than one FFT bin, so the lowest few are spaced evenly.
export function computeSpectrum(mono, sampleRate, frameRate, frameCount) {
  const fft = new FFT(FFT_SIZE);
  const half = FFT_SIZE / 2;
  const binHz = sampleRate / FFT_SIZE;
  const nyquistBin = half - 1;
  const toBin = (hz) => Math.min(nyquistBin, Math.max(1, Math.round(hz / binHz)));

  const window = new Float32Array(FFT_SIZE);
  for (let n = 0; n < FFT_SIZE; n++) window[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / FFT_SIZE);
  const amplitudeScale = 4 / FFT_SIZE; // Hann window: a full-scale sine reads 1
  const HANN_SPREAD = 1.5; // the window smears a tone's power over neighbouring bins by this factor

  // Log-spaced band edges, each band at least one bin wide
  const top = Math.min(BAND_HIGH_HZ, sampleRate * 0.45);
  const bandEdges = new Float32Array(BAND_COUNT + 1);
  const bandBins = new Uint16Array(BAND_COUNT + 1);
  for (let b = 0; b <= BAND_COUNT; b++) {
    const bin = toBin(BAND_LOW_HZ * Math.pow(top / BAND_LOW_HZ, b / BAND_COUNT));
    bandBins[b] = b === 0 ? bin : Math.min(nyquistBin + 1, Math.max(bandBins[b - 1] + 1, bin));
    bandEdges[b] = (bandBins[b] - 0.5) * binHz;
  }
  const fall = BAND_FALL_PER_SECOND / frameRate;

  const ranges = Object.entries(ONSET_RANGES_HZ).map(([name, [lo, hi]]) => {
    const from = toBin(lo);
    return { name, from, to: Math.max(from + 1, toBin(Math.min(hi, top))), flux: new Float32Array(frameCount) };
  });
  const lastBin = Math.max(bandBins[BAND_COUNT], ...ranges.map((r) => r.to));

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const power = new Float32Array(lastBin);
  const compressed = new Float32Array(lastBin);
  const previous = new Float32Array(lastBin);
  const bands = new Float32Array(frameCount * BAND_COUNT);
  // The same without the fall, for pictures of the track over time (a
  // spectrogram), where the fall would smear every hit. A byte is plenty.
  const bandsInstant = new Uint8Array(frameCount * BAND_COUNT);

  for (let frame = 0; frame < frameCount; frame++) {
    const start = Math.round((frame / frameRate) * sampleRate) - half;
    for (let n = 0; n < FFT_SIZE; n++) {
      const index = start + n;
      const sample = index >= 0 && index < mono.length ? mono[index] : 0;
      re[fft.reversed[n]] = sample * window[n];
      im[fft.reversed[n]] = 0;
    }
    fft.transform(re, im);

    for (let k = 1; k < lastBin; k++) {
      const p = (re[k] * re[k] + im[k] * im[k]) * amplitudeScale * amplitudeScale;
      power[k] = p;
      // Log compression, so a quiet hi-hat registers next to a loud kick
      compressed[k] = Math.log1p(100 * Math.sqrt(p));
    }

    const o = frame * BAND_COUNT;
    for (let b = 0; b < BAND_COUNT; b++) {
      let sum = 0;
      for (let k = bandBins[b]; k < bandBins[b + 1]; k++) sum += power[k];
      const db = 10 * Math.log10(sum / HANN_SPREAD + 1e-12);
      const level = Math.min(1, Math.max(0, 1 - db / BAND_FLOOR_DB));
      bandsInstant[o + b] = Math.round(level * 255);
      bands[o + b] = frame > 0 ? Math.max(level, bands[o - BAND_COUNT + b] - fall) : level;
    }

    if (frame > 0) {
      for (const range of ranges) {
        let rise = 0;
        for (let k = range.from; k < range.to; k++) {
          const d = compressed[k] - previous[k];
          if (d > 0) rise += d;
        }
        range.flux[frame] = rise;
      }
    }
    previous.set(compressed);
  }

  const flux = {};
  for (const range of ranges) flux[range.name] = range.flux;
  return { bands, bandsInstant, bandEdges, flux };
}
