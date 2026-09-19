import { getClipLength, getClipStartBar, getProjectLength } from "../../../../src/common/project";
import { getTrackClips } from "../../../../src/common/tracks";
import type { Clip, MusicProject } from "../../../../src/common/types";
import {
  deleteClipsInProject,
  duplicateClipsDeltaInProject,
  moveClipGroupInProject,
  moveOneClipInProject,
  resizeClipInProject,
} from "../../../../src/services/projectMutation";
import {
  minClipLengthBars,
  snapClipLengthBars,
  snapClipStartBar,
  type GridSize,
} from "@/daw/math/timeline-math";

export function findClip(project: MusicProject, trackId: string, clipId: string): Clip | undefined {
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track) return undefined;
  return getTrackClips(track).find((clip) => clip.id === clipId);
}

export function findClipLocation(
  project: MusicProject,
  clipId: string
): { trackId: string; clip: Clip } | null {
  for (const track of project.tracks) {
    const clip = getTrackClips(track).find((item) => item.id === clipId);
    if (clip) return { trackId: track.id, clip };
  }
  return null;
}

export function coverArrangementForRange(
  project: MusicProject,
  startBar: number,
  lengthBars: number
): MusicProject {
  const exclusiveEnd = Math.max(getClipStartBar({ startBar }), 1) + Math.max(lengthBars, 0);
  const occupiedBars = Math.max(1, exclusiveEnd - 1);
  let next = project;
  const currentExclusive = getProjectLength(next);
  if (exclusiveEnd > currentExclusive && next.arrangement.length > 0) {
    const extra = exclusiveEnd - currentExclusive;
    next = {
      ...next,
      arrangement: next.arrangement.map((section, index, sections) =>
        index === sections.length - 1 ? { ...section, length: section.length + extra } : section
      ),
    };
  }
  if (occupiedBars > (next.durationBars ?? 0)) {
    next = { ...next, durationBars: occupiedBars };
  }
  return next;
}

export function coverAllClips(project: MusicProject): MusicProject {
  let next = project;
  for (const track of project.tracks) {
    for (const clip of getTrackClips(track)) {
      next = coverArrangementForRange(next, getClipStartBar(clip), getClipLength(clip));
    }
  }
  return next;
}

export function moveClipOnTrack(
  project: MusicProject,
  trackId: string,
  clipId: string,
  nextStartBar: number,
  gridSize: GridSize = "1/4"
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!clip) return project;
  const length = getClipLength(clip);
  const snapped = snapClipStartBar(nextStartBar, gridSize);
  const covered = coverArrangementForRange(project, snapped, length);
  return coverAllClips(moveOneClipInProject(covered, trackId, clipId, snapped));
}

export function moveClipsOnTracks(
  project: MusicProject,
  moves: Array<{ trackId: string; clipId: string; nextStartBar: number }>,
  gridSize: GridSize = "1/4"
): MusicProject {
  if (moves.length === 0) return project;
  const snapped = moves.map((move) => ({
    trackId: move.trackId,
    clipId: move.clipId,
    nextBarStart: snapClipStartBar(move.nextStartBar, gridSize),
  }));
  let next = project;
  for (const move of snapped) {
    const clip = findClip(next, move.trackId, move.clipId);
    if (!clip) continue;
    next = coverArrangementForRange(next, move.nextBarStart, getClipLength(clip));
  }
  return coverAllClips(moveClipGroupInProject(next, snapped));
}

export function resizeClipRight(
  project: MusicProject,
  trackId: string,
  clipId: string,
  nextLengthBars: number,
  gridSize: GridSize = "1/4"
): MusicProject {
  const clip = findClip(project, trackId, clipId);
  if (!clip) return project;
  const start = getClipStartBar(clip);
  const length = snapClipLengthBars(nextLengthBars, gridSize);
  const covered = coverArrangementForRange(project, start, length);
  return coverAllClips(resizeClipInProject(covered, trackId, clipId, start, length));
}

export function deleteSelectedClips(project: MusicProject, clipIds: Iterable<string>): MusicProject {
  return deleteClipsInProject(project, clipIds);
}

export function duplicateSelectedClips(
  project: MusicProject,
  specs: Array<{ trackId: string; clipId: string }>,
  gridSize: GridSize = "1/4"
): MusicProject {
  const resolved: Array<{ trackId: string; clipId: string; originStartBar: number; length: number }> = [];
  for (const spec of specs) {
    const clip = findClip(project, spec.trackId, spec.clipId);
    if (!clip) continue;
    resolved.push({
      trackId: spec.trackId,
      clipId: spec.clipId,
      originStartBar: getClipStartBar(clip),
      length: getClipLength(clip),
    });
  }
  if (resolved.length === 0) return project;
  const minStart = Math.min(...resolved.map((item) => item.originStartBar));
  const maxEnd = Math.max(...resolved.map((item) => item.originStartBar + item.length));
  const delta = snapClipLengthBars(Math.max(minClipLengthBars(gridSize), maxEnd - minStart), gridSize);
  return coverAllClips(duplicateClipsDeltaInProject(project, resolved, delta));
}

export function selectionAfterDelete(
  project: MusicProject,
  deletedIds: Set<string>,
  preferredTrackId: string | null
): { clipId: string | null; trackId: string | null } {
  const preferred =
    (preferredTrackId ? project.tracks.find((track) => track.id === preferredTrackId) : undefined) ??
    project.tracks[0];
  if (preferred) {
    const remaining = getTrackClips(preferred).find((clip) => !deletedIds.has(clip.id));
    if (remaining) return { clipId: remaining.id, trackId: preferred.id };
  }
  for (const track of project.tracks) {
    const clip = getTrackClips(track).find((item) => !deletedIds.has(item.id));
    if (clip) return { clipId: clip.id, trackId: track.id };
  }
  return { clipId: null, trackId: preferred?.id ?? null };
}

export function clipIdsOnTrack(project: MusicProject, trackId: string): string[] {
  const track = project.tracks.find((item) => item.id === trackId);
  return track ? getTrackClips(track).map((clip) => clip.id) : [];
}
