import { attackReleaseBarsInClipWindow } from "../../../../src/common/midiSchedule";
import { getTrackClips } from "../../../../src/common/tracks";
import type { MusicProject, Track } from "../../../../src/common/types";

import { isDrumTrack } from "@/lib/track-roles";
import { projectDurationSeconds } from "@/playback/schedule";

export const PX_PER_BAR = 52;
export const TRACK_HEADER_WIDTH = 128;
export const LANE_HEIGHT = 44;

export type ClipKind = "drums" | "bass" | "chords" | "pads" | "other";

export type TimelineMark = {
  startBar: number;
  endBar: number;
  intensity: number;
};

export type TimelineClipView = {
  id: string;
  kind: ClipKind;
  startBar: number;
  lengthBars: number;
  marks: TimelineMark[];
};

export type TimelineTrackView = {
  id: string;
  name: string;
  color: string;
  kind: ClipKind;
  clips: TimelineClipView[];
};

export type TimelineSectionView = {
  id: string;
  type: string;
  startBar: number;
  length: number;
};

export type TimelineView = {
  bpm: number;
  key: string;
  durationBars: number;
  durationSeconds: number;
  tracks: TimelineTrackView[];
  sections: TimelineSectionView[];
};

export function trackClipKind(track: Track): ClipKind {
  if (isDrumTrack(track)) return "drums";
  if (track.type === "bass" || track.type === "sub_bass" || track.type === "synth_bass" || track.role === "bass") {
    return "bass";
  }
  if (
    track.type === "pads" ||
    track.type === "ambient_pad" ||
    track.type === "choir_pad" ||
    track.type === "ambient" ||
    track.role === "texture"
  ) {
    return "pads";
  }
  if (track.type === "piano" || track.type === "electric_piano" || track.role === "harmony") {
    return "chords";
  }
  return "other";
}

function intensityFromVelocity(velocity: number): number {
  return Math.max(0.25, Math.min(1, velocity / 127));
}

function mergeOverlapping(marks: TimelineMark[]): TimelineMark[] {
  if (marks.length === 0) return [];
  const sorted = [...marks].sort((left, right) => left.startBar - right.startBar);
  const merged: TimelineMark[] = [];
  for (const mark of sorted) {
    const last = merged[merged.length - 1];
    if (!last || mark.startBar > last.endBar + 0.02) {
      merged.push({ ...mark });
      continue;
    }
    last.endBar = Math.max(last.endBar, mark.endBar);
    last.intensity = Math.max(last.intensity, mark.intensity);
  }
  return merged;
}

function marksForClip(track: Track, kind: ClipKind, clip: ReturnType<typeof getTrackClips>[number]): TimelineMark[] {
  const notes: TimelineMark[] = [];
  for (const note of clip.notes ?? []) {
    const window = attackReleaseBarsInClipWindow(clip, note);
    if (!window) continue;
    notes.push({
      startBar: window.attackBars,
      endBar: window.releaseBars,
      intensity: intensityFromVelocity(note.velocity),
    });
  }
  if (kind === "drums") {
    return notes.map((mark) => ({
      ...mark,
      endBar: mark.startBar + 1 / 16,
    }));
  }
  if (kind === "chords") {
    return mergeOverlapping(notes);
  }
  if (kind === "pads" && notes.length > 0) {
    return [
      {
        startBar: Math.min(...notes.map((mark) => mark.startBar)),
        endBar: Math.max(...notes.map((mark) => mark.endBar)),
        intensity: notes.reduce((sum, mark) => sum + mark.intensity, 0) / notes.length,
      },
    ];
  }
  return notes;
}

export function buildTimelineView(project: MusicProject): TimelineView {
  const durationBars = Math.max(1, project.durationBars ?? 1);
  const tracks = project.tracks.map((track) => {
    const kind = trackClipKind(track);
    const clips = getTrackClips(track).map((clip) => {
      const startBar = Math.max(0, (clip.startBar ?? 1) - 1);
      return {
        id: clip.id,
        kind,
        startBar,
        lengthBars: clip.lengthBars || clip.barLength || clip.length || 1,
        marks: marksForClip(track, kind, clip),
      };
    });
    return {
      id: track.id,
      name: track.name,
      color: track.color,
      kind,
      clips,
    };
  });

  return {
    bpm: project.bpm,
    key: project.key,
    durationBars,
    durationSeconds: projectDurationSeconds(project),
    tracks,
    sections: (project.arrangement ?? []).map((section) => ({
      id: section.id,
      type: section.type,
      startBar: Math.max(0, section.startBar - 1),
      length: section.length,
    })),
  };
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function timelineWidth(durationBars: number): number {
  return durationBars * PX_PER_BAR;
}

export function playheadOffsetPx(positionSeconds: number, durationSeconds: number, durationBars: number): number {
  const ratio = durationSeconds > 0 ? Math.min(1, Math.max(0, positionSeconds / durationSeconds)) : 0;
  return ratio * timelineWidth(durationBars);
}
