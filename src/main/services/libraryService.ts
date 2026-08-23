import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { basename, extname, join, relative } from 'node:path';

import { app, dialog, type BrowserWindow } from 'electron';

import type { LibrarySample } from '../../common/types';

const AUDIO_EXTENSIONS = new Set(['.wav', '.wave', '.mp3', '.aiff', '.aif', '.flac', '.ogg', '.m4a']);
const WAVEFORM_PEAKS = 48;

export function getBundledSamplesRoot(): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'assets', 'samples', 'oneshots');
  }
  return join(process.cwd(), 'assets', 'samples', 'oneshots');
}

export function getUserSamplesRoot(): string {
  return join(app.getPath('documents'), 'Melodex', 'Samples');
}

function getPeaksCacheRoot(): string {
  return join(app.getPath('userData'), 'sample-peak-cache');
}

function getExtraRootsMarkerPath(): string {
  return join(app.getPath('userData'), 'extra-sample-roots.json');
}

function categoryFromRelativePath(relPath: string): string {
  const top = relPath.split(/[/\\]/)[0] ?? 'Samples';
  const map: Record<string, string> = {
    kicks: 'Kicks',
    snares: 'Snares',
    hats: 'Hats',
    '808s': '808s',
    percussion: 'Percussion',
    drums: 'Drums'
  };
  return map[top.toLowerCase()] ?? `${top.charAt(0).toUpperCase()}${top.slice(1)}`;
}

function displayNameFromFile(filePath: string): string {
  const base = basename(filePath, extname(filePath));
  return base.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Read PCM peak envelope from a WAV file; returns null for non-WAV / unsupported formats. */
function computeWavPeaks(buffer: Buffer, peakCount: number): { duration: number; peaks: number[] } | null {
  if (buffer.length < 44 || buffer.toString('ascii', 0, 4) !== 'RIFF') {
    return null;
  }

  let offset = 12;
  let channels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    if (id === 'fmt ') {
      channels = buffer.readUInt16LE(chunkStart + 2);
      sampleRate = buffer.readUInt32LE(chunkStart + 4);
      bitsPerSample = buffer.readUInt16LE(chunkStart + 14);
    } else if (id === 'data') {
      dataOffset = chunkStart;
      dataSize = size;
      break;
    }
    offset = chunkStart + size + (size % 2);
  }

  if (dataOffset < 0 || dataSize <= 0) {
    return null;
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameSize = bytesPerSample * channels;
  const totalFrames = Math.floor(dataSize / frameSize);
  if (totalFrames <= 0) {
    return null;
  }

  const duration = totalFrames / sampleRate;
  const peaks: number[] = new Array(peakCount).fill(0);
  const framesPerPeak = Math.max(1, Math.floor(totalFrames / peakCount));

  for (let p = 0; p < peakCount; p++) {
    const start = p * framesPerPeak;
    const end = Math.min(totalFrames, start + framesPerPeak);
    let maxAbs = 0;
    for (let frame = start; frame < end; frame++) {
      const sampleOffset = dataOffset + frame * frameSize;
      let sample = 0;
      if (bitsPerSample === 16) {
        sample = buffer.readInt16LE(sampleOffset) / 32768;
      } else if (bitsPerSample === 8) {
        sample = (buffer.readUInt8(sampleOffset) - 128) / 128;
      } else if (bitsPerSample === 24) {
        const b0 = buffer.readUInt8(sampleOffset);
        const b1 = buffer.readUInt8(sampleOffset + 1);
        const b2 = buffer.readInt8(sampleOffset + 2);
        sample = ((b2 << 16) | (b1 << 8) | b0) / 8388608;
      } else {
        continue;
      }
      const abs = Math.abs(sample);
      if (abs > maxAbs) maxAbs = abs;
    }
    peaks[p] = Math.min(1, maxAbs);
  }

  return { duration, peaks };
}

async function loadOrComputePeaks(
  absolutePath: string
): Promise<{ duration: number; peaks: number[] } | null> {
  const cacheDir = getPeaksCacheRoot();
  await mkdir(cacheDir, { recursive: true });
  const hash = createHash('sha1').update(absolutePath).digest('hex').slice(0, 16);
  const cachePath = join(cacheDir, `${hash}.json`);

  try {
    const fileStat = await stat(absolutePath);
    if (existsSync(cachePath)) {
      const raw = JSON.parse(await readFile(cachePath, 'utf8')) as {
        mtimeMs: number;
        duration: number;
        peaks: number[];
      };
      if (raw.mtimeMs === fileStat.mtimeMs && Array.isArray(raw.peaks)) {
        return { duration: raw.duration, peaks: raw.peaks };
      }
    }

    const buffer = await readFile(absolutePath);
    const computed = computeWavPeaks(buffer, WAVEFORM_PEAKS);
    if (!computed) {
      return { duration: 0.5, peaks: [] };
    }

    await writeFile(
      cachePath,
      JSON.stringify({
        mtimeMs: fileStat.mtimeMs,
        duration: computed.duration,
        peaks: computed.peaks
      }),
      'utf8'
    );
    return computed;
  } catch {
    return null;
  }
}

async function walkAudioFiles(root: string): Promise<string[]> {
  if (!existsSync(root)) {
    return [];
  }

  const results: string[] = [];

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && AUDIO_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        results.push(full);
      }
    }
  }

  await walk(root);
  return results;
}

async function samplesFromRoot(root: string, idPrefix: string): Promise<LibrarySample[]> {
  const files = await walkAudioFiles(root);
  const samples: LibrarySample[] = [];

  for (const absolutePath of files) {
    const rel = relative(root, absolutePath).replace(/\\/g, '/');
    const peaks = await loadOrComputePeaks(absolutePath);
    const sample: LibrarySample = {
      id: `${idPrefix}:${rel}`,
      name: displayNameFromFile(absolutePath),
      category: categoryFromRelativePath(rel),
      duration: peaks?.duration ?? 0.5,
      filePath: absolutePath
    };
    if (peaks?.peaks?.length) {
      sample.waveformData = peaks.peaks;
    }
    samples.push(sample);
  }

  return samples;
}

async function loadExtraRoots(): Promise<string[]> {
  const markerPath = getExtraRootsMarkerPath();
  try {
    if (!existsSync(markerPath)) return [];
    const roots = JSON.parse(await readFile(markerPath, 'utf8')) as string[];
    return roots.filter((r) => typeof r === 'string' && existsSync(r));
  } catch {
    return [];
  }
}

function sortSamples(samples: LibrarySample[]): LibrarySample[] {
  return [...samples].sort((a, b) => {
    const cat = a.category.localeCompare(b.category);
    return cat !== 0 ? cat : a.name.localeCompare(b.name);
  });
}

export async function scanLibrarySamples(): Promise<LibrarySample[]> {
  await mkdir(getUserSamplesRoot(), { recursive: true });

  const bundled = await samplesFromRoot(getBundledSamplesRoot(), 'bundled');
  const user = await samplesFromRoot(getUserSamplesRoot(), 'user');
  const extras = await loadExtraRoots();
  const extraSamples: LibrarySample[] = [];
  for (let i = 0; i < extras.length; i++) {
    extraSamples.push(...(await samplesFromRoot(extras[i]!, `extra${i}`)));
  }

  return sortSamples([...bundled, ...user, ...extraSamples]);
}

export async function pickAndRegisterSampleFolder(
  browserWindow: BrowserWindow
): Promise<{ folderPath: string | null; samples: LibrarySample[] }> {
  const result = await dialog.showOpenDialog(browserWindow, {
    title: 'Add Sample Folder',
    properties: ['openDirectory', 'createDirectory']
  });

  if (result.canceled || !result.filePaths[0]) {
    return { folderPath: null, samples: await scanLibrarySamples() };
  }

  const folderPath = result.filePaths[0];
  const markerPath = getExtraRootsMarkerPath();
  let roots: string[] = [];
  try {
    if (existsSync(markerPath)) {
      roots = JSON.parse(await readFile(markerPath, 'utf8')) as string[];
    }
  } catch {
    roots = [];
  }
  if (!roots.includes(folderPath)) {
    roots.push(folderPath);
    await writeFile(markerPath, JSON.stringify(roots, null, 2), 'utf8');
  }

  return { folderPath, samples: await scanLibrarySamples() };
}
