import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type {
  DiscoverSlakh2100Options,
  SlakhDiscoveryResult,
  SlakhProjectPaths,
} from './types';

const TRACK_DIR_RE = /^Track\d{5}$/i;
const SPLIT_NAMES = ['train', 'validation', 'test', 'val'] as const;

function normalizeSplit(name: string): string {
  const n = name.toLowerCase();
  if (n === 'val') return 'validation';
  return n;
}

function projectPaths(
  projectDir: string,
  trackId: string,
  split: string
): SlakhProjectPaths {
  const metadataPath = join(projectDir, 'metadata.yaml');
  const midiDir = join(projectDir, 'MIDI');
  const stemsDir = join(projectDir, 'stems');
  const allSrc = join(projectDir, 'all_src.mid');
  const mixFlac = join(projectDir, 'mix.flac');
  const mixWav = join(projectDir, 'mix.wav');

  return {
    trackId,
    split,
    projectDir,
    metadataPath,
    midiDir,
    stemsDir,
    ...(existsSync(allSrc) ? { allSrcMidiPath: allSrc } : {}),
    ...(existsSync(mixFlac)
      ? { mixPath: mixFlac }
      : existsSync(mixWav)
        ? { mixPath: mixWav }
        : {}),
  };
}

function listTrackDirs(dir: string): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir)
    .filter((name) => TRACK_DIR_RE.test(name))
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Resolve Slakh root: accept dataset root or a parent containing `slakh2100/`.
 */
export function resolveSlakh2100Root(rootDir: string): string {
  const resolved = resolve(rootDir);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new Error(`Slakh2100 root directory not found: ${resolved}`);
  }

  const hasTracks = listTrackDirs(resolved).length > 0;
  const hasSplits = SPLIT_NAMES.some((s) =>
    existsSync(join(resolved, s === 'val' ? 'validation' : s))
  );
  if (hasTracks || hasSplits || existsSync(join(resolved, 'train'))) {
    return resolved;
  }

  for (const nested of ['slakh2100', 'Slakh2100', 'slakh2100_flac']) {
    const p = join(resolved, nested);
    if (existsSync(p) && statSync(p).isDirectory()) {
      return p;
    }
  }

  throw new Error(
    `No Slakh2100 layout found in ${resolved} (expected TrackXXXXX folders or train/validation/test splits)`
  );
}

/**
 * Discover Slakh2100 projects (deterministic order by split then track id).
 */
export function discoverSlakh2100Dataset(
  options: DiscoverSlakh2100Options
): SlakhDiscoveryResult {
  const rootDir = resolveSlakh2100Root(options.rootDir);
  const projects: SlakhProjectPaths[] = [];

  const splitDirs = SPLIT_NAMES.map((s) => normalizeSplit(s)).filter(
    (s, i, arr) => arr.indexOf(s) === i
  );

  let foundSplitLayout = false;
  for (const split of splitDirs) {
    const splitPath = join(rootDir, split);
    if (!existsSync(splitPath) || !statSync(splitPath).isDirectory()) continue;
    foundSplitLayout = true;
    for (const trackId of listTrackDirs(splitPath)) {
      projects.push(projectPaths(join(splitPath, trackId), trackId, split));
    }
  }

  if (!foundSplitLayout) {
    for (const trackId of listTrackDirs(rootDir)) {
      projects.push(projectPaths(join(rootDir, trackId), trackId, 'unknown'));
    }
  }

  projects.sort((a, b) => {
    const s = a.split.localeCompare(b.split);
    if (s !== 0) return s;
    return a.trackId.localeCompare(b.trackId);
  });

  return {
    rootDir,
    datasetVersion: '2100',
    projects,
  };
}

export function filterSlakhProjects(
  projects: readonly SlakhProjectPaths[],
  options: { splits?: readonly string[]; limit?: number }
): SlakhProjectPaths[] {
  let out = [...projects];
  if (options.splits && options.splits.length > 0) {
    const allowed = new Set(options.splits.map((s) => normalizeSplit(s)));
    out = out.filter((p) => allowed.has(normalizeSplit(p.split)));
  }
  if (options.limit !== undefined && options.limit >= 0) {
    out = out.slice(0, options.limit);
  }
  return out;
}
