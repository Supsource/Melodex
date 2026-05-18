import type { GenSong, GenTrack, GenClip, GenNote } from '../types';

/**
 * Convert core-music GenSong to the common MusicProject format
 * expected by audio engine and UI.
 */

const PPQ = 480;

function barsToTicks(bars: number): number {
  return Math.round(bars * PPQ * 4);
}

interface CommonMidiNoteEvent {
  id: string;
  pitch: number;
  startTick: number;
  durationTicks: number;
  velocity: number;
  channel: number;
}

interface CommonClip {
  id: string;
  trackId: string;
  sectionId?: string;
  section: string;
  startBar: number;
  barStart: number;
  lengthBars: number;
  barLength: number;
  pattern: string;
  notes: CommonMidiNoteEvent[];
  updatedAt: string;
}

interface CommonTrack {
  id: string;
  name: string;
  type: string;
  clips: CommonClip[];
  color: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
}

interface CommonArrangementSection {
  id: string;
  type: string;
  startBar: number;
  length: number;
}

interface CommonMusicProject {
  id: string;
  name: string;
  bpm: number;
  key: string;
  timeSignature: string;
  arrangement: CommonArrangementSection[];
  tracks: CommonTrack[];
  metadata: Record<string, unknown>;
  durationBars: number;
  createdAt: string;
  updatedAt: string;
}

function genNoteToMidiEvent(note: GenNote, clipStartBar: number, channel: number): CommonMidiNoteEvent {
  const timeInBars = note.startBeat / 4;
  const durationInBars = note.duration / 4;

  return {
    id: note.id ?? `evt-${note.startBeat}-${note.pitch}`,
    pitch: note.pitch,
    startTick: barsToTicks(timeInBars - (clipStartBar - 1)),
    durationTicks: Math.max(1, barsToTicks(durationInBars)),
    velocity: Math.max(1, Math.min(127, Math.round(note.velocity * 127))),
    channel: note.channel ?? channel,
  };
}

const TRACK_COLORS = [
  '#4FC3F7', '#81C784', '#FFB74D', '#E57373',
  '#BA68C8', '#64B5F6', '#4DB6AC', '#FF8A65',
];

export function genSongToMusicProject(song: GenSong, name?: string): CommonMusicProject {
  const tracks: CommonTrack[] = song.tracks.map((track, index) => {
    const clips: CommonClip[] = track.clips.map(clip => ({
      id: `${track.id}-${clip.sectionId}-${clip.startBar}`,
      trackId: track.id,
      sectionId: clip.sectionId,
      section: clip.sectionId ?? 'unknown',
      startBar: clip.startBar,
      barStart: clip.startBar,
      lengthBars: clip.length,
      barLength: clip.length,
      pattern: 'midi',
      notes: clip.notes.map(n => genNoteToMidiEvent(n, clip.startBar, track.channel)),
      updatedAt: new Date().toISOString(),
    }));

    return {
      id: track.id,
      name: track.name,
      type: track.type,
      clips,
      color: TRACK_COLORS[index % TRACK_COLORS.length] ?? '#4FC3F7',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
    };
  });

  const arrangement = buildArrangementFromClips(tracks);

  return {
    id: song.id,
    name: name ?? 'Generated Song',
    bpm: song.tempo,
    key: song.key,
    timeSignature: '4/4',
    arrangement,
    tracks,
    metadata: {},
    durationBars: song.totalBars,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function buildArrangementFromClips(tracks: CommonTrack[]): CommonArrangementSection[] {
  const sections = new Map<string, { startBar: number; length: number }>();

  for (const track of tracks) {
    for (const clip of track.clips) {
      if (!clip.sectionId) continue;
      const existing = sections.get(clip.sectionId);
      if (existing) {
        existing.startBar = Math.min(existing.startBar, clip.startBar);
        existing.length = Math.max(existing.length, clip.lengthBars);
      } else {
        sections.set(clip.sectionId, { startBar: clip.startBar, length: clip.lengthBars });
      }
    }
  }

  return Array.from(sections.entries())
    .map(([id, { startBar, length }], index) => ({
      id,
      type: id.replace(/-\d+$/, ''),
      startBar: startBar ?? 1,
      length: length ?? 4,
    }))
    .sort((a, b) => a.startBar - b.startBar);
}

export function convertToLegacyTrack(track: GenTrack): Record<string, unknown> {
  return {
    id: track.id,
    name: track.name,
    type: track.type,
    clips: track.clips.map(c => ({
      id: `${track.id}-${c.sectionId}-${c.startBar}`,
      trackId: track.id,
      sectionId: c.sectionId,
      startBar: c.startBar,
      lengthBars: c.length,
      pattern: 'midi',
      notes: c.notes.map(n => genNoteToMidiEvent(n, c.startBar, track.channel)),
      updatedAt: new Date().toISOString(),
    })),
    color: '#4FC3F7',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    channel: track.channel,
  };
}
