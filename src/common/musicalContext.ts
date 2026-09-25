import { isDrumLibraryCategory, trackTypeForMidiLibraryCategory } from './libraryMidiInsert';
import { getClipLength, getClipStartBar, getPrimaryClipsUnmerged } from './project';
import type { ArrangementSection, MidiNoteEvent, MusicProject, TrackType } from './types';

export const MAX_MUSICAL_ATTACHMENTS = 4;

export const MELODEX_MUSICAL_MIME = 'application/x-melodex-musical+json';

export const CLIP_NO_LONGER_AVAILABLE = 'That clip is no longer available.';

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
        startBar?: number;
        endBar?: number;
        section?: string;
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
      startBar?: number;
      endBar?: number;
      section?: string;
      trackName?: string;
    };

export interface ExplicitClipContext {
  clipId: string;
  trackId: string;
  trackName: string;
  startBar: number;
  endBar: number;
  section?: ArrangementSection;
}

export type ResolvedMusicalAttachment = MusicalPromptAttachment & {
  bars: number;
  notes: MidiNoteEvent[];
  startBar?: number;
  endBar?: number;
  trackName?: string;
  section?: ArrangementSection;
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
  const startBar = asFiniteNumber(raw.startBar);
  if (startBar !== undefined) metadata.startBar = startBar;
  const endBar = asFiniteNumber(raw.endBar);
  if (endBar !== undefined) metadata.endBar = endBar;
  const section = asString(raw.section);
  if (section) metadata.section = section;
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
  if (!track || !clip) {
    return null;
  }
  const startBar = getClipStartBar(clip);
  const lengthBars = getClipLength(clip);
  return {
    ...promptAttachmentIdentity(attachment),
    source: 'timeline',
    trackId: attachment.trackId,
    name: track.name,
    bars: lengthBars,
    notes: (clip.notes ?? []).map((note) => ({ ...note })),
    startBar,
    endBar: startBar + lengthBars,
    section: clip.section,
    trackName: track.name
  };
}

export function buildTimelineClipDragPayload(input: {
  clipId: string;
  trackId: string;
  trackName: string;
  startBar: number;
  lengthBars: number;
  section?: string;
  noteCount?: number;
}): Extract<MusicalDragPayload, { source: 'timeline' }> {
  const lengthBars = Math.max(1, input.lengthBars);
  const startBar = Math.max(1, input.startBar);
  const trackName = input.trackName.trim() || 'Clip';
  return {
    version: 1,
    kind: 'midi_clip',
    source: 'timeline',
    id: input.clipId,
    trackId: input.trackId,
    name: trackName,
    metadata: {
      bars: lengthBars,
      noteCount: input.noteCount ?? 0,
      trackName,
      startBar,
      endBar: startBar + lengthBars,
      ...(input.section ? { section: input.section } : {})
    }
  };
}

export function formatTimelineClipChipLabel(input: {
  trackName: string;
  startBar: number;
  endBarInclusive: number;
  section?: string;
}): string {
  const trackName = input.trackName.trim() || 'Clip';
  const startBar = Math.max(1, Math.round(input.startBar));
  const endBar = Math.max(startBar, Math.round(input.endBarInclusive));
  const bars = `Bars ${startBar}–${endBar}`;
  const section = input.section?.trim();
  if (section) {
    const pretty = section.charAt(0).toUpperCase() + section.slice(1);
    return `${trackName} · ${pretty} · ${bars}`;
  }
  return `${trackName} · ${bars}`;
}

export function timelineAttachmentChipLabel(
  attachment: Extract<MusicalPromptAttachment, { source: 'timeline' }>,
  project: MusicProject | null
): string {
  const live = resolveTimelineClipAttachment(attachment, project);
  if (live) {
    return formatTimelineClipChipLabel({
      trackName: live.trackName ?? live.name,
      startBar: live.startBar ?? 1,
      endBarInclusive: Math.max(live.startBar ?? 1, (live.endBar ?? ((live.startBar ?? 1) + live.bars)) - 1),
      ...(live.section ? { section: live.section } : {})
    });
  }
  const startBar = attachment.startBar ?? 1;
  const endExclusive = attachment.endBar ?? startBar + 1;
  return formatTimelineClipChipLabel({
    trackName: attachment.trackName ?? attachment.name,
    startBar,
    endBarInclusive: Math.max(startBar, endExclusive - 1),
    ...(attachment.section ? { section: attachment.section } : {})
  });
}

export function pruneStaleMusicalAttachments(
  attachments: readonly MusicalPromptAttachment[],
  project: MusicProject | null
): MusicalPromptAttachment[] {
  return attachments.filter((item) => {
    if (item.source !== 'timeline') {
      return true;
    }
    return resolveTimelineClipAttachment(item, project) !== null;
  });
}

export function explicitClipsFromResolved(
  resolved: readonly ResolvedMusicalAttachment[]
): ExplicitClipContext[] {
  const clips: ExplicitClipContext[] = [];
  for (const item of resolved) {
    if (item.source !== 'timeline') {
      continue;
    }
    const startBar = item.startBar ?? 1;
    const endBar = item.endBar ?? startBar + Math.max(1, item.bars);
    clips.push({
      clipId: item.id,
      trackId: item.trackId,
      trackName: item.trackName ?? item.name,
      startBar,
      endBar,
      ...(item.section ? { section: item.section as ArrangementSection } : {})
    });
  }
  return clips;
}

export function promptAttachmentFromDrag(payload: MusicalDragPayload): MusicalPromptAttachment {
  if (payload.source === 'timeline') {
    const startBar = payload.metadata?.startBar;
    const endBar = payload.metadata?.endBar;
    const section = payload.metadata?.section;
    const trackName = payload.metadata?.trackName ?? payload.name;
    return {
      kind: 'midi_clip',
      source: 'timeline',
      id: payload.id,
      trackId: payload.trackId,
      name: trackName,
      ...(typeof startBar === 'number' ? { startBar } : {}),
      ...(typeof endBar === 'number' ? { endBar } : {}),
      ...(section ? { section } : {}),
      ...(trackName ? { trackName } : {})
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
      'Do not copy notes into the proposal JSON. The engine tiles this clip onto the named existing track.'
    ].join('\n');
  });

  return [
    'ATTACHED MUSICAL OBJECTS:',
    'These identities are authoritative. For timeline clips, all clip tools MUST use the listed clipId and trackId.',
    'Never resolve attached project clips by display name or fuzzy matching.',
    'If the user asks to use/replace an existing track with an attached library clip, keep that track and rewrite its MIDI. Do not removeTrack or create a new empty track.',
    'Never emit a notes array for attached library clips.',
    ...parts
  ].join('\n');
}
