import { localMean } from './onsets.js';

const MIN_BPM = 60;
const MAX_BPM = 200;
const MIN_SECONDS = 8; // too little music to call a tempo below this
// Beats must collect this many times the average onset strength. Steady noise
// scores about 1.8 from chance alone; a drum loop scores above 15.
const MIN_CONFIDENCE = 2.2;

const lerpAt = (values, position) => {
  const i = Math.floor(position);
  if (i < 0 || i + 1 >= values.length) return 0;
  const f = position - i;
  return values[i] * (1 - f) + values[i + 1] * f;
};

// Tempo and beat grid for a track with a steady tempo.
// `fullFlux` and `kickFlux` are per-frame spectral flux curves.
// Returns { bpm, beatTimes, confidence }; bpm is 0 and the grid empty when no
// steady pulse stands out (ambient, rubato, speech).
export function findTempo(fullFlux, kickFlux, frameRate) {
  const n = fullFlux.length;
  const none = { bpm: 0, beatTimes: new Float32Array(0), confidence: 0 };
  if (n < MIN_SECONDS * frameRate) return none;

  // Onset strength: both curves, each relative to its own average so neither
  // dominates, with the slow-moving level removed
  const meanOf = (values) => values.reduce((a, b) => a + b, 0) / values.length || 1;
  const fullMean = meanOf(fullFlux);
  const kickMean = meanOf(kickFlux);
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = fullFlux[i] / fullMean + (2 * kickFlux[i]) / kickMean;
  const slow = localMean(raw, Math.round(frameRate / 2));
  const onset = new Float32Array(n);
  let onsetMean = 0;
  for (let i = 0; i < n; i++) {
    onset[i] = Math.max(0, raw[i] - slow[i]);
    onsetMean += onset[i];
  }
  onsetMean /= n;
  if (!onsetMean) return none;

  // 1. Coarse tempo from the autocorrelation: how well the track matches
  // itself shifted by one, two, three and four beats
  const maxPeriod = (60 / MIN_BPM) * frameRate;
  const maxLag = Math.min(n - 1, Math.ceil(maxPeriod * 4) + 1);
  const acf = new Float32Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = lag; i < n; i++) sum += onset[i] * onset[i - lag];
    acf[lag] = sum / (n - lag);
  }

  let bestBpm = 0;
  let bestScore = -Infinity;
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.25) {
    const period = (60 / bpm) * frameRate;
    let score = 0;
    for (let k = 1; k <= 4; k++) score += lerpAt(acf, k * period);
    // A pulse at 70 also matches at 140 and vice versa; lean towards the
    // middle of the range, where most music sits
    const octaves = Math.log2(bpm / 120);
    score *= Math.exp(-0.5 * (octaves / 0.6) * (octaves / 0.6));
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }

  // 2. Fine tempo and phase together: lay a grid over the whole track and
  // keep the one whose beats collect the most onset strength. Over hundreds
  // of beats this pins the tempo far more tightly than the frame rate could.
  const gridScore = (period, phase) => {
    let sum = 0;
    let count = 0;
    for (let position = phase; position < n - 1; position += period) {
      sum += lerpAt(onset, position);
      count++;
    }
    return count ? sum / count : 0;
  };

  let best = { score: -Infinity, period: 0, phase: 0 };
  const search = (fromBpm, toBpm, stepBpm, phaseStep) => {
    for (let bpm = fromBpm; bpm <= toBpm; bpm += stepBpm) {
      const period = (60 / bpm) * frameRate;
      for (let phase = 0; phase < period; phase += phaseStep) {
        const score = gridScore(period, phase);
        if (score > best.score) best = { score, period, phase, bpm };
      }
    }
  };
  search(bestBpm - 1.5, bestBpm + 1.5, 0.05, 1);
  const centre = best.bpm;
  const centrePhase = best.phase;
  // Second, finer sweep around the winner
  for (let bpm = centre - 0.06; bpm <= centre + 0.06; bpm += 0.005) {
    const period = (60 / bpm) * frameRate;
    for (let phase = centrePhase - 1.5; phase <= centrePhase + 1.5; phase += 0.25) {
      const wrapped = ((phase % period) + period) % period;
      const score = gridScore(period, wrapped);
      if (score > best.score) best = { score, period, phase: wrapped, bpm };
    }
  }

  const confidence = best.score / onsetMean;
  if (confidence < MIN_CONFIDENCE) return { ...none, confidence };

  const beatCount = Math.floor((n - 1 - best.phase) / best.period) + 1;
  const beatTimes = new Float32Array(beatCount);
  for (let k = 0; k < beatCount; k++) beatTimes[k] = (best.phase + k * best.period) / frameRate;

  return { bpm: (60 * frameRate) / best.period, beatTimes, confidence };
}
