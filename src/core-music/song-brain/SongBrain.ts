import type {
  SongIntent, SectionIntent, MotifIntent, InstrumentRole,
  TransitionIntent, EnergyPoint, SongBrainInput, SectionType,
  DominantRole, EmotionalArc
} from '../types';
import { deterministicInt, deterministicPick, deterministicUnit, deterministicRange } from '../prng';
import { SongBrain, createSongStructurePlan } from './SongBrainPlanner';
import { HookBrain } from '../hook-brain/HookBrain';
import { HarmonyBrain } from '../harmony-brain/HarmonyBrain';
import { RhythmBrain } from '../rhythm-brain/RhythmBrain';
import { ArrangementBrain } from '../arrangement-brain/ArrangementBrain';
import { MotifEngine } from '../motif-engine/MotifEngine';
import { ProductionBrain } from '../production-brain/ProductionBrain';
export { SongBrain, createSongStructurePlan, HookBrain, HarmonyBrain, RhythmBrain, ArrangementBrain, MotifEngine, ProductionBrain };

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
// Genre-specific instrument palettes — significantly expanded
// ---------------------------------------------------------------------------

const GENRE_INSTRUMENT_PALETTES: Record<string, {
  core: { type: string; name: string; gm: number; role: InstrumentRole['role']; octave: number; density: number }[];
  optional: { type: string; name: string; gm: number; role: InstrumentRole['role']; octave: number; density: number }[];
}> = {
  lofi: {
    core: [
      { type: 'drums', name: 'Drums', gm: 0, role: 'rhythm', octave: 3, density: 1.0 },
      { type: 'bass', name: 'Bass', gm: 33, role: 'bass', octave: 2, density: 1.0 },
      { type: 'piano', name: 'Electric Piano', gm: 4, role: 'harmony', octave: 3, density: 0.55 },
      { type: 'pad', name: 'Warm Pad', gm: 89, role: 'texture', octave: 3, density: 0.7 },
    ],
    optional: [
      { type: 'melody', name: 'Synth Lead', gm: 81, role: 'melody', octave: 4, density: 0.45 },
      { type: 'guitar', name: 'Nylon Guitar', gm: 24, role: 'harmony', octave: 3, density: 0.5 },
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 3, density: 0.3 },
      { type: 'vibes', name: 'Vibraphone', gm: 11, role: 'melody', octave: 4, density: 0.4 },
      { type: 'fx', name: 'Vinyl Crackle', gm: 100, role: 'fx', octave: 4, density: 0.15 },
    ],
  },
  hiphop: {
    core: [
      { type: 'drums', name: '808 Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.2 },
      { type: 'bass', name: '808 Bass', gm: 39, role: 'bass', octave: 1, density: 1.0 },
      { type: 'piano', name: 'Piano', gm: 0, role: 'harmony', octave: 3, density: 0.8 },
      { type: 'melody', name: 'Flute Lead', gm: 73, role: 'melody', octave: 4, density: 0.7 },
      { type: 'pad', name: 'Dark Pad', gm: 91, role: 'texture', octave: 3, density: 0.35 },
    ],
    optional: [
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 4, density: 0.4 },
      { type: 'bell', name: 'Bell', gm: 14, role: 'melody', octave: 5, density: 0.3 },
      { type: 'fx', name: 'FX', gm: 100, role: 'fx', octave: 4, density: 0.2 },
    ],
  },
  edm: {
    core: [
      { type: 'drums', name: 'EDM Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.3 },
      { type: 'bass', name: 'Synth Bass', gm: 39, role: 'bass', octave: 1, density: 1.0 },
      { type: 'lead', name: 'Supersaw Lead', gm: 81, role: 'melody', octave: 5, density: 0.8 },
      { type: 'pad', name: 'Supersaw Pad', gm: 91, role: 'harmony', octave: 3, density: 0.7 },
      { type: 'pluck', name: 'Pluck Synth', gm: 80, role: 'harmony', octave: 4, density: 0.6 },
    ],
    optional: [
      { type: 'arp', name: 'Arpeggio', gm: 81, role: 'texture', octave: 4, density: 0.5 },
      { type: 'fx', name: 'Risers/Impacts', gm: 100, role: 'fx', octave: 4, density: 0.25 },
      { type: 'vocal', name: 'Vocal Chops', gm: 54, role: 'melody', octave: 4, density: 0.3 },
    ],
  },
  cinematic: {
    core: [
      { type: 'drums', name: 'Orchestral Percussion', gm: 0, role: 'rhythm', octave: 3, density: 0.8 },
      { type: 'bass', name: 'Cello Bass', gm: 42, role: 'bass', octave: 2, density: 1.0 },
      { type: 'strings', name: 'String Ensemble', gm: 49, role: 'harmony', octave: 3, density: 0.9 },
      { type: 'melody', name: 'French Horn', gm: 60, role: 'melody', octave: 3, density: 0.7 },
      { type: 'pad', name: 'Choir', gm: 52, role: 'texture', octave: 3, density: 0.5 },
    ],
    optional: [
      { type: 'piano', name: 'Grand Piano', gm: 0, role: 'harmony', octave: 4, density: 0.6 },
      { type: 'brass', name: 'Brass Section', gm: 61, role: 'texture', octave: 3, density: 0.5 },
      { type: 'woodwind', name: 'Oboe', gm: 68, role: 'melody', octave: 4, density: 0.4 },
      { type: 'fx', name: 'Risers', gm: 100, role: 'fx', octave: 4, density: 0.2 },
    ],
  },
  bollywood: {
    core: [
      { type: 'drums', name: 'Tabla/Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.0 },
      { type: 'bass', name: 'Bass', gm: 34, role: 'bass', octave: 2, density: 1.0 },
      { type: 'harmonium', name: 'Harmonium', gm: 24, role: 'harmony', octave: 3, density: 0.9 },
      { type: 'melody', name: 'Bansuri', gm: 74, role: 'melody', octave: 4, density: 0.8 },
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 3, density: 0.6 },
    ],
    optional: [
      { type: 'sitar', name: 'Sitar', gm: 104, role: 'melody', octave: 4, density: 0.5 },
      { type: 'pad', name: 'Tanpura Drone', gm: 89, role: 'texture', octave: 2, density: 0.3 },
      { type: 'perc', name: 'Dholak', gm: 116, role: 'rhythm', octave: 3, density: 0.6 },
    ],
  },
  jazz: {
    core: [
      { type: 'drums', name: 'Jazz Kit', gm: 0, role: 'rhythm', octave: 3, density: 0.9 },
      { type: 'bass', name: 'Upright Bass', gm: 32, role: 'bass', octave: 2, density: 1.0 },
      { type: 'piano', name: 'Jazz Piano', gm: 0, role: 'harmony', octave: 3, density: 0.85 },
      { type: 'melody', name: 'Tenor Sax', gm: 66, role: 'melody', octave: 4, density: 0.7 },
    ],
    optional: [
      { type: 'trumpet', name: 'Trumpet', gm: 56, role: 'melody', octave: 4, density: 0.5 },
      { type: 'guitar', name: 'Jazz Guitar', gm: 26, role: 'harmony', octave: 3, density: 0.5 },
      { type: 'vibes', name: 'Vibes', gm: 11, role: 'texture', octave: 4, density: 0.4 },
    ],
  },
  ambient: {
    core: [
      { type: 'pad', name: 'Evolving Pad', gm: 89, role: 'texture', octave: 3, density: 0.5 },
      { type: 'bass', name: 'Sub Bass', gm: 39, role: 'bass', octave: 1, density: 0.6 },
      { type: 'melody', name: 'Bell Lead', gm: 14, role: 'melody', octave: 5, density: 0.35 },
      { type: 'texture2', name: 'Atmosphere', gm: 99, role: 'texture', octave: 3, density: 0.3 },
    ],
    optional: [
      { type: 'piano', name: 'Soft Piano', gm: 0, role: 'harmony', octave: 4, density: 0.4 },
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 3, density: 0.35 },
      { type: 'fx', name: 'Granular FX', gm: 100, role: 'fx', octave: 4, density: 0.2 },
    ],
  },
  rock: {
    core: [
      { type: 'drums', name: 'Rock Kit', gm: 0, role: 'rhythm', octave: 3, density: 1.2 },
      { type: 'bass', name: 'Electric Bass', gm: 33, role: 'bass', octave: 2, density: 1.0 },
      { type: 'guitar', name: 'Distortion Guitar', gm: 29, role: 'harmony', octave: 3, density: 0.9 },
      { type: 'melody', name: 'Lead Guitar', gm: 29, role: 'melody', octave: 4, density: 0.7 },
    ],
    optional: [
      { type: 'piano', name: 'Piano', gm: 0, role: 'harmony', octave: 3, density: 0.5 },
      { type: 'strings', name: 'Strings', gm: 49, role: 'texture', octave: 3, density: 0.4 },
      { type: 'organ', name: 'Organ', gm: 16, role: 'texture', octave: 3, density: 0.4 },
    ],
  },
};

function buildInstrumentRoles(genre: string, sections: SectionIntent[], seed: string): InstrumentRole[] {
  const palette = GENRE_INSTRUMENT_PALETTES[genre] ?? GENRE_INSTRUMENT_PALETTES.lofi!;
  const roles: InstrumentRole[] = [];

  for (let i = 0; i < palette.core.length; i++) {
    const inst = palette.core[i]!;
    roles.push({
      trackId: `track-${i}`,
      name: inst.name,
      type: inst.type,
      gmProgram: inst.gm,
      role: inst.role,
      octave: inst.octave,
      densityMultiplier: inst.density,
    });
  }

  const numOptional = genre === 'lofi' || genre === 'ambient'
    ? 0
    : deterministicInt(`${seed}:opt-count`, 1, Math.min(3, palette.optional.length));
  const optionalIndices: number[] = [];
  for (let i = 0; i < numOptional; i++) {
    const idx = deterministicInt(`${seed}:opt-${i}`, 0, palette.optional.length - 1);
    if (!optionalIndices.includes(idx)) {
      optionalIndices.push(idx);
    }
  }

  for (const idx of optionalIndices) {
    const inst = palette.optional[idx];
    if (!inst) continue;
    const trackIdx = roles.length;
    roles.push({
      trackId: `track-${trackIdx}`,
      name: inst.name,
      type: inst.type,
      gmProgram: inst.gm,
      role: inst.role,
      octave: inst.octave,
      densityMultiplier: inst.density,
    });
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

function buildSectionIntentsFromPlan(
  planSections: { id: string; type: SectionType; bars: number }[],
  seed: string
): SectionIntent[] {
  let startBar = 1;
  const sectionOccurrences: Record<string, number> = {};

  return planSections.map((entry, index) => {
    const proto = SECTION_PROTOTYPES[entry.type] ?? SECTION_PROTOTYPES.verse!;
    const occurrence = sectionOccurrences[entry.type] ?? 0;
    sectionOccurrences[entry.type] = occurrence + 1;
    const bars = Math.max(1, Math.round(entry.bars));
    const variance = deterministicRange(`${seed}:section-var-${index}`, -0.06, 0.06);
    const progressionBoost = occurrence * 0.05;

    const section: SectionIntent = {
      id: entry.id,
      type: entry.type,
      index,
      startBar,
      length: bars,
      energy: Math.min(1, Math.max(0, proto.energy + variance + progressionBoost)),
      density: Math.min(1, Math.max(0, proto.density + variance * 0.7 + progressionBoost * 0.5)),
      intensity: Math.min(1, Math.max(0, proto.intensity + variance * 0.5 + progressionBoost)),
      harmonicTension: Math.min(1, Math.max(0, proto.tension + variance * 0.3)),
      dominantRole: proto.role,
      transitionIn: index > 0 ? planSections[index - 1]?.id ?? null : null,
      transitionOut: index < planSections.length - 1 ? planSections[index + 1]?.id ?? null : null,
    };
    startBar += bars;
    return section;
  });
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

  const sections = input.planSections && input.planSections.length > 0
    ? buildSectionIntentsFromPlan(input.planSections, token)
    : buildSectionIntents(getGenreStructure(input.genre, token), token, input.durationBars);
  const totalBars = sections.reduce((sum, s) => sum + s.length, 0);
  const energyCurve = buildEnergyCurve(sections, totalBars, token);
  const motifs = buildMotifs({ seed: token, tempo: input.tempo, key: input.key, genre: input.genre, isMinor });
  const instrumentRoles = input.instrumentRoles && input.instrumentRoles.length > 0
    ? input.instrumentRoles
    : buildInstrumentRoles(input.genre, sections, token);
  const transitions = buildTransitions(sections, token);

  const arcs: EmotionalArc[] = ['dark_to_bright', 'bright_to_dark', 'steady', 'wave', 'climax'];
  const arcIdx = deterministicInt(`${token}:emotional-arc`, 0, arcs.length - 1);
  const selectedArc = arcs[arcIdx] ?? 'steady';

  const intentResult: SongIntent = {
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
    ...(input.explicitProgression && input.explicitProgression.length > 0
      ? { explicitProgression: [...input.explicitProgression] }
      : {}),
    ...(input.harmonyFallbackReason ? { harmonyFallbackReason: input.harmonyFallbackReason } : {}),
    ...(input.expressive ? { expressive: input.expressive } : {}),
  };

  if (intentResult.dna) {
    intentResult.structurePlan = createSongStructurePlan(intentResult.dna);
  }

  const hookBrain = new HookBrain();
  intentResult.hooks = hookBrain.generateHooks({
    key: input.key,
    genre: input.genre,
    tempo: input.tempo,
    seed: input.seed,
  });

  if (intentResult.dna && intentResult.structurePlan && intentResult.hooks) {
    const harmonyBrain = new HarmonyBrain();
    intentResult.harmonyPlan = harmonyBrain.generateHarmonyPlan(
      intentResult.dna,
      intentResult.structurePlan,
      intentResult.hooks
    );

    const rhythmBrain = new RhythmBrain();
    intentResult.rhythmPlan = rhythmBrain.generateRhythmPlan(
      intentResult.dna,
      intentResult.structurePlan,
      intentResult.hooks
    );

    const arrangementBrain = new ArrangementBrain();
    intentResult.arrangementTimeline = arrangementBrain.generateArrangementTimeline(
      intentResult.dna,
      intentResult.structurePlan
    );

    const motifEngine = new MotifEngine();
    intentResult.motifPlan = motifEngine.buildMotifStructurePlan(
      intentResult.structurePlan,
      intentResult.hooks
    );

    const productionBrain = new ProductionBrain();
    intentResult.productionPlan = productionBrain.generateProductionPlan(
      intentResult.structurePlan,
      intentResult.dna
    );
  }

  return intentResult;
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
