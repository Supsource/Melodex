import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { tmpdir } from 'node:os';

import { app } from 'electron';
import JSZip from 'jszip';

import { applyTrackInstrumentSelection, defaultInstrumentForTrackType, isAudioInstrumentId } from '../common/audio';
import { defaultAuxBuses } from '../common/mixerSends';
import { ensureProjectArrangement } from '../common/project';
import { cleanupProjectTracks, getTrackClips, syncTrackClips } from '../common/tracks';
import { coreStyleFor } from '../musicEngine/generationVariation';
import { normalizeProjectVersion, isLegacyProject } from '../lib/normalizeProjectVersion';
import {
  PROJECT_VERSION,
  type Clip,
  type JsonValue,
  type MissingAssetRef,
  type MusicProject,
  type MusicStyle,
  type Section,
  type Track,
  type TrackEffectsConfig,
  type TrackMidiData,
  type TrackType,
  type ZipHistoryEntry
} from '../common/types';

export const HISTORY_FOLDER = 'history';
export const HISTORY_LIMIT = 10;
export const PROJECT_JSON = 'project.json';
export const LEGACY_MANIFEST = 'manifest.json';

export interface ProjectSaveOptions {
  /** When true (manual save), append a rotating snapshot under history/. */
  appendHistorySnapshot?: boolean;
}

/**
 * Replace a file only after its complete payload has reached a same-directory
 * temporary file. Keeping the temporary file beside the destination preserves
 * atomic rename semantics on the destination filesystem.
 */
export async function atomicReplaceFile(targetPath: string, data: Uint8Array): Promise<void> {
  await mkdir(dirname(targetPath), { recursive: true });
  const temporaryPath = join(
    dirname(targetPath),
    `.${basename(targetPath)}.${process.pid}.${randomUUID()}.tmp`
  );
  let handle: Awaited<ReturnType<typeof open>> | null = null;

  try {
    handle = await open(temporaryPath, 'wx', 0o600);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporaryPath, targetPath);
  } catch (error) {
    await handle?.close().catch(() => undefined);
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}

export interface MixerTrackState {
  id: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
}

export interface MixerStateFile {
  tracks: MixerTrackState[];
}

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

const INTERNAL_EXTRACT_KEY = '_melodexExtractRoot';
const MISSING_AUDIO_KEY = '_missingAudioAssets';

function createEmptyMidiData(template: TrackMidiData['template'] = 'lofi'): TrackMidiData {
  return {
    clips: [],
    template,
    noteDensity: 0.5,
    intensity: 0.5,
    registerHint: 'mid'
  };
}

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

function instrumentFromSerialized(value: Record<string, unknown>): Track['instrumentId'] | undefined {
  const raw = value.instrumentId ?? value.instrument;
  return isAudioInstrumentId(raw) ? raw : undefined;
}

function validateTrack(value: unknown, index: number): Track {
  if (!isPlainObject(value)) {
    throw new Error(`Track ${index + 1} is not a valid object.`);
  }

  const midiData = validateTrackMidiData(value.midiData);
  const clips = Array.isArray(value.clips) ? (value.clips as Track['clips']) : midiData.clips;

  const effectFromChain =
    Array.isArray(value.effectChain) && isPlainObject(value.effectChain[0])
      ? (value.effectChain[0] as TrackEffectsConfig)
      : undefined;

  const instrumentId = instrumentFromSerialized(value);
  const gmProgram =
    typeof value.gmProgram === 'number' && Number.isFinite(value.gmProgram)
      ? Math.max(0, Math.min(127, Math.round(value.gmProgram)))
      : undefined;

  return syncTrackClips({
    id: assertString(value.id, `tracks[${index}].id`),
    name: assertString(value.name, `tracks[${index}].name`),
    type: assertString(value.type, `tracks[${index}].type`) as TrackType,
    clips,
    ...(instrumentId ? { instrumentId } : {}),
    ...(gmProgram !== undefined ? { gmProgram } : {}),
    ...(typeof value.rendererId === 'string' && value.rendererId.length > 0
      ? { rendererId: value.rendererId }
      : {}),
    color: assertString(value.color, `tracks[${index}].color`),
    volume: clamp(assertNumber(value.volume, `tracks[${index}].volume`), -60, 12),
    pan: clamp(assertNumber(value.pan, `tracks[${index}].pan`), -1, 1),
    muted: assertBoolean(value.muted, `tracks[${index}].muted`),
    solo: assertBoolean(value.solo, `tracks[${index}].solo`),
    ...(typeof value.userCreated === 'boolean' ? { userCreated: value.userCreated } : {}),
    midiData,
    ...(effectFromChain ? { effects: effectFromChain } : isPlainObject(value.effects) ? { effects: value.effects as TrackEffectsConfig } : {}),
    ...(typeof value.stemPath === 'string' && value.stemPath.length > 0
      ? { stemPath: value.stemPath }
      : {}),
    ...(typeof value.source === 'string' && value.source.length > 0 ? { source: value.source } : {}),
    ...(Array.isArray(value.pluginChain) ? { pluginChain: value.pluginChain as NonNullable<Track['pluginChain']> } : {}),
    ...(Array.isArray(value.sends) ? { sends: value.sends as NonNullable<Track['sends']> } : {}),
    ...(Array.isArray(value.insertFx) ? { insertFx: value.insertFx as NonNullable<Track['insertFx']> } : {}),
    ...(typeof value.recordArmed === 'boolean' ? { recordArmed: value.recordArmed } : {})
  });
}

interface ProjectJsonShape {
  version: string;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  bpm: number;
  key: string;
  timeSignature: string;
  scale?: string;
  arrangement: Section[];
  trackOrder: string[];
  metadata: Record<string, JsonValue>;
  durationBars?: number;
  patterns?: MusicProject['patterns'];
}

function mixerFromProject(project: MusicProject): MixerStateFile {
  return {
    tracks: project.tracks.map((t) => ({
      id: t.id,
      volume: t.volume,
      pan: t.pan,
      muted: t.muted,
      solo: t.solo
    }))
  };
}

function applyMixerState(tracks: Track[], mixer: MixerStateFile | null): Track[] {
  if (!mixer?.tracks?.length) {
    return tracks;
  }
  const map = new Map(mixer.tracks.map((row) => [row.id, row]));
  return tracks.map((track) => {
    const row = map.get(track.id);
    if (!row) {
      return track;
    }
    return {
      ...track,
      volume: row.volume,
      pan: row.pan,
      muted: row.muted,
      solo: row.solo
    };
  });
}

function resolveAudioSourceOnDisk(project: MusicProject, source: string): string | null {
  if (!source) {
    return null;
  }
  const extractRoot = project.metadata[INTERNAL_EXTRACT_KEY];
  if (typeof extractRoot === 'string' && source.startsWith('audio/')) {
    const full = join(extractRoot, source);
    return existsSync(full) ? full : null;
  }

  const documentsPath = app.getPath('documents');
  const cwdPath = process.cwd();
  const pathsToTry = [
    source,
    join(cwdPath, source),
    join(documentsPath, 'Melodex', source)
  ];

  for (const candidate of pathsToTry) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function copyAudioIntoZip(zip: JSZip, logicalPath: string, absolutePath: string): Promise<void> {
  const buf = await readFile(absolutePath);
  zip.file(logicalPath.replace(/^\/+/, ''), buf);
}

async function packageTrackAudio(
  zip: JSZip,
  project: MusicProject,
  track: Track,
  previousZip: JSZip | null
): Promise<Track> {
  let nextTrack = track;

  // Package track-level stem source (remix / legacy audio tracks)
  if (track.source) {
    let logicalPath = track.source.replace(/^\/+/, '');
    let absolute = resolveAudioSourceOnDisk(project, track.source);

    if (!absolute && previousZip?.file(logicalPath)) {
      const prev = previousZip.file(logicalPath)!;
      const buf = Buffer.from(await prev.async('arraybuffer'));
      zip.file(logicalPath, buf);
    } else if (absolute) {
      if (track.source.startsWith('audio/')) {
        logicalPath = track.source.replace(/^\/+/, '');
        await copyAudioIntoZip(zip, logicalPath, absolute);
        nextTrack = { ...nextTrack, source: logicalPath };
      } else {
        const ext = extname(absolute) || '.wav';
        const assetName = `${randomUUID()}${ext}`;
        logicalPath = join('audio', assetName).replace(/\\/g, '/');
        await copyAudioIntoZip(zip, logicalPath, absolute);
        nextTrack = { ...nextTrack, source: logicalPath };
      }
    }
  }

  // Package per-clip audio sources (one-shots / loops on the timeline)
  const clips = getTrackClips(nextTrack);
  if (clips.some((c) => c.kind === 'audio' && c.audioSource)) {
    const packagedClips: Clip[] = [];
    for (const clip of clips) {
      if (clip.kind !== 'audio' || !clip.audioSource) {
        packagedClips.push(clip);
        continue;
      }

      let logicalPath = clip.audioSource.replace(/^\/+/, '');
      const absolute = resolveAudioSourceOnDisk(project, clip.audioSource);

      if (!absolute && previousZip?.file(logicalPath)) {
        const prev = previousZip.file(logicalPath)!;
        const buf = Buffer.from(await prev.async('arraybuffer'));
        zip.file(logicalPath, buf);
        packagedClips.push({ ...clip, audioSource: logicalPath });
        continue;
      }

      if (!absolute) {
        packagedClips.push(clip);
        continue;
      }

      if (clip.audioSource.startsWith('audio/')) {
        logicalPath = clip.audioSource.replace(/^\/+/, '');
        await copyAudioIntoZip(zip, logicalPath, absolute);
        packagedClips.push({ ...clip, audioSource: logicalPath });
      } else {
        const ext = extname(absolute) || '.wav';
        const assetName = `${randomUUID()}${ext}`;
        logicalPath = join('audio', assetName).replace(/\\/g, '/');
        await copyAudioIntoZip(zip, logicalPath, absolute);
        packagedClips.push({ ...clip, audioSource: logicalPath });
      }
    }

    nextTrack = {
      ...nextTrack,
      clips: packagedClips,
      midiData: {
        ...(nextTrack.midiData ?? createEmptyMidiData()),
        clips: packagedClips
      }
    };
  }

  return nextTrack;
}

function serializeTrackForZip(track: Track): { json: Record<string, unknown>; midiWrites: Array<{ path: string; notes: Clip['notes'] }> } {
  const clips = getTrackClips(track);
  const midiWrites: Array<{ path: string; notes: Clip['notes'] }> = [];

  const clipsStripped = clips.map((clip) => {
    midiWrites.push({ path: `midi/${clip.id}.json`, notes: clip.notes ?? [] });
    return {
      ...clip,
      notes: []
    };
  });

  const midiData = track.midiData
    ? {
        ...track.midiData,
        clips: clipsStripped
      }
    : undefined;

  const payload: Record<string, unknown> = {
    id: track.id,
    name: track.name,
    type: track.type,
    role: track.role,
    continuityTier: track.continuityTier,
    activation: track.activation,
    activationProfile: track.activationProfile,
    clips: clipsStripped,
    gmProgram: track.gmProgram,
    ...(track.rendererId ? { rendererId: track.rendererId } : {}),
    color: track.color,
    volume: track.volume,
    pan: track.pan,
    muted: track.muted,
    solo: track.solo,
    userCreated: track.userCreated,
    midiData,
    stemPath: track.stemPath,
    source: track.source,
    isPrimaryMelody: track.isPrimaryMelody,
    isSecondaryMelody: track.isSecondaryMelody,
    instrument: track.instrumentId,
    effectChain: track.effects ? [track.effects] : [],
    pluginChain: track.pluginChain ?? [],
    sends: track.sends ?? [],
    insertFx: track.insertFx ?? [],
    recordArmed: Boolean(track.recordArmed)
  };

  return { json: payload, midiWrites };
}

function buildProjectJson(project: MusicProject): ProjectJsonShape {
  const normalized = ensureProjectArrangement(project);
  const scale =
    typeof normalized.metadata.scale === 'string'
      ? normalized.metadata.scale
      : typeof normalized.metadata.scaleName === 'string'
        ? normalized.metadata.scaleName
        : undefined;

  return {
    version: PROJECT_VERSION,
    id: normalized.id,
    name: normalized.name,
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    bpm: normalized.bpm,
    key: normalized.key,
    timeSignature: normalized.timeSignature,
    ...(scale ? { scale } : {}),
    arrangement: normalized.arrangement,
    trackOrder: normalized.tracks.map((t) => t.id),
    metadata: normalized.metadata,
    ...(typeof normalized.durationBars === 'number' ? { durationBars: normalized.durationBars } : {}),
    ...(normalized.patterns?.length ? { patterns: normalized.patterns } : {}),
    ...(normalized.auxBuses?.length ? { auxBuses: normalized.auxBuses } : {}),
    ...(normalized.automationLanes?.length ? { automationLanes: normalized.automationLanes } : {}),
    ...(normalized.sidechain ? { sidechain: normalized.sidechain } : {})
  };
}

function normalizeProject(project: MusicProject): MusicProject {
  const meta = isPlainObject(project.metadata) ? { ...project.metadata } : {};
  delete meta[INTERNAL_EXTRACT_KEY];
  delete meta[MISSING_AUDIO_KEY];

  return cleanupProjectTracks(ensureProjectArrangement({
    version: PROJECT_VERSION,
    id: project.id,
    name: project.name.trim() || 'Untitled Project',
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    bpm: clamp(project.bpm, 40, 240),
    key: project.key.trim() || DEFAULT_KEY,
    timeSignature: project.timeSignature.trim() || DEFAULT_TIME_SIGNATURE,
    arrangement: project.arrangement ?? [],
    tracks: project.tracks.map((track, index) => validateTrack(track, index)),
    metadata: meta,
    ...(typeof project.durationBars === 'number' ? { durationBars: Math.max(8, Math.round(project.durationBars)) } : {}),
    ...(project.filePath ? { filePath: project.filePath } : {}),
    ...(Array.isArray(project.patterns) ? { patterns: project.patterns } : {}),
    ...(Array.isArray(project.auxBuses) ? { auxBuses: project.auxBuses } : {}),
    ...(Array.isArray(project.automationLanes) ? { automationLanes: project.automationLanes } : {}),
    ...(project.sidechain ? { sidechain: project.sidechain } : {})
  }));
}

function hydrateCoreProject(
  manifest: Record<string, unknown>,
  tracks: Track[],
  filePath?: string,
  extraMeta?: Record<string, JsonValue>
): MusicProject {
  const preservedExtract = extraMeta?.[INTERNAL_EXTRACT_KEY];
  const preservedMissing = extraMeta?.[MISSING_AUDIO_KEY];

  const hydrated = normalizeProject({
    version: PROJECT_VERSION,
    id: assertString(manifest.id, 'id'),
    name: assertString(manifest.name, 'name'),
    createdAt: assertString(manifest.createdAt, 'createdAt'),
    updatedAt: assertString(manifest.updatedAt, 'updatedAt'),
    bpm: assertNumber(manifest.bpm, 'bpm'),
    key: assertString(manifest.key, 'key'),
    timeSignature: assertString(manifest.timeSignature, 'timeSignature'),
    arrangement: Array.isArray(manifest.arrangement) ? manifest.arrangement as Section[] : [],
    tracks,
    metadata: {
      ...(isPlainObject(manifest.metadata) ? (manifest.metadata as MusicProject['metadata']) : {}),
      ...(extraMeta ?? {})
    },
    ...(typeof manifest.durationBars === 'number' ? { durationBars: manifest.durationBars } : {}),
    ...(filePath ? { filePath } : {})
  });
  if (Array.isArray(manifest.patterns)) {
    hydrated.patterns = manifest.patterns as NonNullable<MusicProject['patterns']>;
  }
  if (Array.isArray(manifest.auxBuses)) {
    hydrated.auxBuses = manifest.auxBuses as NonNullable<MusicProject['auxBuses']>;
  }
  if (Array.isArray(manifest.automationLanes)) {
    hydrated.automationLanes = manifest.automationLanes as NonNullable<MusicProject['automationLanes']>;
  }
  if (manifest.sidechain && typeof manifest.sidechain === 'object') {
    const route = manifest.sidechain as NonNullable<MusicProject['sidechain']>;
    hydrated.sidechain = route;
  }

  if (preservedExtract !== undefined) {
    hydrated.metadata[INTERNAL_EXTRACT_KEY] = preservedExtract;
  }

  if (preservedMissing !== undefined) {
    hydrated.metadata[MISSING_AUDIO_KEY] = preservedMissing;
  }

  return hydrated;
}

async function loadMidiNotesForTrack(zip: JSZip, track: Track): Promise<Track> {
  const clips = getTrackClips(track);
  const hydrated: Clip[] = [];

  for (const clip of clips) {
    const midiFile = zip.file(`midi/${clip.id}.json`);
    let notes = clip.notes ?? [];

    if (midiFile) {
      try {
        const raw = JSON.parse(await midiFile.async('string')) as unknown;
        if (isPlainObject(raw) && Array.isArray(raw.notes)) {
          notes = raw.notes as Clip['notes'];
        }
      } catch {
        /* keep embedded notes */
      }
    }

    hydrated.push({
      ...clip,
      notes
    });
  }

  return syncTrackClips({
    ...track,
    clips: hydrated,
    midiData: {
      ...(track.midiData ?? createEmptyMidiData()),
      clips: hydrated
    }
  });
}

async function extractAudioFolder(zip: JSZip, destRoot: string): Promise<void> {
  const audioFolder = zip.folder('audio');
  if (!audioFolder) {
    return;
  }

  await mkdir(join(destRoot, 'audio'), { recursive: true });

  const entries = Object.keys(zip.files).filter((name) => name.startsWith('audio/') && !zip.files[name]!.dir);

  for (const name of entries) {
    const entry = zip.file(name);
    if (!entry) {
      continue;
    }
    const buf = Buffer.from(await entry.async('arraybuffer'));
    const target = join(destRoot, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, buf);
  }
}

function collectMissingAudio(tracks: Track[], extractRoot: string): MissingAssetRef[] {
  const missing: MissingAssetRef[] = [];

  for (const track of tracks) {
    if (track.source && track.source.startsWith('audio/')) {
      const absolute = join(extractRoot, track.source);
      if (!existsSync(absolute)) {
        missing.push({
          clipId: track.id,
          originalName: basename(track.source)
        });
      }
    }

    for (const clip of getTrackClips(track)) {
      if (clip.kind !== 'audio' || !clip.audioSource || !clip.audioSource.startsWith('audio/')) {
        continue;
      }
      const absolute = join(extractRoot, clip.audioSource);
      if (!existsSync(absolute)) {
        missing.push({
          clipId: clip.id,
          originalName: basename(clip.audioSource)
        });
      }
    }
  }

  return missing;
}

function resolveSourcesAfterExtract(project: MusicProject, extractRoot: string): MusicProject {
  const tracks = project.tracks.map((track) => {
    let next = track;

    if (track.source && track.source.startsWith('audio/')) {
      const absolute = join(extractRoot, track.source);
      next = {
        ...next,
        source: existsSync(absolute) ? absolute : track.source
      };
    }

    const clips = getTrackClips(next);
    if (clips.some((c) => c.kind === 'audio' && c.audioSource)) {
      const resolvedClips = clips.map((clip) => {
        if (clip.kind !== 'audio' || !clip.audioSource || !clip.audioSource.startsWith('audio/')) {
          return clip;
        }
        const absolute = join(extractRoot, clip.audioSource);
        return {
          ...clip,
          audioSource: existsSync(absolute) ? absolute : clip.audioSource
        };
      });
      next = {
        ...next,
        clips: resolvedClips,
        midiData: {
          ...(next.midiData ?? createEmptyMidiData()),
          clips: resolvedClips
        }
      };
    }

    return next;
  });

  return {
    ...project,
    tracks
  };
}

interface LegacyManifestShape {
  tracks: unknown[];
  [key: string]: unknown;
}

async function readExistingHistory(zip: JSZip): Promise<Array<{ name: string; data: string }>> {
  const entries = Object.keys(zip.files).filter(
    (name) => name.startsWith(`${HISTORY_FOLDER}/`) && name.endsWith('.json') && !zip.files[name]!.dir
  );

  const rows: Array<{ name: string; data: string }> = [];

  for (const name of entries.sort()) {
    const file = zip.file(name);
    if (!file) {
      continue;
    }
    rows.push({
      name,
      data: await file.async('string')
    });
  }

  return rows;
}

/** Merge prior history files from disk with a new snapshot; keep newest HISTORY_LIMIT entries. */
async function attachRotatingHistory(
  zip: JSZip,
  existingRows: Array<{ name: string; data: string }>,
  snapshotPayload: string
): Promise<void> {
  const historyFileName = `${HISTORY_FOLDER}/${Date.now()}.json`;

  const combined = [
    ...existingRows,
    { name: historyFileName, data: snapshotPayload }
  ];

  const sorted = combined.sort((a, b) => {
    const ta = historyTimestampFromFilename(a.name);
    const tb = historyTimestampFromFilename(b.name);
    if (ta !== null && tb !== null && ta !== tb) {
      return ta - tb;
    }
    return a.name.localeCompare(b.name);
  });
  const kept = sorted.slice(-HISTORY_LIMIT);

  for (const row of kept) {
    zip.file(row.name, row.data);
  }
}

function historyTimestampFromFilename(pathName: string): number | null {
  const base = basename(pathName, '.json');
  const n = Number(base);
  return Number.isFinite(n) ? n : null;
}

export function autosavePathForProject(projectPath: string): string {
  return `${projectPath}~`;
}

export async function writeAutosaveCopy(project: MusicProject, projectPath: string): Promise<void> {
  await saveProject(project, projectPath, { appendHistorySnapshot: false }, autosavePathForProject(projectPath));
}

export async function listZipHistory(projectPath: string): Promise<ZipHistoryEntry[]> {
  const archive = await readFile(projectPath);
  const zip = await JSZip.loadAsync(archive);

  const entries = Object.keys(zip.files).filter(
    (name) => name.startsWith(`${HISTORY_FOLDER}/`) && name.endsWith('.json') && !zip.files[name]!.dir
  );

  const rows: ZipHistoryEntry[] = [];

  for (const name of entries.sort()) {
    const base = basename(name, '.json');
    const ms = historyTimestampFromFilename(name);
    rows.push({
      fileName: name,
      timestamp: ms !== null ? new Date(ms).toISOString() : base,
      label:
        ms !== null
          ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
          : humanizeHistoryLabel(base)
    });
  }

  return rows.sort((a, b) => {
    const ta = historyTimestampFromFilename(a.fileName);
    const tb = historyTimestampFromFilename(b.fileName);
    if (ta !== null && tb !== null) {
      return ta - tb;
    }
    return a.fileName.localeCompare(b.fileName);
  });
}

function humanizeHistoryLabel(isoLike: string): string {
  const d = new Date(isoLike);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  return isoLike;
}

export async function readHistorySnapshot(projectPath: string, historyFileName: string): Promise<MusicProject> {
  const archive = await readFile(projectPath);
  const zip = await JSZip.loadAsync(archive);
  const file = zip.file(historyFileName);

  if (!file) {
    throw new Error(`History entry missing: ${historyFileName}`);
  }

  const parsed = JSON.parse(await file.async('string')) as { project?: unknown };

  if (!isPlainObject(parsed.project)) {
    throw new Error('Invalid history snapshot payload.');
  }

  const inner = parsed.project as Record<string, unknown>;
  const tracksRaw = inner.tracks;

  if (!Array.isArray(tracksRaw)) {
    throw new Error('History snapshot missing tracks.');
  }

  const extractRoot = await mkdtemp(join(tmpdir(), 'melodex-hist-'));
  await extractAudioFolder(zip, extractRoot);

  const tracks = tracksRaw.map((t, i) => validateTrack(t, i));

  const hydrated = hydrateCoreProject(inner, tracks, projectPath, {
    [INTERNAL_EXTRACT_KEY]: extractRoot
  });

  return resolveSourcesAfterExtract(hydrated, extractRoot);
}

function historySnapshotPayload(project: MusicProject): string {
  const normalized = normalizeProject(structuredClone(project));
  return JSON.stringify(
    {
      savedAt: new Date().toISOString(),
      project: normalized
    },
    null,
    2
  );
}

export async function relinkAudioAsset(
  projectPath: string,
  clipOrTrackId: string,
  newSourceAbsolutePath: string
): Promise<MusicProject> {
  const archive = await readFile(projectPath);
  const zip = await JSZip.loadAsync(archive);

  const trackIds = await resolveTrackOrder(zip);
  let targetTrackId = clipOrTrackId;

  if (!trackIds.includes(targetTrackId)) {
    let foundTrackId: string | undefined;

    for (const tid of trackIds) {
      const tf = zip.file(`tracks/${tid}.json`);
      if (!tf) {
        continue;
      }

      const parsed = JSON.parse(await tf.async('string')) as Record<string, unknown>;
      const clips = Array.isArray(parsed.clips) ? (parsed.clips as Array<{ id?: string }>) : [];

      if (clips.some((c) => c.id === clipOrTrackId)) {
        foundTrackId = tid;
        break;
      }
    }

    if (!foundTrackId) {
      throw new Error('Could not find track or clip to relink.');
    }

    targetTrackId = foundTrackId;
  }

  const ext = extname(newSourceAbsolutePath) || '.wav';
  const logicalPath = join('audio', `${randomUUID()}${ext}`).replace(/\\/g, '/');
  zip.file(logicalPath, await readFile(newSourceAbsolutePath));

  const trackFile = zip.file(`tracks/${targetTrackId}.json`);

  if (!trackFile) {
    throw new Error(`Missing tracks/${targetTrackId}.json`);
  }

  const trackJson = JSON.parse(await trackFile.async('string')) as Record<string, unknown>;
  trackJson.source = logicalPath;
  zip.file(`tracks/${targetTrackId}.json`, JSON.stringify(trackJson, null, 2));

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  await writeFile(projectPath, buffer);

  return loadProject(projectPath);
}

async function resolveTrackOrder(zip: JSZip): Promise<string[]> {
  const modern = zip.file(PROJECT_JSON);
  if (modern) {
    const data = JSON.parse(await modern.async('string')) as ProjectJsonShape;
    return Array.isArray(data.trackOrder) ? data.trackOrder : [];
  }

  const legacy = zip.file(LEGACY_MANIFEST);
  if (!legacy) {
    throw new Error('Invalid project archive: missing project manifest.');
  }

  const data = JSON.parse(await legacy.async('string')) as LegacyManifestShape;
  if (!Array.isArray(data.tracks)) {
    return [];
  }

  return data.tracks.map((t, i) => {
    if (isPlainObject(t) && typeof t.id === 'string') {
      return t.id;
    }
    throw new Error(`Legacy manifest track ${i + 1} is missing id.`);
  });
}

export async function saveProject(
  project: MusicProject,
  filePath?: string,
  options?: ProjectSaveOptions,
  explicitPath?: string
): Promise<string> {
  const targetPath = explicitPath ?? filePath ?? project.filePath;

  if (!targetPath) {
    throw new Error('A file path is required to save this project.');
  }

  const preservedExtract =
    typeof project.metadata[INTERNAL_EXTRACT_KEY] === 'string'
      ? (project.metadata[INTERNAL_EXTRACT_KEY] as string)
      : undefined;

  const normalizedProject = normalizeProject({
    ...project,
    updatedAt: new Date().toISOString(),
    filePath: targetPath
  });

  if (preservedExtract) {
    normalizedProject.metadata[INTERNAL_EXTRACT_KEY] = preservedExtract;
  }

  let previousZip: JSZip | null = null;
  let existingHistory: Array<{ name: string; data: string }> = [];

  if (existsSync(targetPath)) {
    try {
      const prevBuf = await readFile(targetPath);
      previousZip = await JSZip.loadAsync(prevBuf);
      existingHistory = await readExistingHistory(previousZip);
    } catch {
      previousZip = null;
    }
  }

  const zip = new JSZip();
  zip.folder('tracks');
  zip.folder('midi');
  zip.folder('audio');
  zip.folder('state');
  zip.folder(HISTORY_FOLDER);

  const projectDoc = buildProjectJson(normalizedProject);
  zip.file(PROJECT_JSON, JSON.stringify(projectDoc, null, 2));

  zip.file('state/mixer.json', JSON.stringify(mixerFromProject(normalizedProject), null, 2));

  const packagedTracks: Track[] = [];

  for (const track of normalizedProject.tracks) {
    let nextTrack = await packageTrackAudio(zip, normalizedProject, track, previousZip);
    const { json, midiWrites } = serializeTrackForZip(nextTrack);

    for (const mw of midiWrites) {
      zip.file(mw.path, JSON.stringify({ notes: mw.notes }, null, 2));
    }

    zip.file(`tracks/${track.id}.json`, JSON.stringify(json, null, 2));
    packagedTracks.push(nextTrack);
  }

  const snapshotProject: MusicProject = {
    ...normalizedProject,
    tracks: packagedTracks
  };

  if (options?.appendHistorySnapshot) {
    const snap = historySnapshotPayload(snapshotProject);
    await attachRotatingHistory(zip, existingHistory, snap);
  } else {
    for (const row of existingHistory) {
      zip.file(row.name, row.data);
    }
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  await atomicReplaceFile(targetPath, buffer);

  return targetPath;
}

export async function loadProject(filePath: string): Promise<MusicProject> {
  const archive = await readFile(filePath);
  const zip = await JSZip.loadAsync(archive);

  const modernFile = zip.file(PROJECT_JSON);
  const legacyFile = zip.file(LEGACY_MANIFEST);

  if (!modernFile && !legacyFile) {
    throw new Error('Invalid .musicproj archive: missing project.json or manifest.json.');
  }

  let coreRaw: unknown;

  try {
    coreRaw = JSON.parse(await (modernFile ?? legacyFile)!.async('string')) as unknown;
  } catch {
    throw new Error('Invalid .musicproj archive: manifest is not valid JSON.');
  }

  if (!isPlainObject(coreRaw)) {
    throw new Error('Invalid project core payload.');
  }

  const version = assertString(coreRaw.version, 'version');

  if (version !== PROJECT_VERSION && !isLegacyProject({ version } as MusicProject)) {
    throw new Error(`Unsupported project version "${version}". Expected "${PROJECT_VERSION}".`);
  }

  const project = coreRaw as unknown as MusicProject;
  normalizeProjectVersion(project);

  const extractRoot = await mkdtemp(join(tmpdir(), 'melodex-proj-'));
  await extractAudioFolder(zip, extractRoot);

  let mixer: MixerStateFile | null = null;
  const mixerFile = zip.file('state/mixer.json');
  if (mixerFile) {
    try {
      mixer = JSON.parse(await mixerFile.async('string')) as MixerStateFile;
    } catch {
      mixer = null;
    }
  }

  let tracks: Track[] = [];

  if (modernFile && Array.isArray(coreRaw.trackOrder)) {
    const order = coreRaw.trackOrder as string[];

    tracks = await Promise.all(
      order.map(async (trackId, index) => {
        const trackFile = zip.file(`tracks/${trackId}.json`);

        if (!trackFile) {
          throw new Error(`Project archive is missing tracks/${trackId}.json.`);
        }

        let serializedTrack: unknown;

        try {
          serializedTrack = JSON.parse(await trackFile.async('string')) as unknown;
        } catch {
          throw new Error(`Track file tracks/${trackId}.json is not valid JSON.`);
        }

        let hydratedTrack = validateTrack(serializedTrack, index);

        if (hydratedTrack.id !== trackId) {
          throw new Error(`Track file tracks/${trackId}.json does not match project.json order.`);
        }

        hydratedTrack = await loadMidiNotesForTrack(zip, hydratedTrack);
        return hydratedTrack;
      })
    );
  } else if (legacyFile && Array.isArray(coreRaw.tracks)) {
    tracks = await Promise.all(
      (coreRaw.tracks as unknown[]).map(async (t, index) => {
        const base = validateTrack(t, index);
        const trackFile = zip.file(`tracks/${base.id}.json`);

        if (trackFile) {
          let serializedTrack: unknown;

          try {
            serializedTrack = JSON.parse(await trackFile.async('string')) as unknown;
          } catch {
            throw new Error(`Track file tracks/${base.id}.json is not valid JSON.`);
          }

          let hydratedTrack = validateTrack(serializedTrack, index);

          if (hydratedTrack.id !== base.id) {
            throw new Error(`Track file tracks/${base.id}.json does not match the manifest.`);
          }

          hydratedTrack = await loadMidiNotesForTrack(zip, hydratedTrack);
          return hydratedTrack;
        }

        return loadMidiNotesForTrack(zip, base);
      })
    );
  } else {
    throw new Error('Project archive is missing track manifest data.');
  }

  tracks = applyMixerState(tracks, mixer);

  const missing = collectMissingAudio(tracks, extractRoot);

  let hydrated = hydrateCoreProject(coreRaw, tracks, filePath, {
    [INTERNAL_EXTRACT_KEY]: extractRoot,
    ...(missing.length > 0 ? { [MISSING_AUDIO_KEY]: missing as unknown as JsonValue } : {})
  });

  hydrated = resolveSourcesAfterExtract(hydrated, extractRoot);

  return hydrated;
}

function createTrack(template: TrackTemplate): Track {
  const base = syncTrackClips({
    id: randomUUID(),
    name: template.name,
    type: template.type,
    clips: structuredClone(template.midiData.clips),
    instrumentId: defaultInstrumentForTrackType(template.type),
    color: template.color,
    volume: template.volume,
    pan: template.pan,
    muted: false,
    solo: false,
    userCreated: false,
    midiData: structuredClone(template.midiData)
  });

  return applyTrackInstrumentSelection(base, defaultInstrumentForTrackType(template.type));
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
  key = DEFAULT_KEY,
  timeSignature = DEFAULT_TIME_SIGNATURE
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
    timeSignature,
    arrangement: [
      { id: 'section-1-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'section-2-verse', type: 'verse', startBar: 5, length: 8 },
      { id: 'section-3-chorus', type: 'chorus', startBar: 13, length: 8 },
      { id: 'section-4-outro', type: 'outro', startBar: 21, length: 4 }
    ],
    tracks: [],
    metadata: {
      template: 'default',
      style: 'lofi',
      sceneLabels: ['intro', 'verse', 'chorus', 'bridge', 'outro']
    },
    durationBars: DEFAULT_DURATION_BARS,
    auxBuses: defaultAuxBuses()
  });
}

export function ensureMusicprojPath(filePath: string): string {
  const trimmed = filePath.trim();
  if (trimmed.toLowerCase().endsWith('.musicproj')) {
    return trimmed;
  }
  return `${trimmed}.musicproj`;
}

export function musicprojStem(filePath: string): string {
  const base = basename(ensureMusicprojPath(filePath));
  const lower = base.toLowerCase();
  if (!lower.endsWith('.musicproj')) {
    return base.trim();
  }
  return base.slice(0, -'.musicproj'.length).trim();
}

export async function createAndSaveNewProject(
  filePath: string,
  options?: {
    bpm?: number;
    key?: string;
    timeSignature?: string;
  }
): Promise<MusicProject> {
  const targetPath = ensureMusicprojPath(filePath);
  const name = musicprojStem(targetPath);
  if (!name) {
    throw new Error('Project name cannot be empty.');
  }
  const created = await createNewProject(
    name,
    options?.bpm,
    options?.key,
    options?.timeSignature
  );
  const withPath: MusicProject = { ...created, name, filePath: targetPath };
  await saveProject(withPath, targetPath, { appendHistorySnapshot: false });
  return loadProject(targetPath);
}

export async function exportStems(_project: MusicProject): Promise<void> {
  return Promise.resolve();
}
