import { ticksToBars } from '../common/clips';
import { getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MidiNoteEvent, MusicProject, Track } from '../common/types';
import { inferTrackRole } from '../musicEngine/trackReference';
import { isSitarTrack } from '../music/generators/sitar';
import { isAcousticGuitarTrack } from '../music/generators/acousticGuitar';
import type { BarRange } from './types';

export function noteAbsStartBar(startTick: number, clipStartBar: number): number {
  return clipStartBar + ticksToBars(startTick);
}

export function noteInBarRange(startTick: number, clipStartBar: number, range: BarRange): boolean {
  const start = noteAbsStartBar(startTick, clipStartBar);
  return start >= range.startBar && start < range.endBar;
}

export function noteSignature(note: MidiNoteEvent): string {
  return `${note.pitch}:${note.startTick}:${note.durationTicks}:${note.velocity}`;
}

export function trackNoteSignature(track: Track, range?: BarRange): string {
  const clips = getTrackClips(track);
  const keys: string[] = [];
  for (const clip of clips) {
    for (const note of clip.notes) {
      if (range && !noteInBarRange(note.startTick, getClipStartBar(clip), range)) {
        continue;
      }
      keys.push(`${clip.startBar}:${noteSignature(note)}`);
    }
  }
  return keys.sort().join('|');
}

export function isBassTrackType(type: string | undefined): boolean {
  return type === 'bass' || type === 'sub_bass' || type === 'synth_bass';
}

export function resolvedTrackRole(track: Track): string {
  if (isSitarTrack(track)) {
    return track.role || 'lead';
  }
  if (isAcousticGuitarTrack(track)) {
    return track.role === 'lead' || track.role === 'melody' ? 'lead' : 'harmony';
  }
  if (track.role) {
    return track.role;
  }
  if (track.type === 'lead' || track.type === 'synth_lead' || /\b(melody|lead)\b/i.test(track.name)) {
    return 'melody';
  }
  if (isBassTrackType(track.type)) {
    return 'bass';
  }
  if (
    track.type === 'piano' ||
    track.type === 'electric_piano' ||
    track.type === 'pads' ||
    track.type === 'strings' ||
    track.type === 'organ'
  ) {
    return 'harmony';
  }
  if (track.type === 'drums' || track.type === 'percussion' || track.type === 'kick' || track.type === 'snare' || track.type === 'hihat') {
    return 'drums';
  }
  const inferred = inferTrackRole(track.name).trackType;
  if (inferred === 'lead') return 'melody';
  if (inferred === 'bass') return 'bass';
  if (inferred === 'piano' || inferred === 'pads' || inferred === 'strings') return 'harmony';
  if (inferred === 'drums' || inferred === 'percussion') return 'drums';
  return inferred === 'other' ? track.type : inferred;
}

export function isCounterMelodyTrack(track: Track): boolean {
  return Boolean(track.isSecondaryMelody) || /counter/i.test(track.name);
}

export function tracksMatchingRole(project: MusicProject, role: string): Track[] {
  const wanted = role.toLowerCase();
  const melody = wanted === 'melody' || wanted === 'lead';
  const bass = wanted === 'bass';
  const harmony = wanted === 'harmony' || wanted === 'chords';
  const drums = wanted === 'drums' || wanted === 'rhythm';
  return project.tracks.filter((track) => {
    const resolved = resolvedTrackRole(track).toLowerCase();
    if (melody) return resolved === 'melody' || resolved === 'lead';
    if (bass) return resolved === 'bass';
    if (harmony) return resolved === 'harmony';
    if (drums) return resolved === 'drums' || resolved === 'rhythm';
    return resolved === wanted || track.type.toLowerCase() === wanted;
  });
}

export function cloneProject<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
