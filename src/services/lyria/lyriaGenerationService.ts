import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { app } from 'electron';
import * as mm from 'music-metadata';

import type { LyriaGenerateRequest, LyriaGenerateResult } from '../../common/types';
import { generateLyriaAudio, LyriaError } from './lyriaClient';

function extensionForMime(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes('wav')) {
    return '.wav';
  }
  return '.mp3';
}

function resolveOutputDir(projectFilePath?: string): string {
  if (projectFilePath && projectFilePath.trim().length > 0) {
    return join(dirname(projectFilePath), 'assets', 'audio');
  }
  return join(app.getPath('documents'), 'Melodex', 'assets', 'audio');
}

export async function runLyriaGeneration(request: LyriaGenerateRequest): Promise<LyriaGenerateResult> {
  const payload = await generateLyriaAudio(request.prompt);
  const dir = resolveOutputDir(request.projectFilePath);
  await mkdir(dir, { recursive: true });

  const filePath = join(dir, `lyria-${randomUUID()}${extensionForMime(payload.mimeType)}`);
  await writeFile(filePath, payload.bytes);

  let durationSec = 0;
  try {
    const metadata = await mm.parseFile(filePath);
    durationSec = metadata.format.duration ?? 0;
  } catch {
    durationSec = 0;
  }

  if (!(durationSec > 0)) {
    throw new LyriaError(
      'generation_failure',
      'Lyria audio was written but duration could not be read.'
    );
  }

  return {
    filePath,
    durationSec,
    mimeType: payload.mimeType,
    model: payload.model,
    ...(payload.lyrics ? { lyrics: payload.lyrics } : {})
  };
}
