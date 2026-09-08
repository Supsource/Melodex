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
import { createInstrumentPlan, getInstrumentById, type InstrumentEntry } from './instrumentPlanner';
import { getChordStyle } from '../music/genreTemplates';
import { selectProgression, convertRomanToChord, type ChordQuality } from '../music/chordLibrary';
import { generateChordProgression as buildSymbolicRichProgression } from '../music/productionMidi';

export type GenerationStyle = MusicStyle;

// ---------------------------------------------------------------------------
// Token
// ---------------------------------------------------------------------------

/**
 * Creates a unique generation token.
 * - If prompt is provided: returns deterministic hash (same prompt = same song)
 * - If no prompt (regenerate): returns random token (different song each time)
 */
export function createGenerationToken(prompt?: string): string {
  if (prompt && prompt.trim().length > 0) {
    return hashStr(prompt.toLowerCase().trim()).toString(16);
  }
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

const CHORD_SOURCE_DECISION_THRESHOLD = 0.6;

function makeChordSourceDecision(token: string): boolean {
  const hash = hashStr(token);
  return (hash >>> 0) / 4294967296 < CHORD_SOURCE_DECISION_THRESHOLD;
}

/**
 * Pick a chord progression from the style-specific pool, transposed to the
 * given tonic. Returns a concrete string array ready for parseChordSymbol().
 *
 * Uses a hybrid approach:
 * - 60% chance: use the existing template system (more complex jazz extensions)
 * - 40% chance: use the new chordLibrary (varied chord qualities by genre)
 */
export function pickChordProgression(
  tonicNote: string,
  isMinor: boolean,
  token: string,
  style: GenerationStyle
): string[] {
  const richRoll = (hashStr(`${token}:rich-symbolic-prog`) >>> 0) / 4294967296;
  if (
    richRoll < 0.36 &&
    (style === 'lofi' ||
      style === 'ambient' ||
      style === 'jazz' ||
      style === 'edm' ||
      style === 'cinematic' ||
      style === 'hiphop')
  ) {
    const pool =
      style === 'cinematic' || style === 'jazz'
        ? isMinor
          ? 'lofi'
          : 'emotional'
        : 'auto';
    const rich = buildSymbolicRichProgression(
      tonicNote,
      isMinor,
      `${token}:sym-prog:${style}`,
      pool === 'auto' ? 'auto' : pool
    );
    if (rich.length > 0) {
      return [...rich];
    }
  }

  const useTemplateSystem = makeChordSourceDecision(token);

  if (useTemplateSystem) {
    const chordStyle = getChordStyle(style);
    const useMinor = chordStyle === 'minor' || (chordStyle === 'modal' && isMinor);
    const templates = useMinor ? MINOR_TEMPLATES : MAJOR_TEMPLATES;
    const template = pickVariation(templates, token, `prog:${style}:${tonicNote}:${useMinor}`);
    return buildProgression(template, tonicNote);
  }

  const key = isMinor ? `${tonicNote}m` : tonicNote;
  const progression = selectProgression(style, token);
  return convertRomanToChord(key, progression, style);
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
  build:  [[0, 1.5, 2.5, 3.25], [0, 0.75, 1.5, 2.5, 3.25], [0, 1, 2, 3]],
  break:  [[0], [0, 2], [0, 2.5]]
};

export const SNARE_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[], [1, 3], [2]],
  verse:  [[1, 3], [1, 2.75, 3], [1, 3.25], [1.5, 3], [1, 2.5, 3]],
  chorus: [[1, 3], [1, 2.75, 3], [1, 3.25], [0.75, 2, 3], [1, 2.5, 3], [1, 1.5, 3]],
  bridge: [[2], [1, 3], [2, 3], [1.5, 3]],
  outro:  [[3], [1, 3], [2], [1.5]],
  build:  [[1, 3], [1, 2.75, 3], [0.75, 2, 3]],
  break:  [[], [2], [1]]
};

export const HAT_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 1, 2]],
  verse:  [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 1, 2, 3], [0, 0.5, 1, 2, 2.5, 3], [0, 0.75, 1.5, 2.25, 3], [0, 0.5, 1.5, 2, 3, 3.5]],
  chorus: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75], [0, 0.5, 1, 1.5, 2, 3, 3.5], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.75]],
  bridge: [[0, 2], [0, 0.5, 1.5, 2, 3, 3.5], [0, 1, 2, 3]],
  outro:  [[0, 1, 2, 3], [0, 2], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
  build:  [[0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
  break:  [[0, 2], [0, 1, 2, 3]]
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
  [1, 1, 1, 1],                  // even quarter-bar changes
  [2, 2],                        // slow half-bar changes
  [1, 2, 1],                     // short-long-short
  [1.5, 1.5, 1],                 // near-triplet feel
  [0.5, 0.5, 1, 2],              // quick lead-in, then settle
  [2, 1, 1],                     // long opener, quick close
  [1, 1, 2],                     // build to a sustained chord
  [0.5, 1.5, 2],                 // push then sustain
  [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],  // eighth-note pulse
  [0.5, 0.5, 1, 0.5, 0.5, 1],   // eighth-note syncopation
  [0.25, 0.25, 0.5, 0.25, 0.25, 0.5, 0.25, 0.25, 0.5],  // sixteenth-note drive
  [1, 0.5, 0.5, 1, 1],          // quarter-eighth bounce
  [0.5, 1.5, 0.5, 1.5],          // push rhythm
  [1.5, 0.5, 1, 0.5, 0.5],      // long-short-short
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

export interface InstrumentProfile {
  name: string;
  instrument: AudioInstrumentId;
  instrumentType: TrackType;
  registerRange: 'low' | 'mid' | 'high';
  velocityRange: [number, number];
  articulation: 'muted' | 'clean' | 'warm' | 'sustained' | 'staccato' | 'soft' | 'bright' | 'percussive' | 'textural';
  rhythmDensity: 'sparse' | 'medium' | 'dense';
}

export const INSTRUMENT_LIBRARY: Record<string, string[]> = {
  drums: ['lofi_kit', 'boom_bap_kit', 'vinyl_drums', 'acoustic_drums', 'trap_kit', 'jazzy_drums'],
  bass: ['sub_bass', 'electric_bass', 'synth_bass', 'upright_bass', '808_bass', 'warm_bass'],
  keys: ['soft_piano', 'rhodes', 'electric_piano', 'felt_piano', 'grand_piano', 'lofi_keys'],
  pads: ['warm_pad', 'analog_pad', 'ambient_pad', 'dream_pad', 'cinematic_pad', 'evolving_pad'],
  leads: ['analog_lead', 'square_lead', 'pluck_lead', 'bell_lead', 'sine_lead', 'soft_lead'],
  textures: ['vinyl_noise', 'tape_hiss', 'rain_ambience', 'tape_warm', 'ambient_haze', 'field_recording'],
  strings: ['string_ensemble', 'cinematic_strings', 'high_strings', 'cello', 'violin'],
  brass: ['horn_ensemble', 'cinematic_brass', 'trumpet_solo', 'trombone'],
  guitar: ['acoustic_guitar', 'electric_guitar', 'nylon_guitar', 'jazz_guitar', 'clean_guitar'],
  percussion: ['tabla', 'conga', 'bongo', 'shaker', 'tambourine']
};

function pickFromPool(pool: readonly string[], token: string, offset: number): string {
  if (!pool || pool.length === 0) return '';
  const index = hashStr(`${token}:pool:${offset}`) % pool.length;
  return pool[index] ?? '';
}

export function getInstrumentForCategory(category: string, token: string, offset: number): string {
  const pool = INSTRUMENT_LIBRARY[category] ?? [];
  return pickFromPool(pool, token, offset);
}

export function shouldAddExtraTrack(token: string, trackType: 'texture' | 'counter_melody'): boolean {
  const threshold = trackType === 'texture' ? 0.20 : 0.15;
  const seed = trackType === 'texture' ? `${token}:add-texture` : `${token}:add-counter`;
  const value = hashStr(seed) / 4294967296;
  return value < threshold;
}

export const styleInstrumentMap: Record<MusicStyle, PaletteEntry[]> = {
  lofi: [
    { type: 'drums', instrument: 'kit_lofi' },
    { type: 'bass', instrument: 'bass_pick_electric' },
    { type: 'piano', instrument: 'piano_upright_close' },
    { type: 'pads', instrument: 'pad_warm_analog' },
    { type: 'guitar', instrument: 'guitar_nylon_intimate' },
    { type: 'drums', instrument: 'drum_lofi' },
    { type: 'drums', instrument: 'drum_break' },
    { type: 'bass', instrument: 'bass_round' },
    { type: 'bass', instrument: 'warmTapeBass' },
    { type: 'piano', instrument: 'rhodes' },
    { type: 'piano', instrument: 'feltPiano' },
    { type: 'pads', instrument: 'pad_warm' },
    { type: 'pads', instrument: 'pad_shimmer' },
    { type: 'guitar', instrument: 'guitar_jazz' },
    { type: 'lead', instrument: 'lead_bell' },
    { type: 'lead', instrument: 'lead_glass' },
    { type: 'ambient', instrument: 'ambient_haze' },
    { type: 'fx', instrument: 'fx_noise' },
  ],

  bollywood: [
    { type: 'percussion', instrument: 'percussion_tabla' },
    { type: 'percussion', instrument: 'percussion_conga' },
    { type: 'percussion', instrument: 'percussion_bongo' },
    { type: 'strings', instrument: 'strings_velvet' },
    { type: 'strings',    instrument: 'indianViolin' },
    { type: 'strings', instrument: 'strings_lyric' },
    { type: 'lead',       instrument: 'bansuriFlute' },
    { type: 'lead',       instrument: 'shehnai' },
    { type: 'guitar', instrument: 'guitar_acoustic' },
    { type: 'piano',      instrument: 'harmonium' },
  ],

  cinematic: [
    { type: 'percussion', instrument: 'drum_room' },
    { type: 'percussion', instrument: 'drum_vintage' },
    { type: 'strings', instrument: 'lowStrings' },
    { type: 'strings', instrument: 'highStrings' },
    { type: 'strings', instrument: 'stringEnsemble' },
    { type: 'strings', instrument: 'stringStaccato' },
    { type: 'strings',    instrument: 'cinematicBrass' },
    { type: 'strings',    instrument: 'hornEnsemble' },
    { type: 'vocals',     instrument: 'maleChoir' },
    { type: 'vocals',     instrument: 'femaleChoir' },
    { type: 'pads', instrument: 'darkPad' },
    { type: 'pads', instrument: 'atmosPad' },
    { type: 'pads',       instrument: 'evolvingPad' },
    { type: 'piano', instrument: 'grandPiano' },
    { type: 'fx', instrument: 'impactBoom' },
    { type: 'fx', instrument: 'riser' },
    { type: 'fx', instrument: 'reverseHit' },
  ],

  hiphop: [
    { type: 'drums', instrument: 'kit_trap' },
    { type: 'bass', instrument: '808_clean_sub' },
    { type: 'lead', instrument: 'synth_analog_lead' },
    { type: 'piano', instrument: 'piano_upright_close' },
    { type: 'drums', instrument: 'drum_trap' },
    { type: 'drums', instrument: 'drum_boom' },
    { type: 'drums', instrument: 'drum_house' },
    { type: 'bass',  instrument: '808Bass' },
    { type: 'bass',  instrument: 'distortedSub' },
    { type: 'bass',  instrument: 'slideBass' },
    { type: 'lead',  instrument: 'trapLead' },
    { type: 'lead',  instrument: 'bellLead' },
    { type: 'lead',  instrument: 'squareLead' },
    { type: 'piano', instrument: 'hiphopKeys' },
    { type: 'pads', instrument: 'pad_motion' },
    { type: 'pads', instrument: 'pad_cloud' },
  ],

  edm: [
    { type: 'drums', instrument: 'kit_trap' },
    { type: 'bass', instrument: '808_distorted' },
    { type: 'lead', instrument: 'synth_analog_lead' },
    { type: 'pluck', instrument: 'synth_pluck' },
    { type: 'pads', instrument: 'pad_warm_analog' },
    { type: 'drums', instrument: 'drum_house' },
    { type: 'drums', instrument: 'drum_room' },
    { type: 'drums', instrument: 'drum_vintage' },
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
    { type: 'drums', instrument: 'drum_vintage' },
    { type: 'drums', instrument: 'drum_room' },
    { type: 'bass',   instrument: 'uprightBass' },
    { type: 'piano',  instrument: 'grandPiano' },
    { type: 'piano',  instrument: 'jazzPiano' },
    { type: 'guitar', instrument: 'guitar_jazz' },
    { type: 'lead',   instrument: 'saxophone' },
    { type: 'lead',   instrument: 'trumpet' },
    { type: 'lead',   instrument: 'trombone' },
    { type: 'piano',  instrument: 'organ' },
  ],

  rock: [
    { type: 'drums', instrument: 'drum_room' },
    { type: 'drums', instrument: 'drum_acoustic' },
    { type: 'bass', instrument: 'bass_pick' },
    { type: 'guitar', instrument: 'guitar_electric' },
    { type: 'guitar', instrument: 'guitar_clean' },
    { type: 'guitar', instrument: 'guitar_muted' },
    { type: 'piano',  instrument: 'rockOrgan' },
    { type: 'lead', instrument: 'synthLead' },
  ],

  ambient: [
    { type: 'pads', instrument: 'ambientPad' },
    { type: 'pads', instrument: 'spacePad' },
    { type: 'pads', instrument: 'shimmerPad' },
    { type: 'pads', instrument: 'granularPad' },
    { type: 'strings', instrument: 'strings_cinematic' },
    { type: 'lead', instrument: 'panFlute' },
    { type: 'fx',   instrument: 'windTexture' },
    { type: 'fx',   instrument: 'oceanWaves' },
    { type: 'fx',   instrument: 'spaceDrone' },
    { type: 'fx',   instrument: 'atmosDrone' },
  ],

  world: [
    { type: 'percussion', instrument: 'percussion_conga' },
    { type: 'percussion', instrument: 'percussion_bongo' },
    { type: 'percussion', instrument: 'percussion_hand' },
    { type: 'strings', instrument: 'strings_chamber' },
    { type: 'strings', instrument: 'strings_velvet' },
    { type: 'guitar', instrument: 'guitar_nylon' },
    { type: 'lead',       instrument: 'panFlute' },
  ],
};

// ---------------------------------------------------------------------------
// Deterministic instrument selection per style
// ---------------------------------------------------------------------------

export interface SelectedInstrument {
  type: TrackType;
  instrument: AudioInstrumentId;
  profile: InstrumentProfile;
}

const INSTRUMENT_PROFILES: InstrumentProfile[] = [
  {
    name: 'lofi_guitar',
    instrument: 'guitar_muted',
    instrumentType: 'guitar',
    registerRange: 'mid',
    velocityRange: [0.34, 0.68],
    articulation: 'muted',
    rhythmDensity: 'medium'
  },
  {
    name: 'electric_guitar_clean',
    instrument: 'guitar_clean',
    instrumentType: 'electric_guitar',
    registerRange: 'mid',
    velocityRange: [0.42, 0.78],
    articulation: 'clean',
    rhythmDensity: 'medium'
  },
  {
    name: 'jazz_guitar',
    instrument: 'guitar_jazz',
    instrumentType: 'guitar',
    registerRange: 'mid',
    velocityRange: [0.32, 0.62],
    articulation: 'warm',
    rhythmDensity: 'medium'
  },
  {
    name: 'rhodes_piano',
    instrument: 'rhodes',
    instrumentType: 'piano',
    registerRange: 'mid',
    velocityRange: [0.38, 0.72],
    articulation: 'warm',
    rhythmDensity: 'medium'
  },
  {
    name: 'warm_pad',
    instrument: 'pad_warm',
    instrumentType: 'pads',
    registerRange: 'mid',
    velocityRange: [0.22, 0.48],
    articulation: 'sustained',
    rhythmDensity: 'sparse'
  },
  {
    name: 'analog_pad',
    instrument: 'pad_analog',
    instrumentType: 'pads',
    registerRange: 'mid',
    velocityRange: [0.24, 0.52],
    articulation: 'sustained',
    rhythmDensity: 'medium'
  },
  {
    name: 'string_ensemble',
    instrument: 'stringEnsemble',
    instrumentType: 'strings',
    registerRange: 'high',
    velocityRange: [0.26, 0.56],
    articulation: 'sustained',
    rhythmDensity: 'sparse'
  },
  {
    name: 'pluck_synth',
    instrument: 'pluck_soft',
    instrumentType: 'pluck',
    registerRange: 'high',
    velocityRange: [0.4, 0.78],
    articulation: 'percussive',
    rhythmDensity: 'dense'
  },
  {
    name: 'soft_lead',
    instrument: 'softLead',
    instrumentType: 'lead',
    registerRange: 'high',
    velocityRange: [0.36, 0.72],
    articulation: 'soft',
    rhythmDensity: 'medium'
  },
  {
    name: 'bell',
    instrument: 'bellLead',
    instrumentType: 'lead',
    registerRange: 'high',
    velocityRange: [0.42, 0.82],
    articulation: 'bright',
    rhythmDensity: 'medium'
  },
  {
    name: 'deep_sub',
    instrument: 'bass_sub',
    instrumentType: 'bass',
    registerRange: 'low',
    velocityRange: [0.46, 0.82],
    articulation: 'warm',
    rhythmDensity: 'medium'
  },
  {
    name: 'tape_bass',
    instrument: 'warmTapeBass',
    instrumentType: 'bass',
    registerRange: 'low',
    velocityRange: [0.42, 0.76],
    articulation: 'soft',
    rhythmDensity: 'medium'
  },
  {
    name: 'boom_bap_drums',
    instrument: 'boomBapKit',
    instrumentType: 'drums',
    registerRange: 'mid',
    velocityRange: [0.52, 0.9],
    articulation: 'percussive',
    rhythmDensity: 'dense'
  },
  {
    name: 'dusty_drums',
    instrument: 'dustyDrums',
    instrumentType: 'drums',
    registerRange: 'mid',
    velocityRange: [0.44, 0.84],
    articulation: 'soft',
    rhythmDensity: 'medium'
  },
  {
    name: 'ambient_texture',
    instrument: 'ambient_haze',
    instrumentType: 'ambient',
    registerRange: 'high',
    velocityRange: [0.18, 0.42],
    articulation: 'textural',
    rhythmDensity: 'sparse'
  },
  {
    name: 'cinematic_strings',
    instrument: 'strings_cinematic',
    instrumentType: 'strings',
    registerRange: 'high',
    velocityRange: [0.28, 0.62],
    articulation: 'staccato',
    rhythmDensity: 'medium'
  },
  {
    name: 'glass_pad',
    instrument: 'pad_glass',
    instrumentType: 'pads',
    registerRange: 'high',
    velocityRange: [0.24, 0.46],
    articulation: 'bright',
    rhythmDensity: 'sparse'
  },
  {
    name: 'fusion_lead',
    instrument: 'lead_fusion',
    instrumentType: 'lead',
    registerRange: 'high',
    velocityRange: [0.4, 0.8],
    articulation: 'clean',
    rhythmDensity: 'dense'
  },
  {
    name: 'neo_piano',
    instrument: 'piano_neo',
    instrumentType: 'piano',
    registerRange: 'mid',
    velocityRange: [0.34, 0.66],
    articulation: 'clean',
    rhythmDensity: 'medium'
  }
];

const STYLE_PROFILE_NAMES: Record<MusicStyle, string[]> = {
  lofi: ['dusty_drums', 'tape_bass', 'rhodes_piano', 'warm_pad', 'lofi_guitar', 'soft_lead', 'ambient_texture'],
  hiphop: ['boom_bap_drums', 'deep_sub', 'neo_piano', 'analog_pad', 'electric_guitar_clean', 'bell', 'pluck_synth'],
  cinematic: ['dusty_drums', 'string_ensemble', 'cinematic_strings', 'warm_pad', 'glass_pad', 'soft_lead', 'ambient_texture'],
  bollywood: ['dusty_drums', 'tape_bass', 'string_ensemble', 'neo_piano', 'electric_guitar_clean', 'fusion_lead'],
  edm: ['boom_bap_drums', 'deep_sub', 'analog_pad', 'pluck_synth', 'fusion_lead', 'glass_pad'],
  jazz: ['dusty_drums', 'tape_bass', 'rhodes_piano', 'jazz_guitar', 'soft_lead'],
  rock: ['boom_bap_drums', 'deep_sub', 'electric_guitar_clean', 'neo_piano', 'fusion_lead'],
  ambient: ['warm_pad', 'analog_pad', 'glass_pad', 'string_ensemble', 'ambient_texture', 'soft_lead'],
  world: ['dusty_drums', 'tape_bass', 'string_ensemble', 'jazz_guitar', 'soft_lead']
};

const PROFILE_BY_NAME = new Map(INSTRUMENT_PROFILES.map((profile) => [profile.name, profile] as const));

function profilesForStyle(style: MusicStyle): InstrumentProfile[] {
  return (STYLE_PROFILE_NAMES[style] ?? [])
    .map((name) => PROFILE_BY_NAME.get(name))
    .filter((profile): profile is InstrumentProfile => Boolean(profile));
}

function instrumentTypeMatches(trackType: TrackType, profileType: TrackType): boolean {
  return trackType === profileType ||
    (trackType === 'guitar' && profileType === 'electric_guitar') ||
    (trackType === 'lead' && profileType === 'pluck') ||
    (trackType === 'pads' && profileType === 'ambient') ||
    (trackType === 'electric_guitar' && profileType === 'guitar');
}

function inferPromptPreferredProfiles(prompt: string): string[] {
  const lowered = prompt.toLowerCase();
  const preferred = new Set<string>();

  if (lowered.includes('guitar beat')) {
    preferred.add('lofi_guitar');
    preferred.add('electric_guitar_clean');
  }
  if (lowered.includes('ambient track') || lowered.includes('ambient')) {
    preferred.add('warm_pad');
    preferred.add('string_ensemble');
    preferred.add('ambient_texture');
  }
  if (lowered.includes('lofi')) {
    preferred.add('rhodes_piano');
    preferred.add('lofi_guitar');
    preferred.add('warm_pad');
  }
  if (lowered.includes('jazz')) {
    preferred.add('jazz_guitar');
    preferred.add('rhodes_piano');
  }
  if (lowered.includes('pad')) {
    preferred.add('warm_pad');
    preferred.add('analog_pad');
  }
  if (lowered.includes('pluck')) {
    preferred.add('pluck_synth');
  }
  if (lowered.includes('bell')) {
    preferred.add('bell');
  }

  return [...preferred];
}

function fallbackProfileForEntry(entry: PaletteEntry): InstrumentProfile {
  return {
    name: `${entry.type}_${entry.instrument}`,
    instrument: entry.instrument,
    instrumentType: entry.type,
    registerRange: entry.type === 'bass' ? 'low' : entry.type === 'lead' || entry.type === 'strings' || entry.type === 'ambient' || entry.type === 'fx' ? 'high' : 'mid',
    velocityRange: entry.type === 'pads' || entry.type === 'ambient' ? [0.2, 0.46] : [0.32, 0.78],
    articulation: entry.type === 'pads' || entry.type === 'strings' || entry.type === 'ambient' ? 'sustained' : entry.type === 'drums' || entry.type === 'percussion' ? 'percussive' : 'clean',
    rhythmDensity: entry.type === 'drums' || entry.type === 'percussion' || entry.type === 'pluck' ? 'dense' : entry.type === 'pads' || entry.type === 'ambient' ? 'sparse' : 'medium'
  };
}

/**
 * For every TrackType that the style palette offers, deterministically pick
 * one specific instrument using the generation token.
 * Returns one entry per unique TrackType present in the palette.
 */
export function pickStyleInstruments(
  style: MusicStyle,
  token: string,
  prompt = ''
): SelectedInstrument[] {
  const plan = createInstrumentPlan(style, prompt, ['chorus'], new Set(), token);
  const selected: SelectedInstrument[] = [];
  const occupiedTimbres = new Set<string>();
  const usedTrackTypes = new Set<TrackType>();

  for (const planned of plan.plannedInstruments) {
    if (usedTrackTypes.has(planned.trackType)) {
      continue;
    }

    const instrumentEntry = planned.instrument;
    const profileName = `${instrumentEntry.id}_${instrumentEntry.trackType}`;
    let profile = PROFILE_BY_NAME.get(profileName);

    if (!profile) {
      profile = fallbackProfileForEntry({
        type: instrumentEntry.trackType,
        instrument: instrumentEntry.instrumentId
      });
      profile.name = profileName;
    }

    const timbreKey = `${profile.registerRange}:${profile.articulation}`;
    if (occupiedTimbres.has(timbreKey)) {
      continue;
    }

    occupiedTimbres.add(timbreKey);
    usedTrackTypes.add(planned.trackType);

    selected.push({
      type: planned.trackType,
      instrument: instrumentEntry.instrumentId,
      profile
    });

    console.log(`[InstrumentPlanner] profile: ${profile.name} register: ${profile.registerRange} density: ${profile.rhythmDensity}`);
  }

  if (selected.length === 0) {
    const palette = styleInstrumentMap[style];
    const styleProfiles = profilesForStyle(style);
    const preferredProfileNames = inferPromptPreferredProfiles(prompt);
    const typeGroups = new Map<TrackType, InstrumentProfile[]>();

    for (const entry of palette) {
      const profileMatches = styleProfiles.filter((profile) =>
        instrumentTypeMatches(entry.type, profile.instrumentType) && profile.instrument === entry.instrument
      );

      const candidates = profileMatches.length > 0
        ? profileMatches
        : styleProfiles.filter((profile) => instrumentTypeMatches(entry.type, profile.instrumentType));
      const resolvedCandidates = candidates.length > 0 ? candidates : [fallbackProfileForEntry(entry)];

      const group = typeGroups.get(entry.type) ?? [];
      resolvedCandidates.forEach((candidate) => {
        if (!group.some((existing) => existing.name === candidate.name)) {
          group.push(candidate);
        }
      });
      typeGroups.set(entry.type, group);
    }

    for (const [trackType, candidates] of typeGroups) {
      if (candidates.length === 0) {
        continue;
      }

      const prioritized = [...candidates].sort((left, right) => {
        const leftPreferred = preferredProfileNames.includes(left.name) ? 1 : 0;
        const rightPreferred = preferredProfileNames.includes(right.name) ? 1 : 0;
        if (leftPreferred !== rightPreferred) {
          return rightPreferred - leftPreferred;
        }

        return left.name.localeCompare(right.name);
      });

      const timbreSafe = prioritized.filter((candidate) => !occupiedTimbres.has(`${candidate.registerRange}:${candidate.articulation}`));
      const resolvedPool = timbreSafe.length > 0 ? timbreSafe : prioritized;
      const picked = pickVariation(resolvedPool, token, `instr:${style}:${trackType}:${prompt.toLowerCase()}`);
      occupiedTimbres.add(`${picked.registerRange}:${picked.articulation}`);
      selected.push({ type: trackType, instrument: picked.instrument, profile: picked });
      console.log(`[InstrumentSelector] profile: ${picked.name} register: ${picked.registerRange} density: ${picked.rhythmDensity}`);
    }
  }

  const categoryMap: Record<string, string> = {
    drums: 'drums', bass: 'bass', keys: 'keys', pads: 'pads',
    leads: 'leads', textures: 'textures', strings: 'strings',
    brass: 'brass', guitar: 'guitar', percussion: 'percussion'
  };

  console.log(`InstrumentSelector:`);
  for (const sel of selected) {
    const cat = categoryMap[sel.type] ?? sel.type;
    const instrument = getInstrumentForCategory(cat, token, selected.indexOf(sel));
    console.log(`  ${cat} = ${instrument || sel.instrument}`);
  }

  if (shouldAddExtraTrack(token, 'texture')) {
    const textureInstrument = getInstrumentForCategory('textures', token, 99);
    console.log(`  texture = ${textureInstrument}`);
  }

  if (shouldAddExtraTrack(token, 'counter_melody')) {
    const counterInstrument = getInstrumentForCategory('leads', token, 98);
    console.log(`  counter_melody = ${counterInstrument}`);
  }

  return selected;
}
