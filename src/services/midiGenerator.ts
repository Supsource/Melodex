import { getPrimaryClipsUnmerged, getProjectLength, normalizeArrangement, normalizeTrackClips } from '../common/project';
import type {
  ArrangementSection,
  JsonValue,
  MidiClip,
  MidiNoteEvent,
  MusicProject,
  MusicStyle,
  Track,
  TrackRole,
  TrackType,
  TrackMidiData
} from '../common/types';
import { syncClipFields } from '../common/clips';
import { defaultInstrumentForTrackType } from '../common/audio';
import { generateArrangementPlan, generateSectionLengths, type ArrangementPlan } from '../musicEngine/arrangementEngine';
import { applyGrooveHumanization, deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';
import { humanizeMidi, type GrooveTemplate } from './humanizationEngine';
import { buildSongBrain, type SongBrain } from '../musicEngine/songBrain';
import {
  createGenerationToken,
  coreStyleFor,
  pickVariation,
  pickEnergyCurve,
  MELODY_RHYTHM_SHAPES,
  CHORD_RHYTHM_PATTERNS,
  ENERGY_CURVE_SECTIONS
} from '../musicEngine/generationVariation';
import {
  drumPatterns,
  bassGrooves,
  tablaPatterns,
  dholPatterns,
  worldPercPatterns
} from '../musicTheory';
import { getGenreProfile, type GenreProfile } from '../music/genreProfiles';
import {
  PUNJABI_GROOVE,
  buildPunjabiGrooveContext,
  generatePunjabiHook,
  grooveOffset,
  isPunjabiDholakTrackName,
  isPunjabiDholTrackName,
  punjabiAccentMultiplier,
  punjabiAccentedVelocity,
  punjabiBassLockSteps,
  punjabiChorusDropImpactContext,
  punjabiContrastMelodicLayer,
  punjabiDholakLayerFromContext,
  punjabiDholHitSteps,
  punjabiHookCarrierChorusContext,
  punjabiMelodicPreDropContext,
  punjabiOffbeatTimePush,
  punjabiSectionEnergyScalar,
  punjabiSwungStep,
  type PunjabiExpressiveRole,
  type PunjabiGrooveContext,
  type PunjabiHook
} from '../music/punjabiGrooveEngine';
import { generateSectionInstrumentation } from '../musicEngine/sectionInstrumentation';
import { pickChordProgression } from '../musicEngine/generationVariation';
import { getMoodProfile, DEBUG_MUSIC_GENERATION, type Mood } from '../music/moodEngine';
import { styleMoodToEmotionMood } from '../music/moodMapping';
import { getInstrumentEmotion, mapTrackTypeToInstrumentType } from '../music/instrumentEmotion';
import { getMaxMelodicInterval } from '../music/melodyRules';
import { applyRhythmDensity } from '../music/rhythmDensity';
import {
  getSectionEnergy,
  getSectionDensity,
  getSectionIntensity,
  getSectionOctaveShift,
  getSectionVelocity,
  getSectionRhythm,
  type RhythmComplexity
} from '../music/sectionEnergy';
import { generateMelody as engineGenerateMelody, type Note, clearMotifCache } from '../music/melodyEngine';
import { generateHookMelody } from '../music/hookEngine';
import { bassRhythmPatternForBar, shouldAddApproachTone } from './bassEngine';
import { getDrumVariationTypeForBar } from './drumArrangementEngine';
import {
  generatePhraseFromMotif as buildPhraseFromMotifEngine,
  generateHook as buildHookFromMotifEngine,
  type Phrase as MotifPhrase,
  type PhraseStyleConstraints
} from '../music/motifEngine';
import {
  getActiveChordAtTime,
  getChordTones as getChordPitchClasses,
  pickMelodicPitchForTime,
  resolvePitchToChordRole
} from '../music/harmonicContext';
import { applyDropouts } from './dropoutEngine';
import { getLoopLength, shouldTrackPlay } from './arrangementActivity';
import {
  selectMelodyPattern,
  selectRhythmPattern,
  selectBassPattern,
  selectAmbientPattern
} from '../music/generators/patternLibrary';
import { generateGlobalMotif, getMotifPitch, getMotifRhythm, type GlobalMotif } from '../music/globalMotif';

/**
 * Role mapping for track types to generator categories.
 * Allows TrackOrchestrator to use expressive instrument names (sitar, violin, flute)
 * while MIDI generator knows which generator to use.
 */
type GeneratorRole = 'drum' | 'percussion' | 'bass' | 'harmony' | 'melody' | 'ambient' | 'fx';
const BEATS_PER_BAR = 4;
const SECTION_CONTRAST: Partial<Record<ArrangementSection, { density: number; velocity: number }>> = {
  intro: { density: 0.4, velocity: 0.7 },
  verse: { density: 0.8, velocity: 0.9 },
  chorus: { density: 1.0, velocity: 1.1 }
};

function getGeneratorRole(type: TrackType): GeneratorRole {
  switch (type) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
      return 'drum';
    
    case 'percussion':
      return 'percussion';
    
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    
    case 'piano':
    case 'electric_piano':
    case 'organ':
    case 'guitar':
    case 'strings':
    case 'pads':
    case 'choir_pad':
    case 'synth':
      return 'harmony';
    
    case 'lead':
    case 'synth_lead':
    case 'pluck':
    case 'violin':
    case 'cello':
    case 'bansuri':
    case 'flute':
    case 'sitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
    case 'vocals':
      return 'melody';
    
    case 'ambient':
    case 'ambient_pad':
      return 'ambient';
    
    case 'fx':
    case 'riser':
    case 'impact':
    case 'noise':
    default:
      return 'fx';
  }
}

/**
 * Maps TrackType to TrackRole for role-based generation.
 * Every track must have exactly one role.
 * 
 * Role definitions:
 * - melody: Single-line instruments that carry the main tune
 * - harmony: Chord instruments that support the melody
 * - bass: Low-frequency instruments that establish harmonic foundation
 * - rhythm: Percussive instruments that provide groove
 * - texture: Ambient instruments that fill the sonic space
 */
export function getTrackRole(type: TrackType): TrackRole {
  switch (type) {
    case 'lead':
    case 'synth_lead':
    case 'pluck':
    case 'violin':
    case 'cello':
    case 'bansuri':
    case 'flute':
    case 'sitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
      return 'melody';
      
    case 'piano':
    case 'electric_piano':
    case 'organ':
    case 'strings':
    case 'choir_pad':
      return 'harmony';
      
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
      
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
    case 'percussion':
      return 'rhythm';
      
    case 'pads':
    case 'ambient_pad':
    case 'ambient':
    case 'synth':
    case 'fx':
    case 'riser':
    case 'impact':
      return 'texture';
      
    case 'vocals':
      return 'melody';
      
    default:
      return 'harmony';
  }
}

const ROLE_ORDER: Record<TrackRole, number> = {
  harmony: 0,
  bass: 1,
  melody: 2,
  lead: 2,
  rhythm: 3,
  drums: 3,
  texture: 4,
  fx: 4
};

function sortTracksByRole(trackTypes: TrackType[]): TrackType[] {
  return [...trackTypes].sort((a, b) => {
    const roleA = getTrackRole(a);
    const roleB = getTrackRole(b);
    return ROLE_ORDER[roleA] - ROLE_ORDER[roleB];
  });
}

type RoleRule = {
  allowed: boolean;
  maxCount?: number;
  minTracks?: number;
  minimalMode?: boolean;
};

type SectionRoleRules = Record<TrackRole, RoleRule>;

function getSectionRoleRules(section: ArrangementSection): SectionRoleRules {
  switch (section) {
    case 'intro':
      return {
        melody: { allowed: false },
        lead: { allowed: false },
        harmony: { allowed: true, maxCount: 1 },
        bass: { allowed: true },
        rhythm: { allowed: true, minimalMode: true },
        drums: { allowed: true, minimalMode: true },
        texture: { allowed: true, maxCount: 1 },
        fx: { allowed: true, maxCount: 1 }
      };
    case 'verse':
      return {
        melody: { allowed: true, maxCount: 1 },
        lead: { allowed: true, maxCount: 1 },
        harmony: { allowed: true, maxCount: 1 },
        bass: { allowed: true },
        rhythm: { allowed: true },
        drums: { allowed: true },
        texture: { allowed: true, minTracks: 1 },
        fx: { allowed: true, minTracks: 1 }
      };
    case 'chorus':
      return {
        melody: { allowed: true, maxCount: 1 },
        lead: { allowed: true, maxCount: 1 },
        harmony: { allowed: true, maxCount: 2 },
        bass: { allowed: true },
        rhythm: { allowed: true },
        drums: { allowed: true },
        texture: { allowed: true, minTracks: 1 },
        fx: { allowed: true, minTracks: 1 }
      };
    case 'bridge':
      return {
        melody: { allowed: true, maxCount: 1 },
        lead: { allowed: true, maxCount: 1 },
        harmony: { allowed: true, maxCount: 1 },
        bass: { allowed: true },
        rhythm: { allowed: true, minimalMode: true },
        drums: { allowed: true, minimalMode: true },
        texture: { allowed: true, minTracks: 1 },
        fx: { allowed: true, minTracks: 1 }
      };
    case 'outro':
      return {
        melody: { allowed: false },
        lead: { allowed: false },
        harmony: { allowed: true, maxCount: 1 },
        bass: { allowed: true },
        rhythm: { allowed: true, minimalMode: true },
        drums: { allowed: true, minimalMode: true },
        texture: { allowed: true, maxCount: 1 },
        fx: { allowed: true, maxCount: 1 }
      };
    default:
      return {
        melody: { allowed: true },
        lead: { allowed: true },
        harmony: { allowed: true },
        bass: { allowed: true },
        rhythm: { allowed: true },
        drums: { allowed: true },
        texture: { allowed: true },
        fx: { allowed: true }
      };
  }
}

interface TrackRoleTracker {
  trackIndexByRole: Map<TrackRole, number>;
  primaryByRole: Map<TrackRole, TrackType | null>;
  hasMelodyTrack: boolean;
}

function createTrackRoleTracker(tracks: Track[], section: ArrangementSection): TrackRoleTracker {
  const tracker: TrackRoleTracker = {
    trackIndexByRole: new Map(),
    primaryByRole: new Map(),
    hasMelodyTrack: false
  };

  for (const track of tracks) {
    const role = getTrackRole(track.type);

    if (role === 'melody') {
      tracker.hasMelodyTrack = true;
    }

    const currentIndex = tracker.trackIndexByRole.get(role) ?? 0;
    tracker.trackIndexByRole.set(role, currentIndex + 1);

    if (currentIndex === 0) {
      tracker.primaryByRole.set(role, track.type);
    }
  }

  return tracker;
}

function isTrackPrimaryForRole(trackType: TrackType, tracker: TrackRoleTracker): boolean {
  const role = getTrackRole(trackType);
  return tracker.primaryByRole.get(role) === trackType;
}

function isTrackSecondaryForRole(trackType: TrackType, tracker: TrackRoleTracker): boolean {
  const role = getTrackRole(trackType);
  return tracker.primaryByRole.get(role) !== undefined && tracker.primaryByRole.get(role) !== trackType;
}

/**
 * Module-level song state — set once at the top of generateSongStructure().
 * Safe as module variables: JS is single-threaded and generation is synchronous.
 */
let _genToken = 'init';

/** Template-derived note density (Phase B: template affects generation). */
let _templateNoteDensity = 0.6;

/** Template-derived swing amount. */
let _templateSwing = 0.08;

/** Template-derived rhythm spacing. */
let _templateRhythmSpacing = 0.5;

/** Template-derived chord complexity. */
let _templateChordComplexity = 0.6;

/** Global motif - single source of truth for all track generation. */
let _globalMotif: GlobalMotif | null = null;

/** Section-specific octave offset calculation - derived from section type */
function getSectionOctaveOffset(section: ArrangementSection): number {
  switch (section) {
    case 'chorus': return 1;
    case 'bridge': return -1;
    case 'outro': return -1;
    case 'intro': return 0;
    case 'verse': return 0;
    case 'build': return 0;
    case 'break': return -1;
    default: return 0;
  }
}

/** Per-section energy multipliers [intro, verse, chorus, bridge, outro]. */
let _energyCurve: number[] = [0.72, 0.86, 1.00, 0.84, 0.62];

/** Random melody seed per generation so melodic phrasing diverges across prompts. */
let _melodySeed = 0;

/** Sections that immediately precede a chorus — receive a drum fill. */
let _preChorusSections = new Set<ArrangementSection>();

interface ArrangementSectionConfig {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
}

interface DrumPatternRecipe {
  kick?: number[];
  snare?: number[];
  hat?: number[];
  ghostSnare?: number[];
  swing?: number;
}

interface VelocityProfileRecipe {
  drums?: number[];
  chords?: number[];
  bass?: number[];
  texture?: number[];
}

interface SectionRecipe {
  durationBars?: number;
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  velocityScale?: number;
  swing?: number;
  octaveShift?: number;
}

interface GenerationRecipe {
  progression?: string[];
  chordStyle?: string;
  drumPattern?: DrumPatternRecipe;
  bassStyle?: string;
  padStyle?: string;
  melodyIdea?: string;
  velocityProfile?: VelocityProfileRecipe;
  sections?: Partial<Record<ArrangementSection, SectionRecipe>>;
}

interface GenerateMidiOptions {
  style: MusicStyle;
  targetTrackIds?: string[];
  targetSections?: ArrangementSection[];
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  mood?: 'chill' | 'focused' | 'emotional' | 'energetic';
  harmonicStyle?: 'standard' | 'jazzy';
  recipe?: GenerationRecipe;
  grooveEnabled?: boolean;
  grooveIntensity?: 'tight' | 'medium' | 'loose';
  /** Unique token injected by projectComposer per user action. */
  generationToken?: string;
}

interface PatchSectionConfig {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
}

interface MidiPatchRange {
  startBar?: number;
  lengthBars?: number;
  endBar?: number;
  midi?: number[];
}

interface MidiPatchOperationRemoveNotes {
  type: 'remove_notes';
  range: MidiPatchRange;
}

interface MidiPatchOperationAddNotes {
  type: 'add_notes';
  notes: MidiNoteEvent[];
}

interface MidiPatchOperationChangeVelocity {
  type: 'change_velocity';
  range?: MidiPatchRange;
  delta: number;
}

interface MidiPatchOperationChangeDensity {
  type: 'change_density';
  range?: MidiPatchRange;
  percent: number;
}

interface MidiPatchOperationMuteRange {
  type: 'mute_range';
  range: MidiPatchRange;
}

export type MidiPatchOperation =
  | MidiPatchOperationRemoveNotes
  | MidiPatchOperationAddNotes
  | MidiPatchOperationChangeVelocity
  | MidiPatchOperationChangeDensity
  | MidiPatchOperationMuteRange;

export interface GenerateMidiPatchInput {
  track: Track;
  section: PatchSectionConfig;
  existingNotes: MidiNoteEvent[];
  changes: Record<string, unknown>;
}

export interface GenerateMidiPatchResult {
  operations: MidiPatchOperation[];
  operation: string;
  barsModified: number;
}

interface MidiPatchBounds {
  startBar: number;
  lengthBars: number;
}

interface MidiPatchApplicationStats {
  notesAdded: number;
  notesRemoved: number;
  velocityChanges: number;
}

interface TrackGenerationState {
  style: MusicStyle;
  genreProfile: GenreProfile;
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  emotionMood: Mood;
  harmonicStyle: 'standard' | 'jazzy';
  intensity: number;
  noteDensity: number;
  drumComplexity: number;
  octaveShift: number;
  registerHint: 'low' | 'mid' | 'high';
  recipe: GenerationRecipe;
  bpm: number;
  /** Shared pentatonic hook for Punjabi — all melodic/bass layers derive from this. */
  punjabiHook?: PunjabiHook;
}

type ArrangementProfile = ArrangementPlan['sections'][number];

const SECTION_ORDER: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11
};

const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11] as const;
const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10] as const;

interface GeneratedTrackBlueprint {
  name: string;
  color: string;
  volume: number;
  pan: number;
  template: NonNullable<TrackMidiData['template']>;
  noteDensity: number;
  intensity: number;
  drumComplexity?: number;
  registerHint: 'low' | 'mid' | 'high';
}

const AUTO_TRACK_ORDER: TrackType[] = ['drums', 'percussion', 'bass', 'piano', 'pads', 'guitar', 'lead', 'strings', 'ambient', 'fx'];

const GENERATED_TRACK_BLUEPRINTS: Partial<Record<TrackType, GeneratedTrackBlueprint>> = {
  drums: { name: 'Drums', color: '#ff7a59', volume: -3, pan: 0, template: 'hiphop', noteDensity: 0.7, intensity: 0.82, drumComplexity: 0.72, registerHint: 'mid' },
  percussion: { name: 'Percussion', color: '#ff9b71', volume: -8, pan: 0.12, template: 'hiphop', noteDensity: 0.54, intensity: 0.66, drumComplexity: 0.62, registerHint: 'mid' },
  bass: { name: 'Bass', color: '#58d5ff', volume: -4, pan: 0, template: 'lofi', noteDensity: 0.54, intensity: 0.72, registerHint: 'low' },
  piano: { name: 'Piano', color: '#ffd166', volume: -5, pan: -0.12, template: 'lofi', noteDensity: 0.6, intensity: 0.76, registerHint: 'mid' },
  pads: { name: 'Pads', color: '#b785ff', volume: -7, pan: 0.14, template: 'lofi', noteDensity: 0.42, intensity: 0.66, registerHint: 'mid' },
  lead: { name: 'Lead', color: '#ff9ecf', volume: -7, pan: 0.02, template: 'hiphop', noteDensity: 0.52, intensity: 0.78, registerHint: 'high' },
  guitar: { name: 'Guitar', color: '#ffcf7d', volume: -7, pan: -0.18, template: 'lofi', noteDensity: 0.5, intensity: 0.68, registerHint: 'mid' },
  synth: { name: 'Synth', color: '#b785ff', volume: -7, pan: 0.12, template: 'lofi', noteDensity: 0.48, intensity: 0.68, registerHint: 'mid' },
  strings: { name: 'Strings', color: '#7fe7c4', volume: -6, pan: 0.1, template: 'cinematic', noteDensity: 0.44, intensity: 0.78, registerHint: 'high' },
  ambient: { name: 'Ambient', color: '#62c8a7', volume: -11, pan: 0.18, template: 'cinematic', noteDensity: 0.22, intensity: 0.48, registerHint: 'high' },
  vocals: { name: 'Vocals', color: '#ff9ecf', volume: -5, pan: 0.03, template: 'lofi', noteDensity: 0.4, intensity: 0.64, registerHint: 'high' },
  fx: { name: 'FX', color: '#45d483', volume: -10, pan: 0.2, template: 'cinematic', noteDensity: 0.24, intensity: 0.46, registerHint: 'high' },
  other: { name: 'Track', color: '#9aa3b2', volume: -6, pan: 0, template: 'lofi', noteDensity: 0.5, intensity: 0.6, registerHint: 'mid' }
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getMoodAdjustedVelocity(
  baseVelocity: number,
  emotionMood: Mood,
  section: ArrangementSection,
  trackType: string
): number {
  const moodProfile = getMoodProfile(emotionMood);
  const instrumentType = mapTrackTypeToInstrumentType(trackType);
  const instEmotion = getInstrumentEmotion(instrumentType, emotionMood);
  const sectionEnergy = getSectionEnergy(section);

  const moodVelocity = baseVelocity * moodProfile.velocityRange[0] + 
    (moodProfile.velocityRange[1] - moodProfile.velocityRange[0]) * 0.5;
  
  const adjustedVelocity = moodVelocity * instEmotion.velocityMultiplier * sectionEnergy;
  
  return clamp(adjustedVelocity, 0.12, 1);
}

function getMoodAdjustedDensity(
  baseDensity: number,
  emotionMood: Mood
): number {
  const moodProfile = getMoodProfile(emotionMood);
  const blendedDensity = baseDensity * 0.5 + moodProfile.rhythmDensity * 0.5;
  return clamp(blendedDensity, 0.1, 1);
}

function normalizeNumber(value: unknown, fallback: number, min = 0.1, max = 1): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

function normalizeStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const values = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  return values.length > 0 ? values : undefined;
}

function normalizeNumberArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const values = value.filter((entry): entry is number => typeof entry === 'number' && Number.isFinite(entry));
  return values.length > 0 ? values : undefined;
}

function normalizePatchPercent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }

  return Math.abs(value) > 1 ? value / 100 : value;
}

function normalizePatchRange(range: unknown): MidiPatchRange | undefined {
  if (typeof range !== 'object' || range === null) {
    return undefined;
  }

  const nextRange = range as Record<string, unknown>;
  const midi = normalizeNumberArray(nextRange.midi);

  return {
    ...(typeof nextRange.startBar === 'number' ? { startBar: nextRange.startBar } : {}),
    ...(typeof nextRange.lengthBars === 'number' ? { lengthBars: nextRange.lengthBars } : {}),
    ...(typeof nextRange.endBar === 'number' ? { endBar: nextRange.endBar } : {}),
    ...(midi ? { midi } : {})
  };
}

function normalizePatchVelocityDelta(changes: Record<string, unknown>, track: Track): number {
  if (typeof changes.velocityDelta === 'number' && Number.isFinite(changes.velocityDelta)) {
    return changes.velocityDelta;
  }

  if (track.type === 'drums' || track.type === 'percussion') {
    if (changes.punchier === true || changes.operation === 'punchier') {
      return 0.14;
    }

    if (typeof changes.intensity === 'number' && Number.isFinite(changes.intensity)) {
      const currentIntensity = normalizeNumber(track.midiData?.intensity, 0.72);
      return (changes.intensity - currentIntensity) * 0.24;
    }
  }

  return 0;
}

function normalizePatchDensityDelta(changes: Record<string, unknown>, track: Track): number {
  if (typeof changes.densityDelta === 'number' && Number.isFinite(changes.densityDelta)) {
    return normalizePatchPercent(changes.densityDelta);
  }

  if (typeof changes.noteDensity === 'number' && Number.isFinite(changes.noteDensity)) {
    const currentDensity = normalizeNumber(track.midiData?.noteDensity, 0.58);
    return changes.noteDensity - currentDensity;
  }

  if ((track.type === 'drums' || track.type === 'percussion') && (changes.punchier === true || changes.operation === 'punchier')) {
    return 0.14;
  }

  return 0;
}

function getEffectiveMood(track: Track, projectId: string): Mood {
  if (track.midiData?.emotionMood) {
    return track.midiData.emotionMood;
  }

  const styleMood = track.midiData?.mood ?? 'chill';
  return styleMoodToEmotionMood(styleMood, { seed: `${projectId}:${track.id}` });
}

function jsonEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function mergeRecipe(base: GenerationRecipe, patch: GenerationRecipe): GenerationRecipe {
  const mergedSections =
    base.sections || patch.sections
      ? Object.fromEntries(
        SECTION_ORDER
          .map((section) => [section, { ...(base.sections?.[section] ?? {}), ...(patch.sections?.[section] ?? {}) }] as const)
          .filter(([, value]) => Object.keys(value as object).length > 0)
      ) as Partial<Record<ArrangementSection, SectionRecipe>>
      : undefined;

  return {
    ...base,
    ...patch,
    ...(base.drumPattern || patch.drumPattern
      ? { drumPattern: { ...(base.drumPattern ?? {}), ...(patch.drumPattern ?? {}) } }
      : {}),
    ...(base.velocityProfile || patch.velocityProfile
      ? { velocityProfile: { ...(base.velocityProfile ?? {}), ...(patch.velocityProfile ?? {}) } }
      : {}),
    ...(mergedSections ? { sections: mergedSections } : {})
  };
}

function velocityProfileFromArray(values: number[], trackType: Track['type']): VelocityProfileRecipe {
  if (trackType === 'drums' || trackType === 'percussion') return { drums: values };
  if (trackType === 'bass') return { bass: values };
  if (trackType === 'piano' || trackType === 'pads' || trackType === 'synth' || trackType === 'guitar') return { chords: values };
  return { texture: values };
}

function recipeFromMidiData(midiData: TrackMidiData | undefined, trackType: Track['type']): GenerationRecipe {
  const velocityArray = normalizeNumberArray(midiData?.velocityProfile);

  return {
    ...(Array.isArray(midiData?.chordProgression) ? { progression: midiData.chordProgression } : {}),
    ...(typeof midiData?.chordStyle === 'string' ? { chordStyle: midiData.chordStyle } : {}),
    ...(typeof midiData?.bassStyle === 'string' ? { bassStyle: midiData.bassStyle } : {}),
    ...(typeof midiData?.padStyle === 'string' ? { padStyle: midiData.padStyle } : {}),
    ...(typeof midiData?.melodyIdea === 'string' ? { melodyIdea: midiData.melodyIdea } : {}),
    ...(midiData?.drumPattern && typeof midiData.drumPattern === 'object' ? { drumPattern: midiData.drumPattern as DrumPatternRecipe } : {}),
    ...(velocityArray ? { velocityProfile: velocityProfileFromArray(velocityArray, trackType) } : {}),
    ...(!velocityArray && midiData?.velocityProfile && typeof midiData.velocityProfile === 'object'
      ? { velocityProfile: midiData.velocityProfile as VelocityProfileRecipe }
      : {}),
    ...(midiData?.sections && typeof midiData.sections === 'object' ? { sections: midiData.sections as Partial<Record<ArrangementSection, SectionRecipe>> } : {})
  };
}

function recipePatchFromChanges(changes: Record<string, unknown>, trackType: Track['type']): GenerationRecipe {
  const progression = normalizeStringArray(changes.progression) ?? normalizeStringArray(changes.chordProgression);
  const velocityArray = normalizeNumberArray(changes.velocityProfile);
  const velocityProfile = velocityArray ? velocityProfileFromArray(velocityArray, trackType) : undefined;
  const drumPattern = typeof changes.drumPattern === 'object' && changes.drumPattern !== null
    ? changes.drumPattern as DrumPatternRecipe
    : undefined;

  return {
    ...(progression ? { progression } : {}),
    ...(typeof changes.chordStyle === 'string' ? { chordStyle: changes.chordStyle } : {}),
    ...(typeof changes.bassStyle === 'string' ? { bassStyle: changes.bassStyle } : {}),
    ...(typeof changes.padStyle === 'string' ? { padStyle: changes.padStyle } : {}),
    ...(typeof changes.melodyIdea === 'string' ? { melodyIdea: changes.melodyIdea } : {}),
    ...(drumPattern ? { drumPattern } : {}),
    ...(velocityProfile ? { velocityProfile } : {})
  };
}

function recipeFromProject(project: MusicProject): GenerationRecipe {
  const progression = normalizeStringArray(project.metadata.chordProgression);

  return {
    ...(progression ? { progression } : {}),
    ...(typeof project.metadata.chordStyle === 'string' ? { chordStyle: project.metadata.chordStyle } : {}),
    ...(typeof project.metadata.bassStyle === 'string' ? { bassStyle: project.metadata.bassStyle } : {}),
    ...(typeof project.metadata.padStyle === 'string' ? { padStyle: project.metadata.padStyle } : {}),
    ...(typeof project.metadata.melodyIdea === 'string' ? { melodyIdea: project.metadata.melodyIdea } : {}),
    ...(project.metadata.drumPattern && typeof project.metadata.drumPattern === 'object' ? { drumPattern: project.metadata.drumPattern as DrumPatternRecipe } : {}),
    ...(project.metadata.velocityProfile && typeof project.metadata.velocityProfile === 'object' ? { velocityProfile: project.metadata.velocityProfile as VelocityProfileRecipe } : {}),
    ...(project.metadata.sections && typeof project.metadata.sections === 'object' ? { sections: project.metadata.sections as Partial<Record<ArrangementSection, SectionRecipe>> } : {})
  };
}

function parseKey(key: string): { tonic: string; isMinor: boolean } {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonic = NOTE_TO_SEMITONE[tonicRaw ?? 'A'] !== undefined ? tonicRaw ?? 'A' : 'A';
  const isMinor = modeRaw?.toLowerCase().includes('minor') ?? true;
  return { tonic, isMinor };
}

function midiToPitch(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${noteNames[((midi % 12) + 12) % 12] ?? 'C'}${Math.floor(midi / 12) - 1}`;
}

function note(midi: number, time: number, duration: number, velocity: number): MidiNoteEvent {
  const normalizedTime = Number(Math.max(0, time).toFixed(6));
  const normalizedDuration = Number(Math.max(0.03125, duration).toFixed(6));
  return { id: crypto.randomUUID(), midi, pitch: midiToPitch(midi), time: normalizedTime, duration: normalizedDuration, velocity: clamp(velocity, 0.12, 1) };
}

function beatsToBars(beats: number): number {
  return beats / BEATS_PER_BAR;
}

function sectionBarVelocityMultiplier(
  section: ArrangementSectionConfig,
  absoluteBeat: number,
  role: 'drums' | 'bass' | 'lead'
): number {
  const sectionStart = section.barStart - 1;
  const barIndex = Math.max(0, Math.floor(absoluteBeat - sectionStart));
  const ramp = barIndex === 0 ? 0.7 : 1.0;
  const micro = 1 + deterministicRange(`${_genToken}:bar-velocity:${role}:${section.section}:${barIndex}`, -0.05, 0.05);
  return clamp(ramp * micro, 0.6, 1.05);
}

function randomMelodySeed(): number {
  return Math.floor(deterministicUnit(`${_genToken}:rand`) * 1_000_000_000);
}

function melodySeedKey(...parts: Array<string | number>): string {
  return `${_genToken}:melody:${_melodySeed}:${parts.join(':')}`;
}

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function scalePitchClasses(key: ReturnType<typeof parseKey>): number[] {
  const root = NOTE_TO_SEMITONE[key.tonic] ?? 9;
  const intervals = key.isMinor ? MINOR_SCALE_INTERVALS : MAJOR_SCALE_INTERVALS;
  return intervals.map((interval) => (root + interval) % 12);
}

function candidatePitchesFromPitchClasses(pitchClasses: number[], minMidi: number, maxMidi: number): number[] {
  const candidates: number[] = [];

  for (let midi = minMidi; midi <= maxMidi; midi += 1) {
    if (pitchClasses.includes(pitchClass(midi))) {
      candidates.push(midi);
    }
  }

  return candidates;
}

function chooseNearestPitch(candidates: number[], reference: number, seed: string): number {
  if (candidates.length === 0) {
    return clamp(reference, 48, 96);
  }

  return [...candidates].sort((left, right) => {
    const distanceDelta = Math.abs(left - reference) - Math.abs(right - reference);
    if (Math.abs(distanceDelta) > 0.001) {
      return distanceDelta;
    }

    return deterministicUnit(`${seed}:${left}:${right}`) > 0.5 ? 1 : -1;
  })[0] ?? candidates[0]!;
}

function phraseSignature(notes: MidiNoteEvent[], phraseStart: number): string[] {
  return notes
    .slice()
    .sort((left, right) => left.time - right.time || left.midi - right.midi)
    .map((entry) => `${Math.round((entry.time - phraseStart) * 16)}:${pitchClass(entry.midi)}:${Math.round(entry.duration * 16)}`);
}

function phraseSimilarity(left: string[], right: string[]): number {
  const maxLength = Math.max(left.length, right.length, 1);
  let matches = 0;

  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    if (left[index] === right[index]) {
      matches += 1;
    }
  }

  return matches / maxLength;
}

function getRootMidi(tonic: string, octave: number): number {
  return 12 * (octave + 1) + (NOTE_TO_SEMITONE[tonic] ?? 9);
}

function parseChordSymbol(symbol: string, key: ReturnType<typeof parseKey>, octave: number): number[] {
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i);

  if (!match) {
    const root = getRootMidi(key.tonic, octave);
    return [root, root + (key.isMinor ? 3 : 4), root + 7];
  }

  const [, rootToken = key.tonic, qualityToken, extensionToken, alterationToken, slashToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootMidi = 12 * (octave + 1) + (NOTE_TO_SEMITONE[rootName] ?? NOTE_TO_SEMITONE[key.tonic] ?? 9);
  const quality = (qualityToken ?? '').toLowerCase();
  const intervals = quality === 'dim'
    ? [0, 3, 6]
    : quality === 'aug'
      ? [0, 4, 8]
      : quality === 'sus2'
        ? [0, 2, 7]
        : quality === 'sus4'
          ? [0, 5, 7]
          : quality === 'min' || quality === 'm'
            ? [0, 3, 7]
            : [0, 4, 7];

  const notes = [...intervals];
  const extension = extensionToken ? Number(extensionToken) : 0;

  if (extension >= 7) notes.push(quality === 'min' || quality === 'm' ? 10 : 11);
  if (extension >= 9) notes.push(14);
  if (extension >= 11) notes.push(17);
  if (extension >= 13) notes.push(21);
  if (quality === 'add' && extension === 9) notes.push(14);
  if (alterationToken === '#9') notes.push(15);
  if (alterationToken === 'b9') notes.push(13);

  const voiced = notes.map((interval) => rootMidi + interval).sort((a, b) => a - b);

  if (slashToken) {
    const bassName = slashToken[0]?.toUpperCase() + slashToken.slice(1);
    const bassSemitone = NOTE_TO_SEMITONE[bassName];
    if (bassSemitone !== undefined) voiced.unshift(12 * octave + bassSemitone);
  }

  return voiced;
}

function getFallbackProgression(
  key: ReturnType<typeof parseKey>,
  harmonicStyle: 'standard' | 'jazzy',
  style: MusicStyle = 'lofi',
  mood: TrackGenerationState['mood'] = 'chill'
): string[] {
  const progression = pickChordProgression(
    key.tonic,
    key.isMinor,
    `${_genToken}:${style}:${mood}:${harmonicStyle}`,
    style
  );

  if (harmonicStyle !== 'jazzy') {
    return progression;
  }

  return progression.map((symbol, index) => {
    if (/\d/.test(symbol)) {
      return symbol;
    }

    if (index % 2 === 0) {
      return symbol.endsWith('m') ? `${symbol}9` : `${symbol}maj7`;
    }

    return symbol.endsWith('m') ? `${symbol}7` : `${symbol}9`;
  });
}

function resolveArrangement(project: MusicProject): ArrangementSectionConfig[] {
  if (project.arrangement.length > 0) {
    return normalizeArrangement(project).map((section) => ({
      id: section.id,
      section: section.type,
      barStart: (section.startBar - 1) * BEATS_PER_BAR + 1,
      barLength: section.length * BEATS_PER_BAR
    }));
  }

  const sections = project.metadata.sections && typeof project.metadata.sections === 'object'
    ? project.metadata.sections as Partial<Record<ArrangementSection, SectionRecipe>>
    : {};
  const defaults = generateSectionLengths(project.durationBars ?? getProjectLength(project));
  let barStart = 1;
  const arrangement: ArrangementSectionConfig[] = [];

  for (const section of SECTION_ORDER) {
    const configuredLength = sections[section]?.durationBars;
    const barLength = Math.max(0, Math.round((configuredLength ?? defaults[section] ?? 0) * BEATS_PER_BAR));

    if (barLength <= 0) {
      continue;
    }

    arrangement.push({ id: `section-${arrangement.length + 1}-${section}`, section, barStart, barLength });
    barStart += barLength;
  }

  if (arrangement.length === 0) {
    arrangement.push({
      id: 'section-1-verse',
      section: 'verse',
      barStart: 1,
      barLength: Math.max(8, project.durationBars ?? getProjectLength(project)) * BEATS_PER_BAR
    });
  }

  return arrangement;
}

function sectionDefaults(section: ArrangementSection): SectionRecipe {
  const intensity = getSectionIntensity(section);
  const noteDensity = getSectionDensity(section);
  const velocityScale = getSectionVelocity(section);
  const octaveShift = getSectionOctaveShift(section);
  
  let drumComplexity: number;
  let swing: number;
  
  switch (section) {
    case 'intro':
      drumComplexity = 0.15;
      swing = 0.03;
      break;
    case 'chorus':
      drumComplexity = 0.92;
      swing = 0.12;
      break;
    case 'bridge':
      drumComplexity = 0.45;
      swing = 0.06;
      break;
    case 'outro':
      drumComplexity = 0.12;
      swing = 0.02;
      break;
    case 'build':
      drumComplexity = 0.75;
      swing = 0.09;
      break;
    case 'break':
      drumComplexity = 0.20;
      swing = 0.02;
      break;
    default:
      drumComplexity = 0.55;
      swing = 0.06;
  }

  return { 
    intensity, 
    noteDensity, 
    drumComplexity, 
    velocityScale, 
    swing,
    octaveShift
  };
}

function normalizePatternSteps(value: number[] | undefined): number[] {
  return (value ?? []).filter((step) => Number.isFinite(step)).sort((a, b) => a - b);
}

function isTrackType(value: string): value is TrackType {
  return value in GENERATED_TRACK_BLUEPRINTS;
}

function preferredTemplateForTrack(type: TrackType, style: GenerateMidiOptions['style']): NonNullable<TrackMidiData['template']> {
  const coreStyle = coreStyleFor(style);

  if (type === 'strings' || type === 'ambient') {
    return coreStyle === 'cinematic' ? 'cinematic' : 'lofi';
  }

  if (type === 'drums' || type === 'percussion' || type === 'lead') {
    return coreStyle === 'cinematic' ? 'cinematic' : 'hiphop';
  }

  return coreStyle;
}

function createGeneratedTrack(
  type: TrackType,
  style: GenerateMidiOptions['style'],
  mood: TrackGenerationState['mood']
): Track {
  const blueprint = GENERATED_TRACK_BLUEPRINTS[type] ?? GENERATED_TRACK_BLUEPRINTS.other!;
  const trackName = GENERATED_TRACK_BLUEPRINTS[type]?.name ?? (type.charAt(0).toUpperCase() + type.slice(1).replace('_', ' '));

  console.log(`[MidiGenerator] Creating fallback track: "${trackName}" (type: ${type})`);

  return {
    id: crypto.randomUUID(),
    name: trackName,
    type,
    role: getTrackRole(type),
    clips: [],
    instrumentId: defaultInstrumentForTrackType(type),
    color: blueprint.color,
    volume: blueprint.volume,
    pan: blueprint.pan,
    muted: false,
    solo: false,
    userCreated: false,
    midiData: {
      clips: [],
      template: preferredTemplateForTrack(type, style),
      noteDensity: blueprint.noteDensity,
      intensity: blueprint.intensity,
      ...(blueprint.drumComplexity !== undefined ? { drumComplexity: blueprint.drumComplexity } : {}),
      registerHint: blueprint.registerHint,
      mood,
      harmonicStyle: 'standard'
    }
  };
}

function satisfiesRequiredTrack(existing: TrackType, required: TrackType): boolean {
  if (existing === required) {
    return true;
  }

  if (required === 'pads' && existing === 'synth') {
    return true;
  }

  if (required === 'lead' && existing === 'vocals') {
    return true;
  }

  return false;
}

function materializeArrangementTracks(
  project: MusicProject,
  style: GenerateMidiOptions['style'],
  mood: TrackGenerationState['mood'],
  arrangementPlan: ArrangementPlan,
  allowFallback: boolean = false,
  allowedTrackTypes?: Set<TrackType>
): Track[] {
  const existingTracks = project.tracks;
  
  if (!allowFallback && existingTracks.length === 0) {
    console.warn('[MidiGenerator] No tracks in project - orchestrator should have created tracks!');
  }
  
  const requiredTrackTypes = allowedTrackTypes
    ? Array.from(allowedTrackTypes)
    : AUTO_TRACK_ORDER.filter((type) =>
      arrangementPlan.sections.some((profile) => profile.instrumentation.includes(type))
    );
  
  const nextTracks: Track[] = [...existingTracks];

  if (allowFallback) {
    requiredTrackTypes.forEach((type) => {
      if (!nextTracks.some((track) => satisfiesRequiredTrack(track.type, type))) {
        nextTracks.push(createGeneratedTrack(type, style, mood));
      }
    });
  }

  console.log('[MidiGenerator] Tracks after materializeArrangementTracks:', nextTracks.length);
  for (const track of nextTracks) {
    console.log(`  - ${track.name} (${track.type})`);
  }

  return nextTracks;
}

function trackGenerationState(track: Track, project: MusicProject, options: GenerateMidiOptions): TrackGenerationState {
  const projectRecipe = mergeRecipe(recipeFromProject(project), options.recipe ?? {});
  const trackRecipe = mergeRecipe(projectRecipe, recipeFromMidiData(track.midiData, track.type));
  const emotionMood = getEffectiveMood(track, project.id);

  const resolvedStyle = (track.midiData?.template ?? options.style) as MusicStyle;
  const genreProfile = getGenreProfile(resolvedStyle);
  const keyParsed = parseKey(project.key);
  const punjabiIdentity = `${project.id}:${project.key}:${_genToken}`;
  const hookScale: 'pentatonic' | 'folk' =
    punjabiTrackDeterministicTag(`${punjabiIdentity}:scale`) % 3 === 0 ? 'folk' : 'pentatonic';
  return {
    style: resolvedStyle,
    genreProfile,
    mood: (track.midiData?.mood ?? options.mood ?? project.metadata.mood ?? 'chill') as TrackGenerationState['mood'],
    emotionMood,
    // Use template chord complexity to influence harmonic style (Phase B)
    harmonicStyle: genreProfile.chordStyle === 'jazzy' || _templateChordComplexity > 0.6 ? 'jazzy' : (
      track.midiData?.harmonicStyle === 'jazzy'
        ? 'jazzy'
        : options.harmonicStyle === 'jazzy' || project.metadata.harmonicStyle === 'jazzy'
          ? 'jazzy'
          : 'standard'
    ),
    intensity: normalizeNumber(track.midiData?.intensity, options.intensity ?? 0.72),
    noteDensity: normalizeNumber(track.midiData?.noteDensity, options.noteDensity ?? 0.58),
    drumComplexity: normalizeNumber(track.midiData?.drumComplexity, options.drumComplexity ?? 0.56),
    octaveShift: 0,
    registerHint: track.midiData?.registerHint === 'low' || track.midiData?.registerHint === 'mid' || track.midiData?.registerHint === 'high'
      ? track.midiData.registerHint
      : 'mid',
    recipe: trackRecipe,
    bpm: project.bpm ?? 120,
    ...(genreProfile.drumPattern === 'punjabi'
      ? { punjabiHook: generatePunjabiHook(keyParsed, hookScale, null, punjabiIdentity) }
      : {})
  };
}

function patchGenerationState(track: Track, changes: Record<string, unknown>): TrackGenerationState {
  const trackRecipe = mergeRecipe(
    recipeFromMidiData(track.midiData, track.type),
    recipePatchFromChanges(changes, track.type)
  );
  const emotionMood = getEffectiveMood(track, track.id);

  const resolvedStyle = (track.midiData?.template ?? 'lofi') as MusicStyle;
  const gp = getGenreProfile(resolvedStyle);
  const patchKey = parseKey(
    typeof changes.key === 'string' ? changes.key : (track.midiData as { key?: string } | undefined)?.key ?? 'A Minor'
  );
  const patchHookId = `${track.id}:${_genToken}:patch`;
  return {
    style: resolvedStyle,
    genreProfile: gp,
    mood: (typeof changes.mood === 'string'
      ? changes.mood
      : track.midiData?.mood ?? 'chill') as TrackGenerationState['mood'],
    emotionMood,
    harmonicStyle: changes.harmonicStyle === 'jazzy'
      ? 'jazzy'
      : changes.harmonicStyle === 'standard'
        ? 'standard'
        : track.midiData?.harmonicStyle === 'jazzy'
          ? 'jazzy'
          : 'standard',
    intensity: normalizeNumber(changes.intensity, track.midiData?.intensity ?? 0.72),
    noteDensity: normalizeNumber(changes.noteDensity, track.midiData?.noteDensity ?? 0.58),
    drumComplexity: normalizeNumber(changes.drumComplexity, track.midiData?.drumComplexity ?? 0.56),
    octaveShift: 0,
    registerHint: track.midiData?.registerHint === 'low' || track.midiData?.registerHint === 'mid' || track.midiData?.registerHint === 'high'
      ? track.midiData.registerHint
      : 'mid',
    recipe: trackRecipe,
    bpm: 120,
    ...(gp.drumPattern === 'punjabi'
      ? {
          punjabiHook: generatePunjabiHook(
            patchKey,
            punjabiTrackDeterministicTag(`${patchHookId}:sc`) % 3 === 0 ? 'folk' : 'pentatonic',
            null,
            patchHookId
          )
        }
      : {})
  };
}

function arrangementProfile(plan: ArrangementPlan, section: ArrangementSection): ArrangementProfile | undefined {
  return plan.sections.find((entry) => entry.section === section);
}

function uniqueTrackTypes(trackTypes: TrackType[]): TrackType[] {
  return [...new Set(trackTypes)];
}

function sectionOptionalInstruments(section: ArrangementSection): TrackType[] {
  if (section === 'chorus') {
    return ['ambient', 'fx', 'percussion', 'strings', 'lead', 'guitar', 'pads', 'piano'];
  }

  if (section === 'bridge') {
    return ['strings', 'lead', 'pads', 'piano', 'guitar', 'fx', 'ambient'];
  }

  return ['ambient', 'fx', 'percussion', 'strings', 'lead', 'guitar', 'pads', 'piano'];
}

function applySectionInstrumentVariation(
  section: ArrangementSectionConfig,
  instrumentation: TrackType[],
  seed: string
): TrackType[] {
  const varied = uniqueTrackTypes(instrumentation);

  if (section.barLength >= 8) {
    const optionalPool = sectionOptionalInstruments(section.section).filter((trackType) => varied.includes(trackType));

    if (optionalPool.length > 0) {
      const dropIndex = Math.floor(deterministicRange(`${seed}:drop`, 0, optionalPool.length - 0.001));
      const toDrop = optionalPool[dropIndex];

      if (toDrop) {
        return varied.filter((trackType) => trackType !== toDrop);
      }
    }
  }

  return varied;
}

function blendSectionValue(base: number, target: number, configured?: number): number {
  if (typeof configured === 'number') {
    return clamp(configured, 0.1, 1);
  }

  return clamp(base * 0.58 + target * 0.42, 0.1, 1);
}

function sectionSwing(section: ArrangementSection, intensity: number, density: number): number {
  if (section === 'intro') return clamp(0.02 + intensity * 0.02, 0.01, 0.04);
  if (section === 'outro') return clamp(0.015 + intensity * 0.015, 0.01, 0.03);
  if (section === 'chorus') return clamp(0.08 + density * 0.04, 0.06, 0.15);
  if (section === 'bridge') return clamp(0.04 + density * 0.03, 0.03, 0.08);
  if (section === 'verse') return clamp(0.06 + density * 0.03, 0.04, 0.12);
  if (section === 'break') return clamp(0.05 + density * 0.03, 0.03, 0.1);
  if (section === 'build') return clamp(0.05 + density * 0.03, 0.03, 0.1);
  return clamp(0.05 + density * 0.03, 0.04, 0.1);
}

function sectionState(base: TrackGenerationState, section: ArrangementSection, profile?: ArrangementProfile): TrackGenerationState {
  const defaults = sectionDefaults(section);
  const configured = base.recipe.sections?.[section] ?? {};
  const genreDensityBias = base.genreProfile.density === 'low' ? 0.88 : base.genreProfile.density === 'high' ? 1.12 : 1;
  const targetIntensity = profile?.intensity ?? defaults.intensity ?? base.intensity;
  const targetDensity = (profile?.noteDensity ?? defaults.noteDensity ?? base.noteDensity) * genreDensityBias;
  const targetDrumComplexity = profile?.drumComplexity ?? defaults.drumComplexity ?? base.drumComplexity;
  const targetOctaveShift = defaults.octaveShift ?? 0;
  const intensity = blendSectionValue(base.intensity, targetIntensity, configured.intensity);
  const noteDensity = blendSectionValue(base.noteDensity, targetDensity, configured.noteDensity);
  const drumComplexity = blendSectionValue(base.drumComplexity, targetDrumComplexity, configured.drumComplexity);
  const octaveShift = targetOctaveShift;

  // Apply template influence on note density (Phase B: template affects generation)
  const templateDensityInfluence = _templateNoteDensity * 0.3;
  const effectiveNoteDensity = clamp(noteDensity * 0.7 + templateDensityInfluence, 0.1, 1);
  
  // Apply per-song energy curve: scales velocity, density, and drum complexity
  // so each song has a unique energy arc (some build gradually, others hit hard early).
  const energyCurveIdx = ENERGY_CURVE_SECTIONS.indexOf(section);
  const energyFactor = energyCurveIdx >= 0 ? (_energyCurve[energyCurveIdx] ?? 1.0) : 1.0;
  const scaledNoteDensityBase = clamp(effectiveNoteDensity * clamp(energyFactor, 0.72, 1.12), 0.1, 1);
  const scaledDrumComplexity = clamp(drumComplexity * clamp(energyFactor, 0.72, 1.12), 0.1, 1);

  const baseVelocityScale = configured.velocityScale ?? defaults.velocityScale ?? clamp(0.76 + intensity * 0.38, 0.72, 1.18);
  const velocityScaleBase = clamp(baseVelocityScale * energyFactor, 0.28, 1.32);
  const enforcedContrast = SECTION_CONTRAST[section];
  const scaledNoteDensity = enforcedContrast ? enforcedContrast.density : scaledNoteDensityBase;
  const velocityScale = enforcedContrast ? enforcedContrast.velocity : velocityScaleBase;
  
  // Apply template swing amount (Phase B: template influences groove)
  const templateSwingInfluence = _templateSwing * 0.5;
  const sectionBaseSwing = sectionSwing(section, intensity, scaledNoteDensity);
  const genreSwingBoost = base.genreProfile.rhythmStyle === 'swing' ? 0.025 : base.genreProfile.rhythmStyle === 'bouncy' ? 0.015 : 0;
  const swing = clamp(sectionBaseSwing + templateSwingInfluence, 0, 0.2);
  const profiledSwing = clamp(swing + genreSwingBoost, 0, 0.22);
  
  const drumPattern = base.recipe.drumPattern
    ? { ...base.recipe.drumPattern, swing: profiledSwing }
    : { swing: profiledSwing };

  const velocityProfile = base.recipe.velocityProfile
    ? {
      ...(base.recipe.velocityProfile.drums ? { drums: base.recipe.velocityProfile.drums.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {}),
      ...(base.recipe.velocityProfile.chords ? { chords: base.recipe.velocityProfile.chords.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {}),
      ...(base.recipe.velocityProfile.bass ? { bass: base.recipe.velocityProfile.bass.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {}),
      ...(base.recipe.velocityProfile.texture ? { texture: base.recipe.velocityProfile.texture.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {})
    }
    : undefined;

  return {
    ...base,
    intensity,
    noteDensity: scaledNoteDensity,
    drumComplexity: scaledDrumComplexity,
    octaveShift,
    recipe: mergeRecipe(base.recipe, {
      ...(drumPattern ? { drumPattern } : {}),
      ...(velocityProfile ? { velocityProfile } : {}),
      ...(base.recipe.chordStyle ? {} : { chordStyle: base.genreProfile.chordStyle })
    })
  };
}

function createClip(section: ArrangementSectionConfig, pattern: string, notes: MidiNoteEvent[]): MidiClip {
  const maxSustainFillGapBars = beatsToBars(2);
  const sorted = notes.slice().sort((a, b) => a.time - b.time);
  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1]!;
    const current = sorted[i]!;
    const gap = current.time - previous.time;
    if (gap > maxSustainFillGapBars) {
      const desiredEnd = current.time - maxSustainFillGapBars;
      previous.duration = Math.max(previous.duration, Math.max(0.125, desiredEnd - previous.time));
    }
  }

  return syncClipFields({
    id: crypto.randomUUID(),
    trackId: '',
    sectionId: section.id,
    startBeat: section.barStart - 1,
    lengthBeats: section.barLength,
    startBar: Math.floor((section.barStart - 1) / BEATS_PER_BAR) + 1,
    lengthBars: Math.max(1, Math.round(section.barLength / BEATS_PER_BAR)),
    section: section.section,
    pattern,
    notes,
    updatedAt: new Date().toISOString()
  });
}

function toBars(value: number): number {
  return Number((value / BEATS_PER_BAR).toFixed(4));
}

function normalizeGeneratedNoteForClip(noteEvent: MidiNoteEvent): MidiNoteEvent {
  const midi = Math.round(noteEvent.midi);
  return {
    id: typeof noteEvent.id === 'string' && noteEvent.id.length > 0 ? noteEvent.id : crypto.randomUUID(),
    midi,
    pitch: noteEvent.pitch || midiToPitch(midi),
    time: toBars(Math.max(0, noteEvent.time)),
    duration: Math.max(0.03125, toBars(Math.max(0.125, noteEvent.duration))),
    velocity: clamp(noteEvent.velocity, 0.12, 1)
  };
}

function createPunjabiSectionClip(
  track: Track,
  section: ArrangementSectionConfig,
  generatedNotes: MidiNoteEvent[],
  pattern: string
): MidiClip {
  const startBar = Math.floor((section.barStart - 1) / BEATS_PER_BAR) + 1;
  const lengthBars = Math.max(1, Math.round(section.barLength / BEATS_PER_BAR));
  const notes = generatedNotes.map(normalizeGeneratedNoteForClip).filter((noteEvent) => noteEvent.duration > 0);
  const clip = syncClipFields({
    id: crypto.randomUUID(),
    trackId: track.id,
    sectionId: section.id,
    section: section.section,
    startBar,
    barStart: startBar,
    barLength: lengthBars,
    lengthBars,
    length: lengthBars,
    startBeat: section.barStart - 1,
    lengthBeats: section.barLength,
    pattern,
    notes,
    updatedAt: new Date().toISOString()
  });
  return clip;
}

function tileLoopPatternAcrossSection(
  patternNotes: MidiNoteEvent[],
  section: ArrangementSectionConfig,
  loopBars: number
): MidiNoteEvent[] {
  const loopLength = Math.max(1, Math.min(loopBars, section.barLength));
  const sectionStart = section.barStart - 1;
  const sectionEnd = sectionStart + section.barLength;
  const result: MidiNoteEvent[] = [];

  for (let loopStart = 0; loopStart < section.barLength; loopStart += loopLength) {
    const absoluteLoopStart = sectionStart + loopStart;
    for (const src of patternNotes) {
      const relativeTime = src.time - sectionStart;
      const nextTime = absoluteLoopStart + relativeTime;
      if (nextTime < sectionStart || nextTime >= sectionEnd) {
        continue;
      }

      const maxDuration = Math.max(0.05, sectionEnd - nextTime);
      result.push({
        ...src,
        id: crypto.randomUUID(),
        time: nextTime,
        duration: Math.max(0.05, Math.min(src.duration, maxDuration))
      });
    }
  }

  return result.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function buildLoopedSectionNotes(
  notes: MidiNoteEvent[],
  section: ArrangementSectionConfig,
  loopBars: number
): MidiNoteEvent[] {
  if (notes.length === 0) {
    return notes;
  }

  const sectionStart = section.barStart - 1;
  const loopLength = Math.max(1, Math.min(loopBars, section.barLength));
  const loopEnd = sectionStart + loopLength;
  const patternNotes = notes
    .filter((n) => n.time >= sectionStart && n.time < loopEnd)
    .sort((a, b) => a.time - b.time || a.midi - b.midi);

  const sourcePattern = patternNotes.length > 0 ? patternNotes : notes;
  return tileLoopPatternAcrossSection(sourcePattern, section, loopLength);
}

function noteCount(clips: MidiClip[]): number {
  return clips.reduce((total, clip) => total + clip.notes.length, 0);
}

const VELOCITY_VARIATION_SPECS: Record<string, { minVar: number; maxVar: number; base: number }> = {
  kick: { minVar: 0.15, maxVar: 0.2, base: 1.0 },
  drums: { minVar: 0.12, maxVar: 0.18, base: 1.0 },
  snare: { minVar: 0.1, maxVar: 0.15, base: 0.95 },
  hihat: { minVar: 0.08, maxVar: 0.12, base: 0.75 },
  percussion: { minVar: 0.08, maxVar: 0.12, base: 0.8 },
  bass: { minVar: 0.06, maxVar: 0.1, base: 0.92 },
  sub_bass: { minVar: 0.08, maxVar: 0.12, base: 0.95 },
  synth_bass: { minVar: 0.06, maxVar: 0.1, base: 0.9 },
  piano: { minVar: 0.08, maxVar: 0.12, base: 0.85 },
  electric_piano: { minVar: 0.1, maxVar: 0.15, base: 0.82 },
  organ: { minVar: 0.08, maxVar: 0.12, base: 0.85 },
  pads: { minVar: 0.06, maxVar: 0.1, base: 0.75 },
  synth: { minVar: 0.08, maxVar: 0.12, base: 0.8 },
  lead: { minVar: 0.1, maxVar: 0.15, base: 0.88 },
  synth_lead: { minVar: 0.1, maxVar: 0.15, base: 0.9 },
  pluck: { minVar: 0.1, maxVar: 0.14, base: 0.88 },
  guitar: { minVar: 0.08, maxVar: 0.12, base: 0.82 },
  acoustic_guitar: { minVar: 0.08, maxVar: 0.12, base: 0.8 },
  electric_guitar: { minVar: 0.1, maxVar: 0.14, base: 0.85 },
  strings: { minVar: 0.06, maxVar: 0.1, base: 0.82 },
  violin: { minVar: 0.08, maxVar: 0.12, base: 0.8 },
  cello: { minVar: 0.06, maxVar: 0.1, base: 0.82 },
  ambient: { minVar: 0.04, maxVar: 0.08, base: 0.65 },
  fx: { minVar: 0.06, maxVar: 0.1, base: 0.7 },
  riser: { minVar: 0.06, maxVar: 0.1, base: 0.75 },
  impact: { minVar: 0.08, maxVar: 0.12, base: 0.85 },
  vocals: { minVar: 0.08, maxVar: 0.12, base: 0.88 },
};

function getVelocitySpec(trackType: string): { minVar: number; maxVar: number; base: number } {
  const spec = VELOCITY_VARIATION_SPECS[trackType];
  if (spec !== undefined) {
    return spec;
  }
  const fallback = VELOCITY_VARIATION_SPECS.piano;
  return fallback !== undefined ? fallback : { minVar: 0.08, maxVar: 0.12, base: 0.85 };
}

function humanizeVelocity(
  baseVelocity: number,
  noteIndex: number,
  trackType: string,
  seed?: string
): number {
  const spec = getVelocitySpec(trackType);
  const seedStr = seed ?? `${trackType}:${noteIndex}:${Date.now()}`;
  const hash = deterministicRange(seedStr, 0, 1);
  const variation = spec.minVar + (spec.maxVar - spec.minVar) * hash;
  const adjustment = (hash - 0.5) * 2 * variation;
  const result = (baseVelocity * spec.base) + adjustment;
  return clamp(result, 0.12, 1);
}

const TIMING_VARIATION_SPECS: Record<string, { minOffset: number; maxOffset: number; useSwing: boolean }> = {
  kick: { minOffset: 0.001, maxOffset: 0.003, useSwing: false },
  snare: { minOffset: 0.001, maxOffset: 0.003, useSwing: false },
  drums: { minOffset: 0.001, maxOffset: 0.003, useSwing: false },
  hihat: { minOffset: 0.006, maxOffset: 0.012, useSwing: true },
  percussion: { minOffset: 0.005, maxOffset: 0.01, useSwing: true },
  bass: { minOffset: 0.003, maxOffset: 0.006, useSwing: true },
  piano: { minOffset: 0.004, maxOffset: 0.008, useSwing: true },
  electric_piano: { minOffset: 0.005, maxOffset: 0.01, useSwing: true },
  organ: { minOffset: 0.004, maxOffset: 0.008, useSwing: true },
  pads: { minOffset: 0.003, maxOffset: 0.006, useSwing: false },
  synth: { minOffset: 0.004, maxOffset: 0.008, useSwing: true },
  lead: { minOffset: 0.006, maxOffset: 0.015, useSwing: true },
  synth_lead: { minOffset: 0.005, maxOffset: 0.012, useSwing: true },
  pluck: { minOffset: 0.004, maxOffset: 0.008, useSwing: true },
  guitar: { minOffset: 0.005, maxOffset: 0.01, useSwing: true },
  acoustic_guitar: { minOffset: 0.004, maxOffset: 0.008, useSwing: true },
  electric_guitar: { minOffset: 0.005, maxOffset: 0.01, useSwing: true },
  strings: { minOffset: 0.003, maxOffset: 0.006, useSwing: false },
  violin: { minOffset: 0.004, maxOffset: 0.008, useSwing: true },
  cello: { minOffset: 0.003, maxOffset: 0.006, useSwing: false },
  ambient: { minOffset: 0.002, maxOffset: 0.004, useSwing: false },
  fx: { minOffset: 0.003, maxOffset: 0.005, useSwing: false },
  riser: { minOffset: 0.002, maxOffset: 0.004, useSwing: false },
  impact: { minOffset: 0.001, maxOffset: 0.003, useSwing: false },
  vocals: { minOffset: 0.004, maxOffset: 0.008, useSwing: true },
};

function getTimingSpec(trackType: string): { minOffset: number; maxOffset: number; useSwing: boolean } {
  const spec = TIMING_VARIATION_SPECS[trackType];
  if (spec !== undefined) {
    return spec;
  }
  const fallback = TIMING_VARIATION_SPECS.piano;
  return fallback !== undefined ? fallback : { minOffset: 0.005, maxOffset: 0.01, useSwing: true };
}

function humanizeTiming(
  time: number,
  noteIndex: number,
  trackType: string,
  seed?: string,
  swingAmount: number = 0
): number {
  const spec = getTimingSpec(trackType);
  const seedStr = seed ?? `${trackType}:${noteIndex}:${Date.now()}`;
  const hash = deterministicRange(seedStr, 0, 1);
  
  let timingOffset = spec.minOffset + (spec.maxOffset - spec.minOffset) * (hash - 0.5) * 2;
  
  if (spec.useSwing && swingAmount > 0 && noteIndex % 2 === 1) {
    timingOffset += swingAmount * 0.25;
  }
  
  return time + timingOffset;
}

function swingTime(step: number, swing: number): number {
  const fractional = step % 1;
  return Math.abs(fractional - 0.5) < 0.001 || Math.abs(fractional - 0.25) < 0.001 || Math.abs(fractional - 0.75) < 0.001
    ? step + swing * 0.12
    : step;
}

function beatStepToBars(step: number): number {
  return step;
}

function trackAliases(type: Track['type']): string[] {
  if (type === 'drums') return ['drums'];
  if (type === 'percussion') return ['percussion'];
  if (type === 'bass') return ['bass'];
  if (type === 'sub_bass' || type === 'synth_bass') return ['bass'];
  if (type === 'piano' || type === 'electric_piano' || type === 'organ') return ['piano'];
  if (type === 'pads' || type === 'synth' || type === 'choir_pad') return ['pads'];
  if (type === 'lead' || type === 'vocals' || type === 'synth_lead' || type === 'pluck') return ['lead'];
  if (type === 'guitar' || type === 'acoustic_guitar' || type === 'electric_guitar') return ['guitar'];
  if (type === 'strings' || type === 'violin' || type === 'cello') return ['strings'];
  if (type === 'ambient' || type === 'ambient_pad') return ['ambient'];
  if (type === 'fx' || type === 'riser' || type === 'impact' || type === 'noise') return ['fx'];
  if (type === 'kick' || type === 'snare' || type === 'hihat' || type === 'clap') return ['drums'];
  return [type];
}

function trackIsActive(track: Track, profile?: ArrangementProfile): boolean {
  if (!profile) {
    return true;
  }

  const aliases = trackAliases(track.type);
  return aliases.some((alias) => profile.instrumentation.includes(alias));
}

function invertChord(notes: number[], inversions: number): number[] {
  const voiced = [...notes].sort((left, right) => left - right);

  for (let index = 0; index < inversions; index += 1) {
    const lowest = voiced.shift();
    if (lowest === undefined) {
      break;
    }
    voiced.push(lowest + 12);
  }

  return voiced.sort((left, right) => left - right);
}

function voiceChord(
  chord: number[],
  intensity: number,
  seed: string,
  harmonicStyle: TrackGenerationState['harmonicStyle']
): number[] {
  const uniqueNotes = [...new Set(chord)].sort((left, right) => left - right);
  const safeChord = uniqueNotes.length > 0 ? uniqueNotes : [48, 52, 55];

  if (intensity < 0.5) {
    return safeChord.slice(0, 3);
  }

  if (intensity < 0.8) {
    const seventh = safeChord.slice(0, Math.min(4, safeChord.length));
    const inversions = Math.floor(deterministicRange(`${seed}:seventh-inversion`, 0, Math.max(1, seventh.length - 1) + 0.999));
    return invertChord(seventh, inversions);
  }

  const ninth = safeChord.slice(0, Math.min(5, safeChord.length));
  const inversions = Math.floor(deterministicRange(`${seed}:ninth-inversion`, 1, Math.max(2, ninth.length - 1) + 0.999));
  const inverted = invertChord(ninth, inversions);
  const spread = inverted.map((midi, index) => {
    if (index === 0) return midi - 12;
    if (index >= 2) return midi + 12;
    return midi;
  }).sort((left, right) => left - right);

  return harmonicStyle === 'jazzy' ? spread : spread.filter((_, index) => index !== 1 || intensity > 0.92);
}

// motifShapes is replaced by pickMelodyShape() calls inline in generateMelodicMotif.
// Kept as a narrow fallback for callers that haven't been updated yet.
function motifShapes(): number[][] {
  return [
    [0, 0.5, 1, 1.5],
    [0, 0.75, 1.25],
    [0, 0.5, 1.25, 1.75],
    [0, 0.25, 0.75, 1.5],
    [0, 0.5, 0.75, 1.5],
    [0, 1, 1.5, 1.75],
    [0, 0.5, 1],
    [0, 0.25, 1, 1.5],
    [0, 0.33, 0.66, 1.33],
    [0, 0.5, 1, 1.75]
  ];
}

/**
 * Get melodic motif for a section - uses global motif with section-specific octave offset.
 * Global motif is the single source of truth for all track generation.
 */
function getSectionMotif(section: ArrangementSection): number[] {
  const motif = _globalMotif?.intervals ?? [0, 2, 4, 7];
  const octaveOffset = getSectionOctaveOffset(section);
  return motif.map((d) => d + (octaveOffset * 12));
}

/** Per-section note density gates (0–1) to prevent melody overcrowding. */
const MELODY_SECTION_DENSITY: Record<string, number> = {
  intro: 0.30,
  verse: 0.70,
  chorus: 1.00,
  bridge: 0.60,
  outro: 0.40
};

const INTRO_BAR_THRESHOLD = 2;

function getIntroDensityMultiplier(bar: number, totalBars: number): number {
  const isLastTwoBars = bar >= totalBars - INTRO_BAR_THRESHOLD;
  return isLastTwoBars ? 0.6 : 0.3;
}

function generateMelodicMotif(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackFlavor: 'piano' | 'lead'
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const repeatBars = trackFlavor === 'lead' && deterministicUnit(`${_genToken}:${section.section}:${state.style}:${state.mood}:repeat`) > 0.5 ? 4 : 2;
  const octave = trackFlavor === 'piano' ? 4 : 5;
  const baseVelocity = trackFlavor === 'piano' ? 0.46 : 0.58;

  for (let phraseBar = 0; phraseBar < section.barLength; phraseBar += repeatBars) {
    const introMultiplier = section.section === 'intro' 
      ? getIntroDensityMultiplier(phraseBar, section.barLength)
      : 1.0;
    const densityFactor = (MELODY_SECTION_DENSITY[section.section] ?? 0.6) * introMultiplier;
    const phraseLength = Math.min(repeatBars, section.barLength - phraseBar);
    const phraseIndex = Math.floor(phraseBar / 4);

    // ── Theme-derived motif: all sections share musical DNA ──────────────
    let motif = getSectionMotif(section.section);

    // ── Phrase development: additional mutation every 4 bars ─────────────
    if (phraseIndex % 2 === 1) {
      // Odd 4-bar phrases: retrograde — creates call-and-response
      motif = [...motif].reverse();
    } else if (phraseIndex % 3 === 2) {
      // Every 3rd phrase: shift chord-degree indices up by one
      motif = motif.map((d) => d + 1);
    }

    // Sparse sections: shorten motif to leave breathing room
    if (densityFactor < 0.4 && motif.length > 2) {
      motif = motif.slice(0, 2);
    }

    const symbol = progression[Math.floor(phraseBar / 2) % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const chordNotes = parseChordSymbol(symbol, key, octave);
    const source = chordNotes.length > 0
      ? chordNotes
      : [getRootMidi(key.tonic, octave), getRootMidi(key.tonic, octave) + 4, getRootMidi(key.tonic, octave) + 7];

    // ── Rhythm shape (per phrase, not per note) ──────────────────────────
    const rhythmShape = pickVariation(MELODY_RHYTHM_SHAPES, _genToken, `rhythm:${trackFlavor}:${section.section}:${phraseBar}`);
    
    // Get octave offset for this section to add melodic variety
    const sectionOctaveOffset = getSectionOctaveOffset(section.section) * 12;

    motif.forEach((degree, index) => {
      const beatOffset = rhythmShape[index % rhythmShape.length] ?? index * 0.5;
      if (beatOffset >= phraseLength) return;

      // ── Density gate ─────────────────────────────────────────────────
      if (densityFactor < 1.0 && deterministicUnit(`${_genToken}:density:${section.section}:${phraseBar}:${index}`) > densityFactor) {
        return;
      }

      let midi = source[degree % source.length] ?? source[0] ?? 60;
      if (trackFlavor === 'lead') midi += 12;
      // Apply section-specific octave offset for variation
      midi += sectionOctaveOffset;
      // Add phrase-level octave variation for additional variety
      if (phraseIndex > 0 && deterministicUnit(`${_genToken}:phrase-octave:${section.section}:${phraseIndex}`) > 0.7) {
        midi += 12;
      }

      const noteTime = section.barStart - 1 + phraseBar + beatOffset;
      const noteVel = clamp(baseVelocity + state.intensity * 0.1 - index * 0.02, 0.24, 0.86);
      notes.push(note(midi, noteTime, 0.25, noteVel));

      // ── Hook doubling: chorus lead is echoed an octave below ──────────
      // Creates a thicker, doubled hook effect between lead and piano registers.
      if (section.section === 'chorus' && trackFlavor === 'lead') {
        notes.push(note(midi - 12, noteTime, 0.25, clamp(noteVel * 0.58, 0.18, 0.66)));
      }
    });
  }

  return notes;
}

interface MelodySectionProfile {
  baseOctave: number;
  chordToneRatio: number;
  densityGate: number;
  energyLift: number;
  syncopationChance: number;
}

interface MelodyPhraseBuildResult {
  notes: MidiNoteEvent[];
  signature: string[];
  variationKinds: string[];
}

function melodySectionProfile(section: ArrangementSection, state: TrackGenerationState): MelodySectionProfile {
  switch (section) {
    case 'chorus':
      return {
        baseOctave: 6,
        chordToneRatio: 0.62,
        densityGate: clamp(0.35 + state.noteDensity * 0.2, 0.25, 0.55),
        energyLift: 0.12,
        syncopationChance: 0.62
      };
    case 'outro':
      return {
        baseOctave: 5,
        chordToneRatio: 0.68,
        densityGate: clamp(0.42 + state.noteDensity * 0.12, 0.34, 0.58),
        energyLift: -0.08,
        syncopationChance: 0.22
      };
    case 'verse':
      return {
        baseOctave: 5,
        chordToneRatio: 0.68,
        densityGate: clamp(0.62 + state.noteDensity * 0.16, 0.56, 0.82),
        energyLift: 0,
        syncopationChance: 0.34
      };
    case 'bridge':
      return {
        baseOctave: 5,
        chordToneRatio: 0.66,
        densityGate: clamp(0.56 + state.noteDensity * 0.14, 0.48, 0.72),
        energyLift: -0.02,
        syncopationChance: 0.28
      };
    case 'intro':
    default:
      return {
        baseOctave: 5,
        chordToneRatio: 0.7,
        densityGate: clamp(0.34 + state.noteDensity * 0.1, 0.28, 0.46),
        energyLift: -0.06,
        syncopationChance: 0.18
      };
  }
}

function buildPhraseDegrees(section: ArrangementSection, phraseIndex: number, attempt: number): number[] {
  const sectionMotif = getSectionMotif(section);
  const length = Math.max(4, Math.min(6, sectionMotif.length, 4));

  return Array.from({ length }, (_, index) => (
    Math.abs(sectionMotif[index % Math.max(sectionMotif.length, 1)] ?? 0) % 7
  ));
}

function pickPassingPitch(
  scaleClasses: number[],
  chordClasses: number[],
  reference: number,
  octaveCenter: number,
  seed: string
): number {
  const passingClasses = scaleClasses.filter((entry) => !chordClasses.includes(entry));
  const fallbackClasses = passingClasses.length > 0 ? passingClasses : scaleClasses;
  const candidates = candidatePitchesFromPitchClasses(fallbackClasses, octaveCenter - 7, octaveCenter + 9);
  return chooseNearestPitch(candidates, reference + (deterministicUnit(`${seed}:direction`) > 0.5 ? 2 : -2), seed);
}

function buildLeadPhrase(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  phraseStartBar: number,
  phraseLength: number,
  attempt: number
): MelodyPhraseBuildResult {
  const notes: MidiNoteEvent[] = [];
  const profile = melodySectionProfile(section.section, state);
  const phraseDegrees = buildPhraseDegrees(section.section, Math.floor(phraseStartBar / 4), attempt);
  const motifRhythm = pickVariation(
    MELODY_RHYTHM_SHAPES,
    `${_genToken}:${_melodySeed}`,
    `lead-rhythm:${section.section}:${phraseStartBar}:${attempt}:motif`
  );
  const alternateRhythm = pickVariation(
    MELODY_RHYTHM_SHAPES,
    `${_genToken}:${_melodySeed}`,
    `lead-rhythm:${section.section}:${phraseStartBar}:${attempt}:variation`
  );
  const useRhythmVariation = phraseLength > 2 && deterministicUnit(melodySeedKey(section.section, phraseStartBar, attempt, 'rhythm')) > 0.38;
  const usePitchVariation = phraseLength > 2 && deterministicUnit(melodySeedKey(section.section, phraseStartBar, attempt, 'pitch')) > 0.34;
  const useOctaveShift = deterministicUnit(melodySeedKey(section.section, phraseStartBar, attempt, 'octave')) > 0.55;
  const useSyncopation = deterministicUnit(melodySeedKey(section.section, phraseStartBar, attempt, 'syncopation')) < profile.syncopationChance;
  const variationKinds = [
    ...(usePitchVariation ? ['pitch'] : []),
    ...(useRhythmVariation ? ['rhythm'] : []),
    ...(useOctaveShift ? ['octave'] : []),
    ...(useSyncopation ? ['syncopation'] : [])
  ];
  const scaleClasses = scalePitchClasses(key);
  let previousPitch = getRootMidi(key.tonic, profile.baseOctave);

  for (let localBar = 0; localBar < phraseLength; localBar += 1) {
    const absoluteBar = phraseStartBar + localBar;
    const actualStart = section.barStart - 1 + absoluteBar;
    const symbol = progression[absoluteBar % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const chord = parseChordSymbol(symbol, key, profile.baseOctave);
    const voicedChord = voiceChord(
      chord,
      clamp(state.intensity + profile.energyLift, 0.1, 1),
      melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'voice'),
      state.harmonicStyle
    );
    const chordClasses = [...new Set(voicedChord.map((entry) => pitchClass(entry)))];
    const chordCandidates = candidatePitchesFromPitchClasses(chordClasses, profile.baseOctave * 12 - 4, profile.baseOctave * 12 + 18);
    const isVariationBar = localBar >= 2;
    const rhythmShape = isVariationBar && useRhythmVariation ? alternateRhythm : motifRhythm;
    const shiftedShape = rhythmShape
      .map((offset, index) => {
        let nextOffset = offset % 2;
        if (isVariationBar && useSyncopation && index > 0) {
          nextOffset = clamp(nextOffset + (deterministicUnit(melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'sync', index)) > 0.5 ? 0.125 : -0.125), 0, 1.875);
        }
        return nextOffset;
      })
      .filter((offset, index, source) => offset < 2 && source.indexOf(offset) === index)
      .sort((left, right) => left - right);

    shiftedShape.forEach((offset, index) => {
      if (deterministicUnit(melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'density', index)) > profile.densityGate) {
        return;
      }

      const degreeIndex = (localBar * 2 + index) % phraseDegrees.length;
      const targetDegree = phraseDegrees[degreeIndex] ?? 0;
      const chordReference = voicedChord[targetDegree % Math.max(voicedChord.length, 1)] ?? voicedChord[0] ?? previousPitch;
      const noteBarTime = actualStart + offset;
      const activeChord = getActiveChordAtTime(progression, noteBarTime, 1);
      const activeChordClasses = getChordPitchClasses(activeChord, key.tonic, key.isMinor);
      const melodicReference = chooseNearestPitch(chordCandidates, chordReference, melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'reference', index));
      const melodicSeed = melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'harmonic-pick', index);
      let midi = pickMelodicPitchForTime({
        chordProgression: progression,
        time: noteBarTime,
        previousPitch,
        scalePitchClasses: scaleClasses,
        tonic: key.tonic,
        isMinor: key.isMinor,
        seed: melodicSeed,
        barsPerChord: 1,
        minMidi: 60,
        maxMidi: 84
      });

      const useChordTone = activeChordClasses.includes(pitchClass(midi));
      if (useChordTone) {
        midi = chooseNearestPitch(chordCandidates, midi, melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'chord-voice', index));
      } else {
        midi = chooseNearestPitch(
          candidatePitchesFromPitchClasses(scaleClasses, profile.baseOctave * 12 - 4, profile.baseOctave * 12 + 18),
          melodicReference,
          melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'scale-voice', index)
        );
      }

      if (isVariationBar && usePitchVariation) {
        midi = clamp(
          midi + (deterministicUnit(melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'pitch-shift', index)) > 0.5 ? 2 : -2),
          52,
          96
        );
      }

      if (useOctaveShift && isVariationBar && deterministicUnit(melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'octave-shift', index)) > 0.55) {
        midi = clamp(midi + (section.section === 'chorus' ? 12 : -12), 52, 96);
      }

      const nextOffset = shiftedShape[index + 1];
      const duration = clamp(((typeof nextOffset === 'number' ? nextOffset - offset : 0.5) * 0.8), 0.12, 0.48);
      const rawVelocity = 0.5 + state.intensity * 0.16 + profile.energyLift - (useChordTone ? 0 : 0.04);
      const velocity = humanizeVelocity(rawVelocity, index, 'lead', _genToken);
      const rawNoteTime = noteBarTime;
      const noteTime = humanizeTiming(rawNoteTime, index, 'lead', _genToken, 0.08);

      notes.push(note(midi, noteTime, duration, velocity));
      previousPitch = midi;
    });
  }

  if (notes.length > 0) {
    const lastIndex = notes.length - 1;
    const lastNote = notes[lastIndex];
    if (lastNote) {
      const phraseEndTime = section.barStart - 1 + phraseStartBar + phraseLength - 0.001;
      lastNote.midi = resolvePitchToChordRole(
        lastNote.midi,
        progression,
        phraseEndTime,
        key.tonic,
        key.isMinor,
        melodySeedKey(section.section, phraseStartBar, attempt, 'phrase-resolve'),
        1,
        60,
        84
      );
      lastNote.pitch = midiToPitch(lastNote.midi);
    }
  }

  return {
    notes,
    signature: phraseSignature(notes, section.barStart - 1 + phraseStartBar),
    variationKinds
  };
}

function removeOneStep(steps: number[], seed: string): number[] {
  if (steps.length <= 1) {
    return steps;
  }

  const removeIndex = Math.floor(deterministicRange(seed, 0, steps.length - 0.001));
  return steps.filter((_, index) => index !== removeIndex);
}

/**
 * Returns the drum variation type for a given bar position.
 * Rotation: A → B → A → B... with fills on every 8th bar
 * This creates predictable but varied drum patterns across the song.
 */
function getDrumVariationType(bar: number): 'A' | 'B' | 'fill' {
  return getDrumVariationTypeForBar(bar);
}

function punjabiGrooveCoreSteps(sectionName: ArrangementSectionConfig['section'], bar: number): number[] {
  return punjabiDholHitSteps(sectionName, bar);
}

function punjabiGrooveSupportSteps(sectionName: ArrangementSectionConfig['section'], bar: number): number[] {
  return punjabiBassLockSteps(sectionName, bar);
}

function punjabiSectionLayerMultiplier(sectionName: ArrangementSectionConfig['section']): number {
  if (sectionName === 'intro') return 0.55;
  if (sectionName === 'verse') return 0.86;
  if (sectionName === 'chorus') return 1;
  if (sectionName === 'bridge') return 0.82;
  return 0.72;
}

function punjabiBarEventProfile(absoluteBar: number): { accentMult: number; addExtraHit: boolean; miniFill: boolean } {
  const cycle = ((absoluteBar % 4) + 4) % 4;
  if (cycle === 0) return { accentMult: 1, addExtraHit: false, miniFill: false };
  if (cycle === 1) return { accentMult: 1.08, addExtraHit: false, miniFill: false };
  if (cycle === 2) return { accentMult: 1.02, addExtraHit: true, miniFill: false };
  return { accentMult: 1.12, addExtraHit: false, miniFill: true };
}

function drumPatternForBar(
  section: ArrangementSectionConfig,
  bar: number,
  state: TrackGenerationState
): DrumPatternRecipe {
  const density = clamp(state.noteDensity, 0.1, 1);
  const complexity = clamp(state.drumComplexity, 0.1, 1);
  const sec = section.section;

  const drumFamily = state.genreProfile.drumPattern;

  // Punjabi rhythm identity: lock into a deterministic 1-2 bar loop and avoid random mutation.
  if (drumFamily === 'punjabi') {
    const core = punjabiDholHitSteps(sec, bar);
    const kick = [...new Set([0, ...core])].sort((a, b) => a - b);
    const snare = sec === 'intro' ? [2.5] : core.filter((s) => s >= 1.5).slice(0, 2);
    const hat: number[] = [];
    // Keep Punjabi groove tight; swing comes from PUNJABI_GROOVE (not generic kit logic).
    const ghostSnare: number[] = [];
    return {
      kick,
      snare,
      hat,
      ghostSnare,
      swing: PUNJABI_GROOVE.swing
    };
  }

  // ── Get variation type for this bar (A/B/fill rotation) ──
  const variationType = getDrumVariationType(bar);
  const phraseIndex = Math.floor(bar / 4);
  const variationCycle = phraseIndex % 2;

  // ── Motif rhythm alignment: add light accent on motif rhythm beats ──
  const rhythmPattern = _globalMotif?.rhythmPattern ?? [1, 0.5, 0.5, 1];
  const motifAccentBeats: number[] = [];
  let accumulated = 0;
  for (let i = 0; i < rhythmPattern.length; i++) {
    const rhythmValue = rhythmPattern[i];
    if (rhythmValue === undefined) continue;
    if (deterministicUnit(`${_genToken}:drum-motif-accent:${bar}:${i}`) > 0.6) {
      motifAccentBeats.push(accumulated);
    }
    accumulated += rhythmValue;
  }

  // ── Base pattern: pick from variation pools using A/B rotation ──
  // Pattern selection is deterministic based on token, section, variation type, and cycle
  const variationKey = `${sec}:${variationType}:${variationCycle}`;
  const sourceKick = drumPatterns.kick;
  const sourceSnare = drumFamily === 'bollywood' ? tablaPatterns.keherwa : drumPatterns.snare;
  const sourceHat = drumPatterns.hats;
  let kick: number[] = [...pickVariation(sourceKick, _genToken, `kick:${variationKey}`)];
  let snare: number[] = [...pickVariation(sourceSnare, _genToken, `snare:${variationKey}`)];
  let hat: number[] = [...pickVariation(sourceHat, _genToken, `hat:${variationKey}`)];
  let ghostSnare: number[] = [];

  // ── Density / complexity adjustments ────────────────────────────────────
  if (sec === 'intro') {
    // Sparse: only keep hat; conditionally add a single kick
    snare = [];
    if (bar < 2 || complexity <= 0.55) kick = [];
  } else if (sec === 'verse') {
    if (density <= 0.62 && kick.length > 2) kick = kick.slice(0, 2);
    if (complexity > 0.7) ghostSnare = [2.875];
  } else if (sec === 'chorus') {
    if (complexity <= 0.74) ghostSnare = [2.875];
    else ghostSnare = [0.875, 2.875, 3.25];
    if (density <= 0.72 && hat.length > 8) hat = hat.filter((_, i) => i % 2 === 0);
  } else if (sec === 'bridge') {
    if (complexity <= 0.58) kick = kick.slice(0, 1);
    if (density <= 0.55) hat = hat.filter((s) => s % 1 === 0);
  } else {
    // outro — strip back near the end
    const finalBars = section.barLength - bar;
    if (finalBars <= 2) {
      kick = kick.slice(0, 1);
      snare = snare.slice(-1);
      hat = hat.filter((_, i) => i % 2 === 0);
    }
  }

  // ── Pattern mutation every 4 bars ───────────────────────────────────────

  // Fills get extra snare hits, hi-hat rolls, and tom-tom fills
  if (variationType === 'fill') {
    // Add dramatic snare roll
    ghostSnare = [0.875, 2.875, 3.25, 3.5, 3.75];
    // Add extra kick on fill bars
    if (deterministicUnit(`${_genToken}:${sec}:${bar}:fill-kick`) > 0.3) {
      kick = [...kick, 3];
    }
    // Add hi-hat roll
    if (deterministicUnit(`${_genToken}:${sec}:${bar}:fill-hat`) > 0.4) {
      hat = [...hat, 0.25, 0.5, 0.75, 1.25, 1.5, 1.75, 2.25, 2.5, 2.75, 3.25, 3.5, 3.75];
    }
  }

  // Randomly drop a hi-hat step
  if (bar > 0 && deterministicUnit(`${_genToken}:${sec}:${bar}:drop-hit`) > 0.58) {
    hat = removeOneStep(hat, `${_genToken}:${sec}:${bar}:drop-target`);
  }

  // Add motif rhythm accent: light ghost snare on motif beats
  if (motifAccentBeats.length > 0 && density > 0.5 && sec !== 'intro' && sec !== 'outro') {
    motifAccentBeats.forEach((beatPos) => {
      if (beatPos > 0 && beatPos < 4 && deterministicUnit(`${_genToken}:drum-motif:${bar}:${beatPos}`) > 0.5) {
        const existingGhost = ghostSnare.find(g => Math.abs(g - beatPos) < 0.25);
        if (!existingGhost) {
          ghostSnare = [...ghostSnare, beatPos].sort((a, b) => a - b);
        }
      }
    });
  }

  // Randomly omit a kick hit for groove
  if (bar > 0 && kick.length > 1 && deterministicUnit(`${_genToken}:${sec}:${bar}:omit-kick`) > 0.72) {
    kick = removeOneStep(kick, `${_genToken}:${sec}:${bar}:omit-kick-target`);
  }

  // Randomly add syncopation to snare
  if (bar > 0 && snare.length > 0 && deterministicUnit(`${_genToken}:${sec}:${bar}:snare-sync`) > 0.68) {
    snare = [...snare, 2.5];
  }

  // Every 4 bars: add a ghost snare
  if (bar > 0 && bar % 4 === 0 && deterministicUnit(`${_genToken}:${sec}:${phraseIndex}:ghost`) > 0.40) {
    ghostSnare = [...ghostSnare, 2.875];
  }

  // Every 4 bars: add extra kick hit in chorus
  if ((bar + 1) % 4 === 0 && sec === 'chorus') {
    snare = [...snare, 3.25, 3.5, 3.75];
    if (deterministicUnit(`${_genToken}:${sec}:${phraseIndex}:extra-kick`) > 0.45) {
      kick = [...kick, 3];
    }
  }

  // Bridge half-time feel
  if ((bar + 1) % 4 === 0 && sec === 'bridge' && deterministicUnit(`${_genToken}:${sec}:${phraseIndex}:half-time`) > 0.40) {
    kick = [0, 2];
  }

  // Add accent variations for more groove
  if (sec === 'verse' || sec === 'chorus') {
    if (deterministicUnit(`${_genToken}:${sec}:${bar}:accent`) > 0.65) {
      hat = [...hat, 1.5];
    }
  }

  console.log(`[DrumVariation] Section=${sec} bar=${bar} token=${_genToken.slice(0, 6)}`, { kick, snare, hat });

  return {
    kick,
    snare,
    hat,
    ghostSnare,
    swing: sectionSwing(section.section, state.intensity, state.noteDensity)
  };
}

function generateDrumNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  minimalMode: boolean = false
): MidiNoteEvent[] {
  if (minimalMode) {
    const notes: MidiNoteEvent[] = [];
    for (let bar = 0; bar < section.barLength; bar += 1) {
      notes.push(note(
        36,
        section.barStart - 1 + bar,
        0.3,
        0.5
      ));
    }
    return notes;
  }

  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.82, 0.66, 0.54];
  // Sections that immediately precede a chorus get a transition fill in their last bar
  const isPreChorus = _preChorusSections.has(section.section);

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = drumPatternForBar(section, bar, state);
    const pattern = { ...generatedPattern, ...(state.recipe.drumPattern ?? {}), swing: generatedPattern.swing };
    const kick = normalizePatternSteps(pattern.kick);
    const snare = normalizePatternSteps(pattern.snare);
    const hat = normalizePatternSteps(pattern.hat);
    const ghostSnare = normalizePatternSteps(pattern.ghostSnare);
    const swing = typeof pattern.swing === 'number' ? pattern.swing : 0.08;
    const barVelocityMult = sectionBarVelocityMultiplier(section, barTime, 'drums');

    kick.forEach((step, index) => {
      const punjabiAccent = state.genreProfile.drumPattern === 'punjabi' && (Math.abs(step - 0) < 0.001 || Math.abs(step - 2) < 0.001)
        ? 1.3
        : 1;
      notes.push(note(
        36,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.12,
        clamp(humanizeVelocity((velocities[0] ?? 0.82) * clamp(state.intensity + 0.08, 0.1, 1), index, 'kick', _genToken) * punjabiAccent * barVelocityMult, 0.12, 1)
      ));
    });

    snare.forEach((step, index) => {
      const pitch = step >= 3.25 ? 39 : 38;
      const punjabiBackbeatAccent = state.genreProfile.drumPattern === 'punjabi' && Math.abs(step - 3) < 0.001 ? 1.2 : 1;
      notes.push(note(
        pitch,
        barTime + beatStepToBars(swingTime(step, swing)),
        pitch === 39 ? 0.08 : 0.1,
        clamp(humanizeVelocity((velocities[1] ?? 0.66) * clamp(state.intensity + 0.02, 0.1, 1), index, 'snare', _genToken) * punjabiBackbeatAccent * barVelocityMult, 0.12, 1)
      ));
    });

    ghostSnare.forEach((step, index) => {
      notes.push(note(
        37,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.06,
        humanizeVelocity((velocities[2] ?? 0.54) * clamp(state.intensity - 0.18, 0.12, 0.72) * barVelocityMult, index, 'percussion', _genToken)
      ));
    });

    hat.forEach((step, index) => {
      const openHat = section.section === 'chorus' && step >= 3.5;
      const pitch = openHat ? 46 : 42;
      const velocity = humanizeVelocity((velocities[2] ?? 0.54) + state.drumComplexity * 0.08, index, 'hihat', _genToken);
      const timedNote = humanizeTiming(barTime + beatStepToBars(swingTime(step, swing)), index, 'hihat', _genToken, swing);
      notes.push(note(
        pitch,
        timedNote,
        openHat ? 0.14 : 0.06,
        clamp(velocity * barVelocityMult, 0.12, 1)
      ));
    });

    // Hard first-hit impact requirement: intro/chorus beat-1 kick is strongest deterministic event.
    if (bar === 0 && (section.section === 'intro' || section.section === 'chorus')) {
      const baseImpact = clamp((velocities[0] ?? 0.82) * 1.2, 0.88, 1);
      notes.push(note(36, barTime, 0.08, baseImpact));
      notes.push(note(36, barTime, 0.06, baseImpact));
    }

    // ── Section-transition fill: last bar before a chorus ─────────────────
    // Escalating snare roll with a kick anchor drives momentum into the chorus.
    if (isPreChorus && bar === section.barLength - 1 && state.genreProfile.drumPattern !== 'punjabi') {
      const fillSteps = [3.0, 3.25, 3.5, 3.75] as const;
      const baseSnareVel = (velocities[1] ?? 0.66) * clamp(state.intensity + 0.12, 0.1, 1);
      fillSteps.forEach((step, fillIdx) => {
        const escalation = fillIdx * 0.08;
        notes.push(note(38, barTime + beatStepToBars(step), 0.07, clamp(baseSnareVel + escalation, 0.48, 1.0)));
      });
      // Kick anchors the fill on beat 3
      notes.push(note(36, barTime + beatStepToBars(3.0), 0.1, clamp((velocities[0] ?? 0.82) * state.intensity, 0.52, 1.0)));
    }
  }

  return notes;
}

function generateKickNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.85, 0.7, 0.55];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = drumPatternForBar(section, bar, state);
    const pattern = { ...generatedPattern, ...(state.recipe.drumPattern ?? {}), swing: generatedPattern.swing };
    const kick = normalizePatternSteps(pattern.kick);
    const swing = typeof pattern.swing === 'number' ? pattern.swing : 0.08;

    kick.forEach((step, index) => {
      notes.push(note(
        36,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.12,
        humanizeVelocity((velocities[0] ?? 0.85) * clamp(state.intensity + 0.1, 0.1, 1), index, 'kick', _genToken)
      ));
    });

    if (_preChorusSections.has(section.section) && bar === section.barLength - 1) {
      notes.push(note(36, barTime + beatStepToBars(3.0), 0.1, humanizeVelocity((velocities[0] ?? 0.85) * state.intensity, 99, 'kick', _genToken)));
    }
  }

  if (section.section === 'intro' || section.section === 'chorus') {
    const firstBeat = section.barStart - 1;
    const firstImpact = clamp((velocities[0] ?? 0.85) * 1.2, 0.9, 1);
    notes.push(note(36, firstBeat, 0.08, firstImpact));
    notes.push(note(36, firstBeat, 0.06, firstImpact));
  }

  return notes;
}

function generateSnareNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.7, 0.55];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = drumPatternForBar(section, bar, state);
    const pattern = { ...generatedPattern, ...(state.recipe.drumPattern ?? {}), swing: generatedPattern.swing };
    const snare = normalizePatternSteps(pattern.snare);
    const ghostSnare = normalizePatternSteps(pattern.ghostSnare);
    const swing = typeof pattern.swing === 'number' ? pattern.swing : 0.08;

    snare.forEach((step, index) => {
      const pitch = step >= 3.25 ? 39 : 38;
      notes.push(note(
        pitch,
        barTime + beatStepToBars(swingTime(step, swing)),
        pitch === 39 ? 0.08 : 0.1,
        humanizeVelocity((velocities[0] ?? 0.7) * clamp(state.intensity + 0.05, 0.1, 1), index, 'snare', _genToken)
      ));
    });

    ghostSnare.forEach((step, index) => {
      notes.push(note(
        37,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.06,
        humanizeVelocity((velocities[1] ?? 0.55) * clamp(state.intensity - 0.2, 0.12, 0.65), index, 'percussion', _genToken)
      ));
    });

    if (_preChorusSections.has(section.section) && bar === section.barLength - 1) {
      const fillSteps = [3.0, 3.25, 3.5, 3.75] as const;
      const baseSnareVel = (velocities[0] ?? 0.7) * clamp(state.intensity + 0.15, 0.1, 1);
      fillSteps.forEach((step, fillIdx) => {
        const escalation = fillIdx * 0.1;
        notes.push(note(38, barTime + beatStepToBars(step), 0.07, clamp(baseSnareVel + escalation, 0.5, 1.0)));
      });
    }
  }

  return notes;
}

function generateHihatNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.6, 0.5];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = drumPatternForBar(section, bar, state);
    const pattern = { ...generatedPattern, ...(state.recipe.drumPattern ?? {}), swing: generatedPattern.swing };
    const hat = normalizePatternSteps(pattern.hat);
    const swing = typeof pattern.swing === 'number' ? pattern.swing : 0.08;

    hat.forEach((step, index) => {
      const openHat = section.section === 'chorus' && step >= 3.5;
      const pitch = openHat ? 46 : 42;
      const velocity = clamp((velocities[0] ?? 0.6) + (index % 2 === 0 ? 0.1 : -0.02) + state.drumComplexity * 0.1, 0.2, 0.95);
      notes.push(note(
        pitch,
        barTime + beatStepToBars(swingTime(step, swing)),
        openHat ? 0.14 : 0.05,
        velocity
      ));
    });
  }

  return notes;
}

function generateTablaNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  
  const tablaPatterns = [
    { name: 'teental', pattern: [0, 0.5, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5.5, 6, 6.5, 7, 7.5] },
    { name: 'keharwa', pattern: [0, 1, 2, 3.5, 4, 5, 6, 7.5] },
    { name: 'dadra', pattern: [0, 1.5, 2.5, 4, 5.5, 6.5] },
  ];
  
  const tablaPatternIndex = Math.floor(deterministicUnit(`${_genToken}:tabla-pattern:${section.section}`) * tablaPatterns.length);
  const tablaPattern = normalizePatternSteps(tablaPatterns[tablaPatternIndex]?.pattern ?? [0, 1, 2, 3]);

  const tablaPitches: number[] = [38, 45, 47, 56];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    
    tablaPattern.forEach((step, index) => {
      const pitch = tablaPitches[index % tablaPitches.length] ?? 38;
      const velocity = clamp(0.55 + state.drumComplexity * 0.2 + (index % 2 === 0 ? 0.1 : -0.05), 0.3, 0.9);
      const duration = pitch === 38 ? 0.15 : 0.08;
      
      notes.push(note(pitch, barTime + beatStepToBars(step), duration, velocity));
    });
  }

  return notes;
}

function generateDholakNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  
  const dholakPattern = [0, 0.75, 1.5, 2.25, 3, 3.75, 4.5, 5.25, 6, 6.75, 7.5];
  const dholakNormalized = normalizePatternSteps(dholakPattern);

  const dholakPitches: number[] = [40, 45, 50, 55];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    
    dholakNormalized.forEach((step, index) => {
      const pitch = dholakPitches[index % dholakPitches.length] ?? 45;
      const velocity = clamp(0.5 + state.drumComplexity * 0.15 + (index % 3 === 0 ? 0.08 : -0.03), 0.28, 0.85);
      
      notes.push(note(pitch, barTime + beatStepToBars(step), 0.06, velocity));
    });
  }

  return notes;
}

/** Deterministic tag for micro-variation (reproducible per track). */
function punjabiTrackDeterministicTag(trackId: string): number {
  let h = 0;
  for (let i = 0; i < trackId.length; i += 1) {
    h = (h + trackId.charCodeAt(i) * (i + 1)) % 997;
  }
  return h;
}

function punjabiSongBarIndex(section: ArrangementSectionConfig, bar: number): number {
  return Math.floor(section.barStart - 1 + bar);
}

function ensurePunjabiHook(
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  trackId: string
): PunjabiHook {
  if (state.punjabiHook && state.punjabiHook.slots.length > 0) {
    return state.punjabiHook;
  }
  return generatePunjabiHook(
    key,
    punjabiTrackDeterministicTag(`${trackId}:fh`) % 3 === 0 ? 'folk' : 'pentatonic',
    null,
    `${trackId}:${_genToken}:fallback-hook`
  );
}

/** After swing: selective off-grid expression (melody/tumbi push, bass anticipation). */
function punjabiTimeInBar(
  barTime: number,
  step: number,
  ctx: PunjabiGrooveContext,
  index: number,
  role: PunjabiExpressiveRole = 'neutral'
): number {
  let s = punjabiSwungStep(step, ctx.swing);
  s += grooveOffset(index, role);
  return barTime + beatStepToBars(s) + punjabiOffbeatTimePush(step, index);
}

function normalizeClipNotesToBars(clip: MidiClip): MidiClip {
  if (!Array.isArray(clip.notes) || clip.notes.length === 0) {
    return clip;
  }
  const clipStart = typeof clip.startBeat === 'number'
    ? clip.startBeat / BEATS_PER_BAR
    : clip.startBar - 1;
  const clipLength = typeof clip.lengthBeats === 'number'
    ? clip.lengthBeats / BEATS_PER_BAR
    : clip.lengthBars;
  const clipEnd = clipStart + clipLength;
  const maxTime = Math.max(...clip.notes.map((noteEvent) => noteEvent.time));
  const maxDuration = Math.max(...clip.notes.map((noteEvent) => noteEvent.duration));
  const likelyBeatUnits = maxTime > clipEnd + 1 || maxDuration > clip.lengthBars + 0.5;
  const scale = likelyBeatUnits ? 1 / BEATS_PER_BAR : 1;

  const normalizedNotes = clip.notes.map((noteEvent) => {
    const normalizedTimeRaw = noteEvent.time * scale;
    const normalizedDuration = Math.max(0.03125, noteEvent.duration * scale);
    const maxStart = Math.max(clipStart, clipEnd - 0.0001);
    const normalizedTime = Math.min(maxStart, Math.max(clipStart, normalizedTimeRaw));
    return {
      ...noteEvent,
      time: Number(normalizedTime.toFixed(6)),
      duration: Number(normalizedDuration.toFixed(6))
    };
  });

  const noteTimes = normalizedNotes.map((noteEvent) => noteEvent.time);
  console.log('[NOTE RANGE]', {
    min: noteTimes.length > 0 ? Math.min(...noteTimes) : 0,
    max: noteTimes.length > 0 ? Math.max(...noteTimes) : 0,
    clipLength
  });

  return {
    ...clip,
    notes: normalizedNotes
  };
}

function punjabiMicroExpressive(
  barIndex: number,
  trackTag: number,
  velocity: number,
  time: number
): { v: number; t: number } {
  if ((barIndex + trackTag) % 3 === 0) {
    return { v: clamp(velocity * 1.045, 0.05, 1), t: time + 0.004 };
  }
  return { v: velocity, t: time };
}

/** Punjabi bass: shared `baseSteps`, [hit, rest, hit, bounce] cells, skips/doubles, `grooveOffset` as bass. */
function generatePunjabiBassNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackId: string = _genToken
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = state.registerHint === 'high' ? 2 : 1;
  const vBase = state.recipe.velocityProfile?.bass?.[0] ?? 0.74;
  const tag = punjabiTrackDeterministicTag(trackId);
  const hook = ensurePunjabiHook(state, key, trackId);
  const hLen = Math.max(1, hook.slots.length);

  for (let bar = 0; bar < section.barLength; bar += 1) {
    if (section.section === 'intro' && bar < Math.min(1, section.barLength)) {
      continue;
    }
    const songBar = punjabiSongBarIndex(section, bar);
    let ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    ctx = punjabiChorusDropImpactContext(ctx);
    const rawSteps = ctx.baseSteps;
    if (rawSteps.length === 0) {
      continue;
    }
    let dens = Math.min(1, ctx.participation * (0.5 + 0.5 * ctx.noteDensity));
    if (punjabiContrastMelodicLayer(songBar)) {
      dens *= 0.78;
    }
    let nCycles = Math.max(1, Math.min(3, Math.ceil(rawSteps.length * dens * 0.5)));
    const chord = parseChordSymbol(progression[bar % progression.length] ?? progression[0] ?? `${key.tonic}m7`, key, octave);
    const root = chord[0] ?? getRootMidi(key.tonic, octave);
    const time = section.barStart - 1 + bar;
    const barVelocityMult = sectionBarVelocityMultiplier(section, time, 'bass');

    let hitIndex = 0;
    for (let c = 0; c < nCycles; c += 1) {
      const s0 = rawSteps[0] ?? 0;
      const s1 = rawSteps[Math.min(1, rawSteps.length - 1)] ?? 0.75;
      const sLast = rawSteps[rawSteps.length - 1] ?? 2.25;
      /** One 4-phase cycle: hit, rest, hit, bounce */
      const seq: ({ step: number; kind: 'hit' | 'bounce' } | { rest: true })[] = [
        { step: s0, kind: 'hit' as const },
        { rest: true },
        { step: s1, kind: 'hit' as const },
        { step: sLast, kind: 'bounce' as const }
      ];
      for (let p = 0; p < seq.length; p += 1) {
        const cell = seq[p];
        if (cell === undefined || 'rest' in cell) {
          continue;
        }
        if ((bar * 5 + c * 4 + p + tag) % 11 === 3) {
          continue;
        }
        let step = cell.step;
        if (p === 0 && (bar + tag + c) % 4 === 0) {
          const pre = Math.max(0.06, step - 0.14);
          const tPreRaw = punjabiTimeInBar(time, pre, ctx, hitIndex + 200, 'bass');
          const vPre0 = punjabiAccentedVelocity(vBase * barVelocityMult * 0.68, pre, ctx);
          const mxPre = punjabiMicroExpressive(bar, tag, vPre0, tPreRaw);
          const preInt = hook.slots[hitIndex % hLen]?.interval ?? 0;
          notes.push(note(clamp(root + preInt, 28, 64), mxPre.t, 0.07, clamp(mxPre.v, 0.12, 0.88)));
        }
        const t0 = punjabiTimeInBar(time, step, ctx, hitIndex, 'bass');
        const vel0 = vBase * barVelocityMult * (cell.kind === 'bounce' ? 0.92 : 1.05);
        const v = punjabiAccentedVelocity(vel0, step, ctx);
        const mx = punjabiMicroExpressive(bar, tag, v, t0);
        const dur = cell.kind === 'bounce' ? 0.36 : 0.2;
        const interval = hook.slots[hitIndex % hLen]?.interval ?? 0;
        const bassMidi = clamp(root + interval, 28, 64);
        notes.push(note(bassMidi, mx.t, dur, clamp(mx.v, 0.1, 1)));
        hitIndex += 1;
      }
    }
  }
  return notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function generateBassNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = state.registerHint === 'high' ? 2 : 1;
  const velocities = state.recipe.velocityProfile?.bass ?? [0.74, 0.62, 0.54];
  const passingPattern = [7, 12, 4, 10];
  let previousBass = getRootMidi(key.tonic, octave);

  for (let bar = 0; bar < section.barLength; bar += 1) {
    if (section.section === 'intro' && bar < Math.min(2, section.barLength)) {
      continue;
    }

    const chord = parseChordSymbol(progression[bar % progression.length] ?? progression[0] ?? `${key.tonic}m7`, key, octave);
    const root = chord[0] ?? getRootMidi(key.tonic, octave);
    const time = section.barStart - 1 + bar;
    const barVelocityMult = sectionBarVelocityMultiplier(section, time, 'bass');

    const pattern = bassRhythmPatternForBar({ section: section.section, bar });
    pattern.forEach((step, index) => {
      const chordTone = chord[index % Math.max(1, chord.length)] ?? root;
      const candidate = index === 0
        ? root
        : (deterministicUnit(`${_genToken}:bass-pass:${section.section}:${bar}:${index}`) > 0.58
          ? root + (passingPattern[(bar + index) % passingPattern.length] ?? 7) - 12
          : chordTone - 12);
      const distanceToPrev = Math.abs(candidate - previousBass);
      const bassNote = clamp(
        distanceToPrev > 7 ? candidate + (candidate < previousBass ? 12 : -12) : candidate,
        28,
        64
      );
      previousBass = bassNote;
      const velIndex = index === 0 ? 0 : Math.min(2, Math.floor(index / 2));
      const duration = step === 0
        ? (section.section === 'verse' ? 1.4 : 0.9)
        : (section.section === 'chorus' ? 0.48 : 0.62);
      notes.push(note(
        bassNote,
        time + beatStepToBars(step),
        duration,
        clamp(humanizeVelocity(velocities[velIndex] ?? 0.74, index, 'bass', _genToken) * barVelocityMult, 0.12, 1)
      ));
    });

    // Approach note before chord change.
    if (bar < section.barLength - 1 && shouldAddApproachTone({ section: section.section, bar })) {
      const nextChord = parseChordSymbol(
        progression[(bar + 1) % progression.length] ?? progression[0] ?? `${key.tonic}m7`,
        key,
        octave
      );
      const nextRoot = nextChord[0] ?? root;
      const direction = nextRoot >= previousBass ? 1 : -1;
      const approach = clamp(nextRoot - direction, 28, 64);
      notes.push(
        note(
          approach,
          time + beatStepToBars(3.5),
          0.2,
          clamp(humanizeVelocity(velocities[2] ?? 0.54, 9, 'bass', _genToken) * barVelocityMult, 0.12, 1)
        )
      );
      previousBass = approach;
    }
  }

  return notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function generateChordNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackType?: TrackType
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = state.registerHint === 'low' ? 2 : state.registerHint === 'high' ? 4 : 3;
  const velocities = state.recipe.velocityProfile?.chords ?? [0.68, 0.58, 0.52, 0.46, 0.42];
  const sustain = section.section === 'intro' || section.section === 'outro';
  const isPianoFamily = trackType === 'piano' || trackType === 'electric_piano' || trackType === 'organ';

  // Check if this is a harmony track - harmony tracks should use chord-based variation
  const role = trackType ? getTrackRole(trackType) : undefined;
  const isHarmony = role === 'harmony';
  const isPunjabi = state.genreProfile.drumPattern === 'punjabi';

  // HARMONY RULE: Chord-based with light variation (arpeggiation, inversions, broken chords)
  // Allow subtle rhythmic variation while staying chord-based
  const chordStyle = isPianoFamily
    ? 'block'
    : isHarmony
    ? deterministicUnit(`${_genToken}:chord-style:${section.section}`) > 0.5 ? 'block' : 'broken'
    : (deterministicUnit(`${_genToken}:chord-style:${section.section}`) > 0.6 ? 'spread' : 'block');
  
  const useArpeggio = isPianoFamily
    ? false
    : isHarmony
    ? deterministicUnit(`${_genToken}:arpeggio:${section.section}`) > 0.65  // Less frequent for harmony
    : deterministicUnit(`${_genToken}:arpeggio:${section.section}`) > 0.55;
  
  const arpeggioDirection = deterministicUnit(`${_genToken}:arp-dir:${section.section}`) > 0.5 ? 1 : -1;

  // Chord rhythm pattern: each value is bars held per chord symbol
  const chordRhythm = pickVariation(CHORD_RHYTHM_PATTERNS, _genToken, `chord-rhythm:${section.section}`);
  let bar = 0;
  let chordStepIndex = 0;

  while (bar < section.barLength) {
    const stepDuration = chordRhythm[chordStepIndex % chordRhythm.length] ?? 1;
    const actualDuration = Math.min(stepDuration, section.barLength - bar);
    if (actualDuration <= 0) break;

    const symbol = progression[chordStepIndex % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const chord = parseChordSymbol(symbol, key, octave);
    let voiced = voiceChord(chord, state.intensity, `${section.section}:${bar}:chord`, state.harmonicStyle);
    
    const motifPitchClasses = new Set((_globalMotif?.intervals ?? [0, 2, 4, 7]).map(i => i % 12));
    const motifAlignedVoicing = voiced.filter(midi => motifPitchClasses.has(midi % 12));
    if (motifAlignedVoicing.length > 0 && deterministicUnit(`${_genToken}:chord-motif-align:${section.section}:${bar}`) > 0.4) {
      const priorityNotes = motifAlignedVoicing.slice(0, 2);
      const otherNotes = voiced.filter(midi => !motifPitchClasses.has(midi % 12));
      voiced = [...priorityNotes, ...otherNotes].slice(0, voiced.length);
    }
    
    const time = section.barStart - 1 + bar;
    const noteDuration = (sustain || isPianoFamily) ? Math.max(1.5, actualDuration - 0.04) : stepDuration <= 1 ? 0.86 : 1.5;

    if (isPunjabi) {
      const supportChord = [voiced[0], voiced[2]].filter((v): v is number => typeof v === 'number');
      supportChord.forEach((midi, index) => {
        notes.push(note(
          midi,
          time,
          Math.max(1.8, noteDuration),
          clamp((velocities[index] ?? 0.42) * 0.62, 0.12, 0.58)
        ));
      });
      bar += stepDuration;
      chordStepIndex += 1;
      continue;
    }

    // Randomly drop a chord note for voicings
    const dropNote = isHarmony ? false : deterministicUnit(`${_genToken}:chord-drop:${section.section}:${bar}`) > 0.35;
    const voicedNotes = dropNote && voiced.length > 2 ? voiced.slice(0, -1) : voiced;

    // Add octave spread variation - HARMONY RULE: No spread, pure block chords
    const spreadAmount = isHarmony ? 0 : deterministicRange(`${_genToken}:chord-spread:${section.section}:${bar}`, 0, 12);

    if (useArpeggio && state.noteDensity > 0.5) {
      // Arpeggiated pattern
      const chordArpPattern = [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25];
      const arpNotes = chordStyle === 'spread' ? [...voicedNotes].sort((a, b) => a - b) : voicedNotes;
      
      for (let i = 0; i < 4; i++) {
        const noteIdx = (arpeggioDirection > 0 ? i : 3 - i) % arpNotes.length;
        const patternStart = (chordArpPattern[i * 2] ?? 0) + (chordArpPattern[i * 2 + 1] ?? 0.25) * 0.25;
        const velocity = humanizeVelocity(
          ((velocities[noteIdx] ?? 0.52) * state.intensity * (0.85 + i * 0.05)),
          noteIdx,
          'piano',
          _genToken
        );
        
        notes.push(note(
          (arpNotes[noteIdx] ?? 60) + spreadAmount,
          time + patternStart,
          0.3,
          velocity
        ));
      }
    } else if (chordStyle === 'spread') {
      // Block chord with spread
      voicedNotes.forEach((midi, index) => {
        const spread = (index - voicedNotes.length / 2) * 3 + spreadAmount * 0.5;
        const velocity = humanizeVelocity(
          ((velocities[index] ?? velocities[velocities.length - 1] ?? 0.42) * state.intensity),
          index,
          'piano',
          _genToken
        );
        notes.push(note(
          midi + Math.round(spread),
          time + index * 0.02,
          noteDuration,
          velocity
        ));
      });
    } else {
      // Block chord
      voicedNotes.forEach((midi, index) => {
        const velocity = humanizeVelocity(
          ((velocities[index] ?? velocities[velocities.length - 1] ?? 0.42) * state.intensity),
          index,
          'piano',
          _genToken
        );
        notes.push(note(
          midi,
          time,
          noteDuration,
          velocity
        ));
      });
    }

    // Add chord extensions in chorus
    if (section.section === 'chorus' && state.noteDensity > 0.76) {
      voicedNotes.slice(-3).forEach((midi, index) => {
        const velocity = humanizeVelocity(
          (velocities[index] ?? 0.52) * 0.82,
          chordStepIndex * 10 + index,
          'piano',
          _genToken
        );
        notes.push(note(
          midi + 12,
          time + 0.5,
          0.22,
          velocity
        ));
      });
    }

    bar += stepDuration;
    chordStepIndex += 1;
  }

  if (state.noteDensity > 0.42 && !isPianoFamily) {
    notes.push(...generateMelodicMotif(section, state, key, progression, 'piano'));
  }

  return notes;
}

function generateSimplifiedChordNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 3;
  const velocity = 0.45;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const symbol = progression[bar % progression.length] ?? `${key.tonic}m`;
    const chord = parseChordSymbol(symbol, key, octave);

    chord.forEach((midi) => {
      notes.push(note(
        midi,
        section.barStart - 1 + bar,
        0.92,
        velocity
      ));
    });
  }

  return notes;
}

function generateLeadNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const previousPhraseSignatures: string[][] = [];

  // Add lead style variations
  const leadStyle = pickVariation(
    ['melodic', 'riff', 'harmony', 'call-response'] as const,
    _genToken,
    `lead-style:${section.section}`
  );
  const leadOctaveShift = deterministicRange(`${_genToken}:lead-octave:${section.section}`, -12, 12);
  const useGraceNotes = deterministicUnit(`${_genToken}:grace-notes:${section.section}`) > 0.55;
  const motifSlot = motifSlotForSection(section.section);

  for (let phraseBar = 0; phraseBar < section.barLength; phraseBar += 4) {
    const phraseLength = Math.min(4, section.barLength - phraseBar);
    let attempt = 0;
    let builtPhrase: MelodyPhraseBuildResult = {
      notes: [],
      signature: [],
      variationKinds: []
    };

    do {
      builtPhrase = buildLeadPhrase(section, state, key, progression, phraseBar, phraseLength, attempt);
      attempt += 1;
    } while (
      previousPhraseSignatures.some((signature) => phraseSimilarity(signature, builtPhrase.signature) > 0.8) &&
      attempt < 5
    );

    const motifKey = motifSlot === 'A_PRIME' ? 'A' : motifSlot;
    const cachedMotif = MOTIF_LEDGER.get(motifKey);
    if (cachedMotif && cachedMotif.length > 0 && deterministicUnit(`${_genToken}:motif-ledger-use:${section.section}:${phraseBar}`) > 0.42) {
      const phraseStartTime = section.barStart - 1 + phraseBar;
      const transpose = section.section === 'chorus' ? 5 : section.section === 'bridge' ? -2 : 0;
      builtPhrase = {
        ...builtPhrase,
        notes: transformMotifPhrase(cachedMotif, phraseStartTime, transpose, section.section === 'outro' ? 0.86 : 1),
        variationKinds: [...builtPhrase.variationKinds, 'motif-ledger']
      };
    } else if (builtPhrase.notes.length > 0 && phraseBar === 0) {
      const storeKey = motifSlot === 'A_PRIME' ? 'A_PRIME' : motifSlot;
      MOTIF_LEDGER.set(storeKey, builtPhrase.notes.slice(0, 24));
    }

    console.log(
      `[MelodyEngine] seed: ${_melodySeed} variation: ${builtPhrase.variationKinds.join(' + ') || 'motif'} phrase_length: ${phraseLength} bars`
    );

    previousPhraseSignatures.push(builtPhrase.signature);

    // Apply lead style modifications
    if (leadStyle === 'riff') {
      // Add octave doubled riff underneath
      captureCallPhrase(section.section, phraseBar, builtPhrase.notes);
      builtPhrase.notes.forEach((n) => {
        notes.push(note(n.midi, n.time, n.duration * 0.8, clamp(n.velocity * 0.6, 0.2, 0.72)));
        notes.push(note(n.midi - 12, n.time, n.duration, clamp(n.velocity * 0.4, 0.12, 0.52)));
      });
    } else if (leadStyle === 'harmony') {
      // Add third above harmony
      captureCallPhrase(section.section, phraseBar, builtPhrase.notes);
      builtPhrase.notes.forEach((n) => {
        notes.push(n);
        notes.push(note(n.midi + 4, n.time + 0.02, n.duration * 0.7, clamp(n.velocity * 0.5, 0.16, 0.62)));
      });
    } else if (leadStyle === 'call-response') {
      // Alternate between full phrase and shortened response
      // Capture call phrases for secondary track use
      const isCall = Math.floor(phraseBar / 4) % 2 === 0;
      if (isCall) {
        captureCallPhrase(section.section, phraseBar, builtPhrase.notes);
        builtPhrase.notes.forEach((n) => {
          notes.push(n);
        });
      } else {
        // Response phase: lead reduces activity for secondary to respond
        const reducedNotes = builtPhrase.notes.slice(0, Math.ceil(builtPhrase.notes.length / 3));
        reducedNotes.forEach((n) => {
          notes.push(note(n.midi, n.time, n.duration * 0.6, clamp(n.velocity * 0.4, 0.1, 0.4)));
        });
      }
    } else {
      // Default melodic style with octave shift
      // Always capture call phrases for potential secondary track response
      captureCallPhrase(section.section, phraseBar, builtPhrase.notes);
      builtPhrase.notes.forEach((n) => {
        notes.push(note(n.midi + Math.round(leadOctaveShift * 0.3), n.time, n.duration, n.velocity));
      });
    }

    // Add grace notes for extra expressiveness
    if (useGraceNotes && section.section !== 'intro' && section.section !== 'outro') {
      builtPhrase.notes.slice(0, 3).forEach((n, idx) => {
        if (deterministicUnit(`${_genToken}:grace:${section.section}:${phraseBar}:${idx}`) > 0.6) {
          const graceNote = n.midi + (deterministicUnit(`${_genToken}:grace-dir:${section.section}:${phraseBar}:${idx}`) > 0.5 ? 2 : -2);
          notes.push(note(clamp(graceNote, 48, 96), n.time - 0.08, 0.04, clamp(n.velocity * 0.5, 0.18, 0.6)));
        }
      });
    }

    if (section.section !== 'intro' && section.section !== 'outro' && phraseLength >= 4) {
      const symbol = progression[Math.floor((phraseBar + 2) / 2) % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
      const topTone = voiceChord(
        parseChordSymbol(symbol, key, 5),
        clamp(state.intensity + 0.18, 0.1, 1),
        melodySeedKey(section.section, phraseBar, 'tail'),
        state.harmonicStyle
      ).slice(-1)[0] ?? getRootMidi(key.tonic, 5);

      if (deterministicUnit(melodySeedKey(section.section, phraseBar, 'tail-enabled')) > 0.46) {
        notes.push(
          note(
            clamp(topTone + (section.section === 'chorus' ? 12 : 0), 52, 96),
            section.barStart - 1 + phraseBar + phraseLength - 0.5,
            0.24,
            clamp(0.54 + state.intensity * 0.18, 0.3, 0.92)
          )
        );
      }
    }
  }

  return notes.sort((left, right) => left.time - right.time || left.midi - right.midi);
}

const CALL_PHRASE_CACHE = new Map<string, MidiNoteEvent[]>();
const MOTIF_LEDGER = new Map<'A' | 'A_PRIME' | 'B' | 'C', MidiNoteEvent[]>();

function motifSlotForSection(section: ArrangementSection): 'A' | 'A_PRIME' | 'B' | 'C' {
  if (section === 'verse') return 'A';
  if (section === 'chorus') return 'B';
  if (section === 'bridge') return 'C';
  return 'A_PRIME';
}

function transformMotifPhrase(
  source: MidiNoteEvent[],
  phraseStart: number,
  transpose: number,
  velocityScale: number
): MidiNoteEvent[] {
  if (source.length === 0) return [];
  const earliest = source.reduce((min, n) => Math.min(min, n.time), source[0]?.time ?? phraseStart);
  return source.map((n) =>
    note(
      clamp(n.midi + transpose, 48, 96),
      phraseStart + (n.time - earliest),
      clamp(n.duration, 0.08, 2),
      clamp(n.velocity * velocityScale, 0.12, 1)
    )
  );
}

function captureCallPhrase(section: string, phraseBar: number, notes: MidiNoteEvent[]): void {
  const key = `${section}:${phraseBar}`;
  CALL_PHRASE_CACHE.set(key, notes);
}

function getCallPhrase(section: string, phraseBar: number): MidiNoteEvent[] | undefined {
  const key = `${section}:${phraseBar}`;
  return CALL_PHRASE_CACHE.get(key);
}

function generateResponseNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const PHRASE_LENGTH = 2;
  const notes: MidiNoteEvent[] = [];

  const callResponseStrength = section.section === 'verse' ? 0.7 : 0.4;
  
  for (let phraseBar = 0; phraseBar < section.barLength; phraseBar += PHRASE_LENGTH * 2) {
    const callPhraseKey = `${section.section}:${phraseBar}`;
    const callNotes = getCallPhrase(section.section, phraseBar);
    
    const isResponse = Math.floor(phraseBar / (PHRASE_LENGTH * 2)) % 2 === 1;
    
    if (isResponse && callNotes && callNotes.length > 0) {
      const responseNotes = generateResponsePhrase(callNotes, {
        pitchShift: deterministicRange(`${_genToken}:resp-pitch:${phraseBar}`, -3, 3),
        rhythmVariation: deterministicUnit(`${_genToken}:resp-rhythm:${phraseBar}`),
        lengthRatio: deterministicRange(`${_genToken}:resp-length:${phraseBar}`, 0.5, 0.9),
        velocityMult: callResponseStrength,
        seed: `${_genToken}:response:${section.section}:${phraseBar}`
      });
      
      responseNotes.forEach(n => {
        notes.push(note(
          clamp(n.midi, 48, 96),
          section.barStart - 1 + phraseBar + PHRASE_LENGTH + n.time,
          n.duration,
          clamp(n.velocity * state.intensity * 0.8, 0.2, 0.85)
        ));
      });
    }
  }
  
  if (notes.length === 0) {
    const fallbackNotes = generateLeadNotes(section, state, key, progression);
    return fallbackNotes.map(n => ({
      ...n,
      velocity: clamp(n.velocity * 0.6, 0.15, 0.6)
    }));
  }
  
  return notes.sort((left, right) => left.time - right.time || left.midi - right.midi);
}

function generateResponsePhrase(
  callNotes: MidiNoteEvent[],
  config: {
    pitchShift: number;
    rhythmVariation: number;
    lengthRatio: number;
    velocityMult: number;
    seed: string;
  }
): MidiNoteEvent[] {
  if (callNotes.length === 0) return [];
  
  const responseNotes: MidiNoteEvent[] = [];
  const maxNotes = Math.ceil(callNotes.length * config.lengthRatio);
  
  for (let i = 0; i < maxNotes; i++) {
    const callNote = callNotes[i];
    if (!callNote) continue;
    
    let targetMidi = callNote.midi + Math.round(config.pitchShift);
    
    if (config.rhythmVariation > 0.7 && i > 0) {
      const prevNote = callNotes[i - 1];
      if (prevNote) {
        const interval = targetMidi - prevNote.midi + Math.round(config.pitchShift);
        if (Math.abs(interval) <= 3) {
          targetMidi = clamp(targetMidi + (interval > 0 ? -1 : 1), 48, 96);
        }
      }
    }
    
    const adjustedDuration = callNote.duration * (i < maxNotes - 1 ? 0.8 : 1.2);
    
    responseNotes.push(note(
      targetMidi,
      callNote.time,
      adjustedDuration,
      callNote.velocity * config.velocityMult
    ));
  }
  
  return responseNotes;
}

function generateHookNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const hookConfig = {
    key: key.tonic,
    scale: key.isMinor ? 'minor' as const : 'major' as const,
    chordProgression: progression,
    bars: section.barLength,
    octaveRange: [5, 6] as [number, number],
    token: `${_genToken}:hook:${section.section}`
  };

  const hookNotes = generateHookMelody(hookConfig);

  return hookNotes.map((hn: { time: number; pitch: number; velocity: number; duration: number }) => {
    const rawTime = section.barStart - 1 + hn.time;
    const duration = hn.duration * 0.8;
    const velocity = clamp(
      hn.velocity * (0.85 + state.intensity * 0.25),
      0.45,
      0.98
    );
    return note(
      clamp(hn.pitch, 52, 96),
      rawTime,
      duration,
      velocity
    );
  }).sort((left, right) => left.time - right.time || left.midi - right.midi);
}

function motifRhythmSource(): number[] {
  if (_globalMotif?.rhythm && _globalMotif.rhythm.length > 0) {
    return _globalMotif.rhythm;
  }
  return _globalMotif?.rhythmPattern ?? [1, 1, 1, 1];
}

function chordForBeat(beat: number, progression: string[], key: ReturnType<typeof parseKey>, octave = 5): number[] {
  const chordIndex = Math.floor(Math.max(0, beat) / BEATS_PER_BAR) % Math.max(1, progression.length);
  const symbol = progression[chordIndex] ?? progression[0] ?? `${key.tonic}${key.isMinor ? 'm7' : 'maj7'}`;
  return parseChordSymbol(symbol, key, octave);
}

function buildPhraseFromGlobalMotif(
  motif: GlobalMotif,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  startBeat: number,
  lengthBeats: number,
  variationLevel: number
): MotifPhrase {
  const styleConstraints: PhraseStyleConstraints =
    state.genreProfile.melodyStyle === 'smooth'
      ? { maxNotes: 4, preferStepwise: true }
      : state.genreProfile.melodyStyle === 'expressive'
        ? { maxNotes: 5, preferStepwise: false }
        : { maxNotes: 4, preferStepwise: true, emphasizeRepetition: true };
  const chordTones = chordForBeat(startBeat, progression, key, 5);
  const rootMidi = chordTones[0] ?? getRootMidi(key.tonic, 5);
  const phraseNotes = buildPhraseFromMotifEngine(
    motif,
    { rootMidi, chordTones },
    variationLevel,
    styleConstraints
  );
  const expressive = state.genreProfile.melodyStyle === 'expressive';
  const repetitive = state.genreProfile.melodyStyle === 'repetitive';
  const trimmed = phraseNotes
    .map((noteEvent) => ({
      ...noteEvent,
      time: clamp(noteEvent.time, 0, Math.max(0, lengthBeats - 0.5)),
      duration: clamp(noteEvent.duration, 0.5, repetitive ? 1.5 : 2)
    }))
    .map((noteEvent, index) => ({
      ...noteEvent,
      pitch: expressive && index % 2 === 1 ? clamp(noteEvent.pitch + 2, 48, 96) : noteEvent.pitch
    }))
    .slice(0, 5);
  return {
    notes: trimmed,
    startBeat,
    lengthBeats
  };
}

function generatePhraseMelodyNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const motif = _globalMotif ?? generateGlobalMotif(_genToken);
  const sectionStart = section.barStart - 1;
  const sectionLengthBeats = section.barLength;
  const notes: MidiNoteEvent[] = [];
  const themeLength = state.genreProfile.melodyStyle === 'repetitive'
    ? Math.min(3, Math.max(2, motif.lengthBeats))
    : Math.min(4, Math.max(2, motif.lengthBeats));
  const gapBeats = 1;
  const isPunjabi = state.genreProfile.drumPattern === 'punjabi';
  const rhythm = motifRhythmSource();
  void rhythm;
  const applyLeadDynamics = (events: MidiNoteEvent[]): MidiNoteEvent[] => events.map((event) => ({
    ...event,
    velocity: clamp(event.velocity * sectionBarVelocityMultiplier(section, event.time, 'lead') * 1.08, 0.12, 1)
  }));
  const buildCanonicalMotif = (lengthBeats: number, variation: number): MotifPhrase => {
    const phrase = buildPhraseFromGlobalMotif(motif, state, key, progression, sectionStart, lengthBeats, variation);
    const maxNotes = state.genreProfile.melodyStyle === 'repetitive' ? 2 : 4;
    const durationPattern = [1.5, 0.75, 1.25, 0.75] as const;
    let cursor = 0.5;
    const compactNotes = phrase.notes
      .slice(0, maxNotes)
      .map((n, index) => ({
        ...n,
        time: (() => {
          const t = cursor;
          const dur = durationPattern[index % durationPattern.length] ?? 1;
          cursor += dur;
          return t;
        })(),
        duration: durationPattern[index % durationPattern.length] ?? 1
      }));
    return { ...phrase, notes: compactNotes };
  };
  const repeatMotifAcrossSection = (motifPhrase: MotifPhrase, cycleBeats: number, withLastVariation: boolean): MidiNoteEvent[] => {
    const repeated: MidiNoteEvent[] = [];
    const lastCycleIndex = Math.max(0, Math.ceil(sectionLengthBeats / cycleBeats) - 1);
    let cycleIndex = 0;
    for (let start = 0; start < sectionLengthBeats; start += cycleBeats) {
      motifPhrase.notes.forEach((n, idx) => {
        if (start + n.time >= sectionLengthBeats) return;
        const isLastCycle = withLastVariation && cycleIndex === lastCycleIndex;
        const pitch = isLastCycle && idx === motifPhrase.notes.length - 1 ? n.pitch + 2 : n.pitch;
        repeated.push(note(
          pitch,
          sectionStart + start + n.time + idx * 0.001,
          n.duration,
          clamp(n.velocity * 1.05, 0.55, 0.98)
        ));
      });
      cycleIndex += 1;
    }
    return repeated;
  };

  if (section.section === 'intro') {
    // Sparse and sustained: one phrase every 2 bars (8 beats)
    const introMotif = buildCanonicalMotif(Math.min(4, themeLength), 0.05);
    notes.push(...repeatMotifAcrossSection(introMotif, 8, false).map((event) => ({ ...event, duration: Math.max(1, event.duration) })));
    return applyLeadDynamics(notes.sort((a, b) => a.time - b.time || a.midi - b.midi));
  }

  if (section.section === 'chorus') {
    if (isPunjabi) {
      const base = buildCanonicalMotif(Math.min(3, themeLength), 0.04);
      const tiny = base.notes.slice(0, 3).map((n, idx) => ({ ...n, duration: idx === 0 ? 1 : 0.75 }));
      for (let bar = 0; bar < sectionLengthBeats; bar += 1) {
        const accents = punjabiGrooveCoreSteps(section.section, bar).slice(0, tiny.length);
        tiny.forEach((n, idx) => {
          const start = idx === 0 ? (accents[0] ?? 0) : (accents[idx] ?? 0);
          const isLastBar = bar === sectionLengthBeats - 1;
          const absoluteBar = Math.floor(sectionStart + bar);
          const event = punjabiBarEventProfile(absoluteBar);
          const pitch = isLastBar && idx === tiny.length - 1 ? n.pitch + 2 : n.pitch;
          notes.push(note(
            pitch,
            sectionStart + bar + start + idx * 0.001,
            n.duration,
            clamp(n.velocity * (idx === 0 ? 1.22 : 1.06) * event.accentMult, 0.6, 1)
          ));
        });
      }
      return applyLeadDynamics(notes.sort((a, b) => a.time - b.time || a.midi - b.midi));
    }
    const hook = buildHookFromMotifEngine(motif);
    const canonicalHook = typeof hook !== 'string' && 'notes' in hook
      ? { ...hook, notes: hook.notes.slice(0, Math.min(4, Math.max(2, hook.notes.length))).map((hn, idx) => ({ ...hn, time: idx * 1 })) }
      : buildCanonicalMotif(Math.min(4, themeLength), 0.08);
    const hookCycle = state.genreProfile.melodyStyle === 'repetitive' ? 1 : 2;
    notes.push(...repeatMotifAcrossSection(canonicalHook, hookCycle, true));
    return applyLeadDynamics(notes.sort((a, b) => a.time - b.time || a.midi - b.midi));
  }

  // Verse/bridge/outro: theme + breath + theme variation (no new idea).
  if (isPunjabi) {
    const base = buildCanonicalMotif(Math.min(3, themeLength), 0.06);
    const tiny = base.notes.slice(0, 2).map((n, idx) => ({ ...n, duration: idx === 0 ? 1 : 0.75 }));
    for (let bar = 0; bar < sectionLengthBeats; bar += 1) {
      const accents = punjabiGrooveCoreSteps(section.section, bar).slice(0, tiny.length);
      tiny.forEach((n, idx) => {
        const start = idx === 0 ? (accents[0] ?? 0) : (accents[idx] ?? 0);
        const absoluteBar = Math.floor(sectionStart + bar);
        const event = punjabiBarEventProfile(absoluteBar);
        notes.push(note(
          n.pitch,
          sectionStart + bar + start + idx * 0.001,
          n.duration,
          clamp(n.velocity * (idx === 0 ? 1.14 : 1.02) * event.accentMult, 0.58, 0.98)
        ));
      });
    }
    return applyLeadDynamics(notes.sort((a, b) => a.time - b.time || a.midi - b.midi));
  }

  if (state.genreProfile.melodyStyle === 'repetitive') {
    const loopPhrase = buildCanonicalMotif(Math.min(3, themeLength), 0.1);
    notes.push(...repeatMotifAcrossSection(loopPhrase, 4 + gapBeats, true));
    return applyLeadDynamics(notes.sort((a, b) => a.time - b.time || a.midi - b.midi));
  }

  const theme = buildCanonicalMotif(themeLength, 0.12);
  notes.push(...repeatMotifAcrossSection(theme, themeLength + gapBeats + 1, true));
  return applyLeadDynamics(notes.sort((a, b) => a.time - b.time || a.midi - b.midi));
}

function generateFallbackMotif(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  
  const motif = _globalMotif?.intervals ?? [0, 2, 4, 7];
  const octaveOffset = getSectionOctaveOffset(section.section);
  
  const noteCount = Math.max(4, Math.floor(state.noteDensity * 8));
  const minNotes = 4;
  const actualNoteCount = Math.max(minNotes, noteCount);
  
  for (let bar = 0; bar < section.barLength; bar += 2) {
    const phraseLength = Math.min(2, section.barLength - bar);
    const symbol = progression[Math.floor(bar / 2) % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const chord = parseChordSymbol(symbol, key, 5 + octaveOffset);
    const root = chord[0] ?? getRootMidi(key.tonic, 5 + octaveOffset);
    const time = section.barStart - 1 + bar;
    
    for (let i = 0; i < 4; i++) {
      const motifIndex = i % motif.length;
      const motifNote = motif[motifIndex] ?? 0;
      const midi = (root ?? 60) + motifNote;
      const noteTime = time + (i * 0.5);
      const duration = 0.4 + (state.intensity * 0.3);
      
      if (noteTime < time + phraseLength) {
        notes.push(note(
          clamp(midi, 48, 96),
          noteTime,
          duration,
          clamp(0.55 + state.noteDensity * 0.2, 0.4, 0.85)
        ));
      }
    }
  }
  
  console.log(`[MelodyFallback] Generated ${notes.length} notes for ${section.section}`);
  return notes;
}

function generatePercussionNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const style = state.style;
  const drumFamily = state.genreProfile.drumPattern;
  const isBollywood = drumFamily === 'bollywood';
  const isPunjabi = drumFamily === 'punjabi';
  
  // Tabla-specific MIDI pitches (using GM percussion map equivalents)
  // 38 = Dayan (tabla right head) - bass-like
  // 45 = Bayan (tabla left head) - bass resonance
  // 47 = High Timbale (tabla high)
  // 56 = Cowbell (tabla chaati/slide)
  const TABLA_DAYAN = 38;
  const TABLA_BAYAN = 45;
  const TABLA_HIGH = 47;
  const TABLA_CHAATI = 56;
  
  // Generic world percussion pitches
  const SHAKER = 54;
  const LOW_CONGA = 37;
  const HI_AGOGO = 56;
  
  if (isBollywood || isPunjabi) {
    if (isPunjabi) {
      for (let bar = 0; bar < section.barLength; bar += 1) {
        const barTime = section.barStart - 1 + bar;
        const core = punjabiGrooveCoreSteps(section.section, bar);
        core.forEach((step, index) => {
          const midiPitch = index % 2 === 0 ? TABLA_DAYAN : TABLA_BAYAN;
          const isDownbeat = Math.abs(step - 0) < 0.001;
          notes.push(note(
            midiPitch,
            barTime + beatStepToBars(step),
            0.08,
            clamp((isDownbeat ? 0.9 : 0.72) * sectionBarVelocityMultiplier(section, barTime, 'drums'), 0.4, 0.98)
          ));
        });
      }
      return notes;
    }
    // Bollywood/Tabla patterns
    // Select pattern based on section and density
    let patternPool: number[][];
    let patternTypeLabel: string;
    if (isPunjabi) {
      const patternType = pickVariation(['dhol', 'dholFill', 'tumbiPulse'] as const, _genToken, `dhol-pattern:${section.section}:${state.intensity}`);
      patternPool = dholPatterns[patternType] ?? dholPatterns.dhol;
      patternTypeLabel = patternType;
    } else {
      const patternType = pickVariation(['dha', 'keherwa', 'dadra', 'rupak'] as const, _genToken, `tabla-pattern:${section.section}:${state.intensity}`);
      patternPool = tablaPatterns[patternType] ?? tablaPatterns.dha;
      patternTypeLabel = patternType;
    }

    const density = state.noteDensity;
    const complexity = state.drumComplexity;
    
    const punjabiBarA = isPunjabi ? pickVariation(patternPool, _genToken, `dhol-loop-a:${section.section}`) ?? [0, 1, 2.5, 3] : [];
    const punjabiBarB = isPunjabi ? pickVariation(patternPool, _genToken, `dhol-loop-b:${section.section}`) ?? punjabiBarA : [];
    for (let bar = 0; bar < section.barLength; bar += 1) {
      const barTime = section.barStart - 1 + bar;
      const barPattern: number[] = isPunjabi
        ? (bar % 2 === 0 ? punjabiBarA : punjabiBarB)
        : pickVariation(patternPool, _genToken, `${isPunjabi ? 'dhol' : 'tabla'}:${section.section}:${style}:${bar}`);
      
      // Map pattern steps to tabla strikes
      barPattern.forEach((step, index) => {
        const swingOffset = isPunjabi ? 0.02 : 0.04;
        const swungStep = swingTime(step, swingOffset);
        const time = barTime + beatStepToBars(swungStep);
        
        // Alternate between different tabla sounds for variation
        const soundIndex = index % 4;
        let midiPitch: number;
        let duration: number;
        let velocity: number;
        
        switch (soundIndex) {
          case 0:
            // Dha: strong bass strike (Dayan)
            midiPitch = TABLA_DAYAN;
            duration = 0.08;
            velocity = clamp(0.72 + state.intensity * 0.18, 0.5, 0.95);
            break;
          case 1:
            // Tin: treble strike (Dayan with fingers)
            midiPitch = TABLA_HIGH;
            duration = 0.04;
            velocity = clamp(0.58 + density * 0.2, 0.4, 0.85);
            break;
          case 2:
            // Na: resonance strike (Bayan bass)
            midiPitch = TABLA_BAYAN;
            duration = 0.12;
            velocity = clamp(0.62 + complexity * 0.15, 0.45, 0.88);
            break;
          default:
            // Ka: slap (Bayan with palm)
            midiPitch = TABLA_HIGH;
            duration = 0.03;
            velocity = clamp(0.52 + density * 0.18, 0.38, 0.78);
        }
        
        notes.push(note(midiPitch, time, duration, velocity));
        
        // Add chaati (metallic slide) occasionally on strong beats
        if (step % 1 === 0 && deterministicUnit(`${section.section}:${bar}:chaati`) > 0.75) {
          notes.push(note(TABLA_CHAATI, time + 0.02, 0.06, clamp(0.42 + density * 0.12, 0.3, 0.65)));
        }
      });
      
      // Add tabla fill at end of 4-bar phrases for chorus/verse
      const isFillBar = (bar + 1) % 4 === 0;
      if (isFillBar && (section.section === 'chorus' || section.section === 'verse') && complexity > 0.5) {
        const fillStart = barTime + 3.5;
        // Triplet fill: Dha-Dha-Dhin
        notes.push(note(TABLA_DAYAN, fillStart, 0.06, clamp(0.68 + state.intensity * 0.15, 0.5, 0.9)));
        notes.push(note(TABLA_BAYAN, fillStart + 0.15, 0.08, clamp(0.72 + state.intensity * 0.12, 0.55, 0.92)));
        notes.push(note(TABLA_HIGH, fillStart + 0.35, 0.04, clamp(0.65 + complexity * 0.15, 0.5, 0.85)));
      }
    }
    
    console.log(`[${isPunjabi ? 'Dhol' : 'Tabla'}Percussion] Generated ${notes.length} notes with pattern: ${patternTypeLabel}`);
  } else {
    // Generic world percussion for other styles
    const shakerStep = state.noteDensity > 0.7 ? 0.25 : 0.5;
    const includeTambourine = section.section === 'chorus' || (section.section === 'verse' && state.intensity > 0.78);
    
    // Select world percussion pattern
    const percType = pickVariation(['shaker', 'conga', 'djembe'] as const, _genToken, `world-perc:${section.section}`);
    
    for (let bar = 0; bar < section.barLength; bar += 1) {
      const barTime = section.barStart - 1 + bar;
      const barPattern = pickVariation(worldPercPatterns[percType], _genToken, `world:${section.section}:${bar}`);
      
      barPattern.forEach((step, index) => {
        const swingOffset = 0.04;
        const swungStep = swingTime(step % 4, swingOffset);
        const rawTime = barTime + beatStepToBars(swungStep);
        const time = humanizeTiming(rawTime, index, 'percussion', _genToken, swingOffset);
        
        // Vary between shaker and conga sounds
        const useConga = deterministicUnit(`${section.section}:${bar}:conga`) > 0.5;
        const midiPitch = useConga ? LOW_CONGA : SHAKER;
        const velocity = clamp(0.28 + state.noteDensity * 0.18 + (useConga ? 0.1 : 0), 0.18, 0.72);
        
        notes.push(note(midiPitch, time, useConga ? 0.06 : 0.04, velocity));
      });

      if (includeTambourine && bar % 2 === 1) {
        notes.push(note(HI_AGOGO, barTime + beatStepToBars(3.5), 0.08, clamp(0.3 + state.intensity * 0.12, 0.22, 0.68)));
      }

      const isFillBar = (bar + 1) % 8 === 0;
      if (isFillBar && deterministicUnit(`${section.section}:${bar}:perc-fill`) > 0.32) {
        [3.25, 3.5, 3.75].forEach((step, index) => {
          notes.push(note(
            index === 2 ? HI_AGOGO : LOW_CONGA,
            barTime + beatStepToBars(swingTime(step, 0.04)),
            0.05,
            clamp(0.26 + state.drumComplexity * 0.16 - index * 0.02, 0.18, 0.66)
          ));
        });
      }
    }
    
    console.log(`[WorldPercussion] Generated ${notes.length} notes with pattern: ${percType}`);
  }

  return notes;
}

function generatePunjabiDholSimulation(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const absoluteBar = Math.floor(barTime);
    const event = punjabiBarEventProfile(absoluteBar);
    const ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    const barVelocityMult = sectionBarVelocityMultiplier(section, barTime, 'drums');
    const layerMult = punjabiSectionLayerMultiplier(section.section) * ctx.participation;
    const core = ctx.baseSteps;
    core.forEach((step, index) => {
      const isDownbeat = Math.abs(step - 0) < 0.001;
      const t = punjabiTimeInBar(barTime, step, ctx, index);
      const vKick = punjabiAccentedVelocity((isDownbeat ? 0.96 : 0.84) * barVelocityMult * event.accentMult * layerMult, step, ctx);
      notes.push(note(36, t, 0.11, clamp(vKick, 0.2, 1)));
      if (index % 2 === 0) {
        const vLow = punjabiAccentedVelocity(0.72 * barVelocityMult * event.accentMult * layerMult, step, ctx);
        notes.push(note(45, t + 0.008, 0.09, clamp(vLow, 0.18, 0.92)));
      }
      if (isDownbeat || Math.abs(step - 2.5) < 0.001) {
        const vTom = punjabiAccentedVelocity(0.78 * barVelocityMult * event.accentMult * layerMult, step, ctx);
        notes.push(note(50, t + 0.012, 0.07, clamp(vTom, 0.18, 0.96)));
      }
    });

    if (event.addExtraHit && section.section !== 'intro') {
      const t = punjabiTimeInBar(barTime, 3.25, ctx, 0);
      notes.push(
        note(45, t, 0.08, clamp(punjabiAccentedVelocity(0.64 * barVelocityMult * layerMult, 3.25, ctx), 0.2, 0.88))
      );
    }
    if (event.miniFill && section.section !== 'intro') {
      [3.25, 3.5, 3.75].forEach((st, idx) => {
        const t2 = punjabiTimeInBar(barTime, st, ctx, idx);
        const v = punjabiAccentedVelocity((0.66 - idx * 0.04) * barVelocityMult * layerMult, st, ctx);
        notes.push(note(idx === 2 ? 50 : 45, t2, 0.06, clamp(v, 0.18, 0.9)));
      });
    }
    if (absoluteBar > 0 && absoluteBar % 8 === 7 && section.section !== 'intro') {
      const t3 = punjabiTimeInBar(barTime, 3.75, ctx, 0);
      notes.push(
        note(50, t3, 0.05, clamp(punjabiAccentedVelocity(0.7 * barVelocityMult * layerMult, 3.75, ctx), 0.2, 0.92))
      );
    }
  }
  return notes;
}

function generatePunjabiDholakSimulation(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const PITCH_HEAD = 48;
  const PITCH_RIM = 50;
  const PITCH_GHOST = 37;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const absoluteBar = Math.floor(barTime);
    const event = punjabiBarEventProfile(absoluteBar);
    const barVelocityMult = sectionBarVelocityMultiplier(section, barTime, 'drums');
    const ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    const layers = punjabiDholakLayerFromContext(ctx);
    const layerMult = punjabiSectionLayerMultiplier(section.section) * ctx.participation;

    layers.forEach((hit, index) => {
      const s = hit.step;
      const t = hit.ghost
        ? punjabiTimeInBar(barTime, s, ctx, index) - punjabiOffbeatTimePush(s, index) * 0.35
        : punjabiTimeInBar(barTime, s, ctx, index);
      const baseG = hit.ghost ? 0.28 : 0.6;
      const v = punjabiAccentedVelocity(baseG * event.accentMult * barVelocityMult * layerMult, s, ctx) * (hit.ghost ? 0.42 : 1);
      notes.push(
        note(
          hit.ghost ? PITCH_GHOST : index % 2 === 0 ? PITCH_HEAD : PITCH_RIM,
          t,
          hit.ghost ? 0.04 : 0.07,
          clamp(v, 0.1, 0.92)
        )
      );
    });
  }
  return notes;
}

function generatePunjabiTablaSimulation(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const highHits = [47, 50, 53];
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const absoluteBar = Math.floor(barTime);
    const event = punjabiBarEventProfile(absoluteBar);
    const barVelocityMult = sectionBarVelocityMultiplier(section, barTime, 'drums');
    const ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    const layerMult = punjabiSectionLayerMultiplier(section.section) * ctx.participation;
    const support = ctx.baseSteps.slice(0, Math.max(1, Math.min(3, Math.ceil(ctx.baseSteps.length * ctx.participation * 0.6))));
    support.forEach((step, index) => {
      const pitch = highHits[index % highHits.length] ?? 47;
      const t = punjabiTimeInBar(barTime, step, ctx, index);
      const v = punjabiAccentedVelocity((0.62 + index * 0.04) * barVelocityMult * event.accentMult * layerMult, step, ctx);
      notes.push(note(pitch, t, 0.05, clamp(v, 0.18, 0.88)));
    });
    if (event.miniFill && section.section === 'chorus') {
      const t3 = punjabiTimeInBar(barTime, 3.5, ctx, 0);
      notes.push(note(53, t3, 0.04, clamp(punjabiAccentedVelocity(0.62 * barVelocityMult * layerMult, 3.5, ctx), 0.2, 0.86)));
    }
  }
  return notes;
}

function generatePunjabiTumbiSimulation(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackId: string = _genToken
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 6;
  const tag = punjabiTrackDeterministicTag(trackId);
  const hook = ensurePunjabiHook(state, key, trackId);
  const slots = hook.slots;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const songBar = punjabiSongBarIndex(section, bar);
    const contrastLayer = punjabiContrastMelodicLayer(songBar);

    const symbol = progression[bar % progression.length] ?? progression[0] ?? `${key.tonic}m`;
    const chord = parseChordSymbol(symbol, key, octave);
    const chordRoot = clamp(chord[0] ?? getRootMidi(key.tonic, octave), 60, 100);
    const barInBlock = bar % 2;
    const twoBarBlock = Math.floor(bar / 2);
    const timeSkew = (twoBarBlock % 2) * 0.012;

    const barTime = section.barStart - 1 + bar;
    const absoluteBar = Math.floor(barTime);
    const event = punjabiBarEventProfile(absoluteBar);
    const barVelocityMult = sectionBarVelocityMultiplier(section, barTime, 'lead');
    let ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    ctx = punjabiMelodicPreDropContext(ctx);
    ctx = punjabiChorusDropImpactContext(ctx);
    ctx = punjabiHookCarrierChorusContext(ctx);
    if (contrastLayer) {
      ctx = {
        ...ctx,
        participation: ctx.participation * (contrastLayer === 'tumbi' ? 0.3 : 0.42),
        noteDensity: ctx.noteDensity * (contrastLayer === 'tumbi' ? 0.26 : 0.48),
        sectionEnergy: ctx.sectionEnergy * 0.65
      };
    }
    const sectionMult = punjabiSectionLayerMultiplier(section.section) * ctx.participation;
    const lowParticipationBuild = ctx.participation < 0.06 && section.section === 'build';

    const steps = ctx.baseSteps;
    const maxHits = lowParticipationBuild
      ? 1
      : Math.min(4, Math.max(2, Math.min(slots.length, 3 + (tag % 2))));

    if (barInBlock === 0) {
      for (let i = 0; i < maxHits; i += 1) {
        const st = steps[Math.min(i, steps.length - 1)] ?? 0;
        const tRaw = punjabiTimeInBar(barTime, st + timeSkew, ctx, i, 'tumbi');
        const slot = slots[i % slots.length];
        if (slot === undefined) {
          break;
        }
        let pitch = chordRoot + slot.interval;
        if (i === maxHits - 1 && twoBarBlock % 2 === 1) {
          pitch += 12;
        }
        let v0 = punjabiAccentedVelocity(0.9 * barVelocityMult * event.accentMult * sectionMult, st, ctx);
        if (ctx.section === 'chorus') {
          v0 *= 1.88;
        }
        const mx = punjabiMicroExpressive(bar, tag, v0, tRaw);
        const dur = i === maxHits - 1 ? 0.11 : 0.085;
        notes.push(note(clamp(pitch, 72, 102), mx.t, dur, clamp(mx.v, 0.26, 1)));
      }
    } else {
      if ((bar + tag) % 3 === 0 && !lowParticipationBuild) {
        continue;
      }
      const tail = slots[slots.length - 1];
      if (tail === undefined) {
        continue;
      }
      const fillStep = Math.min(3.5, ((steps[1] ?? 0.75) + 0.16 + (twoBarBlock % 2) * 0.05) % 4);
      const tFill = punjabiTimeInBar(barTime, fillStep, ctx, 2, 'tumbi');
      let v0 = punjabiAccentedVelocity(0.34 * barVelocityMult * sectionMult, fillStep, ctx);
      if (ctx.section === 'chorus') {
        v0 *= 1.75;
      }
      const mx = punjabiMicroExpressive(bar, tag, v0, tFill);
      const ghostPitch = clamp(chordRoot + tail.interval - 12, 70, 96);
      notes.push(note(ghostPitch, mx.t, 0.052, clamp(mx.v * 0.5, 0.12, 0.52)));
    }

    if (lowParticipationBuild) {
      const fallbackSlot = slots[0];
      if (fallbackSlot !== undefined) {
        const fallbackMidi = clamp(chordRoot + fallbackSlot.interval, 72, 102);
        notes.push(note(fallbackMidi, barTime, 0.12, clamp(0.24 + sectionMult * 0.2, 0.14, 0.42)));
      }
    }
  }
  return notes;
}

function generatePunjabiHarmoniumNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 3;
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const time = section.barStart - 1 + bar;
    const ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    const sym = progression[bar % Math.max(1, progression.length)] ?? progression[0] ?? `${key.tonic}m`;
    const ch = parseChordSymbol(sym, key, octave);
    const root = ch[0] ?? getRootMidi(key.tonic, octave);
    const fifth = root + 7;
    const triad = ch[1] ?? null;
    const hold = 0.95;
    const baseV = 0.42 * state.intensity;
    const v0 = punjabiAccentedVelocity(baseV, 0, ctx) * (ctx.tier === 'drop' || ctx.tier === 'chorus' ? 1.05 : 0.95);
    notes.push(note(clamp(root, 36, 64), time, hold, clamp(v0, 0.1, 0.55)));
    notes.push(note(clamp(fifth, 36, 64), time + 0.02, hold, clamp(punjabiAccentedVelocity(baseV * 0.9, 0.25, ctx), 0.1, 0.5)));
    if (triad != null) {
      notes.push(note(clamp(triad, 36, 64), time + 0.04, hold, clamp(punjabiAccentedVelocity(baseV * 0.78, 0.5, ctx), 0.1, 0.45)));
    }
  }
  return notes;
}

function generatePunjabiAlgozaMelody(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackId: string = _genToken
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const tag = punjabiTrackDeterministicTag(trackId);
  const hook = ensurePunjabiHook(state, key, trackId);
  const slots = hook.slots;
  const melOct = 5;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const songBar = punjabiSongBarIndex(section, bar);
    const contrastLayer = punjabiContrastMelodicLayer(songBar);

    const barInTwo = bar % 2;
    const sym = progression[bar % progression.length] ?? progression[0] ?? `${key.tonic}m`;
    const chord = parseChordSymbol(sym, key, melOct);
    const chordRoot = clamp(chord[0] ?? getRootMidi(key.tonic, melOct), 60, 84);
    const barTime = section.barStart - 1 + bar;
    let ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    ctx = punjabiMelodicPreDropContext(ctx);
    ctx = punjabiChorusDropImpactContext(ctx);
    ctx = punjabiHookCarrierChorusContext(ctx);
    if (contrastLayer) {
      ctx = {
        ...ctx,
        participation: ctx.participation * (contrastLayer === 'melody' ? 0.34 : 0.45),
        noteDensity: ctx.noteDensity * (contrastLayer === 'melody' ? 0.28 : 0.5)
      };
    }
    const lowParticipationBuild = ctx.participation < 0.06 && section.section === 'build';

    const raw = ctx.baseSteps;
    const stretch = 1.32;
    const maxN = lowParticipationBuild
      ? 1
      : Math.min(
        5,
        Math.max(1, Math.ceil(Math.min(slots.length, raw.length) * ctx.participation * ctx.noteDensity * (barInTwo === 1 ? 1.08 : 0.92)))
      );
    const stepsForNotes: { step: number; sync: boolean }[] = [];
    for (let k = 0; k < maxN; k += 1) {
      const s = raw[Math.min(k, raw.length - 1)] ?? raw[0] ?? 0;
      const sync = barInTwo === 1 && k >= 1 ? (k + bar + tag) % 2 === 0 : k > 0 && k % 2 === 1;
      const off = sync ? 0.11 : 0;
      stepsForNotes.push({ step: s + off, sync });
    }

    let noteIdx = 0;
    let barNoteCount = 0;
    const maxPerBar = 5;
    for (let i = 0; i < stepsForNotes.length && barNoteCount < maxPerBar; i += 1) {
      const slot = slots[i % slots.length];
      if (slot === undefined) {
        break;
      }
      const st = stepsForNotes[i]?.step ?? 0;
      const pMidi = chordRoot + 12 + slot.interval;
      const t = punjabiTimeInBar(barTime, st, ctx, noteIdx, 'melody');
      const isLastInPhrase = i === stepsForNotes.length - 1 && barInTwo === 1;
      const dur = (isLastInPhrase ? 0.68 : i === 0 ? 0.56 : 0.36) * stretch;
      const pFinal = isLastInPhrase ? clamp(pMidi + 5, 74, 100) : clamp(pMidi, 68, 98);
      let v0 = 0.5 * state.intensity;
      if (ctx.section === 'chorus') {
        v0 *= 1.82;
      }
      const v = punjabiAccentedVelocity(i === 0 ? v0 + 0.14 : v0, st, ctx);
      const mx = punjabiMicroExpressive(bar, tag, v, t);
      notes.push(note(pFinal, mx.t, dur, clamp(mx.v, 0.22, 0.98)));
      noteIdx += 1;
      barNoteCount += 1;

      const nextSlot = slots[(i + 1) % slots.length];
      if (
        barNoteCount < maxPerBar &&
        nextSlot !== undefined &&
        i < stepsForNotes.length - 1 &&
        (bar + tag + i) % 2 === 0
      ) {
        const pass = Math.round((slot.interval + nextSlot.interval) / 2) + ((bar + i) % 2 === 0 ? 0 : 1);
        const st2 = Math.min(3.75, st + 0.22);
        const t2 = punjabiTimeInBar(barTime, st2, ctx, noteIdx, 'melody');
        const passMidi = clamp(chordRoot + 12 + pass, 66, 96);
        const vp = punjabiAccentedVelocity(0.38 * state.intensity, st2, ctx);
        const mx2 = punjabiMicroExpressive(bar, tag, vp, t2);
        notes.push(note(passMidi, mx2.t, 0.22 * stretch, clamp(mx2.v * 0.82, 0.18, 0.78)));
        noteIdx += 1;
        barNoteCount += 1;
      }
    }
    if (barNoteCount === 0) {
      const fallbackSlot = slots[0];
      if (fallbackSlot !== undefined) {
        const fallbackMidi = clamp(chordRoot + 12 + fallbackSlot.interval, 68, 98);
        const fallbackVelocity = lowParticipationBuild
          ? clamp(0.2 + state.intensity * 0.08, 0.14, 0.45)
          : clamp(0.24 + state.intensity * 0.1, 0.16, 0.5);
        notes.push(note(fallbackMidi, barTime, 0.35, fallbackVelocity));
      }
    }
  }
  return notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

/**
 * Default Punjabi lead: every onset sits on `grooveContext.baseSteps` (same band as dhol).
 */
function generatePunjabiCoordinatedPhraseLead(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackId: string = _genToken
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const tag = punjabiTrackDeterministicTag(trackId);
  const hook = ensurePunjabiHook(state, key, trackId);
  const slots = hook.slots;
  const leadOct = 5;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const songBar = punjabiSongBarIndex(section, bar);
    const contrastLayer = punjabiContrastMelodicLayer(songBar);

    let ctx = buildPunjabiGrooveContext(section.section, bar, section.barLength);
    ctx = punjabiMelodicPreDropContext(ctx);
    ctx = punjabiChorusDropImpactContext(ctx);
    ctx = punjabiHookCarrierChorusContext(ctx);
    if (contrastLayer) {
      ctx = {
        ...ctx,
        participation: ctx.participation * (contrastLayer === 'melody' ? 0.34 : 0.48),
        noteDensity: ctx.noteDensity * (contrastLayer === 'melody' ? 0.32 : 0.52)
      };
    }
    const lowParticipationBuild = ctx.participation < 0.06 && section.section === 'build';
    const barTime = section.barStart - 1 + bar;
    const sym = progression[bar % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const chord = parseChordSymbol(sym, key, leadOct);
    const chordRoot = clamp(chord[0] ?? getRootMidi(key.tonic, leadOct), 60, 84);
    const raw = ctx.baseSteps;
    let n = lowParticipationBuild
      ? 1
      : Math.min(
        5,
        Math.max(1, Math.ceil(Math.min(slots.length, raw.length) * ctx.participation * ctx.noteDensity * 0.88))
      );
    if (ctx.tier === 'intro') {
      n = Math.min(n, 3);
    }
    const barInTwo = bar % 2;
    const stretch = 1.22;
    for (let i = 0; i < n; i += 1) {
      const slot = slots[i % slots.length];
      if (slot === undefined) {
        break;
      }
      const baseSt = raw[Math.min(i, raw.length - 1)] ?? raw[0] ?? 0;
      const sync = barInTwo === 1 && i > 0 && (i + bar + tag) % 2 === 1;
      const st = baseSt + (sync ? 0.1 : 0);
      let midi = chordRoot + 12 + slot.interval;
      const t = punjabiTimeInBar(barTime, st, ctx, i, 'melody');
      const vm = sectionBarVelocityMultiplier(section, t, 'lead');
      let v0 = punjabiAccentedVelocity(0.52 + 0.18 * state.intensity, st, ctx) * vm;
      if (ctx.section === 'chorus') {
        v0 *= 1.86;
      }
      const mx = punjabiMicroExpressive(bar, tag, v0, t);
      const isPhraseEnd = i === n - 1 && barInTwo === 1;
      const dur = (isPhraseEnd ? 0.74 : i === 0 ? 0.64 : 0.4) * stretch;
      const pitch = isPhraseEnd ? clamp(midi + 4, 70, 100) : clamp(midi, 66, 98);
      notes.push(note(pitch, mx.t, dur, clamp(mx.v, 0.2, 0.99)));
    }
    if (n <= 0 || (lowParticipationBuild && n === 1 && raw.length === 0)) {
      const fallbackSlot = slots[0];
      if (fallbackSlot !== undefined) {
        const fallbackPitch = clamp(chordRoot + 12 + fallbackSlot.interval, 66, 98);
        notes.push(note(fallbackPitch, barTime, 0.32, clamp(0.24 + state.intensity * 0.1, 0.16, 0.52)));
      }
    }
  }
  return notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function applyPunjabiSecondaryThinning(melody: MidiNoteEvent[], isSecondary: boolean): MidiNoteEvent[] {
  if (!isSecondary) {
    return melody;
  }
  return melody
    .filter((_, index) => index % 3 === 0)
    .map((event) => ({ ...event, velocity: clamp(event.velocity * 0.6, 0.12, 0.72) }));
}

function generateFallbackNotes(
  track: Track,
  role: TrackRole,
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const resolvedRole = track.role ?? role;
  switch (resolvedRole) {
    case 'harmony':
    case 'texture':
      return generateFallbackHarmony(section, state, key, progression);
    case 'melody':
    case 'lead':
      return generateFallbackMelody(section, state, key, progression, track.type);
    case 'rhythm':
    case 'drums':
      return track.type === 'percussion'
        ? generateFallbackPercussion(section, state)
        : generateFallbackRhythm(section, state, track.type);
    case 'bass':
      return generateFallbackBass(section, state, key, progression);
    default:
      return generateFxNotes(section, state, key);
  }
}

/**
 * Single Punjabi entry point — no lofi/hiphop generators; all rule-based & groove-locked.
 */
function generatePunjabiTrack(
  track: Track,
  role: TrackRole,
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  isSecondary: boolean
): MidiNoteEvent[] {
  const lower = track.name.toLowerCase();
  const inst = (track.instrumentId ?? '').toLowerCase();
  let notes: MidiNoteEvent[];

  if (isPunjabiDholakTrackName(track.name, track.instrumentId)) {
    notes = generatePunjabiDholakSimulation(section, state);
  } else if (isPunjabiDholTrackName(track.name) || track.type === 'drums') {
    notes = generatePunjabiDholSimulation(section, state);
  } else if (lower.includes('tabla')) {
    notes = section.section === 'intro' ? [] : generatePunjabiTablaSimulation(section, state);
  } else if (role === 'rhythm' && track.type === 'percussion') {
    notes = generatePunjabiDholakSimulation(section, state);
  } else if (lower.includes('harmonium') || inst.includes('harmonium') || inst.includes('reed_harmonium')) {
    notes = generatePunjabiHarmoniumNotes(section, state, key, progression);
  } else if (lower.includes('tumbi') || inst.includes('tumbi') || inst.includes('pluck_tumbi')) {
    notes = applyPunjabiSecondaryThinning(
      generatePunjabiTumbiSimulation(section, state, key, progression, track.id),
      isSecondary
    );
  } else if (lower.includes('algoza') || inst.includes('algoza') || inst.includes('wind_algoza')) {
    notes = applyPunjabiSecondaryThinning(
      generatePunjabiAlgozaMelody(section, state, key, progression, track.id),
      isSecondary
    );
  } else if (role === 'bass' || track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
    notes = generatePunjabiBassNotes(section, state, key, progression, track.id);
  } else if (role === 'melody' || getGeneratorRole(track.type) === 'melody') {
    notes = applyPunjabiSecondaryThinning(
      generatePunjabiCoordinatedPhraseLead(section, state, key, progression, track.id),
      isSecondary
    );
  } else if (role === 'harmony' || role === 'texture') {
    notes = generateChordNotes(section, state, key, progression, track.type)
      .filter((_, index) => index % 2 === 0)
      .map((ev) => ({
        ...ev,
        duration: Math.max(1.8, ev.duration),
        velocity: clamp(ev.velocity * 0.55, 0.1, 0.56)
      }));
  } else {
    notes = generateFxNotes(section, state, key);
  }

  if (notes.length === 0) {
    console.warn('[EMPTY TRACK FIX]', track.name, section.section);
    notes = generateFallbackNotes(track, role, section, state, key, progression);
  }
  return notes;
}

function generateGuitarNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const strumSpan = section.section === 'chorus' ? 1 : 2;
  const pickingEnabled = state.noteDensity > 0.52;

  // Add guitar style variations
  const guitarStyle = pickVariation(
    ['strum', 'fingerpick', 'arpeggio', 'muted-strum'] as const,
    _genToken,
    `guitar-style:${section.section}`
  );
  const strumVelocity = deterministicRange(`${_genToken}:strum-vel:${section.section}`, 0.42, 0.58);
  const strumSpread = deterministicRange(`${_genToken}:strum-spread:${section.section}`, 0.015, 0.035);

  for (let bar = 0; bar < section.barLength; bar += strumSpan) {
    const phraseLength = Math.min(strumSpan, section.barLength - bar);
    const symbol = progression[Math.floor(bar / 2) % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, 3),
      clamp(state.intensity + 0.04, 0.1, 1),
      `guitar:${section.section}:${bar}`,
      state.harmonicStyle
    ).slice(-4);
    const time = section.barStart - 1 + bar;

    if (guitarStyle === 'muted-strum') {
      // Muted chord hits
      voiced.forEach((midi, index) => {
        notes.push(note(midi, time + index * 0.03, 0.08, clamp(strumVelocity * 0.6, 0.18, 0.5)));
      });
    } else if (guitarStyle === 'arpeggio') {
      // Fingerpicking arpeggio
      const arpPattern = [0, 0.15, 0.3, 0.45, 0.6, 0.75];
      
      for (let i = 0; i < Math.min(voiced.length, 6); i++) {
        const noteIdx = i % voiced.length;
        const patternTime = arpPattern[i] ?? (i * 0.15);
        if (noteIdx < voiced.length) {
          const velocity = clamp(strumVelocity * (1 - noteIdx * 0.08), 0.22, 0.72);
          notes.push(note(voiced[voiced.length - 1 - noteIdx] ?? 60, time + patternTime, Math.max(0.2, phraseLength - 0.15), velocity));
        }
      }
    } else {
      // Strum pattern
      voiced.forEach((midi, index) => {
        const spread = guitarStyle === 'strum' ? index * strumSpread : index * 0.02;
        const rawTime = time + spread;
        const timedNote = humanizeTiming(rawTime, index, 'guitar', _genToken, 0.06);
        notes.push(note(midi, timedNote, Math.max(0.24, phraseLength - 0.12), clamp(strumVelocity - index * 0.04 + state.intensity * 0.1, 0.24, 0.78)));
      });
    }

    // Add pick harmonics in higher density sections
    if (pickingEnabled && (section.section === 'chorus' || state.noteDensity > 0.72)) {
      const pickNotes = voiced.slice(-2);
      pickNotes.forEach((midi, index) => {
        const pickTime = humanizeTiming(time + 0.5 + index * 0.2, bar * 10 + index, 'guitar', _genToken, 0.04);
        notes.push(note(midi + 12, pickTime, 0.16, clamp(0.34 + state.noteDensity * 0.16, 0.2, 0.72)));
      });
    }

    // Randomly add a bass note one octave below for fullness
    if (deterministicUnit(`${_genToken}:guitar-bass:${section.section}:${bar}`) > 0.65 && voiced.length > 0) {
      const bassTime = humanizeTiming(time, bar, 'guitar', _genToken, 0.05);
      notes.push(note((voiced[0] ?? 60) - 12, bassTime, phraseLength, clamp(strumVelocity * 0.7, 0.2, 0.6)));
    }
  }

  return notes;
}

function generateTextureNotes(
  track: Track,
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.texture ?? [0.4, 0.34, 0.3, 0.26];
  const padStyle = state.recipe.padStyle?.toLowerCase() ?? '';
  const octave = track.type === 'strings' ? 5 : 4;
  const isPadFamily = track.type === 'pads' || track.type === 'synth';
  const phraseSpan = track.type === 'strings' || isPadFamily || section.section === 'intro' || section.section === 'outro' ? 2 : 1;

  // Check if this is a texture track - TEXTURE RULE: Always sustained chords, never melodic patterns
  const role = getTrackRole(track.type);
  const isTexture = role === 'texture';

  // Add texture style variations - TEXTURE RULE: Only 'block' or 'swells' allowed
  const textureStyle = isTexture
    ? 'block'  // Texture tracks always use block chords
    : pickVariation(
        ['block', 'swells'] as const,  // Melody/harmony tracks can use block or swells
        _genToken,
        `texture-style:${track.type}:${section.section}`
      );
  const swellIntensity = deterministicRange(`${_genToken}:swell:${track.type}:${section.section}`, 0.3, 0.6);

  for (let bar = 0; bar < section.barLength; bar += phraseSpan) {
    const phraseLength = Math.min(phraseSpan, section.barLength - bar);
    const chord = parseChordSymbol(progression[Math.floor(bar / 2) % progression.length] ?? progression[0] ?? `${key.tonic}m7`, key, octave);
    const voiced = voiceChord(chord, clamp(state.intensity + 0.08, 0.1, 1), `${track.type}:${section.section}:${bar}:texture`, state.harmonicStyle);
    const time = section.barStart - 1 + bar;
    
    // TEXTURE RULE: Long sustain across bars, not short melodic notes
    const duration = (isTexture || isPadFamily)
      ? Math.max(2, section.barLength - bar)  // Texture: long sustain across section
      : (padStyle.includes('slow attack') ? Math.max(1.6, phraseLength + 0.45) : Math.max(1.2, phraseLength + 0.18));
    
    let textureNotes = track.type === 'strings' ? voiced.slice(-4) : voiced.slice(1, 4);

    // Randomly drop texture notes for variety - DISABLED for texture tracks
    if (!isTexture && !isPadFamily && deterministicUnit(`${_genToken}:tex-drop:${track.type}:${section.section}:${bar}`) > 0.4) {
      textureNotes = textureNotes.slice(0, -1);
    }

    // TEXTURE RULE: Only 'block' or 'swells' allowed - never tremolo or staccato
    if (isTexture) {
      // Texture tracks: always block chords with long sustain
      textureNotes.forEach((midi, index) => {
        notes.push(note(
          isPadFamily ? midi + 12 : midi,
          time,
          duration,
          clamp((velocities[index] ?? velocities[velocities.length - 1] ?? 0.26) * 0.8, 0.12, 0.72)
        ));
      });
    } else if (textureStyle === 'swells') {
      // Volume swells - notes spread over time (for non-texture tracks)
      const swellDuration = duration * swellIntensity;
      textureNotes.forEach((midi, index) => {
        const swellDelay = index * 0.08;
        notes.push(note(
          isPadFamily ? midi + 12 : midi,
          time + swellDelay,
          swellDuration - swellDelay,
          clamp((velocities[index] ?? velocities[velocities.length - 1] ?? 0.26) * 0.7, 0.12, 0.72)
        ));
      });
    } else {
      // Block chords (default for non-texture)
      textureNotes.forEach((midi, index) => {
        notes.push(note(
          isPadFamily ? midi + 12 : midi,
          time,
          duration,
          clamp((velocities[index] ?? velocities[velocities.length - 1] ?? 0.26) * (track.type === 'strings' ? 1.08 : 1), 0.18, 0.88)
        ));
      });
    }

    if (track.type === 'strings' && section.section === 'chorus' && !isPadFamily) {
      voiced.slice(-2).forEach((midi, index) => {
        notes.push(note(midi + 12, time + Math.max(0.25, phraseLength - 0.4), 0.28, clamp((velocities[index] ?? 0.32) + 0.08, 0.2, 0.82)));
      });
    }

    // Add octave doubling for richness
    if (!isPadFamily && deterministicUnit(`${_genToken}:tex-octave:${track.type}:${section.section}:${bar}`) > 0.55) {
      textureNotes.slice(0, 2).forEach((midi, index) => {
        notes.push(note(
          midi + 12,
          time + index * 0.05,
          duration,
          clamp((velocities[index] ?? 0.3) * 0.5, 0.12, 0.6)
        ));
      });
    }
  }

  return notes;
}

function generateAmbientNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];

  // Add ambient style variations
  const ambientStyle = pickVariation(
    ['pad', 'drone', 'bell', 'wind'] as const,
    _genToken,
    `ambient-style:${section.section}`
  );
  const ambientDensity = deterministicRange(`${_genToken}:ambient-density:${section.section}`, 0.3, 0.7);

  for (let bar = 0; bar < section.barLength; bar += 2) {
    const phraseLength = Math.min(2, section.barLength - bar);
    const symbol = progression[Math.floor(bar / 2) % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, 4),
      clamp(state.intensity, 0.1, 0.84),
      `ambient:${section.section}:${bar}`,
      state.harmonicStyle
    );
    const time = section.barStart - 1 + bar;

    if (ambientStyle === 'bell') {
      // Bell-like pattern with decay
      [voiced[0], voiced[2], voiced[voiced.length - 1]].filter((midi): midi is number => typeof midi === 'number').forEach((midi, index) => {
        const bellTime = time + (index === 2 ? 0.25 : index * 0.15);
        notes.push(note(midi + (index === 2 ? 12 : 0), bellTime, Math.max(0.5, phraseLength * 0.7), clamp(0.28 + state.noteDensity * 0.12, 0.18, 0.52)));
      });
    } else if (ambientStyle === 'wind') {
      // Wind-like random high notes
      if (deterministicUnit(`${_genToken}:wind:${section.section}:${bar}`) > ambientDensity && voiced[0] !== undefined) {
        const windMidi = (voiced[0] ?? 60) + 24 + Math.floor(deterministicUnit(`${_genToken}:wind-note:${section.section}:${bar}`) * 12);
        notes.push(note(clamp(windMidi, 72, 96), time, Math.max(1.0, phraseLength), clamp(0.12 + state.noteDensity * 0.06, 0.08, 0.28)));
      }
      // Basic pad underneath
      [voiced[0], voiced[voiced.length - 1]].filter((midi): midi is number => typeof midi === 'number').forEach((midi) => {
        notes.push(note(midi, time, Math.max(1.6, phraseLength + 0.6), clamp(0.18 + state.noteDensity * 0.08, 0.12, 0.38)));
      });
    } else if (ambientStyle === 'drone') {
      // Sustained drone with slight pitch movement
      [voiced[0]].filter((midi): midi is number => typeof midi === 'number').forEach((midi) => {
        notes.push(note(midi, time, Math.max(1.8, phraseLength + 0.8), clamp(0.22 + state.noteDensity * 0.1, 0.14, 0.44)));
        // Add subtle octave above
        notes.push(note(midi + 12, time + 0.3, Math.max(1.4, phraseLength + 0.4), clamp(0.14 + state.noteDensity * 0.06, 0.1, 0.32)));
      });
    } else {
      // Default pad style
      [voiced[0], voiced[2], voiced[voiced.length - 1]].filter((midi): midi is number => typeof midi === 'number').forEach((midi, index) => {
        notes.push(note(midi + (index === 2 ? 12 : 0), time, Math.max(1.6, phraseLength + 0.6), clamp(0.2 + state.noteDensity * 0.08 - index * 0.02, 0.16, 0.42)));
      });
    }
  }

  return notes;
}

function generateFxNotes(section: ArrangementSectionConfig, state: TrackGenerationState, key: ReturnType<typeof parseKey>): MidiNoteEvent[] {
  const root = getRootMidi(key.tonic, 5);
  const startVelocity = clamp(0.24 + state.intensity * 0.12, 0.18, 0.52);
  const endVelocity = clamp(0.2 + state.noteDensity * 0.1, 0.16, 0.44);
  const notes = [
    note(root + 7, section.barStart - 1, 0.6, startVelocity),
    note(root + 12, section.barStart - 1 + Math.max(0.5, section.barLength - 0.5), 0.45, endVelocity)
  ];

  if (section.section === 'chorus' || section.section === 'bridge') {
    notes.push(note(root + 19, section.barStart - 1 + Math.max(0.25, section.barLength / 2), 0.35, clamp(startVelocity - 0.04, 0.16, 0.48)));
  }

  return notes;
}

// ============================================================================
// FALLBACK GENERATORS
// These ensure every track produces notes when the primary generator fails
// ============================================================================

function generateFallbackMelody(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  instrumentType: TrackType
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  
  const octave = instrumentType === 'violin' ? 4 
    : instrumentType === 'cello' ? 3
    : 5;
  
  const motif = [0, 2, 4, 7];
  
  for (let bar = 0; bar < section.barLength; bar += 2) {
    const symbol = progression[Math.floor(bar / 2) % progression.length] ?? `${key.tonic}m`;
    const chord = parseChordSymbol(symbol, key, octave);
    const root = chord[0] ?? getRootMidi(key.tonic, octave);
    
    motif.forEach((interval, i) => {
      const pitch = (root ?? 60) + interval;
      notes.push(note(
        pitch,
        section.barStart - 1 + bar + i * 0.5,
        0.4,
        clamp(0.55 + state.intensity * 0.2, 0.4, 0.85)
      ));
    });
  }
  
  console.log(`[FallbackMelody] Generated ${notes.length} notes for ${instrumentType}`);
  return notes;
}

function generateFallbackAmbient(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const root = getRootMidi(key.tonic, 4);
  
  notes.push(note(root, section.barStart - 1, section.barLength, clamp(0.3 + state.noteDensity * 0.1, 0.2, 0.5)));
  notes.push(note(root + 7, section.barStart - 1, section.barLength, clamp(0.2 + state.noteDensity * 0.08, 0.12, 0.35)));
  
  if (state.intensity > 0.5) {
    notes.push(note(root + 12, section.barStart, section.barLength - 0.25, clamp(0.15 + state.noteDensity * 0.05, 0.1, 0.25)));
  }
  
  console.log(`[FallbackAmbient] Generated ${notes.length} notes`);
  return notes;
}

function generateFallbackHarmony(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 4;
  
  for (let bar = 0; bar < section.barLength; bar += 2) {
    const symbol = progression[Math.floor(bar / 2) % progression.length] ?? `${key.tonic}m`;
    const chord = parseChordSymbol(symbol, key, octave);
    const time = section.barStart - 1 + bar;
    
    chord.forEach((pitch) => {
      if (pitch !== undefined) {
        notes.push(note(pitch, time, 1.8, clamp(0.5 + state.intensity * 0.15, 0.4, 0.75)));
      }
    });
  }
  
  console.log(`[FallbackHarmony] Generated ${notes.length} notes`);
  return notes;
}

function generateFallbackRhythm(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  instrumentType: TrackType
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  
  const pitch = instrumentType === 'kick' ? 36 
    : instrumentType === 'snare' ? 38 
    : instrumentType === 'hihat' ? 42 
    : 38;
  
  for (let bar = 0; bar < section.barLength; bar++) {
    for (let beat = 0; beat < 4; beat++) {
      const time = section.barStart - 1 + bar + beat;
      const velocity = beat === 0 || beat === 2 
        ? clamp(0.7 + state.intensity * 0.2, 0.5, 0.95)
        : clamp(0.5 + state.intensity * 0.15, 0.3, 0.7);
      
      notes.push(note(pitch, time, 0.08, velocity));
    }
  }
  
  console.log(`[FallbackRhythm] Generated ${notes.length} notes for ${instrumentType}`);
  return notes;
}

function generateFallbackBass(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 1;
  
  for (let bar = 0; bar < section.barLength; bar++) {
    const symbol = progression[bar % progression.length] ?? progression[0] ?? `${key.tonic}m`;
    const chord = parseChordSymbol(symbol, key, octave);
    const root = chord[0] ?? getRootMidi(key.tonic, octave);
    const time = section.barStart - 1 + bar;
    
    notes.push(note(root, time, 0.5, clamp(0.7 + state.intensity * 0.15, 0.55, 0.95)));
    notes.push(note(root + 12, time + 0.5, 0.4, clamp(0.4 + state.intensity * 0.1, 0.3, 0.6)));
  }
  
  console.log(`[FallbackBass] Generated ${notes.length} notes`);
  return notes;
}

function generateFallbackPercussion(
  section: ArrangementSectionConfig,
  state: TrackGenerationState
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  
  const pitches = [38, 45, 50, 55];
  
  for (let bar = 0; bar < section.barLength; bar++) {
    for (let beat = 0; beat < 4; beat++) {
      const time = section.barStart - 1 + bar + beat;
      const pitch = pitches[Math.floor(beat * pitches.length / 4) % pitches.length];
      const velocity = beat === 0 || beat === 2 
        ? clamp(0.6 + state.drumComplexity * 0.2, 0.4, 0.85)
        : clamp(0.4 + state.drumComplexity * 0.15, 0.25, 0.65);
      
      notes.push(note(pitch ?? 38, time, 0.06, velocity));
    }
  }
  
  console.log(`[FallbackPercussion] Generated ${notes.length} notes`);
  return notes;
}

function humanizeClipNotes(track: Track, section: ArrangementSectionConfig, state: TrackGenerationState, notes: MidiNoteEvent[]): MidiNoteEvent[] {
  const bpm = state.bpm ?? 120;
  const styleOrTemplate = (track.midiData?.template ?? state.style) as string;
  const seed = `${track.id}:${section.section}:${section.barStart}`;

  const grooveTemplate: GrooveTemplate =
    styleOrTemplate === 'lofi'
      ? 'lofi'
      : styleOrTemplate === 'hiphop'
        ? 'trap'
        : styleOrTemplate === 'punjabi'
          ? 'punjabi'
          : 'none';

  return humanizeMidi(notes, {
    trackType: track.type,
    bpm,
    seed,
    grooveTemplate
  });
}

function clipPatternName(track: Track, section: ArrangementSectionConfig, state: TrackGenerationState, profile?: ArrangementProfile): string {
  if (track.type === 'drums') {
    const pattern = state.recipe.drumPattern ?? {};
    return `ai-${section.section}-drums-k${pattern.kick?.length ?? 0}-s${pattern.snare?.length ?? 0}-h${pattern.hat?.length ?? 0}-i${Math.round(state.intensity * 100)}`;
  }

  if (track.type === 'piano') {
    const progression = state.recipe.progression ?? [];
    const instrumentation = profile?.instrumentation.join('-') ?? 'arranged';
    return `ai-${section.section}-${state.harmonicStyle}-${progression[Math.floor((section.barStart - 1) / 2) % Math.max(progression.length, 1)] ?? 'chords'}-${instrumentation}`;
  }

  return `ai-${section.section}-${track.type}`;
}

function isSyntheticEmptyClip(clip: MidiClip): boolean {
  return clip.notes.length === 0 && clip.pattern.startsWith('empty-');
}

function buildSectionClip(
  track: Track,
  section: ArrangementSectionConfig,
  baseState: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  plan: ArrangementPlan,
  tracker?: TrackRoleTracker
): MidiClip | null {
  const profile = arrangementProfile(plan, section.section);
  const realismSeed = `${_genToken}:${track.id}:${section.section}:${section.barStart}`;

  if (!trackIsActive(track, profile)) {
    return null;
  }

  if (!shouldTrackPlay(track.type, section.section, realismSeed)) {
    return null;
  }

  const role = getTrackRole(track.type);
  const rules = getSectionRoleRules(section.section);
  const rule = rules[role];

  if (!rule.allowed) {
    console.log(`[buildSectionClip] ${track.name}: role "${role}" not allowed in ${section.section} - silencing`);
    return null;
  }

  const isPrimary = tracker ? isTrackPrimaryForRole(track.type, tracker) : true;
  const isSecondary = tracker ? isTrackSecondaryForRole(track.type, tracker) : false;

  if (role === 'texture' && rule.minTracks && tracker && !tracker.hasMelodyTrack) {
    console.log(`[buildSectionClip] ${track.name}: texture skipped (no melody track in section)`);
    return null;
  }

  const state = sectionState(baseState, section.section, profile);
  const pattern = clipPatternName(track, section, state, profile);
  let rawNotes: MidiNoteEvent[];
  const isPunjabi = state.genreProfile.drumPattern === 'punjabi';

  if (isPunjabi) {
    rawNotes = generatePunjabiTrack(track, role, section, state, key, progression, isSecondary);
  } else if (track.type === 'drums') {
    const minimalMode = role === 'rhythm' && rule?.minimalMode;
    rawNotes = generateDrumNotes(section, state, minimalMode);
  } else if (track.type === 'kick') {
    rawNotes = generateKickNotes(section, state);
  } else if (track.type === 'snare') {
    rawNotes = generateSnareNotes(section, state);
  } else if (track.type === 'hihat') {
    rawNotes = generateHihatNotes(section, state);
  } else if (track.type === 'percussion') {
    const lowerTrackName = track.name.toLowerCase();
    if (lowerTrackName.includes('tabla') || state.genreProfile.drumPattern === 'bollywood') {
      rawNotes = generateTablaNotes(section, state);
    } else if (lowerTrackName.includes('dhol') || lowerTrackName.includes('dholak') || state.genreProfile.drumPattern === 'punjabi') {
      rawNotes = generateDholakNotes(section, state);
    } else {
      rawNotes = generatePercussionNotes(section, state);
    }
  } else if (track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
    rawNotes = generateBassNotes(section, state, key, progression);
  } else if (track.type === 'piano' || track.type === 'electric_piano' || track.type === 'organ') {
    if (isSecondary) {
      console.log(`[buildSectionClip] ${track.name}: secondary harmony - using simplified sustained chords`);
      rawNotes = generateSimplifiedChordNotes(section, state, key, progression);
    } else {
      rawNotes = generateChordNotes(section, state, key, progression, track.type);
    }
  } else if (track.type === 'guitar' || track.type === 'acoustic_guitar' || track.type === 'electric_guitar') {
    rawNotes = generateGuitarNotes(section, state, key, progression);
  } else if (track.type === 'lead' || track.type === 'synth_lead' || track.type === 'pluck' || track.type === 'vocals' || track.type === 'violin' || track.type === 'cello') {
    rawNotes = generatePhraseMelodyNotes(section, state, key, progression);
    if (isSecondary) {
      rawNotes = rawNotes
        .filter((_, index) => index % 3 === 0)
        .map((event) => ({ ...event, velocity: clamp(event.velocity * 0.55, 0.12, 0.72) }));
    }
  } else if (track.type === 'strings' || track.type === 'pads' || track.type === 'choir_pad' || track.type === 'synth') {
    rawNotes = generateTextureNotes(track, section, state, key, progression);
  } else if (track.type === 'ambient' || track.type === 'ambient_pad') {
    // Use ambient generator for ambient and ambient_pad tracks
    rawNotes = generateAmbientNotes(section, state, key, progression);
  } else {
    rawNotes = generateFxNotes(section, state, key);
  }
  
  // SAFETY FALLBACK: If track is active but generated 0 notes, use fallback generator
  if (rawNotes.length === 0 && isPunjabi) {
    const r = getTrackRole(track.type);
    if (r === 'bass') {
      console.warn(`[MidiGenerator] Punjabi fallback: bass for "${track.name}"`);
      rawNotes = generatePunjabiBassNotes(section, state, key, progression, track.id);
    } else if (r === 'rhythm') {
      console.warn(`[MidiGenerator] Punjabi fallback: dholak layer for "${track.name}"`);
      rawNotes = generatePunjabiDholakSimulation(section, state);
    } else if (r === 'melody') {
      console.warn(`[MidiGenerator] Punjabi fallback: coordinated lead for "${track.name}"`);
      rawNotes = generatePunjabiCoordinatedPhraseLead(section, state, key, progression, track.id);
    } else if (r === 'harmony' && section.section !== 'intro') {
      rawNotes = generateChordNotes(section, state, key, progression, track.type)
        .filter((_, index) => index % 2 === 0)
        .map((event) => ({
          ...event,
          duration: Math.max(1.5, event.duration),
          velocity: clamp(event.velocity * 0.5, 0.1, 0.55)
        }));
    }
  }
  if (rawNotes.length === 0) {
    const role = getGeneratorRole(track.type);
    
    if (role === 'melody') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using melody fallback`);
      rawNotes = generateFallbackMelody(section, state, key, progression, track.type);
    } else if (role === 'ambient') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using ambient fallback`);
      rawNotes = generateFallbackAmbient(section, state, key, progression);
    } else if (role === 'harmony') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using harmony fallback`);
      rawNotes = generateFallbackHarmony(section, state, key, progression);
    } else if (role === 'bass') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using bass fallback`);
      rawNotes = generateFallbackBass(section, state, key, progression);
    } else if (role === 'percussion') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using percussion fallback`);
      rawNotes = generateFallbackPercussion(section, state);
    } else if (role === 'drum') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using rhythm fallback`);
      rawNotes = generateFallbackRhythm(section, state, track.type);
    } else {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using FX fallback`);
      rawNotes = generateFxNotes(section, state, key);
    }
  }

  const loopBars = getLoopLength(`${realismSeed}:loop`);
  const loopedNotes = buildLoopedSectionNotes(rawNotes, section, loopBars);
  const droppedNotes = applyDropouts(loopedNotes, section.section, `${realismSeed}:dropout`);
  const notes = humanizeClipNotes(track, section, state, droppedNotes);

  console.log(`[MidiGenerator] Generated ${notes.length} notes for "${track.name}" (${track.type}) in ${section.section}`);
  console.log('[TRACK NOTES]', {
    track: track.name,
    section: section.section,
    notes: notes.length
  });

  if (isPunjabi) {
    const clip = createPunjabiSectionClip(track, section, notes, pattern);
    const existingClips = track.midiData?.clips ?? [];
    track.midiData = {
      ...(track.midiData ?? {}),
      clips: [...existingClips, clip]
    };
    track.clips = track.midiData.clips;
    return clip;
  }

  const normalizedNotes = notes.map(normalizeGeneratedNoteForClip);
  return syncClipFields({
    ...createClip(section, pattern, normalizedNotes),
    trackId: track.id
  });
}

function generateClipsForSection(
  track: Track,
  section: ArrangementSectionConfig,
  baseState: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  plan: ArrangementPlan,
  tracker: TrackRoleTracker | undefined
): MidiClip[] {
  const sectionSeed = `${_genToken}:${track.id}:${section.section}:${section.barStart}`;
  const sectionProfile = arrangementProfile(plan, section.section);

  if (!trackIsActive(track, sectionProfile)) {
    return [];
  }
  if (!shouldTrackPlay(track.type, section.section, sectionSeed)) {
    return [];
  }

  const clips: MidiClip[] = [];
  const sectionStart = section.barStart;
  const sectionEndExclusive = section.barStart + section.barLength;
  let currentBar = sectionStart;

  while (currentBar < sectionEndExclusive) {
    const loopBars = Math.min(
      sectionEndExclusive - currentBar,
      Math.max(1, getLoopLength(`${sectionSeed}:loop:${currentBar}`))
    );
    const shouldPlace =
      deterministicRange(`${sectionSeed}:place:${currentBar}`, 0, 1) > 0.35;

    if (shouldPlace) {
      const fragment: ArrangementSectionConfig = {
        ...section,
        id: `${section.id}:clip:${currentBar}`,
        barStart: currentBar,
        barLength: loopBars
      };
      const clip = buildSectionClip(track, fragment, baseState, key, progression, plan, tracker);
      if (clip && clip.notes.length > 0) {
        clips.push(clip);
      }
    }

    currentBar += loopBars;
  }

  return clips;
}

function createPatchToken(track: Track, section: PatchSectionConfig, operation: string): string {
  return `patch:${track.id}:${section.id}:${section.section}:${operation}`;
}

function generatePatchNotesForTrack(
  track: Track,
  section: PatchSectionConfig,
  changes: Record<string, unknown>
): MidiNoteEvent[] {
  const previousToken = _genToken;
  const previousGlobalMotif = _globalMotif;
  const previousEnergy = [..._energyCurve];
  const previousMelodySeed = _melodySeed;

  try {
    _genToken = createPatchToken(track, section, String(changes.operation ?? changes.trackType ?? track.type));
    _melodySeed = randomMelodySeed();
    _globalMotif = generateGlobalMotif(_genToken);
    _energyCurve = pickEnergyCurve(_genToken);

    const key = parseKey(typeof changes.key === 'string' ? changes.key : 'A Minor');
    const baseState = patchGenerationState(track, changes);
    const state = sectionState(baseState, section.section);
    const progression =
      normalizeStringArray(changes.progression)
      ?? normalizeStringArray(changes.chordProgression)
      ?? track.midiData?.chordProgression
      ?? [];

    const isPatchPunjabi = state.genreProfile.drumPattern === 'punjabi';
    const patchRole = getTrackRole(track.type);
    const rawNotes = isPatchPunjabi
      ? generatePunjabiTrack(
          track,
          patchRole,
          section,
          state,
          key,
          progression,
          Boolean(track.isSecondaryMelody)
        )
      : track.type === 'drums'
        ? generateDrumNotes(section, state)
        : track.type === 'kick'
          ? generateKickNotes(section, state)
          : track.type === 'snare'
            ? generateSnareNotes(section, state)
            : track.type === 'hihat'
              ? generateHihatNotes(section, state)
              : track.type === 'percussion'
                ? generatePercussionNotes(section, state)
                : getTrackRole(track.type) === 'bass'
                  ? generateBassNotes(section, state, key, progression)
                  : getTrackRole(track.type) === 'lead' && track.isPrimaryMelody
                    ? section.section === 'chorus'
                      ? generateHookNotes(section, state, key, progression)
                      : generateLeadNotes(section, state, key, progression)
                    : track.isSecondaryMelody
                      ? generateResponseNotes(section, state, key, progression)
                      : getTrackRole(track.type) === 'texture'
                      ? generateTextureNotes(track, section, state, key, progression)
                      : getTrackRole(track.type) === 'harmony'
                        ? generateChordNotes(section, state, key, progression, track.type)
                        : track.type === 'guitar' || track.type === 'acoustic_guitar' || track.type === 'electric_guitar'
                          ? generateGuitarNotes(section, state, key, progression)
                          : track.type === 'ambient' || track.type === 'ambient_pad'
                            ? generateAmbientNotes(section, state, key, progression)
                            : generateFxNotes(section, state, key);

    // SAFETY FALLBACK: If track generated 0 notes, use fallback generator
    let finalNotes = rawNotes;
    if (rawNotes.length === 0 && isPatchPunjabi) {
      if (patchRole === 'bass') {
        finalNotes = generatePunjabiBassNotes(section, state, key, progression, track.id);
      } else if (patchRole === 'rhythm') {
        finalNotes = generatePunjabiDholakSimulation(section, state);
      } else if (patchRole === 'melody') {
        finalNotes = generatePunjabiCoordinatedPhraseLead(section, state, key, progression, track.id);
      } else if (patchRole === 'harmony' && section.section !== 'intro') {
        finalNotes = generateChordNotes(section, state, key, progression, track.type);
      }
    }
    if (finalNotes.length === 0) {
      const role = getGeneratorRole(track.type);
      
      if (role === 'melody') {
        finalNotes = generateFallbackMelody(section, state, key, progression, track.type);
      } else if (role === 'ambient') {
        finalNotes = generateFallbackAmbient(section, state, key, progression);
      } else if (role === 'harmony') {
        finalNotes = generateFallbackHarmony(section, state, key, progression);
      } else if (role === 'bass') {
        finalNotes = generateFallbackBass(section, state, key, progression);
      } else if (role === 'percussion') {
        finalNotes = generateFallbackPercussion(section, state);
      } else if (role === 'drum') {
        finalNotes = generateFallbackRhythm(section, state, track.type);
      } else {
        finalNotes = generateFxNotes(section, state, key);
      }
    }

    const finalNotesAfterHumanize = humanizeClipNotes(track, section, state, finalNotes);

    console.log(`[MidiGenerator:Patch] Generated ${finalNotesAfterHumanize.length} notes for "${track.name}" (${track.type}) in ${section.section}`);

    return finalNotesAfterHumanize;
  } finally {
    _genToken = previousToken;
    _globalMotif = previousGlobalMotif;
    _energyCurve = previousEnergy;
    _melodySeed = previousMelodySeed;
  }
}

function noteExists(notes: MidiNoteEvent[], candidate: MidiNoteEvent): boolean {
  return notes.some((note) =>
    note.midi === candidate.midi &&
    Math.abs(note.time - candidate.time) < 0.001 &&
    Math.abs(note.duration - candidate.duration) < 0.001
  );
}

function noteInPatchRange(note: MidiNoteEvent, range: MidiPatchRange | undefined, bounds: MidiPatchBounds): boolean {
  if (!range) {
    return true;
  }

  const startBar = range.startBar ?? bounds.startBar;
  const endBar =
    range.endBar
    ?? (range.lengthBars !== undefined
      ? startBar + range.lengthBars
      : bounds.startBar + bounds.lengthBars);
  const startTime = startBar - 1;
  const endTime = endBar - 1;

  if (note.time < startTime || note.time >= endTime) {
    return false;
  }

  if (range.midi?.length) {
    return range.midi.includes(note.midi);
  }

  return true;
}

function sortPatchedNotes(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  return [...notes].sort((left, right) => left.time - right.time || left.midi - right.midi || left.velocity - right.velocity);
}

function applyMidiPatchDetailed(
  existingNotes: MidiNoteEvent[],
  patch: MidiPatchOperation[],
  bounds: MidiPatchBounds
): { notes: MidiNoteEvent[]; stats: MidiPatchApplicationStats } {
  let notes = [...existingNotes];
  let notesAdded = 0;
  let notesRemoved = 0;
  let velocityChanges = 0;

  for (const operation of patch) {
    switch (operation.type) {
      case 'remove_notes':
      case 'mute_range': {
        const before = notes.length;
        notes = notes.filter((note) => !noteInPatchRange(note, operation.range, bounds));
        notesRemoved += before - notes.length;
        break;
      }
      case 'change_velocity': {
        notes = notes.map((note) => {
          if (!noteInPatchRange(note, operation.range, bounds)) {
            return note;
          }

          velocityChanges += 1;
          return {
            ...note,
            velocity: clamp(note.velocity + operation.delta, 0.12, 1)
          };
        });
        break;
      }
      case 'change_density': {
        const percent = normalizePatchPercent(operation.percent);
        if (Math.abs(percent) < 0.001) {
          break;
        }

        const rangedNotes = sortPatchedNotes(notes.filter((note) => noteInPatchRange(note, operation.range, bounds)));

        if (rangedNotes.length === 0) {
          break;
        }

        if (percent < 0) {
          const removalCount = Math.min(rangedNotes.length, Math.max(1, Math.round(rangedNotes.length * Math.abs(percent))));
          const keysToRemove = new Set(
            rangedNotes
              .filter((_, index) => index % Math.max(1, Math.floor(rangedNotes.length / removalCount)) === 0)
              .slice(0, removalCount)
              .map((note) => note.id)
          );
          const before = notes.length;
          notes = notes.filter((note) => !keysToRemove.has(note.id));
          notesRemoved += before - notes.length;
          break;
        }

        const addCount = Math.max(1, Math.round(rangedNotes.length * percent));
        const additions: MidiNoteEvent[] = [];

        for (let index = 0; index < addCount; index += 1) {
          const source = rangedNotes[index % rangedNotes.length];
          if (!source) {
            continue;
          }

          const offset = index % 2 === 0 ? 0.25 : 0.5;
          const candidate: MidiNoteEvent = {
            ...source,
            id: crypto.randomUUID(),
            time: Number((source.time + offset).toFixed(3)),
            duration: clamp(source.duration * 0.75, 0.05, source.duration),
            velocity: clamp(source.velocity * 0.92, 0.12, 1)
          };

          if (!noteInPatchRange(candidate, operation.range, bounds) || noteExists(notes, candidate) || noteExists(additions, candidate)) {
            continue;
          }

          additions.push(candidate);
        }

        notesAdded += additions.length;
        notes = [...notes, ...additions];
        break;
      }
      case 'add_notes': {
        const additions = operation.notes
          .map((note) => ({
            ...note,
            id: note.id || crypto.randomUUID(),
            velocity: clamp(note.velocity, 0.12, 1)
          }))
          .filter((note) => !noteExists(notes, note));
        notesAdded += additions.length;
        notes = [...notes, ...additions];
        break;
      }
    }
  }

  return {
    notes: sortPatchedNotes(notes),
    stats: {
      notesAdded,
      notesRemoved,
      velocityChanges
    }
  };
}

export function applyMidiPatch(existingNotes: MidiNoteEvent[], patch: MidiPatchOperation[]): MidiNoteEvent[] {
  return applyMidiPatchDetailed(existingNotes, patch, { startBar: 1, lengthBars: 10_000 }).notes;
}

export function applyMidiPatchWithStats(
  existingNotes: MidiNoteEvent[],
  patch: MidiPatchOperation[],
  bounds: MidiPatchBounds
): { notes: MidiNoteEvent[]; stats: MidiPatchApplicationStats } {
  return applyMidiPatchDetailed(existingNotes, patch, bounds);
}

function resolveDropEnabled(changes: Record<string, unknown>): boolean {
  if (changes.drop === true) {
    return true;
  }

  if (typeof changes.changes === 'object' && changes.changes !== null) {
    const nestedChanges = changes.changes as Record<string, unknown>;
    return nestedChanges.drop === true;
  }

  return false;
}

function buildDropPatch(track: Track, section: PatchSectionConfig, changes: Record<string, unknown>): GenerateMidiPatchResult {
  const dropBars = Math.min(2, section.barLength);
  const dropStartBar = section.barStart;
  const dropImpactBar = section.barStart + dropBars;
  const operations: MidiPatchOperation[] = [];

  if (track.type === 'drums' || track.type === 'percussion') {
    operations.push({
      type: 'mute_range',
      range: {
        startBar: dropStartBar,
        lengthBars: dropBars
      }
    });
    operations.push({
      type: 'add_notes',
      notes: [
        note(49, dropImpactBar - 1, 0.4, 0.92),
        note(36, dropImpactBar - 1, 0.12, 0.94),
        note(36, dropImpactBar - 1 + 0.375, 0.12, 0.88),
        note(36, dropImpactBar - 1 + 0.688, 0.12, 0.86),
        note(36, dropImpactBar - 1 + 0.813, 0.12, 0.84)
      ]
    });
    operations.push({
      type: 'change_velocity',
      range: {
        startBar: dropImpactBar,
        endBar: section.barStart + section.barLength
      },
      delta: 0.14
    });
    operations.push({
      type: 'change_density',
      range: {
        startBar: dropImpactBar,
        endBar: Math.min(section.barStart + section.barLength, dropImpactBar + 2)
      },
      percent: 0.18
    });
  } else if (track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
    operations.push({
      type: 'mute_range',
      range: {
        startBar: dropStartBar,
        lengthBars: dropBars
      }
    });
    operations.push({
      type: 'change_velocity',
      range: {
        startBar: dropImpactBar,
        endBar: section.barStart + section.barLength
      },
      delta: 0.08
    });
  }

  if (operations.length === 0 && changes.addInstrument === true) {
    const generatedNotes = generatePatchNotesForTrack(track, section, changes);
    if (generatedNotes.length > 0) {
      operations.push({
        type: 'add_notes',
        notes: generatedNotes
      });
    }
  }

  return {
    operations,
    operation: 'drop',
    barsModified: dropBars
  };
}

export function generateMidiPatch({
  track,
  section,
  existingNotes,
  changes
}: GenerateMidiPatchInput): GenerateMidiPatchResult {
  if (resolveDropEnabled(changes)) {
    return buildDropPatch(track, section, changes);
  }

  const operations: MidiPatchOperation[] = [];
  const velocityDelta = normalizePatchVelocityDelta(changes, track);
  const densityDelta = normalizePatchDensityDelta(changes, track);
  const explicitRemoveRange = normalizePatchRange(changes.removeRange);
  const explicitMuteRange = normalizePatchRange(changes.muteRange);

  if (explicitRemoveRange) {
    operations.push({
      type: 'remove_notes',
      range: explicitRemoveRange
    });
  }

  if (explicitMuteRange) {
    operations.push({
      type: 'mute_range',
      range: explicitMuteRange
    });
  }

  if (Math.abs(velocityDelta) >= 0.001) {
    operations.push({
      type: 'change_velocity',
      delta: velocityDelta
    });
  }

  if (Math.abs(densityDelta) >= 0.001) {
    operations.push({
      type: 'change_density',
      percent: densityDelta
    });
  }

  const shouldGenerateNotes = existingNotes.length === 0;
  if (shouldGenerateNotes) {
    const generatedNotes = generatePatchNotesForTrack(track, section, changes);
    if (generatedNotes.length > 0) {
      operations.push({
        type: 'add_notes',
        notes: generatedNotes
      });
    }
  }

  return {
    operations,
    operation: shouldGenerateNotes
      ? 'add_notes'
      : Math.abs(velocityDelta) >= Math.abs(densityDelta)
        ? 'change_velocity'
        : 'change_density',
    barsModified: section.barLength
  };
}

function mergeClips(existing: MidiClip[], incoming: MidiClip[], targetSections?: ArrangementSection[]): MidiClip[] {
  if (!targetSections || targetSections.length === 0) {
    return incoming;
  }

  const keep = existing.filter((clip) => !targetSections.includes(clip.section));
  return [...keep, ...incoming].sort((a, b) => a.startBar - b.startBar);
}

function stripSyntheticEmptyClips(project: MusicProject): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      const clips = getPrimaryClipsUnmerged(track)
        .filter((clip) => !isSyntheticEmptyClip(clip))
        .sort((a, b) => a.startBar - b.startBar);

      return {
        ...track,
        clips,
        midiData: {
          ...(track.midiData ?? {}),
          clips
        }
      };
    })
  };
}

/** Timeline + piano roll use fractional bar times (not raw beat indices). */
const MIN_NOTE_DURATION_BARS = 1 / 32;
const MAX_NOTE_DURATION_BARS = 8;

function quantizeNoteStrict(noteEvent: MidiNoteEvent): MidiNoteEvent {
  const time = Number(Math.max(0, noteEvent.time).toFixed(6));
  const duration = Number(
    Math.max(MIN_NOTE_DURATION_BARS, Math.min(MAX_NOTE_DURATION_BARS, noteEvent.duration)).toFixed(6)
  );
  return { ...noteEvent, time, duration };
}

function roleForType(type: TrackType): TrackRole {
  return getTrackRole(type);
}

function sectionStartBeat(section: ArrangementSectionConfig): number {
  return section.barStart - 1;
}

function sectionEndBeat(section: ArrangementSectionConfig): number {
  return sectionStartBeat(section) + section.barLength;
}

function clipInSection(clip: MidiClip, section: ArrangementSectionConfig): boolean {
  const clipStart = clip.startBeat ?? (clip.startBar - 1) * BEATS_PER_BAR;
  return clipStart >= sectionStartBeat(section) && clipStart < sectionEndBeat(section);
}

function ensureClipForSection(track: Track, section: ArrangementSectionConfig): MidiClip {
  const existing = (track.midiData?.clips ?? []).find((clip) =>
    clip.sectionId === section.id && clip.pattern.startsWith('enforced-')
  );
  if (existing) return existing;
  const clip = syncClipFields({
    id: crypto.randomUUID(),
    trackId: track.id,
    sectionId: section.id,
    section: section.section,
    startBeat: sectionStartBeat(section),
    lengthBeats: section.barLength,
    startBar: Math.floor(sectionStartBeat(section) / BEATS_PER_BAR) + 1,
    lengthBars: Math.max(1, Math.round(section.barLength / BEATS_PER_BAR)),
    pattern: `enforced-${section.section}`,
    notes: [],
    updatedAt: new Date().toISOString()
  });
  const clips = [...(track.midiData?.clips ?? []), clip];
  track.clips = clips;
  track.midiData = { ...(track.midiData ?? {}), clips };
  return clip;
}

function pushAnchorNote(clip: MidiClip, midi: number, beatIndex: number, velocity = 0.72): void {
  const startBars = beatsToBars(beatIndex);
  const durBars = Math.max(MIN_NOTE_DURATION_BARS, beatsToBars(1) * 0.2);
  clip.notes.push(quantizeNoteStrict(note(midi, startBars, durBars, velocity)));
}

/**
 * Route an enforcement note into the visible section clip that owns this time.
 *
 * Priority:
 *   1. The non-enforced AI/user clip that contains this beat — this is the
 *      block the user actually clicks on in the timeline, so it must own the
 *      notes the audio engine plays back.
 *   2. The matching `enforced-${section}` clip for the section this beat lives
 *      in (full-section umbrella created by `ensureClipForSection`).
 *   3. Last resort: create one via `ensureClipForSection`.
 *
 * Never writes to `enforced-global` — that clip is hidden from the timeline.
 */
function pushNoteIntoSectionClip(
  track: Track,
  section: ArrangementSectionConfig,
  midi: number,
  barTime: number,
  durBars: number,
  velocity: number
): void {
  const beat = Math.round(barTime * BEATS_PER_BAR);
  const clips = track.midiData?.clips ?? [];
  const isEnforced = (clip: MidiClip) => clip.pattern.startsWith('enforced-');

  const fragmentMatch = clips.find((clip) => !isEnforced(clip) && clipContainsBeat(clip, beat));
  const sectionEnforcedMatch = clips.find(
    (clip) =>
      clip.sectionId === section.id &&
      isEnforced(clip) &&
      clip.pattern !== 'enforced-global' &&
      clipContainsBeat(clip, beat)
  );
  const target = fragmentMatch ?? sectionEnforcedMatch ?? ensureClipForSection(track, section);
  target.notes.push(
    quantizeNoteStrict(note(midi, barTime, Math.max(MIN_NOTE_DURATION_BARS, durBars), velocity))
  );
}

function enforceDrumGridLock(track: Track, arrangement: ArrangementSectionConfig[]): void {
  const clips = track.midiData?.clips ?? [];
  for (const clip of clips) {
    clip.notes = clip.notes.map(quantizeNoteStrict);
  }
  for (const section of arrangement) {
    const clip = ensureClipForSection(track, section);
    const start = sectionStartBeat(section);
    const end = sectionEndBeat(section);
    for (let beat = start; beat < end; beat += 1) {
      const beatInBar = (beat - start) % BEATS_PER_BAR;
      if (beatInBar === 0) {
        pushAnchorNote(clip, 36, beat, 0.9);
      }
      if (beatInBar === 1 || beatInBar === 3) {
        pushAnchorNote(clip, 38, beat, 0.82);
      }
    }
    clip.notes = clip.notes
      .map(quantizeNoteStrict)
      .sort((a, b) => a.time - b.time || a.midi - b.midi);
  }
}

function collectDrumBeats(tracks: Track[]): number[] {
  const drum = tracks.find((track) => track.type === 'drums');
  if (!drum) return [];
  const beats = new Set<number>();
  for (const clip of drum.midiData?.clips ?? []) {
    for (const noteEvent of clip.notes) {
      beats.add(Math.round(noteEvent.time * BEATS_PER_BAR));
    }
  }
  return [...beats].sort((a, b) => a - b);
}

function snapBassToDrums(track: Track, drumBeats: number[]): void {
  if (drumBeats.length === 0) return;
  for (const clip of track.midiData?.clips ?? []) {
    clip.notes = clip.notes.map((noteEvent) => {
      const noteBeat = noteEvent.time * BEATS_PER_BAR;
      const snapped = drumBeats.reduce((best, beat) => (
        Math.abs(beat - noteBeat) < Math.abs(best - noteBeat) ? beat : best
      ), drumBeats[0]!);
      const delta = Math.abs(snapped - noteBeat);
      const nextTime = delta <= 1 ? beatsToBars(snapped) : noteEvent.time;
      return quantizeNoteStrict({ ...noteEvent, time: nextTime });
    });
  }
}

function enforceMaxGap(track: Track): void {
  const gapBars = beatsToBars(2);
  const bridgeDur = Math.max(MIN_NOTE_DURATION_BARS, gapBars * 0.45);
  for (const clip of track.midiData?.clips ?? []) {
    const notes = clip.notes.map(quantizeNoteStrict).sort((a, b) => a.time - b.time);
    const repaired: MidiNoteEvent[] = [];
    for (let i = 0; i < notes.length; i += 1) {
      const current = notes[i]!;
      repaired.push(current);
      const next = notes[i + 1];
      if (!next) continue;
      let t = current.time;
      while (next.time - t > gapBars) {
        t += gapBars;
        repaired.push(quantizeNoteStrict(note(current.midi, t, bridgeDur, Math.max(0.4, current.velocity * 0.9))));
      }
    }
    clip.notes = repaired.sort((a, b) => a.time - b.time || a.midi - b.midi);
  }
}

function enforceMaxGapBySection(track: Track, arrangement: ArrangementSectionConfig[]): void {
  const gapBars = beatsToBars(2);
  const bridgeDur = Math.max(MIN_NOTE_DURATION_BARS, gapBars * 0.45);
  for (const section of arrangement) {
    const startBars = beatsToBars(sectionStartBeat(section));
    const endBars = beatsToBars(sectionEndBeat(section));
    const sectionNotes = (track.midiData?.clips ?? [])
      .flatMap((candidateClip) => candidateClip.notes)
      .filter((noteEvent) => noteEvent.time >= startBars && noteEvent.time < endBars)
      .map(quantizeNoteStrict)
      .sort((a, b) => a.time - b.time || a.midi - b.midi);

    if (sectionNotes.length === 0) {
      continue;
    }

    for (let i = 1; i < sectionNotes.length; i += 1) {
      const prev = sectionNotes[i - 1]!;
      const next = sectionNotes[i]!;
      let cursor = prev.time;
      while (next.time - cursor > gapBars) {
        cursor += gapBars;
        pushNoteIntoSectionClip(track, section, prev.midi, cursor, bridgeDur, Math.max(0.4, prev.velocity * 0.88));
      }
    }
  }
}

function clipContainsBeat(clip: MidiClip, beat: number): boolean {
  const start = clip.startBeat ?? (clip.startBar - 1) * BEATS_PER_BAR;
  const end = start + (clip.lengthBeats ?? clip.lengthBars * BEATS_PER_BAR);
  return beat >= start && beat < end;
}

function ensureGlobalEnforcementClip(track: Track, maxBeatExclusive: number): MidiClip {
  const clips = track.midiData?.clips ?? [];
  const existing = clips.find((clip) => clip.pattern === 'enforced-global');
  if (existing) return existing;
  const globalClip = syncClipFields({
    id: crypto.randomUUID(),
    trackId: track.id,
    sectionId: 'section-global-enforced',
    section: 'verse',
    startBeat: 0,
    lengthBeats: Math.max(8, maxBeatExclusive),
    startBar: 1,
    lengthBars: Math.max(1, Math.round(Math.max(8, maxBeatExclusive) / BEATS_PER_BAR)),
    pattern: 'enforced-global',
    notes: [],
    updatedAt: new Date().toISOString()
  });
  const nextClips = [...clips, globalClip];
  track.clips = nextClips;
  track.midiData = { ...(track.midiData ?? {}), clips: nextClips };
  return globalClip;
}

function enforceGlobalMaxGap(
  track: Track,
  arrangement: ArrangementSectionConfig[],
  maxBeatExclusive: number
): void {
  const gapBars = beatsToBars(2);
  const bridgeDur = Math.max(MIN_NOTE_DURATION_BARS, gapBars * 0.45);
  const clips = track.midiData?.clips ?? [];
  const allNotes = clips.flatMap((clip) => clip.notes).map(quantizeNoteStrict).sort((a, b) => a.time - b.time || a.midi - b.midi);
  ensureGlobalEnforcementClip(track, maxBeatExclusive);
  for (let i = 1; i < allNotes.length; i += 1) {
    const prev = allNotes[i - 1]!;
    const next = allNotes[i]!;
    if (next.time - prev.time <= gapBars) continue;
    const bridgeTime = prev.time + gapBars;
    const bridgeBeat = Math.round(bridgeTime * BEATS_PER_BAR);
    const owningSection = arrangement.find(
      (section) => bridgeBeat >= sectionStartBeat(section) && bridgeBeat < sectionEndBeat(section)
    );
    if (owningSection) {
      pushNoteIntoSectionClip(track, owningSection, prev.midi, bridgeTime, bridgeDur, Math.max(0.45, prev.velocity * 0.9));
      continue;
    }
    // No section owns this beat — write to the first non-global visible clip if
    // any, else fall back to the hidden global placeholder.
    const fallback =
      clips.find((clip) => clip.pattern !== 'enforced-global' && clipContainsBeat(clip, bridgeBeat)) ??
      clips.find((clip) => clip.pattern !== 'enforced-global') ??
      ensureGlobalEnforcementClip(track, maxBeatExclusive);
    fallback.notes.push(
      quantizeNoteStrict(note(prev.midi, bridgeTime, bridgeDur, Math.max(0.45, prev.velocity * 0.9)))
    );
  }
}

function hasNoteInSection(track: Track, section: ArrangementSectionConfig): boolean {
  const startBars = beatsToBars(sectionStartBeat(section));
  const endBars = beatsToBars(sectionEndBeat(section));
  for (const clip of track.midiData?.clips ?? []) {
    for (const noteEvent of clip.notes) {
      if (noteEvent.time >= startBars && noteEvent.time < endBars) return true;
    }
  }
  return false;
}

function ensureRoleAnchor(track: Track, section: ArrangementSectionConfig, key: ReturnType<typeof parseKey>): void {
  if (hasNoteInSection(track, section)) return;
  const clip = ensureClipForSection(track, section);
  const start = sectionStartBeat(section);
  const root = getRootMidi(key.tonic, 4);
  if (track.type === 'drums') {
    pushAnchorNote(clip, 36, start, 0.9);
    pushAnchorNote(clip, 38, start + 1, 0.8);
    return;
  }
  if (track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
    pushAnchorNote(clip, root - 24, start, 0.82);
    pushAnchorNote(clip, root - 24, start + 2, 0.78);
    return;
  }
  if (roleForType(track.type) === 'melody' || track.type === 'lead' || track.type === 'synth_lead' || track.type === 'pluck') {
    pushAnchorNote(clip, root + 12, start, 0.74);
    pushAnchorNote(clip, root + 14, start + 2, 0.7);
    return;
  }
  pushAnchorNote(clip, root, start, 0.65);
}

function anchorMidiForTrack(track: Track, key: ReturnType<typeof parseKey>): number {
  const root = getRootMidi(key.tonic, 4);
  if (track.type === 'drums') return 36;
  if (track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') return root - 24;
  if (roleForType(track.type) === 'melody' || track.type === 'lead' || track.type === 'synth_lead' || track.type === 'pluck') return root + 12;
  return root;
}

function nearestBeatInWindow(candidates: number[], windowStart: number, windowEnd: number): number | null {
  const inWindow = candidates.filter((beat) => beat >= windowStart && beat < windowEnd);
  if (inWindow.length === 0) return null;
  return inWindow[0] ?? null;
}

function enforceContinuousWindows(
  track: Track,
  arrangement: ArrangementSectionConfig[],
  key: ReturnType<typeof parseKey>,
  drumBeats: number[]
): void {
  for (const section of arrangement) {
    if ((roleForType(track.type) === 'melody' || track.type === 'lead' || track.type === 'synth_lead' || track.type === 'pluck') && section.section === 'chorus') {
      // Preserve strict hook identity in chorus; do not inject additional continuity notes.
      continue;
    }
    const clip = ensureClipForSection(track, section);
    const start = sectionStartBeat(section);
    const end = sectionEndBeat(section);
    const midi = anchorMidiForTrack(track, key);
    for (let windowStart = start; windowStart < end; windowStart += 2) {
      const windowEnd = Math.min(end, windowStart + 2);
      const hasNote = (track.midiData?.clips ?? [])
        .flatMap((candidateClip) => candidateClip.notes)
        .some((noteEvent) => {
          const nb = noteEvent.time * BEATS_PER_BAR;
          return nb >= windowStart && nb < windowEnd;
        });
      if (hasNote) continue;
      if (track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
        const snappedBeat = nearestBeatInWindow(drumBeats, windowStart, windowEnd) ?? windowStart;
        pushAnchorNote(clip, midi, snappedBeat, 0.78);
      } else if (track.type === 'drums') {
        pushAnchorNote(clip, 36, windowStart, 0.9);
      } else {
        pushAnchorNote(clip, midi, windowStart, 0.68);
      }
    }
  }
}

function rebuildBassLockedToDrums(
  track: Track,
  arrangement: ArrangementSectionConfig[],
  key: ReturnType<typeof parseKey>,
  drumBeats: number[]
): void {
  const maxBeatExclusive = arrangement.reduce((maxBeat, section) => Math.max(maxBeat, sectionEndBeat(section)), 8);
  ensureGlobalEnforcementClip(track, maxBeatExclusive);

  // Wipe only enforced clips — AI/user fragments keep their authored bass line
  // so the timeline block the user clicks always reflects what is actually
  // playing back.
  for (const clip of track.midiData?.clips ?? []) {
    if (clip.pattern.startsWith('enforced-')) {
      clip.notes = [];
    }
  }

  const bassMidi = anchorMidiForTrack(track, key);
  const stepDur = Math.max(MIN_NOTE_DURATION_BARS, beatsToBars(2));
  for (const section of arrangement) {
    for (let beat = sectionStartBeat(section); beat < sectionEndBeat(section); beat += 2) {
      // Skip beats already covered by an existing AI/user fragment; we only
      // need to fill the gaps between fragments.
      const hasFragmentNote = (track.midiData?.clips ?? []).some((clip) =>
        !clip.pattern.startsWith('enforced-') &&
        clip.notes.some((noteEvent) => {
          const nb = noteEvent.time * BEATS_PER_BAR;
          return nb >= beat && nb < beat + 2;
        })
      );
      if (hasFragmentNote) continue;
      const snapped = nearestBeatInWindow(drumBeats, beat, beat + 2) ?? beat;
      pushNoteIntoSectionClip(track, section, bassMidi, beatsToBars(snapped), stepDur, 0.8);
    }
  }
}

function enforceAntiSilence(tracks: Track[], arrangement: ArrangementSectionConfig[], key: ReturnType<typeof parseKey>): void {
  const leadTracks = tracks.filter((track) => ['lead', 'synth_lead', 'pluck'].includes(track.type));
  const bassTracks = tracks.filter((track) => ['bass', 'sub_bass', 'synth_bass'].includes(track.type));
  for (const section of arrangement) {
    if (section.section === 'intro') {
      const lead = leadTracks[0];
      if (lead) ensureRoleAnchor(lead, section, key);
    }
    if (section.section === 'verse') {
      const lead = leadTracks[0];
      const bass = bassTracks[0];
      if (lead) ensureRoleAnchor(lead, section, key);
      if (bass) ensureRoleAnchor(bass, section, key);
    }
    if (section.section === 'chorus') {
      for (const track of tracks) {
        ensureRoleAnchor(track, section, key);
      }
    }
    const hasAny = tracks.some((track) => hasNoteInSection(track, section));
    if (!hasAny && tracks[0]) {
      ensureRoleAnchor(tracks[0], section, key);
    }
  }
}

function enforceTimingCorrectness(
  tracks: Track[],
  arrangement: ArrangementSectionConfig[],
  key: ReturnType<typeof parseKey>
): Track[] {
  const normalized = tracks.map((track) => {
    const clips = (track.midiData?.clips ?? []).map((clip) => ({
      ...clip,
      notes: clip.notes.map(quantizeNoteStrict)
    }));
    return {
      ...track,
      clips,
      midiData: { ...(track.midiData ?? {}), clips }
    };
  });
  const maxBeatExclusive = arrangement.reduce((maxBeat, section) => Math.max(maxBeat, sectionEndBeat(section)), 8);

  const drumTrack = normalized.find((track) => track.type === 'drums');
  if (drumTrack) {
    enforceDrumGridLock(drumTrack, arrangement);
  }

  enforceAntiSilence(normalized, arrangement, key);

  const drumBeats = collectDrumBeats(normalized);
  for (const track of normalized) {
    enforceContinuousWindows(track, arrangement, key, drumBeats);
  }

  const refreshedDrumBeats = collectDrumBeats(normalized);
  for (const track of normalized) {
    if (track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
      rebuildBassLockedToDrums(track, arrangement, key, refreshedDrumBeats);
    }
    enforceMaxGap(track);
    enforceMaxGapBySection(track, arrangement);
    enforceGlobalMaxGap(track, arrangement, maxBeatExclusive);
    for (const clip of track.midiData?.clips ?? []) {
      clip.notes = clip.notes.map(quantizeNoteStrict).sort((a, b) => a.time - b.time || a.midi - b.midi);
    }
  }

  // Drop empty enforced section clips so we never leave a ghost block on the
  // timeline for the user to click into.
  for (const track of normalized) {
    const clips = track.midiData?.clips ?? [];
    const surviving = clips.filter(
      (clip) =>
        clip.pattern === 'enforced-global' ||
        !clip.pattern.startsWith('enforced-') ||
        clip.notes.length > 0
    );
    if (surviving.length !== clips.length) {
      track.clips = surviving;
      track.midiData = { ...(track.midiData ?? {}), clips: surviving };
    }
  }

  return normalized;
}

type GrooveProfile = {
  microMin: number;
  microMax: number;
  swing: number;
  velocityVar: number;
};

function grooveProfileForTrack(
  track: Track,
  style: MusicStyle,
  intensity: GenerateMidiOptions['grooveIntensity'] = 'medium'
): GrooveProfile {
  const template = track.midiData?.template;
  const grooveName = template === 'lofi'
    ? 'lofi'
    : template === 'hiphop'
      ? 'boom_bap'
      : style === 'lofi'
        ? 'lofi'
        : style === 'punjabi'
          ? 'boom_bap'
          : style === 'bollywood'
            ? 'lofi'
        : style === 'hiphop'
          ? 'boom_bap'
          : 'straight';

  const base = style === 'punjabi'
    ? { microMin: 0.04, microMax: 0.09, swing: 0.62, velocityVar: 0.18 }
    : style === 'bollywood'
      ? { microMin: 0.04, microMax: 0.1, swing: 0.58, velocityVar: 0.17 }
    : grooveName === 'lofi'
    ? { microMin: 0.05, microMax: 0.12, swing: 0.6, velocityVar: 0.16 }
    : grooveName === 'boom_bap'
      ? { microMin: 0.04, microMax: 0.1, swing: 0.58, velocityVar: 0.18 }
      : { microMin: 0.03, microMax: 0.06, swing: 0.55, velocityVar: 0.1 };

  const multiplier = intensity === 'tight' ? 0.7 : intensity === 'loose' ? 1.2 : 1;
  return {
    microMin: base.microMin * multiplier,
    microMax: base.microMax * multiplier,
    swing: clamp(base.swing * (intensity === 'tight' ? 0.92 : intensity === 'loose' ? 1.06 : 1), 0.55, 0.65),
    velocityVar: base.velocityVar * (intensity === 'tight' ? 0.85 : intensity === 'loose' ? 1.1 : 1)
  };
}

/** `time` is global position in fractional bars (same as `note.time` on clips). */
function isDownbeatBarTime(timeInBars: number): boolean {
  const beat = Math.round(timeInBars * BEATS_PER_BAR);
  return beat % BEATS_PER_BAR === 0;
}

function applyGrooveFeelLayer(
  tracks: Track[],
  arrangement: ArrangementSectionConfig[],
  style: MusicStyle,
  intensity: GenerateMidiOptions['grooveIntensity'] = 'medium'
): Track[] {
  void arrangement;
  return tracks.map((track) => {
    const profile = grooveProfileForTrack(track, style, intensity);
    const seedBase = `${_genToken}:groove:${track.id}:${track.type}`;
    const clips = (track.midiData?.clips ?? []).map((clip) => {
      const bassLagBeats = deterministicRange(`${seedBase}:${clip.id}:bass-lag-base`, 0.04, 0.08);
      const bassLagBars = bassLagBeats / BEATS_PER_BAR;
      const notes = clip.notes.map((noteEvent, index) => {
        const seeded = `${seedBase}:${clip.id}:${index}:${noteEvent.midi}:${noteEvent.time}`;
        const randomUnit = deterministicUnit(seeded);
        const velocityScale = 1 + deterministicRange(`${seeded}:vel`, -profile.velocityVar, profile.velocityVar);
        const downbeatAccent = isDownbeatBarTime(noteEvent.time) ? 1.1 : 1;
        let nextTime = noteEvent.time;
        let nextVelocity = clamp(noteEvent.velocity * velocityScale * downbeatAccent, 0.12, 1);

        if (track.type === 'drums') {
          if (noteEvent.midi === 36) {
            nextVelocity = clamp(Math.max(nextVelocity, 0.82), 0.12, 1);
            return { ...noteEvent, velocity: nextVelocity };
          }
          if (noteEvent.midi === 38) {
            nextVelocity = clamp(Math.max(nextVelocity, 0.9), 0.12, 1);
            return { ...noteEvent, velocity: nextVelocity };
          }
          if (noteEvent.midi === 42) {
            const beatTime = noteEvent.time * BEATS_PER_BAR;
            const eighthIndex = Math.round(beatTime * 2);
            const isSecondEighth = eighthIndex % 2 === 1;
            const swingDelayBeats = isSecondEighth ? deterministicRange(`${seeded}:swing`, 0.03, 0.08) * profile.swing : 0;
            nextTime = noteEvent.time + swingDelayBeats / BEATS_PER_BAR;
            nextVelocity = clamp(nextVelocity * 0.85, 0.12, 1);
            return { ...noteEvent, time: nextTime, velocity: nextVelocity };
          }
          return { ...noteEvent, velocity: nextVelocity };
        }

        // Microtiming for non-drum tracks only (deterministic, subtle, bounded)
        const isBass = track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass';
        const microMin = isBass ? 0.02 : profile.microMin;
        const microMax = isBass ? 0.06 : profile.microMax;
        const offsetMagnitudeBeats = deterministicRange(`${seeded}:micro`, microMin, microMax);
        const direction = randomUnit > 0.5 ? 1 : -1;
        const boundedOffsetBars = isBass ? 0 : (direction * offsetMagnitudeBeats) / BEATS_PER_BAR;
        nextTime = Math.max(0, noteEvent.time + boundedOffsetBars);

        // Bass intentionally sits slightly behind kick feel.
        if (isBass) {
          nextTime = Math.max(0, nextTime + bassLagBars);
        }

        return {
          ...noteEvent,
          time: nextTime,
          velocity: nextVelocity
        };
      }).sort((a, b) => a.time - b.time || a.midi - b.midi);

      return { ...clip, notes };
    });

    const gapRepairThresholdBars = 2.2 / BEATS_PER_BAR;
    const gapRepairStepBars = 2 / BEATS_PER_BAR;
    const safetyClips = clips.map((clip) => {
      const sorted = [...clip.notes].sort((a, b) => a.time - b.time || a.midi - b.midi);
      const repaired: MidiNoteEvent[] = [];
      for (let i = 0; i < sorted.length; i += 1) {
        const current = sorted[i]!;
        repaired.push(current);
        const next = sorted[i + 1];
        if (!next) continue;
        if (next.time - current.time > gapRepairThresholdBars) {
          repaired.push({
            ...current,
            id: crypto.randomUUID(),
            time: current.time + gapRepairStepBars,
            velocity: clamp(current.velocity * 0.82, 0.12, 1)
          });
        }
      }
      return { ...clip, notes: repaired.sort((a, b) => a.time - b.time || a.midi - b.midi) };
    });

    return {
      ...track,
      clips: safetyClips,
      midiData: { ...(track.midiData ?? {}), clips: safetyClips }
    };
  });
}

export function ensureArrangement(project: MusicProject): ArrangementSectionConfig[] {
  const arrangement = resolveArrangement(project);
  project.arrangement = arrangement.map((section) => ({
    id: section.id,
    type: section.section,
    startBeat: sectionStartBeat(section),
    lengthBeats: section.barLength,
    startBar: Math.floor(sectionStartBeat(section) / BEATS_PER_BAR) + 1,
    length: Math.max(1, Math.round(section.barLength / BEATS_PER_BAR))
  }));
  project.metadata.arrangement = arrangement.map((section) => ({
    section: section.section,
    barStart: Math.floor(sectionStartBeat(section) / BEATS_PER_BAR) + 1,
    barLength: Math.max(1, Math.round(section.barLength / BEATS_PER_BAR))
  })) as JsonValue;
  return arrangement;
}

export function generateSongStructure(
  project: MusicProject,
  style: GenerateMidiOptions['style'],
  mood: TrackGenerationState['mood'] = 'chill',
  options: Partial<GenerateMidiOptions> = {}
): MusicProject {
  // Fresh token per call — all seed strings get prefixed with this
  // so identical project params produce a different arrangement each time.
  _genToken = options.generationToken ?? createGenerationToken();
  CALL_PHRASE_CACHE.clear();
  MOTIF_LEDGER.clear();
  
  // Melody seed derived from token for determinism (same token = same melody variations)
  // Use second half of token hash for additional variation if token is hex
  const tokenHash = typeof _genToken === 'string' && _genToken.length > 8
    ? _genToken.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)
    : _genToken.length ?? 0;
  _melodySeed = Math.abs(tokenHash * 2654435761) % 1_000_000_000;
  
  console.log(`[GenerationVariation] Token=${_genToken.slice(0, 8)}...`);
  console.log(`[MelodyEngine] seed: ${_melodySeed}`);

  // Generate or load global motif - single source of truth for all tracks
  const existingMotif = project.metadata.globalMotif as GlobalMotif | undefined;
  _globalMotif = existingMotif ?? generateGlobalMotif(_genToken);
  project.metadata.globalMotif = _globalMotif as unknown as JsonValue;

  // Derive per-song constants from the token
  _energyCurve = pickEnergyCurve(_genToken);
  
  console.log(`[GlobalMotif] intervals=[${_globalMotif.intervals.join(',')}] rhythm=[${_globalMotif.rhythmPattern.join(',')}]`);
  console.log(`[GenerationVariation] EnergyCurve=[${_energyCurve.map((v) => v.toFixed(2)).join(',')}]`);

  const resolvedOptions: GenerateMidiOptions = {
    style,
    mood,
    ...(options.targetTrackIds ? { targetTrackIds: options.targetTrackIds } : {}),
    ...(options.targetSections ? { targetSections: options.targetSections } : {}),
    ...(options.intensity !== undefined ? { intensity: options.intensity } : {}),
    ...(options.noteDensity !== undefined ? { noteDensity: options.noteDensity } : {}),
    ...(options.drumComplexity !== undefined ? { drumComplexity: options.drumComplexity } : {}),
    ...(options.harmonicStyle ? { harmonicStyle: options.harmonicStyle } : {}),
    ...(options.recipe ? { recipe: options.recipe } : {}),
    ...(options.grooveEnabled !== undefined ? { grooveEnabled: options.grooveEnabled } : {}),
    ...(options.grooveIntensity ? { grooveIntensity: options.grooveIntensity } : {}),
    generationToken: _genToken
  };
  const existingTrackIds = new Set(project.tracks.map((track) => track.id));
  const sectionLengths = generateSectionLengths(project.durationBars ?? getProjectLength(project));
  const sectionTimeline = Object.entries(sectionLengths).reduce(
    (state, [section, barLength]) => {
      const typedSection = section as ArrangementSection;
      state.map.set(typedSection, {
        id: `profile-${typedSection}`,
        section: typedSection,
        barStart: state.barStart,
        barLength
      });
      return {
        barStart: state.barStart + barLength,
        map: state.map
      };
    },
    {
      barStart: 1,
      map: new Map<ArrangementSection, ArrangementSectionConfig>()
    }
  ).map;
  const arrangementPlan: ArrangementPlan = {
    sections: generateArrangementPlan(style, mood, project.durationBars ?? getProjectLength(project)).sections.map((profile) => ({
      ...profile,
      instrumentation: applySectionInstrumentVariation(
        sectionTimeline.get(profile.section) ?? {
          id: `profile-${profile.section}`,
          section: profile.section,
          barStart: 1,
          barLength: sectionLengths[profile.section]
        },
        // Use _genToken so instrumentation varies across generation calls
        generateSectionInstrumentation(profile.section, style, mood, `${_genToken}:${profile.section}:${project.durationBars}`)
          .filter(isTrackType),
        `${_genToken}:${profile.section}:${project.durationBars}`
      )
    }))
  };
const workingProject: MusicProject = {
    ...project,
    tracks: []
  };
  
  const brain = buildSongBrain(project);
  
  _templateNoteDensity = brain.styleProfile.noteDensity;
  _templateSwing = brain.styleProfile.swingAmount;
  _templateRhythmSpacing = brain.styleProfile.rhythmSpacing;
  _templateChordComplexity = brain.styleProfile.chordComplexity;
  
  const templateInstrumentTypes = new Set(
    brain.selectedInstruments
      .filter(i => i.included)
      .map(i => i.type)
  );
  
  console.log(`[SongBrain] key=${brain.key} template=${brain.template} trackCount=${templateInstrumentTypes.size} instruments=${Array.from(templateInstrumentTypes).join(',')}`);
  
  workingProject.tracks = materializeArrangementTracks(project, style, mood, arrangementPlan, false, templateInstrumentTypes);

  const arrangement = ensureArrangement(workingProject);
  const key = parseKey(project.key);

  // Identify which sections immediately precede a chorus so drums can add a fill
  _preChorusSections = new Set<ArrangementSection>();
  for (let i = 0; i < arrangement.length - 1; i++) {
    const current = arrangement[i];
    const next = arrangement[i + 1];
    if (current && next?.section === 'chorus') {
      _preChorusSections.add(current.section);
    }
  }

  const sections = resolvedOptions.targetSections?.length
    ? arrangement.filter((section) => resolvedOptions.targetSections?.includes(section.section))
    : arrangement;

  const activeTracksMap = new Map<TrackType, Track>();
  workingProject.tracks.forEach((track) => activeTracksMap.set(track.type, track));

  const generatedClipsByTrack = new Map<TrackType, MidiClip[]>();
  const trackStates = new Map<TrackType, TrackGenerationState>();
  const trackProgressions = new Map<TrackType, string[]>();

  const projectHasExplicitTracks = workingProject.tracks.length > 0;

  const getTrackData = (trackType: TrackType): { track: Track; generationState: TrackGenerationState; progression: string[] } | null => {
    let track = activeTracksMap.get(trackType);
    if (!track) {
      if (projectHasExplicitTracks) {
        console.log(`[MidiGenerator] Skipping fallback track for type: ${trackType} - project has explicit tracks`);
        return null;
      }
      track = createGeneratedTrack(trackType, style, mood);
      activeTracksMap.set(trackType, track);
      console.log(`[MidiGenerator] Created fallback track: ${track.name} for type: ${trackType}`);
    } else {
      console.log(`[MidiGenerator] Using existing track: ${track.name} for type: ${trackType}`);
    }

    if (!trackStates.has(trackType)) {
      const state = trackGenerationState(track, workingProject, resolvedOptions);
      const harmonyChanged =
        (track.midiData?.harmonicStyle ?? workingProject.metadata.harmonicStyle ?? 'standard') !== state.harmonicStyle;
      const storedProgression = Array.isArray(track.midiData?.chordProgression)
        ? track.midiData.chordProgression
        : normalizeStringArray(workingProject.metadata.chordProgression);
      const shouldForceFreshHarmony = harmonyChanged && jsonEqual(storedProgression, state.recipe.progression);
      const drumStateChanged =
        track.type === 'drums' &&
        (normalizeNumber(track.midiData?.intensity, state.intensity) !== state.intensity ||
          normalizeNumber(track.midiData?.noteDensity, state.noteDensity) !== state.noteDensity ||
          normalizeNumber(track.midiData?.drumComplexity, state.drumComplexity) !== state.drumComplexity);

      const storedDrumPattern = track.midiData?.drumPattern && typeof track.midiData.drumPattern === 'object'
        ? track.midiData.drumPattern
        : workingProject.metadata.drumPattern;

      const shouldForceFreshDrumPattern = track.type === 'drums' && drumStateChanged && jsonEqual(storedDrumPattern, state.recipe.drumPattern);
      const { drumPattern: _previousDrumPattern, ...recipeWithoutDrumPattern } = state.recipe;

      const generationState: TrackGenerationState = {
        ...state,
        recipe: shouldForceFreshDrumPattern ? recipeWithoutDrumPattern : state.recipe
      };

      // Only reuse a stored progression when the caller explicitly provided one
      // via options.recipe.progression (i.e. user named specific chords in the
      // prompt). Progressions from project.metadata are always regenerated so
      // each new generation token yields fresh harmony.
      const hasExplicitProgression = Boolean(resolvedOptions.recipe?.progression?.length);
      let progression: string[];
      if (hasExplicitProgression && generationState.recipe.progression && generationState.recipe.progression.length > 0 && !shouldForceFreshHarmony) {
        progression = generationState.recipe.progression;
      } else {
        console.log('[MidiGenerator] Using SongBrain chord progression');
        progression = brain.chordProgression;
      }

      trackStates.set(trackType, generationState);
      trackProgressions.set(trackType, progression);
    }

    return { track, generationState: trackStates.get(trackType)!, progression: trackProgressions.get(trackType)! };
  };

  sections.forEach((secConfig) => {
    const profile = arrangementProfile(arrangementPlan, secConfig.section);
    const profileInstrumentation = profile?.instrumentation ?? generateSectionInstrumentation(secConfig.section, style, mood, `${_genToken}:${secConfig.section}`);

    // Get track types from profile instrumentation
    const profileTypes = [...new Set(profileInstrumentation.filter(isTrackType))];

    // Get track types from explicit project tracks that should be active in this section
    const projectTrackTypes = [...new Set(
      workingProject.tracks
        .filter((t) => trackIsActive(t, profile))
        .map((t) => t.type)
    )];

    // Combine both - profile types AND explicit project track types
    const uniqueTypes = sortTracksByRole([...new Set([...profileTypes, ...projectTrackTypes])]);

    // Create role tracker for this section
    const tracker = createTrackRoleTracker(workingProject.tracks, secConfig.section);

    uniqueTypes.forEach((trackType) => {
      const trackData = getTrackData(trackType);
      if (!trackData) {
        return;
      }
      const { track, generationState, progression } = trackData;

      // Skip if track is not active for this section
      if (!trackIsActive(track, profile)) {
        return;
      }

      const sectionClips = generateClipsForSection(
        track,
        secConfig,
        generationState,
        key,
        progression,
        arrangementPlan,
        tracker
      );
      if (sectionClips.length === 0) {
        return;
      }

      if (!generatedClipsByTrack.has(trackType)) {
        generatedClipsByTrack.set(trackType, []);
      }
      generatedClipsByTrack.get(trackType)!.push(...sectionClips);
    });
  });

  const tracks = Array.from(activeTracksMap.values()).map((track) => {
    if (resolvedOptions.targetTrackIds?.length && !resolvedOptions.targetTrackIds.includes(track.id) && existingTrackIds.has(track.id)) {
      return track;
    }

    const trackData = getTrackData(track.type);
    if (!trackData) {
      console.log(`[MidiGenerator] Skipping MIDI generation for track: ${track.name} (no explicit definition)`);
      return track;
    }
    
    const { generationState, progression } = trackData;
    const generatedClips = generatedClipsByTrack.get(track.type) || [];

    const previousCount = noteCount(track.midiData?.clips ?? []);
    const nextCount = noteCount(generatedClips);

    console.log(`Generating MIDI with params from Gemini: ${track.name}`, {
      trackType: track.type,
      harmonicStyle: generationState.harmonicStyle,
      intensity: generationState.intensity,
      noteDensity: generationState.noteDensity,
      drumComplexity: generationState.drumComplexity,
      progression
    });
    console.log(`Generated chord progression: ${progression.join(' -> ')}`);
    console.log(`Track "${track.name}" section note count ${previousCount} -> ${nextCount}`);

    const clips = mergeClips(track.midiData?.clips ?? [], generatedClips, resolvedOptions.targetSections);
    console.log(track.name, 'clips:', clips.length);

    return {
      ...track,
      clips,
      midiData: {
        ...track.midiData,
        clips,
        template: preferredTemplateForTrack(track.type, generationState.style),
        noteDensity: generationState.noteDensity,
        intensity: generationState.intensity,
        drumComplexity: generationState.drumComplexity,
        registerHint: generationState.registerHint,
        mood: generationState.mood,
        harmonicStyle: generationState.harmonicStyle,
        chordProgression: progression,
        ...(generationState.recipe.drumPattern ? { drumPattern: generationState.recipe.drumPattern as JsonValue } : {}),
        ...(generationState.recipe.velocityProfile ? { velocityProfile: generationState.recipe.velocityProfile as JsonValue } : {}),
        ...(generationState.recipe.bassStyle ? { bassStyle: generationState.recipe.bassStyle } : {}),
        ...(generationState.recipe.padStyle ? { padStyle: generationState.recipe.padStyle } : {}),
        ...(generationState.recipe.chordStyle ? { chordStyle: generationState.recipe.chordStyle } : {}),
        ...(generationState.recipe.melodyIdea ? { melodyIdea: generationState.recipe.melodyIdea } : {}),
        ...(generationState.recipe.sections ? { sections: generationState.recipe.sections as JsonValue } : {})
      }
    };
  });

  // Use an explicitly requested progression, or derive a fresh one from the
  // current generation token — never copy the stale project metadata value.
  const resolvedProgression = options.recipe?.progression?.length
    ? options.recipe.progression
    : getFallbackProgression(key, resolvedOptions.harmonicStyle ?? 'standard', style, mood);

  const correctedTracks = enforceTimingCorrectness(tracks, arrangement, key);
  const grooveEnabled = resolvedOptions.grooveEnabled ?? true;
  const groovedTracks = grooveEnabled
    ? applyGrooveFeelLayer(correctedTracks, arrangement, style, resolvedOptions.grooveIntensity ?? 'medium')
    : correctedTracks;
  const normalizedTracks = groovedTracks.map((track) => {
    const clipsInBars = (track.midiData?.clips ?? []).map((clip) => normalizeClipNotesToBars(clip));
    return normalizeTrackClips({
      ...track,
      clips: clipsInBars,
      midiData: {
        ...(track.midiData ?? {}),
        clips: clipsInBars
      }
    }, workingProject);
  });

  console.log('Per-track note counts: ' + JSON.stringify(
    normalizedTracks.map((track) => ({
      name: track.name,
      notes: noteCount(track.midiData?.clips ?? []),
      clips: track.midiData?.clips.map((clip) => ({ section: clip.section, pattern: clip.pattern, notes: clip.notes.length }))
    }))
  ));
  const normalizedProject = {
    ...workingProject,
    tracks: normalizedTracks,
    metadata: {
      ...workingProject.metadata,
      style,
      mood,
      harmonicStyle: options.harmonicStyle ?? workingProject.metadata.harmonicStyle ?? 'standard',
      intensity: options.intensity ?? workingProject.metadata.intensity ?? 0.72,
      noteDensity: options.noteDensity ?? workingProject.metadata.noteDensity ?? 0.58,
      drumComplexity: options.drumComplexity ?? workingProject.metadata.drumComplexity ?? 0.56,
      chordProgression: resolvedProgression,
      arrangementPlan: arrangementPlan.sections.map((section) => ({ ...section })) as unknown as JsonValue,
      ...(options.recipe?.sections ? { sections: options.recipe.sections as JsonValue } : typeof project.metadata.sections === 'object' ? { sections: project.metadata.sections } : {}),
      ...((options.recipe?.drumPattern ?? project.metadata.drumPattern) && typeof (options.recipe?.drumPattern ?? project.metadata.drumPattern) === 'object'
        ? { drumPattern: (options.recipe?.drumPattern ?? project.metadata.drumPattern) as JsonValue }
        : {}),
      ...((options.recipe?.velocityProfile ?? project.metadata.velocityProfile) && typeof (options.recipe?.velocityProfile ?? project.metadata.velocityProfile) === 'object'
        ? { velocityProfile: (options.recipe?.velocityProfile ?? project.metadata.velocityProfile) as JsonValue }
        : {}),
      ...(typeof (options.recipe?.bassStyle ?? project.metadata.bassStyle) === 'string' ? { bassStyle: (options.recipe?.bassStyle ?? project.metadata.bassStyle) as string } : {}),
      ...(typeof (options.recipe?.chordStyle ?? project.metadata.chordStyle) === 'string' ? { chordStyle: (options.recipe?.chordStyle ?? project.metadata.chordStyle) as string } : {}),
      ...(typeof (options.recipe?.padStyle ?? project.metadata.padStyle) === 'string' ? { padStyle: (options.recipe?.padStyle ?? project.metadata.padStyle) as string } : {}),
      ...(typeof (options.recipe?.melodyIdea ?? project.metadata.melodyIdea) === 'string' ? { melodyIdea: (options.recipe?.melodyIdea ?? project.metadata.melodyIdea) as string } : {}),
      melodySeed: _melodySeed
    }
  };
  console.log('[MIDI DEBUG]', normalizedProject.tracks.map((track) => ({
    track: track.name,
    clips: track.midiData?.clips?.length ?? 0,
    notes: track.midiData?.clips?.flatMap((clip) => clip.notes)?.length ?? 0
  })));

  return stripSyntheticEmptyClips(normalizedProject);
}

export function generateProjectMidi(project: MusicProject, options: GenerateMidiOptions): MusicProject {
  console.log('Generating MIDI with params from Gemini:', options);
  return generateSongStructure(project, options.style, options.mood ?? 'chill', options);
}
