import { copyFile, mkdir, rm, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import * as mm from 'music-metadata';

import type { GeneratedStemSet } from '../../common/types';
import { uniquePath } from './audioFiles';
import { StemSeparationService } from './stemSeparationService';

const STEM_KEYS = ['drums', 'bass', 'piano', 'guitar', 'other', 'vocals'] as const;

/**
 * Run htdemucs_6s on the Lyria mix, then copy the six WAVs next to it.
 * Demucs already writes 44.1 kHz WAV. These copies are not resampled.
 * The source mix is left in place.
 */
export async function separateGeneratedSong(input: {
  sourceWavPath: string;
  outputDir: string;
  filePrefix: string;
  onProgress?: (message: string) => void;
}): Promise<{ stems: GeneratedStemSet; durationSec: number }> {
  const tempDir = join(input.outputDir, `${input.filePrefix}-demucs`);
  const copied: string[] = [];
  const service = new StemSeparationService((event) => {
    input.onProgress?.(event.message || 'Separating stems...');
  });

  try {
    await mkdir(tempDir, { recursive: true });
    console.info('[STEMS] output directory:', tempDir);
    const raw = await service.separateSix(input.sourceWavPath, tempDir);
    console.info('[STEMS] Demucs completed');
    console.info('[STEMS] directory contents:', raw);
    const stems = {} as GeneratedStemSet;
    let longest = 0;

    for (const key of STEM_KEYS) {
      const source = raw[key];
      if (!source) {
        throw new Error(`Stem separation did not return ${key}.`);
      }
      const dest = uniquePath(input.outputDir, `${input.filePrefix}-${key}.wav`);
      await copyFile(source, dest);
      copied.push(dest);
      const durationSec = await readableWavDuration(dest);
      stems[key] = { filePath: dest, durationSec };
      longest = Math.max(longest, durationSec);
      console.info(`[STEMS] Found ${key} = ${dest}`);
    }
    console.info('[STEMS] Copying stems');

    return { stems, durationSec: longest };
  } catch (error) {
    await Promise.all(copied.map((path) => unlink(path).catch(() => undefined)));
    throw error instanceof Error ? error : new Error(String(error));
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function readableWavDuration(filePath: string): Promise<number> {
  const info = await stat(filePath);
  if (!info.isFile() || info.size < 44) {
    throw new Error(`Stem file is missing or unreadable: ${filePath}`);
  }
  let durationSec: number | undefined;
  try {
    const metadata = await mm.parseFile(filePath);
    durationSec = metadata.format.duration;
  } catch {
    throw new Error(`Stem file could not be decoded: ${filePath}`);
  }
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error(`Stem file has no duration: ${filePath}`);
  }
  return durationSec;
}
