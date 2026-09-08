import { getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MusicProject } from '../common/types';
import { noteAbsStartBar, trackNoteSignature, tracksMatchingRole } from './notes';
import type { MusicalDiff, MusicalDiffEntry, MusicalMutation } from './types';

function patternLabel(patternType: string): string {
  if (patternType === 'arpeggiated') {
    return 'arpeggiated accompaniment';
  }
  if (patternType === 'block') {
    return 'block accompaniment';
  }
  if (patternType === 'ostinato') {
    return 'ostinato';
  }
  return 'rhythmic pattern';
}

function noteCountInRange(project: MusicProject, trackId: string, startBar: number, endBar: number): number {
  const track = project.tracks.find((entry) => entry.id === trackId);
  if (!track) {
    return 0;
  }
  let count = 0;
  for (const clip of getTrackClips(track)) {
    for (const note of clip.notes) {
      const abs = noteAbsStartBar(note.startTick, getClipStartBar(clip));
      if (abs >= startBar && abs < endBar) {
        count += 1;
      }
    }
  }
  return count;
}

function withProvenance(entry: MusicalDiffEntry, mutation?: MusicalMutation): MusicalDiffEntry {
  if (!mutation) {
    return entry;
  }
  return {
    ...entry,
    ...(mutation.proposalId ? { proposalId: mutation.proposalId } : {}),
    ...(mutation.operationId ? { operationId: mutation.operationId } : {}),
    ...(mutation.source ? { source: mutation.source } : {})
  };
}

export function diffProjects(
  before: MusicProject,
  after: MusicProject,
  mutations: MusicalMutation[] = []
): MusicalDiff {
  const entries: MusicalDiffEntry[] = [];
  const patternTrackIds = new Set(
    mutations.filter((mutation) => mutation.type === 'generatePattern').map((mutation) => mutation.trackId)
  );

  if (before.bpm !== after.bpm) {
    entries.push(withProvenance({
      polarity: 'change',
      kind: 'tempo',
      summary: `Changed BPM ${before.bpm} → ${after.bpm}`
    }, mutations.find((mutation) => mutation.type === 'setTempo')));
  }
  if (before.key !== after.key) {
    entries.push(withProvenance({
      polarity: 'change',
      kind: 'key',
      summary: `Changed key ${before.key} → ${after.key}`
    }, mutations.find((mutation) => mutation.type === 'setKey')));
  }

  const beforeIds = new Set(before.tracks.map((track) => track.id));
  const afterIds = new Set(after.tracks.map((track) => track.id));
  for (const track of after.tracks) {
    if (!beforeIds.has(track.id) && !patternTrackIds.has(track.id)) {
      const notes = getTrackClips(track).reduce((sum, clip) => sum + clip.notes.length, 0);
      entries.push(withProvenance({
        polarity: 'add',
        kind: 'track',
        trackId: track.id,
        summary: `+ Added ${track.name} (${notes} notes)`
      }, mutations.find((mutation) => (
        (mutation.type === 'addTrack' || mutation.type === 'generatePattern' || mutation.type === 'addCounterMelody')
        && 'trackId' in mutation && mutation.trackId === track.id
      )) ?? mutations.find((mutation) => mutation.type === 'addTrack')));
    }
  }
  for (const track of before.tracks) {
    if (!afterIds.has(track.id)) {
      entries.push({
        polarity: 'remove',
        kind: 'track',
        trackId: track.id,
        summary: `- Removed ${track.name}`
      });
    }
  }

  for (const mutation of mutations) {
    if (mutation.type !== 'generatePattern') {
      continue;
    }
    const track = after.tracks.find((entry) => entry.id === mutation.trackId);
    const name = track?.name ?? mutation.createTrack?.name ?? mutation.trackId;
    const count = noteCountInRange(after, mutation.trackId, mutation.barRange.startBar, mutation.barRange.endBar);
    entries.push(withProvenance({
      polarity: 'add',
      kind: 'notes',
      trackId: mutation.trackId,
      barRange: mutation.barRange,
      summary: `+ ${name} / bars ${mutation.barRange.startBar}–${mutation.barRange.endBar - 1}: ${patternLabel(mutation.patternType)}`
    }, mutation));
    entries.push(withProvenance({
      polarity: 'add',
      kind: 'notes',
      trackId: mutation.trackId,
      barRange: mutation.barRange,
      summary: `+ ${count} notes`
    }, mutation));
  }

  for (const afterTrack of after.tracks) {
    if (patternTrackIds.has(afterTrack.id)) {
      continue;
    }
    const beforeTrack = before.tracks.find((track) => track.id === afterTrack.id);
    if (!beforeTrack) continue;
    const beforeSig = trackNoteSignature(beforeTrack);
    const afterSig = trackNoteSignature(afterTrack);
    if (beforeSig === afterSig) {
      continue;
    }
    const beforeCount = getTrackClips(beforeTrack).reduce((sum, clip) => sum + clip.notes.length, 0);
    const afterCount = getTrackClips(afterTrack).reduce((sum, clip) => sum + clip.notes.length, 0);
    const role = afterTrack.role ?? afterTrack.type;
    let kind: MusicalDiffEntry['kind'] = 'notes';
    if (role === 'harmony' || afterTrack.type === 'piano' || afterTrack.type === 'pads') {
      kind = 'harmony';
    } else if (beforeCount !== afterCount) {
      kind = 'density';
    }
    const delta = afterCount - beforeCount;
    const countBit = delta === 0 ? 'voicing/notes' : delta > 0 ? `+${delta} notes` : `${delta} notes`;
    entries.push(withProvenance({
      polarity: 'change',
      kind,
      trackId: afterTrack.id,
      summary: `~ ${afterTrack.name}: ${countBit}`
    }, mutations.find((mutation) => 'trackId' in mutation && mutation.trackId === afterTrack.id)));
  }

  for (const role of ['melody', 'bass'] as const) {
    const tracks = tracksMatchingRole(before, role);
    const preserved = tracks.length > 0 && tracks.every((track) => {
      const afterTrack = after.tracks.find((candidate) => candidate.id === track.id);
      return afterTrack ? trackNoteSignature(track) === trackNoteSignature(afterTrack) : false;
    });
    if (preserved) {
      entries.push({
        polarity: 'unchanged',
        kind: 'notes',
        summary: `UNCHANGED ${role}`
      });
    }
  }

  if (before.bpm === after.bpm) {
    entries.push({ polarity: 'unchanged', kind: 'tempo', summary: 'UNCHANGED Tempo' });
  }
  if (before.key === after.key) {
    entries.push({ polarity: 'unchanged', kind: 'key', summary: 'UNCHANGED Key' });
  }
  const structureBefore = JSON.stringify(before.arrangement.map((section) => [section.id, section.type, section.startBar, section.length]));
  const structureAfter = JSON.stringify(after.arrangement.map((section) => [section.id, section.type, section.startBar, section.length]));
  if (structureBefore === structureAfter) {
    entries.push({ polarity: 'unchanged', kind: 'section', summary: 'UNCHANGED Song structure' });
  }

  if (entries.length === 0) {
    entries.push({
      polarity: 'unchanged',
      kind: 'notes',
      summary: 'No musical changes detected'
    });
  }

  return { entries };
}

export function diffSummaries(diff: MusicalDiff): string[] {
  return diff.entries.map((entry) => entry.summary);
}
