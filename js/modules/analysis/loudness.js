// Integrated loudness in LUFS (ITU-R BS.1770-4): K-weighting, 400 ms blocks
// overlapping by 75%, an absolute gate at -70 LUFS and a relative gate 10 LU
// below the level of what passed the first. Every channel counts equally,
// which is right for mono and stereo.
const SEGMENT_SECONDS = 0.1; // blocks are four of these
const SEGMENTS_PER_BLOCK = 4;

// The standard's two filters, re-derived for any sample rate
function kWeighting(sampleRate) {
  const shelf = (() => {
    const k = Math.tan((Math.PI * 1681.974450955533) / sampleRate);
    const q = 0.7071752369554196;
    const vh = Math.pow(10, 3.999843853973347 / 20);
    const vb = Math.pow(vh, 0.4996667741545416);
    const a0 = 1 + k / q + k * k;
    return {
      b0: (vh + (vb * k) / q + k * k) / a0,
      b1: (2 * (k * k - vh)) / a0,
      b2: (vh - (vb * k) / q + k * k) / a0,
      a1: (2 * (k * k - 1)) / a0,
      a2: (1 - k / q + k * k) / a0,
    };
  })();
  const highPass = (() => {
    const k = Math.tan((Math.PI * 38.13547087602444) / sampleRate);
    const q = 0.5003270373238773;
    const a0 = 1 + k / q + k * k;
    return { b0: 1, b1: -2, b2: 1, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q + k * k) / a0 };
  })();
  return [shelf, highPass];
}

// Returns LUFS, or null when the track is silent or shorter than one block.
export function integratedLoudness(channels, sampleRate) {
  const length = channels[0]?.length ?? 0;
  const segmentLength = Math.round(SEGMENT_SECONDS * sampleRate);
  const segmentCount = Math.floor(length / segmentLength);
  if (segmentCount < SEGMENTS_PER_BLOCK) return null;

  // Filtered energy per 100 ms segment, summed over channels
  const segments = new Float64Array(segmentCount);
  const [s, h] = kWeighting(sampleRate);
  for (const samples of channels) {
    let s1 = 0, s2 = 0, h1 = 0, h2 = 0; // transposed direct form II state
    let i = 0;
    for (let seg = 0; seg < segmentCount; seg++) {
      let sum = 0;
      for (const stop = i + segmentLength; i < stop; i++) {
        const x = samples[i];
        const y = s.b0 * x + s1;
        s1 = s.b1 * x - s.a1 * y + s2;
        s2 = s.b2 * x - s.a2 * y;
        const z = h.b0 * y + h1;
        h1 = h.b1 * y - h.a1 * z + h2;
        h2 = h.b2 * y - h.a2 * z;
        sum += z * z;
      }
      segments[seg] += sum;
    }
  }

  const blockCount = segmentCount - SEGMENTS_PER_BLOCK + 1;
  const blocks = new Float64Array(blockCount);
  const blockLength = segmentLength * SEGMENTS_PER_BLOCK;
  for (let b = 0; b < blockCount; b++) {
    let sum = 0;
    for (let k = 0; k < SEGMENTS_PER_BLOCK; k++) sum += segments[b + k];
    blocks[b] = sum / blockLength;
  }

  const toLufs = (meanSquare) => -0.691 + 10 * Math.log10(meanSquare);
  const fromLufs = (lufs) => Math.pow(10, (lufs + 0.691) / 10);
  const meanAbove = (threshold) => {
    let sum = 0, count = 0;
    for (let b = 0; b < blockCount; b++) {
      if (blocks[b] > threshold) { sum += blocks[b]; count++; }
    }
    return count ? sum / count : 0;
  };

  const absoluteGate = fromLufs(-70);
  const ungated = meanAbove(absoluteGate);
  if (!ungated) return null;
  const gated = meanAbove(Math.max(absoluteGate, fromLufs(toLufs(ungated) - 10)));
  return gated ? toLufs(gated) : null;
}
