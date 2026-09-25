import { existsSync } from 'node:fs';
import { extname, dirname, join } from 'node:path';
import { app } from 'electron';

import { runFfmpegArgv } from '../../services/exportFfmpeg';

export function extensionForMime(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes('wav')) {
    return '.wav';
  }
  if (mime.includes('flac')) {
    return '.flac';
  }
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) {
    return '.m4a';
  }
  if (mime.includes('ogg')) {
    return '.ogg';
  }
  return '.mp3';
}

export function uniquePath(dir: string, fileName: string): string {
  const ext = extname(fileName);
  const stem = ext ? fileName.slice(0, fileName.length - ext.length) : fileName;
  let target = join(dir, fileName);
  let counter = 1;
  while (existsSync(target)) {
    target = join(dir, `${stem}_${counter}${ext}`);
    counter += 1;
  }
  return target;
}

export async function projectAudioDir(projectFilePath?: string): Promise<string> {
  if (projectFilePath) {
    return join(dirname(projectFilePath), 'assets', 'audio');
  }
  return join(app.getPath('documents'), 'Melodex', 'assets', 'audio');
}

export async function writeWavCopy(sourcePath: string, destPath: string): Promise<string> {
  const result = await runFfmpegArgv([
    '-y',
    '-i',
    sourcePath,
    '-ac',
    '2',
    '-ar',
    '44100',
    destPath
  ]);
  if (result.exitCode !== 0 || !existsSync(destPath)) {
    throw new Error('Unable to store generated audio.');
  }
  return destPath;
}

export async function writeTranscriptionSlice(
  sourcePath: string,
  destPath: string,
  durationSec: number,
  startSec = 0
): Promise<string> {
  const args = ['-y', '-i', sourcePath];
  if (startSec > 0.001) {
    args.push('-ss', startSec.toFixed(3));
  }
  args.push('-t', durationSec.toFixed(3), '-ac', '2', '-ar', '44100', destPath);
  const result = await runFfmpegArgv(args);
  if (result.exitCode !== 0 || !existsSync(destPath)) {
    throw new Error('Unable to prepare the transcription window.');
  }
  return destPath;
}
