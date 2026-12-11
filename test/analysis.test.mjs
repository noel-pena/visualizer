import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseTrack, FRAME_RATE } from '../js/modules/analysis/analyseTrack.js';
import { TrackAnalysis } from '../js/modules/analysis/TrackAnalysis.js';

const SAMPLE_RATE = 44100;

// Deterministic noise, so a failure reproduces
function noiseSource(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x80000000 - 1;
  };
}

// A drum loop: kick on every beat, snare on beats 2 and 4, hats on the
// eighths, over a held bass note. Returns stereo channels and the hit times.
function drumLoop(bpm, seconds, { offset = 0.2 } = {}) {
  const length = Math.round(seconds * SAMPLE_RATE);
  const left = new Float32Array(length);
  const noise = noiseSource(7);
  const beat = 60 / bpm;
  const kicks = [], snares = [], hats = [];

  const add = (time, lengthSeconds, voice) => {
    const start = Math.round(time * SAMPLE_RATE);
    const count = Math.round(lengthSeconds * SAMPLE_RATE);
    for (let i = 0; i < count && start + i < length; i++) left[start + i] += voice(i / SAMPLE_RATE, i);
  };

  for (let i = 0; i < length; i++) left[i] += 0.05 * Math.sin((2 * Math.PI * 55 * i) / SAMPLE_RATE);

  for (let k = 0; offset + k * beat < seconds - 0.5; k++) {
    const t = offset + k * beat;
    kicks.push(t);
    let phase = 0;
    add(t, 0.18, (s) => {
      phase += (2 * Math.PI * (50 + 70 * Math.exp(-s * 40))) / SAMPLE_RATE;
      return 0.6 * Math.sin(phase) * Math.exp(-s * 18);
    });

    if (k % 2 === 1) {
      snares.push(t);
      add(t, 0.12, (s) => (0.25 * noise() + 0.2 * Math.sin(2 * Math.PI * 220 * s)) * Math.exp(-s * 30));
    }

    for (const hatTime of [t, t + beat / 2]) {
      hats.push(hatTime);
      let previous = 0;
      add(hatTime, 0.03, (s) => {
        const n = noise();
        const highPassed = n - previous; // crude high-pass
        previous = n;
        return 0.12 * highPassed * Math.exp(-s * 120);
      });
    }
  }

  return { channels: [left, Float32Array.from(left)], kicks, snares, hats };
}

// Share of `expected` times that have a detected time within `tolerance`
function recall(expected, detected, tolerance = 0.03) {
  let hit = 0;
  for (const t of expected) {
    if (Array.prototype.some.call(detected, (d) => Math.abs(d - t) <= tolerance)) hit++;
  }
  return hit / expected.length;
}

for (const bpm of [92, 120, 137, 174 / 2]) {
  test(`finds the tempo and beat grid of a ${bpm} BPM loop`, () => {
    const loop = drumLoop(bpm, 60);
    const result = analyseTrack(loop.channels, SAMPLE_RATE);

    assert.ok(Math.abs(result.bpm - bpm) < 0.1, `bpm was ${result.bpm}`);

    // Every grid beat sits on a kick
    const period = 60 / bpm;
    let worst = 0;
    for (const t of result.beatTimes) {
      const fromKick = (((t - 0.2) % period) + period) % period;
      worst = Math.max(worst, Math.min(fromKick, period - fromKick));
    }
    assert.ok(worst < 0.025, `grid drifted ${Math.round(worst * 1000)} ms off the kicks`);
    assert.ok(Math.abs(result.beatTimes.length - loop.kicks.length) <= 2);
  });
}

test('separates kick, snare and hat hits', () => {
  const loop = drumLoop(120, 30);
  const result = analyseTrack(loop.channels, SAMPLE_RATE);

  assert.ok(recall(loop.kicks, result.kickTimes) > 0.95, 'missed kicks');
  assert.ok(recall(loop.snares, result.snareTimes) > 0.95, 'missed snares');
  assert.ok(recall(loop.hats, result.hatTimes) > 0.9, 'missed hats');

  // A kick on its own isn't also reported as a snare
  assert.ok(recall(result.snareTimes, loop.snares) > 0.95, 'false snares');

  // No kicks invented between the beats
  assert.ok(recall(result.kickTimes, loop.kicks) > 0.95, 'false kicks');
  assert.ok(result.kickTimes.length <= loop.kicks.length + 2);

  // Envelopes are per frame and stay in range
  assert.equal(result.kick.length, result.frameCount);
  for (const v of result.kick) assert.ok(v >= 0 && v <= 1);
});

test('measures loudness and peak', () => {
  // BS.1770: a full-scale 1 kHz sine in one channel reads -3.01 LUFS
  const length = SAMPLE_RATE * 10;
  const sine = new Float32Array(length);
  for (let i = 0; i < length; i++) sine[i] = Math.sin((2 * Math.PI * 997 * i) / SAMPLE_RATE);
  const result = analyseTrack([sine], SAMPLE_RATE);
  assert.ok(Math.abs(result.loudness - -3.01) < 0.1, `loudness was ${result.loudness}`);
  assert.ok(Math.abs(result.peakDb) < 0.01, `peak was ${result.peakDb}`);

  // 20 dB quieter reads 20 LU lower, at another sample rate too
  const quiet = new Float32Array(48000 * 10);
  for (let i = 0; i < quiet.length; i++) quiet[i] = 0.1 * Math.sin((2 * Math.PI * 997 * i) / 48000);
  const quietResult = analyseTrack([quiet], 48000);
  assert.ok(Math.abs(quietResult.loudness - -23.01) < 0.1, `loudness was ${quietResult.loudness}`);
});

test('reports no tempo, hits or loudness for silence', () => {
  const result = analyseTrack([new Float32Array(SAMPLE_RATE * 12)], SAMPLE_RATE);
  assert.equal(result.bpm, 0);
  assert.equal(result.beatTimes.length, 0);
  assert.equal(result.kickTimes.length, 0);
  assert.equal(result.loudness, null);
  assert.equal(result.peakDb, -Infinity);
});

test('reports no tempo for steady noise', () => {
  const noise = noiseSource(3);
  const samples = Float32Array.from({ length: SAMPLE_RATE * 20 }, () => 0.3 * noise());
  const result = analyseTrack([samples], SAMPLE_RATE);
  assert.equal(result.bpm, 0, `confidence ${result.tempoConfidence}`);
});

test('handles a clip shorter than one FFT window', () => {
  const result = analyseTrack([new Float32Array(500).fill(0.5)], SAMPLE_RATE);
  assert.equal(result.frameCount, 1);
  assert.equal(result.bpm, 0);
});

test('a sine lands in the right band at the right level', () => {
  const length = SAMPLE_RATE * 2;
  const sine = Float32Array.from({ length }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE));
  const result = analyseTrack([sine], SAMPLE_RATE);
  const frame = result.bands.subarray(60 * result.bandCount, 61 * result.bandCount);
  const loudest = frame.indexOf(Math.max(...frame));
  assert.ok(result.bandEdges[loudest] <= 1000 && result.bandEdges[loudest + 1] > 1000);
  // 0.5 amplitude = -6 dB, on a 60 dB scale = 0.9
  assert.ok(Math.abs(frame[loudest] - 0.9) < 0.02, `level was ${frame[loudest]}`);
});

test('bands jump up at once and fall back gradually', () => {
  // One second of tone, then silence
  const samples = new Float32Array(SAMPLE_RATE * 3);
  for (let i = 0; i < SAMPLE_RATE; i++) samples[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE);
  const result = analyseTrack([samples], SAMPLE_RATE);
  const band = result.bandEdges.findIndex((edge, b) => edge <= 1000 && result.bandEdges[b + 1] > 1000);
  const at = (seconds) => result.bands[Math.round(seconds * FRAME_RATE) * result.bandCount + band];
  assert.ok(at(0.5) > 0.85);
  assert.ok(at(1.2) < at(0.5) - 0.05 && at(1.2) > 0.5, `0.2 s after the tone: ${at(1.2)}`);
  assert.ok(at(2.8) < 0.05, `long after: ${at(2.8)}`);
});

test('the spectrum is scaled to the track and resampled to any width', () => {
  for (const gain of [1, 0.05]) { // a loud master and one 26 dB quieter
    const loop = drumLoop(120, 20);
    for (const channel of loop.channels) for (let i = 0; i < channel.length; i++) channel[i] *= gain;
    const analysis = new TrackAnalysis(analyseTrack(loop.channels, SAMPLE_RATE));

    let peak = 0;
    for (const width of [8, 48, 96]) {
      const out = new Float32Array(width);
      for (let t = 2; t < 6; t += 1 / 30) {
        analysis.spectrumAt(t, out);
        for (const v of out) {
          assert.ok(v >= 0 && v <= 1);
          peak = Math.max(peak, v);
        }
      }
    }
    assert.ok(peak > 0.95, `gain ${gain}: peaked at ${peak}`);
  }

  // In relief, a steady tone is flat ground and only a hit stands out
  const steady = new Float32Array(SAMPLE_RATE * 10);
  for (let i = 0; i < steady.length; i++) {
    const burst = i > SAMPLE_RATE * 6 && i < SAMPLE_RATE * 6.2 ? 0.6 : 0;
    steady[i] = (0.1 + burst) * Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE);
  }
  const held = new TrackAnalysis(analyseTrack([steady], SAMPLE_RATE));
  const peakOf = (time, relief) => Math.max(...held.spectrumAt(time, new Float32Array(48), relief));
  assert.ok(peakOf(3, false) > 0.5, 'a held tone fills the plain spectrum');
  assert.ok(peakOf(3, true) < 0.1, `a held tone is flat in relief: ${peakOf(3, true)}`);
  assert.ok(peakOf(6.1, true) > 0.75, `the burst stands out in relief: ${peakOf(6.1, true)}`);

  // A spectrogram column drops the moment a burst ends; the meter-style
  // spectrum is still falling
  const blip = new Float32Array(SAMPLE_RATE * 3);
  for (let i = SAMPLE_RATE; i < SAMPLE_RATE * 1.3; i++) blip[i] = 0.6 * Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE);
  const burst = new TrackAnalysis(analyseTrack([blip], SAMPLE_RATE));
  const column = (time) => Math.max(...burst.spectrogramAt(time, new Float32Array(48)));
  const meter = (time) => Math.max(...burst.spectrumAt(time, new Float32Array(48)));
  assert.ok(column(1.15) > 0.9, `the burst is bright: ${column(1.15)}`);
  assert.ok(column(1.4) < 0.05, `and gone straight after: ${column(1.4)}`);
  assert.ok(meter(1.4) > 0.5, `while the meter spectrum lingers: ${meter(1.4)}`);
  assert.equal(column(-1), 0);

  // Silence stays at the bottom rather than being stretched up
  const silent = new TrackAnalysis(analyseTrack([new Float32Array(SAMPLE_RATE * 2)], SAMPLE_RATE));
  assert.ok(Math.max(...silent.spectrumAt(1, new Float32Array(24))) === 0);
});

test('the waveform is kept small and read steadily', () => {
  const length = SAMPLE_RATE * 4;
  const sine = Float32Array.from({ length }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE));
  const analysis = new TrackAnalysis(analyseTrack([sine], SAMPLE_RATE));

  assert.ok(analysis.wave instanceof Int16Array);
  assert.ok(analysis.wave.length < length / 3);
  assert.ok(Math.abs(analysis.waveRate - 11025) < 1);

  // Scaled to the track's peak: a quiet tone still swings the full range
  const out = new Float32Array(256);
  analysis.waveAt(2, 0.04, out);
  assert.ok(Math.max(...out) > 0.95 && Math.min(...out) < -0.95);

  // 40 ms of 220 Hz is 8.8 cycles
  let crossings = 0;
  for (let i = 1; i < out.length; i++) if (out[i - 1] < 0 && out[i] >= 0) crossings++;
  assert.ok(crossings >= 8 && crossings <= 9, `${crossings} cycles`);

  // Steady: a moment later the picture starts at the same point of the wave
  const later = analysis.waveAt(2.0137, 0.04, new Float32Array(256));
  assert.ok(Math.abs(out[0]) < 0.15 && Math.abs(later[0]) < 0.15, `starts at ${out[0]} and ${later[0]}`);
  assert.ok(out[3] > out[0] && later[3] > later[0]);

  // Off either end of the track reads as silence
  assert.deepEqual([...analysis.waveAt(-5, 0.04, new Float32Array(4))], [0, 0, 0, 0]);
  assert.deepEqual([...analysis.waveAt(99, 0.04, new Float32Array(4))], [0, 0, 0, 0]);
});

test('left and right are metered and kept apart', () => {
  const length = SAMPLE_RATE * 4;
  const tone = (amplitude) => Float32Array.from({ length }, (_, i) => amplitude * Math.sin((2 * Math.PI * 300 * i) / SAMPLE_RATE));

  // Left at half scale for two seconds then silent, right silent throughout
  const left = tone(0.5);
  left.fill(0, SAMPLE_RATE * 2);
  const stereo = new TrackAnalysis(analyseTrack([left, new Float32Array(length)], SAMPLE_RATE));
  const m = stereo.metersAt(1, new Float32Array(6));
  const near = (value, expected, what) => assert.ok(Math.abs(value - expected) < 0.01, `${what}: ${value}`);
  near(m[2], 1 - 6.02 / 60, 'left peak is 6 dB down');
  near(m[0], 1 - 9.03 / 60, 'left level is 9 dB down');
  assert.equal(m[1], 0, 'right is silent');
  assert.equal(m[3], 0);

  // After the tone stops the meter falls 20 dB a second, and the hold remembers
  const later = stereo.metersAt(2.5, new Float32Array(6));
  near(later[2], 1 - 6.02 / 60 - 10 / 60, 'peak half a second after the tone');
  near(later[4], 1 - 6.02 / 60, 'held peak');

  // Only in the left: what differs equals what is shared
  const mid = new Float32Array(64);
  const side = new Float32Array(64);
  stereo.stereoAt(1, 0.05, mid, side);
  assert.ok(Math.max(...mid) > 0.9, 'the waveform is at full scale');
  for (let i = 0; i < mid.length; i++) assert.ok(Math.abs(mid[i] - side[i]) < 0.01, `side matches mid at ${i}`);

  // The same in both: nothing differs. Mono: no side at all, both meters read
  const same = new TrackAnalysis(analyseTrack([tone(0.5), tone(0.5)], SAMPLE_RATE));
  same.stereoAt(1, 0.05, mid, side);
  assert.ok(Math.max(...side.map(Math.abs)) < 0.001);
  const mono = new TrackAnalysis(analyseTrack([tone(0.5)], SAMPLE_RATE));
  assert.equal(mono.side, null);
  mono.stereoAt(1, 0.05, mid, side);
  assert.ok(Math.max(...side.map(Math.abs)) === 0 && Math.max(...mid) > 0.9);
  const both = mono.metersAt(1, new Float32Array(6));
  assert.equal(both[0], both[1]);
  assert.ok(both[1] > 0.8);
});

test('the whole track can be read as an outline', () => {
  // Silent first half, a full-scale tone in the second
  const samples = new Float32Array(SAMPLE_RATE * 4);
  for (let i = SAMPLE_RATE * 2; i < samples.length; i++) samples[i] = 0.8 * Math.sin((2 * Math.PI * 200 * i) / SAMPLE_RATE);
  const outline = new TrackAnalysis(analyseTrack([samples], SAMPLE_RATE)).envelope(8);
  assert.equal(outline.length, 16);
  for (let b = 0; b < 4; b++) assert.ok(outline[b * 2] === 0 && outline[b * 2 + 1] === 0, `slice ${b} is silent`);
  for (let b = 4; b < 8; b++) {
    assert.ok(outline[b * 2] < -0.95, `slice ${b} reaches down: ${outline[b * 2]}`);
    assert.ok(outline[b * 2 + 1] > 0.95, `slice ${b} reaches up: ${outline[b * 2 + 1]}`);
  }
});

test('the shape of a track follows loudness, not peaks', () => {
  // Silence, then a tone at half strength, then at full
  const samples = new Float32Array(SAMPLE_RATE * 6);
  for (let i = SAMPLE_RATE * 2; i < samples.length; i++) {
    samples[i] = (i < SAMPLE_RATE * 4 ? 0.4 : 0.8) * Math.sin((2 * Math.PI * 200 * i) / SAMPLE_RATE);
  }
  const analysis = new TrackAnalysis(analyseTrack([samples], SAMPLE_RATE));
  const shape = analysis.shape(6);
  assert.ok(shape[0] === 0 && shape[1] === 0, 'silence is flat');
  assert.ok(Math.abs(shape[5] - 1) < 0.01, `the loudest part is 1: ${shape[5]}`);
  assert.ok(Math.abs(shape[3] - Math.pow(0.5, 1.8)) < 0.02, `half as loud is well under half as tall: ${shape[3]}`);

  // A track that peaks at full scale throughout still shows its sections:
  // sparse clicks peak as high as a dense tone but are far quieter
  const clicks = new Float32Array(SAMPLE_RATE * 4);
  for (let i = 0; i < SAMPLE_RATE * 2; i += 2000) clicks.fill(1, i, i + 16);
  for (let i = SAMPLE_RATE * 2; i < clicks.length; i++) clicks[i] = Math.sin((2 * Math.PI * 200 * i) / SAMPLE_RATE);
  const mastered = new TrackAnalysis(analyseTrack([clicks], SAMPLE_RATE));
  assert.ok(mastered.envelope(4)[1] > 0.5, 'the clicks do peak high');
  assert.ok(mastered.shape(4)[0] < 0.1, `but are drawn small: ${mastered.shape(4)[0]}`);
});

test('TrackAnalysis reads levels and hits by time', () => {
  const loop = drumLoop(120, 20);
  const analysis = new TrackAnalysis(analyseTrack(loop.channels, SAMPLE_RATE));
  const out = {};

  analysis.sample(5, out);
  for (const key of ['bass', 'mid', 'high', 'avg', 'kick', 'snare', 'hat']) {
    assert.ok(out[key] >= 0 && out[key] <= 1, `${key} was ${out[key]}`);
  }
  assert.equal(out.bands.length, analysis.bandCount);
  assert.ok(out.bass > 0.1, 'bass should register on a kick-heavy loop');

  // Past either end clamps instead of reading outside the data
  analysis.sample(-3, out);
  analysis.sample(999, out);
  assert.ok(Number.isFinite(out.bass));

  // Two seconds at 120 BPM holds four beats and four kicks
  assert.equal(analysis.countBetween(analysis.beatTimes, 4.1, 6.1), 4);
  assert.equal(analysis.countBetween(analysis.kickTimes, 4.1, 6.1), 4);
  assert.ok(analysis.strongestBetween(analysis.kickTimes, analysis.kickStrengths, 4.1, 6.1) > 0);
  assert.equal(analysis.strongestBetween(analysis.kickTimes, analysis.kickStrengths, 4.3, 4.4), -1);

  // The kick envelope is high just after a kick and low just before the next
  const kickTime = loop.kicks[10];
  assert.ok(analysis.sample(kickTime + 0.02, out).kick > 0.2);
  assert.ok(analysis.sample(kickTime + 0.45, out).kick < 0.05);
});

test('analysing a four-minute track is quick', () => {
  const loop = drumLoop(128, 240);
  const started = performance.now();
  const result = analyseTrack(loop.channels, SAMPLE_RATE);
  const elapsed = performance.now() - started;
  assert.equal(result.frameCount, 240 * FRAME_RATE);
  assert.ok(Math.abs(result.bpm - 128) < 0.05, `bpm was ${result.bpm}`);
  assert.ok(elapsed < 10000, `took ${Math.round(elapsed)} ms`);
  console.log(`  4:00 analysed in ${Math.round(elapsed)} ms`);
});
