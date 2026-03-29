import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import JSZip from 'jszip';

import {
  PROJECT_VERSION,
  type JsonValue,
  type MusicProject,
  type ProjectManifest,
  type Track,
  type TrackType
} from '../common/types';

interface TrackTemplate {
  name: string;
  type: TrackType;
  color: string;
  volume: number;
  pan: number;
  midiData: JsonValue;
}

const DEFAULT_BPM = 85;
const DEFAULT_KEY = 'A Minor';
const DEFAULT_TIME_SIGNATURE = '4/4';
const DEFAULT_DURATION_BARS = 32;

const DEFAULT_TEMPLATE: TrackTemplate[] = [
  { name: 'Drums', type: 'drums', color: '#ff7a59', volume: -3, pan: 0, midiData: [] },
  { name: 'Bass', type: 'bass', color: '#58d5ff', volume: -4, pan: 0, midiData: [] },
  { name: 'Piano', type: 'piano', color: '#ffd166', volume: -5, pan: -0.12, midiData: [] },
  { name: 'Pads', type: 'synth', color: '#b785ff', volume: -7, pan: 0.15, midiData: [] },
  { name: 'FX', type: 'fx', color: '#45d483', volume: -10, pan: 0.22, midiData: [] }
];

const CINEMATIC_TEMPLATE: TrackTemplate[] = [
  { name: 'Low Percussion', type: 'drums', color: '#ff7a59', volume: -6, pan: 0, midiData: [] },
  { name: 'Celli', type: 'strings', color: '#58d5ff', volume: -4, pan: -0.1, midiData: [] },
  { name: 'Piano', type: 'piano', color: '#ffd166', volume: -6, pan: 0.08, midiData: [] },
  { name: 'Brass Swells', type: 'synth', color: '#b785ff', volume: -8, pan: 0.12, midiData: [] },
  { name: 'Atmosphere', type: 'fx', color: '#45d483', volume: -12, pan: 0.2, midiData: [] }
];

export const PROJECT_TEMPLATES = {
  default: DEFAULT_TEMPLATE,
  cinematic: CINEMATIC_TEMPLATE
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Project manifest is missing a valid "${field}" value.`);
  }

  return value;
}

function assertNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new Error(`Project manifest is missing a valid "${field}" value.`);
  }

  return value;
}

function assertBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Project manifest is missing a valid "${field}" value.`);
  }

  return value;
}

function validateTrack(value: unknown, index: number): Track {
  if (!isPlainObject(value)) {
    throw new Error(`Track ${index + 1} is not a valid object.`);
  }

  return {
    id: assertString(value.id, `tracks[${index}].id`),
    name: assertString(value.name, `tracks[${index}].name`),
    type: assertString(value.type, `tracks[${index}].type`) as TrackType,
    color: assertString(value.color, `tracks[${index}].color`),
    volume: clamp(assertNumber(value.volume, `tracks[${index}].volume`), -60, 12),
    pan: clamp(assertNumber(value.pan, `tracks[${index}].pan`), -1, 1),
    muted: assertBoolean(value.muted, `tracks[${index}].muted`),
    solo: assertBoolean(value.solo, `tracks[${index}].solo`),
    ...(value.midiData !== undefined ? { midiData: value.midiData as JsonValue } : {}),
    ...(typeof value.stemPath === 'string' && value.stemPath.length > 0
      ? { stemPath: value.stemPath }
      : {})
  };
}

function toManifest(project: MusicProject): ProjectManifest {
  return {
    version: PROJECT_VERSION,
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    bpm: project.bpm,
    key: project.key,
    timeSignature: project.timeSignature,
    durationBars: project.durationBars,
    tracks: project.tracks,
    metadata: project.metadata
  };
}

function normalizeProject(project: MusicProject): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: project.id,
    name: project.name.trim() || 'Untitled Project',
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    bpm: clamp(project.bpm, 40, 240),
    key: project.key.trim() || DEFAULT_KEY,
    timeSignature: project.timeSignature.trim() || DEFAULT_TIME_SIGNATURE,
    durationBars: Math.max(8, Math.round(project.durationBars)),
    tracks: project.tracks.map((track, index) => validateTrack(track, index)),
    metadata: isPlainObject(project.metadata) ? (project.metadata as Record<string, JsonValue>) : {},
    ...(project.filePath ? { filePath: project.filePath } : {})
  };
}

function hydrateManifest(manifest: unknown, filePath?: string): MusicProject {
  if (!isPlainObject(manifest)) {
    throw new Error('Project manifest is not a valid object.');
  }

  const version = assertString(manifest.version, 'version');

  if (version !== PROJECT_VERSION) {
    throw new Error(`Unsupported project version "${version}". Expected "${PROJECT_VERSION}".`);
  }

  if (!Array.isArray(manifest.tracks)) {
    throw new Error('Project manifest is missing a valid "tracks" array.');
  }

  return normalizeProject({
    version: PROJECT_VERSION,
    id: assertString(manifest.id, 'id'),
    name: assertString(manifest.name, 'name'),
    createdAt: assertString(manifest.createdAt, 'createdAt'),
    updatedAt: assertString(manifest.updatedAt, 'updatedAt'),
    bpm: assertNumber(manifest.bpm, 'bpm'),
    key: assertString(manifest.key, 'key'),
    timeSignature: assertString(manifest.timeSignature, 'timeSignature'),
    durationBars: assertNumber(manifest.durationBars, 'durationBars'),
    tracks: manifest.tracks.map((track, index) => validateTrack(track, index)),
    metadata: isPlainObject(manifest.metadata) ? (manifest.metadata as Record<string, JsonValue>) : {},
    ...(filePath ? { filePath } : {})
  });
}

function createTrack(template: TrackTemplate): Track {
  return {
    id: randomUUID(),
    name: template.name,
    type: template.type,
    color: template.color,
    volume: template.volume,
    pan: template.pan,
    muted: false,
    solo: false,
    midiData: template.midiData
  };
}

export function createDefaultTrack(type: TrackType = 'other'): Track {
  const trackMap: Record<TrackType, TrackTemplate> = {
    drums: { name: 'Drums', type: 'drums', color: '#ff7a59', volume: -3, pan: 0, midiData: [] },
    bass: { name: 'Bass', type: 'bass', color: '#58d5ff', volume: -4, pan: 0, midiData: [] },
    piano: { name: 'Piano', type: 'piano', color: '#ffd166', volume: -5, pan: -0.12, midiData: [] },
    synth: { name: 'Synth', type: 'synth', color: '#b785ff', volume: -7, pan: 0.12, midiData: [] },
    strings: { name: 'Strings', type: 'strings', color: '#7fe7c4', volume: -6, pan: 0.08, midiData: [] },
    vocals: { name: 'Vocals', type: 'vocals', color: '#ff9ecf', volume: -4, pan: 0, midiData: [] },
    fx: { name: 'FX', type: 'fx', color: '#45d483', volume: -10, pan: 0.2, midiData: [] },
    other: { name: 'Track', type: 'other', color: '#9aa3b2', volume: -6, pan: 0, midiData: [] }
  };

  return createTrack(trackMap[type]);
}

export async function createNewProject(
  name: string,
  bpm = DEFAULT_BPM,
  key = DEFAULT_KEY
): Promise<MusicProject> {
  const now = new Date().toISOString();

  return normalizeProject({
    version: PROJECT_VERSION,
    id: randomUUID(),
    name: name.trim() || 'Untitled Project',
    createdAt: now,
    updatedAt: now,
    bpm,
    key,
    timeSignature: DEFAULT_TIME_SIGNATURE,
    durationBars: DEFAULT_DURATION_BARS,
    tracks: PROJECT_TEMPLATES.default.map(createTrack),
    metadata: {
      template: 'default',
      sceneLabels: ['Intro', 'Verse', 'Chorus', 'Bridge', 'Outro']
    }
  });
}

export async function saveProject(project: MusicProject, filePath?: string): Promise<string> {
  const targetPath = filePath ?? project.filePath;

  if (!targetPath) {
    throw new Error('A file path is required to save this project.');
  }

  const normalizedProject = normalizeProject({
    ...project,
    updatedAt: new Date().toISOString(),
    filePath: targetPath
  });
  const zip = new JSZip();
  const manifest = toManifest(normalizedProject);
  const tracksFolder = zip.folder('tracks');

  if (!tracksFolder) {
    throw new Error('Unable to prepare track storage inside the project archive.');
  }

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.folder('history');

  normalizedProject.tracks.forEach((track) => {
    tracksFolder.file(`${track.id}.json`, JSON.stringify(track, null, 2));
  });

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, buffer);

  return targetPath;
}

export async function loadProject(filePath: string): Promise<MusicProject> {
  const archive = await readFile(filePath);
  const zip = await JSZip.loadAsync(archive);
  const manifestFile = zip.file('manifest.json');

  if (!manifestFile) {
    throw new Error('Invalid .musicproj archive: missing manifest.json.');
  }

  let manifest: unknown;

  try {
    manifest = JSON.parse(await manifestFile.async('string')) as unknown;
  } catch {
    throw new Error('Invalid .musicproj archive: manifest.json is not valid JSON.');
  }

  const project = hydrateManifest(manifest, filePath);

  await Promise.all(
    project.tracks.map(async (track) => {
      const trackFile = zip.file(`tracks/${track.id}.json`);

      if (!trackFile) {
        throw new Error(`Project archive is missing tracks/${track.id}.json.`);
      }

      let serializedTrack: unknown;

      try {
        serializedTrack = JSON.parse(await trackFile.async('string')) as unknown;
      } catch {
        throw new Error(`Track file tracks/${track.id}.json is not valid JSON.`);
      }

      const hydratedTrack = validateTrack(serializedTrack, 0);

      if (hydratedTrack.id !== track.id) {
        throw new Error(`Track file tracks/${track.id}.json does not match the manifest.`);
      }
    })
  );

  return project;
}

export async function exportStems(_project: MusicProject): Promise<void> {
  return Promise.resolve();
}
