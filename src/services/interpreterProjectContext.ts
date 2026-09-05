import { ticksToBars } from '../common/clips';
import { getTrackClips } from '../common/tracks';
import type { ArrangementSection, JsonValue, MusicProject, Track, TrackType } from '../common/types';
import { inferTrackRole } from '../musicEngine/trackReference';

export interface InterpreterClipOccupancy {
  sectionId?: string;
  section?: string;
  startBar: number;
  length: number;
  noteCount: number;
}

export interface InterpreterTrackContext {
  id: string;
  name: string;
  type: TrackType;
  role: string;
  muted: boolean;
  noteCount: number;
  occupancy: InterpreterClipOccupancy[];
}

export interface InterpreterProjectContext {
  name: string;
  bpm: number;
  key: string;
  timeSignature: string;
  durationBars: number;
  style?: JsonValue;
  mood?: JsonValue;
  intensity?: JsonValue;
  noteDensity?: JsonValue;
  chordProgression?: JsonValue;
  arrangement: Array<{
    id: string;
    type: ArrangementSection;
    startBar: number;
    endBar: number;
    length: number;
  }>;
  tracks: InterpreterTrackContext[];
  layersByType: Record<string, Array<{ id: string; name: string }>>;
  occupancyBySection: Record<string, Array<{ trackId: string; name: string; type: TrackType; noteCount: number }>>;
}

function trackRole(track: Track): string {
  if (track.role) {
    return track.role;
  }
  if (track.type === 'lead' || track.type === 'synth_lead' || /\b(melody|lead)\b/i.test(track.name)) {
    return 'melody';
  }
  return inferTrackRole(track.name).trackType === 'other' ? track.type : inferTrackRole(track.name).trackType;
}

export function buildInterpreterProjectContext(project: MusicProject): InterpreterProjectContext {
  const tracks: InterpreterTrackContext[] = project.tracks.map((track) => {
    const clips = getTrackClips(track);
    const occupancy = clips.map((clip) => ({
      ...(clip.sectionId ? { sectionId: clip.sectionId } : {}),
      ...(clip.section ? { section: clip.section } : {}),
      startBar: clip.startBar,
      length: clip.length ?? clip.lengthBars ?? 1,
      noteCount: clip.notes.length,
    }));
    return {
      id: track.id,
      name: track.name,
      type: track.type,
      role: trackRole(track),
      muted: track.muted,
      noteCount: clips.reduce((sum, clip) => sum + clip.notes.length, 0),
      occupancy,
    };
  });

  const layersByType: Record<string, Array<{ id: string; name: string }>> = {};
  for (const track of tracks) {
    const bucket = layersByType[track.type] ?? [];
    bucket.push({ id: track.id, name: track.name });
    layersByType[track.type] = bucket;
  }

  const occupancyBySection: InterpreterProjectContext['occupancyBySection'] = {};
  for (const section of project.arrangement) {
    const occupants: Array<{ trackId: string; name: string; type: TrackType; noteCount: number }> = [];
    for (const track of tracks) {
      const notesInSection = track.occupancy
        .filter((clip) => clip.sectionId === section.id || clip.section === section.type)
        .reduce((sum, clip) => sum + clip.noteCount, 0);
      if (notesInSection > 0) {
        occupants.push({
          trackId: track.id,
          name: track.name,
          type: track.type,
          noteCount: notesInSection,
        });
      }
    }
    occupancyBySection[section.id] = occupants;
  }

  const meta = project.metadata ?? {};
  return {
    name: project.name,
    bpm: project.bpm,
    key: project.key,
    timeSignature: project.timeSignature,
    durationBars: project.durationBars ?? 16,
    ...(meta.style !== undefined ? { style: meta.style } : {}),
    ...(meta.mood !== undefined ? { mood: meta.mood } : {}),
    ...(typeof meta.intensity === 'number' ? { intensity: meta.intensity } : {}),
    ...(typeof meta.noteDensity === 'number' ? { noteDensity: meta.noteDensity } : {}),
    ...(Array.isArray(meta.chordProgression) ? { chordProgression: meta.chordProgression } : {}),
    arrangement: project.arrangement.map((section) => ({
      id: section.id,
      type: section.type,
      startBar: section.startBar,
      endBar: section.startBar + section.length,
      length: section.length,
    })),
    tracks,
    layersByType,
    occupancyBySection,
  };
}

export function noteAbsStartBar(startTick: number, clipStartBar: number): number {
  return clipStartBar + ticksToBars(startTick);
}
