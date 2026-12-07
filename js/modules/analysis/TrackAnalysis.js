// Reads an analyseTrack() result by time.
export class TrackAnalysis {
  constructor(data) {
    Object.assign(this, data);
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
