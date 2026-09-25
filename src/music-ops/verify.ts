import type { Clip, MusicProject, Track } from '../common/types';
import { noteAbsStartBar, trackNoteSignature, tracksMatchingRole } from './notes';
import { getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import { sectionBarRange } from './scope';
import type { BarRange, ConstraintReport, MusicalConstraint } from './types';

function clipNoteSignature(clip: Clip): string {
  return clip.notes
    .map((note) => `${note.pitch}:${note.startTick}:${note.durationTicks}:${note.velocity}:${note.id}`)
    .sort()
    .join('|');
}

function collectClips(project: MusicProject): Map<string, Clip> {
  const clips = new Map<string, Clip>();
  for (const track of project.tracks) {
    for (const clip of getTrackClips(track)) {
      clips.set(clip.id, clip);
    }
  }
  return clips;
}

function outsideRangeSignature(track: Track, range: BarRange): string {
  const keys: string[] = [];
  for (const clip of getTrackClips(track)) {
    for (const note of clip.notes) {
      const abs = noteAbsStartBar(note.startTick, getClipStartBar(clip));
      if (abs < range.startBar || abs >= range.endBar) {
        keys.push(`${clip.startBar}:${note.pitch}:${note.startTick}:${note.durationTicks}:${note.velocity}`);
      }
    }
  }
  return keys.sort().join('|');
}

function roleTracksOrFail(
  project: MusicProject,
  role: string
): { tracks: Track[]; missing?: string } {
  const tracks = tracksMatchingRole(project, role);
  if (tracks.length === 0) {
    return { tracks, missing: `No ${role} track to preserve` };
  }
  return { tracks };
}

export function verifyConstraints(
  before: MusicProject,
  after: MusicProject,
  constraints: MusicalConstraint[]
): ConstraintReport[] {
  return constraints.map((constraint) => verifyOne(before, after, constraint));
}

function verifyOne(before: MusicProject, after: MusicProject, constraint: MusicalConstraint): ConstraintReport {
  switch (constraint.type) {
    case 'KEEP_TEMPO':
      return report(constraint, before.bpm === after.bpm, `Tempo ${before.bpm} → ${after.bpm}`);
    case 'KEEP_KEY':
      return report(constraint, before.key === after.key, `Key ${before.key} → ${after.key}`);
    case 'KEEP_STRUCTURE': {
      const ok = JSON.stringify(before.arrangement.map((s) => [s.id, s.type, s.startBar, s.length])) ===
        JSON.stringify(after.arrangement.map((s) => [s.id, s.type, s.startBar, s.length]));
      return report(constraint, ok, ok ? 'Arrangement structure preserved' : 'Arrangement structure changed');
    }
    case 'KEEP_MELODY':
      return verifyRoleKeep(before, after, constraint, 'melody', 'Melody');
    case 'KEEP_BASS':
      return verifyRoleKeep(before, after, constraint, 'bass', 'Bass');
    case 'KEEP_HARMONY':
      return verifyRoleKeep(before, after, constraint, 'harmony', 'Harmony');
    case 'KEEP_RHYTHM':
      return verifyRoleKeep(before, after, constraint, 'drums', 'Rhythm');
    case 'KEEP_TRACK': {
      const id = constraint.trackId;
      if (!id) {
        return { constraint, status: 'FAILED', summary: 'KEEP_TRACK missing trackId' };
      }
      const a = before.tracks.find((t) => t.id === id);
      const b = after.tracks.find((t) => t.id === id);
      if (!a || !b) {
        return { constraint, status: 'FAILED', summary: 'Track missing after edit' };
      }
      const ok = trackNoteSignature(a) === trackNoteSignature(b);
      return report(constraint, ok, ok ? `${a.name} preserved` : `${a.name} changed`);
    }
    case 'KEEP_NOTES':
      return verifyOne(before, after, { ...constraint, type: 'KEEP_TRACK' });
    case 'KEEP_SECTION': {
      const range = constraint.barRange ??
        sectionBarRange(before, constraint.sectionType, constraint.sectionId);
      if (!range) {
        return { constraint, status: 'FAILED', summary: 'KEEP_SECTION could not resolve bars' };
      }
      const ok = before.tracks.every((track) => {
        const afterTrack = after.tracks.find((candidate) => candidate.id === track.id);
        if (!afterTrack) return false;
        return trackNoteSignature(track, range) === trackNoteSignature(afterTrack, range);
      });
      return report(constraint, ok, ok ? 'Section notes preserved' : 'Section notes changed');
    }
    case 'ONLY_CHANGE_BARS': {
      const range = constraint.barRange;
      if (!range) {
        return { constraint, status: 'FAILED', summary: 'ONLY_CHANGE_BARS missing barRange' };
      }
      const ok = before.tracks.every((track) => {
        const afterTrack = after.tracks.find((candidate) => candidate.id === track.id);
        if (!afterTrack) {
          return outsideRangeSignature(track, range) === '';
        }
        return outsideRangeSignature(track, range) === outsideRangeSignature(afterTrack, range);
      });
      const extra = after.tracks.filter((track) => !before.tracks.some((b) => b.id === track.id));
      const extraOk = extra.every((track) => {
        const clips = getTrackClips(track);
        return clips.every((clip) => clip.notes.every((note) => {
          const abs = noteAbsStartBar(note.startTick, getClipStartBar(clip));
          return abs >= range.startBar && abs < range.endBar;
        }));
      });
      return report(
        constraint,
        ok && extraOk,
        ok && extraOk
          ? `Changes limited to bars ${range.startBar}–${range.endBar - 1}`
          : `Notes changed outside bars ${range.startBar}–${range.endBar - 1}`
      );
    }
    case 'ONLY_CHANGE_SECTION': {
      const range = constraint.barRange ??
        sectionBarRange(before, constraint.sectionType, constraint.sectionId);
      if (!range) {
        return { constraint, status: 'FAILED', summary: 'ONLY_CHANGE_SECTION could not resolve section' };
      }
      return verifyOne(before, after, { type: 'ONLY_CHANGE_BARS', barRange: range });
    }
    case 'ONLY_CHANGE_TRACK': {
      const id = constraint.trackId;
      if (!id) {
        return { constraint, status: 'FAILED', summary: 'ONLY_CHANGE_TRACK missing trackId' };
      }
      const ok = before.tracks.every((track) => {
        if (track.id === id) return true;
        const afterTrack = after.tracks.find((candidate) => candidate.id === track.id);
        if (!afterTrack) return false;
        return trackNoteSignature(track) === trackNoteSignature(afterTrack);
      });
      return report(constraint, ok, ok ? 'Other tracks preserved' : 'A non-target track changed');
    }
    case 'ONLY_CHANGE_CLIPS': {
      const ids = constraint.clipIds ?? [];
      if (ids.length === 0) {
        return { constraint, status: 'FAILED', summary: 'ONLY_CHANGE_CLIPS missing clipIds' };
      }
      const allowed = new Set(ids);
      const beforeClips = collectClips(before);
      const afterClips = collectClips(after);
      const ok = [...beforeClips.entries()].every(([clipId, beforeClip]) => {
        if (allowed.has(clipId)) {
          return true;
        }
        const afterClip = afterClips.get(clipId);
        if (!afterClip) {
          return false;
        }
        return clipNoteSignature(beforeClip) === clipNoteSignature(afterClip);
      }) && [...afterClips.keys()].every((clipId) => allowed.has(clipId) || beforeClips.has(clipId));
      return report(
        constraint,
        ok,
        ok ? 'Changes limited to the selected clips' : 'A clip outside the selected context changed'
      );
    }
    default:
      return { constraint, status: 'WARNING', summary: `Unhandled constraint ${String((constraint as MusicalConstraint).type)}` };
  }
}

function verifyRoleKeep(
  before: MusicProject,
  after: MusicProject,
  constraint: MusicalConstraint,
  role: string,
  label: string
): ConstraintReport {
  const resolved = roleTracksOrFail(before, role);
  if (resolved.missing) {
    return { constraint, status: 'WARNING', summary: resolved.missing };
  }
  const ok = resolved.tracks.every((track) => {
    const afterTrack = after.tracks.find((candidate) => candidate.id === track.id);
    if (!afterTrack) return false;
    return trackNoteSignature(track) === trackNoteSignature(afterTrack);
  });
  return report(constraint, ok, ok ? `${label} preserved` : `${label} changed`);
}

function report(constraint: MusicalConstraint, passed: boolean, summary: string): ConstraintReport {
  return {
    constraint,
    status: passed ? 'PASSED' : 'FAILED',
    summary
  };
}

export function previewStatus(reports: ConstraintReport[]): 'preview' | 'invalid' {
  return reports.some((row) => row.status === 'FAILED') ? 'invalid' : 'preview';
}

export function harmonyChangedInRange(before: MusicProject, after: MusicProject, range: BarRange): boolean {
  const tracks = tracksMatchingRole(before, 'harmony');
  return tracks.some((track) => {
    const afterTrack = after.tracks.find((candidate) => candidate.id === track.id);
    if (!afterTrack) return false;
    return trackNoteSignature(track, range) !== trackNoteSignature(afterTrack, range);
  });
}
