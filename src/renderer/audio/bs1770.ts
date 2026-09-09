/**
 * ITU-R BS.1770-4 integrated loudness, LRA, and a linear-interpolated true-peak estimate.
 * Used by Mix Brain and the master meter. No ffmpeg required.
 */

export interface Bs1770Measurement {
  integratedLufs: number;
  shortTermLufs: number;
  momentaryLufs: number;
  lra: number;
  truePeakDbtp: number;
}

interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
  z1: number;
  z2: number;
}

function highShelf(fs: number, f0: number, gainDb: number): Biquad {
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / fs;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / 2;
  const twoSqrtAAlpha = 2 * Math.sqrt(a) * alpha;
  const b0 = a * ((a + 1) + (a - 1) * cos + twoSqrtAAlpha);
  const b1 = -2 * a * ((a - 1) + (a + 1) * cos);
  const b2 = a * ((a + 1) + (a - 1) * cos - twoSqrtAAlpha);
  const a0 = (a + 1) - (a - 1) * cos + twoSqrtAAlpha;
  const a1 = 2 * ((a - 1) - (a + 1) * cos);
  const a2 = (a + 1) - (a - 1) * cos - twoSqrtAAlpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, z1: 0, z2: 0 };
}

function highPass(fs: number, f0: number, q: number): Biquad {
  const w0 = (2 * Math.PI * f0) / fs;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  const b0 = (1 + cos) / 2;
  const b1 = -(1 + cos);
  const b2 = (1 + cos) / 2;
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, z1: 0, z2: 0 };
}

function tick(filter: Biquad, x: number): number {
  const y = filter.b0 * x + filter.z1;
  filter.z1 = filter.b1 * x - filter.a1 * y + filter.z2;
  filter.z2 = filter.b2 * x - filter.a2 * y;
  return y;
}

function kWeightChannel(samples: Float32Array, sampleRate: number): Float32Array {
  const shelf = highShelf(sampleRate, 1681.97, 3.9998);
  const rlb = highPass(sampleRate, 38.13, 0.5);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = tick(rlb, tick(shelf, samples[i] ?? 0));
  }
  return out;
}

function meanSquare(block: Float32Array, start: number, end: number): number {
  let acc = 0;
  const n = Math.max(1, end - start);
  for (let i = start; i < end; i++) {
    const s = block[i] ?? 0;
    acc += s * s;
  }
  return acc / n;
}

function lufsFromMeanSquare(ms: number): number {
  if (ms <= 1e-12) return -70;
  return -0.691 + 10 * Math.log10(ms);
}

function gatedIntegrated(blockMs: number[]): number {
  if (blockMs.length === 0) return -70;
  const absThresh = Math.pow(10, (-70 + 0.691) / 10);
  const aboveAbs = blockMs.filter((z) => z > absThresh);
  if (aboveAbs.length === 0) return -70;
  const ungated = aboveAbs.reduce((a, b) => a + b, 0) / aboveAbs.length;
  const relThresh = ungated * Math.pow(10, -10 / 10);
  const gated = aboveAbs.filter((z) => z > relThresh);
  if (gated.length === 0) return lufsFromMeanSquare(ungated);
  return lufsFromMeanSquare(gated.reduce((a, b) => a + b, 0) / gated.length);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return -70;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[i] ?? -70;
}

function truePeakDbtp(channels: Float32Array[]): number {
  let peak = 1e-9;
  for (const ch of channels) {
    for (let i = 0; i < ch.length - 1; i++) {
      const a = Math.abs(ch[i] ?? 0);
      const b = Math.abs(ch[i + 1] ?? 0);
      peak = Math.max(peak, a, b, Math.abs((a + b) * 0.5));
    }
  }
  return 20 * Math.log10(peak);
}

/**
 * Measure a rendered stereo (or mono) buffer. Returns finite numbers even for silence.
 */
export function measureBs1770(buffer: AudioBuffer): Bs1770Measurement {
  const sampleRate = buffer.sampleRate;
  const channelCount = Math.min(2, buffer.numberOfChannels);
  const weighted: Float32Array[] = [];
  const raw: Float32Array[] = [];
  for (let c = 0; c < channelCount; c++) {
    const data = buffer.getChannelData(c);
    raw.push(data);
    weighted.push(kWeightChannel(data, sampleRate));
  }

  const blockSamples = Math.max(1, Math.round(sampleRate * 0.4));
  const hop = Math.max(1, Math.round(sampleRate * 0.1));
  const length = weighted[0]?.length ?? 0;
  const blockMs: number[] = [];
  for (let start = 0; start + blockSamples <= length; start += hop) {
    let z = 0;
    for (const ch of weighted) {
      z += meanSquare(ch, start, start + blockSamples);
    }
    blockMs.push(z);
  }

  const integratedLufs = gatedIntegrated(blockMs);
  const momentaryN = Math.max(1, Math.round(0.4 / 0.1));
  const shortN = Math.max(1, Math.round(3 / 0.1));
  const lastMomentary = blockMs.slice(-momentaryN);
  const lastShort = blockMs.slice(-shortN);
  const momentaryLufs = lastMomentary.length
    ? lufsFromMeanSquare(lastMomentary.reduce((a, b) => a + b, 0) / lastMomentary.length)
    : -70;
  const shortTermLufs = lastShort.length
    ? lufsFromMeanSquare(lastShort.reduce((a, b) => a + b, 0) / lastShort.length)
    : -70;

  const shortLoudness: number[] = [];
  for (let i = 0; i + shortN <= blockMs.length; i++) {
    const slice = blockMs.slice(i, i + shortN);
    shortLoudness.push(lufsFromMeanSquare(slice.reduce((a, b) => a + b, 0) / slice.length));
  }
  const sorted = [...shortLoudness].sort((a, b) => a - b);
  const lra = Math.max(0, percentile(sorted, 95) - percentile(sorted, 10));

  return {
    integratedLufs,
    shortTermLufs,
    momentaryLufs,
    lra,
    truePeakDbtp: truePeakDbtp(raw)
  };
}

const BAND_EDGES = [20, 60, 120, 400, 2000, 6000, 16000];

/** Six-band RMS energy fractions (sub, low, lowMid, mid, highMid, air). */
export function sixBandEnergy(buffer: AudioBuffer): number[] {
  const data = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const n = Math.min(data.length, Math.max(2048, Math.round(sampleRate * 0.5)));
  const size = 1 << Math.ceil(Math.log2(Math.max(512, n)));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < n; i++) re[i] = data[i] ?? 0;
  fftRadix2(re, im);
  const bands = new Array(BAND_EDGES.length - 1).fill(0) as number[];
  for (let k = 1; k < size / 2; k++) {
    const hz = (k * sampleRate) / size;
    const mag = re[k]! * re[k]! + im[k]! * im[k]!;
    for (let b = 0; b < bands.length; b++) {
      if (hz >= (BAND_EDGES[b] ?? 0) && hz < (BAND_EDGES[b + 1] ?? 1e9)) {
        bands[b] = (bands[b] ?? 0) + mag;
        break;
      }
    }
  }
  const sum = bands.reduce((a, b) => a + b, 0) || 1;
  return bands.map((v) => v / sum);
}

function fftRadix2(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j]!;
        const uIm = im[i + j]!;
        const vRe = re[i + j + len / 2]! * wRe - im[i + j + len / 2]! * wIm;
        const vIm = re[i + j + len / 2]! * wRe + im[i + j + len / 2]! * wIm;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nWRe;
      }
    }
  }
}
