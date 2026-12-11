// How far below a band's ceiling the bottom of the picture sits (of the 0..1
// band scale, which spans 60 dB)
const SPECTRUM_RANGE = 0.45;
const SPECTROGRAM_RANGE = 0.65;
// Above 1, quiet sections of a track's shape are drawn smaller still
const SHAPE_CONTRAST = 1.8;
// A band that never gets loud is measured against the loudest band instead,
// less this much, so near-silence isn't stretched to full height
const QUIET_BAND_ALLOWANCE = 0.3;

// In relief, a band that barely varies still gets this much range, so its
// small movements aren't blown up to full height
const RELIEF_MIN_RANGE = 0.1;

// Reads an analyseTrack() result by time.
export class TrackAnalysis {
  constructor(data) {
    Object.assign(this, data);

    let loudest = 0;
    for (const ceiling of this.bandCeilings) loudest = Math.max(loudest, ceiling);
    this.bandTops = this.bandCeilings.map((ceiling) => Math.max(ceiling, loudest - QUIET_BAND_ALLOWANCE, 0.05));
  }

  // The spectrum at `time` as `out.length` values in 0..1, lows first, scaled
  // to this track so the loudest moments of each band reach the top.
  // With `relief`, each band is measured from the level it usually sits at
  // rather than from near-silence: a held pad reads as flat ground and only
  // what stands out from it rises.
  spectrumAt(time, out, relief = false) {
    const position = Math.min(this.frameCount - 1, Math.max(0, time * this.frameRate));
    const i = Math.floor(position);
    const j = Math.min(this.frameCount - 1, i + 1);
    const f = position - i;
    const { bands, bandCount, bandTops, bandMedians } = this;

    const band = (b) => {
      const level = bands[i * bandCount + b] * (1 - f) + bands[j * bandCount + b] * f;
      const top = bandTops[b];
      const bottom = relief ? bandMedians[b] : Math.max(0, top - SPECTRUM_RANGE);
      if (!relief) return Math.min(1, Math.max(0, (level - bottom) / (top - bottom)));
      // Eased towards 1 rather than cut off there, so the biggest hits keep
      // their shape instead of all flattening at the same height
      const above = Math.max(0, (level - bottom) / Math.max(top - bottom, RELIEF_MIN_RANGE));
      return 1 - Math.exp(-1.6 * above);
    };

    const last = out.length - 1;
    for (let n = 0; n <= last; n++) {
      const at = last ? (n / last) * (bandCount - 1) : 0;
      const b = Math.floor(at);
      const t = at - b;
      out[n] = t ? band(b) * (1 - t) + band(b + 1) * t : band(b);
    }
    return out;
  }

  // One column of a spectrogram: the spectrum at the moment `time` as
  // `out.length` values in 0..1, lows first, with no fall after a hit and a
  // wider range than spectrumAt so quiet detail shows. Zero outside the track.
  spectrogramAt(time, out) {
    if (time < 0 || time > this.duration) return out.fill(0);
    const { bandsInstant, bandCount, bandTops } = this;
    const o = Math.min(this.frameCount - 1, Math.round(time * this.frameRate)) * bandCount;
    const band = (b) => Math.min(1, Math.max(0, 1 - (bandTops[b] - bandsInstant[o + b] / 255) / SPECTROGRAM_RANGE));

    const last = out.length - 1;
    for (let n = 0; n <= last; n++) {
      const at = last ? (n / last) * (bandCount - 1) : 0;
      const b = Math.floor(at);
      const t = at - b;
      out[n] = t ? band(b) * (1 - t) + band(b + 1) * t : band(b);
    }
    return out;
  }

  // `out.length` samples of the waveform (-1..1) covering `span` seconds
  // around `time`. With `steady`, the window starts where the wave crosses
  // zero going up, so a held note stands still instead of sliding sideways.
  waveAt(time, span, out, steady = true) {
    const { wave, waveRate } = this;
    let start = (time - span / 2) * waveRate;

    if (steady && start >= 1 && start < wave.length) {
      const from = Math.floor(start);
      const to = Math.min(wave.length - 1, from + Math.floor(waveRate / 40)); // look up to 25 ms ahead
      for (let k = from; k < to; k++) {
        if (wave[k - 1] < 0 && wave[k] >= 0) {
          start = k;
          break;
        }
      }
    }

    const step = (span * waveRate) / out.length;
    for (let n = 0; n < out.length; n++) {
      const at = start + n * step;
      const k = Math.floor(at);
      if (k < 0 || k + 1 >= wave.length) {
        out[n] = 0;
        continue;
      }
      const t = at - k;
      out[n] = (wave[k] * (1 - t) + wave[k + 1] * t) / 32767;
    }
    return out;
  }

  // The whole track's outline in `bins` equal slices of time: for each, the
  // lowest and highest the waveform goes (-1..1), as pairs. For drawing the
  // track as a single picture.
  envelope(bins) {
    const { wave } = this;
    const out = new Float32Array(bins * 2);
    for (let b = 0; b < bins; b++) {
      const from = Math.floor((b * wave.length) / bins);
      const to = Math.max(from + 1, Math.floor(((b + 1) * wave.length) / bins));
      let low = 0;
      let high = 0;
      for (let k = from; k < to && k < wave.length; k++) {
        if (wave[k] < low) low = wave[k];
        else if (wave[k] > high) high = wave[k];
      }
      out[b * 2] = low / 32767;
      out[b * 2 + 1] = high / 32767;
    }
    return out;
  }

  // The whole track's shape in `bins` equal slices of time: how loud each is
  // (0..1) next to the loudest. This is the picture a music player draws of a
  // track. It follows loudness rather than peaks, which on a modern master
  // touch full scale the whole way through and would draw a solid block, and
  // it widens the difference between sections so they can be told apart.
  shape(bins) {
    const { wave } = this;
    const out = new Float32Array(bins);
    let loudest = 0;
    for (let b = 0; b < bins; b++) {
      const from = Math.floor((b * wave.length) / bins);
      const to = Math.min(wave.length, Math.max(from + 1, Math.floor(((b + 1) * wave.length) / bins)));
      let sum = 0;
      for (let k = from; k < to; k++) sum += wave[k] * wave[k];
      out[b] = to > from ? Math.sqrt(sum / (to - from)) : 0;
      if (out[b] > loudest) loudest = out[b];
    }
    if (loudest > 0) for (let b = 0; b < bins; b++) out[b] = Math.pow(out[b] / loudest, SHAPE_CONTRAST);
    return out;
  }

  // The stereo picture over `span` seconds up to `time`: what left and right
  // share into `mid` and what differs into `side` (left = mid + side, right =
  // mid - side), on the waveform's scale. A mono track has no side.
  stereoAt(time, span, mid, side) {
    const { wave, waveRate } = this;
    const start = (time - span) * waveRate;
    const step = (span * waveRate) / mid.length;
    for (let n = 0; n < mid.length; n++) {
      const at = start + n * step;
      const k = Math.floor(at);
      if (k < 0 || k + 1 >= wave.length) {
        mid[n] = side[n] = 0;
        continue;
      }
      const t = at - k;
      mid[n] = (wave[k] * (1 - t) + wave[k + 1] * t) / 32767;
      side[n] = this.side ? (this.side[k] * (1 - t) + this.side[k + 1] * t) / 32767 : 0;
    }
  }

  // Level meter readings at `time`, each 0..1 from 60 dB down to full scale:
  // out[0..1] left and right level, out[2..3] left and right peak, out[4..5]
  // the highest each peak has been in the last `holdSeconds`.
  metersAt(time, out, holdSeconds = 1.5) {
    const { meters, frameCount, frameRate } = this;
    if (time < 0 || time > this.duration + 1) return out.fill(0);
    const position = Math.min(frameCount - 1, time * frameRate);
    const i = Math.floor(position);
    const j = Math.min(frameCount - 1, i + 1);
    const f = position - i;
    for (let n = 0; n < 4; n++) out[n] = meters[i * 4 + n] * (1 - f) + meters[j * 4 + n] * f;

    out[4] = out[2];
    out[5] = out[3];
    for (let k = Math.max(0, i - Math.round(holdSeconds * frameRate)); k <= i; k++) {
      if (meters[k * 4 + 2] > out[4]) out[4] = meters[k * 4 + 2];
      if (meters[k * 4 + 3] > out[5]) out[5] = meters[k * 4 + 3];
    }
    return out;
  }

  // Fill `out` with everything a frame of visuals needs at `time` seconds:
  // bass, mid, high, avg, kick, snare, hat (0..1) and `bands` (a view of the
  // band spectrum; don't hold on to it past the frame).
  sample(time, out) {
    const position = Math.min(this.frameCount - 1, Math.max(0, time * this.frameRate));
    const i = Math.floor(position);
    const j = Math.min(this.frameCount - 1, i + 1);
    const f = position - i;
    const mix = (values, stride, offset) =>
      values[i * stride + offset] * (1 - f) + values[j * stride + offset] * f;

    out.bass = mix(this.levels, 4, 0);
    out.mid = mix(this.levels, 4, 1);
    out.high = mix(this.levels, 4, 2);
    out.avg = mix(this.levels, 4, 3);
    out.kick = mix(this.kick, 1, 0);
    out.snare = mix(this.snare, 1, 0);
    out.hat = mix(this.hat, 1, 0);
    out.time = time;

    const nearest = Math.round(position);
    out.bands = this.bands.subarray(nearest * this.bandCount, (nearest + 1) * this.bandCount);
    return out;
  }

  // Index of the first entry in sorted `times` that is > time
  firstAfter(times, time) {
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (times[m] > time) hi = m;
      else lo = m + 1;
    }
    return lo;
  }

  // How many of `times` fall in (from, to]
  countBetween(times, from, to) {
    return this.firstAfter(times, to) - this.firstAfter(times, from);
  }

  // Strongest hit in (from, to], or -1 if there is none
  strongestBetween(times, strengths, from, to) {
    let best = -1;
    for (let i = this.firstAfter(times, from); i < times.length && times[i] <= to; i++) {
      if (strengths[i] > best) best = strengths[i];
    }
    return best;
  }
}
