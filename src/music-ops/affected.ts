import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { Clip, MusicProject, Track } from '../common/types';
import { trackNoteSignature } from './notes';
import type { AffectedEditRegions, BarRange, MusicalEditProposal, MusicalMutation } from './types';

function clipNotesKey(clip: Clip): string {
  return JSON.stringify({
    startBar: getClipStartBar(clip),
    length: getClipLength(clip),
    notes: clip.notes.map((note) => ({
      id: note.id,
      pitch: note.pitch,
      startTick: note.startTick,
      durationTicks: note.durationTicks,
      velocity: note.velocity
    }))
  });
}

function trackInstrumentKey(track: Track): string {
  return `${track.instrumentId ?? ''}:${track.gmProgram ?? ''}`;
}

export function deriveAffectedRegions(
  before: MusicProject,
  after: MusicProject,
  _mutations: MusicalMutation[],
  proposal: MusicalEditProposal
): AffectedEditRegions {
  const trackIds = new Set<string>();
  const clipIdsAdded: string[] = [];
  const clipIdsRemoved: string[] = [];
  const clipIdsModified: string[] = [];

  const beforeTracks = new Map(before.tracks.map((track) => [track.id, track]));
  const afterTracks = new Map(after.tracks.map((track) => [track.id, track]));

  for (const [id, afterTrack] of afterTracks) {
    const beforeTrack = beforeTracks.get(id);
    if (!beforeTrack) {
      trackIds.add(id);
      for (const clip of getTrackClips(afterTrack)) {
        clipIdsAdded.push(clip.id);
      }
      continue;
    }
    const notesChanged = trackNoteSignature(beforeTrack) !== trackNoteSignature(afterTrack);
    const instrumentChanged = trackInstrumentKey(beforeTrack) !== trackInstrumentKey(afterTrack);
    if (notesChanged || instrumentChanged) {
      trackIds.add(id);
    }
    const beforeClips = new Map(getTrackClips(beforeTrack).map((clip) => [clip.id, clip]));
    const afterClips = new Map(getTrackClips(afterTrack).map((clip) => [clip.id, clip]));
    for (const [clipId, clip] of afterClips) {
      const prev = beforeClips.get(clipId);
      if (!prev) {
        clipIdsAdded.push(clipId);
        trackIds.add(id);
        continue;
      }
      if (clipNotesKey(prev) !== clipNotesKey(clip)) {
        clipIdsModified.push(clipId);
        trackIds.add(id);
      }
    }
    for (const clipId of beforeClips.keys()) {
      if (!afterClips.has(clipId)) {
        clipIdsRemoved.push(clipId);
        trackIds.add(id);
      }
    }
  }

  for (const [id, beforeTrack] of beforeTracks) {
    if (!afterTracks.has(id)) {
      trackIds.add(id);
      for (const clip of getTrackClips(beforeTrack)) {
        clipIdsRemoved.push(clip.id);
      }
    }
  }

  const sectionIds = [...(proposal.scope.sectionIds ?? [])];
  if (proposal.scope.sectionTypes) {
    for (const type of proposal.scope.sectionTypes) {
      const section = before.arrangement.find((entry) => entry.type === type);
      if (section) {
        sectionIds.push(section.id);
      }
    }
  }

  const clipIds = [...new Set([...clipIdsAdded, ...clipIdsRemoved, ...clipIdsModified])];
  const measuredRanges: BarRange[] = [];
  for (const project of [before, after]) {
    for (const track of project.tracks) {
      for (const clip of getTrackClips(track)) {
        if (!clipIds.includes(clip.id)) {
          continue;
        }
        const start = getClipStartBar(clip);
        measuredRanges.push({
          startBar: start,
          endBar: start + Math.max(1, getClipLength(clip))
        });
      }
    }
  }

  return {
    trackIds: [...trackIds],
    sectionIds: [...new Set(sectionIds)],
    clipIds,
    clipIdsAdded,
    clipIdsRemoved,
    clipIdsModified,
    barRange: unionBarRanges(measuredRanges)
  };
}

function unionBarRanges(ranges: BarRange[]): BarRange | null {
  if (ranges.length === 0) {
    return null;
  }
  return {
    startBar: Math.min(...ranges.map((range) => range.startBar)),
    endBar: Math.max(...ranges.map((range) => range.endBar))
  };
}

export function clipsIntersectingBarRange(project: MusicProject, range: BarRange | null): string[] {
  if (!range) {
    return [];
  }
  const ids: string[] = [];
  for (const track of project.tracks) {
    for (const clip of getTrackClips(track)) {
      const start = getClipStartBar(clip);
      const end = start + (clip.lengthBars ?? clip.length ?? 0);
      if (end > range.startBar && start < range.endBar) {
        ids.push(clip.id);
      }
    }
  }
  return ids;
}
