import { computeLevels } from './levels.js';
import { computeSpectrum, BAND_COUNT } from './spectrum.js';
import { pickOnsets } from './onsets.js';
import { findTempo } from './tempo.js';
import { integratedLoudness } from './loudness.js';

// Analysis frames per second. Matches the rate the scenes are stepped at.
export const FRAME_RATE = 60;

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

  const levels = computeLevels(mono, sampleRate, FRAME_RATE, frameCount);
  const { bands, bandEdges, flux } = computeSpectrum(mono, sampleRate, FRAME_RATE, frameCount);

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
    bandEdges, // bandCount + 1 frequencies in Hz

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
