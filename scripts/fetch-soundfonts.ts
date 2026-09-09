/**
 * Phase 3: optional extra SoundFont banks.
 *
 * MuseScore_General.sf3 already ships with the app. This script tries to fetch
 * a second GM bank (FluidR3_GM.sf2) into `assets/soundfonts/` so cinematic /
 * orchestral tracks can select `sf3:melodex-orchestra`.
 *
 * The file is large (~140MB). If the download fails or you skip it, Melodex
 * keeps using the bundled MuseScore bank.
 *
 * Run:
 *   npx tsx scripts/fetch-soundfonts.ts
 */

import { createHash } from 'node:crypto';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

interface BankFetch {
  id: string;
  file: string;
  url: string;
}

const BANKS: BankFetch[] = [
  {
    id: 'melodex-orchestra',
    file: 'FluidR3_GM.sf2',
    url: 'https://github.com/urish/cinny/releases/download/fluidr3/FluidR3_GM.sf2'
  }
];

const OUT_DIR = resolve(process.cwd(), 'assets/soundfonts');

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  for (const bank of BANKS) {
    const dest = join(OUT_DIR, bank.file);
    if (await fileExists(dest)) {
      console.log(`[fetch-soundfonts] SKIP ${bank.file}`);
      continue;
    }
    console.log(`[fetch-soundfonts] fetch ${bank.id} from ${bank.url}`);
    try {
      const res = await fetch(bank.url);
      if (!res.ok) {
        console.warn(`[fetch-soundfonts] HTTP ${res.status} — optional bank skipped`);
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1024 * 1024) {
        console.warn(`[fetch-soundfonts] response too small (${buf.length}b) — skipped`);
        continue;
      }
      await writeFile(dest, buf);
      const sha = createHash('sha256').update(buf).digest('hex').slice(0, 12);
      console.log(`[fetch-soundfonts] wrote ${dest} (${buf.length} bytes, sha=${sha})`);
    } catch (err) {
      console.warn(`[fetch-soundfonts] ${bank.id} failed (optional):`, err);
    }
  }
  console.log('[fetch-soundfonts] done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
