import type {
  SongIntent, SectionIntent, MotifIntent, InstrumentRole,
  TransitionIntent, EnergyPoint, SongBrainInput, SectionType,
  DominantRole, EmotionalArc
} from '../types';
import { deterministicInt, deterministicPick, deterministicUnit, deterministicRange } from '../prng';

const SECTION_PROTOTYPES: Record<SectionType, {
  energy: number; density: number; intensity: number; tension: number;
  minBars: number; maxBars: number; role: DominantRole;
}> = {
  intro:       { energy: 0.20, density: 0.25, intensity: 0.15, tension: 0.10, minBars: 4,  maxBars: 8,  role: 'build_up' },
  verse:       { energy: 0.48, density: 0.50, intensity: 0.45, tension: 0.30, minBars: 8,  maxBars: 16, role: 'build_up' },
  pre_chorus:  { energy: 0.68, density: 0.62, intensity: 0.72, tension: 0.72, minBars: 4,  maxBars: 8,  role: 'transition' },
  chorus:      { energy: 0.92, density: 0.88, intensity: 0.92, tension: 0.45, minBars: 8,  maxBars: 16, role: 'climax' },
  bridge:      { energy: 0.50, density: 0.42, intensity: 0.55, tension: 0.60, minBars: 4,  maxBars: 16, role: 'cooldown' },
  build:       { energy: 0.72, density: 0.58, intensity: 0.82, tension: 0.88, minBars: 4,  maxBars: 8,  role: 'build_up' },
  break:       { energy: 0.18, density: 0.18, intensity: 0.12, tension: 0.08, minBars: 2,  maxBars: 8,  role: 'cooldown' },
  drop:        { energy: 0.98, density: 0.92, intensity: 0.98, tension: 0.25, minBars: 8,  maxBars: 16, role: 'release' },
  interlude:   { energy: 0.28, density: 0.22, intensity: 0.22, tension: 0.18, minBars: 4,  maxBars: 8,  role: 'transition' },
  outro:       { energy: 0.18, density: 0.20, intensity: 0.12, tension: 0.08, minBars: 4,  maxBars: 8,  role: 'cooldown' },
};

// ---------------------------------------------------------------------------
// Genre-specific song structures — the single biggest upgrade for realism
// ---------------------------------------------------------------------------

const GENRE_STRUCTURES: Record<string, { type: SectionType; barsMin: number; barsMax: number }[][]> = {
  lofi: [
    [
      { type: 'intro', barsMin: 4, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 16 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 16 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'bridge', barsMin: 4, barsMax: 8 },
      { type: 'chorus', barsMin: 8, barsMax: 12 },
      { type: 'outro', barsMin: 4, barsMax: 8 },
    ],
    [
      { type: 'intro', barsMin: 8, barsMax: 8 },
      { type: 'verse', barsMin: 16, barsMax: 16 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'interlude', barsMin: 4, barsMax: 4 },
      { type: 'verse', barsMin: 8, barsMax: 16 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'outro', barsMin: 8, barsMax: 8 },
    ],
  ],
  hiphop: [
    [
      { type: 'intro', barsMin: 4, barsMax: 8 },
      { type: 'verse', barsMin: 16, barsMax: 16 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'verse', barsMin: 16, barsMax: 16 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'bridge', barsMin: 8, barsMax: 8 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'outro', barsMin: 4, barsMax: 8 },
    ],
  ],
  edm: [
    [
      { type: 'intro', barsMin: 8, barsMax: 16 },
      { type: 'build', barsMin: 8, barsMax: 8 },
      { type: 'drop', barsMin: 16, barsMax: 16 },
      { type: 'break', barsMin: 8, barsMax: 8 },
      { type: 'build', barsMin: 8, barsMax: 8 },
      { type: 'drop', barsMin: 16, barsMax: 16 },
      { type: 'outro', barsMin: 8, barsMax: 8 },
    ],
    [
      { type: 'intro', barsMin: 8, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 8 },
      { type: 'build', barsMin: 4, barsMax: 8 },
      { type: 'drop', barsMin: 16, barsMax: 16 },
      { type: 'break', barsMin: 4, barsMax: 8 },
      { type: 'build', barsMin: 4, barsMax: 8 },
      { type: 'drop', barsMin: 16, barsMax: 16 },
      { type: 'outro', barsMin: 4, barsMax: 8 },
    ],
  ],
  cinematic: [
    [
      { type: 'intro', barsMin: 8, barsMax: 16 },
      { type: 'verse', barsMin: 8, barsMax: 12 },
      { type: 'build', barsMin: 4, barsMax: 8 },
      { type: 'chorus', barsMin: 8, barsMax: 16 },
      { type: 'interlude', barsMin: 4, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 12 },
      { type: 'build', barsMin: 4, barsMax: 8 },
      { type: 'chorus', barsMin: 12, barsMax: 16 },
      { type: 'outro', barsMin: 8, barsMax: 12 },
    ],
  ],
  bollywood: [
    [
      { type: 'intro', barsMin: 4, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 12 },
      { type: 'pre_chorus', barsMin: 4, barsMax: 4 },
      { type: 'chorus', barsMin: 8, barsMax: 12 },
      { type: 'interlude', barsMin: 4, barsMax: 4 },
      { type: 'verse', barsMin: 8, barsMax: 12 },
      { type: 'pre_chorus', barsMin: 4, barsMax: 4 },
      { type: 'chorus', barsMin: 8, barsMax: 12 },
      { type: 'bridge', barsMin: 4, barsMax: 8 },
      { type: 'chorus', barsMin: 8, barsMax: 12 },
      { type: 'outro', barsMin: 4, barsMax: 4 },
    ],
  ],
  jazz: [
    [
      { type: 'intro', barsMin: 4, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 16 },
      { type: 'chorus', barsMin: 8, barsMax: 16 },
      { type: 'verse', barsMin: 8, barsMax: 16 },
      { type: 'bridge', barsMin: 8, barsMax: 8 },
      { type: 'chorus', barsMin: 8, barsMax: 16 },
      { type: 'outro', barsMin: 4, barsMax: 8 },
    ],
  ],
  ambient: [
    [
      { type: 'intro', barsMin: 8, barsMax: 16 },
      { type: 'verse', barsMin: 16, barsMax: 16 },
      { type: 'interlude', barsMin: 8, barsMax: 8 },
      { type: 'chorus', barsMin: 16, barsMax: 16 },
      { type: 'break', barsMin: 8, barsMax: 8 },
      { type: 'verse', barsMin: 16, barsMax: 16 },
      { type: 'outro', barsMin: 8, barsMax: 16 },
    ],
  ],
  rock: [
    [
      { type: 'intro', barsMin: 4, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 8 },
      { type: 'pre_chorus', barsMin: 4, barsMax: 4 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'verse', barsMin: 8, barsMax: 8 },
      { type: 'pre_chorus', barsMin: 4, barsMax: 4 },
      { type: 'chorus', barsMin: 8, barsMax: 8 },
      { type: 'bridge', barsMin: 8, barsMax: 8 },
      { type: 'chorus', barsMin: 8, barsMax: 12 },
      { type: 'outro', barsMin: 4, barsMax: 8 },
    ],
  ],
};

function getGenreStructure(genre: string, seed: string): { type: SectionType; barsMin: number; barsMax: number }[] {
  const templates = GENRE_STRUCTURES[genre] ?? GENRE_STRUCTURES.lofi!;
  return deterministicPick(`${seed}:structure`, templates);
}

function parseKey(key: string): { tonic: number; isMinor: boolean; scale: number[] } {
  const NOTE_MAP: Record<string, number> = {
    'C': 60, 'C#': 61, 'Db': 61, 'D': 62, 'D#': 63, 'Eb': 63,
    'E': 64, 'F': 65, 'F#': 66, 'Gb': 66, 'G': 67, 'G#': 68,
    'Ab': 68, 'A': 69, 'A#': 70, 'Bb': 70, 'B': 71,
  };
  const keyName = key.trim();
  const isMinor = /minor|min$/i.test(keyName);
  const rootName = keyName.replace(/\s+(minor|min|major|maj).*/i, '').trim();
  const tonic = NOTE_MAP[rootName] ?? 60;

  const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
  const scaleIntervals = isMinor ? MINOR_SCALE : MAJOR_SCALE;
  const scale = scaleIntervals.map(i => (tonic + i) % 12);

  return { tonic, isMinor, scale };
}

// ---------------------------------------------------------------------------
// Genre-specific instrument palettes — 20+ instruments in foundation/color/accent tiers
// ---------------------------------------------------------------------------

type PaletteInst = {
  type: string;
  name: string;
  gm: number;
  role: InstrumentRole['role'];
  octave: number;
  density: number;
};

const GENRE_INSTRUMENT_PALETTES: Record<string, {
  foundation: PaletteInst[];
  color: PaletteInst[];
  accent: PaletteInst[];
}> = {
  lofi: {
    foundation: [
      { type: 'drums', name: 'Lo-Fi Drums', gm: 0, role: 'rhythm', octave: 3, density: 1.0 },
      { type: 'perc', name: 'Shaker', gm: 116, role: 'rhythm', octave: 3, density: 0.55 },
      { type: 'bass', name: 'Warm Bass', gm: 33, role: 'bass', octave: 2, density: 1.0 },
      { type: 'sub_bass', name: 'Sub Bass', gm: 38, role: 'bass', octave: 1, density: 0.7 },
      { type: 'piano', name: 'Electric Piano', gm: 4, role: 'harmony', octave: 3, density: 0.85 },
      { type: 'guitar', name: 'Nylon Guitar', gm: 24, role: 'harmony', octave: 3, density: 0.55 },
      { type: 'pad', name: 'Warm Pad', gm: 89, role: 'texture', octave: 3, density: 0.45 },
    ],
    color: [
      { type: 'melody', name: 'Soft Lead', gm: 81, role: 'melody', octave: 4, density: 0.65 },
      { type: 'strings', name: 'Soft Strings', gm: 49, role: 'texture', octave: 3, density: 0.35 },
      { type: 'vibes', name: 'Vibraphone', gm: 11, role: 'melody', octave: 4, density: 0.4 },
      { type: 'bell', name: 'Bell', gm: 14, role: 'melody', octave: 5, density: 0.3 },
      { type: 'flute', name: 'Flute', gm: 73, role: 'melody', octave: 4, density: 0.4 },
      { type: 'texture2', name: 'Tape Atmosphere', gm: 99, role: 'texture', octave: 3, density: 0.25 },
      { type: 'organ', name: 'Soft Organ', gm: 16, role: 'harmony', octave: 3, density: 0.35 },
      { type: 'pluck', name: 'Pluck', gm: 11, role: 'harmony', octave: 4, density: 0.4 },
      { type: 'choir_pad', name: 'Soft Choir', gm: 52, role: 'texture', octave: 3, density: 0.3 },
    ],
    accent: [
      { type: 'fx', name: 'Vinyl Crackle', gm: 100, role: 'fx', octave: 4, density: 0.15 },
      { type: 'arp', name: 'Arp Bells', gm: 98, role: 'texture', octave: 5, density: 0.35 },
      { type: 'brass', name: 'Muted Brass', gm: 59, role: 'texture', octave: 3, density: 0.25 },
      { type: 'woodwind', name: 'Clarinet', gm: 71, role: 'melody', octave: 4, density: 0.3 },
      { type: 'riser', name: 'Soft Riser', gm: 99, role: 'fx', octave: 4, density: 0.2 },
      { type: 'kick', name: 'Side Perc', gm: 0, role: 'rhythm', octave: 3, density: 0.4 },
      { type: 'acoustic_guitar', name: 'Acoustic Strum', gm: 25, role: 'harmony', octave: 3, density: 0.4 },
    ],
  },
  hiphop: {
    foundation: [
      { type: 'drums', name: '808 Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.2 },
      { type: 'clap', name: 'Claps', gm: 0, role: 'rhythm', octave: 3, density: 0.7 },
      { type: 'bass', name: '808 Bass', gm: 39, role: 'bass', octave: 1, density: 1.0 },
      { type: 'sub_bass', name: 'Sub', gm: 38, role: 'bass', octave: 1, density: 0.8 },
      { type: 'piano', name: 'Keys', gm: 0, role: 'harmony', octave: 3, density: 0.8 },
      { type: 'pad', name: 'Dark Pad', gm: 91, role: 'texture', octave: 3, density: 0.4 },
      { type: 'melody', name: 'Flute Lead', gm: 73, role: 'melody', octave: 4, density: 0.65 },
    ],
    color: [
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 4, density: 0.4 },
      { type: 'bell', name: 'Bell', gm: 14, role: 'melody', octave: 5, density: 0.3 },
      { type: 'pluck', name: 'Plucky Lead', gm: 80, role: 'harmony', octave: 4, density: 0.45 },
      { type: 'organ', name: 'Organ', gm: 16, role: 'harmony', octave: 3, density: 0.35 },
      { type: 'guitar', name: 'Clean Guitar', gm: 27, role: 'harmony', octave: 3, density: 0.4 },
      { type: 'choir_pad', name: 'Choir Pad', gm: 52, role: 'texture', octave: 3, density: 0.3 },
      { type: 'texture2', name: 'Atmosphere', gm: 99, role: 'texture', octave: 3, density: 0.25 },
      { type: 'vibes', name: 'Vibes', gm: 11, role: 'melody', octave: 4, density: 0.35 },
      { type: 'lead', name: 'Trap Lead', gm: 81, role: 'melody', octave: 5, density: 0.5 },
    ],
    accent: [
      { type: 'fx', name: 'FX Hits', gm: 100, role: 'fx', octave: 4, density: 0.2 },
      { type: 'riser', name: 'Riser', gm: 99, role: 'fx', octave: 4, density: 0.25 },
      { type: 'brass', name: 'Horn Stab', gm: 61, role: 'texture', octave: 3, density: 0.3 },
      { type: 'vocal', name: 'Vocal Chop', gm: 54, role: 'melody', octave: 4, density: 0.3 },
      { type: 'arp', name: 'Arp', gm: 81, role: 'texture', octave: 4, density: 0.4 },
      { type: 'perc', name: 'Perc Loop', gm: 116, role: 'rhythm', octave: 3, density: 0.5 },
      { type: 'hihat', name: 'Open Hats', gm: 0, role: 'rhythm', octave: 3, density: 0.55 },
    ],
  },
  edm: {
    foundation: [
      { type: 'drums', name: 'EDM Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.3 },
      { type: 'kick', name: 'Kick Layer', gm: 0, role: 'rhythm', octave: 3, density: 1.0 },
      { type: 'bass', name: 'Synth Bass', gm: 39, role: 'bass', octave: 1, density: 1.0 },
      { type: 'sub_bass', name: 'Sub Bass', gm: 38, role: 'bass', octave: 1, density: 0.9 },
      { type: 'lead', name: 'Supersaw Lead', gm: 81, role: 'melody', octave: 5, density: 0.85 },
      { type: 'pad', name: 'Supersaw Pad', gm: 91, role: 'harmony', octave: 3, density: 0.75 },
      { type: 'pluck', name: 'Pluck Synth', gm: 80, role: 'harmony', octave: 4, density: 0.65 },
    ],
    color: [
      { type: 'arp', name: 'Arpeggio', gm: 81, role: 'texture', octave: 4, density: 0.55 },
      { type: 'melody', name: 'Square Lead', gm: 80, role: 'melody', octave: 5, density: 0.5 },
      { type: 'texture2', name: 'Sidechain Pad', gm: 89, role: 'texture', octave: 3, density: 0.45 },
      { type: 'choir_pad', name: 'Vocal Pad', gm: 91, role: 'texture', octave: 3, density: 0.35 },
      { type: 'bell', name: 'Festival Bell', gm: 98, role: 'melody', octave: 5, density: 0.35 },
      { type: 'piano', name: 'Stab Piano', gm: 0, role: 'harmony', octave: 4, density: 0.4 },
      { type: 'strings', name: 'Synth Strings', gm: 50, role: 'texture', octave: 3, density: 0.4 },
      { type: 'organ', name: 'Trance Organ', gm: 17, role: 'harmony', octave: 3, density: 0.35 },
      { type: 'vocal', name: 'Vocal Chops', gm: 54, role: 'melody', octave: 4, density: 0.35 },
    ],
    accent: [
      { type: 'fx', name: 'Risers/Impacts', gm: 100, role: 'fx', octave: 4, density: 0.3 },
      { type: 'riser', name: 'Noise Riser', gm: 99, role: 'fx', octave: 4, density: 0.35 },
      { type: 'impact', name: 'Impact', gm: 116, role: 'fx', octave: 3, density: 0.25 },
      { type: 'brass', name: 'Synth Brass', gm: 62, role: 'texture', octave: 3, density: 0.35 },
      { type: 'hihat', name: 'Hat Layer', gm: 0, role: 'rhythm', octave: 3, density: 0.6 },
      { type: 'snare', name: 'Snare Build', gm: 0, role: 'rhythm', octave: 3, density: 0.5 },
      { type: 'clap', name: 'Clap Layer', gm: 0, role: 'rhythm', octave: 3, density: 0.45 },
    ],
  },
  cinematic: {
    foundation: [
      { type: 'drums', name: 'Orchestral Perc', gm: 0, role: 'rhythm', octave: 3, density: 0.85 },
      { type: 'bass', name: 'Cello Bass', gm: 42, role: 'bass', octave: 2, density: 1.0 },
      { type: 'strings', name: 'String Ensemble', gm: 48, role: 'harmony', octave: 3, density: 0.95 },
      { type: 'melody', name: 'French Horn', gm: 60, role: 'melody', octave: 3, density: 0.7 },
      { type: 'pad', name: 'Choir', gm: 52, role: 'texture', octave: 3, density: 0.55 },
      { type: 'piano', name: 'Grand Piano', gm: 0, role: 'harmony', octave: 4, density: 0.65 },
      { type: 'brass', name: 'Brass Section', gm: 61, role: 'harmony', octave: 3, density: 0.55 },
    ],
    color: [
      { type: 'woodwind', name: 'Oboe', gm: 68, role: 'melody', octave: 4, density: 0.45 },
      { type: 'flute', name: 'Flute', gm: 73, role: 'melody', octave: 4, density: 0.4 },
      { type: 'violin', name: 'Solo Violin', gm: 40, role: 'melody', octave: 4, density: 0.5 },
      { type: 'cello', name: 'Cello Line', gm: 42, role: 'texture', octave: 2, density: 0.45 },
      { type: 'choir_pad', name: 'Choir Aahs', gm: 52, role: 'texture', octave: 3, density: 0.4 },
      { type: 'trumpet', name: 'Trumpet', gm: 56, role: 'melody', octave: 4, density: 0.4 },
      { type: 'texture2', name: 'Atmosphere', gm: 99, role: 'texture', octave: 3, density: 0.3 },
      { type: 'organ', name: 'Church Organ', gm: 19, role: 'harmony', octave: 3, density: 0.3 },
      { type: 'harp', name: 'Harp', gm: 46, role: 'harmony', octave: 4, density: 0.35 },
    ],
    accent: [
      { type: 'fx', name: 'Risers', gm: 100, role: 'fx', octave: 4, density: 0.25 },
      { type: 'riser', name: 'Cinematic Riser', gm: 99, role: 'fx', octave: 4, density: 0.3 },
      { type: 'impact', name: 'Boom', gm: 116, role: 'fx', octave: 2, density: 0.25 },
      { type: 'perc', name: 'Timpani', gm: 47, role: 'rhythm', octave: 2, density: 0.4 },
      { type: 'trombone', name: 'Trombone', gm: 57, role: 'texture', octave: 3, density: 0.35 },
      { type: 'bell', name: 'Orchestral Bells', gm: 14, role: 'melody', octave: 5, density: 0.25 },
      { type: 'woodwind2', name: 'Clarinet', gm: 71, role: 'melody', octave: 4, density: 0.3 },
    ],
  },
  bollywood: {
    foundation: [
      { type: 'drums', name: 'Tabla/Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.0 },
      { type: 'perc', name: 'Dholak', gm: 116, role: 'rhythm', octave: 3, density: 0.7 },
      { type: 'bass', name: 'Bass', gm: 34, role: 'bass', octave: 2, density: 1.0 },
      { type: 'harmonium', name: 'Harmonium', gm: 20, role: 'harmony', octave: 3, density: 0.9 },
      { type: 'melody', name: 'Bansuri', gm: 74, role: 'melody', octave: 4, density: 0.8 },
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 3, density: 0.65 },
      { type: 'pad', name: 'Tanpura Drone', gm: 89, role: 'texture', octave: 2, density: 0.4 },
    ],
    color: [
      { type: 'sitar', name: 'Sitar', gm: 104, role: 'melody', octave: 4, density: 0.55 },
      { type: 'guitar', name: 'Acoustic Guitar', gm: 24, role: 'harmony', octave: 3, density: 0.5 },
      { type: 'violin', name: 'Indian Violin', gm: 40, role: 'melody', octave: 4, density: 0.5 },
      { type: 'flute', name: 'Flute', gm: 73, role: 'melody', octave: 4, density: 0.4 },
      { type: 'choir_pad', name: 'Choir', gm: 52, role: 'texture', octave: 3, density: 0.35 },
      { type: 'piano', name: 'Piano', gm: 0, role: 'harmony', octave: 3, density: 0.45 },
      { type: 'pluck', name: 'Santoor', gm: 15, role: 'harmony', octave: 4, density: 0.4 },
      { type: 'bell', name: 'Temple Bells', gm: 14, role: 'melody', octave: 5, density: 0.25 },
      { type: 'shehnai', name: 'Shehnai', gm: 111, role: 'melody', octave: 4, density: 0.35 },
    ],
    accent: [
      { type: 'fx', name: 'Atmosphere FX', gm: 100, role: 'fx', octave: 4, density: 0.2 },
      { type: 'riser', name: 'Riser', gm: 99, role: 'fx', octave: 4, density: 0.2 },
      { type: 'brass', name: 'Brass Hit', gm: 61, role: 'texture', octave: 3, density: 0.3 },
      { type: 'clap', name: 'Hand Claps', gm: 0, role: 'rhythm', octave: 3, density: 0.45 },
      { type: 'hihat', name: 'Shaker Hats', gm: 0, role: 'rhythm', octave: 3, density: 0.5 },
      { type: 'sarangi', name: 'Sarangi', gm: 110, role: 'melody', octave: 4, density: 0.3 },
      { type: 'vocal', name: 'Vocal Texture', gm: 54, role: 'texture', octave: 4, density: 0.3 },
    ],
  },
  jazz: {
    foundation: [
      { type: 'drums', name: 'Jazz Kit', gm: 0, role: 'rhythm', octave: 3, density: 0.9 },
      { type: 'bass', name: 'Upright Bass', gm: 32, role: 'bass', octave: 2, density: 1.0 },
      { type: 'piano', name: 'Jazz Piano', gm: 2, role: 'harmony', octave: 3, density: 0.9 },
      { type: 'melody', name: 'Tenor Sax', gm: 66, role: 'melody', octave: 4, density: 0.75 },
      { type: 'guitar', name: 'Jazz Guitar', gm: 26, role: 'harmony', octave: 3, density: 0.55 },
      { type: 'hihat', name: 'Brush Hats', gm: 0, role: 'rhythm', octave: 3, density: 0.5 },
      { type: 'pad', name: 'Warm Pad', gm: 89, role: 'texture', octave: 3, density: 0.3 },
    ],
    color: [
      { type: 'trumpet', name: 'Trumpet', gm: 56, role: 'melody', octave: 4, density: 0.55 },
      { type: 'vibes', name: 'Vibes', gm: 11, role: 'texture', octave: 4, density: 0.45 },
      { type: 'trombone', name: 'Trombone', gm: 57, role: 'melody', octave: 3, density: 0.4 },
      { type: 'organ', name: 'Jazz Organ', gm: 17, role: 'harmony', octave: 3, density: 0.4 },
      { type: 'flute', name: 'Jazz Flute', gm: 73, role: 'melody', octave: 4, density: 0.35 },
      { type: 'clarinet', name: 'Clarinet', gm: 71, role: 'melody', octave: 4, density: 0.35 },
      { type: 'strings', name: 'String Quartet', gm: 48, role: 'texture', octave: 3, density: 0.3 },
      { type: 'bell', name: 'Glockenspiel', gm: 9, role: 'melody', octave: 5, density: 0.25 },
      { type: 'woodwind', name: 'Alto Sax', gm: 65, role: 'melody', octave: 4, density: 0.4 },
    ],
    accent: [
      { type: 'fx', name: 'Room Ambience', gm: 100, role: 'fx', octave: 4, density: 0.15 },
      { type: 'brass', name: 'Brass Section', gm: 61, role: 'texture', octave: 3, density: 0.35 },
      { type: 'perc', name: 'Congas', gm: 116, role: 'rhythm', octave: 3, density: 0.4 },
      { type: 'clap', name: 'Rimshots', gm: 0, role: 'rhythm', octave: 3, density: 0.35 },
      { type: 'piano2', name: 'Comp Piano', gm: 0, role: 'harmony', octave: 4, density: 0.4 },
      { type: 'melody2', name: 'Soprano Sax', gm: 64, role: 'melody', octave: 5, density: 0.3 },
      { type: 'acoustic_guitar', name: 'Nylon Comp', gm: 24, role: 'harmony', octave: 3, density: 0.35 },
    ],
  },
  ambient: {
    foundation: [
      { type: 'pad', name: 'Evolving Pad', gm: 89, role: 'texture', octave: 3, density: 0.55 },
      { type: 'bass', name: 'Sub Bass', gm: 39, role: 'bass', octave: 1, density: 0.6 },
      { type: 'melody', name: 'Bell Lead', gm: 14, role: 'melody', octave: 5, density: 0.35 },
      { type: 'texture2', name: 'Atmosphere', gm: 99, role: 'texture', octave: 3, density: 0.4 },
      { type: 'piano', name: 'Soft Piano', gm: 0, role: 'harmony', octave: 4, density: 0.45 },
      { type: 'strings', name: 'Soft Strings', gm: 49, role: 'texture', octave: 3, density: 0.4 },
      { type: 'choir_pad', name: 'Air Choir', gm: 52, role: 'texture', octave: 3, density: 0.35 },
    ],
    color: [
      { type: 'flute', name: 'Pan Flute', gm: 75, role: 'melody', octave: 4, density: 0.3 },
      { type: 'pluck', name: 'Harp Pluck', gm: 46, role: 'harmony', octave: 4, density: 0.35 },
      { type: 'organ', name: 'Pad Organ', gm: 16, role: 'harmony', octave: 3, density: 0.3 },
      { type: 'bell', name: 'Crystal Bell', gm: 98, role: 'melody', octave: 5, density: 0.25 },
      { type: 'violin', name: 'Soft Violin', gm: 40, role: 'melody', octave: 4, density: 0.3 },
      { type: 'guitar', name: 'Ambient Guitar', gm: 25, role: 'harmony', octave: 3, density: 0.3 },
      { type: 'arp', name: 'Slow Arp', gm: 81, role: 'texture', octave: 4, density: 0.3 },
      { type: 'woodwind', name: 'Soft Oboe', gm: 68, role: 'melody', octave: 4, density: 0.25 },
      { type: 'cello', name: 'Cello Drone', gm: 42, role: 'bass', octave: 2, density: 0.4 },
    ],
    accent: [
      { type: 'fx', name: 'Granular FX', gm: 100, role: 'fx', octave: 4, density: 0.25 },
      { type: 'riser', name: 'Wind Texture', gm: 99, role: 'fx', octave: 4, density: 0.2 },
      { type: 'noise', name: 'Noise Bed', gm: 122, role: 'fx', octave: 3, density: 0.15 },
      { type: 'impact', name: 'Soft Impact', gm: 116, role: 'fx', octave: 2, density: 0.15 },
      { type: 'perc', name: 'Soft Perc', gm: 116, role: 'rhythm', octave: 3, density: 0.25 },
      { type: 'vocal', name: 'Vocal Pad', gm: 54, role: 'texture', octave: 4, density: 0.25 },
      { type: 'harp', name: 'Harp Swells', gm: 46, role: 'harmony', octave: 4, density: 0.3 },
    ],
  },
  rock: {
    foundation: [
      { type: 'drums', name: 'Rock Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.2 },
      { type: 'bass', name: 'Electric Bass', gm: 33, role: 'bass', octave: 2, density: 1.0 },
      { type: 'guitar', name: 'Rhythm Guitar', gm: 29, role: 'harmony', octave: 3, density: 0.95 },
      { type: 'melody', name: 'Lead Guitar', gm: 30, role: 'melody', octave: 4, density: 0.75 },
      { type: 'electric_guitar', name: 'Distortion Guitar', gm: 30, role: 'harmony', octave: 3, density: 0.7 },
      { type: 'organ', name: 'Rock Organ', gm: 16, role: 'texture', octave: 3, density: 0.45 },
      { type: 'pad', name: 'Amp Pad', gm: 89, role: 'texture', octave: 3, density: 0.3 },
    ],
    color: [
      { type: 'piano', name: 'Piano', gm: 0, role: 'harmony', octave: 3, density: 0.5 },
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 3, density: 0.4 },
      { type: 'brass', name: 'Horn Section', gm: 61, role: 'texture', octave: 3, density: 0.4 },
      { type: 'choir_pad', name: 'Backing Vocals', gm: 52, role: 'texture', octave: 3, density: 0.35 },
      { type: 'acoustic_guitar', name: 'Acoustic', gm: 25, role: 'harmony', octave: 3, density: 0.45 },
      { type: 'lead', name: 'Synth Lead', gm: 81, role: 'melody', octave: 5, density: 0.4 },
      { type: 'pluck', name: 'Clean Pluck', gm: 27, role: 'harmony', octave: 4, density: 0.35 },
      { type: 'hihat', name: 'Hat Layer', gm: 0, role: 'rhythm', octave: 3, density: 0.55 },
      { type: 'snare', name: 'Snare Layer', gm: 0, role: 'rhythm', octave: 3, density: 0.5 },
    ],
    accent: [
      { type: 'fx', name: 'Amp FX', gm: 100, role: 'fx', octave: 4, density: 0.2 },
      { type: 'riser', name: 'Noise Sweep', gm: 99, role: 'fx', octave: 4, density: 0.25 },
      { type: 'trumpet', name: 'Trumpet', gm: 56, role: 'melody', octave: 4, density: 0.3 },
      { type: 'perc', name: 'Tambourine', gm: 116, role: 'rhythm', octave: 3, density: 0.4 },
      { type: 'clap', name: 'Claps', gm: 0, role: 'rhythm', octave: 3, density: 0.4 },
      { type: 'melody2', name: 'Harmony Guitar', gm: 29, role: 'melody', octave: 4, density: 0.4 },
      { type: 'sub_bass', name: 'Sub', gm: 38, role: 'bass', octave: 1, density: 0.5 },
    ],
  },
};

function pushPaletteInst(
  roles: InstrumentRole[],
  inst: PaletteInst,
  priority: number,
): void {
  const layerIndex = roles.filter((r) => r.role === inst.role).length;
  roles.push({
    trackId: `track-${roles.length}`,
    name: inst.name,
    type: inst.type,
    gmProgram: inst.gm,
    role: inst.role,
    octave: inst.octave,
    densityMultiplier: inst.density,
    priority,
    layerIndex,
  });
}

function pickUniqueBySeed<T>(items: T[], seed: string, count: number): T[] {
  if (items.length === 0 || count <= 0) return [];
  const order = items
    .map((item, index) => ({ item, index, rank: deterministicUnit(`${seed}:pick-${index}`) }))
    .sort((a, b) => a.rank - b.rank);
  return order.slice(0, Math.min(count, order.length)).map((o) => o.item);
}

function buildInstrumentRoles(genre: string, _sections: SectionIntent[], seed: string): InstrumentRole[] {
  const palette = GENRE_INSTRUMENT_PALETTES[genre] ?? GENRE_INSTRUMENT_PALETTES.lofi!;
  const roles: InstrumentRole[] = [];

  // Foundation: always include all
  for (let i = 0; i < palette.foundation.length; i++) {
    pushPaletteInst(roles, palette.foundation[i]!, 0);
  }

  // Color: take all (8–10)
  for (let i = 0; i < palette.color.length; i++) {
    pushPaletteInst(roles, palette.color[i]!, 1);
  }

  // Accent: shuffle then take 6–8 unique
  const accentCount = Math.min(
    palette.accent.length,
    deterministicInt(`${seed}:accent-count`, 6, Math.min(8, palette.accent.length)),
  );
  const accents = pickUniqueBySeed(palette.accent, `${seed}:accents`, accentCount);
  for (let i = 0; i < accents.length; i++) {
    pushPaletteInst(roles, accents[i]!, 2);
  }

  return roles;
}

// ---------------------------------------------------------------------------
// Motif generation — musically constrained, singable intervals
// ---------------------------------------------------------------------------

function buildMotifs(intent: { seed: string; tempo: number; key: string; genre: string; isMinor: boolean }): MotifIntent[] {
  const motifs: MotifIntent[] = [];
  const numMotifs = deterministicInt(`${intent.seed}:num-motifs`, 2, 4);

  const SINGABLE_INTERVALS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 7];
  const RHYTHMIC_CELLS = [
    [1, 1, 0.5, 0.5, 1],
    [0.5, 0.5, 1, 1, 1],
    [1, 0.5, 0.5, 2],
    [2, 1, 0.5, 0.5],
    [1, 1, 1, 1],
    [0.5, 1, 0.5, 1, 1],
    [1.5, 0.5, 1, 1],
    [0.5, 0.5, 0.5, 0.5, 1, 1],
  ];

  for (let i = 0; i < numMotifs; i++) {
    const cellIdx = deterministicInt(`${intent.seed}:cell-${i}`, 0, RHYTHMIC_CELLS.length - 1);
    const rhythm = [...(RHYTHMIC_CELLS[cellIdx] ?? [1, 1, 1, 1])];
    const length = rhythm.length;

    const intervals: number[] = [];
    let cumulative = 0;
    const maxRange = i === 0 ? 7 : 10; // primary motif stays compact

    for (let j = 0; j < length; j++) {
      const step = deterministicPick(`${intent.seed}:motif-step-${i}-${j}`, SINGABLE_INTERVALS);
      if (Math.abs(cumulative + step) <= maxRange) {
        intervals.push(step);
        cumulative += step;
      } else {
        const correction = cumulative > 0 ? -2 : 2;
        intervals.push(correction);
        cumulative += correction;
      }
    }

    const contours: ('ascending' | 'descending' | 'arch' | 'wave' | 'jagged')[] = ['ascending', 'descending', 'arch', 'wave', 'jagged'];
    const contour = deterministicPick(`${intent.seed}:contour-${i}`, contours);

    motifs.push({
      id: `motif-${i}`,
      intervals,
      rhythm,
      contour,
      phraseLength: 2,
      seed: deterministicInt(`${intent.seed}:motif-seed-${i}`, 0, 999999),
    });
  }

  return motifs;
}

// ---------------------------------------------------------------------------
// Energy curve with smooth interpolation and section-aware shaping
// ---------------------------------------------------------------------------

function buildEnergyCurve(sections: SectionIntent[], totalBars: number, seed: string): EnergyPoint[] {
  const curve: EnergyPoint[] = [];

  for (const section of sections) {
    for (let i = 0; i < section.length; i++) {
      const bar = section.startBar + i;
      const phase = section.length > 1 ? i / (section.length - 1) : 0.5;
      let energy = section.energy;
      let density = section.density;
      let tension = section.harmonicTension;

      switch (section.dominantRole) {
        case 'build_up': {
          const ramp = Math.pow(phase, 0.8);
          energy = section.energy * 0.7 + section.energy * 0.3 * ramp;
          tension = section.harmonicTension * 0.6 + section.harmonicTension * 0.4 * ramp;
          density = section.density * 0.7 + section.density * 0.3 * ramp;
          break;
        }
        case 'climax': {
          const swell = Math.sin(phase * Math.PI);
          energy = section.energy * 0.85 + section.energy * 0.15 * swell;
          density = section.density * 0.9 + section.density * 0.1 * swell;
          tension = section.harmonicTension * (1 - phase * 0.3);
          break;
        }
        case 'release': {
          energy = section.energy * (1 - phase * 0.2);
          tension = section.harmonicTension * 0.3;
          density = section.density * (1 - phase * 0.15);
          break;
        }
        case 'cooldown': {
          const decay = Math.pow(1 - phase, 0.6);
          energy = section.energy * decay;
          density = section.density * decay;
          tension = section.harmonicTension * decay;
          break;
        }
        case 'transition': {
          const rise = Math.pow(phase, 1.5);
          energy = section.energy * 0.6 + section.energy * 0.4 * rise;
          tension = section.harmonicTension * 0.5 + section.harmonicTension * 0.5 * rise;
          density = section.density * 0.8 + section.density * 0.2 * rise;
          break;
        }
      }

      curve.push({
        bar,
        energy: Math.min(1, Math.max(0, energy)),
        density: Math.min(1, Math.max(0, density)),
        tension: Math.min(1, Math.max(0, tension)),
      });
    }
  }
  return curve;
}

function buildSectionIntents(
  structure: { type: SectionType; barsMin: number; barsMax: number }[],
  seed: string,
  durationBars?: number
): SectionIntent[] {
  let startBar = 1;
  const sectionOccurrences: Record<string, number> = {};

  const rawSections = structure.map((entry, index) => {
    const bars = deterministicInt(`${seed}:bars-${index}`, entry.barsMin, entry.barsMax);
    // Round to nearest 4-bar phrase for musical phrasing
    const roundedBars = Math.max(entry.barsMin, Math.round(bars / 4) * 4 || 4);
    return { ...entry, bars: roundedBars };
  });

  // Scale to fit target duration if specified
  if (durationBars && durationBars > 0) {
    const totalRaw = rawSections.reduce((sum, s) => sum + s.bars, 0);
    const scale = durationBars / totalRaw;
    if (scale < 0.7 || scale > 1.4) {
      for (const s of rawSections) {
        s.bars = Math.max(4, Math.round(s.bars * scale / 4) * 4);
      }
    }
  }

  return rawSections.map((entry, index) => {
    const proto = SECTION_PROTOTYPES[entry.type];
    const occurrence = sectionOccurrences[entry.type] ?? 0;
    sectionOccurrences[entry.type] = occurrence + 1;

    // Later occurrences of a section type get slight energy boost for progression
    const progressionBoost = occurrence * 0.05;
    const variance = deterministicRange(`${seed}:section-var-${index}`, -0.06, 0.06);

    const section: SectionIntent = {
      id: `${entry.type}-${index}`,
      type: entry.type,
      index,
      startBar,
      length: entry.bars,
      energy: Math.min(1, Math.max(0, proto.energy + variance + progressionBoost)),
      density: Math.min(1, Math.max(0, proto.density + variance * 0.7 + progressionBoost * 0.5)),
      intensity: Math.min(1, Math.max(0, proto.intensity + variance * 0.5 + progressionBoost)),
      harmonicTension: Math.min(1, Math.max(0, proto.tension + variance * 0.3)),
      dominantRole: proto.role,
      transitionIn: index > 0 ? `${structure[index - 1]?.type ?? 'unknown'}-${index - 1}` : null,
      transitionOut: index < structure.length - 1 ? `${structure[index + 1]?.type ?? 'unknown'}-${index + 1}` : null,
    };
    startBar += entry.bars;
    return section;
  });
}

// ---------------------------------------------------------------------------
// Transition planning — intelligent based on energy differential
// ---------------------------------------------------------------------------

function buildTransitions(sections: SectionIntent[], seed: string): TransitionIntent[] {
  const transitions: TransitionIntent[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const from = sections[i];
    const to = sections[i + 1];
    if (!from || !to) continue;

    const energyJump = to.energy - from.energy;
    const tensionJump = to.harmonicTension - from.harmonicTension;
    let type: TransitionIntent['type'] = 'cut';
    let lengthBars = 0;
    let intensity = 0.5;

    if (to.type === 'drop') {
      type = 'drop';
      lengthBars = 1;
      intensity = 1.0;
    } else if (to.type === 'chorus') {
      type = 'buildup';
      lengthBars = deterministicInt(`${seed}:trans-length-${i}`, 1, 2);
      intensity = 0.85;
    } else if (energyJump > 0.35) {
      type = 'buildup';
      lengthBars = deterministicInt(`${seed}:trans-length-${i}`, 1, 2);
      intensity = 0.75 + energyJump * 0.25;
    } else if (energyJump < -0.35) {
      type = 'breakdown';
      lengthBars = 1;
      intensity = 0.55;
    } else if (to.type === 'pre_chorus') {
      type = 'lift';
      lengthBars = 1;
      intensity = 0.7;
    } else if (from.type === 'chorus' && (to.type === 'verse' || to.type === 'bridge')) {
      type = 'crossfade';
      lengthBars = 1;
      intensity = 0.4;
    } else if (from.type === 'break' || from.type === 'interlude') {
      type = 'lift';
      lengthBars = 1;
      intensity = 0.6;
    } else if (Math.abs(energyJump) > 0.15) {
      type = 'fill';
      lengthBars = 1;
      intensity = 0.5;
    } else {
      type = 'cut';
      lengthBars = 0;
      intensity = 0;
    }

    transitions.push({
      id: `trans-${from.id}-to-${to.id}`,
      fromSection: from.id,
      toSection: to.id,
      type,
      lengthBars,
      intensity,
    });
  }
  return transitions;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function buildSongIntent(input: SongBrainInput): SongIntent {
  const seed = input.seed?.toString() ?? `song-${Date.now()}`;
  const token = `${seed}:main`;
  const { tonic, isMinor, scale } = parseKey(input.key);

  const structure = getGenreStructure(input.genre, token);
  const sections = buildSectionIntents(structure, token, input.durationBars);
  const totalBars = sections.reduce((sum, s) => sum + s.length, 0);
  const energyCurve = buildEnergyCurve(sections, totalBars, token);
  const motifs = buildMotifs({ seed: token, tempo: input.tempo, key: input.key, genre: input.genre, isMinor });
  const instrumentRoles = buildInstrumentRoles(input.genre, sections, token);
  const transitions = buildTransitions(sections, token);

  const arcs: EmotionalArc[] = ['dark_to_bright', 'bright_to_dark', 'steady', 'wave', 'climax'];
  const arcIdx = deterministicInt(`${token}:emotional-arc`, 0, arcs.length - 1);
  const selectedArc = arcs[arcIdx] ?? 'steady';

  return {
    id: `song-${seed}`,
    tempo: input.tempo,
    key: input.key,
    tonic,
    isMinor,
    scale,
    timeSignature: [4, 4],
    emotionalArc: selectedArc,
    sections,
    motifs,
    instrumentRoles,
    transitions,
    energyCurve,
    totalBars,
    seed: deterministicInt(`${token}:song-seed`, 0, 999999),
    genre: input.genre,
    mood: input.mood,
  };
}

export function getEnergyAtBar(intent: SongIntent, bar: number): number {
  const point = intent.energyCurve.find(p => p.bar === bar);
  if (point) return point.energy;
  const sorted = [...intent.energyCurve].sort((a, b) => a.bar - b.bar);
  for (let i = 0; i < sorted.length - 1; i++) {
    const current = sorted[i];
    const next = sorted[i + 1];
    if (current && next && current.bar <= bar && next.bar >= bar) {
      const t = (bar - current.bar) / (next.bar - current.bar) || 0;
      return current.energy + (next.energy - current.energy) * t;
    }
  }
  return 0.5;
}

export function getDensityAtBar(intent: SongIntent, bar: number): number {
  const point = intent.energyCurve.find(p => p.bar === bar);
  if (point) return point.density;
  return 0.5;
}

export function getSectionForBar(intent: SongIntent, bar: number): SectionIntent | undefined {
  return intent.sections.find(s => bar >= s.startBar && bar < s.startBar + s.length);
}

export function getSectionEnergy(intent: SongIntent, sectionId: string): number {
  const section = intent.sections.find(s => s.id === sectionId);
  return section?.energy ?? 0.5;
}
