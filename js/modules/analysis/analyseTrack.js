import { computeLevels } from './levels.js';
import { computeSpectrum, BAND_COUNT } from './spectrum.js';
import { pickOnsets } from './onsets.js';
import { findTempo } from './tempo.js';
import { integratedLoudness } from './loudness.js';

// Analysis frames per second. Matches the rate the scenes are stepped at.
export const FRAME_RATE = 60;

// The waveform is kept for the oscilloscope at about this rate, as 16-bit
// samples: a few megabytes for a whole song instead of a hundred
const WAVE_RATE = 11025;

// A sorted sample of every `stride`th value from `from`
function sortedSample(values, from, stride, count) {
  const step = Math.max(1, Math.floor(count / 2000));
  const sample = [];
  for (let i = 0; i < count; i += step) sample.push(values[from + i * stride]);
  return sample.sort((a, b) => a - b);
}
const fractionOf = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;

// Mono waveform at a reduced rate, scaled so the track's peak is full scale
function reduceWave(mono, sampleRate, peak) {
  const factor = Math.max(1, Math.round(sampleRate / WAVE_RATE));
  const wave = new Int16Array(Math.floor(mono.length / factor));
  const scale = peak > 0 ? 32767 / (peak * factor) : 0;
  for (let i = 0; i < wave.length; i++) {
    let sum = 0;
    for (let k = 0; k < factor; k++) sum += mono[i * factor + k];
    wave[i] = Math.max(-32767, Math.min(32767, Math.round(sum * scale)));
  }
  return { wave, waveRate: sampleRate / factor };
}

// Level meters fall this fast after a peak, as hardware ones do
const METER_FALL_DB_PER_SECOND = 20;
const METER_RANGE_DB = 60; // 0 on the meter is this far below full scale

// Per frame: the left and right level (RMS) and peak, each 0..1 across the
// meter's range, rising at once and falling at the meter's rate. A mono
// track reads the same on both sides.
function computeMeters(channels, sampleRate, frameRate, frameCount) {
  const meters = new Float32Array(frameCount * 4);
  const left = channels[0];
  if (!left) return meters;
  const sides = [left, channels[1] ?? left];
  const hop = sampleRate / frameRate;
  const fall = METER_FALL_DB_PER_SECOND / METER_RANGE_DB / frameRate;
  const onMeter = (amplitude) => (amplitude > 0 ? Math.min(1, Math.max(0, 1 + (20 * Math.log10(amplitude)) / METER_RANGE_DB)) : 0);

  for (let side = 0; side < 2; side++) {
    const samples = sides[side];
    let level = 0;
    let peak = 0;
    for (let frame = 0; frame < frameCount; frame++) {
      const from = Math.floor(frame * hop);
      const to = Math.min(samples.length, Math.floor((frame + 1) * hop));
      let sum = 0;
      let top = 0;
      for (let i = from; i < to; i++) {
        const v = samples[i];
        sum += v * v;
        if (v > top) top = v;
        else if (-v > top) top = -v;
      }
      level = Math.max(level - fall, to > from ? onMeter(Math.sqrt(sum / (to - from))) : 0);
      peak = Math.max(peak - fall, onMeter(top));
      meters[frame * 4 + side] = level;
      meters[frame * 4 + 2 + side] = peak;
    }
  }
  return meters;
}

// Work through a whole track once. Everything the visuals react to comes out
// of this, indexed by time, so the preview and an export read the same
// numbers and the same track always draws the same picture.
//
// `channels` are the decoded samples, one Float32Array per channel. They are
// used as scratch space (mixed down in place), so pass copies.
//
// The result is plain data (numbers and typed arrays) so it can be posted
// from a worker; wrap it in TrackAnalysis to read it by time.
export function analyseTrack(channels, sampleRate) {
  const length = channels[0]?.length ?? 0;
  const duration = length / sampleRate;
  const frameCount = Math.max(1, Math.ceil(duration * FRAME_RATE));

  let peak = 0;
  for (const samples of channels) {
    for (let i = 0; i < length; i++) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
  }
  const loudness = integratedLoudness(channels, sampleRate);
  const meters = computeMeters(channels, sampleRate, FRAME_RATE, frameCount);
  const isStereo = channels.length === 2;

  // Mono mix, into the first channel
  const mono = channels[0] ?? new Float32Array(0);
  for (let c = 1; c < channels.length; c++) {
    const other = channels[c];
    for (let i = 0; i < length; i++) mono[i] += other[i];
  }
  if (channels.length > 1) {
    const scale = 1 / channels.length;
    for (let i = 0; i < length; i++) mono[i] *= scale;
  }

  let monoPeak = 0;
  for (let i = 0; i < length; i++) {
    const v = Math.abs(mono[i]);
    if (v > monoPeak) monoPeak = v;
  }
  const { wave, waveRate } = reduceWave(mono, sampleRate, monoPeak);

  // What differs between left and right, on the same scale as the waveform:
  // left = wave + side, right = wave - side. Written over the right channel.
  let side = null;
  if (isStereo) {
    const right = channels[1];
    for (let i = 0; i < length; i++) right[i] = mono[i] - right[i];
    side = reduceWave(right, sampleRate, monoPeak).wave;
  }

  const levels = computeLevels(mono, sampleRate, FRAME_RATE, frameCount);
  const { bands, bandsInstant, bandEdges, flux } = computeSpectrum(mono, sampleRate, FRAME_RATE, frameCount);

  // How loud each band gets in this track, so a quiet master or a dull mix
  // still fills the picture (see TrackAnalysis.spectrumAt)
  const bandCeilings = new Float32Array(BAND_COUNT);
  const bandMedians = new Float32Array(BAND_COUNT);
  for (let b = 0; b < BAND_COUNT; b++) {
    const sorted = sortedSample(bands, b, BAND_COUNT, frameCount);
    bandCeilings[b] = fractionOf(sorted, 0.95);
    bandMedians[b] = fractionOf(sorted, 0.5);
  }

  const kick = pickOnsets(flux.kick, FRAME_RATE, { minGapSeconds: 0.12, decaySeconds: 0.12 });
  // A kick's click reaches into the snare's range, so a snare has to stand
  // well above its neighbours to count
  const snare = pickOnsets(flux.snare, FRAME_RATE, { minGapSeconds: 0.1, decaySeconds: 0.1, minShareOfLoudest: 0.5 });
  const hat = pickOnsets(flux.hat, FRAME_RATE, { minGapSeconds: 0.06, decaySeconds: 0.05 });
  const tempo = findTempo(flux.full, flux.kick, FRAME_RATE);

  return {
    version: 1,
    sampleRate,
    duration,
    frameRate: FRAME_RATE,
    frameCount,

    levels, // frameCount x 4: bass, mid, high, avg (0..1)
    bandCount: BAND_COUNT,
    bands, // frameCount x bandCount (0..1, 1 = full scale)
    bandsInstant, // the same as bytes (0..255) without the meter's fall
    bandEdges, // bandCount + 1 frequencies in Hz
    bandCeilings, // per band, the level it reaches in this track
    bandMedians, // per band, the level it usually sits at

    wave, // mono waveform, 16-bit, peak at full scale
    waveRate, // its samples per second
    side, // left minus right, halved, on the wave's scale; null unless stereo
    meters, // frameCount x 4: left level, right level, left peak, right peak

    kick: kick.envelope, // per frame, 0..1
    kickTimes: kick.times,
    kickStrengths: kick.strengths,
    snare: snare.envelope,
    snareTimes: snare.times,
    snareStrengths: snare.strengths,
    hat: hat.envelope,
    hatTimes: hat.times,
    hatStrengths: hat.strengths,

    bpm: tempo.bpm, // 0 when no steady tempo was found
    beatTimes: tempo.beatTimes,
    tempoConfidence: tempo.confidence,

    peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
    loudness, // integrated LUFS, or null for silence
  };
}

// The typed arrays in a result, for transferring it out of a worker
export function transferables(result) {
  return Object.values(result).filter((v) => ArrayBuffer.isView(v)).map((v) => v.buffer);
}
