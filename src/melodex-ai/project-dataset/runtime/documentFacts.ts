import type { CorpusDocument } from '../../corpus/document/types';
import { MusicalRole } from '../../knowledge/roles/types';

/**
 * Deterministic facts extracted from a CorpusDocument for prompt generation.
 * No knowledge registry required — IDs are humanized by stripping prefixes.
 */
export interface DocumentPromptFacts {
  readonly title: string;
  readonly description?: string;
  readonly bpm?: number;
  readonly genreLabels: readonly string[];
  readonly moodLabels: readonly string[];
  readonly tags: readonly string[];
  readonly regionKinds: readonly string[];
  readonly trackSummaries: readonly string[];
  readonly instrumentIds: readonly string[];
  readonly roles: readonly string[];
  readonly noteCount: number;
  readonly clipCount: number;
  readonly trackCount: number;
  readonly harmonySpanCount: number;
  readonly keyHints: readonly string[];
  readonly chordHints: readonly string[];
  /** Bars with notes per track — arrangement activity for training prompts. */
  readonly trackActivity: readonly string[];
  readonly silenceGapCount: number;
  readonly regionLinkedClipCount: number;
  readonly multiClipTrackCount: number;
}

const ROLE_LABELS: Readonly<Record<MusicalRole, string>> = {
  [MusicalRole.Lead]: 'lead',
  [MusicalRole.Harmony]: 'harmony',
  [MusicalRole.Bass]: 'bass',
  [MusicalRole.Rhythm]: 'rhythm',
  [MusicalRole.Drums]: 'drums',
  [MusicalRole.Pad]: 'pad',
  [MusicalRole.FX]: 'fx',
  [MusicalRole.CounterMelody]: 'counter melody',
  [MusicalRole.Texture]: 'texture',
  [MusicalRole.Other]: 'other',
};

/** Humanize `genre.pop` → `pop`, `mood.chill` → `chill`, etc. */
export function humanizeKnowledgeId(id: string): string {
  const parts = id.split('.');
  const leaf = parts[parts.length - 1] ?? id;
  return leaf.replace(/_/g, ' ');
}

function roleLabel(role: MusicalRole | string): string {
  if (role in ROLE_LABELS) {
    return ROLE_LABELS[role as MusicalRole];
  }
  return humanizeKnowledgeId(String(role));
}

function countNotes(document: CorpusDocument): number {
  let n = 0;
  for (const clip of document.clips) {
    if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
      n += clip.content.notes.length;
    }
  }
  return n;
}

/**
 * Extract stable, sorted prompt facts from a corpus document.
 */
export function extractDocumentPromptFacts(
  document: CorpusDocument
): DocumentPromptFacts {
  const bpm =
    document.timeline.defaultBpm ??
    document.timeline.tempoSpans[0]?.bpm;

  const genreLabels = [...(document.metadata.genreIds ?? [])]
    .map((id) => humanizeKnowledgeId(String(id)))
    .sort((a, b) => a.localeCompare(b));

  const moodLabels = [...(document.metadata.moodIds ?? [])]
    .map((id) => humanizeKnowledgeId(String(id)))
    .sort((a, b) => a.localeCompare(b));

  const tags = [...(document.metadata.tags ?? [])].sort((a, b) =>
    a.localeCompare(b)
  );

  const regionKinds = [
    ...new Set(document.timeline.regions.map((r) => r.kind)),
  ].sort((a, b) => a.localeCompare(b));

  const tracks = [...document.tracks].sort((a, b) => a.order - b.order);
  const trackSummaries = tracks.map((t) => {
    const role = roleLabel(t.role);
    const inst = t.instrumentId
      ? humanizeKnowledgeId(String(t.instrumentId))
      : 'unassigned';
    return `${role} (${inst})`;
  });

  const instrumentIds = [
    ...new Set(
      tracks
        .map((t) => (t.instrumentId ? String(t.instrumentId) : null))
        .filter((x): x is string => x !== null)
    ),
  ].sort((a, b) => a.localeCompare(b));

  const roles = [
    ...new Set(tracks.map((t) => roleLabel(t.role))),
  ].sort((a, b) => a.localeCompare(b));

  const keyHints = [
    ...new Set(
      document.harmony.spans
        .map((s) => (s.keyId ? humanizeKnowledgeId(String(s.keyId)) : null))
        .filter((x): x is string => x !== null)
    ),
  ].sort((a, b) => a.localeCompare(b));

  const chordHints = [
    ...new Set(
      document.harmony.spans
        .map((s) => {
          if (s.romanOrFunction) return s.romanOrFunction;
          if (s.chordId) return humanizeKnowledgeId(String(s.chordId));
          return null;
        })
        .filter((x): x is string => x !== null)
    ),
  ].sort((a, b) => a.localeCompare(b));

  const ppq = document.timeline.ppq || 480;
  const tpb = ppq * 4;
  let silenceGapCount = 0;
  let multiClipTrackCount = 0;
  let regionLinkedClipCount = 0;
  const trackActivity: string[] = [];

  for (const track of tracks) {
    const clips = document.clips
      .filter((c) => c.trackId === track.id)
      .sort((a, b) => a.startTick - b.startTick);
    if (clips.length > 1) multiClipTrackCount += 1;
    const activeBars = new Set<number>();
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      if (clip.regionId) regionLinkedClipCount += 1;
      if (clip.content.kind === 'empty') silenceGapCount += 1;
      if (i > 0) {
        const prev = clips[i - 1]!;
        if (clip.startTick - (prev.startTick + prev.lengthTicks) >= tpb / 2) {
          silenceGapCount += 1;
        }
      }
      if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
        for (const note of clip.content.notes) {
          activeBars.add(
            Math.floor((clip.startTick + note.startTick) / tpb) + 1
          );
        }
      }
    }
    trackActivity.push(
      `${roleLabel(track.role)}: bars ${[...activeBars].sort((a, b) => a - b).join(',') || 'silent'}`
    );
  }

  return {
    title: document.metadata.title,
    ...(document.metadata.description
      ? { description: document.metadata.description }
      : {}),
    ...(bpm !== undefined ? { bpm } : {}),
    genreLabels,
    moodLabels,
    tags,
    regionKinds,
    trackSummaries,
    instrumentIds,
    roles,
    noteCount: countNotes(document),
    clipCount: document.clips.length,
    trackCount: document.tracks.length,
    harmonySpanCount: document.harmony.spans.length,
    keyHints,
    chordHints,
    trackActivity,
    silenceGapCount,
    regionLinkedClipCount,
    multiClipTrackCount,
  };
}

export function joinList(items: readonly string[], empty = 'unspecified'): string {
  if (items.length === 0) return empty;
  if (items.length === 1) return items[0]!;
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}
