import { barsToTransportTime, beatsPerBarFromProject, getAudibleTracks } from './audioRender';
import { attackReleaseBarsInClipWindow, shouldScheduleClip } from './midiSchedule';
import { filterValidNotes } from './midiViewLayout';
import { resolveClipNotes } from './patterns';
import { getProjectContentEndBar0 } from './project';
import { musicalBarsToSeconds } from './timeCoordinates';
import { getTrackClips } from './tracks';
import type { MidiNoteEvent, MusicProject, Track } from './types';

export interface RenderNoteEvent {
  trackId: string;
  trackName: string;
  clipId: string;
  note: MidiNoteEvent;
  attackBars: number;
  releaseBars: number;
  attackSeconds: number;
  releaseSeconds: number;
  /** Tone Transport position; same adapter `AudioEngine.scheduleProject` uses today. */
  transportAttack: string;
  transportRelease: string;
}

export interface RenderSchedule {
  bpm: number;
  beatsPerBar: number;
  contentEndBar0: number;
  contentDurationSeconds: number;
  notes: RenderNoteEvent[];
}

function trackHasAudioClips(track: Track): boolean {
  return getTrackClips(track).some((clip) => clip.kind === 'audio' && Boolean(clip.audioSource));
}

function isLegacyStemAudioTrack(track: Track): boolean {
  return Boolean(track.source) && !trackHasAudioClips(track);
}

/**
 * MIDI events `AudioEngine.scheduleProject` would place on Tone.Transport.
 * Keep this loop aligned with that method: clip list, mute/solo, heal/window, Transport strings.
 */
export function buildRenderSchedule(project: MusicProject): RenderSchedule {
  const beatsPerBar = beatsPerBarFromProject(project);
  const bpm = project.bpm;
  const contentEndBar0 = getProjectContentEndBar0(project);
  const contentDurationSeconds = musicalBarsToSeconds(contentEndBar0, bpm, beatsPerBar);
  const notes: RenderNoteEvent[] = [];

  for (const track of getAudibleTracks(project)) {
    if (trackHasAudioClips(track) || isLegacyStemAudioTrack(track)) {
      continue;
    }

    for (const clip of getTrackClips(track)) {
      if (!shouldScheduleClip(clip)) {
        continue;
      }
      for (const noteEvent of filterValidNotes(resolveClipNotes(clip, project))) {
        const windowed = attackReleaseBarsInClipWindow(clip, noteEvent, beatsPerBar);
        if (!windowed) {
          continue;
        }
        const { attackBars, releaseBars } = windowed;
        notes.push({
          trackId: track.id,
          trackName: track.name,
          clipId: clip.id,
          note: noteEvent,
          attackBars,
          releaseBars,
          attackSeconds: musicalBarsToSeconds(attackBars, bpm, beatsPerBar),
          releaseSeconds: musicalBarsToSeconds(releaseBars, bpm, beatsPerBar),
          transportAttack: barsToTransportTime(attackBars),
          transportRelease: barsToTransportTime(releaseBars)
        });
      }
    }
  }

  return {
    bpm,
    beatsPerBar,
    contentEndBar0,
    contentDurationSeconds,
    notes
  };
}

export function getProjectContentDurationSeconds(project: MusicProject): number {
  return musicalBarsToSeconds(
    getProjectContentEndBar0(project),
    project.bpm,
    beatsPerBarFromProject(project)
  );
}
