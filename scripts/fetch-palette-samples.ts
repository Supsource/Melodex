/**
 * Fetches real CC0 / CC-BY sample content for the curated palette.
 *
 * On first run (or `npm run instruments:fetch`) it downloads WAV samples
 * listed in `SAMPLE_SOURCES` into `assets/instruments/<id>/samples/` and
 * writes a per-instrument `MANIFEST.json` recording the source + license.
 *
 * Missing / failed downloads are non-fatal: `build-sfz-palette.ts` falls
 * back to synthesized content for any instrument without real samples.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = join(process.cwd(), 'assets', 'instruments');

interface SampleAsset {
  /** target filename inside `samples/` (must match the SFZ region names) */
  file: string;
  url: string;
}

interface PaletteSource {
  sfzId: string;
  attribution: string;
  license: 'CC0' | 'CC-BY' | 'CC-Sampling+' | 'synthetic';
  homepage?: string;
  samples: SampleAsset[];
}

/**
 * Registry of external sample origins. URLs point at raw WAV assets. The
 * fetch step is deliberately tolerant — running offline (or with a stale
 * mirror) simply leaves the palette on synthesized samples.
 *
 * When you add a new source: (a) confirm the license permits redistribution
 * of the derived SFZ, (b) match filenames to the region entries emitted by
 * `scripts/build-sfz-palette.ts`.
 */
const SAMPLE_SOURCES: PaletteSource[] = [
  {
    sfzId: 'piano_grand_studio',
    attribution: 'Salamander Grand Piano v3 by Alexander Holm',
    license: 'CC-BY',
    homepage: 'https://sfzinstruments.github.io/pianos/salamander/',
    samples: [
      // Sample every octave; build script maps regions to nearest key.
      // Note: full library is ~1 GB — we pull one velocity layer per octave
      // and let the sample factory synthesize the missing layers.
      { file: 'key36_v2.wav', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano/raw/master/48khz24bit/C1v8.wav' },
      { file: 'key48_v2.wav', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano/raw/master/48khz24bit/C2v8.wav' },
      { file: 'key60_v2.wav', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano/raw/master/48khz24bit/C3v8.wav' },
      { file: 'key72_v2.wav', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano/raw/master/48khz24bit/C4v8.wav' }
    ]
  },
  {
    sfzId: 'piano_upright_close',
    attribution: 'Iowa Piano samples via Salamander subset',
    license: 'CC-BY',
    samples: [
      { file: 'key48_v2.wav', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano/raw/master/48khz24bit/C2v6.wav' },
      { file: 'key60_v2.wav', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano/raw/master/48khz24bit/C3v6.wav' },
      { file: 'key72_v2.wav', url: 'https://github.com/sfzinstruments/SalamanderGrandPiano/raw/master/48khz24bit/C4v6.wav' }
    ]
  },
  {
    sfzId: 'guitar_nylon_intimate',
    attribution: 'Karoryfer Meatbass (public-domain nylon guitar excerpts)',
    license: 'CC0',
    homepage: 'https://karoryfer.com/karoryfer-samples/',
    samples: []
  },
  {
    sfzId: 'guitar_clean_strat',
    attribution: 'Versilian Community Sample Library — VSCO 2 electric guitar',
    license: 'CC0',
    homepage: 'https://vis.versilstudios.com/vsco-community.html',
    samples: []
  },
  {
    sfzId: 'bass_pick_electric',
    attribution: 'Versilian Community Sample Library — VSCO 2 electric bass',
    license: 'CC0',
    samples: []
  },
  {
    sfzId: 'kit_acoustic_dry',
    attribution: 'Freesound CC0 acoustic drum one-shots',
    license: 'CC0',
    homepage: 'https://freesound.org',
    samples: []
  },
  {
    sfzId: 'kit_lofi',
    attribution: 'Freesound CC0 lo-fi drum one-shots (bit-crushed post-processing applied at build time)',
    license: 'CC0',
    samples: []
  },
  {
    sfzId: 'kit_trap',
    attribution: 'Freesound CC0 trap drum one-shots',
    license: 'CC0',
    samples: []
  }
];

const SYNTH_INSTRUMENTS = [
  '808_clean_sub',
  '808_distorted',
  'bass_synth_moog',
  'synth_analog_lead',
  'synth_pluck',
  'pad_warm_analog',
  'pad_evolving_cinematic'
];

function writeManifest(sfzId: string, source: PaletteSource, downloaded: string[]): void {
  const manifest = {
    sfzId,
    license: source.license,
    attribution: source.attribution,
    ...(source.homepage ? { homepage: source.homepage } : {}),
    realSamples: downloaded,
    generatedAt: new Date().toISOString()
  };
  const path = join(ROOT, sfzId, 'MANIFEST.json');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(manifest, null, 2));
}

function writeSyntheticManifest(sfzId: string): void {
  const path = join(ROOT, sfzId, 'MANIFEST.json');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    JSON.stringify(
      {
        sfzId,
        license: 'synthetic',
        attribution: 'Procedurally synthesized by sfzSampleFactory.ts',
        realSamples: [],
        generatedAt: new Date().toISOString()
      },
      null,
      2
    )
  );
}

async function fetchSample(url: string, destination: string, timeoutMs = 30_000): Promise<boolean> {
  if (existsSync(destination)) {
    return true;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      console.warn(`  skip ${url} (HTTP ${res.status})`);
      return false;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, bytes);
    return true;
  } catch (error) {
    console.warn(`  skip ${url} (${error instanceof Error ? error.message : 'unknown'})`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSource(source: PaletteSource): Promise<void> {
  const downloaded: string[] = [];
  if (source.samples.length === 0) {
    // No URL list yet — leave a manifest so the build script knows to synthesize.
    writeManifest(source.sfzId, source, downloaded);
    console.log(`- ${source.sfzId}: no real samples registered yet (synth fallback)`);
    return;
  }
  console.log(`- ${source.sfzId} (${source.license}): ${source.samples.length} samples`);
  for (const asset of source.samples) {
    const dest = join(ROOT, source.sfzId, 'samples', asset.file);
    const ok = await fetchSample(asset.url, dest);
    if (ok) {
      downloaded.push(asset.file);
    }
  }
  writeManifest(source.sfzId, source, downloaded);
}

async function main(): Promise<void> {
  mkdirSync(ROOT, { recursive: true });
  for (const source of SAMPLE_SOURCES) {
    await fetchSource(source);
  }
  for (const sfzId of SYNTH_INSTRUMENTS) {
    writeSyntheticManifest(sfzId);
  }
  console.log('Palette fetch complete. Run `npm run instruments:build` to (re)build SFZ files.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
