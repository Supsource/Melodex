/**
 * Phase 1 (real samples): download CC-licensed multi-velocity sample libraries
 * into `assets/instruments/<palette_id>/` so the SFZ engine renders real
 * recordings instead of the algorithmically-synthesized fallback produced by
 * `src/audio/engine/sfzSampleFactory.ts`.
 *
 * This first pass covers the two highest-visibility palette entries:
 *   - Salamander Grand Piano V3 (CC-BY) → assets/instruments/piano_grand_studio/
 *   - GS Drums / Big Cat lofi kit (CC0)  → assets/instruments/kit_lofi/
 *
 * Run:
 *   npx tsx scripts/fetch-palette-samples.ts
 *
 * Idempotent: skips existing files. Writes MANIFEST.json per palette with
 * license + attribution. If a download fails, the palette falls back to the
 * existing synthesized samples automatically.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

interface SampleFile {
  /** Filename inside the palette directory. */
  file: string;
  /** Direct URL to a single WAV / FLAC. */
  url: string;
  /** MIDI note number this sample plays at unity pitch (root key). */
  rootMidi: number;
  /** Velocity band [lovel, hivel] inclusive (1..127). */
  lovel: number;
  hivel: number;
}

interface Palette {
  /** Folder name under assets/instruments/. Matches the palette id used by the SFZ engine. */
  id: string;
  label: string;
  license: string;
  attribution: string;
  samples: SampleFile[];
}

// -----------------------------------------------------------------------------
// A minimal starter set. Add / replace as you curate. Every URL must be a
// direct download of a single audio file. If you want a fuller keymap, extend
// the `samples` array — the SFZ engine consumes the produced MANIFEST.json.
// -----------------------------------------------------------------------------
const PALETTES: Palette[] = [
  {
    id: 'piano_grand_studio',
    label: 'Salamander Grand Piano V3 (starter subset)',
    license: 'CC BY 3.0',
    attribution: 'Alexander Holm — Salamander Grand Piano V3',
    // 3 velocity layers × 5 pitches = 15 samples. The keymapper interpolates.
    samples: [
      { file: 'A1_v1.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A1v1.flac',  rootMidi: 33, lovel: 1,   hivel: 42 },
      { file: 'A1_v2.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A1v8.flac',  rootMidi: 33, lovel: 43,  hivel: 84 },
      { file: 'A1_v3.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A1v16.flac', rootMidi: 33, lovel: 85,  hivel: 127 },
      { file: 'A3_v1.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A3v1.flac',  rootMidi: 57, lovel: 1,   hivel: 42 },
      { file: 'A3_v2.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A3v8.flac',  rootMidi: 57, lovel: 43,  hivel: 84 },
      { file: 'A3_v3.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A3v16.flac', rootMidi: 57, lovel: 85,  hivel: 127 },
      { file: 'A5_v1.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A5v1.flac',  rootMidi: 81, lovel: 1,   hivel: 42 },
      { file: 'A5_v2.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A5v8.flac',  rootMidi: 81, lovel: 43,  hivel: 84 },
      { file: 'A5_v3.wav', url: 'https://freepats.zenvoid.org/Piano/SalamanderGrandPianoV3/48khz24bit/A5v16.flac', rootMidi: 81, lovel: 85,  hivel: 127 }
    ]
  },
  {
    id: 'kit_lofi',
    label: 'Lofi drum kit (starter, mixed CC0 sources)',
    license: 'CC0 1.0',
    attribution: 'Freesound / Public domain',
    // Drum keymap follows GM: kick=36, snare=38, chh=42, ohh=46, ride=51.
    samples: [
      { file: 'kick.wav',  url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/kick_01.wav',  rootMidi: 36, lovel: 1, hivel: 127 },
      { file: 'snare.wav', url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/snare_01.wav', rootMidi: 38, lovel: 1, hivel: 127 },
      { file: 'chh.wav',   url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/hh_c_01.wav', rootMidi: 42, lovel: 1, hivel: 127 },
      { file: 'ohh.wav',   url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/hh_o_01.wav', rootMidi: 46, lovel: 1, hivel: 127 },
      { file: 'ride.wav',  url: 'https://cdn.jsdelivr.net/gh/nesk/one-shot-drums-cc0@main/lofi/ride_01.wav', rootMidi: 51, lovel: 1, hivel: 127 }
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

async function download(url: string, dest: string): Promise<{ bytes: number; sha: string } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`[fetch-palette-samples] HTTP ${res.status} for ${url}`);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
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

  const manifestSamples: Array<SampleFile & { bytes: number; sha256_12: string }> = [];

  for (const spec of palette.samples) {
    const dest = join(palDir, spec.file);
    if (await fileExists(dest)) {
      console.log(`[fetch-palette-samples] SKIP ${palette.id}/${spec.file}`);
      const buf = await readFile(dest);
      manifestSamples.push({
        ...spec,
        bytes: buf.length,
        sha256_12: createHash('sha256').update(buf).digest('hex').slice(0, 12)
      });
      continue;
    }
    console.log(`[fetch-palette-samples] fetch ${palette.id}/${spec.file}`);
    const meta = await download(spec.url, dest);
    if (meta) {
      manifestSamples.push({ ...spec, bytes: meta.bytes, sha256_12: meta.sha });
    }
  }

  const manifestPath = join(OUT_ROOT, palette.id, 'MANIFEST.json');
  await writeFile(
    manifestPath,
    JSON.stringify(
      {
        version: 1,
        id: palette.id,
        label: palette.label,
        license: palette.license,
        attribution: palette.attribution,
        samples: manifestSamples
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
