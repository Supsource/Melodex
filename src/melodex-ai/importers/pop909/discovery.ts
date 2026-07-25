import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parsePop909IndexCsv, parsePop909IndexXlsx } from './parseIndex';
import type {
  DiscoverPop909Options,
  Pop909DiscoveryResult,
  Pop909IndexRow,
  Pop909SongPaths,
} from './types';

/**
 * Resolve dataset root: accept `…/POP909` or a parent that contains `POP909/`.
 */
export function resolvePop909Root(rootDir: string): string {
  const resolved = resolve(rootDir);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new Error(`POP909 root directory not found: ${resolved}`);
  }

  if (
    existsSync(join(resolved, 'index.xlsx')) ||
    existsSync(join(resolved, 'index.csv')) ||
    readdirSync(resolved).some((n) => /^\d{3}$/.test(n))
  ) {
    return resolved;
  }

  const nested = join(resolved, 'POP909');
  if (existsSync(nested) && statSync(nested).isDirectory()) {
    return nested;
  }

  throw new Error(
    `No POP909 layout found in ${resolved} (expected index.xlsx/csv or ### song folders)`
  );
}

function songPathsFor(rootDir: string, songId: string): Pop909SongPaths {
  const songDir = join(rootDir, songId);
  const midiCandidates = [`${songId}.mid`, `${songId}.midi`, 'arrangement.mid'];
  let midiPath = join(songDir, midiCandidates[0]!);
  for (const name of midiCandidates) {
    const p = join(songDir, name);
    if (existsSync(p)) {
      midiPath = p;
      break;
    }
  }

  const optional = (name: string): string | undefined => {
    const p = join(songDir, name);
    return existsSync(p) ? p : undefined;
  };

  const chordMidiPath = optional('chord_midi.txt');
  const chordAudioPath = optional('chord_audio.txt');
  const beatMidiPath = optional('beat_midi.txt');
  const beatAudioPath = optional('beat_audio.txt');
  const keyAudioPath = optional('key_audio.txt');
  const phrasePath = optional('phrase.txt') ?? optional('structure.txt');

  return {
    songId,
    songDir,
    midiPath,
    ...(chordMidiPath ? { chordMidiPath } : {}),
    ...(chordAudioPath ? { chordAudioPath } : {}),
    ...(beatMidiPath ? { beatMidiPath } : {}),
    ...(beatAudioPath ? { beatAudioPath } : {}),
    ...(keyAudioPath ? { keyAudioPath } : {}),
    ...(phrasePath ? { phrasePath } : {}),
  };
}

function scanSongFolders(rootDir: string): Pop909IndexRow[] {
  return readdirSync(rootDir)
    .filter((name) => /^\d{3}$/.test(name))
    .filter((name) => statSync(join(rootDir, name)).isDirectory())
    .sort((a, b) => a.localeCompare(b))
    .map((songId) => ({
      songId,
      name: songId,
      artist: '',
      modifyTimes: 0,
      numBeatsPerMeasure: 4,
      numQuaversPerBeat: 2,
    }));
}

async function loadIndexRows(
  rootDir: string,
  indexFileName?: string
): Promise<{ rows: Pop909IndexRow[]; indexPath?: string }> {
  const candidates = indexFileName
    ? [indexFileName]
    : ['index.xlsx', 'index.csv'];

  for (const name of candidates) {
    const path = join(rootDir, name);
    if (!existsSync(path)) continue;
    if (name.toLowerCase().endsWith('.csv')) {
      const text = readFileSync(path, 'utf8');
      return { rows: parsePop909IndexCsv(text), indexPath: path };
    }
    if (name.toLowerCase().endsWith('.xlsx')) {
      const bytes = readFileSync(path);
      const rows = await parsePop909IndexXlsx(bytes);
      return { rows, indexPath: path };
    }
  }

  // Fall back to folder scan (fixture / partial trees)
  return { rows: scanSongFolders(rootDir) };
}

/**
 * Discover POP909 songs + index metadata.
 */
export async function discoverPop909Dataset(
  options: DiscoverPop909Options
): Promise<Pop909DiscoveryResult> {
  const rootDir = resolvePop909Root(options.rootDir);
  const { rows, indexPath } = await loadIndexRows(rootDir, options.indexFileName);

  // Prefer index order; ensure deterministic by songId sort as tie-break
  const ordered = [...rows].sort((a, b) => a.songId.localeCompare(b.songId));
  const songs = ordered.map((row) => songPathsFor(rootDir, row.songId));

  return {
    rootDir,
    ...(indexPath ? { indexPath } : {}),
    datasetVersion: '1.0.0',
    rows: ordered,
    songs,
  };
}

/**
 * Deterministic train/validation/test assignment (POP909 has no official splits).
 */
export function assignPop909Split(
  songId: string
): 'train' | 'validation' | 'test' {
  let hash = 0x811c9dc5;
  for (let i = 0; i < songId.length; i++) {
    hash ^= songId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const u = (hash >>> 0) / 0x1_0000_0000;
  if (u < 0.8) return 'train';
  if (u < 0.9) return 'validation';
  return 'test';
}

export function filterPop909Songs(
  songs: readonly Pop909SongPaths[],
  rowsById: ReadonlyMap<string, Pop909IndexRow>,
  options: { splits?: readonly string[]; limit?: number }
): Pop909SongPaths[] {
  let out = [...songs];
  if (options.splits && options.splits.length > 0) {
    const allowed = new Set(options.splits.map((s) => s.toLowerCase()));
    out = out.filter((s) => allowed.has(assignPop909Split(s.songId)));
  }
  if (options.limit !== undefined && options.limit >= 0) {
    out = out.slice(0, options.limit);
  }
  // Silence unused — rows available for future filters
  void rowsById;
  return out;
}
