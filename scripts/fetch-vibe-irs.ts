/**
 * Write short (50–200 ms) stereo "vibe" impulse responses used as master-bus glue.
 * These are original character IRs (not third-party recordings).
 *
 *   npx tsx scripts/fetch-vibe-irs.ts
 */

import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

type VibeKind = 'lofi' | 'hiphop' | 'pop' | 'edm' | 'cinematic';

const KINDS: Array<{ kind: VibeKind; duration: number; seed: number }> = [
  { kind: 'lofi', duration: 0.16, seed: 0x10f1 },
  { kind: 'hiphop', duration: 0.09, seed: 0x20bb },
  { kind: 'pop', duration: 0.12, seed: 0x30c0 },
  { kind: 'edm', duration: 0.07, seed: 0x40ed },
  { kind: 'cinematic', duration: 0.2, seed: 0x51ce }
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeWav16Stereo(frames: Float32Array, framesR: Float32Array, sampleRate: number): Buffer {
  const dataSize = frames.length * 4;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  let o = 44;
  for (let i = 0; i < frames.length; i++) {
    const l = Math.max(-1, Math.min(1, frames[i] ?? 0));
    const r = Math.max(-1, Math.min(1, framesR[i] ?? 0));
    buf.writeInt16LE(Math.round(l * 32767), o);
    buf.writeInt16LE(Math.round(r * 32767), o + 2);
    o += 4;
  }
  return buf;
}

function decayingEarlyTap(
  sampleIndex: number,
  sampleRate: number,
  channel: number,
  windowSec: number,
  spacingSec: number,
  amplitude: number,
  opposite: number
): number {
  const window = windowSec * sampleRate;
  if (sampleIndex < 0 || sampleIndex >= window) return 0;
  const spacing = Math.max(1, Math.round(spacingSec * sampleRate));
  const tap = Math.floor(sampleIndex / spacing);
  const phase = sampleIndex - tap * spacing;
  const grain = Math.max(8, Math.round(sampleRate * 0.0025));
  if (phase >= grain) return 0;
  const sign = tap % 2 === (channel & 1) ? 1 : opposite;
  const tapAmp = amplitude * (1 - (tap * spacing) / window);
  const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * phase) / grain);
  return sign * tapAmp * hann;
}

function softenAndNormalize(L: Float32Array, R: Float32Array, sampleRate: number): void {
  const fadeIn = Math.max(1, Math.round(sampleRate * 0.001));
  const fadeOut = Math.max(8, Math.round(sampleRate * 0.006));
  const coeff = 0.28;
  for (const data of [L, R]) {
    let dc = 0;
    for (let i = 0; i < data.length; i++) dc += data[i] ?? 0;
    dc /= Math.max(1, data.length);
    let lp = 0;
    const last = data.length - 1;
    for (let i = 0; i < data.length; i++) {
      const x = (data[i] ?? 0) - dc;
      lp += coeff * (x - lp);
      let g = 1;
      if (i < fadeIn) g *= i / fadeIn;
      if (last - i < fadeOut) g *= (last - i) / fadeOut;
      data[i] = lp * g;
    }
  }
  let peak = 0;
  for (const data of [L, R]) {
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i] ?? 0));
  }
  if (peak < 1e-6) return;
  const gain = 0.89 / peak;
  for (const data of [L, R]) {
    for (let i = 0; i < data.length; i++) data[i] = (data[i] ?? 0) * gain;
  }
}

function generateVibe(kind: VibeKind, duration: number, seed: number): Buffer {
  const sampleRate = 44100;
  const length = Math.max(64, Math.ceil(duration * sampleRate));
  const L = new Float32Array(length);
  const R = new Float32Array(length);
  const rng = mulberry32(seed);
  const cutoff =
    kind === 'lofi' ? 0.12 : kind === 'cinematic' ? 0.1 : kind === 'edm' ? 0.32 : kind === 'hiphop' ? 0.22 : 0.2;
  const hpLeak = kind === 'lofi' ? 0.992 : kind === 'cinematic' ? 0.988 : 0.97;
  for (let ch = 0; ch < 2; ch++) {
    const data = ch === 0 ? L : R;
    let lp = 0;
    let hp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const noise = rng() * 2 - 1;
      lp += cutoff * (noise - lp);
      hp = lp - hp * hpLeak;
      const env = Math.pow(1 - t, kind === 'edm' ? 4.2 : kind === 'hiphop' ? 3.6 : kind === 'cinematic' ? 1.8 : 2.4);
      const early = decayingEarlyTap(i, sampleRate, ch, 0.018, 0.004, 0.45, -0.65);
      const air = kind === 'pop' ? 1.15 : kind === 'lofi' ? 0.75 : 1;
      data[i] = (hp * 0.9 + early) * env * air * 1.8;
    }
  }
  softenAndNormalize(L, R, sampleRate);
  return writeWav16Stereo(L, R, sampleRate);
}

async function main(): Promise<void> {
  const outDir = resolve(process.cwd(), 'assets/impulses/vibe');
  await mkdir(outDir, { recursive: true });
  const manifest: Array<{ file: string; kind: VibeKind; bytes: number; sha256_12: string }> = [];
  for (const spec of KINDS) {
    const buf = generateVibe(spec.kind, spec.duration, spec.seed);
    const file = `${spec.kind}.wav`;
    await writeFile(join(outDir, file), buf);
    manifest.push({
      file,
      kind: spec.kind,
      bytes: buf.length,
      sha256_12: createHash('sha256').update(buf).digest('hex').slice(0, 12)
    });
    console.log(`[fetch-vibe-irs] wrote ${file} (${buf.length} bytes)`);
  }
  await writeFile(join(outDir, 'MANIFEST.json'), JSON.stringify({ license: 'Original Melodex character IRs', items: manifest }, null, 2));
}

void main();
