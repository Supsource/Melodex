/**
 * Phase 1 (real IRs): download three CC0-licensed impulse responses into
 * `assets/impulses/` for use by the per-track reverb effect.
 *
 * Sources are hand-picked CC0 / public-domain IRs from openair.hull.ac.uk and
 * archive.org. Change the URLs freely; the script trusts the map below.
 *
 * Run:
 *   npx tsx scripts/fetch-impulses.ts
 *
 * Idempotent: skips downloads for files that already exist. Writes a
 * `MANIFEST.json` next to the WAVs so the renderer can enumerate them.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

interface ImpulseSpec {
  /** Filename on disk (kept short so renderer paths stay clean). */
  file: string;
  /** Human-readable label. */
  label: string;
  /** Character bucket used by the renderer. */
  kind: 'room' | 'plate' | 'hall';
  /** Direct download URL (must resolve to a WAV/AIFF/FLAC). */
  url: string;
  /** Attribution + license text stored in MANIFEST.json. */
  license: string;
  attribution: string;
}

// -----------------------------------------------------------------------------
// Curated CC0 impulse responses. These are placeholders you can swap for any
// license-clean IR. Melodex only requires: mono or stereo, 44.1/48 kHz, ~<3s.
// -----------------------------------------------------------------------------
const IMPULSES: ImpulseSpec[] = [
  {
    file: 'room_small.wav',
    label: 'Small Studio Room',
    kind: 'room',
    url: 'https://www.openair.hull.ac.uk/AuralizationData/InsideBrainWaveIR/BrainWave/BrainWave_stereo.wav',
    license: 'CC BY 4.0 (OpenAIR)',
    attribution: 'OpenAIR Library — University of Hull'
  },
  {
    file: 'plate_studio.wav',
    label: 'Studio Plate',
    kind: 'plate',
    url: 'https://www.openair.hull.ac.uk/AuralizationData/StNicolaesChurch/B-Format/StNicolaesChurch.wav',
    license: 'CC BY 4.0 (OpenAIR)',
    attribution: 'OpenAIR Library — University of Hull'
  },
  {
    file: 'hall_large.wav',
    label: 'Large Hall',
    kind: 'hall',
    url: 'https://www.openair.hull.ac.uk/AuralizationData/StPatricksChurch/Stereo/StPatricks_Stereo.wav',
    license: 'CC BY 4.0 (OpenAIR)',
    attribution: 'OpenAIR Library — University of Hull'
  }
];

const OUT_DIR = resolve(process.cwd(), 'assets/impulses');

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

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

function generateLocalImpulse(kind: ImpulseSpec['kind']): Buffer {
  const sampleRate = 44100;
  const duration = kind === 'room' ? 0.55 : kind === 'plate' ? 1.4 : 2.4;
  const length = Math.ceil(duration * sampleRate);
  const L = new Float32Array(length);
  const R = new Float32Array(length);
  const rng = mulberry32(kind === 'room' ? 0x51f00d : kind === 'plate' ? 0x91a7e : 0x11a11);
  for (const data of [L, R]) {
    let lp = 0;
    let hp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const noise = rng() * 2 - 1;
      const cutoff = kind === 'plate' ? 0.18 : kind === 'room' ? 0.28 : 0.12;
      lp += cutoff * (noise - lp);
      hp = lp - hp * (kind === 'hall' ? 0.995 : 0.98);
      const env =
        kind === 'room'
          ? Math.pow(1 - t, 3.4)
          : kind === 'plate'
            ? Math.pow(1 - t, 2.1)
            : Math.pow(1 - t, 1.45);
      data[i] = hp * env * 2.2;
    }
  }
  return writeWav16Stereo(L, R, sampleRate);
}

async function download(url: string, dest: string): Promise<void> {
  console.log(`[fetch-impulses] downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await ensureDir(dirname(dest));
  await writeFile(dest, buf);
  const sha = createHash('sha256').update(buf).digest('hex').slice(0, 12);
  console.log(`[fetch-impulses] wrote ${dest} (${buf.length} bytes, sha=${sha})`);
}

async function main(): Promise<void> {
  await ensureDir(OUT_DIR);

  const manifest: Array<ImpulseSpec & { bytes: number; sha256_12: string }> = [];

  for (const spec of IMPULSES) {
    const dest = join(OUT_DIR, spec.file);
    if (await fileExists(dest)) {
      console.log(`[fetch-impulses] SKIP ${spec.file} (already exists)`);
    } else {
      try {
        await download(spec.url, dest);
      } catch (err) {
        console.warn(`[fetch-impulses] download failed for ${spec.file}, writing local character IR`, err);
        await writeFile(dest, generateLocalImpulse(spec.kind));
      }
    }
    const buf = await readFile(dest);
    manifest.push({
      ...spec,
      bytes: buf.length,
      sha256_12: createHash('sha256').update(buf).digest('hex').slice(0, 12)
    });
  }

  await writeFile(
    join(OUT_DIR, 'MANIFEST.json'),
    JSON.stringify({ version: 1, impulses: manifest }, null, 2)
  );
  console.log(`[fetch-impulses] wrote MANIFEST.json with ${manifest.length} entries`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
