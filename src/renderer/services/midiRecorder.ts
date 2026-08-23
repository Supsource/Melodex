import { assembleRecordedNotes, mergeRecordedNotes, gridBarsToStepTicks, type MidiCaptureEvent } from '../../common/midiRecord';
import type { Clip, MusicProject, Track } from '../../common/types';
import { parseBeatsPerBar } from '../../common/midiQuantize';
import { audioEngine } from './audioEngine';
import { subscribeMidiNotes } from './midiInput';

export interface MidiTakeResult {
  trackId: string;
  notes: Clip['notes'];
  startBar: number;
  lengthBars: number;
}

let capturing = false;
let originSeconds = 0;
const captured: MidiCaptureEvent[] = [];
let unsubscribe: (() => void) | null = null;

export function isMidiCapturing(): boolean {
  return capturing;
}

export function beginMidiCapture(): void {
  captured.length = 0;
  originSeconds = audioEngine.getTransportSeconds();
  capturing = true;
  unsubscribe?.();
  unsubscribe = subscribeMidiNotes((event) => {
    if (!capturing) return;
    captured.push({
      ...event,
      timeSeconds: Math.max(0, event.timeSeconds - originSeconds)
    });
    const trackId = currentArmedTrackId;
    if (trackId && event.type === 'on') {
      audioEngine.liveNoteOn(trackId, event.pitch, event.velocity);
    }
    if (trackId && event.type === 'off') {
      audioEngine.liveNoteOff(trackId, event.pitch);
    }
  });
}

let currentArmedTrackId: string | null = null;

export function setCaptureArmedTrack(trackId: string | null): void {
  currentArmedTrackId = trackId;
}

export function finishMidiCapture(project: MusicProject, track: Track, gridBars: number): MidiTakeResult {
  capturing = false;
  unsubscribe?.();
  unsubscribe = null;
  const bpm = project.bpm;
  const beats = parseBeatsPerBar(project.timeSignature);
  const notes = assembleRecordedNotes(captured, bpm, {
      quantizeStepTicks: gridBarsToStepTicks(gridBars, beats),
      quantizeStrength: 1
    });
  captured.length = 0;
  const maxTick = notes.reduce((m, n) => Math.max(m, n.startTick + n.durationTicks), 0);
  const lengthBars = Math.max(1, Math.ceil(maxTick / (beats * 480)));
  const startBar = 1;
  return { trackId: track.id, notes, startBar, lengthBars };
}

export function applyTakeToTrack(project: MusicProject, take: MidiTakeResult): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (track.id !== take.trackId) return track;
      const existing = track.clips[0];
      if (existing && existing.kind !== 'audio') {
        return {
          ...track,
          clips: track.clips.map((clip, index) =>
            index === 0
              ? {
                  ...clip,
                  notes: mergeRecordedNotes(clip.notes ?? [], take.notes),
                  lengthBars: Math.max(clip.lengthBars, take.lengthBars),
                  updatedAt: new Date().toISOString()
                }
              : clip
          )
        };
      }
      const clip: Clip = {
        id: `rec-${take.trackId.slice(0, 6)}-${Date.now().toString(16)}`.slice(0, 24),
        trackId: track.id,
        section: project.arrangement[0]?.type ?? 'verse',
        startBar: take.startBar,
        lengthBars: take.lengthBars,
        pattern: 'recorded',
        notes: take.notes,
        updatedAt: new Date().toISOString(),
        kind: 'midi'
      };
      return { ...track, clips: [...track.clips, clip] };
    })
  };
}
