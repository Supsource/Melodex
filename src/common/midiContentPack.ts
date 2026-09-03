import type { MidiNoteEvent } from './types';

export const MIDI_CORE_PACK_ID = 'midi-core';

export const MIDI_LIBRARY_CATEGORIES = [
  'Drums',
  'Bass',
  'Chords',
  'Melodies',
  'Arpeggios',
  'Piano',
  'Guitar',
  'Synth',
  'Strings',
  'Brass',
  'Woodwinds',
  'World',
  'Other'
] as const;

export type MidiLibraryCategory = (typeof MIDI_LIBRARY_CATEGORIES)[number];
export type MidiClipProvenance = 'melodex-generated' | 'melodex-authored';

export interface MidiContentClipMeta {
  id: string;
  name: string;
  category: MidiLibraryCategory;
  tags: string[];
  bpm: number;
  timeSignature: string;
  bars: number;
  path: string;
  provenance: MidiClipProvenance;
  instrumentId?: string;
  key?: string;
  subCategory?: string;
  genre?: string;
  mood?: string;
  energy?: number;
  humanized?: boolean;
  sourceFamily?: string;
  musicalRole?: string;
}

export interface MidiContentManifest {
  schemaVersion: 1;
  packId: typeof MIDI_CORE_PACK_ID;
  packVersion: number;
  clipCount: number;
  downloadUrl?: string;
  sha256: string;
  byteSize: number;
  createdAt: string;
  changelog: string;
  clips: MidiContentClipMeta[];
}

export interface MidiContentPackLatest {
  packId: string;
  packVersion: number;
  clipCount: number;
  changelog: string;
  manifestUrl: string;
  packUrl: string;
  sha256: string;
  byteSize: number;
  title: string;
}

export interface MidiContentInstallStatus {
  installed: boolean;
  packId: typeof MIDI_CORE_PACK_ID;
  packVersion: number | null;
  clipCount: number;
  sha256: string | null;
  installedAt: string | null;
}

export interface MidiContentDownloadProgress {
  packId: string;
  receivedBytes: number;
  totalBytes: number;
  phase: 'download' | 'verify' | 'install' | 'done' | 'error';
  message: string;
}

export interface MidiLibraryClipDetail {
  clip: MidiContentClipMeta;
  notes: MidiNoteEvent[];
}

export interface MidiContentCurrentRecord {
  packVersion: number;
  installedAt: string;
  sha256: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCategory(value: unknown): value is MidiLibraryCategory {
  return typeof value === 'string' && (MIDI_LIBRARY_CATEGORIES as readonly string[]).includes(value);
}

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid MIDI content field: ${label}`);
  }
  return value;
}

function assertNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid MIDI content field: ${label}`);
  }
  return value;
}

export function parseMidiContentClipMeta(value: unknown, index: number): MidiContentClipMeta {
  if (!isPlainObject(value)) {
    throw new Error(`Clip ${index} is not an object.`);
  }
  const category = value.category;
  if (!isCategory(category)) {
    throw new Error(`Clip ${index} has an invalid category.`);
  }
  const tags = Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === 'string') : [];
  const path = assertString(value.path, `clips[${index}].path`);
  if (path.includes('..') || path.startsWith('/') || path.includes('\\')) {
    throw new Error(`Clip ${index} has an unsafe path.`);
  }

  const instrumentId = typeof value.instrumentId === 'string' && value.instrumentId.length > 0 ? value.instrumentId : undefined;
  const key = typeof value.key === 'string' && value.key.length > 0 ? value.key : undefined;

  return {
    id: assertString(value.id, `clips[${index}].id`),
    name: assertString(value.name, `clips[${index}].name`),
    category,
    tags,
    bpm: assertNumber(value.bpm, `clips[${index}].bpm`),
    timeSignature: assertString(value.timeSignature, `clips[${index}].timeSignature`),
    bars: Math.max(1, Math.round(assertNumber(value.bars, `clips[${index}].bars`))),
    path,
    provenance: value.provenance === 'melodex-authored' ? 'melodex-authored' : 'melodex-generated',
    ...(instrumentId ? { instrumentId } : {}),
    ...(key ? { key } : {}),
    ...(typeof value.subCategory === 'string' ? { subCategory: value.subCategory } : {}),
    ...(typeof value.genre === 'string' ? { genre: value.genre } : {}),
    ...(typeof value.mood === 'string' ? { mood: value.mood } : {}),
    ...(typeof value.energy === 'number' ? { energy: value.energy } : {}),
    ...(typeof value.humanized === 'boolean' ? { humanized: value.humanized } : {}),
    ...(typeof value.sourceFamily === 'string' ? { sourceFamily: value.sourceFamily } : {}),
    ...(typeof value.musicalRole === 'string' ? { musicalRole: value.musicalRole } : {})
  };
}

export function parseMidiContentManifest(value: unknown): MidiContentManifest {
  if (!isPlainObject(value)) {
    throw new Error('MIDI content manifest is not an object.');
  }
  if (value.schemaVersion !== 1) {
    throw new Error(`Unsupported MIDI content schemaVersion: ${String(value.schemaVersion)}`);
  }
  if (value.packId !== MIDI_CORE_PACK_ID) {
    throw new Error(`Unexpected packId: ${String(value.packId)}`);
  }

  const clipsRaw = value.clips;
  if (!Array.isArray(clipsRaw)) {
    throw new Error('MIDI content manifest clips must be an array.');
  }
  const clips = clipsRaw.map((clip, index) => parseMidiContentClipMeta(clip, index));
  const ids = new Set<string>();
  for (const clip of clips) {
    if (ids.has(clip.id)) {
      throw new Error(`Duplicate MIDI content clip id: ${clip.id}`);
    }
    ids.add(clip.id);
  }

  const clipCount = Math.round(assertNumber(value.clipCount, 'clipCount'));
  if (clipCount !== clips.length) {
    throw new Error(`clipCount ${clipCount} does not match clips.length ${clips.length}`);
  }

  return {
    schemaVersion: 1,
    packId: MIDI_CORE_PACK_ID,
    packVersion: Math.round(assertNumber(value.packVersion, 'packVersion')),
    clipCount,
    ...(typeof value.downloadUrl === 'string' ? { downloadUrl: value.downloadUrl } : {}),
    sha256: assertString(value.sha256, 'sha256').toLowerCase(),
    byteSize: Math.max(0, Math.round(assertNumber(value.byteSize, 'byteSize'))),
    createdAt: assertString(value.createdAt, 'createdAt'),
    changelog: typeof value.changelog === 'string' ? value.changelog : '',
    clips
  };
}

export function searchMidiContentClips(
  clips: readonly MidiContentClipMeta[],
  query: string,
  category?: string | null
): MidiContentClipMeta[] {
  const filtered =
    category && category !== 'ALL'
      ? clips.filter((clip) => clip.category.toLowerCase() === category.toLowerCase())
      : [...clips];
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return filtered;
  }
  return filtered.filter((clip) => {
    const haystack = [
      clip.name,
      clip.category,
      clip.id,
      clip.key,
      clip.genre,
      clip.mood,
      clip.subCategory,
      clip.sourceFamily,
      clip.musicalRole,
      ...(clip.tags ?? [])
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
}
