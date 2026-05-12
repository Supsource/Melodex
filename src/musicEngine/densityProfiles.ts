/**
 * densityProfiles.ts
 *
 * Defines density profiles per genre + track role for producer-grade MIDI generation.
 * Each profile controls rhythmic subdivision, sustain, syncopation, ghost notes,
 * octave movement, and accent behavior.
 *
 * These profiles replace hardcoded density constants with a unified,
 * genre-aware configuration layer that all generators query.
 */

import type { ArrangementSection, TrackRole } from '../common/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AccentPattern {
  /** Beat indices (0-3.75 in 4/4) that receive accent emphasis. */
  accents: number[];
  /** Multiplier applied to accented note velocities. */
  accentMul: number;
  /** Multiplier applied to non-accented note velocities. */
  nonAccentMul: number;
}

export interface DensityProfile {
  /** Primary rhythmic subdivision in beats (0.25 = 16th, 0.5 = 8th, 1 = quarter). */
  rhythmicSubdivision: number;
  /** Probability that each subdivision slot gets a note (0-1). */
  noteFrequency: number;
  /** Typical sustain length in beats. */
  sustainBeats: number;
  /** Probability of offbeat/syncopated placement (0-1). */
  syncopation: number;
  /** Probability of ghost notes (very quiet, almost percussive). */
  ghostNoteProbability: number;
  /** Ghost note velocity range [min, max]. */
  ghostNoteVelocity: [number, number];
  /** Octave range [min, max] for the part. */
  octaveRange: [number, number];
  /** Probability of octave jumps within a phrase. */
  octaveJumpProbability: number;
  /** Accent pattern for the profile. */
  accentPattern: AccentPattern;
  /** How often to add passing tones between chord tones (0-1). */
  passingToneFrequency: number;
  /** Expected note density per bar (used for occupancy baselines). */
  targetNotesPerBar: number;
  /** Anticipation probability at bar/section endings. */
  anticipationProbability: number;
}

export interface GenreDensityProfile {
  genreId: string;
  profiles: Partial<Record<TrackRole, DensityProfile>>;
  sectionMultipliers: Partial<Record<ArrangementSection, number>>;
}

// ---------------------------------------------------------------------------
// Shared accent patterns
// ---------------------------------------------------------------------------

const ACCENTS_STANDARD: AccentPattern = {
  accents: [0, 2],
  accentMul: 1.0,
  nonAccentMul: 0.78,
};

const ACCENTS_BACKBEAT: AccentPattern = {
  accents: [1, 3],
  accentMul: 1.0,
  nonAccentMul: 0.72,
};

const ACCENTS_FOUR_ON_FLOOR: AccentPattern = {
  accents: [0, 1, 2, 3],
  accentMul: 1.0,
  nonAccentMul: 0.85,
};

const ACCENTS_SYNCOPATED: AccentPattern = {
  accents: [0, 1.5, 2.5, 3.5],
  accentMul: 1.0,
  nonAccentMul: 0.68,
};

const ACCENTS_LIGHT: AccentPattern = {
  accents: [0],
  accentMul: 1.0,
  nonAccentMul: 0.82,
};

// ---------------------------------------------------------------------------
// Lofi profiles
// ---------------------------------------------------------------------------

const LOFI_DRUMS: DensityProfile = {
  rhythmicSubdivision: 0.5,
  noteFrequency: 0.55,
  sustainBeats: 0.12,
  syncopation: 0.35,
  ghostNoteProbability: 0.25,
  ghostNoteVelocity: [0.18, 0.35],
  octaveRange: [36, 56],
  octaveJumpProbability: 0.05,
  accentPattern: ACCENTS_BACKBEAT,
  passingToneFrequency: 0.08,
  targetNotesPerBar: 6,
  anticipationProbability: 0.3,
};

const LOFI_BASS: DensityProfile = {
  rhythmicSubdivision: 0.5,
  noteFrequency: 0.4,
  sustainBeats: 0.3,
  syncopation: 0.4,
  ghostNoteProbability: 0.1,
  ghostNoteVelocity: [0.12, 0.22],
  octaveRange: [28, 52],
  octaveJumpProbability: 0.12,
  accentPattern: ACCENTS_STANDARD,
  passingToneFrequency: 0.3,
  targetNotesPerBar: 3,
  anticipationProbability: 0.45,
};

const LOFI_RHODES: DensityProfile = {
  rhythmicSubdivision: 0.5,
  noteFrequency: 0.5,
  sustainBeats: 1.5,
  syncopation: 0.3,
  ghostNoteProbability: 0.08,
  ghostNoteVelocity: [0.14, 0.25],
  octaveRange: [48, 76],
  octaveJumpProbability: 0.08,
  accentPattern: ACCENTS_LIGHT,
  passingToneFrequency: 0.2,
  targetNotesPerBar: 4,
  anticipationProbability: 0.25,
};

const LOFI_MELODY: DensityProfile = {
  rhythmicSubdivision: 0.25,
  noteFrequency: 0.3,
  sustainBeats: 0.4,
  syncopation: 0.45,
  ghostNoteProbability: 0.0,
  ghostNoteVelocity: [0, 0],
  octaveRange: [60, 84],
  octaveJumpProbability: 0.15,
  accentPattern: ACCENTS_LIGHT,
  passingToneFrequency: 0.35,
  targetNotesPerBar: 2,
  anticipationProbability: 0.2,
};

const LOFI_PADS: DensityProfile = {
  rhythmicSubdivision: 2,
  noteFrequency: 0.9,
  sustainBeats: 4,
  syncopation: 0.05,
  ghostNoteProbability: 0.0,
  ghostNoteVelocity: [0, 0],
  octaveRange: [48, 72],
  octaveJumpProbability: 0.0,
  accentPattern: ACCENTS_LIGHT,
  passingToneFrequency: 0.0,
  targetNotesPerBar: 0.5,
  anticipationProbability: 0.05,
};

// ---------------------------------------------------------------------------
// Hiphop / Trap profiles
// ---------------------------------------------------------------------------

const TRAP_HATS: DensityProfile = {
  rhythmicSubdivision: 0.125,
  noteFrequency: 0.5,
  sustainBeats: 0.06,
  syncopation: 0.6,
  ghostNoteProbability: 0.0,
  ghostNoteVelocity: [0, 0],
  octaveRange: [42, 46],
  octaveJumpProbability: 0.0,
  accentPattern: ACCENTS_SYNCOPATED,
  passingToneFrequency: 0.0,
  targetNotesPerBar: 10,
  anticipationProbability: 0.4,
};

const TRAP_BASS: DensityProfile = {
  rhythmicSubdivision: 0.25,
  noteFrequency: 0.35,
  sustainBeats: 0.6,
  syncopation: 0.6,
  ghostNoteProbability: 0.0,
  ghostNoteVelocity: [0, 0],
  octaveRange: [28, 48],
  octaveJumpProbability: 0.1,
  accentPattern: ACCENTS_STANDARD,
  passingToneFrequency: 0.15,
  targetNotesPerBar: 3,
  anticipationProbability: 0.5,
};

const TRAP_MELODY: DensityProfile = {
  rhythmicSubdivision: 0.25,
  noteFrequency: 0.25,
  sustainBeats: 0.35,
  syncopation: 0.5,
  ghostNoteProbability: 0.0,
  ghostNoteVelocity: [0, 0],
  octaveRange: [60, 88],
  octaveJumpProbability: 0.2,
  accentPattern: ACCENTS_LIGHT,
  passingToneFrequency: 0.25,
  targetNotesPerBar: 2,
  anticipationProbability: 0.3,
};

// ---------------------------------------------------------------------------
// Cinematic profiles
// ---------------------------------------------------------------------------

const CINEMATIC_STRINGS: DensityProfile = {
  rhythmicSubdivision: 1,
  noteFrequency: 0.8,
  sustainBeats: 3,
  syncopation: 0.1,
  ghostNoteProbability: 0.0,
  ghostNoteVelocity: [0, 0],
  octaveRange: [48, 84],
  octaveJumpProbability: 0.0,
  accentPattern: ACCENTS_LIGHT,
  passingToneFrequency: 0.15,
  targetNotesPerBar: 2,
  anticipationProbability: 0.2,
};

const CINEMATIC_BASS: DensityProfile = {
  rhythmicSubdivision: 0.5,
  noteFrequency: 0.45,
  sustainBeats: 0.5,
  syncopation: 0.3,
  ghostNoteProbability: 0.05,
  ghostNoteVelocity: [0.1, 0.2],
  octaveRange: [28, 52],
  octaveJumpProbability: 0.08,
  accentPattern: ACCENTS_STANDARD,
  passingToneFrequency: 0.2,
  targetNotesPerBar: 3,
  anticipationProbability: 0.35,
};

// ---------------------------------------------------------------------------
// Genre profile registry
// ---------------------------------------------------------------------------

export const GENRE_DENSITY_PROFILES: GenreDensityProfile[] = [
  {
    genreId: 'lofi',
    profiles: {
      drums: LOFI_DRUMS,
      rhythm: LOFI_DRUMS,
      bass: LOFI_BASS,
      harmony: LOFI_RHODES,
      melody: LOFI_MELODY,
      lead: LOFI_MELODY,
      texture: LOFI_PADS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.5,
      verse: 0.75,
      chorus: 1.2,
      bridge: 0.7,
      outro: 0.45,
      build: 1.0,
      break: 0.4,
    },
  },
  {
    genreId: 'hiphop',
    profiles: {
      drums: TRAP_HATS,
      rhythm: TRAP_HATS,
      bass: TRAP_BASS,
      harmony: LOFI_RHODES,
      melody: TRAP_MELODY,
      lead: TRAP_MELODY,
      texture: LOFI_PADS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.5,
      verse: 0.8,
      chorus: 1.2,
      bridge: 0.65,
      outro: 0.4,
      build: 1.1,
      break: 0.35,
    },
  },
  {
    genreId: 'cinematic',
    profiles: {
      drums: LOFI_DRUMS,
      rhythm: LOFI_DRUMS,
      bass: CINEMATIC_BASS,
      harmony: CINEMATIC_STRINGS,
      melody: TRAP_MELODY,
      lead: TRAP_MELODY,
      texture: CINEMATIC_STRINGS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.5,
      verse: 0.7,
      chorus: 1.3,
      bridge: 0.8,
      outro: 0.5,
      build: 1.15,
      break: 0.35,
    },
  },
  {
    genreId: 'punjabi',
    profiles: {
      drums: LOFI_DRUMS,
      rhythm: LOFI_DRUMS,
      bass: LOFI_BASS,
      harmony: LOFI_RHODES,
      melody: LOFI_MELODY,
      lead: LOFI_MELODY,
      texture: LOFI_PADS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.6,
      verse: 0.85,
      chorus: 1.3,
      bridge: 0.7,
      outro: 0.5,
      build: 1.1,
      break: 0.4,
    },
  },
  {
    genreId: 'edm',
    profiles: {
      drums: TRAP_HATS,
      rhythm: TRAP_HATS,
      bass: TRAP_BASS,
      harmony: LOFI_RHODES,
      melody: TRAP_MELODY,
      lead: TRAP_MELODY,
      texture: LOFI_PADS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.4,
      verse: 0.7,
      chorus: 1.4,
      bridge: 0.55,
      outro: 0.35,
      build: 1.2,
      break: 0.25,
    },
  },
  {
    genreId: 'jazz',
    profiles: {
      drums: LOFI_DRUMS,
      rhythm: LOFI_DRUMS,
      bass: LOFI_BASS,
      harmony: LOFI_RHODES,
      melody: LOFI_MELODY,
      lead: LOFI_MELODY,
      texture: LOFI_PADS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.55,
      verse: 0.75,
      chorus: 1.1,
      bridge: 0.8,
      outro: 0.5,
      build: 1.0,
      break: 0.4,
    },
  },
  {
    genreId: 'rock',
    profiles: {
      drums: LOFI_DRUMS,
      rhythm: LOFI_DRUMS,
      bass: CINEMATIC_BASS,
      harmony: LOFI_RHODES,
      melody: TRAP_MELODY,
      lead: TRAP_MELODY,
      texture: LOFI_PADS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.5,
      verse: 0.8,
      chorus: 1.3,
      bridge: 0.65,
      outro: 0.4,
      build: 1.15,
      break: 0.3,
    },
  },
  {
    genreId: 'ambient',
    profiles: {
      drums: LOFI_DRUMS,
      rhythm: LOFI_DRUMS,
      bass: CINEMATIC_BASS,
      harmony: LOFI_PADS,
      melody: LOFI_PADS,
      lead: LOFI_PADS,
      texture: CINEMATIC_STRINGS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.4,
      verse: 0.55,
      chorus: 0.75,
      bridge: 0.65,
      outro: 0.35,
      build: 0.7,
      break: 0.3,
    },
  },
  {
    genreId: 'world',
    profiles: {
      drums: LOFI_DRUMS,
      rhythm: LOFI_DRUMS,
      bass: LOFI_BASS,
      harmony: LOFI_RHODES,
      melody: LOFI_MELODY,
      lead: LOFI_MELODY,
      texture: LOFI_PADS,
      fx: LOFI_PADS,
    },
    sectionMultipliers: {
      intro: 0.5,
      verse: 0.75,
      chorus: 1.15,
      bridge: 0.7,
      outro: 0.45,
      build: 1.05,
      break: 0.35,
    },
  },
];

// ---------------------------------------------------------------------------
// Default profile (fallback when specific profile not found)
// ---------------------------------------------------------------------------

const DEFAULT_PROFILE: DensityProfile = {
  rhythmicSubdivision: 0.5,
  noteFrequency: 0.45,
  sustainBeats: 0.5,
  syncopation: 0.3,
  ghostNoteProbability: 0.1,
  ghostNoteVelocity: [0.12, 0.25],
  octaveRange: [48, 72],
  octaveJumpProbability: 0.08,
  accentPattern: ACCENTS_LIGHT,
  passingToneFrequency: 0.15,
  targetNotesPerBar: 3,
  anticipationProbability: 0.2,
};

// ---------------------------------------------------------------------------
// Lookup functions
// ---------------------------------------------------------------------------

export function getDensityProfile(
  genreId: string,
  role: TrackRole
): DensityProfile {
  const genreProfile = GENRE_DENSITY_PROFILES.find((g) => g.genreId === genreId);
  if (!genreProfile) return DEFAULT_PROFILE;
  return genreProfile.profiles[role] ?? DEFAULT_PROFILE;
}

export function getSectionMultiplier(
  genreId: string,
  section: ArrangementSection
): number {
  const genreProfile = GENRE_DENSITY_PROFILES.find((g) => g.genreId === genreId);
  if (!genreProfile) return 1.0;
  return genreProfile.sectionMultipliers[section] ?? 1.0;
}

export function getEffectiveNotesPerBarTarget(
  genreId: string,
  role: TrackRole,
  section: ArrangementSection,
  intensity: number
): number {
  const profile = getDensityProfile(genreId, role);
  const sectionMul = getSectionMultiplier(genreId, section);
  const baseTarget = profile.targetNotesPerBar;
  return baseTarget * sectionMul * (0.6 + 0.4 * intensity);
}

export function getSubdivisionBeats(
  genreId: string,
  role: TrackRole,
  section: ArrangementSection,
  intensity: number
): number {
  const profile = getDensityProfile(genreId, role);
  const base = profile.rhythmicSubdivision;
  const sectionMul = getSectionMultiplier(genreId, section);
  const adjusted = base / Math.max(0.25, sectionMul * (0.5 + 0.5 * intensity));
  return Math.max(0.125, Math.min(2, adjusted));
}
