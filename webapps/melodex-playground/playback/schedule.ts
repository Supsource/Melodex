import { getAudibleTracks } from "../../../src/common/audioRender";
import { attackReleaseBarsInClipWindow } from "../../../src/common/midiSchedule";
import { resolveClipNotes } from "../../../src/common/patterns";
import { getClipLength, getClipStartBar } from "../../../src/common/project";
import { getTrackClips } from "../../../src/common/tracks";
import type { Clip, MusicProject, Track } from "../../../src/common/types";

import { isDrumTrack } from "../lib/track-roles";

export type ProjectNoteEvent = {
  time: number;
  duration: number;
  pitch: number;
  velocity: number;
  channel: number;
  program: number;
  isDrum: boolean;
  trackId: string;
};

const DRUM_CHANNEL = 9;

export function barsToSeconds(bars: number, bpm: number): number {
  return (bars * 4 * 60) / Math.max(1, bpm);
}

export { isDrumTrack };

function assignChannel(track: Track, used: Set<number>): number {
  if (isDrumTrack(track)) {
    used.add(DRUM_CHANNEL);
    return DRUM_CHANNEL;
  }
  for (let channel = 0; channel < 16; channel += 1) {
    if (channel === DRUM_CHANNEL || used.has(channel)) continue;
    used.add(channel);
    return channel;
  }
  return 0;
}

export function collectProjectNoteEvents(project: MusicProject): ProjectNoteEvent[] {
  const events: ProjectNoteEvent[] = [];
  const used = new Set<number>();
  for (const track of getAudibleTracks(project)) {
    const drum = isDrumTrack(track);
    const channel = assignChannel(track, used);
    const program = drum ? 0 : Math.max(0, Math.min(127, track.gmProgram ?? 0));
    for (const clip of getTrackClips(track)) {
      for (const note of resolveClipNotes(clip, project)) {
        const window = attackReleaseBarsInClipWindow(clip, note);
        if (!window) continue;
        events.push({
          time: barsToSeconds(window.attackBars, project.bpm),
          duration: Math.max(0.05, barsToSeconds(window.releaseBars - window.attackBars, project.bpm)),
          pitch: note.pitch,
          velocity: Math.max(1, Math.min(127, note.velocity)),
          channel,
          program,
          isDrum: drum,
          trackId: track.id,
        });
      }
    }
  }
  return events.sort((left, right) => left.time - right.time);
}

export function clipDurationSeconds(clip: Pick<Clip, "length" | "lengthBars" | "barLength">, bpm: number): number {
  return barsToSeconds(getClipLength(clip), bpm);
}

/** Clip notes rebased so time 0 is the clip start (piano-roll preview). */
export function collectClipNoteEvents(
  project: MusicProject,
  trackId: string,
  clipId: string
): ProjectNoteEvent[] {
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track) return [];
  const clip = getTrackClips(track).find((item) => item.id === clipId);
  if (!clip) return [];
  const clipStartSeconds = barsToSeconds(Math.max(0, getClipStartBar(clip) - 1), project.bpm);
  const drum = isDrumTrack(track);
  const channel = drum ? DRUM_CHANNEL : 0;
  const program = drum ? 0 : Math.max(0, Math.min(127, track.gmProgram ?? 0));
  const events: ProjectNoteEvent[] = [];
  for (const note of resolveClipNotes(clip, project)) {
    const window = attackReleaseBarsInClipWindow(clip, note);
    if (!window) continue;
    events.push({
      time: Math.max(0, barsToSeconds(window.attackBars, project.bpm) - clipStartSeconds),
      duration: Math.max(0.05, barsToSeconds(window.releaseBars - window.attackBars, project.bpm)),
      pitch: note.pitch,
      velocity: Math.max(1, Math.min(127, note.velocity)),
      channel,
      program,
      isDrum: drum,
      trackId: track.id,
    });
  }
  return events.sort((left, right) => left.time - right.time);
}

export function projectDurationSeconds(project: MusicProject): number {
  const bars = project.durationBars ?? 0;
  if (bars > 0) {
    return barsToSeconds(bars, project.bpm);
  }
  const events = collectProjectNoteEvents(project);
  return events.reduce((max, event) => Math.max(max, event.time + event.duration), 0);
}
