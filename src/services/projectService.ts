import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import JSZip from 'jszip';

import { defaultInstrumentForTrackType, isAudioInstrumentId } from '../common/audio';
import { coreStyleFor } from '../musicEngine/generationVariation';
import {
  PROJECT_VERSION,
  type MusicProject,
  type MusicStyle,
  type ProjectManifest,
  type Track,
  type TrackMidiData,
  type TrackType
} from '../common/types';

const VALID_STYLES: ReadonlySet<string> = new Set<MusicStyle>([
  'lofi', 'hiphop', 'cinematic', 'bollywood', 'edm', 'jazz', 'rock', 'ambient', 'world'
]);

function normalizeTemplateStyle(value: unknown): TrackMidiData['template'] | undefined {
  if (typeof value !== 'string' || !VALID_STYLES.has(value)) {
    return undefined;
  }

  return coreStyleFor(value as MusicStyle);
}

interface TrackTemplate {
  name: string;
  type: TrackType;
  color: string;
  volume: number;
  pan: number;
  midiData: TrackMidiData;
}

const DEFAULT_BPM = 85;
const DEFAULT_KEY = 'A Minor';
const DEFAULT_TIME_SIGNATURE = '4/4';
const DEFAULT_DURATION_BARS = 32;

function createEmptyMidiData(template: TrackMidiData['template'] = 'lofi'): TrackMidiData {
  return {
    clips: [],
    template,
    noteDensity: 0.5,
    intensity: 0.5,
    registerHint: 'mid'
  };
}

const DEFAULT_TEMPLATE: TrackTemplate[] = [
  { name: 'Drums', type: 'drums', color: '#ff7a59', volume: -3, pan: 0, midiData: createEmptyMidiData('lofi') },
  { name: 'Bass', type: 'bass', color: '#58d5ff', volume: -4, pan: 0, midiData: createEmptyMidiData('lofi') },
  { name: 'Piano', type: 'piano', color: '#ffd166', volume: -5, pan: -0.12, midiData: createEmptyMidiData('lofi') },
  { name: 'Pads', type: 'pads', color: '#b785ff', volume: -7, pan: 0.15, midiData: createEmptyMidiData('lofi') },
  { name: 'FX', type: 'fx', color: '#45d483', volume: -10, pan: 0.22, midiData: createEmptyMidiData('lofi') }
];

const CINEMATIC_TEMPLATE: TrackTemplate[] = [
  {
    name: 'Low Percussion',
    type: 'drums',
    color: '#ff7a59',
    volume: -6,
    pan: 0,
    midiData: createEmptyMidiData('cinematic')
  },
  { name: 'Celli', type: 'strings', color: '#58d5ff', volume: -4, pan: -0.1, midiData: createEmptyMidiData('cinematic') },
  { name: 'Piano', type: 'piano', color: '#ffd166', volume: -6, pan: 0.08, midiData: createEmptyMidiData('cinematic') },
  {
    name: 'Brass Swells',
    type: 'pads',
    color: '#b785ff',
    volume: -8,
    pan: 0.12,
    midiData: createEmptyMidiData('cinematic')
  },
  { name: 'Atmosphere', type: 'fx', color: '#45d483', volume: -12, pan: 0.2, midiData: createEmptyMidiData('cinematic') }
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

function validateTrackMidiData(value: unknown): TrackMidiData {
  if (!isPlainObject(value)) {
    return createEmptyMidiData();
  }

  const clips = Array.isArray(value.clips) ? value.clips : [];
  const template = normalizeTemplateStyle(value.template);

  return {
    clips: clips as TrackMidiData['clips'],
    ...(template ? { template } : {}),
    ...(typeof value.noteDensity === 'number' ? { noteDensity: clamp(value.noteDensity, 0.1, 1) } : {}),
    ...(typeof value.intensity === 'number' ? { intensity: clamp(value.intensity, 0.1, 1) } : {}),
    ...(typeof value.drumComplexity === 'number' ? { drumComplexity: clamp(value.drumComplexity, 0.1, 1) } : {}),
    ...(value.registerHint === 'low' || value.registerHint === 'mid' || value.registerHint === 'high'
      ? { registerHint: value.registerHint }
      : {}),
    ...(value.mood === 'chill' || value.mood === 'focused' || value.mood === 'emotional' || value.mood === 'energetic'
      ? { mood: value.mood }
      : {}),
    ...(value.harmonicStyle === 'standard' || value.harmonicStyle === 'jazzy'
      ? { harmonicStyle: value.harmonicStyle }
      : {}),
    ...(Array.isArray(value.chordProgression) ? { chordProgression: value.chordProgression.filter((entry): entry is string => typeof entry === 'string') } : {}),
    ...(isPlainObject(value.drumPattern) ? { drumPattern: value.drumPattern as NonNullable<TrackMidiData['drumPattern']> } : {}),
    ...(isPlainObject(value.velocityProfile) ? { velocityProfile: value.velocityProfile as NonNullable<TrackMidiData['velocityProfile']> } : {}),
    ...(isPlainObject(value.sections) ? { sections: value.sections as NonNullable<TrackMidiData['sections']> } : {}),
    ...(typeof value.bassStyle === 'string' ? { bassStyle: value.bassStyle } : {}),
    ...(typeof value.padStyle === 'string' ? { padStyle: value.padStyle } : {}),
    ...(typeof value.chordStyle === 'string' ? { chordStyle: value.chordStyle } : {}),
    ...(typeof value.melodyIdea === 'string' ? { melodyIdea: value.melodyIdea } : {})
  };
}

function validateTrack(value: unknown, index: number): Track {
  if (!isPlainObject(value)) {
    throw new Error(`Track ${index + 1} is not a valid object.`);
  }

  return {
    id: assertString(value.id, `tracks[${index}].id`),
    name: assertString(value.name, `tracks[${index}].name`),
    type: assertString(value.type, `tracks[${index}].type`) as TrackType,
    ...(isAudioInstrumentId(value.instrumentId)
      ? { instrumentId: value.instrumentId }
      : {}),
    color: assertString(value.color, `tracks[${index}].color`),
    volume: clamp(assertNumber(value.volume, `tracks[${index}].volume`), -60, 12),
    pan: clamp(assertNumber(value.pan, `tracks[${index}].pan`), -1, 1),
    muted: assertBoolean(value.muted, `tracks[${index}].muted`),
    solo: assertBoolean(value.solo, `tracks[${index}].solo`),
    midiData: validateTrackMidiData(value.midiData),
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
    metadata: isPlainObject(project.metadata) ? (project.metadata as MusicProject['metadata']) : {},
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
    metadata: isPlainObject(manifest.metadata) ? (manifest.metadata as MusicProject['metadata']) : {},
    ...(filePath ? { filePath } : {})
  });
}

function createTrack(template: TrackTemplate): Track {
  return {
    id: randomUUID(),
    name: template.name,
    type: template.type,
    instrumentId: defaultInstrumentForTrackType(template.type),
    color: template.color,
    volume: template.volume,
    pan: template.pan,
    muted: false,
    solo: false,
    midiData: structuredClone(template.midiData)
  };
}

export function createDefaultTrack(type: TrackType = 'other'): Track {
  const trackMap: Partial<Record<TrackType, TrackTemplate>> = {
    drums: { name: 'Drums', type: 'drums', color: '#ff7a59', volume: -3, pan: 0, midiData: createEmptyMidiData('hiphop') },
    percussion: { name: 'Percussion', type: 'percussion', color: '#ff9b71', volume: -8, pan: 0.08, midiData: createEmptyMidiData('hiphop') },
    bass: { name: 'Bass', type: 'bass', color: '#58d5ff', volume: -4, pan: 0, midiData: createEmptyMidiData('lofi') },
    piano: { name: 'Piano', type: 'piano', color: '#ffd166', volume: -5, pan: -0.12, midiData: createEmptyMidiData('lofi') },
    pads: { name: 'Pads', type: 'pads', color: '#b785ff', volume: -7, pan: 0.12, midiData: createEmptyMidiData('lofi') },
    lead: { name: 'Lead', type: 'lead', color: '#ff9ecf', volume: -7, pan: 0.04, midiData: createEmptyMidiData('hiphop') },
    guitar: { name: 'Guitar', type: 'guitar', color: '#ffcf7d', volume: -7, pan: -0.16, midiData: createEmptyMidiData('lofi') },
    synth: { name: 'Synth', type: 'synth', color: '#b785ff', volume: -7, pan: 0.12, midiData: createEmptyMidiData('lofi') },
    strings: { name: 'Strings', type: 'strings', color: '#7fe7c4', volume: -6, pan: 0.08, midiData: createEmptyMidiData('cinematic') },
    ambient: { name: 'Ambient', type: 'ambient', color: '#62c8a7', volume: -11, pan: 0.14, midiData: createEmptyMidiData('cinematic') },
    vocals: { name: 'Vocals', type: 'vocals', color: '#ff9ecf', volume: -4, pan: 0, midiData: createEmptyMidiData('lofi') },
    fx: { name: 'FX', type: 'fx', color: '#45d483', volume: -10, pan: 0.2, midiData: createEmptyMidiData('lofi') },
    other: { name: 'Track', type: 'other', color: '#9aa3b2', volume: -6, pan: 0, midiData: createEmptyMidiData('lofi') }
  };

  const baseTemplate = trackMap[type] ?? trackMap.other!;

  return createTrack({
    ...baseTemplate,
    type,
    name: trackMap[type]?.name ?? (type.charAt(0).toUpperCase() + type.slice(1).replace('_', ' '))
  });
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
      style: 'lofi',
      sceneLabels: ['intro', 'verse', 'chorus', 'bridge', 'outro']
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
