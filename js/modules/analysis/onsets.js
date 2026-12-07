// Sorted copy's value at fraction p (0..1)
function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

// Mean of `values` over [i - radius, i + radius] for every i
export function localMean(values, radius) {
  const n = values.length;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + values[i];
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const from = Math.max(0, i - radius);
    const to = Math.min(n, i + radius + 1);
    out[i] = (prefix[to] - prefix[from]) / (to - from);
  }
  return out;
}

// Largest of `values` over [i - radius, i + radius] for every i
function localMax(values, radius) {
  const n = values.length;
  const out = new Float32Array(n);
  const queue = new Int32Array(n); // indices of candidates, values descending
  let head = 0;
  let tail = 0;
  let next = 0;
  for (let i = 0; i < n; i++) {
    for (const end = Math.min(n - 1, i + radius); next <= end; next++) {
      while (tail > head && values[queue[tail - 1]] <= values[next]) tail--;
      queue[tail++] = next;
    }
    while (queue[head] < i - radius) head++;
    out[i] = values[queue[head]];
  }
  return out;
}

// Pick the hits out of a flux curve. Because the whole track is known, each
// frame is judged against what comes after it as well as before: a hit is a
// local peak that stands clear of the half second on either side, and isn't
// dwarfed by a neighbour (the bass swelling back after a kick is not a kick).
// Returns { times (seconds), strengths (0..1, typical hit ~0.5), envelope
// (per frame, jumps to the strength on a hit then decays) }.
// `minShareOfLoudest`: a hit must reach this share of the loudest one within
// a second of it.
export function pickOnsets(flux, frameRate, { minGapSeconds, decaySeconds, minShareOfLoudest = 0.3 }) {
  const n = flux.length;
  const mean = localMean(flux, Math.round(frameRate / 2));
  const loudest = localMax(flux, frameRate);
  const floor = 0.05 * percentile(flux, 0.98);
  const minGap = Math.max(1, Math.round(minGapSeconds * frameRate));

  const frames = [];
  for (let i = 1; i < n - 1; i++) {
    const v = flux[i];
    if (v <= 1.6 * mean[i] + floor || v < minShareOfLoudest * loudest[i]) continue;
    let isPeak = true;
    for (let d = 1; d <= 2 && isPeak; d++) {
      if (i - d >= 0 && flux[i - d] >= v) isPeak = false;
      if (i + d < n && flux[i + d] > v) isPeak = false;
    }
    if (!isPeak) continue;

    const last = frames[frames.length - 1];
    if (last !== undefined && i - last < minGap) {
      if (v > flux[last]) frames[frames.length - 1] = i; // keep the stronger of two close hits
    } else {
      frames.push(i);
    }
  }

  const typical = percentile(frames.map((f) => flux[f]), 0.5) || 1;
  const times = new Float32Array(frames.length);
  const strengths = new Float32Array(frames.length);
  const envelope = new Float32Array(n);
  frames.forEach((f, i) => {
    times[i] = f / frameRate;
    strengths[i] = Math.min(1, flux[f] / (2 * typical));
    envelope[f] = strengths[i];
  });

  const decay = Math.exp(-1 / (decaySeconds * frameRate));
  for (let i = 1; i < n; i++) envelope[i] = Math.max(envelope[i], envelope[i - 1] * decay);

  return { times, strengths, envelope };
}
