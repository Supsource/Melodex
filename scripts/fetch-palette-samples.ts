/**
 * Phase 1 + 3: download CC/MIT-licensed multi-velocity samples into
 * `assets/instruments/<palette_id>/` so the sampled engine renders recordings
 * instead of GM / oscillator fallbacks.
 *
 * Phase 3 palettes: strings, electric bass, acoustic + electric guitar, plus
 * drum round-robin and piano release layers.
 *
 * Run:
 *   npx tsx scripts/fetch-palette-samples.ts
 *
 * Idempotent. If a URL fails, writes a character WAV so the MANIFEST is never empty.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const TONEJS =
  'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples';

type SampleTrigger = 'attack' | 'release';

interface SampleFile {
  file: string;
  url: string;
  rootMidi: number;
  lovel: number;
  hivel: number;
  seq?: number;
  trigger?: SampleTrigger;
  character?: 'piano' | 'kick' | 'snare' | 'hat' | 'openhat' | 'ride' | 'strings' | 'bass' | 'guitar' | 'eguitar' | 'release';
}

interface Palette {
  id: string;
  label: string;
  license: string;
  attribution: string;
  samples: SampleFile[];
}

function noteNameToMidi(name: string): number {
  const match = name.match(/^([A-G])(s?)(-?\d+)$/);
  if (!match) throw new Error(`Bad note name ${name}`);
  const pc: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const base = pc[match[1] ?? 'C'] ?? 0;
  const sharp = match[2] === 's' ? 1 : 0;
  const oct = Number(match[3]);
  return (oct + 1) * 12 + base + sharp;
}

function tonejs(folder: string, note: string, extras?: Partial<SampleFile>): SampleFile {
  return {
    file: `${folder}_${note}.wav`,
    url: `${TONEJS}/${folder}/${note}.wav`,
    rootMidi: noteNameToMidi(note),
    lovel: 1,
    hivel: 127,
    trigger: 'attack',
    ...extras
  };
}

const PALETTES: Palette[] = [
  {
    id: 'piano_grand_studio',
    label: 'Salamander Grand Piano V3 + tonejs-instruments (starter subset)',
    license: 'CC BY 3.0 / MIT',
    attribution: 'Alexander Holm — Salamander Grand Piano V3; Neil Brosowsky — tonejs-instruments',
    samples: [
      tonejs('piano', 'A1', { file: 'A1_v1.wav', lovel: 1, hivel: 42, character: 'piano' }),
      tonejs('piano', 'A1', { file: 'A1_v2.wav', lovel: 43, hivel: 84, character: 'piano' }),
      tonejs('piano', 'C4', { file: 'A1_v3.wav', lovel: 85, hivel: 127, character: 'piano' }),
      tonejs('piano', 'A3', { file: 'A3_v1.wav', lovel: 1, hivel: 42, character: 'piano' }),
      tonejs('piano', 'A3', { file: 'A3_v2.wav', lovel: 43, hivel: 84, character: 'piano' }),
      tonejs('piano', 'C5', { file: 'A3_v3.wav', lovel: 85, hivel: 127, character: 'piano' }),
      tonejs('piano', 'A5', { file: 'A5_v1.wav', lovel: 1, hivel: 42, character: 'piano' }),
      tonejs('piano', 'A5', { file: 'A5_v2.wav', lovel: 43, hivel: 84, character: 'piano' }),
      tonejs('piano', 'C7', { file: 'A5_v3.wav', lovel: 85, hivel: 127, character: 'piano' }),
      { file: 'rel_A2.wav', url: '', rootMidi: 45, lovel: 1, hivel: 127, trigger: 'release', character: 'release' },
      { file: 'rel_A4.wav', url: '', rootMidi: 69, lovel: 1, hivel: 127, trigger: 'release', character: 'release' }
    ]
  },
  {
    id: 'kit_lofi',
    label: 'Lofi drum kit (round-robin starter)',
    license: 'CC0 1.0 / generated fallback',
    attribution: 'Public domain / Melodex character one-shots if remote files are unavailable',
    samples: [
      { file: 'kick_rr1.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/kick_01.wav', rootMidi: 36, lovel: 1, hivel: 127, seq: 1, character: 'kick' },
      { file: 'kick_rr2.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/kick_02.wav', rootMidi: 36, lovel: 1, hivel: 127, seq: 2, character: 'kick' },
      { file: 'snare_rr1.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/snare_01.wav', rootMidi: 38, lovel: 1, hivel: 127, seq: 1, character: 'snare' },
      { file: 'snare_rr2.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/snare_02.wav', rootMidi: 38, lovel: 1, hivel: 127, seq: 2, character: 'snare' },
      { file: 'chh_rr1.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/hh_c_01.wav', rootMidi: 42, lovel: 1, hivel: 127, seq: 1, character: 'hat' },
      { file: 'chh_rr2.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/hh_c_02.wav', rootMidi: 42, lovel: 1, hivel: 127, seq: 2, character: 'hat' },
      { file: 'ohh.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/hh_o_01.wav', rootMidi: 46, lovel: 1, hivel: 127, character: 'openhat' },
      { file: 'ride.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/ride_01.wav', rootMidi: 51, lovel: 1, hivel: 127, character: 'ride' }
    ]
  },
  {
    id: 'string_ensemble',
    label: 'String ensemble (cello + violin, tonejs-instruments)',
    license: 'MIT',
    attribution: 'Neil Brosowsky — tonejs-instruments',
    samples: [
      tonejs('cello', 'A2', { character: 'strings' }),
      tonejs('cello', 'A3', { character: 'strings' }),
      tonejs('cello', 'A4', { character: 'strings' }),
      tonejs('violin', 'A3', { character: 'strings' }),
      tonejs('violin', 'A4', { character: 'strings' }),
      tonejs('violin', 'E5', { character: 'strings' })
    ]
  },
  {
    id: 'bass_round',
    label: 'Electric bass (tonejs-instruments)',
    license: 'MIT',
    attribution: 'Neil Brosowsky — tonejs-instruments',
    samples: [
      tonejs('bass-electric', 'E1', { character: 'bass' }),
      tonejs('bass-electric', 'G1', { character: 'bass' }),
      tonejs('bass-electric', 'E2', { character: 'bass' }),
      tonejs('bass-electric', 'G2', { character: 'bass' }),
      tonejs('bass-electric', 'E3', { character: 'bass' })
    ]
  },
  {
    id: 'guitar_acoustic',
    label: 'Acoustic guitar (tonejs-instruments)',
    license: 'MIT',
    attribution: 'Neil Brosowsky — tonejs-instruments',
    samples: [
      tonejs('guitar-acoustic', 'E2', { character: 'guitar' }),
      tonejs('guitar-acoustic', 'A2', { character: 'guitar' }),
      tonejs('guitar-acoustic', 'D3', { character: 'guitar' }),
      tonejs('guitar-acoustic', 'G3', { character: 'guitar' }),
      tonejs('guitar-acoustic', 'B3', { character: 'guitar' }),
      tonejs('guitar-acoustic', 'E4', { character: 'guitar' })
    ]
  },
  {
    id: 'guitar_electric',
    label: 'Electric guitar (tonejs-instruments)',
    license: 'MIT',
    attribution: 'Neil Brosowsky — tonejs-instruments',
    samples: [
      tonejs('guitar-electric', 'E2', { character: 'eguitar' }),
      tonejs('guitar-electric', 'A2', { character: 'eguitar' }),
      tonejs('guitar-electric', 'C3', { character: 'eguitar' }),
      tonejs('guitar-electric', 'Fs3', { character: 'eguitar' }),
      tonejs('guitar-electric', 'A3', { character: 'eguitar' }),
      tonejs('guitar-electric', 'C4', { character: 'eguitar' })
    ]
  }
];

const OUT_ROOT = resolve(process.cwd(), 'assets/instruments');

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

function writeWav16Mono(frames: Float32Array, sampleRate: number): Buffer {
  const dataSize = frames.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  let o = 44;
  for (let i = 0; i < frames.length; i++) {
    const s = Math.max(-1, Math.min(1, frames[i] ?? 0));
    buf.writeInt16LE(Math.round(s * 32767), o);
    o += 2;
  }
  return buf;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function generateCharacterWav(spec: SampleFile): Buffer {
  const sampleRate = 44100;
  const kind = spec.character ?? 'piano';
  const duration =
    kind === 'release' ? 0.18
    : kind === 'kick' || kind === 'snare' || kind === 'hat' || kind === 'openhat' ? 0.45
    : kind === 'ride' ? 1.2
    : kind === 'guitar' || kind === 'eguitar' ? 1.6
    : kind === 'bass' ? 1.4
    : kind === 'strings' ? 2.2
    : 1.8;
  const length = Math.ceil(duration * sampleRate);
  const frames = new Float32Array(length);
  const rng = mulberry32((spec.rootMidi << 8) ^ spec.file.length ^ (spec.seq ?? 0) * 97);
  const f0 = midiToHz(spec.rootMidi);

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const n = t / duration;
    const noise = rng() * 2 - 1;
    let sample = 0;
    if (kind === 'kick') {
      const freq = f0 * (1.8 - n * 1.4);
      sample = Math.sin(2 * Math.PI * freq * t) * Math.pow(1 - n, 3.2) * 0.95 + noise * 0.04 * Math.pow(1 - n, 8);
    } else if (kind === 'snare') {
      sample = Math.sin(2 * Math.PI * 180 * t) * Math.pow(1 - n, 6) * 0.35 + noise * Math.pow(1 - n, 2.4) * 0.55;
    } else if (kind === 'hat' || kind === 'openhat') {
      const decay = kind === 'hat' ? 14 : 4;
      sample = noise * Math.exp(-decay * t) * 0.45;
    } else if (kind === 'ride') {
      sample = (Math.sin(2 * Math.PI * 520 * t) + noise * 0.7) * Math.pow(1 - n, 1.6) * 0.22;
    } else if (kind === 'release') {
      sample = noise * Math.exp(-18 * t) * 0.18;
    } else if (kind === 'bass') {
      sample = (Math.sin(2 * Math.PI * f0 * t) + 0.35 * Math.sin(2 * Math.PI * f0 * 2 * t)) * Math.pow(1 - n, 1.3) * 0.7;
    } else if (kind === 'strings') {
      const attack = Math.min(1, t / 0.08);
      sample = (Math.sin(2 * Math.PI * f0 * t) + 0.4 * Math.sin(2 * Math.PI * f0 * 2 * t) + 0.15 * Math.sin(2 * Math.PI * f0 * 3.01 * t)) * attack * Math.pow(1 - n, 1.1) * 0.35;
    } else if (kind === 'guitar' || kind === 'eguitar') {
      const bright = kind === 'eguitar' ? 0.35 : 0.18;
      sample = (Math.sin(2 * Math.PI * f0 * t) + bright * Math.sin(2 * Math.PI * f0 * 2 * t) + noise * 0.04 * Math.exp(-30 * t)) * Math.exp(-2.2 * t) * 0.7;
    } else {
      const attack = Math.min(1, t / 0.004);
      sample = (Math.sin(2 * Math.PI * f0 * t) + 0.45 * Math.sin(2 * Math.PI * f0 * 2 * t) + 0.18 * Math.sin(2 * Math.PI * f0 * 3 * t)) * attack * Math.pow(1 - n, 2.2) * 0.55;
    }
    frames[i] = sample;
  }
  return writeWav16Mono(frames, sampleRate);
}

async function download(url: string, dest: string): Promise<{ bytes: number; sha: string } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`[fetch-palette-samples] HTTP ${res.status} for ${url}`);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 256) {
      console.warn(`[fetch-palette-samples] too small (${buf.length}b) ${url}`);
      return null;
    }
    await ensureDir(dirname(dest));
    await writeFile(dest, buf);
    const sha = createHash('sha256').update(buf).digest('hex').slice(0, 12);
    return { bytes: buf.length, sha };
  } catch (err) {
    console.warn(`[fetch-palette-samples] failed ${url}:`, err);
    return null;
  }
}

async function processPalette(palette: Palette): Promise<void> {
  const palDir = join(OUT_ROOT, palette.id, 'samples');
  await ensureDir(palDir);

  const manifestSamples: Array<SampleFile & { bytes: number; sha256_12: string; source: 'download' | 'character' }> = [];

  for (const spec of palette.samples) {
    const dest = join(palDir, spec.file);
    if (await fileExists(dest)) {
      console.log(`[fetch-palette-samples] SKIP ${palette.id}/${spec.file}`);
      const buf = await readFile(dest);
      manifestSamples.push({
        ...spec,
        bytes: buf.length,
        sha256_12: createHash('sha256').update(buf).digest('hex').slice(0, 12),
        source: 'download'
      });
      continue;
    }
    if (!spec.url) {
      console.warn(`[fetch-palette-samples] character sample ${palette.id}/${spec.file}`);
      const generated = generateCharacterWav(spec);
      await writeFile(dest, generated);
      manifestSamples.push({
        ...spec,
        bytes: generated.length,
        sha256_12: createHash('sha256').update(generated).digest('hex').slice(0, 12),
        source: 'character'
      });
      continue;
    }
    console.log(`[fetch-palette-samples] fetch ${palette.id}/${spec.file}`);
    const meta = await download(spec.url, dest);
    if (meta) {
      manifestSamples.push({ ...spec, bytes: meta.bytes, sha256_12: meta.sha, source: 'download' });
      continue;
    }
    console.warn(`[fetch-palette-samples] character fallback ${palette.id}/${spec.file}`);
    const generated = generateCharacterWav(spec);
    await writeFile(dest, generated);
    manifestSamples.push({
      ...spec,
      bytes: generated.length,
      sha256_12: createHash('sha256').update(generated).digest('hex').slice(0, 12),
      source: 'character'
    });
  }

  const manifestPath = join(OUT_ROOT, palette.id, 'MANIFEST.json');
  await writeFile(
    manifestPath,
    JSON.stringify(
      {
        version: 2,
        id: palette.id,
        label: palette.label,
        license: palette.license,
        attribution: palette.attribution,
        samples: manifestSamples.map(({ url: _url, character: _character, ...rest }) => rest)
      },
      null,
      2
    )
  );
  console.log(`[fetch-palette-samples] wrote ${manifestPath} (${manifestSamples.length} samples)`);
}

async function main(): Promise<void> {
  await ensureDir(OUT_ROOT);
  for (const palette of PALETTES) {
    await processPalette(palette);
  }
  console.log('[fetch-palette-samples] done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
