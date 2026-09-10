import { resolveClipNotes } from '../common/patterns';
import { getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MusicProject, Track, TrackType } from '../common/types';
import { noteInBarRange } from './notes';
import {
  currentUserRequestText,
  inferSectionTypeFromPrompt,
  parseBarRangeFromPrompt,
  resolveScopeBarRange,
  sectionBarRange
} from './scope';
import type { BarRange, MusicalChangeSpec, MusicalEditProposal, PatternType } from './types';

const FIX_REQUEST = /\bfix\b|\bmessy\b|make it (?:good|better)|\bimprove (?:this|the|it)\b/i;

export function isFixLikeRequest(prompt: string): boolean {
  return FIX_REQUEST.test(currentUserRequestText(prompt));
}

function removedTrackIds(changes: MusicalChangeSpec[]): Set<string> {
  const ids = new Set<string>();
  for (const change of changes) {
    if (change.kind === 'removeTrack' && typeof change.trackId === 'string') {
      ids.add(change.trackId);
    }
  }
  return ids;
}

function isNoteRewrite(change: MusicalChangeSpec): boolean {
  if (change.kind === 'generatePattern' || change.kind === 'replaceNotes' || change.kind === 'changeHarmony') {
    return true;
  }
  if (change.kind === 'modifyNotes' || change.kind === 'transpose') {
    return typeof change.semitones === 'number' && Math.abs(change.semitones) >= 5;
  }
  return false;
}

function notesInRange(track: Track, project: MusicProject, range: BarRange): number {
  let count = 0;
  for (const clip of getTrackClips(track)) {
    const start = getClipStartBar(clip);
    for (const note of resolveClipNotes(clip, project)) {
      if (noteInBarRange(note.startTick, start, range)) {
        count += 1;
      }
    }
  }
  return count;
}

function accompanimentBias(track: Track): number {
  const blob = `${track.name} ${track.type}`.toLowerCase();
  if (/\blead\b|\bmelody\b|\bsax\b|\bvocal\b|\bvoice\b/.test(blob)) {
    return 0;
  }
  if (/\barp\b|syncop|ostinato/.test(blob)) {
    return 3;
  }
  if (/\bpad\b|atmos|chord/.test(blob)) {
    return 3;
  }
  if (/\bsynth\b|\bkeys\b|\bpiano\b|\bguitar\b|\borgan\b/.test(blob)) {
    return 2;
  }
  return 1;
}

function patternTypeForTrack(track: Track): PatternType {
  const blob = `${track.name} ${track.type}`.toLowerCase();
  if (/\barp|syncop/.test(blob)) {
    return 'arpeggiated';
  }
  return 'ostinato';
}

function resolveFixBarRange(proposal: MusicalEditProposal, project: MusicProject, prompt: string): BarRange | undefined {
  const fromScope = resolveScopeBarRange(project, proposal.scope);
  if (fromScope) {
    return fromScope;
  }
  const named = inferSectionTypeFromPrompt(prompt, project);
  if (named) {
    const section = sectionBarRange(project, named);
    if (section) {
      return section;
    }
  }
  const fromPrompt = parseBarRangeFromPrompt(prompt);
  if (fromPrompt) {
    return fromPrompt;
  }
  const occupied = project.arrangement.find((section) => {
    const range = { startBar: section.startBar, endBar: section.startBar + section.length };
    return project.tracks.some((track) => notesInRange(track, project, range) > 0);
  });
  if (!occupied) {
    return undefined;
  }
  return { startBar: occupied.startBar, endBar: occupied.startBar + occupied.length };
}

function clipSpanInRange(track: Track, range: BarRange): BarRange | undefined {
  let start = Number.POSITIVE_INFINITY;
  let end = Number.NEGATIVE_INFINITY;
  for (const clip of getTrackClips(track)) {
    const clipStart = getClipStartBar(clip);
    const clipEnd = clipStart + Math.max(1, clip.lengthBars ?? clip.length ?? 1);
    const lo = Math.max(clipStart, range.startBar);
    const hi = Math.min(clipEnd, range.endBar);
    if (hi <= lo) {
      continue;
    }
    start = Math.min(start, lo);
    end = Math.max(end, hi);
  }
  if (!Number.isFinite(start) || end <= start) {
    return undefined;
  }
  return { startBar: start, endBar: end };
}

function generatePatternReuse(
  track: Track,
  range: BarRange
): MusicalChangeSpec {
  const span = clipSpanInRange(track, range) ?? range;
  return {
    kind: 'generatePattern',
    targetMode: 'reuse',
    trackId: track.id,
    trackType: track.type as TrackType,
    patternType: patternTypeForTrack(track),
    subdivision: '8th',
    barRange: span
  };
}

function coerceExistingPattern(
  change: MusicalChangeSpec,
  project: MusicProject,
  range: BarRange,
  removed: Set<string>
): MusicalChangeSpec {
  if (change.kind !== 'generatePattern' || change.targetMode === 'create') {
    return change;
  }
  if (typeof change.trackId !== 'string' || removed.has(change.trackId)) {
    return change;
  }
  const track = project.tracks.find((entry) => entry.id === change.trackId);
  if (!track) {
    return change;
  }
  const wanted = patternTypeForTrack(track);
  const span = clipSpanInRange(track, change.barRange ?? range) ?? range;
  const patternType = wanted === 'arpeggiated'
    ? 'arpeggiated'
    : (change.patternType === 'block' ? 'ostinato' : (change.patternType ?? wanted));
  return {
    ...change,
    targetMode: 'reuse',
    patternType,
    subdivision: change.subdivision === 'quarter' ? '8th' : (change.subdivision ?? '8th'),
    barRange: span
  };
}

function pickLeftoverTrack(
  project: MusicProject,
  range: BarRange,
  removed: Set<string>
): Track | undefined {
  const ranked = project.tracks
    .filter((track) => !removed.has(track.id))
    .map((track) => ({
      track,
      notes: notesInRange(track, project, range),
      bias: accompanimentBias(track)
    }))
    .filter((entry) => entry.notes > 0)
    .sort((left, right) => right.bias - left.bias || right.notes - left.notes);
  return ranked[0]?.track;
}

/** For fix-like requests, leftover clips in scope get generatePattern reuse instead of topology-only or every-other-note thin. */
export function ensureFixNoteRewrite(
  proposal: MusicalEditProposal,
  project: MusicProject,
  prompt: string
): MusicalEditProposal {
  if (proposal.needsClarification || proposal.changes.length === 0) {
    return proposal;
  }
  if (!isFixLikeRequest(prompt)) {
    return proposal;
  }
  const range = resolveFixBarRange(proposal, project, prompt);
  if (!range) {
    return proposal;
  }
  const removed = removedTrackIds(proposal.changes);
  const changes = proposal.changes.map((change) => {
    if (
      change.kind === 'changeDensity'
      && change.density === 'sparser'
      && typeof change.trackId === 'string'
      && !removed.has(change.trackId)
    ) {
      const track = project.tracks.find((entry) => entry.id === change.trackId);
      if (track && notesInRange(track, project, change.barRange ?? range) > 0) {
        return generatePatternReuse(track, change.barRange ?? range);
      }
    }
    return coerceExistingPattern(change, project, range, removed);
  });
  if (changes.some(isNoteRewrite)) {
    return { ...proposal, changes };
  }
  const leftover = pickLeftoverTrack(project, range, removed);
  if (!leftover) {
    return { ...proposal, changes };
  }
  return {
    ...proposal,
    changes: [...changes, generatePatternReuse(leftover, range)]
  };
}
