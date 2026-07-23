import type { GenSong, GenTrack, GenNote } from '../types';
import { defaultInstrumentForTrackType, isAudioInstrumentId } from '../../common/audio';
import type { TrackType } from '../../common/types';
import type { InstrumentId } from '../../audio/instruments/instrumentRegistry';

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
  instrumentId?: string;
  gmProgram?: number;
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

function genNoteToMidiEvent(note: GenNote, clipStartBar: number, channel: number, index: number): CommonMidiNoteEvent {
  const timeInBars = note.startBeat / 4;
  const durationInBars = note.duration / 4;

  return {
    id: note.id && note.id.length > 0 ? note.id : `evt-${clipStartBar}-${note.startBeat}-${note.pitch}-${index}`,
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

/** Map SongBrain palette types onto valid TrackType values. */
const TYPE_TO_TRACK_TYPE: Record<string, TrackType> = {
  drums: 'drums',
  kick: 'kick',
  snare: 'snare',
  hihat: 'hihat',
  clap: 'clap',
  perc: 'percussion',
  percussion: 'percussion',
  bass: 'bass',
  sub_bass: 'sub_bass',
  synth_bass: 'synth_bass',
  piano: 'piano',
  piano2: 'piano',
  electric_piano: 'electric_piano',
  organ: 'organ',
  guitar: 'guitar',
  acoustic_guitar: 'acoustic_guitar',
  electric_guitar: 'electric_guitar',
  strings: 'strings',
  violin: 'violin',
  cello: 'cello',
  pad: 'pads',
  pads: 'pads',
  texture2: 'ambient_pad',
  ambient_pad: 'ambient_pad',
  choir_pad: 'choir_pad',
  lead: 'lead',
  melody: 'lead',
  melody2: 'lead',
  synth: 'synth',
  synth_lead: 'synth_lead',
  pluck: 'pluck',
  arp: 'pluck',
  fx: 'fx',
  riser: 'riser',
  impact: 'impact',
  noise: 'noise',
  ambient: 'ambient',
  vocals: 'vocals',
  vocal: 'vocals',
  flute: 'flute',
  bansuri: 'bansuri',
  sitar: 'sitar',
  shehnai: 'lead',
  sarangi: 'strings',
  brass: 'other',
  woodwind: 'flute',
  woodwind2: 'flute',
  clarinet: 'flute',
  trumpet: 'lead',
  trombone: 'other',
  vibes: 'pluck',
  bell: 'pluck',
  harp: 'pluck',
  harmonium: 'organ',
};

/** Prefer specific registry IDs when the GM program is known. */
const GM_TO_INSTRUMENT: Partial<Record<number, InstrumentId>> = {
  0: 'grandPiano',
  2: 'jazzPiano',
  4: 'rhodes',
  5: 'hiphopKeys',
  9: 'pluck_harp',
  11: 'pluck_marimba',
  14: 'bellLead',
  15: 'pluck_crystal',
  16: 'organ',
  17: 'rockOrgan',
  19: 'organ',
  20: 'harmonium',
  24: 'guitar_nylon',
  25: 'guitar_acoustic',
  26: 'guitar_jazz',
  27: 'guitar_clean',
  29: 'distortedGuitar',
  30: 'leadElectricGuitar',
  32: 'uprightBass',
  33: 'bass_round',
  34: 'bass_finger',
  38: 'lofiSubBass',
  39: '808Bass',
  40: 'highStrings',
  42: 'lowStrings',
  46: 'pluck_harp',
  47: 'percussion_hand',
  48: 'stringEnsemble',
  49: 'stringEnsemble',
  50: 'stringEnsemble',
  52: 'maleChoir',
  54: 'femaleChoir',
  56: 'trumpet',
  57: 'trombone',
  59: 'cinematicBrass',
  60: 'hornEnsemble',
  61: 'cinematicBrass',
  62: 'cinematicBrass',
  64: 'saxophone',
  65: 'saxophone',
  66: 'saxophone',
  68: 'bansuriFlute',
  71: 'bansuriFlute',
  73: 'bansuriFlute',
  74: 'bansuriFlute',
  75: 'panFlute',
  80: 'synth_poly',
  81: 'supersawLead',
  88: 'ambientPad',
  89: 'darkPad',
  90: 'atmosPad',
  91: 'maleChoir',
  92: 'femaleChoir',
  94: 'shimmerPad',
  95: 'evolvingPad',
  98: 'bellLead',
  99: 'riser',
  100: 'fx_riser',
  104: 'sitar',
  110: 'sarangi',
  111: 'shehnai',
  116: 'dholak',
  122: 'oceanWaves',
};

const TYPE_TO_INSTRUMENT: Partial<Record<string, InstrumentId>> = {
  drums: 'drum_acoustic',
  kick: 'drum_acoustic',
  snare: 'drum_acoustic',
  hihat: 'drum_acoustic',
  clap: 'drum_acoustic',
  perc: 'dholak',
  percussion: 'percussion_shaker',
  bass: 'bass_round',
  sub_bass: 'bass_sub',
  piano: 'grandPiano',
  piano2: 'jazzPiano',
  pad: 'pad_warm',
  pads: 'pad_warm',
  texture2: 'ambientPad',
  choir_pad: 'maleChoir',
  melody: 'lead_bell',
  melody2: 'saxophone',
  lead: 'supersawLead',
  guitar: 'guitar_clean',
  acoustic_guitar: 'guitar_acoustic',
  electric_guitar: 'distortedGuitar',
  strings: 'stringEnsemble',
  violin: 'highStrings',
  cello: 'lowStrings',
  organ: 'organ',
  pluck: 'pluck_crystal',
  fx: 'fx_riser',
  riser: 'riser',
  impact: 'impactBoom',
  noise: 'fx_noise',
  trumpet: 'trumpet',
  trombone: 'trombone',
  vibes: 'pluck_marimba',
  bell: 'bellLead',
  harp: 'pluck_harp',
  vocal: 'femaleChoir',
  vocals: 'femaleChoir',
  sitar: 'sitar',
  shehnai: 'shehnai',
  sarangi: 'sarangi',
  harmonium: 'harmonium',
  brass: 'cinematicBrass',
  woodwind: 'bansuriFlute',
  woodwind2: 'bansuriFlute',
  clarinet: 'bansuriFlute',
  flute: 'bansuriFlute',
  bansuri: 'bansuriFlute',
  arp: 'pluckyLead',
};

export function resolveTrackInstrument(
  type: string,
  gmProgram: number,
): { trackType: TrackType; instrumentId: InstrumentId } {
  const trackType = TYPE_TO_TRACK_TYPE[type] ?? 'other';
  const isDrum =
    trackType === 'drums' ||
    trackType === 'kick' ||
    trackType === 'snare' ||
    trackType === 'hihat' ||
    trackType === 'clap' ||
    trackType === 'percussion';

  if (!isDrum) {
    const fromGm = GM_TO_INSTRUMENT[gmProgram];
    if (fromGm && isAudioInstrumentId(fromGm)) {
      return { trackType, instrumentId: fromGm };
    }
  }

  const fromType = TYPE_TO_INSTRUMENT[type];
  if (fromType && isAudioInstrumentId(fromType)) {
    return { trackType, instrumentId: fromType };
  }
  return { trackType, instrumentId: defaultInstrumentForTrackType(trackType) };
}

export function genSongToMusicProject(song: GenSong, name?: string): CommonMusicProject {
  const tracks: CommonTrack[] = song.tracks.map((track, index) => {
    const { trackType, instrumentId } = resolveTrackInstrument(track.type, track.gmProgram);
    const clips: CommonClip[] = track.clips.map((clip, clipIndex) => ({
      id: `${track.id}-${clip.sectionId ?? 'sec'}-${clip.startBar}-${clipIndex}`,
      trackId: track.id,
      sectionId: clip.sectionId,
      section: clip.sectionId ?? 'unknown',
      startBar: clip.startBar,
      barStart: clip.startBar,
      lengthBars: clip.length,
      barLength: clip.length,
      pattern: 'midi',
      notes: clip.notes.map((n, i) => genNoteToMidiEvent(n, clip.startBar, track.channel, i)),
      updatedAt: new Date().toISOString(),
    }));

    return {
      id: track.id,
      name: track.name,
      type: trackType,
      clips,
      color: TRACK_COLORS[index % TRACK_COLORS.length] ?? '#4FC3F7',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      instrumentId,
      gmProgram: track.gmProgram,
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
      if (!clip.sectionId || clip.sectionId.startsWith('trans-')) continue;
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
    .map(([id, { startBar, length }]) => ({
      id,
      type: id.replace(/-\d+$/, ''),
      startBar: startBar ?? 1,
      length: length ?? 4,
    }))
    .sort((a, b) => a.startBar - b.startBar);
}

export function convertToLegacyTrack(track: GenTrack): Record<string, unknown> {
  const { trackType, instrumentId } = resolveTrackInstrument(track.type, track.gmProgram);
  return {
    id: track.id,
    name: track.name,
    type: trackType,
    instrumentId,
    gmProgram: track.gmProgram,
    clips: track.clips.map((c, clipIndex) => ({
      id: `${track.id}-${c.sectionId ?? 'sec'}-${c.startBar}-${clipIndex}`,
      trackId: track.id,
      sectionId: c.sectionId,
      startBar: c.startBar,
      lengthBars: c.length,
      pattern: 'midi',
      notes: c.notes.map((n, i) => genNoteToMidiEvent(n, c.startBar, track.channel, i)),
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
