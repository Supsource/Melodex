/**
 * generationVariation.ts
 *
 * Supplies per-call entropy so every generateSongStructure() invocation
 * produces a noticeably different arrangement even when project parameters
 * are identical.
 *
 * Usage:
 *   1. Call createGenerationToken() once per user action.
 *   2. Pass the token to generateSongStructure() via GenerateMidiOptions.
 *   3. All internal seed strings are prefixed with the token.
 */

import type { ArrangementSection, AudioInstrumentId, CoreStyle, MusicStyle, TrackType } from '../common/types';

export type GenerationStyle = MusicStyle;

// ---------------------------------------------------------------------------
// Token
// ---------------------------------------------------------------------------

/**
 * Creates a unique generation token combining timestamp + random fraction.
 * Sub-millisecond safety: two rapid calls still return distinct tokens.
 */
export function createGenerationToken(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// Deterministic pick using token
// ---------------------------------------------------------------------------

function hashStr(s: string): number {
  let hash = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministically pick one item from a pool using a per-generation token
 * combined with a discriminator string that makes each pick-site unique.
 */
export function pickVariation<T>(pool: readonly T[], token: string, discriminator: string): T {
  const index = hashStr(`${token}:${discriminator}`) % pool.length;
  return pool[index] as T;
}

// ---------------------------------------------------------------------------
// Chord progression pools (interval-template approach)
// Each entry: [semitoneIntervalFromTonic, chordQualitySuffix]
// Transposed at call time → works for any key.
// ---------------------------------------------------------------------------

const NOTE_NAMES_GV = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const NOTE_TO_SEMITONE_GV: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

function semitoneToNoteName(semitone: number): string {
  return NOTE_NAMES_GV[((semitone % 12) + 12) % 12] ?? 'C';
}

function buildProgression(template: [number, string][], tonicNote: string): string[] {
  const root = NOTE_TO_SEMITONE_GV[tonicNote] ?? 9;
  return template.map(([interval, quality]) => `${semitoneToNoteName(root + interval)}${quality}`);
}

// i-iv-VII-III  | i-VI-III-VII  | i-VII-VI-VII  | i-VI-III-VII simple
// i-V-iv-VII    | i-VII-VI-v   | ii°-V-i-iv    | i-iv-ii°-V
const MINOR_TEMPLATES: [number, string][][] = [
  [[0,'m7'],[5,'m7'],[10,'7'],[3,'maj7']],
  [[0,'m9'],[8,'maj7'],[3,'maj7'],[10,'7']],
  [[0,'m7'],[10,'7'],[8,'maj7'],[10,'7']],
  [[0,'m'],[8,''],[3,''],[10,'']],
  [[0,'m7'],[7,'7'],[5,'m7'],[10,'7']],
  [[0,'m'],[10,''],[8,''],[7,'m']],
  [[2,'m7b5'],[7,'7'],[0,'m7'],[5,'m7']],
  [[0,'m7'],[5,'m7'],[2,'m7b5'],[7,'7']],
];

// I-vi-ii-V  | I-V-vi-IV  | IV-iii-ii-V  | I-III7-vi-IV
// I-IV-V-I   | ii-V-I-VI  | I9-vi9-ii9-V13 | I-bVII-IV-I
const MAJOR_TEMPLATES: [number, string][][] = [
  [[0,'maj7'],[9,'m7'],[2,'m7'],[7,'7']],
  [[0,'maj7'],[7,'maj7'],[9,'m7'],[5,'maj7']],
  [[5,'maj7'],[4,'m7'],[2,'m7'],[7,'7']],
  [[0,'maj7'],[4,'7'],[9,'m7'],[5,'maj7']],
  [[0,'maj7'],[5,'maj7'],[7,'7'],[0,'maj7']],
  [[2,'m7'],[7,'7'],[0,'maj7'],[9,'7']],
  [[0,'maj9'],[9,'m9'],[2,'m9'],[7,'13']],
  [[0,''],[10,''],[5,''],[0,'']],
];

/**
 * Pick a chord progression from the style-specific pool, transposed to the
 * given tonic. Returns a concrete string array ready for parseChordSymbol().
 */
export function pickChordProgression(
  tonicNote: string,
  isMinor: boolean,
  token: string,
  style: GenerationStyle
): string[] {
  const templates = isMinor ? MINOR_TEMPLATES : MAJOR_TEMPLATES;
  const template = pickVariation(templates, token, `prog:${style}:${tonicNote}:${isMinor}`);
  return buildProgression(template, tonicNote);
}

// ---------------------------------------------------------------------------
// Drum pattern pools
// ---------------------------------------------------------------------------

export const KICK_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[], [0], [0, 2], [0, 2.5]],
  verse:  [[0, 2.5], [0, 1.5, 2.75], [0, 2, 3], [0, 1.75, 2.75], [0, 1.5, 3], [0, 2.5, 3.5]],
  chorus: [[0, 1.5, 2.5, 3.25], [0, 0.75, 1.5, 2, 2.5, 3.25], [0, 1, 2, 3], [0, 1.5, 2, 3.25], [0, 0.5, 1.5, 2.5, 3]],
  bridge: [[0], [0, 2], [0, 2.5], [0, 1.5]],
  outro:  [[0], [0, 2.5], [0, 2], [0, 1.5, 2.5]],
};

export const SNARE_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[], [1, 3], [2]],
  verse:  [[1, 3], [1, 2.75, 3], [1, 3.25], [1.5, 3], [1, 2.5, 3]],
  chorus: [[1, 3], [1, 2.75, 3], [1, 3.25], [0.75, 2, 3], [1, 2.5, 3], [1, 1.5, 3]],
  bridge: [[2], [1, 3], [2, 3], [1.5, 3]],
  outro:  [[3], [1, 3], [2], [1.5]],
};

export const HAT_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 1, 2]],
  verse:  [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 1, 2, 3], [0, 0.5, 1, 2, 2.5, 3], [0, 0.75, 1.5, 2.25, 3], [0, 0.5, 1.5, 2, 3, 3.5]],
  chorus: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75], [0, 0.5, 1, 1.5, 2, 3, 3.5], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.75]],
  bridge: [[0, 2], [0, 0.5, 1.5, 2, 3, 3.5], [0, 1, 2, 3]],
  outro:  [[0, 1, 2, 3], [0, 2], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
};

// ---------------------------------------------------------------------------
// Melody phrase shapes
// Shapes define beat-offsets within a phrase window (bars).
// ---------------------------------------------------------------------------

/**
 * Expanded pool of melodic phrase shapes (ascending, descending,
 * call-response, arch, syncopated, etc.)
 */
export const MELODY_PHRASE_SHAPES: number[][] = [
  [0, 0.5, 1, 1.5],       // ascending quarter notes
  [0, 0.75, 1.25],         // ascending thirds
  [0, 0.5, 1.25, 1.75],   // call-response
  [0, 0.25, 0.75, 1.5],   // arch (up-down)
  [0, 0.5, 0.75, 1.5],    // oscillating
  [0, 1, 1.5, 1.75],      // late entry (call)
  [0, 0.5, 1],             // short 3-note
  [0, 0.25, 1, 1.5],      // dotted syncopation
  [0, 0.33, 0.66, 1.33],  // triplet feel
  [0, 0.5, 1, 1.75],      // descending tail
];

/**
 * Pick a melody phrase shape using the generation token.
 */
export function pickMelodyShape(token: string, discriminator: string): number[] {
  return pickVariation(MELODY_PHRASE_SHAPES, token, `melody-shape:${discriminator}`);
}

// ---------------------------------------------------------------------------
// Melody rhythm shapes
// Each entry is an array of beat offsets within a phrase window.
// ---------------------------------------------------------------------------

/**
 * Library of melodic rhythm shapes — the beat offsets at which melody notes
 * land within a phrase. Replaces the old fixed `index * 0.5` increment so
 * every song gets a distinct rhythmic feel.
 */
export const MELODY_RHYTHM_SHAPES: number[][] = [
  [0, 0.5, 1, 1.5],        // even eighth notes
  [0, 0.75, 1.25],          // third-based feel
  [0, 0.25, 1, 1.75],       // call-response with push
  [0, 0.33, 0.66, 1.33],    // triplet feel
  [0, 1, 1.5, 1.75],        // late-entry (silence then cascade)
  [0, 0.5, 0.75, 1.5],      // quick double-tap then gap
  [0, 0.25, 0.75, 1.25],    // syncopated quarter-triplet
  [0, 0.5, 1.25],            // dotted eighth
  [0, 0.66, 1.33],           // quarter triplets
  [0, 0.25, 1, 1.5],         // push on 1-and then half-note
  [0, 1, 1.75],              // sparse – two hits late
  [0, 0.5, 1, 1.75],         // descending tail
];

/**
 * Deterministically pick a rhythm shape using the generation token.
 */
export function pickRhythmShape(token: string, discriminator: string): number[] {
  return pickVariation(MELODY_RHYTHM_SHAPES, token, `rhythm-shape:${discriminator}`);
}

// ---------------------------------------------------------------------------
// Arrangement templates
// Each template lists the ArrangementSection types that should be included.
// Sections absent from the template are skipped during MIDI generation,
// creating different song structures across generation calls.
// ---------------------------------------------------------------------------

export const ARRANGEMENT_TEMPLATES: ArrangementSection[][] = [
  ['intro', 'verse', 'chorus', 'bridge', 'outro'],  // Template A – full form
  ['intro', 'verse', 'chorus', 'outro'],             // Template B – no bridge
  ['verse', 'chorus', 'bridge', 'outro'],            // Template C – drop intro
  ['intro', 'chorus', 'verse', 'outro'],             // Template D – chorus-first
  ['verse', 'chorus', 'outro'],                      // Template E – minimal
];

/**
 * Pick an arrangement template deterministically using the generation token.
 */
export function pickArrangementTemplate(token: string): ArrangementSection[] {
  return pickVariation(ARRANGEMENT_TEMPLATES, token, 'arrangement-template');
}

// ---------------------------------------------------------------------------
// Chord rhythm patterns
// Each value is the number of bars a chord is held before the next chord.
// Different patterns give each song a unique harmonic pacing feel.
// ---------------------------------------------------------------------------

export const CHORD_RHYTHM_PATTERNS: number[][] = [
  [1, 1, 1, 1],        // even quarter-bar changes
  [2, 2],              // slow half-bar changes
  [1, 2, 1],           // short-long-short
  [1.5, 1.5, 1],       // near-triplet feel
  [0.5, 0.5, 1, 2],    // quick lead-in, then settle
  [2, 1, 1],           // long opener, quick close
  [1, 1, 2],           // build to a sustained chord
  [0.5, 1.5, 2],       // push then sustain
];

export function pickChordRhythm(token: string, discriminator: string): number[] {
  return pickVariation(CHORD_RHYTHM_PATTERNS, token, `chord-rhythm:${discriminator}`);
}

// ---------------------------------------------------------------------------
// Energy curves — [intro, verse, chorus, bridge, outro]
// Picked once per song and applied as a velocity/density multiplier per
// section, creating a unique energy arc (gradual rise, hard drop, etc.)
// ---------------------------------------------------------------------------

export const ENERGY_CURVES: number[][] = [
  [0.72, 0.86, 1.00, 0.84, 0.62],   // classic gradual rise and fall
  [0.76, 0.90, 1.10, 0.86, 0.58],   // strong push, high chorus
  [0.64, 0.80, 1.00, 0.78, 0.60],   // subdued start, peak at chorus
  [0.80, 0.92, 1.06, 0.76, 0.54],   // energetic from the start
  [0.68, 0.84, 1.04, 0.92, 0.66],   // high bridge variation
];

/** Section order index for energy curve lookup. */
export const ENERGY_CURVE_SECTIONS: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

export function pickEnergyCurve(token: string): number[] {
  return pickVariation(ENERGY_CURVES, token, 'energy-curve');
}

// ---------------------------------------------------------------------------
// Section length variation
// ---------------------------------------------------------------------------

/** Optional length choices per section (bars). Picked with the generation token. */
export const SECTION_LENGTH_OPTIONS: Partial<Record<ArrangementSection, number[]>> = {
  intro:  [4, 8],
  verse:  [8, 12],
  chorus: [8, 16],
  bridge: [4, 8],
  outro:  [4, 8],
};

// ---------------------------------------------------------------------------
// Style → core-style mapping
// The arrangement engine and section instrumentation only understand the three
// core styles. Every extended style maps to the closest core sibling.
// ---------------------------------------------------------------------------

const CORE_STYLE_MAP: Record<MusicStyle, CoreStyle> = {
  lofi: 'lofi',
  hiphop: 'hiphop',
  cinematic: 'cinematic',
  bollywood: 'cinematic',
  edm: 'hiphop',
  jazz: 'lofi',
  rock: 'hiphop',
  ambient: 'cinematic',
  world: 'cinematic',
};

export function coreStyleFor(style: MusicStyle): CoreStyle {
  return CORE_STYLE_MAP[style];
}

// ---------------------------------------------------------------------------
// Style → instrument palette map (100+ entries across 9 genres)
//
// `keys` → piano, `brass` → strings, `choir` → vocals in TrackType terms.
// The `instrument` field is the specific AudioInstrumentId that the audio
// engine loads.
// ---------------------------------------------------------------------------

export interface PaletteEntry {
  type: TrackType;
  instrument: AudioInstrumentId;
}

export const styleInstrumentMap: Record<MusicStyle, PaletteEntry[]> = {
  lofi: [
    { type: 'drums',  instrument: 'vinylKit' },
    { type: 'drums',  instrument: 'dustyDrums' },
    { type: 'drums',  instrument: 'lofiBreakbeat' },
    { type: 'bass',   instrument: 'lofiSubBass' },
    { type: 'bass',   instrument: 'warmTapeBass' },
    { type: 'piano',  instrument: 'rhodes' },
    { type: 'piano',  instrument: 'detunedPiano' },
    { type: 'piano',  instrument: 'feltPiano' },
    { type: 'pads',   instrument: 'warmPad' },
    { type: 'pads',   instrument: 'analogPad' },
    { type: 'pads',   instrument: 'tapePad' },
    { type: 'guitar', instrument: 'jazzGuitar' },
    { type: 'lead',   instrument: 'lofiBell' },
    { type: 'lead',   instrument: 'softLead' },
    { type: 'fx',     instrument: 'vinylNoise' },
    { type: 'fx',     instrument: 'tapeHiss' },
    { type: 'fx',     instrument: 'rainAmbience' },
  ],

  bollywood: [
    { type: 'percussion', instrument: 'tabla' },
    { type: 'percussion', instrument: 'dholak' },
    { type: 'percussion', instrument: 'mridangam' },
    { type: 'percussion', instrument: 'ghatam' },
    { type: 'percussion', instrument: 'kanjira' },
    { type: 'strings',    instrument: 'bollywoodStrings' },
    { type: 'strings',    instrument: 'indianViolin' },
    { type: 'strings',    instrument: 'sarangi' },
    { type: 'strings',    instrument: 'tanpura' },
    { type: 'lead',       instrument: 'bansuriFlute' },
    { type: 'lead',       instrument: 'shehnai' },
    { type: 'lead',       instrument: 'sitar' },
    { type: 'lead',       instrument: 'santoor' },
    { type: 'guitar',     instrument: 'acousticBollywoodGuitar' },
    { type: 'piano',      instrument: 'harmonium' },
  ],

  cinematic: [
    { type: 'percussion', instrument: 'cinematicDrums' },
    { type: 'percussion', instrument: 'epicTaikos' },
    { type: 'percussion', instrument: 'hybridDrums' },
    { type: 'strings',    instrument: 'lowStrings' },
    { type: 'strings',    instrument: 'highStrings' },
    { type: 'strings',    instrument: 'stringEnsemble' },
    { type: 'strings',    instrument: 'stringStaccato' },
    { type: 'strings',    instrument: 'cinematicBrass' },
    { type: 'strings',    instrument: 'hornEnsemble' },
    { type: 'vocals',     instrument: 'maleChoir' },
    { type: 'vocals',     instrument: 'femaleChoir' },
    { type: 'pads',       instrument: 'darkPad' },
    { type: 'pads',       instrument: 'atmosPad' },
    { type: 'pads',       instrument: 'evolvingPad' },
    { type: 'fx',         instrument: 'impactBoom' },
    { type: 'fx',         instrument: 'riser' },
    { type: 'fx',         instrument: 'reverseHit' },
  ],

  hiphop: [
    { type: 'drums', instrument: 'trapKit' },
    { type: 'drums', instrument: 'boomBapKit' },
    { type: 'drums', instrument: '808Drums' },
    { type: 'bass',  instrument: '808Bass' },
    { type: 'bass',  instrument: 'distortedSub' },
    { type: 'bass',  instrument: 'slideBass' },
    { type: 'lead',  instrument: 'trapLead' },
    { type: 'lead',  instrument: 'bellLead' },
    { type: 'lead',  instrument: 'squareLead' },
    { type: 'piano', instrument: 'hiphopKeys' },
    { type: 'pads',  instrument: 'darkTrapPad' },
    { type: 'pads',  instrument: 'vintagePad' },
  ],

  edm: [
    { type: 'drums', instrument: 'edmKick' },
    { type: 'drums', instrument: 'houseKit' },
    { type: 'drums', instrument: 'bigRoomKit' },
    { type: 'bass',  instrument: 'futureBass' },
    { type: 'bass',  instrument: 'sawBass' },
    { type: 'bass',  instrument: 'reeseBass' },
    { type: 'lead',  instrument: 'supersawLead' },
    { type: 'lead',  instrument: 'pluckyLead' },
    { type: 'lead',  instrument: 'festivalLead' },
    { type: 'pads',  instrument: 'sidechainPad' },
    { type: 'pads',  instrument: 'airyPad' },
  ],

  jazz: [
    { type: 'drums',  instrument: 'jazzBrushKit' },
    { type: 'drums',  instrument: 'swingKit' },
    { type: 'bass',   instrument: 'uprightBass' },
    { type: 'piano',  instrument: 'grandPiano' },
    { type: 'piano',  instrument: 'jazzPiano' },
    { type: 'guitar', instrument: 'hollowBodyGuitar' },
    { type: 'lead',   instrument: 'saxophone' },
    { type: 'lead',   instrument: 'trumpet' },
    { type: 'lead',   instrument: 'trombone' },
    { type: 'piano',  instrument: 'organ' },
  ],

  rock: [
    { type: 'drums',  instrument: 'rockKit' },
    { type: 'drums',  instrument: 'arenaDrums' },
    { type: 'bass',   instrument: 'rockBass' },
    { type: 'guitar', instrument: 'distortedGuitar' },
    { type: 'guitar', instrument: 'leadElectricGuitar' },
    { type: 'guitar', instrument: 'rhythmElectricGuitar' },
    { type: 'piano',  instrument: 'rockOrgan' },
    { type: 'lead',   instrument: 'synthLead' },
  ],

  ambient: [
    { type: 'pads', instrument: 'ambientPad' },
    { type: 'pads', instrument: 'spacePad' },
    { type: 'pads', instrument: 'shimmerPad' },
    { type: 'pads', instrument: 'granularPad' },
    { type: 'fx',   instrument: 'windTexture' },
    { type: 'fx',   instrument: 'oceanWaves' },
    { type: 'fx',   instrument: 'spaceDrone' },
    { type: 'fx',   instrument: 'atmosDrone' },
  ],

  world: [
    { type: 'percussion', instrument: 'djembe' },
    { type: 'percussion', instrument: 'udu' },
    { type: 'percussion', instrument: 'cajon' },
    { type: 'strings',    instrument: 'koto' },
    { type: 'strings',    instrument: 'erhu' },
    { type: 'strings',    instrument: 'oud' },
    { type: 'strings',    instrument: 'balalaika' },
    { type: 'lead',       instrument: 'panFlute' },
  ],
};

// ---------------------------------------------------------------------------
// Deterministic instrument selection per style
// ---------------------------------------------------------------------------

export interface SelectedInstrument {
  type: TrackType;
  instrument: AudioInstrumentId;
}

/**
 * For every TrackType that the style palette offers, deterministically pick
 * one specific instrument using the generation token.
 * Returns one entry per unique TrackType present in the palette.
 */
export function pickStyleInstruments(
  style: MusicStyle,
  token: string
): SelectedInstrument[] {
  const palette = styleInstrumentMap[style];
  const typeGroups = new Map<TrackType, PaletteEntry[]>();

  for (const entry of palette) {
    const group = typeGroups.get(entry.type);
    if (group) {
      group.push(entry);
    } else {
      typeGroups.set(entry.type, [entry]);
    }
  }

  const selected: SelectedInstrument[] = [];

  for (const [trackType, candidates] of typeGroups) {
    const picked = pickVariation(candidates, token, `instr:${style}:${trackType}`);
    selected.push({ type: trackType, instrument: picked.instrument });
  }

  console.log(`[GenerationVariation] Selected instruments for style: ${style}`, selected);

  return selected;
}
