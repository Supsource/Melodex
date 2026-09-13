import { isDrumLibraryCategory, trackTypeForMidiLibraryCategory } from './libraryMidiInsert';
import { getPrimaryClipsUnmerged } from './project';
import type { MidiNoteEvent, MusicProject, TrackType } from './types';

export const MAX_MUSICAL_ATTACHMENTS = 4;

export const MELODEX_MUSICAL_MIME = 'application/x-melodex-musical+json';

export type MusicalObjectKind = 'midi_clip';

export type MusicalDragPayload =
  | {
      version: 1;
      kind: 'midi_clip';
      source: 'library';
      id: string;
      name: string;
      metadata?: {
        bars?: number;
        noteCount?: number;
        trackType?: string;
        libraryCategory?: string;
      };
    }
  | {
      version: 1;
      kind: 'midi_clip';
      source: 'timeline';
      id: string;
      trackId: string;
      name: string;
      metadata?: {
        bars?: number;
        noteCount?: number;
        trackName?: string;
        trackType?: string;
      };
    };

export type MusicalPromptAttachment =
  | {
      kind: 'midi_clip';
      source: 'library';
      id: string;
      name: string;
    }
  | {
      kind: 'midi_clip';
      source: 'timeline';
      id: string;
      trackId: string;
      name: string;
    };

export type ResolvedMusicalAttachment = MusicalPromptAttachment & {
  bars: number;
  notes: MidiNoteEvent[];
};

export interface TrackCompatibilityResult {
  compatible: boolean;
  reason?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function parseMetadata(raw: unknown): Record<string, string | number> | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const metadata: Record<string, string | number> = {};
  const bars = asFiniteNumber(raw.bars);
  if (bars !== undefined) metadata.bars = bars;
  const noteCount = asFiniteNumber(raw.noteCount);
  if (noteCount !== undefined) metadata.noteCount = noteCount;
  const trackType = asString(raw.trackType);
  if (trackType) metadata.trackType = trackType;
  const trackName = asString(raw.trackName);
  if (trackName) metadata.trackName = trackName;
  const libraryCategory = asString(raw.libraryCategory);
  if (libraryCategory) metadata.libraryCategory = libraryCategory;
  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

export function parseMusicalDragPayload(raw: unknown): MusicalDragPayload | null {
  if (!isRecord(raw)) {
    return null;
  }

  if (raw.type === 'midiclip' && typeof raw.id === 'string' && raw.id.length > 0) {
    return {
      version: 1,
      kind: 'midi_clip',
      source: 'library',
      id: raw.id,
      name: asString(raw.name) ?? raw.id
    };
  }

  if (raw.version !== 1 || raw.kind !== 'midi_clip') {
    return null;
  }

  const id = asString(raw.id);
  const name = asString(raw.name) ?? id;
  if (!id || !name) {
    return null;
  }

  const metadata = parseMetadata(raw.metadata) as MusicalDragPayload['metadata'];

  if (raw.source === 'library') {
    const payload: MusicalDragPayload = {
      version: 1,
      kind: 'midi_clip',
      source: 'library',
      id,
      name
    };
    if (metadata) payload.metadata = metadata;
    return payload;
  }

  if (raw.source === 'timeline') {
    const trackId = asString(raw.trackId);
    if (!trackId) {
      return null;
    }
    const payload: MusicalDragPayload = {
      version: 1,
      kind: 'midi_clip',
      source: 'timeline',
      id,
      trackId,
      name
    };
    if (metadata) payload.metadata = metadata;
    return payload;
  }

  return null;
}

export function musicalDragPayloadFromJson(text: string): MusicalDragPayload | null {
  try {
    return parseMusicalDragPayload(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

export function attachmentKey(attachment: MusicalPromptAttachment): string {
  if (attachment.source === 'timeline') {
    return `${attachment.kind}:${attachment.source}:${attachment.trackId}:${attachment.id}`;
  }
  return `${attachment.kind}:${attachment.source}:${attachment.id}`;
}

export function promptAttachmentIdentity(item: MusicalPromptAttachment): MusicalPromptAttachment {
  if (item.source === 'timeline') {
    return {
      kind: 'midi_clip',
      source: 'timeline',
      id: item.id,
      trackId: item.trackId,
      name: item.name
    };
  }
  return {
    kind: 'midi_clip',
    source: 'library',
    id: item.id,
    name: item.name
  };
}

export function resolveTimelineClipAttachment(
  attachment: Extract<MusicalPromptAttachment, { source: 'timeline' }>,
  project: MusicProject | null
): ResolvedMusicalAttachment | null {
  const track = project?.tracks.find((row) => row.id === attachment.trackId);
  const clip = track ? getPrimaryClipsUnmerged(track).find((row) => row.id === attachment.id) : undefined;
  if (!clip) {
    return null;
  }
  return {
    ...promptAttachmentIdentity(attachment),
    source: 'timeline',
    trackId: attachment.trackId,
    bars: clip.lengthBars,
    notes: (clip.notes ?? []).map((note) => ({ ...note }))
  };
}

export function promptAttachmentFromDrag(payload: MusicalDragPayload): MusicalPromptAttachment {
  if (payload.source === 'timeline') {
    return {
      kind: 'midi_clip',
      source: 'timeline',
      id: payload.id,
      trackId: payload.trackId,
      name: payload.name
    };
  }
  return {
    kind: 'midi_clip',
    source: 'library',
    id: payload.id,
    name: payload.name
  };
}

export function addMusicalAttachment(
  existing: readonly MusicalPromptAttachment[],
  next: MusicalPromptAttachment,
  max = MAX_MUSICAL_ATTACHMENTS
): MusicalPromptAttachment[] {
  const key = attachmentKey(next);
  const without = existing.filter((item) => attachmentKey(item) !== key);
  const merged = [...without, next];
  return merged.slice(-max);
}

export function isDrumishTrackType(type: TrackType): boolean {
  return (
    type === 'drums' ||
    type === 'kick' ||
    type === 'snare' ||
    type === 'hihat' ||
    type === 'clap' ||
    type === 'percussion'
  );
}

export function evaluateTrackCompatibility(input: {
  libraryCategory?: string;
  targetTrackType?: TrackType;
}): TrackCompatibilityResult {
  const category = input.libraryCategory?.trim();
  const target = input.targetTrackType;
  if (!category || !target) {
    return { compatible: true };
  }

  const expected = trackTypeForMidiLibraryCategory(category);
  const libraryDrum = isDrumLibraryCategory(category) || isDrumishTrackType(expected);
  const trackDrum = isDrumishTrackType(target);
  if (libraryDrum !== trackDrum) {
    return {
      compatible: false,
      reason: libraryDrum ? `Drum MIDI on a ${target} track` : `Melodic MIDI on a ${target} track`
    };
  }

  if (expected !== 'other' && expected !== target && !libraryDrum) {
    const sameFamily =
      (expected === 'bass' && (target === 'bass' || target === 'sub_bass' || target === 'synth_bass')) ||
      (expected === 'piano' && (target === 'piano' || target === 'electric_piano' || target === 'organ')) ||
      (expected === 'lead' &&
        (target === 'lead' || target === 'synth_lead' || target === 'pluck' || target === 'synth')) ||
      (expected === 'guitar' &&
        (target === 'guitar' || target === 'acoustic_guitar' || target === 'electric_guitar')) ||
      (expected === 'strings' && (target === 'strings' || target === 'violin' || target === 'cello'));
    if (!sameFamily) {
      return {
        compatible: false,
        reason: `${category} MIDI on a ${target} track`
      };
    }
  }

  return { compatible: true };
}

export function formatAttachedObjectsBlock(resolved: readonly ResolvedMusicalAttachment[]): string {
  if (resolved.length === 0) {
    return '';
  }

  const parts = resolved.map((item, index) => {
    const idLine =
      item.source === 'timeline'
        ? `clipId=${item.id} trackId=${item.trackId}`
        : `libraryId=${item.id}`;
    return [
      `[${index + 1}] kind=midi_clip source=${item.source} ${idLine}`,
      `name=${JSON.stringify(item.name)} bars=${item.bars} noteCount=${item.notes.length}`,
      `Use clipId/trackId (or libraryId) above. Do not match this object by display name.`,
      `notes=${JSON.stringify(
        item.notes.map((note) => ({
          id: note.id,
          pitch: note.pitch,
          startTick: note.startTick,
          durationTicks: note.durationTicks,
          velocity: note.velocity,
          channel: note.channel
        }))
      )}`
    ].join('\n');
  });

  return [
    'ATTACHED MUSICAL OBJECTS:',
    'These identities are authoritative. For timeline clips, all clip tools MUST use the listed clipId and trackId.',
    'Never resolve attached project clips by display name or fuzzy matching.',
    'If the user asks to use/replace an existing track with an attached library clip, keep that track and rewrite its MIDI. Do not removeTrack or create a new empty track.',
    ...parts
  ].join('\n');
}
