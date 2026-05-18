import { applyAiQuantizeStrength, DEFAULT_AI_QUANTIZE_STRENGTH, parseBeatsPerBar } from '../common/midiQuantize';
import { getPrimaryClipsUnmerged, getProjectLength, normalizeArrangement } from '../common/project';
import type {
  ArrangementSection,
  Clip,
  JsonValue,
  MidiClip,
  MidiNoteEvent,
  MusicProject,
  MusicalIntent,
  MusicStyle,
  Track,
  TrackRole,
  TrackType,
  TrackMidiData
} from '../common/types';
import { barsToTicks, midiChannelForTrackType, rebaseClipNotesToClipStart, rebaseNoteTicksToClip, syncClipFields, ticksToBars } from '../common/clips';
import { getTrackClips } from '../common/tracks';
import { defaultInstrumentForTrackType } from '../common/audio';
import {
  arrangementPlanFromTimeline,
  generateArrangementPlan,
  generateSectionLengths,
  type ArrangementPlan,
  type ArrangementSectionPlan
} from '../musicEngine/arrangementEngine';
import { applyGenreAwareGroove, applyGrooveHumanization, deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';
import { applyGrooveProfile } from '../musicEngine/grooveProfile';
import { humanizeMidi, type GrooveTemplate } from './humanizationEngine';
import { applyDensityEnrichment, type EnrichmentConfig } from '../musicEngine/occupancyEnricher';
import { applyTransitionNotes, type TransitionConfig } from '../musicEngine/transitionNoteEngine';
import { applyVelocityArchitecture, type VelocityArchConfig } from '../musicEngine/velocityArchitecture';
import { applyRepetitionMutation, type MutationConfig } from '../musicEngine/repetitionMutationEngine';
import { getDensityProfile, getSectionMultiplier } from '../musicEngine/densityProfiles';
import { createHarmonicContext, type HarmonicContext } from '../musicEngine/harmonicContext';
import { parseMusicalIntentFromUnknown } from './musicPlan';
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
  tablaPatterns,
  worldPercPatterns
} from '../musicTheory';
import { generateSectionInstrumentation } from '../musicEngine/sectionInstrumentation';
import { applyMusicalBrain, buildSongIntent } from '../musicEngine/musicalBrain';
import { applySectionTransitions } from '../musicEngine/sectionTransitions';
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
import {
  getActiveChordAtTime,
  getChordTones as getChordPitchClasses,
  getScalePitchClasses,
  pickMelodicPitchForTime,
  resolvePitchToChordRole,
  type ScaleType
} from '../music/harmonicContext';
import { applySectionHarmonicTransforms } from '../music/harmonicTransform';
import {
  createSectionHarmony,
  getChordAtTime,
  getBarsUntilHarmonicBoundary,
  toPlaybackSnapshot,
  type SectionHarmony
} from '../music/sectionHarmony';
import { applyDropouts } from './dropoutEngine';
import { type TrackPlayOptions, getLoopLength, shouldTrackPlay } from './arrangementActivity';
import {
  selectMelodyPattern,
  selectRhythmPattern,
  selectBassPattern,
  selectAmbientPattern
} from '../music/generators/patternLibrary';
import { generateGlobalMotif, getMotifPitch, getMotifRhythm, type GlobalMotif } from '../music/globalMotif';
import { buildGenerationContext, type GenerationContext } from '../musicEngine/generationContext';
import { buildCompositionPlan, type CompositionPlan } from '../musicEngine/compositionPlan';
import { MotifPropagator } from '../musicEngine/motifPropagator';
import { resolveTrackContinuityTier } from '../musicEngine/trackContinuity';
import { applyTrackMemorySectionVariation } from '../musicEngine/trackMemoryVariation';
import {
  applyGroove,
  genreSectionDensityFactor,
  LOFI_CONFIG,
  resolveGenre,
  type GenreConfig
} from '../musicEngine/genreEngine';
import { applyGenreArrangement, getGenreArrangement } from '../musicEngine/genreArrangement';
import {
  voiceLead as voiceLeadChord,
  chromaticApproach as bassAnticipationApproachTone,
  generateBass as buildBassBarSpec,
  SECTION_RULES,
  barEnergyCurve,
  barExpressiveEnergy
} from '../music/productionMidi';

function logMidiPipelineStage(stage: string, track: Track, clips: readonly MidiClip[]): void {
  const bassLike =
    track.type === 'bass' ||
    track.type === 'sub_bass' ||
    track.type === 'synth_bass' ||
    /\bbass\b/i.test(track.name);
  if (!bassLike) {
    return;
  }
  const total = clips.reduce((n, c) => n + c.notes.length, 0);
  const intro = [...clips].filter((c) => c.section === 'intro').sort((a, b) => a.startBar - b.startBar)[0];
  const introPart = intro
    ? ` intro[start=${intro.startBar} len=${intro.lengthBars ?? intro.length ?? '?'} notes=${intro.notes.length}]`
    : '';
  console.log(
    `[MidiPipeline] ${stage} | "${track.name}" (${track.type}) id=${track.id.slice(0, 8)}… | clips=${clips.length} notes=${total}${introPart}`
  );
}

/**
 * Role mapping for track types to generator categories.
 * Allows TrackOrchestrator to use expressive instrument names (sitar, violin, flute)
 * while MIDI generator knows which generator to use.
 */
type GeneratorRole = 'drum' | 'percussion' | 'bass' | 'harmony' | 'melody' | 'ambient' | 'fx';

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

/** Resolved from user prompt each `generateSongStructure` call; defaults until first run. */
let _genre: GenreConfig = LOFI_CONFIG;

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

/** GenerationContext — carries harmonic plan, motif bank, groove profile, rhythmic DNA across all generators. */
let _genCtx: GenerationContext | null = null;

/** CompositionPlan — flattened per-section plan built from _genCtx, consumed by all track generators. */
let _compositionPlan: CompositionPlan | null = null;

/** MotifPropagator — tracks and evolves motifs across repeated sections. */
let _motifPropagator: MotifPropagator | null = null;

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

/** Carry chord MIDI row across sequential voicings for light voice-leading. */
let _voiceLeadPrevChord: number[] | null = null;

/** Primary lead: verse motif snapshot for optional chorus reuse (musicalIntent.repetitionVsVariation). */
let _verseLeadMotifSnapshot: { notes: MidiNoteEvent[]; sourceBarLength: number } | null = null;

/** Voice leading state carried across sections for smooth chord transitions. */
const _voiceLeadMemory = new Map<TrackType, number[]>();

let _midiNoteUid = 0;
let _midiClipUid = 0;
let _fallbackTrackUid = 0;

function chordRhythmBarsFromHarmonyRhythm(patternLabel: string | undefined): number[] | undefined {
  if (!patternLabel) {
    return undefined;
  }
  const lowered = patternLabel.toLowerCase();
  if (lowered.includes('syncop') || lowered.includes('push')) {
    return [0.75, 1.25, 2, 1];
  }
  if (lowered.includes('half')) {
    return [2];
  }
  if (lowered.includes('whole') || lowered.includes('one chord')) {
    return [4];
  }
  if (lowered.includes('straight') || lowered.includes('on the beat')) {
    return [1];
  }
  return undefined;
}

function applyVoicingMotionToChordRow(voiced: number[], motion: MusicalIntent['voicingMotion']): number[] {
  if (!motion || motion === 'smooth' || voiced.length < 2) {
    return voiced;
  }
  const s = [...voiced].sort((a, b) => a - b);
  if (motion === 'open') {
    const hi = s[s.length - 1] ?? 60;
    return s.map((m, i) => (i === s.length - 1 ? hi + 12 : m));
  }
  if (motion === 'cluster') {
    const mid = s[Math.floor(s.length / 2)] ?? 60;
    return s.map((m) => Math.round(mid + (m - mid) * 0.72));
  }
  return voiced;
}

function advanceVoiceLeadingChord(next: number[], voicingMotion?: MusicalIntent['voicingMotion']): number[] {
  const motion =
    voicingMotion === 'open' ? 'open' : voicingMotion === 'cluster' ? 'cluster' : 'smooth';
  const registerMid =
    next.length > 0 ? next.reduce((s, n) => s + n, 0) / Math.max(1, next.length) : 60;
  const led = voiceLeadChord(_voiceLeadPrevChord, next, registerMid, motion);
  _voiceLeadPrevChord = led.slice().sort((a, b) => a - b);
  return led;
}

interface ArrangementSectionConfig {
  id: string;
  section: ArrangementSection;
  barStart: number;
  barLength: number;
  /**
   * When this config is a per-loop fragment, the parent section's first bar in the arrangement (1-based).
   * Used so intro "sparse first bars" skips only the true start of the intro, not the first bar of every tile.
   */
  sectionRootStartBar?: number;
}

function shouldSkipIntroSparseBar(section: ArrangementSectionConfig, barTime: number, firstBarsToSkip: number): boolean {
  if (section.section !== 'intro' || firstBarsToSkip <= 0) {
    return false;
  }
  const rootStart = section.sectionRootStartBar ?? section.barStart;
  const introBarOrdinal0 = barTime - (rootStart - 1);
  return introBarOrdinal0 >= 0 && introBarOrdinal0 < firstBarsToSkip;
}

interface DrumPatternRecipe {
  kick?: number[];
  snare?: number[];
  hat?: number[];
  ghostSnare?: number[];
  swing?: number;
}

/** Recipe `drumPattern` from AI/metadata must not replace lanes with empty arrays — that silences the kit entirely. */
function mergeRecipeDrumPattern(
  generated: DrumPatternRecipe,
  recipe?: DrumPatternRecipe | null
): { kick: number[]; snare: number[]; hat: number[]; ghostSnare: number[]; swing: number } {
  const gKick = generated.kick ?? [];
  const gSnare = generated.snare ?? [];
  const gHat = generated.hat ?? [];
  const gGhost = generated.ghostSnare ?? [];
  const gSwing = typeof generated.swing === 'number' ? generated.swing : 0.08;
  if (!recipe) {
    return { kick: gKick, snare: gSnare, hat: gHat, ghostSnare: gGhost, swing: gSwing };
  }
  return {
    kick: Array.isArray(recipe.kick) && recipe.kick.length > 0 ? recipe.kick : gKick,
    snare: Array.isArray(recipe.snare) && recipe.snare.length > 0 ? recipe.snare : gSnare,
    hat: Array.isArray(recipe.hat) && recipe.hat.length > 0 ? recipe.hat : gHat,
    ghostSnare: Array.isArray(recipe.ghostSnare) && recipe.ghostSnare.length > 0 ? recipe.ghostSnare : gGhost,
    swing: typeof recipe.swing === 'number' ? recipe.swing : gSwing
  };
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
  harmonyRhythmPattern?: string;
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
  /** Unique token injected by projectComposer per user action. */
  generationToken?: string;
  /** Raw user text for genre resolution (e.g. punjabi / lofi keywords). */
  userPrompt?: string;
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
  /** Beats per bar from project time signature; used for post-humanize AI quantize. */
  beatsPerBar: number;
  /** From create_song `musicalIntent` — expressive targets for melody/harmony/humanize. */
  musicalIntent?: MusicalIntent;
  genre: GenreConfig;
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
  drums: { name: 'Drums', color: '#9a8678', volume: -3, pan: 0, template: 'hiphop', noteDensity: 0.7, intensity: 0.82, drumComplexity: 0.72, registerHint: 'mid' },
  percussion: { name: 'Percussion', color: '#8f7f6f', volume: -8, pan: 0.12, template: 'hiphop', noteDensity: 0.54, intensity: 0.66, drumComplexity: 0.62, registerHint: 'mid' },
  bass: { name: 'Bass', color: '#6b87a8', volume: -4, pan: 0, template: 'lofi', noteDensity: 0.54, intensity: 0.72, registerHint: 'low' },
  piano: { name: 'Piano', color: '#979063', volume: -5, pan: -0.12, template: 'lofi', noteDensity: 0.6, intensity: 0.76, registerHint: 'mid' },
  pads: { name: 'Pads', color: '#7580a8', volume: -7, pan: 0.14, template: 'lofi', noteDensity: 0.42, intensity: 0.66, registerHint: 'mid' },
  lead: { name: 'Lead', color: '#957fa8', volume: -7, pan: 0.02, template: 'hiphop', noteDensity: 0.52, intensity: 0.78, registerHint: 'high' },
  guitar: { name: 'Guitar', color: '#97866a', volume: -7, pan: -0.18, template: 'lofi', noteDensity: 0.5, intensity: 0.68, registerHint: 'mid' },
  synth: { name: 'Synth', color: '#7a84a8', volume: -7, pan: 0.12, template: 'lofi', noteDensity: 0.48, intensity: 0.68, registerHint: 'mid' },
  strings: { name: 'Strings', color: '#6d978b', volume: -6, pan: 0.1, template: 'cinematic', noteDensity: 0.44, intensity: 0.78, registerHint: 'high' },
  ambient: { name: 'Ambient', color: '#6a9388', volume: -11, pan: 0.18, template: 'cinematic', noteDensity: 0.22, intensity: 0.48, registerHint: 'high' },
  vocals: { name: 'Vocals', color: '#8a8298', volume: -5, pan: 0.03, template: 'lofi', noteDensity: 0.4, intensity: 0.64, registerHint: 'high' },
  fx: { name: 'FX', color: '#6e9684', volume: -10, pan: 0.2, template: 'cinematic', noteDensity: 0.24, intensity: 0.46, registerHint: 'high' },
  other: { name: 'Track', color: '#798088', volume: -6, pan: 0, template: 'lofi', noteDensity: 0.5, intensity: 0.6, registerHint: 'mid' }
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
    ...(typeof midiData?.harmonyRhythmPattern === 'string' ? { harmonyRhythmPattern: midiData.harmonyRhythmPattern } : {}),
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
    ...(typeof project.metadata.harmonyRhythmPattern === 'string' ? { harmonyRhythmPattern: project.metadata.harmonyRhythmPattern } : {}),
    ...(typeof project.metadata.chordStyle === 'string' ? { chordStyle: project.metadata.chordStyle } : {}),
    ...(typeof project.metadata.bassStyle === 'string' ? { bassStyle: project.metadata.bassStyle } : {}),
    ...(typeof project.metadata.padStyle === 'string' ? { padStyle: project.metadata.padStyle } : {}),
    ...(typeof project.metadata.melodyIdea === 'string' ? { melodyIdea: project.metadata.melodyIdea } : {}),
    ...(project.metadata.drumPattern && typeof project.metadata.drumPattern === 'object' ? { drumPattern: project.metadata.drumPattern as DrumPatternRecipe } : {}),
    ...(project.metadata.velocityProfile && typeof project.metadata.velocityProfile === 'object' ? { velocityProfile: project.metadata.velocityProfile as VelocityProfileRecipe } : {}),
    ...(project.metadata.sections && typeof project.metadata.sections === 'object' ? { sections: project.metadata.sections as Partial<Record<ArrangementSection, SectionRecipe>> } : {})
  };
}

export function parseKey(key: string): { tonic: string; isMinor: boolean } {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonic = NOTE_TO_SEMITONE[tonicRaw ?? 'A'] !== undefined ? tonicRaw ?? 'A' : 'A';
  const isMinor = modeRaw?.toLowerCase().includes('minor') ?? true;
  return { tonic, isMinor };
}

/** Timeline + chord list for synchronous clip generation subtree. */
let _clipSectionHarmony: SectionHarmony | null = null;

/** Active chord at absolute song bar (`note.time`); prefers rhythm-aware schedule when clipped. */
function clipChordSymbolAt(barTimeAbsolute: number, progression: readonly string[], fallback: string): string {
  const h = _clipSectionHarmony;
  if (h && h.chords.length > 0) {
    return getChordAtTime(barTimeAbsolute, h);
  }
  if (!progression.length) {
    return fallback;
  }
  const ix = Math.floor(barTimeAbsolute) % progression.length;
  return progression[ix] ?? progression[0] ?? fallback;
}

function clipMelodicHarmonicWidth(noteTimeBarsAbsolute: number): number {
  const h = _clipSectionHarmony;
  if (h && h.timeline.length > 0) {
    return getBarsUntilHarmonicBoundary(noteTimeBarsAbsolute, h);
  }
  return 1;
}

function midiToPitch(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${noteNames[((midi % 12) + 12) % 12] ?? 'C'}${Math.floor(midi / 12) - 1}`;
}

function nextStableNoteEntityId(kind: string, ...keyParts: Array<string | number>): string {
  _midiNoteUid += 1;
  return hashStableMidiId(`${_genToken}:${kind}:${_midiNoteUid}:${keyParts.join(':')}`);
}

function note(midi: number, time: number, duration: number, velocity: number): MidiNoteEvent {
  const stable = nextStableNoteEntityId('n', midi, time, velocity);
  return {
    id: stable,
    midi,
    pitch: midi,
    time,
    duration,
    velocity: clamp(velocity, 0.12, 1),
    startTick: barsToTicks(time),
    durationTicks: Math.max(1, barsToTicks(duration)),
    channel: 0
  };
}

export function clampGeneratedClipsNoteRange(
  clips: MidiClip[],
  minNote?: number,
  maxNote?: number
): MidiClip[] {
  if (typeof minNote !== 'number' || typeof maxNote !== 'number' || minNote > maxNote) {
    return clips;
  }
  return clips.map((clip) => ({
    ...clip,
    notes: clip.notes.map((n) => {
      const midi = clamp(n.midi, minNote, maxNote);
      return midi === n.midi ? n : { ...n, midi, pitch: midi };
    })
  }));
}

function leadDensityForEngine(
  state: TrackGenerationState,
  section: ArrangementSection,
  intent?: MusicalIntent
): 'low' | 'medium' | 'high' {
  let n = state.noteDensity;
  if (intent?.melodicRole === 'hook') {
    n = Math.max(n, 0.64);
  }
  if (intent?.melodicRole === 'ambient') {
    n = Math.min(n, 0.42);
  }
  if (intent?.chordToneBias !== undefined) {
    n = n * 0.86 + intent.chordToneBias * 0.14;
  }
  if (section === 'chorus') {
    n = Math.min(1, n * 1.06);
  }
  if (section === 'intro' || section === 'outro') {
    n = Math.min(n, 0.58);
  }
  return n >= 0.7 ? 'high' : n >= 0.4 ? 'medium' : 'low';
}

function remapChorusLeadFromVerse(
  verseNotes: MidiNoteEvent[],
  verseBarLength: number,
  chorusSection: ArrangementSectionConfig,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  intent: MusicalIntent | undefined,
  genSeed: string
): MidiNoteEvent[] {
  if (verseNotes.length === 0) {
    return verseNotes;
  }
  const scaleType: ScaleType = key.isMinor ? 'minor' : 'major';
  const scalePitchClasses = getScalePitchClasses(key.tonic, scaleType);
  const scaleT = Math.max(0.25, chorusSection.barLength / Math.max(1, verseBarLength));
  let prev = verseNotes[0]?.midi ?? 60;
  return verseNotes.map((src, i) => {
    const tScaled = src.time * scaleT;
    const timeBars = (tScaled / 4) % Math.max(1, chorusSection.barLength);
    const nextMidi = pickMelodicPitchForTime({
      chordProgression: progression,
      time: chorusSection.barStart - 1 + timeBars,
      previousPitch: prev,
      scalePitchClasses,
      tonic: key.tonic,
      isMinor: key.isMinor,
      seed: `${genSeed}:chorusReuse:${i}`,
      barsPerChord: clipMelodicHarmonicWidth(chorusSection.barStart - 1 + timeBars),
      ...(intent?.chordToneBias !== undefined ? { chordTonePreference: intent.chordToneBias } : {}),
      ...(intent?.melodicContour !== undefined ? { melodicContourHint: intent.melodicContour } : {})
    });
    prev = nextMidi;
    const dur = clamp(src.duration * (scaleT > 1.15 ? 1 : scaleT < 0.9 ? 1 / Math.sqrt(scaleT) : 1), 0.08, 3.5);
    return note(nextMidi, tScaled, dur, clamp((src.velocity ?? 0.72) * 1.06, 0.12, 1));
  });
}

function hashStableMidiId(parts: string): string {
  let hash = 2166136261;
  for (let i = 0; i < parts.length; i += 1) {
    hash ^= parts.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `nte-${((hash >>> 0).toString(16)).padStart(8, '0')}`;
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

function splitChordSlashSymbol(symbol: string): { main: string; bass?: string } {
  const trimmed = symbol.trim();
  const idx = trimmed.lastIndexOf('/');
  if (idx <= 0) {
    return { main: trimmed };
  }
  const bassPart = trimmed.slice(idx + 1).trim();
  if (!/^[A-G](?:#|b)?$/i.test(bassPart)) {
    return { main: trimmed };
  }
  return { main: trimmed.slice(0, idx).trim(), bass: bassPart };
}

/** Root MIDI of chord symbol ignoring slash inversion (harmonic root for bass logic). */
function chordSymbolHarmonicRootMidi(symbol: string, key: ReturnType<typeof parseKey>, octave: number): number {
  const { main } = splitChordSlashSymbol(symbol);
  const rootMatch = main.match(/^([A-G](?:#|b)?)/i);
  const rootToken = rootMatch?.[1] ?? key.tonic;
  const rootName =
    rootToken.length > 0 ? rootToken[0]!.toUpperCase() + rootToken.slice(1) : key.tonic;
  return 12 * (octave + 1) + (NOTE_TO_SEMITONE[rootName] ?? NOTE_TO_SEMITONE[key.tonic] ?? 9);
}

function parseChordSymbol(symbol: string, key: ReturnType<typeof parseKey>, octave: number): number[] {
  const { main, bass } = splitChordSlashSymbol(symbol);
  const rootMatch = main.match(/^([A-G](?:#|b)?)/i);

  const fallbackVoicing = (): number[] => {
    const root = getRootMidi(key.tonic, octave);
    return [root, root + (key.isMinor ? 3 : 4), root + 7];
  };

  if (!rootMatch) {
    return fallbackVoicing();
  }

  const rootToken = rootMatch[1] ?? key.tonic;
  const rootName =
    rootToken.length > 0 ? rootToken[0]!.toUpperCase() + rootToken.slice(1) : key.tonic;
  const rootMidi = 12 * (octave + 1) + (NOTE_TO_SEMITONE[rootName] ?? NOTE_TO_SEMITONE[key.tonic] ?? 9);

  let tail = main.slice(rootMatch[0]?.length ?? 0);

  const isHalfDim = /^m7b5/i.test(tail);
  if (isHalfDim) {
    const voiced = [rootMidi, rootMidi + 3, rootMidi + 6, rootMidi + 10];
    if (bass) {
      const bn = bass[0]?.toUpperCase() + bass.slice(1);
      const bpc = NOTE_TO_SEMITONE[bn];
      if (bpc !== undefined) {
        voiced.unshift(12 * octave + bpc);
      }
    }
    return voiced.sort((a, b) => a - b);
  }

  const tokenMatch = tail.match(
    /^(maj9|maj7|maj|min|dim7|dim|aug|m11|m9|m7|m|sus4|sus2|add9|add|11|13|9|7)?([#b]9)?$/i
  );
  const qualityTok = (tokenMatch?.[1] ?? '').toLowerCase();
  const alt9 = tokenMatch?.[2] ?? '';

  let minor = false;
  let dim = false;
  let aug = false;
  let sus2 = false;
  let sus4 = false;
  let major7 = false;
  let seventh = false;
  let ninth = false;
  let eleventh = false;
  let thirteenth = false;

  if (qualityTok === 'maj9') {
    major7 = true;
    ninth = true;
  } else if (qualityTok === 'maj7') {
    major7 = true;
  } else if (qualityTok === 'maj') {
    /* major triad label — extensions add color */
  } else if (qualityTok === 'm11') {
    minor = true;
    seventh = true;
    ninth = true;
    eleventh = true;
  } else if (qualityTok === 'm9') {
    minor = true;
    seventh = true;
    ninth = true;
  } else if (qualityTok === 'm7') {
    minor = true;
    seventh = true;
  } else if (qualityTok === 'm') {
    minor = true;
  } else if (qualityTok === 'min') {
    minor = true;
  } else if (qualityTok === 'dim7' || qualityTok === 'dim') {
    dim = true;
    seventh = qualityTok === 'dim7';
  } else if (qualityTok === 'aug') {
    aug = true;
  } else if (qualityTok === 'sus2') {
    sus2 = true;
  } else if (qualityTok === 'sus4') {
    sus4 = true;
  } else if (qualityTok === 'add9' || qualityTok === 'add') {
    ninth = true;
  } else if (qualityTok === '13') {
    seventh = true;
    ninth = true;
    eleventh = true;
    thirteenth = true;
  } else if (qualityTok === '11') {
    seventh = true;
    ninth = true;
    eleventh = true;
  } else if (qualityTok === '9') {
    seventh = true;
    ninth = true;
  } else if (qualityTok === '7') {
    seventh = true;
  }

  tail = tail.slice(tokenMatch?.[0]?.length ?? 0);
  const extDigits = tail.match(/^(\d+)/);
  if (extDigits) {
    const ext = Number(extDigits[1]);
    if (!Number.isNaN(ext)) {
      if (ext >= 13) {
        seventh = true;
        ninth = true;
        eleventh = true;
        thirteenth = true;
      } else if (ext >= 11) {
        seventh = true;
        ninth = true;
        eleventh = true;
      } else if (ext >= 9) {
        seventh = true;
        ninth = true;
      } else if (ext >= 7 && !major7 && !minor) {
        seventh = true;
      } else if (ext >= 7 && minor) {
        seventh = true;
      }
    }
  }

  const notes: number[] = [];
  if (dim && seventh) {
    notes.push(0, 3, 6, 9);
  } else if (dim) {
    notes.push(0, 3, 6);
  } else if (aug) {
    notes.push(0, 4, 8);
  } else if (sus2) {
    notes.push(0, 2, 7);
  } else if (sus4) {
    notes.push(0, 5, 7);
  } else if (minor) {
    notes.push(0, 3, 7);
  } else {
    notes.push(0, 4, 7);
  }

  if (seventh || major7 || ninth || eleventh || thirteenth) {
    if (major7) {
      notes.push(11);
    } else if (minor && !dim) {
      notes.push(10);
    } else if (!dim) {
      notes.push(10);
    }
  }
  if (ninth) {
    notes.push(14);
  }
  if (eleventh) {
    notes.push(17);
  }
  if (thirteenth) {
    notes.push(21);
  }
  if (alt9 === '#9') {
    notes.push(15);
  } else if (alt9 === 'b9') {
    notes.push(13);
  }
  if (/#9/i.test(main)) {
    notes.push(15);
  }

  let voiced = [...new Set(notes)]
    .sort((a, b) => a - b)
    .map((interval) => rootMidi + interval);

  if (/\bmaj7\b/i.test(symbol) && !major7 && voiced.includes(rootMidi + 10)) {
    voiced = voiced.map((m) => (m === rootMidi + 10 ? rootMidi + 11 : m));
  }

  if (bass) {
    const bn = bass[0]?.toUpperCase() + bass.slice(1);
    const bpc = NOTE_TO_SEMITONE[bn];
    if (bpc !== undefined) {
      voiced.unshift(12 * octave + bpc);
    }
  }

  return voiced.sort((a, b) => a - b);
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
      barStart: section.startBar,
      barLength: section.length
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
    const barLength = Math.max(0, Math.round(configuredLength ?? defaults[section] ?? 0));

    if (barLength <= 0) {
      continue;
    }

    arrangement.push({ id: `section-${arrangement.length + 1}-${section}`, section, barStart, barLength });
    barStart += barLength;
  }

  if (arrangement.length === 0) {
    arrangement.push({ id: 'section-1-verse', section: 'verse', barStart: 1, barLength: Math.max(8, project.durationBars ?? getProjectLength(project)) });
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

  _fallbackTrackUid += 1;
  return {
    id: hashStableMidiId(`${_genToken}:fallbackTrack:${_fallbackTrackUid}:${type}`),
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
  const parsedMusicalIntent = parseMusicalIntentFromUnknown(project.metadata.musicalIntent);

  let harmonicStyle: TrackGenerationState['harmonicStyle'] =
    _templateChordComplexity > 0.6
      ? 'jazzy'
      : track.midiData?.harmonicStyle === 'jazzy'
        ? 'jazzy'
        : options.harmonicStyle === 'jazzy' || project.metadata.harmonicStyle === 'jazzy'
          ? 'jazzy'
          : 'standard';

  const g = _genre;
  if (g.chordStyle === 'jazzy') {
    harmonicStyle = 'jazzy';
  } else if (g.chordStyle === 'folk' || g.chordStyle === 'simple' || g.chordStyle === 'ambient') {
    const forceJazzy =
      track.midiData?.harmonicStyle === 'jazzy' ||
      options.harmonicStyle === 'jazzy' ||
      project.metadata.harmonicStyle === 'jazzy';
    if (!forceJazzy) {
      harmonicStyle = 'standard';
    }
  }

  return {
    style: track.midiData?.template ?? options.style,
    mood: (track.midiData?.mood ?? options.mood ?? project.metadata.mood ?? 'chill') as TrackGenerationState['mood'],
    emotionMood,
    harmonicStyle,
    intensity: normalizeNumber(track.midiData?.intensity, options.intensity ?? 0.72),
    noteDensity: normalizeNumber(track.midiData?.noteDensity, options.noteDensity ?? 0.58),
    drumComplexity: normalizeNumber(track.midiData?.drumComplexity, options.drumComplexity ?? 0.56),
    octaveShift: 0,
    registerHint: track.midiData?.registerHint === 'low' || track.midiData?.registerHint === 'mid' || track.midiData?.registerHint === 'high'
      ? track.midiData.registerHint
      : 'mid',
    recipe: trackRecipe,
    bpm: project.bpm ?? 120,
    beatsPerBar: parseBeatsPerBar(project.timeSignature),
    ...(parsedMusicalIntent ? { musicalIntent: parsedMusicalIntent } : {}),
    genre: g
  };
}

function patchGenerationState(track: Track, changes: Record<string, unknown>): TrackGenerationState {
  const trackRecipe = mergeRecipe(
    recipeFromMidiData(track.midiData, track.type),
    recipePatchFromChanges(changes, track.type)
  );
  const emotionMood = getEffectiveMood(track, track.id);

  return {
    style: (track.midiData?.template ?? 'lofi') as MusicStyle,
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
    beatsPerBar: parseBeatsPerBar(
      typeof changes.timeSignature === 'string' ? changes.timeSignature : undefined
    ),
    genre: _genre
  };
}

function arrangementProfile(plan: ArrangementPlan, section: ArrangementSectionConfig): ArrangementProfile | undefined {
  const byTimeline = plan.sections.find(
    (entry) =>
      typeof (entry as ArrangementSectionPlan).barStart === 'number' &&
      (entry as ArrangementSectionPlan).barStart === section.barStart
  );
  if (byTimeline) {
    return byTimeline as ArrangementProfile;
  }
  return plan.sections.find((entry) => entry.section === section.section);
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
    const droppablePool = optionalPool.filter((trackType) => resolveTrackContinuityTier({ type: trackType }) !== 'foundation');

    if (droppablePool.length > 0) {
      const dropIndex = Math.floor(deterministicRange(`${seed}:drop`, 0, droppablePool.length - 0.001));
      const toDrop = droppablePool[dropIndex];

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
  const targetIntensity = profile?.intensity ?? defaults.intensity ?? base.intensity;
  const targetDensity = profile?.noteDensity ?? defaults.noteDensity ?? base.noteDensity;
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
  let scaledNoteDensity = clamp(effectiveNoteDensity * clamp(energyFactor, 0.72, 1.12), 0.1, 1);
  let scaledDrumComplexity = clamp(drumComplexity * clamp(energyFactor, 0.72, 1.12), 0.1, 1);

  const genreDensity = genreSectionDensityFactor(section, base.genre);
  scaledNoteDensity = clamp(scaledNoteDensity * genreDensity, 0.08, 1);
  scaledDrumComplexity = clamp(scaledDrumComplexity * genreDensity, 0.08, 1);

  const baseVelocityScale = configured.velocityScale ?? defaults.velocityScale ?? clamp(0.76 + intensity * 0.38, 0.72, 1.18);
  let velocityScale = clamp(baseVelocityScale * energyFactor, 0.28, 1.32);
  velocityScale = clamp(velocityScale * (0.55 + 0.45 * genreDensity), 0.22, 1.32);
  
  // Apply template swing amount (Phase B: template influences groove)
  const templateSwingInfluence = _templateSwing * 0.5;
  const sectionBaseSwing = sectionSwing(section, intensity, scaledNoteDensity);
  const genreSwingBars = base.genre.swing * 0.4;
  const swing = clamp(sectionBaseSwing + templateSwingInfluence + genreSwingBars, 0, 0.45);
  
  const drumPattern = base.recipe.drumPattern
    ? { ...base.recipe.drumPattern, swing }
    : { swing };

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
      ...(velocityProfile ? { velocityProfile } : {})
    })
  };
}

function createClip(
  section: ArrangementSectionConfig,
  pattern: string,
  notes: MidiNoteEvent[],
  midiChannel: number
): MidiClip {
  _midiClipUid += 1;
  const rebased = rebaseClipNotesToClipStart(notes, section.barStart, midiChannel);
  return syncClipFields({
    id: hashStableMidiId(`${_genToken}:clip:${_midiClipUid}:${section.barStart}:${section.section}:${pattern}`),
    trackId: '',
    sectionId: section.id,
    startBar: section.barStart,
    lengthBars: section.barLength,
    section: section.section,
    pattern,
    notes: rebased,
    updatedAt: '1970-01-01T00:00:00.000Z'
  });
}

/**
 * Some generators emit onset times aligned to `[0 … barLen)` instead of timeline bar indices.
 * If every hit lies strictly before this clip\'s timeline anchor and still fits `[anchor, anchor+len)`,
 * shift by `anchor - mn` once (covers 0-origin and "starts at beat 2" authoring bugs).
 */
function anchorStripLocalNotesToTimeline(section: ArrangementSectionConfig, notes: MidiNoteEvent[]): MidiNoteEvent[] {
  if (notes.length === 0) {
    return notes;
  }
  const anchorBar = Math.max(0, section.barStart - 1);
  if (anchorBar < 1e-6) {
    return notes;
  }
  const tol = 1e-4;
  const mn = Math.min(...notes.map((n) => n.time));
  const mx = Math.max(...notes.map((n) => n.time));
  if (mn >= anchorBar - tol) {
    return notes;
  }
  const delta = anchorBar - mn;
  if (mx + delta > anchorBar + section.barLength + tol) {
    return notes;
  }
  return notes.map((n, i) =>
    rebaseNoteTicksToClip(
      {
        ...n,
        id: nextStableNoteEntityId('anch', Number((n.time + delta).toFixed(5)), n.midi, i),
        time: Number((n.time + delta).toFixed(5))
      },
      section.barStart
    )
  );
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
      result.push(
        rebaseNoteTicksToClip(
          {
            ...src,
            id: nextStableNoteEntityId('tile', nextTime, src.midi, loopStart),
            time: nextTime,
            duration: Math.max(0.05, Math.min(src.duration, maxDuration))
          },
          section.barStart
        )
      );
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
  notes = anchorStripLocalNotesToTimeline(section, notes);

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
  return step / 4;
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
  harmonicStyle: TrackGenerationState['harmonicStyle'],
  genreChordStyle?: GenreConfig['chordStyle']
): number[] {
  const uniqueNotes = [...new Set(chord)].sort((left, right) => left - right);
  let safeChord = uniqueNotes.length > 0 ? uniqueNotes : [48, 52, 55];

  const triadPrefer =
    genreChordStyle === 'folk' || genreChordStyle === 'simple' || genreChordStyle === 'ambient';
  if (triadPrefer) {
    safeChord = safeChord.slice(0, Math.min(3, safeChord.length));
  }

  const jazzyVoice = harmonicStyle === 'jazzy' || genreChordStyle === 'jazzy';
  const triadCeil = genreChordStyle === 'jazzy' ? 0.38 : 0.5;

  if (intensity < triadCeil) {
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

  return jazzyVoice ? spread : spread.filter((_, index) => index !== 1 || intensity > 0.92);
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
  if (_genCtx && _genCtx.motifBank[section]) {
    const motifEntry = _genCtx.motifBank[section]!;
    const octaveOffset = getSectionOctaveOffset(section);
    return motifEntry.intervals.map((d) => d + (octaveOffset * 12));
  }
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

/** Punjabi hook DNA: same 2-bar cell, quarter-grid, high repetition — not lo-fi phrase mutation. */
function generatePunjabiMelodicMotif(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackFlavor: 'piano' | 'lead'
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const repeatBars = 2;
  const octave = trackFlavor === 'piano' ? 4 : 5;
  const hookRhythm = [0, 1, 2, 3];

  for (let phraseBar = 0; phraseBar < section.barLength; phraseBar += repeatBars) {
    const phraseLength = Math.min(repeatBars, section.barLength - phraseBar);
    const motifAbsBar = section.barStart - 1 + phraseBar;
    const symbol = clipChordSymbolAt(motifAbsBar, progression, `${key.tonic}m`);
    const chordNotes = parseChordSymbol(symbol, key, octave);
    const cell = chordNotes.length >= 3 ? [chordNotes[0]!, chordNotes[1]!, chordNotes[2]!] : chordNotes;
    if (cell.length === 0) {
      continue;
    }
    const leadLift = trackFlavor === 'lead' ? 12 : 0;

    hookRhythm.forEach((beatOffset, index) => {
      if (beatOffset >= phraseLength) {
        return;
      }
      const midi = (cell[index % cell.length] ?? cell[0]!) + leadLift;
      const noteTime = section.barStart - 1 + phraseBar + beatOffset;
      const noteVel = clamp(0.52 + state.intensity * 0.22 - index * 0.02, 0.38, 0.94);
      notes.push(note(midi, noteTime, 0.18, noteVel));
    });
  }

  return notes;
}

/** Lo-fi motif DNA: phrase-based architecture with contour, call-response, chord-tone targeting. */
function generateLofiMelodicMotif(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackFlavor: 'piano' | 'lead'
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = trackFlavor === 'piano' ? 4 : 5;
  const baseVelocity = trackFlavor === 'piano' ? 0.46 : 0.58;
  let densityFactor = MELODY_SECTION_DENSITY[section.section] ?? 0.6;
  if (state.genre.melodyStyle === 'sparse') {
    densityFactor *= 0.74;
  } else if (state.genre.melodyStyle === 'hooky') {
    densityFactor *= 1.06;
  }
  densityFactor = clamp(densityFactor, 0.14, 1.08);

  const phraseLengthBars = section.section === 'chorus' || state.genre.melodyStyle === 'hooky' ? 4 : 2;
  const leadLift = trackFlavor === 'lead' ? 12 : 0;

  const sectionOctaveOffset = getSectionOctaveOffset(section.section) * 12;

  const contourMap: Record<string, (phraseLen: number, noteIdx: number, totalNotes: number) => number> = {
    ascending: (_, i, t) => i / Math.max(t - 1, 1),
    descending: (_, i, t) => 1 - i / Math.max(t - 1, 1),
    arch: (pl, i, t) => {
      const mid = Math.floor(t / 2);
      return i <= mid ? i / Math.max(mid, 1) : 1 - (i - mid) / Math.max(t - mid - 1, 1);
    },
    wave: (pl, i, t) => {
      const waveLen = Math.max(2, Math.floor(t / 3));
      return Math.sin((i % waveLen) / waveLen * Math.PI);
    },
    jagged: (_, i, t) => (i % 2 === 0 ? 0.8 : 0.2)
  };

  const getContour = (): keyof typeof contourMap => {
    if (_genCtx && _genCtx.motifBank[section.section]) {
      const planned = _genCtx.motifBank[section.section]!.contour.shape;
      if (contourMap[planned]) return planned;
    }
    const r = deterministicUnit(`${_genToken}:mel-contour:${section.section}`);
    if (section.section === 'chorus') return r < 0.4 ? 'ascending' : r < 0.7 ? 'arch' : 'wave';
    if (section.section === 'intro' || section.section === 'outro') return r < 0.5 ? 'descending' : 'wave';
    return r < 0.33 ? 'arch' : r < 0.66 ? 'ascending' : 'wave';
  };

  for (let phraseBar = 0; phraseBar < section.barLength; phraseBar += phraseLengthBars) {
    const phraseLen = Math.min(phraseLengthBars, section.barLength - phraseBar);
    const phraseIndex = Math.floor(phraseBar / Math.max(phraseLengthBars, 1));
    const isCall = phraseIndex % 2 === 0;
    const isResponse = !isCall && phraseIndex > 0;

    const motif = getSectionMotif(section.section);
    let workingMotif = [...motif];

    if (isResponse) {
      const seqInterval = deterministicUnit(`${_genToken}:mel-seq:${section.section}:${phraseIndex}`) > 0.6 ? 2 : -2;
      workingMotif = motif.map((d) => d + seqInterval);
    }

    if (densityFactor < 0.4 && workingMotif.length > 2) {
      workingMotif = workingMotif.slice(0, 2);
    }

    const contour = getContour();
    const contourFn = contourMap[contour] ?? contourMap.arch!;

    const motifAbsBar = section.barStart - 1 + phraseBar;
    const symbol = clipChordSymbolAt(motifAbsBar, progression, `${key.tonic}m7`);
    const chordNotes = parseChordSymbol(symbol, key, octave);
    const source = chordNotes.length > 0
      ? chordNotes
      : [getRootMidi(key.tonic, octave), getRootMidi(key.tonic, octave) + 4, getRootMidi(key.tonic, octave) + 7];

    const rhythmShape = pickVariation(MELODY_RHYTHM_SHAPES, _genToken, `rhythm:${trackFlavor}:${section.section}:${phraseBar}`);

    const totalNotes = Math.min(workingMotif.length, rhythmShape.length);

    for (let ni = 0; ni < totalNotes; ni++) {
      const beatOffset = rhythmShape[ni] ?? ni * 0.5;
      if (beatOffset >= phraseLen) break;

      if (densityFactor < 1.0 && deterministicUnit(`${_genToken}:density:${section.section}:${phraseBar}:${ni}`) > densityFactor) {
        continue;
      }

      const degree = Math.abs(workingMotif[ni % workingMotif.length] ?? 0) % Math.max(source.length, 1);
      let midi = source[degree] ?? source[0] ?? 60;
      midi += leadLift;
      midi += sectionOctaveOffset;

      const contourOffset = contourFn(phraseLen, ni, totalNotes);
      if (contourOffset > 0.7) {
        midi += 7;
      } else if (contourOffset < 0.2) {
        midi -= deterministicUnit(`${_genToken}:mel-low:${section.section}:${phraseBar}:${ni}`) > 0.5 ? 5 : 0;
      }

      if (phraseIndex > 0 && deterministicUnit(`${_genToken}:phrase-octave:${section.section}:${phraseIndex}`) > 0.7) {
        midi += 12;
      }

      const isApproach = ni > 0 && ni === totalNotes - 1 && deterministicUnit(`${_genToken}:mel-app:${section.section}:${phraseBar}:${ni}`) > 0.55;
      if (isApproach && source.length > 0) {
        const targetDegree = Math.abs(workingMotif[0] ?? 0) % Math.max(source.length, 1);
        midi = source[targetDegree] ?? source[0] ?? 60;
        midi += leadLift;
      }

      const noteTime = section.barStart - 1 + phraseBar + beatOffset;
      const noteVel = clamp(baseVelocity + state.intensity * 0.1 - ni * 0.02, 0.24, 0.86);
      notes.push(note(midi, noteTime, 0.25, noteVel));

      if (section.section === 'chorus' && trackFlavor === 'lead') {
        notes.push(note(midi - 12, noteTime, 0.25, clamp(noteVel * 0.58, 0.18, 0.66)));
      }
    }
  }

  return notes;
}

function generateMelodicMotif(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackFlavor: 'piano' | 'lead'
): MidiNoteEvent[] {
  switch (state.genre.id) {
    case 'punjabi':
      return generatePunjabiMelodicMotif(section, state, key, progression, trackFlavor);
    case 'lofi':
    default:
      return generateLofiMelodicMotif(section, state, key, progression, trackFlavor);
  }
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

/** Prefer 3rd-ish / color tones as per-bar melodic anchors (chord-tone-forward). */
function chordToneTargetMidi(
  voicedChord: number[],
  harmonicStyle: TrackGenerationState['harmonicStyle'],
  seed: string
): number {
  const v = [...voicedChord].sort((a, b) => a - b);
  if (v.length === 0) {
    return 60;
  }
  const u = deterministicUnit(`${seed}:ct-pick`);
  if (harmonicStyle === 'jazzy') {
    const idx =
      u > 0.52
        ? Math.min(v.length - 1, Math.floor(v.length * 0.62))
        : Math.min(v.length - 1, Math.floor(v.length * 0.38));
    return v[idx] ?? v[0] ?? 60;
  }
  const idx = Math.min(v.length - 1, Math.max(1, Math.floor(u * (v.length - 0.001))));
  return v[idx] ?? v[v.length - 1] ?? 60;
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
  const degreeCacheKey = `${_genToken}:phrase-deg:${section.section}:${section.sectionRootStartBar ?? section.barStart}`;
  let phraseDegrees = buildPhraseDegrees(section.section, Math.floor(phraseStartBar / 4), attempt);
  if (phraseStartBar === 0) {
    SECTION_PHRASE_MOTIF_DEGREE_CACHE.set(degreeCacheKey, [...phraseDegrees]);
  } else if (phraseStartBar >= 4) {
    const seedDeg = SECTION_PHRASE_MOTIF_DEGREE_CACHE.get(degreeCacheKey);
    if (seedDeg?.length) {
      phraseDegrees = seedDeg.map((d, i) => {
        const flip = deterministicUnit(melodySeedKey(section.section, phraseStartBar, attempt, 'motif-ret', i));
        let v = ((d % 7) + 7) % 7;
        if (flip > 0.74) {
          v =
            (v +
              (deterministicUnit(melodySeedKey(section.section, phraseStartBar, attempt, 'motif-ret-d', i)) > 0.5 ? 1 : -1) +
              7) %
            7;
        }
        return v;
      });
    }
  }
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
    const melodicExpr = barExpressiveEnergy(Math.max(0, phraseStartBar + localBar));
    const symbol = clipChordSymbolAt(actualStart, progression, `${key.tonic}m7`);
    const chord = parseChordSymbol(symbol, key, profile.baseOctave);
    const voicedChord = voiceChord(
      chord,
      clamp(state.intensity + profile.energyLift, 0.1, 1),
      melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'voice'),
      state.harmonicStyle,
      state.genre.chordStyle
    );
    const chordClasses = [...new Set(voicedChord.map((entry) => pitchClass(entry)))];
    const chordCandidates = candidatePitchesFromPitchClasses(chordClasses, profile.baseOctave * 12 - 4, profile.baseOctave * 12 + 18);
    const barTargetMidi = chordToneTargetMidi(voicedChord, state.harmonicStyle, melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'bar_tgt'));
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
      const densityCut = clamp(profile.densityGate * melodicExpr.densityMul, 0.06, 0.993);
      if (deterministicUnit(melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'density', index)) > densityCut) {
        return;
      }

      const degreeIndex = (localBar * 2 + index) % phraseDegrees.length;
      const targetDegree = phraseDegrees[degreeIndex] ?? 0;
      const chordReference = voicedChord[targetDegree % Math.max(voicedChord.length, 1)] ?? voicedChord[0] ?? previousPitch;
      const noteBarTime = actualStart + offset;
      const melodicSeed = melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'harmonic-pick', index);
      let midi = pickMelodicPitchForTime({
        chordProgression: progression,
        time: noteBarTime,
        previousPitch,
        scalePitchClasses: scaleClasses,
        tonic: key.tonic,
        isMinor: key.isMinor,
        seed: melodicSeed,
        barsPerChord: clipMelodicHarmonicWidth(noteBarTime),
        minMidi: 60,
        maxMidi: 84
      });

      const spanShape = shiftedShape.length > 0 ? Math.max(...shiftedShape, 1e-6) : 1;
      const fracInBar = spanShape > 1e-6 ? offset / spanShape : 1;
      const blendTowardChordTone = clamp(
        0.11 +
          fracInBar ** 2 * 0.5 +
          (section.section === 'chorus' ? 0.06 : section.section === 'build' ? 0.05 : 0) +
          deterministicUnit(melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'blend-w', index)) * 0.1,
        0.07,
        0.9
      );
      midi = clamp(Math.round(midi + (barTargetMidi - midi) * blendTowardChordTone), 52, 96);

      const activeChord = getActiveChordAtTime(progression, noteBarTime, clipMelodicHarmonicWidth(noteBarTime));
      const activeChordClasses = getChordPitchClasses(activeChord, key.tonic, key.isMinor);
      const melodicReference = chooseNearestPitch(chordCandidates, chordReference, melodySeedKey(section.section, phraseStartBar, localBar, attempt, 'reference', index));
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
      const isPhraseFinalBar = phraseLength >= 2 && localBar === phraseLength - 1;
      const duration = clamp(
        ((typeof nextOffset === 'number' ? nextOffset - offset : 0.5) * 0.8) * (isPhraseFinalBar ? 1.34 : 1),
        0.12,
        isPhraseFinalBar ? 0.82 : 0.48
      );
      let rawVelocity = (0.5 + state.intensity * 0.16 + profile.energyLift - (useChordTone ? 0 : 0.04)) * melodicExpr.velocityMul;
      if (isPhraseFinalBar) {
        rawVelocity *= 1.05;
      }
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
        clipMelodicHarmonicWidth(phraseEndTime),
        60,
        84
      );
      lastNote.pitch = lastNote.midi;
      if (phraseLength >= 2) {
        lastNote.duration = clamp(lastNote.duration * 1.35, 0.18, 2.75);
      }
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
 * Lo-fi drum DNA: backbeat on 2 and 4 (snare step 2), kick on 1 (step 0), lazy swung hats — not the hip-hop pool.
 */
function lofiDrumPatternForBar(
  section: ArrangementSectionConfig,
  bar: number,
  state: TrackGenerationState
): DrumPatternRecipe {
  const sec = section.section;
  const dc = state.drumComplexity;
  const nd = state.noteDensity;

  const SECTION_KICK: Record<string, number[][]> = {
    intro: [[0], [0, 2.5], [0, 1.5]],
    verse: [[0, 2.5], [0, 2], [0, 2.5, 3.75], [0, 1.5, 2.5, 3.25]],
    chorus: [[0, 2.5], [0, 1.5, 2.5], [0, 1.5, 2.5, 3.25], [0, 0.75, 2, 3]],
    bridge: [[0, 2], [0, 2.5], [0, 2, 3.5]],
    outro: [[0], [0, 2.5]],
    build: [[0, 1.5, 2.5, 3.25], [0, 0.75, 2, 3]],
    break: [[0], [0, 2]]
  };

  const SECTION_SNARE: Record<string, number[][]> = {
    intro: [[], [], []],
    verse: [[2], [2], [1.5, 2.5], [2, 3.5]],
    chorus: [[2], [2, 3.5], [1.5, 2.5, 3.5]],
    bridge: [[2], [1.5, 2.5], [2, 3.5]],
    outro: [[2], [2], []],
    build: [[1.5, 2.5, 3.5], [1.5, 2.5]],
    break: [[2], [1.5, 2.5]]
  };

  const snarePool = SECTION_SNARE[sec] ?? SECTION_SNARE.verse as number[][];
  const kickPool = SECTION_KICK[sec] ?? SECTION_KICK.verse as number[][];

  const patternIdx = clamp(Math.floor((dc + nd) * snarePool.length * 0.6), 0, snarePool.length - 1);
  let kick: number[] = kickPool[clamp(Math.floor((dc + nd) * kickPool.length * 0.6), 0, kickPool.length - 1)] ?? [0];
  let snare: number[] = snarePool[patternIdx] ?? [2];
  let ghostSnare: number[] = [];

  const hatDensity = dc > 0.6 ? 16 : 8;
  const hatStep = 4 / hatDensity;
  let hat: number[] = [];
  for (let s = 0; s < hatDensity; s += 1) {
    const beatPos = s * hatStep;
    const skip = sec === 'intro' ? beatPos === 0.5 || beatPos === 2 : false;
    if (!skip) {
      hat.push(Number(beatPos.toFixed(3)));
    }
  }

  const ghostPool: Record<string, number[][]> = {
    intro: [[], [], []],
    verse: [[], [1.75, 3.25], [0.75, 1.75, 3.25, 3.75], [0.375, 1.25, 2.375, 3.125]],
    chorus: [[1.75, 3.25], [0.75, 1.75, 3.25], [0.375, 1.25, 2.375, 3.125]],
    bridge: [[], [1.75, 3.25]],
    outro: [[], []],
    build: [[1.75, 3.25], [0.75, 1.75, 3.25]],
    break: [[], [1.75]]
  };
  const ghostPoolForSec = ghostPool[sec] ?? ghostPool.verse as number[][];
  ghostSnare = ghostPoolForSec[clamp(Math.floor(dc * ghostPoolForSec.length * 0.8), 0, ghostPoolForSec.length - 1)] ?? [];

  const barsInSection = section.barLength;
  const sectionBarIndex = bar;

  if (sec !== 'intro' && bar > 0 && bar % 4 === 0) {
    snare = [...new Set([...snare, 3.5])].sort((a, b) => a - b);
    kick = [...new Set([...kick, 3.5])].sort((a, b) => a - b);
  }

  if (sectionBarIndex === barsInSection - 1 && sec !== 'intro') {
    snare = [...new Set([...snare, 3, 3.25, 3.5])].sort((a, b) => a - b);
    kick = [...new Set([...kick, 3.5, 3.75])].sort((a, b) => a - b);
    hat = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.125, 3.25, 3.375, 3.5, 3.75];
  }

  const swing = clamp(0.1 + state.genre.swing * 0.28 + sectionSwing(sec, state.intensity, state.noteDensity) * 0.35, 0.08, 0.38);
  return { kick, snare, hat, ghostSnare, swing };
}

/**
 * Punjabi / dhol DNA: double kick on 1 and 3, on-beats + offbeat dhol layer, driving hats — separate rule set from lo-fi.
 */
function punjabiDrumPatternForBar(
  section: ArrangementSectionConfig,
  bar: number,
  state: TrackGenerationState
): DrumPatternRecipe {
  const sec = section.section;
  const d = clamp(state.genre.drumDensity, 0.1, 1);
  let kick: number[] = [0, 2];
  let snare: number[] = [1, 3];
  let hat: number[] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
  let ghostSnare: number[] = [1.25, 2.25, 3.25];

  if (d < 0.55) {
    hat = [0, 1, 2, 3];
    ghostSnare = [1.5, 3.5];
  }
  if (d > 0.78) {
    hat = [...new Set([...hat, 0.25, 0.75, 1.75, 2.75, 3.75])].sort((a, b) => a - b);
  }

  if (sec === 'intro') {
    snare = [];
    ghostSnare = [];
    kick = bar < 1 ? [] : [0, 2];
    hat = [0, 1, 2, 3];
  } else if (sec === 'bridge') {
    snare = [1.5, 3.5];
    kick = [0, 2];
  }

  const swing = clamp(0.02 + state.genre.swing * 0.04, 0, 0.08);
  return { kick, snare, hat, ghostSnare, swing };
}

function drumPatternForBar(
  section: ArrangementSectionConfig,
  bar: number,
  state: TrackGenerationState
): DrumPatternRecipe {
  switch (state.genre.id) {
    case 'punjabi':
      return punjabiDrumPatternForBar(section, bar, state);
    case 'lofi':
    default:
      return lofiDrumPatternForBar(section, bar, state);
  }
}

/** Full kit: lo-fi rule set (soft kick, swung hats, sparse ghost). */
function generateLofiDrumNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.88, 0.78, 0.65];

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = lofiDrumPatternForBar(section, bar, state);
    const pattern = mergeRecipeDrumPattern(generatedPattern, state.recipe.drumPattern);
    const kick = normalizePatternSteps(pattern.kick);
    const snare = normalizePatternSteps(pattern.snare);
    const hat = normalizePatternSteps(pattern.hat);
    const ghostSnare = normalizePatternSteps(pattern.ghostSnare);
    const swing = typeof pattern.swing === 'number' ? pattern.swing : 0.08;

    kick.forEach((step, index) => {
      notes.push(note(
        36,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.14,
        humanizeVelocity((velocities[0] ?? 0.88) * clamp(state.intensity * 0.92 + 0.12, 0.25, 0.98), index, 'kick', _genToken)
      ));
    });

    snare.forEach((step, index) => {
      const pitch = step >= 3.25 ? 39 : 38;
      notes.push(note(
        pitch,
        barTime + beatStepToBars(swingTime(step, swing)),
        pitch === 39 ? 0.08 : 0.11,
        humanizeVelocity((velocities[1] ?? 0.78) * clamp(state.intensity * 0.85 + 0.15, 0.2, 0.95), index, 'snare', _genToken)
      ));
    });

    ghostSnare.forEach((step, index) => {
      notes.push(note(
        37,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.07,
        humanizeVelocity((velocities[2] ?? 0.65) * clamp(state.intensity + 0.1, 0.25, 0.65), index, 'percussion', _genToken)
      ));
    });

    hat.forEach((step, index) => {
      const openHat = section.section === 'chorus' && step >= 3.5;
      const pitch = openHat ? 46 : 42;
      const velocity = humanizeVelocity((velocities[2] ?? 0.65) + state.drumComplexity * 0.08, index, 'hihat', _genToken);
      const timedNote = humanizeTiming(barTime + beatStepToBars(swingTime(step, swing)), index, 'hihat', _genToken, swing);
      notes.push(note(pitch, timedNote, openHat ? 0.14 : 0.07, velocity));
    });
  }

  return notes;
}

/** Full kit: Punjabi rule set (tight grid, loud backbeat, dhol-style ghosts + clav layer). */
function generatePunjabiDrumNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.88, 0.74, 0.58];

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = punjabiDrumPatternForBar(section, bar, state);
    const pattern = mergeRecipeDrumPattern(generatedPattern, state.recipe.drumPattern);
    const kick = normalizePatternSteps(pattern.kick);
    const snare = normalizePatternSteps(pattern.snare);
    const hat = normalizePatternSteps(pattern.hat);
    const ghostSnare = normalizePatternSteps(pattern.ghostSnare);
    const swing = typeof pattern.swing === 'number' ? pattern.swing : 0.04;

    kick.forEach((step, index) => {
      notes.push(note(
        36,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.1,
        humanizeVelocity((velocities[0] ?? 0.88) * clamp(state.intensity + 0.12, 0.45, 1), index, 'kick', _genToken)
      ));
    });

    snare.forEach((step, index) => {
      notes.push(note(
        38,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.09,
        humanizeVelocity((velocities[1] ?? 0.74) * clamp(state.intensity + 0.14, 0.5, 1), index, 'snare', _genToken)
      ));
    });

    ghostSnare.forEach((step, index) => {
      notes.push(note(
        47,
        barTime + beatStepToBars(swingTime(step, swing)),
        0.05,
        humanizeVelocity((velocities[2] ?? 0.58) * clamp(state.intensity + 0.08, 0.35, 0.95), index, 'percussion', _genToken)
      ));
    });

    hat.forEach((step, index) => {
      const velocity = humanizeVelocity((velocities[2] ?? 0.56) + state.drumComplexity * 0.1, index, 'hihat', _genToken);
      const t = barTime + beatStepToBars(swingTime(step, swing));
      notes.push(note(42, t, 0.05, velocity));
    });

    if (section.section !== 'intro' && deterministicUnit(`${_genToken}:pb:clav:${bar}`) > 0.25) {
      [0.5, 2.5].forEach((step, idx) => {
        notes.push(note(
          39,
          barTime + beatStepToBars(swingTime(step, swing)),
          0.04,
          humanizeVelocity(0.62 + idx * 0.04, idx, 'snare', _genToken)
        ));
      });
    }
  }

  return notes;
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

  const secPlan = _compositionPlan?.bySection.get(section.section);
  const baseNotes: MidiNoteEvent[] = (() => {
    switch (state.genre.id) {
      case 'punjabi':
        return generatePunjabiDrumNotes(section, state);
      case 'lofi':
        return generateLofiDrumNotes(section, state);
      default:
        return generateGmDrumKitNotes(section, state);
    }
  })();

  // Add section-end drum fill when plan says drumFillsEnabled and section has a transition out
  if (secPlan?.drumFillsEnabled && section.barLength >= 4) {
    const fillStartBar = section.barStart - 1 + section.barLength - 1;
    const fillBeatOffset = 2.0; // start fill halfway through last bar
    for (let si = 0; si < 8; si++) {
      const beat = fillBeatOffset + si * 0.25;
      if (beat >= 4) break;
      const pitch = si % 3 === 0 ? 36 : si % 3 === 1 ? 40 : 45;
      baseNotes.push(note(
        pitch,
        fillStartBar + beatStepToBars(beat),
        0.08,
        clamp(0.6 + (si / 8) * 0.3, 0.3, 0.9)
      ));
    }
  }

  return baseNotes;
}

function generateKickNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.85, 0.7, 0.55];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = drumPatternForBar(section, bar, state);
    const pattern = mergeRecipeDrumPattern(generatedPattern, state.recipe.drumPattern);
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
  }

  return notes;
}

function generateSnareNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.7, 0.55];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = drumPatternForBar(section, bar, state);
    const pattern = mergeRecipeDrumPattern(generatedPattern, state.recipe.drumPattern);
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
  }

  return notes;
}

function generateHihatNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.drums ?? [0.6, 0.5];
  
  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const generatedPattern = drumPatternForBar(section, bar, state);
    const pattern = mergeRecipeDrumPattern(generatedPattern, state.recipe.drumPattern);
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

/** Lo-fi bass: groove-pattern-based with root-fifth-octave movement, phrase fills, and kick sync. */
function generateLofiBassNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const plan = _compositionPlan?.bySection.get(section.section);
  const bassMotion = plan?.bassMotion ?? (section.section === 'chorus' || section.section === 'build' ? 'octave' : section.section === 'intro' || section.section === 'outro' ? 'root' : 'arpeggio');
  const bassOctave = plan?.bassOctave ?? (state.registerHint === 'high' ? 2 : 1);
  const velocities = state.recipe.velocityProfile?.bass ?? [0.78, 0.68, 0.58];

  const secRule = SECTION_RULES[section.section] ?? SECTION_RULES.verse;
  const density = clamp(state.noteDensity, 0.25, 1);

  const progSafe = progression.length > 0 ? progression : [`${key.tonic}m7`];

  const GROOVE_PATTERNS: Record<string, number[][]> = {
    root: [
      [0],
      [0, 2.5],
    ],
    walking: [
      [0, 1, 2, 3],
      [0, 1.5, 2.5, 3.5],
      [0, 0.5, 1.5, 2.5, 3.5],
    ],
    octave: [
      [0, 2, 2.75],
      [0, 1.75, 2.5],
      [0, 1.5, 3],
      [0, 0.5, 2, 2.5],
    ],
    arpeggio: [
      [0, 1.75, 2.75],
      [0, 1.5, 2.5],
      [0, 1.75, 2.75, 3.5],
      [0, 1.5, 3],
    ],
  };

  const motionPatterns = GROOVE_PATTERNS[bassMotion] ?? GROOVE_PATTERNS.arpeggio!;
  const grooveIdx = Math.floor(deterministicUnit(`${_genToken}:bass-groove:${section.section}:${bassMotion}`) * motionPatterns.length);
  const activeGroove = bassMotion === 'root' ? (density > 0.35 ? [0, 2.5] : [0]) : (motionPatterns[grooveIdx % motionPatterns.length] ?? [0, 2.5]);

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const chordIdx = section.barStart - 1 + bar;

    let root: number;
    let nextRoot: number;
    if (harmonicCtx) {
      root = harmonicCtx.chordRootMidiAt(chordIdx, bassOctave);
      nextRoot = harmonicCtx.chordRootMidiAt(chordIdx + 1, bassOctave);
    } else {
      const sym = clipChordSymbolAt(chordIdx, progSafe, `${key.tonic}m7`);
      root = chordSymbolHarmonicRootMidi(sym, key, bassOctave);
      nextRoot = chordSymbolHarmonicRootMidi(clipChordSymbolAt(chordIdx + 1, progSafe, sym), key, bassOctave);
    }
    const fifth = clamp(root + 7, 28, 64);
    const octaveUp = clamp(root + 12, 28, 64);

    const phrasePos = bar % 2;
    const phraseIdx = Math.floor(bar / 2);
    const isLastBar = bar === section.barLength - 1;

    const isEnergetic = bassMotion === 'octave' || bassMotion === 'walking';
  const isSparse = bassMotion === 'root';
  const events: Array<{ beat: number; midi: number; dur: number; velMul: number }> = [];

    if (phrasePos === 0 && isEnergetic && deterministicUnit(`${_genToken}:bass-oct:${phraseIdx}`) > 0.55) {
      events.push({ beat: 0, midi: octaveUp, dur: 0.28, velMul: 0.95 });
    } else {
      events.push({ beat: 0, midi: root, dur: 0.22, velMul: 1.0 });
    }

    for (let gi = 1; gi < activeGroove.length; gi++) {
      const gBeat = activeGroove[gi]!;
      if (gBeat < 0.25) continue;

      let pitch: number;
      const hp = deterministicUnit(`${_genToken}:bass-pitch:${phraseIdx}:${bar}:${gi}`);

      if (gBeat > 3.25) {
        pitch = clamp(nextRoot - 1, 28, 64);
      } else if (gBeat > 2.5) {
        pitch = hp > 0.5 ? fifth : root;
      } else if (gBeat > 1.5) {
        pitch = hp > 0.6 ? fifth : hp > 0.3 ? clamp(root + 5, 28, 64) : root;
      } else if (gBeat > 0.5) {
        pitch = hp > 0.55 ? root : fifth;
      } else {
        pitch = root;
      }

      if (isEnergetic && phrasePos === 0 && deterministicUnit(`${_genToken}:bass-gr-oct:${phraseIdx}:${gi}`) > 0.6) {
        pitch = clamp(pitch + 12, 28, 64);
      }

      const dur = gBeat > 3.25 ? 0.1 : gBeat > 2.5 ? 0.14 : gBeat > 1.5 ? 0.16 : 0.18;
      events.push({ beat: gBeat, midi: pitch, dur, velMul: 0.72 + density * 0.18 });
    }

    if (phrasePos === 1 && !isSparse && density > 0.3) {
      const ft = deterministicUnit(`${_genToken}:bass-fill:${phraseIdx}`);
      if (ft > 0.5) {
        events.push({ beat: 3.25, midi: clamp(root + 5, 28, 64), dur: 0.08, velMul: 0.55 });
        events.push({ beat: 3.5, midi: clamp(root + 7, 28, 64), dur: 0.08, velMul: 0.60 });
      } else {
        events.push({ beat: 3.75, midi: clamp(nextRoot - 1, 28, 64), dur: 0.1, velMul: 0.58 });
      }
    }

    if (isLastBar && !isSparse) {
      events.push({ beat: 3.5, midi: clamp(root + 7, 28, 64), dur: 0.12, velMul: 0.65 });
      events.push({ beat: 3.75, midi: clamp(nextRoot - 1, 28, 64), dur: 0.08, velMul: 0.55 });
    }

    const expr = barExpressiveEnergy(bar);
    const energy = expr.velocityMul * (secRule.velocityScale ?? 0.85);

    events.forEach((ev, idx) => {
      const vBase = velocities[idx % velocities.length] ?? 0.7;
      const vel = humanizeVelocity(
        vBase * ev.velMul * clamp(state.intensity * 0.5 + 0.4, 0.25, 0.95) * energy,
        bar * 16 + idx, 'bass', _genToken
      );
      notes.push(note(
        clamp(ev.midi, 28, 64),
        barTime + beatStepToBars(ev.beat),
        clamp(ev.dur, 0.08, 1.05),
        vel
      ));
    });
  }

  return notes;
}

function shiftForApproach(current: number, target: number): number {
  const diff = target - current;
  if (diff > 6) return -1;
  if (diff < -6) return 1;
  if (diff > 0) return -1;
  return 1;
}

/** Punjabi bass: genre pocket — multiple 8th grids + optional anticipation into next bar root. */
function generatePunjabiBassNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[]
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = state.registerHint === 'high' ? 2 : 1;
  const velocities = state.recipe.velocityProfile?.bass ?? [0.78, 0.66, 0.58];
  const grooveSets: readonly (readonly number[])[] = [
    [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    [0, 0.75, 1.5, 2.25, 3, 3.5],
    [0, 0.5, 2, 2.75, 3.5],
    [0, 0.375, 0.75, 1.125, 1.875, 2.5, 3.25, 3.5]
  ];

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const time = section.barStart - 1 + bar;
    if (shouldSkipIntroSparseBar(section, time, 1)) {
      continue;
    }

    const steps = pickVariation(grooveSets, _genToken, `pb-groove:${section.section}:${bar}`);
    const symPb = clipChordSymbolAt(time, progression, `${key.tonic}m`);
    const root = chordSymbolHarmonicRootMidi(symPb, key, octave);
    const fifth = clamp(root + 7, 28, 64);

    steps.forEach((step, index) => {
      if (section.section === 'intro' && step > 0 && step < 2) {
        return;
      }
      const expr = barExpressiveEnergy(bar);
      const onFifth = index % 3 === 2 && deterministicUnit(`${_genToken}:pb-bass:${bar}:${index}`) > 0.38;
      const midi = onFifth ? fifth : root;
      const vel =
        humanizeVelocity(
          (velocities[index % 3] ?? 0.72) * clamp(state.intensity + 0.1, 0.45, 1) * expr.velocityMul,
          index,
          'bass',
          _genToken
        );
      notes.push(note(midi, time + beatStepToBars(step), 0.12, vel));
    });

    if (section.barLength > bar + 1 && deterministicUnit(`${_genToken}:pj-antic:${bar}`) > 0.54) {
      const nextRt = chordSymbolHarmonicRootMidi(
        clipChordSymbolAt(time + 1, progression, symPb),
        key,
        octave
      );
      const antic = clamp(bassAnticipationApproachTone(root, nextRt), 28, 64);
      const expr = barExpressiveEnergy(bar);
      notes.push(
        note(
          antic,
          time + beatStepToBars(3.875),
          0.088,
          humanizeVelocity(0.58 * clamp(state.intensity + 0.08, 0.4, 1) * expr.velocityMul, 900 + bar, 'bass', _genToken)
        )
      );
    }
  }

  return notes;
}

function generateBassNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  switch (state.genre.id) {
    case 'punjabi':
      return generatePunjabiBassNotes(section, state, key, progression);
    case 'lofi':
    default:
      return generateLofiBassNotes(section, state, key, progression, harmonicCtx);
  }
}

function generateChordNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  trackType?: TrackType,
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  if (!harmonicCtx) {
    _voiceLeadPrevChord = null;
  }
  const voicingMotion = state.musicalIntent?.voicingMotion;
  const octave = state.registerHint === 'low' ? 2 : state.registerHint === 'high' ? 4 : 3;
  const velocities = state.recipe.velocityProfile?.chords ?? [0.68, 0.58, 0.52, 0.46, 0.42];
  const role = trackType ? getTrackRole(trackType) : undefined;
  /** Long washes on pads/strings; harmonic keys/comp get rhythmic motion in intros. */
  const plan = _compositionPlan?.bySection.get(section.section);
  const sustain = section.section === 'outro' || (section.section === 'intro' && role !== 'harmony');

  const secRuleChord = SECTION_RULES[section.section] ?? SECTION_RULES.verse;

  // Check if this is a harmony track - harmony tracks should use chord-based variation
  const isHarmony = role === 'harmony';

  // HARMONY RULE: Chord-based with light variation (arpeggiation, inversions, broken chords)
  // Allow subtle rhythmic variation while staying chord-based
  const chordStyle = isHarmony
    ? deterministicUnit(`${_genToken}:chord-style:${section.section}`) > 0.5 ? 'block' : 'broken'
    : (deterministicUnit(`${_genToken}:chord-style:${section.section}`) > 0.6 ? 'spread' : 'block');
  
  const cd = clamp(state.genre.chordDensity, 0.1, 1);
  const useArpeggio = isHarmony
    ? deterministicUnit(`${_genToken}:arpeggio:${section.section}`) > 0.38 - cd * 0.22
    : deterministicUnit(`${_genToken}:arpeggio:${section.section}`) > 0.4 - cd * 0.2;
  
  const arpeggioDirection = deterministicUnit(`${_genToken}:arp-dir:${section.section}`) > 0.5 ? 1 : -1;

  const chordRhythm =
    _clipSectionHarmony?.rhythmPatternBars && _clipSectionHarmony.rhythmPatternBars.length > 0
      ? [..._clipSectionHarmony.rhythmPatternBars]
      : chordRhythmBarsFromHarmonyRhythm(state.recipe.harmonyRhythmPattern) ??
        pickVariation(CHORD_RHYTHM_PATTERNS, _genToken, `chord-rhythm:${section.section}`);
  let bar = 0;
  let chordStepIndex = 0;

  while (bar < section.barLength) {
    const rawStep = chordRhythm[chordStepIndex % chordRhythm.length] ?? 1;
    const micro = 0.94 + deterministicUnit(`${_genToken}:rh-micro:${section.section}:${bar}:${chordStepIndex}`) * 0.12;
    const stepDuration = clamp(rawStep * micro, 0.25, Math.max(rawStep * 1.18, 4));
    const actualDuration = Math.min(stepDuration, section.barLength - bar);
    if (actualDuration <= 0) break;

    const hcLen = Math.max(progression.length, 1);
    const tonicFb = key.isMinor ? `${key.tonic}m7` : `${key.tonic}maj7`;
    const symbol = _clipSectionHarmony
      ? clipChordSymbolAt(section.barStart - 1 + bar, progression, _clipSectionHarmony.tonicFallback)
      : (progression[((chordStepIndex % hcLen) + hcLen) % hcLen] ?? progression[0] ?? tonicFb);
    const chord = parseChordSymbol(symbol, key, octave);
    const barOrdinal = Math.max(0, Math.floor(bar));
    const expr = barExpressiveEnergy(barOrdinal);
    const harmonicBarEnergy = secRuleChord.velocityScale * barEnergyCurve(barOrdinal) * expr.velocityMul;
    const voicingRichness = plan?.voicingRichness ?? (
      section.section === 'intro' ? 0.62 : section.section === 'chorus' ? (secRuleChord.octaveBoost ? 1.04 : 0.96) : 0.92
    );
    const useTensions = plan?.useTensionExtensions ?? false;
    let voiced = voiceChord(
      chord,
      clamp(state.intensity * voicingRichness, 0.08, 1),
      `${section.section}:${bar}:chord`,
      state.harmonicStyle,
      state.genre.chordStyle
    );

    // Add tension extensions (7ths, 9ths) when plan calls for it
    if (useTensions && voiced.length > 0 && plan && plan.tensionTarget > 0.3) {
      const root = voiced[0]!;
      const tensionPitch = key.isMinor ? root + 10 : root + 11; // b7 or maj7
      if (tensionPitch > root && tensionPitch < root + 24 && !voiced.includes(tensionPitch)) {
        voiced.push(tensionPitch);
      }
    }
    voiced = harmonicCtx ? harmonicCtx.voiceLead(voiced, voicingMotion) : advanceVoiceLeadingChord(voiced, voicingMotion);

    const motifPitchClasses = new Set((_globalMotif?.intervals ?? [0, 2, 4, 7]).map((i) => i % 12));
    if (
      voiced.length > 4 &&
      motifPitchClasses.size > 0 &&
      deterministicUnit(`${_genToken}:chord-motif-thin:${section.section}:${bar}`) > 0.42
    ) {
      const nonMotif = voiced.filter((m) => !motifPitchClasses.has(m % 12));
      if (nonMotif.length >= 1) {
        const dropMidi = nonMotif[nonMotif.length - 1];
        voiced = voiced.filter((m) => m !== dropMidi);
      }
    }

    const time = section.barStart - 1 + bar;
    const ambientChord = state.genre.chordStyle === 'ambient';
    const chordHoldBars = Math.max(0.06, actualDuration - 0.045);
    const noteDuration = sustain
      ? Math.min(Math.max(ambientChord ? 0.72 : 0.52, chordHoldBars - (ambientChord ? 0.04 : 0.07)), 3)
      : clamp(
          stepDuration <= 1 ? 0.94 + (ambientChord ? 0.06 : 0) : Math.min(1.55 + (ambientChord ? 0.1 : 0), chordHoldBars),
          0.32,
          chordHoldBars
        );

    // Randomly drop a chord note for voicings
    const dropChordNoteChance = clamp(0.5 - expr.densityMul * 0.19, 0.1, 0.82);
    const dropNote =
      isHarmony ? false : deterministicUnit(`${_genToken}:chord-drop:${section.section}:${bar}`) < dropChordNoteChance;
    const voicedNotes = dropNote && voiced.length > 2 ? voiced.slice(0, -1) : voiced;

    // Add octave spread variation - HARMONY RULE: No spread, pure block chords
    const spreadAmount = isHarmony ? 0 : deterministicRange(`${_genToken}:chord-spread:${section.section}:${bar}`, 0, 12);

    if (useArpeggio && state.noteDensity > 0.36 - (1 - cd) * 0.1) {
      const chordArpPattern = [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25];
      const arpNotes = chordStyle === 'spread' ? [...voicedNotes].sort((a, b) => a - b) : voicedNotes;
      const slices = Math.max(1, Math.ceil(actualDuration - 1e-6));
      for (let slice = 0; slice < slices; slice += 1) {
        const barBase = time + slice;
        for (let i = 0; i < 4; i += 1) {
          const noteIdx = (arpeggioDirection > 0 ? i : 3 - i) % Math.max(1, arpNotes.length);
          const patternStart = (chordArpPattern[i * 2] ?? 0) + (chordArpPattern[i * 2 + 1] ?? 0.25) * 0.25;
          const velocity = humanizeVelocity(
            ((velocities[noteIdx] ?? 0.52) * state.intensity * harmonicBarEnergy * (0.82 + i * 0.05)),
            slice * 41 + noteIdx,
            'piano',
            _genToken
          );
          notes.push(
            note(
              (arpNotes[noteIdx] ?? 60) + spreadAmount,
              barBase + patternStart,
              0.32,
              velocity
            )
          );
        }
      }
    } else if (chordStyle === 'spread') {
      // Block chord with spread
      voicedNotes.forEach((midi, index) => {
        const spread = (index - voicedNotes.length / 2) * 3 + spreadAmount * 0.5;
        const velocity = humanizeVelocity(
          ((velocities[index] ?? velocities[velocities.length - 1] ?? 0.42) * state.intensity * harmonicBarEnergy),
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
          ((velocities[index] ?? velocities[velocities.length - 1] ?? 0.42) * state.intensity * harmonicBarEnergy),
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
      const padProb = clamp(expr.layeringBias * (0.58 + cd * 0.05), 0.08, 0.92);
      const padDoubling =
        !isHarmony &&
        !useArpeggio &&
        deterministicUnit(`${_genToken}:ch-pad:${section.section}:${bar}`) < padProb;
      if (padDoubling) {
        voicedNotes.slice(0, Math.min(3, voicedNotes.length)).forEach((midi, idx) => {
          notes.push(
            note(
              midi - 12,
              time + 0.04 + idx * 0.02,
              Math.min(noteDuration, 3.25),
              humanizeVelocity(0.26 * harmonicBarEnergy, idx + 930, 'piano', _genToken)
            )
          );
        });
      }
      const airProb = clamp(expr.layeringBias * 0.55, 0.08, 0.9);
      const airDoubling =
        !isHarmony &&
        !useArpeggio &&
        secRuleChord.octaveBoost &&
        (section.section === 'chorus' || section.section === 'build') &&
        deterministicUnit(`${_genToken}:ch-air:${section.section}:${bar}`) < airProb;
      if (airDoubling) {
        voicedNotes.slice(-1).forEach((midi, idx) => {
          notes.push(
            note(
              midi + 12,
              time + 0.06,
              noteDuration * 0.42,
              humanizeVelocity(0.32 * harmonicBarEnergy, idx + 910, 'piano', _genToken)
            )
          );
        });
      }
      const layerArp =
        !isHarmony &&
        !useArpeggio &&
        cd > 0.51 &&
        deterministicUnit(`${_genToken}:ch-arp-layer:${section.section}:${bar}`) <
          expr.layeringBias * (0.38 + cd * 0.26);
      if (layerArp && voicedNotes.length >= 2) {
        const asc = [...voicedNotes].sort((a, b) => a - b);
        const pat = cd > 0.68 ? [0, 0.5, 1.25, 2, 2.75, 3.5] : [0, 1.5, 3];
        const chordSlices = Math.max(1, Math.ceil(actualDuration - 1e-6));
        for (let slice = 0; slice < chordSlices; slice += 1) {
          pat.forEach((bst, li) => {
            if (deterministicUnit(`${_genToken}:ch-arp-sk:${slice}:${bar}:${li}`) > 0.48 + cd * 0.2) {
              return;
            }
            const pickMidi = asc[(li + chordStepIndex + barOrdinal + slice) % asc.length];
            const midi = pickMidi ?? asc[0] ?? 60;
            notes.push(
              note(
                midi,
                time + slice + beatStepToBars(bst),
                0.14,
                humanizeVelocity(0.38 * harmonicBarEnergy, li + 880 + slice * 7, 'piano', _genToken)
              )
            );
          });
        }
      }
    }

    // Octave doubling on high-energy sections (full harmonic layer).
    const chorusExtThresh = 0.76 - state.genre.chordDensity * 0.14;
    const layerCeil =
      deterministicUnit(`${_genToken}:chorus-ext-ceiling:${section.section}:${bar}`) <
      clamp(0.78 - state.genre.chordDensity * 0.12 + expr.layeringBias * 0.14, 0.22, 0.93);
    if (
      secRuleChord.octaveBoost &&
      (section.section === 'chorus' || section.section === 'build') &&
      state.noteDensity > chorusExtThresh &&
      layerCeil
    ) {
      voicedNotes.slice(-3).forEach((midi, index) => {
        const velocity = humanizeVelocity(
          (velocities[index] ?? 0.52) * 0.82 * harmonicBarEnergy,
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

    bar += actualDuration;
    chordStepIndex += 1;
  }

  if (state.noteDensity > 0.42) {
    notes.push(...generateMelodicMotif(section, state, key, progression, 'piano'));
  }

  return notes;
}

function generateSimplifiedChordNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 3;
  const voicingMotion = state.musicalIntent?.voicingMotion;
  const secRuleChord = SECTION_RULES[section.section] ?? SECTION_RULES.verse;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const expr = barExpressiveEnergy(bar);
    const symbol = clipChordSymbolAt(barTime, progression, `${key.tonic}m`);
    const chordRaw = parseChordSymbol(symbol, key, octave);
    const voicedRaw = voiceChord(
      chordRaw,
      clamp(state.intensity * 0.92, 0.12, 1),
      `${_genToken}:simp-ch:${section.section}:${bar}`,
      state.harmonicStyle,
      state.genre.chordStyle
    );
    const voiced = harmonicCtx ? harmonicCtx.voiceLead(voicedRaw, voicingMotion) : advanceVoiceLeadingChord(voicedRaw, voicingMotion);

    voiced.forEach((midi, index) => {
      notes.push(
        note(
          midi,
          barTime,
          0.95,
          humanizeVelocity(
            0.42 * expr.velocityMul * secRuleChord.velocityScale,
            index + bar * 11,
            'piano',
            _genToken
          )
        )
      );
    });
  }

  return notes;
}

function generateLeadNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const previousPhraseSignatures: string[][] = [];

  // CompositionPlan-aware lead style selection
  const plan = _compositionPlan?.bySection.get(section.section);
  const motifPhase = plan?.motifPhase ?? 'develop';
  const motifPhaseStyles: Record<string, 'melodic' | 'riff' | 'harmony' | 'call-response'> = {
    introduce: 'melodic',
    develop: 'call-response',
    climax: 'riff',
    contrast: 'harmony',
    resolve: 'melodic',
  };
  const leadStyle = motifPhaseStyles[motifPhase] ?? pickVariation(
    ['melodic', 'riff', 'harmony', 'call-response'] as const,
    _genToken,
    `lead-style:${section.section}`
  );
  const leadOctaveShift = (plan?.melodyOctaveShift ?? 0) * 12
    + deterministicRange(`${_genToken}:lead-octave:${section.section}`, -12, 12);

  // Use plan's phrase length when available
  const planPhraseLen = plan?.phraseLengthBars ?? 4;
  const phraseStep = Math.max(2, planPhraseLen);
  const useGraceNotes = deterministicUnit(`${_genToken}:grace-notes:${section.section}`) > 0.55;

  // Motif propagator: check for previous motif from repeated section type
  const roleLabel = 'lead';
  const prevMotifInfo = _motifPropagator?.getNextMotif(roleLabel, section.section, motifPhase, `${_genToken}:lead-motif`);
  if (prevMotifInfo) {
    console.log(`[MotifPropagator] ${section.section} lead: ${prevMotifInfo.variation} variation of previous motif`);
  }

  for (let phraseBar = 0; phraseBar < section.barLength; phraseBar += phraseStep) {
    const phraseLength = Math.min(phraseStep, section.barLength - phraseBar);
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
      const symbol = clipChordSymbolAt(section.barStart - 1 + phraseBar + 2, progression, `${key.tonic}m7`);
      const topTone = voiceChord(
        parseChordSymbol(symbol, key, 5),
        clamp(state.intensity + 0.18, 0.1, 1),
        melodySeedKey(section.section, phraseBar, 'tail'),
        state.harmonicStyle,
        state.genre.chordStyle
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

  if (harmonicCtx) {
    const chordBias = plan?.melodyChordToneBias ?? 0.5;
    const snapThreshold = chordBias > 0.6 ? 0.25 : chordBias < 0.3 ? 0.9 : 0.5;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i]!;
      const onStrongBeat = Math.abs(n.time - Math.round(n.time)) < 0.01;
      const shouldSnap = onStrongBeat || (deterministicUnit(`${_genToken}:chord-snap:${section.section}:${i}`) > 1 - chordBias);
      if (shouldSnap && !harmonicCtx.isChordTone(n.midi, n.time)) {
        const chordTones = harmonicCtx.chordTonesAt(n.time, Math.floor(n.midi / 12) - 1);
        if (chordTones.length > 0) {
          const nearest = chordTones.reduce((a, b) =>
            Math.abs(a - n.midi) < Math.abs(b - n.midi) ? a : b
          );
          notes[i] = { ...n, midi: nearest };
        }
      }
    }
  }

  // Store motif for next occurrence of this section type
  if (notes.length > 2 && _motifPropagator) {
    const intervals: number[] = [];
    const rhythm: number[] = [];
    const sorted = [...notes].sort((a, b) => a.time - b.time);
    for (let i = 1; i < Math.min(sorted.length, 8); i++) {
      intervals.push((sorted[i]!.midi ?? sorted[i]!.pitch ?? 60) - (sorted[i - 1]!.midi ?? sorted[i - 1]!.pitch ?? 60));
    }
    for (let i = 0; i < Math.min(sorted.length, 8); i++) {
      rhythm.push(sorted[i]!.time - (i === 0 ? Math.floor(sorted[i]!.time) : sorted[i - 1]!.time));
    }
    _motifPropagator.storeMotif(roleLabel, section.section, intervals, rhythm);
  }

  return notes.sort((left, right) => left.time - right.time || left.midi - right.midi);
}

const CALL_PHRASE_CACHE = new Map<string, MidiNoteEvent[]>();

/** First 4-bar phrase degree pattern per section anchor — reused with light variation later in the clip. */
const SECTION_PHRASE_MOTIF_DEGREE_CACHE = new Map<string, number[]>();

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
    const symbol = clipChordSymbolAt(section.barStart - 1 + bar, progression, `${key.tonic}m7`);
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
  const isBollywood = style === 'bollywood' || style === 'world';
  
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
  
  if (isBollywood) {
    // Bollywood/Tabla patterns
    // Select pattern based on section and density
    const patternType = pickVariation(
      ['dha', 'keherwa', 'dadra', 'rupak'] as const,
      _genToken,
      `tabla-pattern:${section.section}:${state.intensity}`
    );
    const patternPool = tablaPatterns[patternType] ?? tablaPatterns.dha;
    
    const density = state.noteDensity;
    const complexity = state.drumComplexity;
    
    for (let bar = 0; bar < section.barLength; bar += 1) {
      const barTime = section.barStart - 1 + bar;
      const barPattern = pickVariation(patternPool, _genToken, `tabla:${section.section}:${style}:${bar}`);
      
      // Map pattern steps to tabla strikes
      barPattern.forEach((step, index) => {
        const swingOffset = 0.04;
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
    
    console.log(`[TablaPercussion] Generated ${notes.length} notes with pattern: ${patternType}`);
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

function generateGuitarNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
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
    const symbol = clipChordSymbolAt(section.barStart - 1 + bar, progression, `${key.tonic}m7`);
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, 3),
      clamp(state.intensity + 0.04, 0.1, 1),
      `guitar:${section.section}:${bar}`,
      state.harmonicStyle,
      state.genre.chordStyle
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

// --- GM catalog pattern generators (General MIDI families for MuseScore_General.sf3) ---

const GM_BASS_MAX_NOTE_EXCLUSIVE = 55;

export function effectiveGmProgram(track: Track): number | undefined {
  if (typeof track.gmProgram === 'number') {
    return track.gmProgram;
  }
  if (typeof track.midiData?.gmProgram === 'number') {
    return track.midiData.gmProgram;
  }
  return undefined;
}

export type GmCatalogFamily =
  | 'bass'
  | 'piano_keys'
  | 'guitar'
  | 'strings_ensemble'
  | 'brass'
  | 'synth_lead'
  | 'synth_pad';

export function gmCatalogFamilyForProgram(gm: number, trackType: TrackType): GmCatalogFamily | null {
  if (['drums', 'kick', 'snare', 'hihat', 'clap'].includes(trackType)) {
    return null;
  }
  if (gm >= 32 && gm <= 39) {
    return 'bass';
  }
  if (gm >= 0 && gm <= 7) {
    return 'piano_keys';
  }
  if (gm >= 24 && gm <= 31) {
    return 'guitar';
  }
  if (gm >= 40 && gm <= 51) {
    return 'strings_ensemble';
  }
  if (gm >= 56 && gm <= 63) {
    return 'brass';
  }
  if (gm >= 80 && gm <= 87) {
    return 'synth_lead';
  }
  if (gm >= 88 && gm <= 95) {
    return 'synth_pad';
  }
  return null;
}

function midiVelocityTo01(midiVel: number): number {
  return clamp(midiVel / 127, 0.12, 1);
}

/**
 * Safe MIDI bounds per GM catalog family applied after expressive boost.
 * Authored velocities may exceed `maxMidi`; phrase shim runs first; then clamp (no pre-capped ramps).
 */
const GM_FAMILY_MIDI_LIMITS = {
  drums: { minMidi: 38, maxMidi: 127 },
  bass: { minMidi: 58, maxMidi: 94 },
  piano_keys: { minMidi: 50, maxMidi: 90 },
  guitar: { minMidi: 50, maxMidi: 94 },
  strings_ensemble: { minMidi: 40, maxMidi: 90 },
  brass: { minMidi: 80, maxMidi: 110 },
  synth_lead: { minMidi: 70, maxMidi: 110 },
  synth_pad: { minMidi: 30, maxMidi: 60 }
} as const;

type GmCatalogVelocityFamily = keyof typeof GM_FAMILY_MIDI_LIMITS;

/** Narrow band — GM catalog keeps authored velocity ranges; lifts phrase peaks without ducking quieter bars. */
function gmPhraseVelocityShim(barIndexInSection: number): number {
  const e = barExpressiveEnergy(barIndexInSection);
  const eb = barEnergyCurve(barIndexInSection % 8);
  return clamp(
    1 +
      Math.max(e.velocityMul - 1, 0) * 0.14 +
      (eb - 0.92) * 0.05 +
      Math.max(e.densityMul - 1, 0) * 0.04 +
      e.layeringBias * 0.038,
    1,
    1.14
  );
}

function barIndexForGmNote(section: ArrangementSectionConfig, time: number): number {
  const anchor = section.barStart - 1;
  return Math.max(0, Math.min(section.barLength - 1, Math.floor(Math.max(0, time - anchor))));
}

/** Boost in musical space first, then enforce safe MIDI lane (preserve relative dynamics until ceiling/floor). */
function finalizeGmCatalogVelocity01(
  velocity01: number,
  barIndexInSection: number,
  limits: (typeof GM_FAMILY_MIDI_LIMITS)[GmCatalogVelocityFamily]
): number {
  const gx = gmPhraseVelocityShim(barIndexInSection);
  const boostedMidi = velocity01 * 127 * gx;
  let m = boostedMidi;
  m = Math.min(m, limits.maxMidi);
  m = Math.max(m, limits.minMidi);
  const clampedMidi = clamp(Math.round(m), limits.minMidi, limits.maxMidi);
  return midiVelocityTo01(clampedMidi);
}

/** Phrase-aligned emphasis for GM catalog paths; clamp after all transformations (humanizeClip still applies groove/swing afterward). */
function applyGmCatalogExpressiveness(
  section: ArrangementSectionConfig,
  notes: MidiNoteEvent[],
  family: GmCatalogVelocityFamily
): MidiNoteEvent[] {
  const limits = GM_FAMILY_MIDI_LIMITS[family];
  return notes.map((ev) => ({
    ...ev,
    velocity: finalizeGmCatalogVelocity01(ev.velocity, barIndexForGmNote(section, ev.time), limits)
  }));
}

function noteGm(
  midi: number,
  time: number,
  duration: number,
  midiVelocity: number,
  meta?: { pan?: number; bendSemitones?: number }
): MidiNoteEvent {
  const base = note(midi, time, duration, midiVelocityTo01(midiVelocity));
  if (!meta || (meta.pan === undefined && meta.bendSemitones === undefined)) {
    return base;
  }
  return {
    ...base,
    ...(meta.pan !== undefined ? { pan: meta.pan } : {}),
    ...(meta.bendSemitones !== undefined ? { bendSemitones: meta.bendSemitones } : {})
  };
}

function strumOffsetBars(index: number, bpm: number, msStep: number): number {
  const stepSec = msStep / 1000;
  const barSec = (60 / bpm) * 4;
  return (index * stepSec) / barSec;
}

function gmDrumFlavor(state: TrackGenerationState): 'lofi' | 'hiphop' | 'rock' | 'edm' | 'other' {
  if (state.style === 'hiphop') {
    return 'hiphop';
  }
  if (state.style === 'rock') {
    return 'rock';
  }
  if (state.style === 'edm') {
    return 'edm';
  }
  if (state.style === 'lofi') {
    return 'lofi';
  }
  if (state.genre.drumStyle === 'trap') {
    return 'hiphop';
  }
  if (state.genre.drumStyle === 'edm') {
    return 'edm';
  }
  return 'other';
}

/** GM drum map: kick 36, snare 38, closed hi-hat 42, open 46, crash 49, ride 51. */
export function generateGmDrumKitNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const flavor = gmDrumFlavor(state);
  const swing = flavor === 'lofi' ? clamp(0.06 + state.genre.swing * 0.06, 0.04, 0.12) : 0.04;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const isChorus = section.section === 'chorus';

    if (flavor === 'rock') {
      [0, 1, 2, 3].forEach((step) => {
        notes.push(noteGm(36, barTime + beatStepToBars(step), 0.12, 95 + step, undefined));
      });
      [1, 3].forEach((step) => {
        notes.push(noteGm(38, barTime + beatStepToBars(step), 0.1, 92, undefined));
      });
      [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((step, i) => {
        notes.push(noteGm(42, barTime + beatStepToBars(step), 0.06, 70 - (i % 2) * 8, undefined));
      });
      if (isChorus && bar % 2 === 0) {
        notes.push(noteGm(49, barTime, 0.25, 88, undefined));
      }
    } else if (flavor === 'hiphop') {
      const kicks = [0, 2.25, 3.5];
      kicks.forEach((step, i) => {
        const kickDur = i === 0 ? 0.32 : 0.12;
        notes.push(noteGm(36, barTime + beatStepToBars(step), kickDur, 100 - i * 4, undefined));
      });
      [1, 3].forEach((step) => {
        notes.push(noteGm(38, barTime + beatStepToBars(step), 0.09, 95, undefined));
      });
      for (let s = 0; s < 16; s += 1) {
        const step = s / 4;
        if (s % 4 === 0) {
          continue;
        }
        const open = s === 14;
        notes.push(
          noteGm(open ? 46 : 42, barTime + beatStepToBars(step), open ? 0.1 : 0.04, open ? 76 : 62, undefined)
        );
      }
      if (state.drumComplexity > 0.55) {
        notes.push(noteGm(51, barTime + beatStepToBars(2.75), 0.14, 72, undefined));
      }
    } else if (flavor === 'edm') {
      [0, 1, 2, 3].forEach((step) => {
        notes.push(noteGm(36, barTime + beatStepToBars(step), 0.1, 102, undefined));
      });
      for (let s = 0; s < 16; s += 1) {
        const step = s / 4;
        notes.push(noteGm(42, barTime + beatStepToBars(step), 0.035, 58 + (s % 3) * 6, undefined));
      }
      [1, 3].forEach((step) => {
        notes.push(noteGm(38, barTime + beatStepToBars(step), 0.08, 90, undefined));
      });
    } else {
      const kickSteps = section.section === 'verse' ? [0, 2] : [0, 2, 3.5];
      kickSteps.forEach((step, i) => {
        notes.push(
          noteGm(36, barTime + beatStepToBars(swingTime(step, swing)), 0.14, 88 - i * 3, undefined)
        );
      });
      [1, 3].forEach((step) => {
        notes.push(noteGm(38, barTime + beatStepToBars(swingTime(step, swing)), 0.11, 90, undefined));
      });
      [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((step, i) => {
        const t = barTime + beatStepToBars(swingTime(step, swing));
        const open = isChorus && step >= 3.5;
        notes.push(noteGm(open ? 46 : 42, t, open ? 0.12 : 0.07, 68 - (i % 2) * 5, undefined));
      });
      if (isChorus && bar % 4 === 0) {
        notes.push(noteGm(49, barTime + beatStepToBars(0), 0.3, 85, undefined));
      }
    }
  }

  return applyGmCatalogExpressiveness(section, notes, 'drums');
}

/** Bass GM 32–39: single-voice roots/fifths, quarters and eighths; ceiling below G3. */
export function generateGmCatalogBassNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 2;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    if (shouldSkipIntroSparseBar(section, barTime, 1)) {
      continue;
    }

    const chord = parseChordSymbol(clipChordSymbolAt(barTime, progression, `${key.tonic}m7`), key, octave);
    let root = chord[0] ?? getRootMidi(key.tonic, octave);
    const fifth = root + 7;
    root = clamp(root, 21, GM_BASS_MAX_NOTE_EXCLUSIVE - 1);
    const fifthClamped = clamp(fifth, 21, GM_BASS_MAX_NOTE_EXCLUSIVE - 1);

    notes.push(noteGm(root, barTime + beatStepToBars(0), 0.24, 78, undefined));

    const followBeats = pickVariation(
      [
        [2, 2.75],
        [2, 3],
        [1.5, 2.5],
        [2.5],
        [1, 2.5, 3.5]
      ],
      _genToken,
      `gm-bass-fol:${state.genre.id}:${section.section}:${bar}`
    );
    followBeats.forEach((bst, li) => {
      const useFifth = deterministicUnit(`${_genToken}:gm-bass-5:${bar}:${li}`) > 0.42;
      const midi = useFifth ? fifthClamped : root;
      notes.push(noteGm(midi, barTime + beatStepToBars(bst), 0.11, 72 - li * 2, undefined));
    });

    if (bar < section.barLength - 1 && deterministicUnit(`${_genToken}:gm-bass-antic:${bar}`) > 0.5) {
      const nextRoot =
        parseChordSymbol(clipChordSymbolAt(barTime + 1, progression, `${key.tonic}m7`), key, octave)[0] ?? root;
      const ap = clamp(bassAnticipationApproachTone(root, nextRoot), 21, GM_BASS_MAX_NOTE_EXCLUSIVE - 1);
      notes.push(noteGm(ap, barTime + beatStepToBars(3.875), 0.09, 64, undefined));
    }
  }

  return applyGmCatalogExpressiveness(section, notes, 'bass');
}

/** Piano / keys GM 0–7: LH root+fifth, RH ≤3 chord tones, MIDI vel 50–90. */
export function generateGmCatalogPianoKeysNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const lhOct = state.registerHint === 'low' ? 2 : 3;
  const rhOct = 4;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const symbol = clipChordSymbolAt(barTime, progression, `${key.tonic}m7`);
    const chordLow = parseChordSymbol(symbol, key, lhOct);
    const chordMid = parseChordSymbol(symbol, key, rhOct);
    const voiced = voiceChord(chordMid, state.intensity, `gm-piano:${bar}`, state.harmonicStyle);
    const root = chordLow[0] ?? getRootMidi(key.tonic, lhOct);
    const fifth = root + 7 <= 64 ? root + 7 : root - 5;

    notes.push(noteGm(root, barTime, 0.88, 56, undefined));
    notes.push(noteGm(fifth, barTime, 0.88, 52, undefined));

    const top3 = [...voiced].sort((a, b) => a - b).slice(-3);
    const spread = strumOffsetBars(1, state.bpm, 15);
    top3.forEach((midi, i) => {
      notes.push(noteGm(midi, barTime + i * spread, 0.75, 58 + i * 8, undefined));
    });
  }

  return applyGmCatalogExpressiveness(section, notes, 'piano_keys');
}

/** Guitar GM 24–31: strum (10–20 ms stagger) or arpeggio; max six simultaneous strings. */
export function generateGmCatalogGuitarNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const strumMs = deterministicRange(`${_genToken}:gm-guitar-strum`, 12, 22);
  const arpMode = state.noteDensity > 0.55 && deterministicUnit(`${_genToken}:gm-guitar-mode`) > 0.45;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const symbol = clipChordSymbolAt(barTime, progression, `${key.tonic}m7`);
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, 3),
      clamp(state.intensity + 0.04, 0.1, 1),
      `gm-gtr:${bar}`,
      state.harmonicStyle,
      state.genre.chordStyle
    );
    const pcs = [...voiced].sort((a, b) => a - b).slice(0, 6);

    if (arpMode) {
      const pattern = [0, 0.25, 0.5, 0.75, 1, 1.25];
      pattern.forEach((step, i) => {
        const midi = pcs[i % pcs.length] ?? 60;
        notes.push(noteGm(midi, barTime + beatStepToBars(step), 0.18, 72 - i, undefined));
      });
    } else {
      pcs.forEach((midi, index) => {
        const off = strumOffsetBars(index, state.bpm, strumMs);
        notes.push(noteGm(midi, barTime + off, 0.55, 68 - index * 4, undefined));
      });
    }
  }

  return applyGmCatalogExpressiveness(section, notes, 'guitar');
}

/** Strings / ensemble GM 40–51: long tones, full voicing, layered velocity swell 40→90. */
export function generateGmCatalogStringsNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 4;
  const velRamp = [40, 55, 70, 94];

  for (let bar = 0; bar < section.barLength; bar += 2) {
    const barTime = section.barStart - 1 + bar;
    const span = Math.min(2, section.barLength - bar);
    const symbol = clipChordSymbolAt(section.barStart - 1 + bar, progression, `${key.tonic}m7`);
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, octave),
      clamp(state.intensity, 0.35, 1),
      `gm-str:${bar}`,
      state.harmonicStyle
    );

    voiced.forEach((midi) => {
      velRamp.forEach((velMidi, k) => {
        const tOff = beatStepToBars(k * 0.25);
        const dur = Math.max(0.4, span * 0.92 - tOff);
        notes.push(noteGm(midi, barTime + tOff, dur, velMidi, undefined));
      });
    });
  }

  return applyGmCatalogExpressiveness(section, notes, 'strings_ensemble');
}

/** Brass GM 56–63: short syncopated hits, ≤3 simultaneous voices. */
export function generateGmCatalogBrassNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const hits = [0, 0.75, 1.5, 2.25, 3.25];
  const octave = 4;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const symbol = clipChordSymbolAt(barTime, progression, `${key.tonic}m7`);
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, octave),
      state.intensity,
      `gm-brass:${bar}`,
      state.harmonicStyle
    );
    const trio = [...voiced].sort((a, b) => a - b).slice(0, 3);

    hits.forEach((step, hi) => {
      if (section.section === 'intro' && hi === 0) {
        return;
      }
      const midi = trio[hi % trio.length] ?? trio[0] ?? 60;
      const vel = 80 + (hi % 3) * 10;
      notes.push(noteGm(midi, barTime + beatStepToBars(step), 0.095, clamp(vel, 80, 110), undefined));
    });
  }

  return applyGmCatalogExpressiveness(section, notes, 'brass');
}

/** Synth lead GM 80–87: single-note line, eighth/sixteenth grid; occasional bend hint. */
export function generateGmCatalogSynthLeadNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const pcs = getScalePitchClasses(key.tonic, key.isMinor ? 'minor' : 'major');
  let prev = 60;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const sixteenth = deterministicUnit(`${_genToken}:gm-lead-div:${bar}`) > 0.35;
    const grid = sixteenth
      ? Array.from({ length: 16 }, (_, i) => i / 4)
      : [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];

    grid.forEach((step, si) => {
      if (deterministicUnit(`${_genToken}:gm-lead-sk:${bar}:${si}`) > 0.65) {
        return;
      }
      const delta = deterministicRange(`${_genToken}:gm-int:${bar}:${si}`, -4, 5);
      let midi = clamp(prev + delta, 55, 84);
      let guard = 24;
      while (!pcs.includes(((midi % 12) + 12) % 12) && guard > 0) {
        midi -= 1;
        guard -= 1;
      }
      const bend =
        si > 0 && deterministicUnit(`${_genToken}:gm-sl:${bar}:${si}`) > 0.88 ? ({ bendSemitones: 2 } as const) : undefined;
      notes.push(
        noteGm(midi, barTime + beatStepToBars(step), sixteenth ? 0.08 : 0.16, 82, bend)
      );
      prev = midi;
    });
  }

  return applyGmCatalogExpressiveness(section, notes, 'synth_lead');
}

/** Synth pad GM 88–95: whole-bar chords, MIDI vel 30–60, wide pan spread. */
export function generateGmCatalogSynthPadNotes(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 3;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;
    const symbol = clipChordSymbolAt(barTime, progression, `${key.tonic}m7`);
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, octave),
      clamp(state.intensity * 0.85, 0.2, 0.75),
      `gm-pad:${bar}`,
      state.harmonicStyle
    );
    const ordered = [...voiced].sort((a, b) => a - b);
    const n = ordered.length;

    ordered.forEach((midi, i) => {
      const pan = n <= 1 ? 0 : -0.85 + (1.7 * i) / Math.max(1, n - 1);
      const velMidi = 30 + Math.round((54 - 30) * (i / Math.max(1, n - 1)));
      notes.push(noteGm(midi, barTime, 0.92, clamp(velMidi, 26, 62), { pan }));
    });
  }

  return applyGmCatalogExpressiveness(section, notes, 'synth_pad');
}

function generateTextureNotes(
  track: Track,
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.texture ?? [0.4, 0.34, 0.3, 0.26];
  const padStyle = state.recipe.padStyle?.toLowerCase() ?? '';
  const plan = _compositionPlan?.bySection.get(section.section);
  const planOctave: number = plan?.textureRegister === 'low' ? 3
    : plan?.textureRegister === 'high' ? 6
    : plan?.textureRegister === 'wide' ? 4
    : 4;
  const octave = track.type === 'strings' ? Math.max(5, planOctave) : planOctave;
  const planDensity = plan?.textureDensity ?? 0.5;
  const phraseSpan = (plan && planDensity < 0.4) ? 2
    : track.type === 'strings' || section.section === 'intro' || section.section === 'outro' ? 2
    : 1;
  const isPadFamily = track.type === 'pads' || track.type === 'synth';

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
    const barTime = section.barStart - 1 + bar;
    const chord = harmonicCtx
      ? harmonicCtx.chordTonesAt(barTime, octave)
      : parseChordSymbol(clipChordSymbolAt(barTime, progression, `${key.tonic}m7`), key, octave);
    const voiced = voiceChord(
      chord,
      clamp(state.intensity + 0.08, 0.1, 1),
      `${track.type}:${section.section}:${bar}:texture`,
      state.harmonicStyle,
      state.genre.chordStyle
    );
    const time = section.barStart - 1 + bar;
    
    // TEXTURE RULE: Long sustain across bars, not short melodic notes
    const textureDurCap = planDensity > 0.7 ? 4 : planDensity > 0.4 ? 2.5 : 1.5;
    const duration = isTexture 
      ? Math.min(Math.max(2, section.barLength - bar), textureDurCap)
      : (padStyle.includes('slow attack') ? Math.max(1.6, phraseLength + 0.45) : Math.max(1.2, phraseLength + 0.18));
    
    const voiceCount = Math.max(1, Math.ceil(planDensity * 4));
    let textureNotes = track.type === 'strings'
      ? voiced.slice(-voiceCount)
      : voiced.slice(1, voiceCount + 1);

    // Randomly drop texture notes for variety - DISABLED for texture tracks
    if (!isTexture && deterministicUnit(`${_genToken}:tex-drop:${track.type}:${section.section}:${bar}`) > 0.4) {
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

    if (track.type === 'strings' && section.section === 'chorus') {
      voiced.slice(-2).forEach((midi, index) => {
        notes.push(note(midi + 12, time + Math.max(0.25, phraseLength - 0.4), 0.28, clamp((velocities[index] ?? 0.32) + 0.08, 0.2, 0.82)));
      });
    }

    // Add octave doubling for richness
    if (deterministicUnit(`${_genToken}:tex-octave:${track.type}:${section.section}:${bar}`) > 0.55) {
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
  progression: string[],
  harmonicCtx?: HarmonicContext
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
    const symbol = clipChordSymbolAt(section.barStart - 1 + bar, progression, `${key.tonic}m7`);
    const voiced = voiceChord(
      parseChordSymbol(symbol, key, 4),
      clamp(state.intensity, 0.1, 0.84),
      `ambient:${section.section}:${bar}`,
      state.harmonicStyle,
      state.genre.chordStyle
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

function generateFxNotes(section: ArrangementSectionConfig, state: TrackGenerationState, key: ReturnType<typeof parseKey>, harmonicCtx?: HarmonicContext): MidiNoteEvent[] {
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
  instrumentType: TrackType,
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  
  const octave = instrumentType === 'violin' ? 4 
    : instrumentType === 'cello' ? 3
    : 5;
  
  const motif = [0, 2, 4, 7];
  
  for (let bar = 0; bar < section.barLength; bar += 2) {
    const symbol = clipChordSymbolAt(section.barStart - 1 + bar, progression, `${key.tonic}m`);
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
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const root = getRootMidi(key.tonic, 4);
  
  const dur = Math.min(section.barLength * 4, 4);
  notes.push(note(root, section.barStart - 1, dur, clamp(0.3 + state.noteDensity * 0.1, 0.2, 0.5)));
  notes.push(note(root + 7, section.barStart - 1, dur, clamp(0.2 + state.noteDensity * 0.08, 0.12, 0.35)));
  
  if (state.intensity > 0.5) {
    notes.push(note(root + 12, section.barStart, dur - 1, clamp(0.15 + state.noteDensity * 0.05, 0.1, 0.25)));
  }
  
  console.log(`[FallbackAmbient] Generated ${notes.length} notes (capped duration=${dur})`);
  return notes;
}

function generateFallbackHarmony(
  section: ArrangementSectionConfig,
  state: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 4;
  
  for (let bar = 0; bar < section.barLength; bar += 2) {
    const symbol = clipChordSymbolAt(section.barStart - 1 + bar, progression, `${key.tonic}m`);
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
  progression: string[],
  harmonicCtx?: HarmonicContext
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = 1;
  
  for (let bar = 0; bar < section.barLength; bar++) {
    const symbol = clipChordSymbolAt(section.barStart - 1 + bar, progression, `${key.tonic}m`);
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
  const template = track.midiData?.template;
  const seed = `${_genToken}:${track.id}:${section.section}:${section.barStart}`;

  let grooveTemplate: GrooveTemplate =
    state.genre.id === 'punjabi'
      ? 'none'
      : _genCtx?.grooveProfile?.microtimingTemplate === 'boom-bap-pocket'
        ? 'trap'
        : _genCtx?.grooveProfile?.microtimingTemplate === 'trap-push'
          ? 'trap'
          : _genCtx?.grooveProfile?.microtimingTemplate === 'house-drive'
            ? 'house'
            : _genCtx?.grooveProfile?.microtimingTemplate === 'lofi-lazy'
              ? 'lofi'
              : state.genre.drumStyle === 'edm'
                ? 'house'
                : state.genre.id === 'lofi'
                  ? 'lofi'
                  : template === 'lofi'
                    ? 'lofi'
                    : template === 'hiphop'
                      ? 'trap'
                      : 'none';

  const humanized = humanizeMidi(notes as any, {
    trackType: track.type,
    bpm,
    seed,
    grooveTemplate,
    ...(state.musicalIntent ? { musicalIntent: state.musicalIntent } : {}),
    arrangementSection: section.section
  });
  const grooveSeed = `${_genToken}:${track.id}:${section.section}`;
  const swung = applyGroove(humanized as any, state.genre, grooveSeed) as unknown as MidiNoteEvent[];
  const genRole = getTrackRole(track.type);
  const microTimed = _genCtx
    ? applyGenreAwareGroove(
        swung as any,
        _genCtx.grooveProfile.microtimingTemplate,
        _genCtx.grooveProfile.swing,
        genRole,
        section.barStart,
        `${grooveSeed}:micro`
      )
    : swung;
  /** AI paths only: tighten timing toward sixteenth-note grid without killing human feel. */
  return applyAiQuantizeStrength(microTimed as MidiNoteEvent[], state.beatsPerBar, DEFAULT_AI_QUANTIZE_STRENGTH);
}

function clipPatternName(track: Track, section: ArrangementSectionConfig, state: TrackGenerationState, profile?: ArrangementProfile): string {
  if (track.type === 'drums') {
    const pattern = state.recipe.drumPattern ?? {};
    return `ai-${section.section}-drums-k${pattern.kick?.length ?? 0}-s${pattern.snare?.length ?? 0}-h${pattern.hat?.length ?? 0}-i${Math.round(state.intensity * 100)}`;
  }

  if (track.type === 'piano') {
    const progression = state.recipe.progression ?? [];
    const instrumentation = profile?.instrumentation.join('-') ?? 'arranged';
    return `ai-${section.section}-${state.harmonicStyle}-${clipChordSymbolAt(section.barStart - 1, progression, 'chords')}-${instrumentation}`;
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
  sectionHarmony: SectionHarmony,
  plan: ArrangementPlan,
  tracker: TrackRoleTracker | undefined,
  playOpts?: TrackPlayOptions
): MidiClip | null {
  const profile = arrangementProfile(plan, section);
  const realismSeed = `${_genToken}:${track.id}:${section.section}:${section.barStart}`;
  _clipSectionHarmony = sectionHarmony;
  const progression = [...sectionHarmony.chords];
  const secPlan = _compositionPlan?.bySection.get(section.section) ?? null;

  // Restore voice leading continuity from previous section
  const vPrev = _voiceLeadMemory.get(track.type);
  if (vPrev) {
    _voiceLeadPrevChord = vPrev;
  }

  try {
  if (!trackIsActive(track, profile)) {
    return null;
  }

  if (!shouldTrackPlay(track.type, section.section, realismSeed, playOpts)) {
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

  if (
    role === 'texture'
    && resolveTrackContinuityTier(track) !== 'foundation'
    && rule.minTracks
    && tracker
    && !tracker.hasMelodyTrack
  ) {
    console.log(`[buildSectionClip] ${track.name}: decorative texture skipped (no melody track in section)`);
    return null;
  }

  const state = sectionState(baseState, section.section, profile);
  const pattern = clipPatternName(track, section, state, profile);

  const harmonicCtx = createHarmonicContext({
    section: section.section,
    barStart: section.barStart,
    barLength: section.barLength,
    key,
    chordProgression: progression,
    intensity: state.intensity,
    motif: _globalMotif,
    seed: `${_genToken}:hctx:${section.section}:${track.id}`,
  });
  harmonicCtx.resetVoiceLeading();

  const gmProgram = effectiveGmProgram(track);
  const gmFamily =
    typeof gmProgram === 'number' ? gmCatalogFamilyForProgram(gmProgram, track.type) : null;
  let rawNotes: MidiNoteEvent[];
  
  if (track.type === 'drums') {
    const minimalMode = role === 'rhythm' && rule?.minimalMode;
    rawNotes = generateDrumNotes(section, state, minimalMode);
  } else if (track.type === 'kick') {
    rawNotes = generateKickNotes(section, state);
  } else if (track.type === 'snare') {
    rawNotes = generateSnareNotes(section, state);
  } else if (track.type === 'hihat') {
    rawNotes = generateHihatNotes(section, state);
  } else if (track.type === 'percussion') {
    if (track.name.toLowerCase().includes('tabla')) {
      rawNotes = generateTablaNotes(section, state);
    } else if (track.name.toLowerCase().includes('dholak')) {
      rawNotes = generateDholakNotes(section, state);
    } else {
      rawNotes = generatePercussionNotes(section, state);
    }
  } else if (gmFamily === 'bass') {
    rawNotes = generateGmCatalogBassNotes(section, state, key, progression, harmonicCtx);
  } else if (gmFamily === 'piano_keys') {
    if (isSecondary) {
      console.log(`[buildSectionClip] ${track.name}: secondary harmony - using simplified sustained chords`);
      rawNotes = generateSimplifiedChordNotes(section, state, key, progression, harmonicCtx);
    } else {
      rawNotes = generateGmCatalogPianoKeysNotes(section, state, key, progression, harmonicCtx);
    }
  } else if (gmFamily === 'guitar') {
    rawNotes = generateGmCatalogGuitarNotes(section, state, key, progression, harmonicCtx);
  } else if (gmFamily === 'strings_ensemble') {
    rawNotes = generateGmCatalogStringsNotes(section, state, key, progression, harmonicCtx);
  } else if (gmFamily === 'brass') {
    rawNotes = generateGmCatalogBrassNotes(section, state, key, progression, harmonicCtx);
  } else if (gmFamily === 'synth_lead') {
    rawNotes = generateGmCatalogSynthLeadNotes(section, state, key, progression, harmonicCtx);
  } else if (gmFamily === 'synth_pad') {
    rawNotes = generateGmCatalogSynthPadNotes(section, state, key, progression, harmonicCtx);
  } else if (track.type === 'bass' || track.type === 'sub_bass' || track.type === 'synth_bass') {
    rawNotes = generateBassNotes(section, state, key, progression, harmonicCtx);
  } else if (track.type === 'piano' || track.type === 'electric_piano' || track.type === 'organ') {
    if (isSecondary) {
      console.log(`[buildSectionClip] ${track.name}: secondary harmony - using simplified sustained chords`);
      rawNotes = generateSimplifiedChordNotes(section, state, key, progression, harmonicCtx);
    } else {
      rawNotes = generateChordNotes(section, state, key, progression, track.type, harmonicCtx);
    }
  } else if (track.type === 'guitar' || track.type === 'acoustic_guitar' || track.type === 'electric_guitar') {
    rawNotes = generateGuitarNotes(section, state, key, progression, harmonicCtx);
  } else if (track.type === 'lead' || track.type === 'synth_lead' || track.type === 'pluck' || track.type === 'vocals' || track.type === 'violin' || track.type === 'cello') {
    const mi = state.musicalIntent;
    const rep = mi?.repetitionVsVariation ?? 0;
    let densityValue = leadDensityForEngine(state, section.section, mi);
    if (state.genre.melodyStyle === 'hooky') {
      densityValue = densityValue === 'low' ? 'medium' : densityValue === 'medium' ? 'high' : 'high';
    } else if (state.genre.melodyStyle === 'sparse') {
      densityValue = densityValue === 'high' ? 'medium' : densityValue === 'medium' ? 'low' : 'low';
    }
    const useChorusReuse =
      section.section === 'chorus' &&
      track.isPrimaryMelody === true &&
      _verseLeadMotifSnapshot !== null &&
      rep >= 0.38 &&
      (mi?.melodicRole === 'hook' || rep >= 0.52);

    if (useChorusReuse && _verseLeadMotifSnapshot) {
      rawNotes = remapChorusLeadFromVerse(
        _verseLeadMotifSnapshot.notes,
        _verseLeadMotifSnapshot.sourceBarLength,
        section,
        key,
        progression,
        mi,
        `${realismSeed}:reuse`
      );
    } else if (section.barLength >= 4) {
      try {
        const scale = key.isMinor ? 'minor' : 'major';
        const engineNotes = engineGenerateMelody({
          key: key.tonic,
          scale,
          chords: progression,
          bars: section.barLength,
          mood: state.mood,
          density: densityValue,
          octaveRange: [4, 6],
          token: _genToken,
          sectionType: section.section,
          ...(mi?.chordToneBias !== undefined ? { chordToneBias: mi.chordToneBias } : secPlan?.melodyChordToneBias !== undefined ? { chordToneBias: secPlan.melodyChordToneBias } : {}),
          ...(mi?.melodicContour !== undefined ? { melodicContour: mi.melodicContour } : (secPlan?.melodicContour && secPlan.melodicContour !== 'jagged') ? { melodicContour: secPlan.melodicContour } : {}),
          ...(mi?.phraseLengthBars !== undefined ? { phraseLengthBars: mi.phraseLengthBars } : {})
        });

        rawNotes = engineNotes.map((n: Note) => note(n.pitch, n.time, n.duration, n.velocity));
      } catch (err) {
        console.warn('[MelodyEngine] Error, falling back to generateLeadNotes:', err);
        rawNotes = generateLeadNotes(section, state, key, progression, harmonicCtx);
      }
    } else {
      rawNotes = generateLeadNotes(section, state, key, progression, harmonicCtx);
    }

    if (section.section === 'verse' && track.isPrimaryMelody === true && rep >= 0.35 && rawNotes.length > 0) {
      _verseLeadMotifSnapshot = { notes: rawNotes.map((n) => ({ ...n })), sourceBarLength: section.barLength };
    }
  } else if (track.type === 'strings' || track.type === 'pads' || track.type === 'choir_pad' || track.type === 'synth') {
    rawNotes = generateTextureNotes(track, section, state, key, progression, harmonicCtx);
  } else if (track.type === 'ambient' || track.type === 'ambient_pad') {
    // Use ambient generator for ambient and ambient_pad tracks
    rawNotes = generateAmbientNotes(section, state, key, progression, harmonicCtx);
  } else {
    rawNotes = generateFxNotes(section, state, key, harmonicCtx);
  }
  
  // SAFETY FALLBACK: If track is active but generated 0 notes, use fallback generator
  if (rawNotes.length === 0) {
    const role = getGeneratorRole(track.type);
    
    if (role === 'melody') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using melody fallback`);
      rawNotes = generateFallbackMelody(section, state, key, progression, track.type, harmonicCtx);
    } else if (role === 'ambient') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using ambient fallback`);
      rawNotes = generateFallbackAmbient(section, state, key, progression, harmonicCtx);
    } else if (role === 'harmony') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using harmony fallback`);
      rawNotes = generateFallbackHarmony(section, state, key, progression, harmonicCtx);
    } else if (role === 'bass') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using bass fallback`);
      rawNotes = generateFallbackBass(section, state, key, progression, harmonicCtx);
    } else if (role === 'percussion') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using percussion fallback`);
      rawNotes = generateFallbackPercussion(section, state);
    } else if (role === 'drum') {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using rhythm fallback`);
      rawNotes = generateFallbackRhythm(section, state, track.type);
    } else {
      console.warn(`[MidiGenerator] Fallback: "${track.name}" (${track.type}) generated 0 notes, using FX fallback`);
      rawNotes = generateFxNotes(section, state, key, harmonicCtx);
    }
  }

  // ----- CompositionPlan modulation: apply per-section energy/tension/density to raw notes -----
  if (_compositionPlan && rawNotes.length > 0) {
    const secPlan = _compositionPlan.bySection.get(section.section);
    if (secPlan) {
      const role = getTrackRole(track.type);
      let velScale = 1.0;
      let densityTarget = 1.0;
      let octaveShift = 0;

      switch (role) {
        case 'rhythm':
          velScale = 0.5 + 0.5 * secPlan.drumsEnergy;
          densityTarget = 0.4 + 0.6 * secPlan.drumsEnergy;
          break;
        case 'bass':
          velScale = 0.6 + 0.4 * secPlan.energyTarget;
          densityTarget = 0.5 + 0.5 * secPlan.densityTarget;
          break;
        case 'harmony':
          velScale = 0.5 + 0.5 * secPlan.energyTarget;
          densityTarget = 0.4 + 0.6 * secPlan.densityTarget;
          break;
        case 'melody':
          velScale = 0.6 + 0.4 * secPlan.energyTarget;
          densityTarget = 0.5 + 0.5 * secPlan.densityTarget;
          break;
        case 'texture':
          velScale = 0.4 + 0.6 * secPlan.textureDensity;
          densityTarget = secPlan.textureDensity;
          break;
        default:
          velScale = 0.5 + 0.5 * secPlan.energyTarget;
          densityTarget = 0.5 + 0.5 * secPlan.densityTarget;
      }

      // Build per-bar energy lookup from _genCtx arrangementBlueprint's energyArc
      const barEnergyMap = new Map<number, number>();
      if (_genCtx) {
        const arrSec = _genCtx.arrangementBlueprint.sections.find((a) => a.section === section.section);
        if (arrSec?.energyArc) {
          for (const ep of arrSec.energyArc) {
            const globalBar = section.barStart - 1 + ep.bar;
            barEnergyMap.set(globalBar, ep.energy);
          }
        }
      }

      // Scale velocities with per-bar energy from energyArc
      let modulated: MidiNoteEvent[] = rawNotes.map((n) => {
        const noteBar = typeof n.time === 'number' ? Math.floor(n.time) : section.barStart - 1;
        const barEnergy = barEnergyMap.get(noteBar) ?? velScale;
        const perBarScale = 0.3 + 0.7 * barEnergy;
        return {
          ...n,
          velocity: clamp(
            (n.velocity ?? 0.5) * perBarScale,
            0.05, 1
          ),
          duration: role === 'texture'
            ? Math.min(n.duration ?? 2, Math.max(0.5, 4 * secPlan.textureDensity))
            : n.duration,
        };
      });

      // Optionally thin notes when density target is low
      if (densityTarget < 0.5 && modulated.length > 4) {
        const keepEvery = Math.round(1 / Math.max(0.15, densityTarget));
        modulated = modulated.filter((_, i) => i % keepEvery === 0 || modulated.length <= 4);
      }

      // Octave shift for melody/harmony roles
      if (octaveShift !== 0) {
        modulated = modulated.map((n) => ({
          ...n,
          midi: (n.midi ?? n.pitch ?? 60) + octaveShift,
        }));
      }

      rawNotes = modulated;
    }
  }

  const loopBars = getLoopLength(`${realismSeed}:loop`);
  const loopedNotes = buildLoopedSectionNotes(rawNotes, section, loopBars);
  const droppedNotes = applyDropouts(loopedNotes as any, section.section, `${realismSeed}:dropout`, track.type) as unknown as MidiNoteEvent[];

  const enrichmentSeed = `${_genToken}:density:${track.id}:${section.section}:${section.barStart}`;
  const genRole = getTrackRole(track.type);
  const genGenreId = state.genre.id;

  const densityProfile = getDensityProfile(genGenreId, genRole);
  const shouldEnrich = densityProfile.targetNotesPerBar > 0.5 && droppedNotes.length > 0;

  let enrichedBeforeHumanize: MidiNoteEvent[] = droppedNotes;

  if (shouldEnrich) {
    enrichedBeforeHumanize = applyDensityEnrichment(droppedNotes, section.barStart, section.barLength, {
      genreId: genGenreId,
      role: genRole,
      section: section.section,
      intensity: state.intensity,
      seed: enrichmentSeed,
      chordProgression: progression,
      getChordTonesFn: (time: number) => harmonicCtx.chordTonesAt(time, 4),
      getScaleNotesFn: (time: number) => harmonicCtx.getScaleNotes(48, 84),
    });
  }

  const transitionSeed = `${_genToken}:transition:${track.id}:${section.section}`;
  const tensionIntensity = clamp(state.intensity + harmonicCtx.tensionAt(section.barStart) * 0.2, 0, 1);
  const transConfig: TransitionConfig = {
    genreId: genGenreId,
    role: genRole,
    section: section.section,
    barLength: section.barLength,
    intensity: tensionIntensity,
    seed: transitionSeed,
    profile: densityProfile,
    getChordTonesFn: (time: number) => harmonicCtx.chordTonesAt(time, 4),
  };
  enrichedBeforeHumanize = applyTransitionNotes(
    enrichedBeforeHumanize,
    section.barStart,
    section.barLength,
    transConfig
  );

  const mutationSeed = `${_genToken}:mutation:${track.id}:${section.section}`;
  const phraseIndex = Math.floor((section.barStart - 1) / 4);
  enrichedBeforeHumanize = applyVelocityArchitecture(
    enrichedBeforeHumanize,
    section.barStart,
    {
      genreId: genGenreId,
      role: genRole,
      section: section.section,
      barLength: section.barLength,
      barStart: section.barStart,
      intensity: state.intensity,
      seed: mutationSeed,
      phraseIndex,
    } as VelocityArchConfig
  );

  enrichedBeforeHumanize = applyRepetitionMutation(
    enrichedBeforeHumanize,
    section.barStart,
    section.barLength,
    {
      genreId: genGenreId,
      role: genRole,
      section: section.section,
      barLength: section.barLength,
      barStart: section.barStart,
      intensity: state.intensity,
      seed: mutationSeed,
      mutationInterval: 4,
    } as MutationConfig
  );

  let notes = humanizeClipNotes(track, section, state, enrichedBeforeHumanize);

  notes = applyGrooveProfile(notes, track.type, state.genre.id, `${_genToken}:${track.id}:${section.section}`);

  if (notes.length === 0) {
    console.warn(`[MidiGenerator] Skipping empty clip for "${track.name}" (${track.type}) section=${section.section} bars=${section.barStart}-${section.barStart + section.barLength}`);
    return null;
  }

  const rawNotesLen = rawNotes.length;
  const loopedLen = loopedNotes.length;
  const droppedLen = droppedNotes.length;
  const enrichedLen = enrichedBeforeHumanize.length;
  const finalLen = notes.length;
  const rejected = Math.max(0, enrichedLen - finalLen);
  const avgDuration = notes.length > 0
    ? notes.reduce((s, n) => s + (n.duration ?? ticksToBars(n.durationTicks)), 0) / notes.length
    : 0;
  const avgDensity = notes.length > 0
    ? notes.length / Math.max(1, section.barLength)
    : 0;

  const uniquePitches = new Set(notes.map(n => n.midi ?? n.pitch)).size;
  const rhythmicBeats = new Set(notes.map(n => {
    const t = typeof n.time === 'number' ? n.time : 0;
    return Math.round((t % 1) * 16) / 16;
  })).size;
  const velValues = notes.map(n => n.velocity);
  const velMean = velValues.length > 0 ? velValues.reduce((a, b) => a + b, 0) / velValues.length : 0;
  const velVariance = velValues.length > 1
    ? velValues.reduce((sum, v) => sum + (v - velMean) ** 2, 0) / velValues.length
    : 0;
  const syncopationScore = notes.filter(n => {
    const t = typeof n.time === 'number' ? n.time : 0;
    const beatPos = (t % 1) * 4;
    return beatPos % 1 > 0.05;
  }).length;
  const motifRepeats = uniquePitches <= 2 && rhythmicBeats <= 3 ? 0 : 1;

  const qualityFlags: string[] = [];
  if (avgDensity < 0.5) qualityFlags.push('LOW_DENSITY');
  if (uniquePitches <= 1) qualityFlags.push('NO_PITCH_MOVE');
  if (rhythmicBeats <= 2) qualityFlags.push('NO_RHYTHM');
  if (velVariance < 0.005) qualityFlags.push('FLAT_VELOCITY');
  if (syncopationScore === 0) qualityFlags.push('NO_SYNC');
  const qualityTag = qualityFlags.length > 0 ? ` [${qualityFlags.join('|')}]` : '';

  console.log(
    `[MidiGen] Track="${track.name}" Type=${track.type} Section=${section.section} Bars=${section.barLength} ` +
    `Raw=${rawNotesLen} Looped=${loopedLen} Dropped=${droppedLen} Enriched=${enrichedLen} Humanized=${finalLen} ` +
    `Rejected=${rejected} Density=${avgDensity.toFixed(4)}/bar AvgDur=${avgDuration.toFixed(4)} ` +
    `Intensity=${state.intensity.toFixed(3)} NoteDensity=${state.noteDensity.toFixed(4)} ` +
    `Generator=${getGeneratorRole(track.type)}${qualityTag}` +
    ` | Pitch=${uniquePitches} Rhythm=${rhythmicBeats} Sync=${syncopationScore} VelVar=${velVariance.toFixed(4)}`
  );

  // Save voice leading state for next section
  if (_voiceLeadPrevChord !== null) {
    _voiceLeadMemory.set(track.type, [..._voiceLeadPrevChord]);
  }

  return syncClipFields({
    ...createClip(section, pattern, notes, midiChannelForTrackType(track.type)),
    trackId: track.id
  });
  } finally {
    _clipSectionHarmony = null;
  }
}

function generateClipsForSection(
  track: Track,
  section: ArrangementSectionConfig,
  baseState: TrackGenerationState,
  key: ReturnType<typeof parseKey>,
  timelineHarmony: SectionHarmony,
  plan: ArrangementPlan,
  tracker: TrackRoleTracker | undefined,
  playOpts?: TrackPlayOptions
): MidiClip[] {
  const sectionSeed = `${_genToken}:${track.id}:${section.section}:${section.barStart}`;
  const sectionProfile = arrangementProfile(plan, section);

  if (!trackIsActive(track, sectionProfile)) {
    return [];
  }
  if (!shouldTrackPlay(track.type, section.section, sectionSeed, playOpts)) {
    return [];
  }

  const clips: MidiClip[] = [];
  const sectionRootStartBar = section.barStart;
  const sectionStart = section.barStart;
  const sectionEndExclusive = section.barStart + section.barLength;
  let currentBar = sectionStart;

  const primaryAiMelody =
    playOpts?.aiMusicPlanApplied === true &&
    playOpts?.primaryMelody === true &&
    (track.type === 'lead' ||
      track.type === 'synth_lead' ||
      track.type === 'pluck' ||
      track.isPrimaryMelody === true);

  const backboneTier = resolveTrackContinuityTier(track);
  const mergeGrooveAcrossSectionBars =
    backboneTier === 'foundation' || backboneTier === 'rhythm';
  const sparseClipPlacement =
    (backboneTier === 'lead' || backboneTier === 'fx') && !primaryAiMelody;

  while (currentBar < sectionEndExclusive) {
    const barsLeftInSection = sectionEndExclusive - currentBar;
    const loopBars = mergeGrooveAcrossSectionBars
      ? barsLeftInSection
      : Math.min(barsLeftInSection, Math.max(1, getLoopLength(`${sectionSeed}:loop:${currentBar}`)));
    const shouldPlace = sparseClipPlacement
      ? deterministicRange(`${sectionSeed}:place:${currentBar}`, 0, 1) > 0.25
      : true;

    if (shouldPlace) {
      const fragment: ArrangementSectionConfig = {
        ...section,
        id: `${section.id}:clip:${currentBar}`,
        barStart: currentBar,
        barLength: loopBars,
        sectionRootStartBar
      };
      const clip = buildSectionClip(track, fragment, baseState, key, timelineHarmony, plan, tracker, playOpts);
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

    const gmProgram = effectiveGmProgram(track);
    const gmFamily =
      typeof gmProgram === 'number' ? gmCatalogFamilyForProgram(gmProgram, track.type) : null;

    let rawNotes: MidiNoteEvent[];
    if (track.type === 'drums') {
      rawNotes = generateDrumNotes(section, state);
    } else if (track.type === 'kick') {
      rawNotes = generateKickNotes(section, state);
    } else if (track.type === 'snare') {
      rawNotes = generateSnareNotes(section, state);
    } else if (track.type === 'hihat') {
      rawNotes = generateHihatNotes(section, state);
    } else if (track.type === 'percussion') {
      rawNotes = generatePercussionNotes(section, state);
    } else if (gmFamily === 'bass') {
      rawNotes = generateGmCatalogBassNotes(section, state, key, progression);
    } else if (gmFamily === 'piano_keys') {
      rawNotes = generateGmCatalogPianoKeysNotes(section, state, key, progression);
    } else if (gmFamily === 'guitar') {
      rawNotes = generateGmCatalogGuitarNotes(section, state, key, progression);
    } else if (gmFamily === 'strings_ensemble') {
      rawNotes = generateGmCatalogStringsNotes(section, state, key, progression);
    } else if (gmFamily === 'brass') {
      rawNotes = generateGmCatalogBrassNotes(section, state, key, progression);
    } else if (gmFamily === 'synth_lead') {
      rawNotes = generateGmCatalogSynthLeadNotes(section, state, key, progression);
    } else if (gmFamily === 'synth_pad') {
      rawNotes = generateGmCatalogSynthPadNotes(section, state, key, progression);
    } else if (getTrackRole(track.type) === 'bass') {
      rawNotes = generateBassNotes(section, state, key, progression);
    } else if (getTrackRole(track.type) === 'lead' && track.isPrimaryMelody) {
      rawNotes =
        section.section === 'chorus'
          ? generateHookNotes(section, state, key, progression)
          : generateLeadNotes(section, state, key, progression);
    } else if (track.isSecondaryMelody) {
      rawNotes = generateResponseNotes(section, state, key, progression);
    } else if (getTrackRole(track.type) === 'texture') {
      rawNotes = generateTextureNotes(track, section, state, key, progression);
    } else if (getTrackRole(track.type) === 'harmony') {
      rawNotes = generateChordNotes(section, state, key, progression, track.type);
    } else if (track.type === 'guitar' || track.type === 'acoustic_guitar' || track.type === 'electric_guitar') {
      rawNotes = generateGuitarNotes(section, state, key, progression);
    } else if (track.type === 'ambient' || track.type === 'ambient_pad') {
      rawNotes = generateAmbientNotes(section, state, key, progression);
    } else {
      rawNotes = generateFxNotes(section, state, key);
    }

    // SAFETY FALLBACK: If track generated 0 notes, use fallback generator
    let finalNotes = rawNotes;
    if (rawNotes.length === 0) {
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
            id: nextStableNoteEntityId('patchDup', index, source.midi),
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
          .map((note, opIdx) => ({
            ...note,
            id: note.id || nextStableNoteEntityId('patchAdd', opIdx, note.midi, note.time),
            velocity: clamp(note.velocity, 0.12, 1)
          }))
          .filter((note) => !noteExists(notes, note));
        notesAdded += additions.length;
        notes = [...notes, ...additions];
        break;
      }
    }
  }

  const sorted = sortPatchedNotes(notes);
  const tickAligned = sorted.map((n) => rebaseNoteTicksToClip(n, bounds.startBar));
  return {
    notes: tickAligned,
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

export function ensureArrangement(project: MusicProject): ArrangementSectionConfig[] {
  const arrangement = resolveArrangement(project);
  project.arrangement = arrangement.map((section) => ({
    id: section.id,
    type: section.section,
    startBar: section.barStart,
    length: section.barLength
  }));
  project.metadata.arrangement = arrangement.map((section) => ({
    section: section.section,
    barStart: section.barStart,
    barLength: section.barLength
  })) as JsonValue;
  return arrangement;
}

function cloneClipsForSnapshot(clips: readonly Clip[]): Clip[] {
  return clips.map((clip) => ({
    ...clip,
    notes: clip.notes.map((n) => ({ ...n }))
  }));
}

/** Isolated snapshot so `ensureArrangement` / motif writes never mutate the caller's project (repeat calls must be deterministic). */
function projectSnapshotForGeneration(project: MusicProject): MusicProject {
  return {
    ...project,
    arrangement: project.arrangement.map((block) => ({ ...block })),
    metadata: { ...project.metadata },
    tracks: project.tracks.map((track) => {
      const cloned: Track = {
        ...track,
        clips: cloneClipsForSnapshot(track.clips ?? [])
      };
      if (track.midiData) {
        cloned.midiData = {
          ...track.midiData,
          clips: cloneClipsForSnapshot(track.midiData.clips ?? [])
        };
      }
      return cloned;
    })
  };
}

export function generateSongStructure(
  project: MusicProject,
  style: GenerateMidiOptions['style'],
  mood: TrackGenerationState['mood'] = 'chill',
  options: Partial<GenerateMidiOptions> = {}
): MusicProject {
  const genProject = projectSnapshotForGeneration(project);

  // Fresh token per call — all seed strings get prefixed with this
  // so identical project params produce a different arrangement each time.
  _genToken = options.generationToken ?? createGenerationToken();
  _genre = resolveGenre(options.userPrompt ?? '');

  // Melody seed derived from token for determinism (same token = same melody variations)
  // Use second half of token hash for additional variation if token is hex
  const tokenHash = typeof _genToken === 'string' && _genToken.length > 8
    ? _genToken.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)
    : _genToken.length ?? 0;
  _melodySeed = Math.abs(tokenHash * 2654435761) % 1_000_000_000;
  _voiceLeadPrevChord = null;
  _verseLeadMotifSnapshot = null;
  _genCtx = null;
  _compositionPlan = null;
  _motifPropagator?.clear();
  _motifPropagator = new MotifPropagator();
  _voiceLeadMemory.clear();
  SECTION_PHRASE_MOTIF_DEGREE_CACHE.clear();
  _midiNoteUid = 0;
  _midiClipUid = 0;
  _fallbackTrackUid = 0;

  console.log(`[GenerationVariation] Token=${_genToken.slice(0, 8)}...`);
  console.log(`[MelodyEngine] seed: ${_melodySeed}`);

  // Generate or load global motif - single source of truth for all tracks
  const existingMotif = genProject.metadata.globalMotif as GlobalMotif | undefined;
  _globalMotif = existingMotif ?? generateGlobalMotif(_genToken);
  genProject.metadata.globalMotif = _globalMotif as unknown as JsonValue;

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
    generationToken: _genToken,
    ...(options.userPrompt !== undefined ? { userPrompt: options.userPrompt } : {})
  };
  const existingTrackIds = new Set(genProject.tracks.map((track) => track.id));
  const preliminaryArrangement = resolveArrangement(genProject);

  let arrangementPlan: ArrangementPlan;
  if (genProject.metadata.aiMusicPlanApplied === true && preliminaryArrangement.length > 0 && genProject.tracks.length > 0) {
    arrangementPlan = arrangementPlanFromTimeline(
      preliminaryArrangement,
      style,
      mood,
      _genToken,
      uniqueTrackTypes(genProject.tracks.map((track) => track.type))
    );
  } else {
    const sectionLengths = generateSectionLengths(genProject.durationBars ?? getProjectLength(genProject));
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
    arrangementPlan = {
      sections: generateArrangementPlan(style, mood, genProject.durationBars ?? getProjectLength(genProject)).sections.map((profile) => ({
        ...profile,
        instrumentation: applySectionInstrumentVariation(
          sectionTimeline.get(profile.section) ?? {
            id: `profile-${profile.section}`,
            section: profile.section,
            barStart: 1,
            barLength: sectionLengths[profile.section]
          },
          generateSectionInstrumentation(profile.section, style, mood, `${_genToken}:${profile.section}:${genProject.durationBars}`)
            .filter(isTrackType),
          `${_genToken}:${profile.section}:${genProject.durationBars}`
        )
      }))
    };
  }

const workingProject: MusicProject = {
    ...genProject,
    tracks: []
  };
  
  const brain = buildSongBrain(genProject);
  
  _templateNoteDensity = brain.styleProfile.noteDensity;
  _templateSwing = brain.styleProfile.swingAmount;
  _templateRhythmSpacing = brain.styleProfile.rhythmSpacing;
  _templateChordComplexity = brain.styleProfile.chordComplexity;
  
  const templateInstrumentTypes = new Set(
    genProject.metadata.aiMusicPlanApplied === true
      ? genProject.tracks.map((t) => t.type)
      : brain.selectedInstruments
          .filter((i) => i.included)
          .map((i) => i.type)
  );
  
  console.log(`[SongBrain] key=${brain.key} template=${brain.template} trackCount=${templateInstrumentTypes.size} instruments=${Array.from(templateInstrumentTypes).join(',')}`);
  
  workingProject.tracks = materializeArrangementTracks(genProject, style, mood, arrangementPlan, false, templateInstrumentTypes);

  const arrangement = ensureArrangement(workingProject);
  const key = parseKey(genProject.key);

  _genCtx = buildGenerationContext(
    _genToken,
    genProject.key || 'A Minor',
    genProject.bpm ?? 90,
    _genre,
    mood,
    key,
    brain.chordProgression?.length ? brain.chordProgression : undefined
  );

  // New engine integration: log blueprint stats for debugging
  if (_genCtx) {
    const bp = _genCtx.arrangementBlueprint;
    const hp = _genCtx.fullHarmonicPlan;
    const op = _genCtx.orchestrationBlueprint;
    console.log(`[NewEngine] Arrangement: ${bp.totalBars} bars, ${bp.sections.length} sections, primaryMoment=bar ${bp.primaryMoment}`);
    console.log(`[NewEngine] Orchestration: ${op.totalTracks} unique instruments across ${op.sections.length} sections`);
    console.log(`[NewEngine] Harmonic sections: ${hp.sections.size} planned`);
  }

  // Build composition plan from generation context — all generators read from this
  if (_genCtx) {
    _compositionPlan = buildCompositionPlan(_genCtx);
    const cs = _compositionPlan.sections.map((s) => `${s.section}(E=${s.energyTarget.toFixed(2)},D=${s.densityTarget.toFixed(2)},T=${s.tensionTarget.toFixed(2)})`).join(', ');
    console.log(`[CompositionPlan] ${_compositionPlan.sections.length} sections: ${cs}`);
  }

  const sections = resolvedOptions.targetSections?.length
    ? arrangement.filter((section) => resolvedOptions.targetSections?.includes(section.section))
    : arrangement;

  const activeTracksMap = new Map<TrackType, Track>();
  workingProject.tracks.forEach((track) => activeTracksMap.set(track.type, track));

  const generatedClipsByTrack = new Map<string, MidiClip[]>();
  const trackStates = new Map<TrackType, TrackGenerationState>();
  const trackChordPlans = new Map<TrackType, { progressionBase: string[]; allowSectionTransforms: boolean }>();

  const projectHasExplicitTracks = workingProject.tracks.length > 0;

  const getTrackData = (
    trackType: TrackType
  ): {
    track: Track;
    generationState: TrackGenerationState;
    chordPlan: { progressionBase: string[]; allowSectionTransforms: boolean };
  } | null => {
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

      const aiHarmonyLocked = workingProject.metadata.aiMusicPlanApplied === true;
      const recipeHasProgression =
        Boolean(generationState.recipe.progression?.length) && Array.isArray(generationState.recipe.progression);

      /** AI musicPlan progression is authoritative; do not drop it on template vs stored harmonicStyle mismatch. */
      const useRecipeProgression =
        recipeHasProgression && (!shouldForceFreshHarmony || aiHarmonyLocked);

      let progression: string[];
      if (useRecipeProgression) {
        progression = generationState.recipe.progression!;
      } else if (aiHarmonyLocked) {
        throw new Error(
          '[MidiGenerator] AI-led arrangement requires chord progression from musicPlan; missing or cleared recipe.progression.'
        );
      } else {
        console.log('[MidiGenerator] Using SongBrain chord progression');
        progression = brain.chordProgression;
      }

      trackChordPlans.set(trackType, {
        progressionBase: progression,
        allowSectionTransforms: !useRecipeProgression
      });
      trackStates.set(trackType, generationState);
    }

    return {
      track,
      generationState: trackStates.get(trackType)!,
      chordPlan: trackChordPlans.get(trackType)!
    };
  };

  const playbackHarmonicAcc: Record<string, JsonValue> = {
    ...(typeof workingProject.metadata.playbackSectionHarmonics === 'object' &&
    workingProject.metadata.playbackSectionHarmonics !== null &&
    !Array.isArray(workingProject.metadata.playbackSectionHarmonics)
      ? (workingProject.metadata.playbackSectionHarmonics as Record<string, JsonValue>)
      : {})
  };

  sections.forEach((secConfig) => {
    const profile = arrangementProfile(arrangementPlan, secConfig);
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

    const typeOrder = new Map<TrackType, number>(uniqueTypes.map((type, idx) => [type, idx]));
    const tracksForSection = workingProject.tracks
      .filter((t) => uniqueTypes.includes(t.type))
      .sort((a, b) => (typeOrder.get(a.type) ?? 0) - (typeOrder.get(b.type) ?? 0));

    if (tracksForSection.length === 0) {
      return;
    }

    const refTrackData = tracksForSection
      .map((tt) => getTrackData(tt.type))
      .find((d): d is NonNullable<typeof d> => Boolean(d));
    if (!refTrackData) {
      return;
    }

    const htUnified = applySectionHarmonicTransforms({
      base: refTrackData.chordPlan.progressionBase,
      section: secConfig.section,
      tonic: key.tonic,
      isMinor: key.isMinor,
      seed: `${_genToken}:ht:${secConfig.id}:${secConfig.section}:${secConfig.sectionRootStartBar ?? secConfig.barStart}`,
      allowTransforms: refTrackData.chordPlan.allowSectionTransforms
    });

    const tonicFallbackChord = key.isMinor ? `${key.tonic}m7` : `${key.tonic}maj7`;
    const rhythmFromMeta =
      typeof workingProject.metadata.harmonyRhythmPattern === 'string'
        ? chordRhythmBarsFromHarmonyRhythm(workingProject.metadata.harmonyRhythmPattern)
        : undefined;
    const rhythmFromTrack = chordRhythmBarsFromHarmonyRhythm(
      refTrackData.generationState.recipe.harmonyRhythmPattern
    );
    const unifiedRhythmBars =
      rhythmFromMeta ??
      rhythmFromTrack ??
      pickVariation(CHORD_RHYTHM_PATTERNS, _genToken, `secChordRhythm:${secConfig.id}:${secConfig.section}`);

    const sectionTimelineHarmony = createSectionHarmony({
      chords: htUnified.progression,
      tonicFallback: tonicFallbackChord,
      slotsPerBar: htUnified.slotsPerBar,
      sectionAnchorBar: secConfig.barStart - 1,
      sectionLengthBars: secConfig.barLength,
      baseChordRhythmBars: unifiedRhythmBars
    });

    playbackHarmonicAcc[secConfig.id] = toPlaybackSnapshot(
      secConfig.id,
      sectionTimelineHarmony,
      secConfig.section,
      secConfig.barStart,
      secConfig.barLength,
      refTrackData.chordPlan.progressionBase
    ) as unknown as JsonValue;

    tracksForSection.forEach((track) => {
      if (!trackIsActive(track, profile)) {
        return;
      }

      const trackData = getTrackData(track.type);
      if (!trackData) {
        return;
      }
      const { generationState } = trackData;

      const melodyPlayOpts: TrackPlayOptions | undefined =
        workingProject.metadata.aiMusicPlanApplied === true && track.isPrimaryMelody === true
          ? { aiMusicPlanApplied: true, primaryMelody: true }
          : undefined;

      const sectionClips = generateClipsForSection(
        track,
        secConfig,
        generationState,
        key,
        sectionTimelineHarmony,
        arrangementPlan,
        tracker,
        melodyPlayOpts
      );
      if (sectionClips.length === 0) {
        return;
      }

      if (!generatedClipsByTrack.has(track.id)) {
        generatedClipsByTrack.set(track.id, []);
      }
      generatedClipsByTrack.get(track.id)!.push(...sectionClips);
    });
  });

  workingProject.metadata = {
    ...workingProject.metadata,
    playbackSectionHarmonics: playbackHarmonicAcc
  };

  const tracks = workingProject.tracks.map((track) => {
    if (resolvedOptions.targetTrackIds?.length && !resolvedOptions.targetTrackIds.includes(track.id) && existingTrackIds.has(track.id)) {
      return track;
    }

    const trackData = getTrackData(track.type);
    if (!trackData) {
      console.log(`[MidiGenerator] Skipping MIDI generation for track: ${track.name} (no explicit definition)`);
      return track;
    }
    
    const { generationState, chordPlan } = trackData;
    const progression = chordPlan.progressionBase;
    const generatedClips = generatedClipsByTrack.get(track.id) || [];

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

    const rangedClips =
      typeof track.midiData?.noteRangeMin === 'number' && typeof track.midiData?.noteRangeMax === 'number'
        ? clampGeneratedClipsNoteRange(generatedClips, track.midiData.noteRangeMin, track.midiData.noteRangeMax)
        : generatedClips;

    const playbackHarmMerged =
      typeof workingProject.metadata.playbackSectionHarmonics === 'object' &&
      workingProject.metadata.playbackSectionHarmonics !== null &&
      !Array.isArray(workingProject.metadata.playbackSectionHarmonics)
        ? (workingProject.metadata.playbackSectionHarmonics as Record<string, JsonValue>)
        : {};
    const prevHarmonicPlayback =
      typeof track.midiData?.sectionHarmonyPlayback === 'object' &&
      track.midiData.sectionHarmonyPlayback !== null &&
      !Array.isArray(track.midiData.sectionHarmonyPlayback)
        ? (track.midiData.sectionHarmonyPlayback as Record<string, JsonValue>)
        : {};

    const clips = mergeClips(track.midiData?.clips ?? [], rangedClips, resolvedOptions.targetSections);
    logMidiPipelineStage('midiGenerator:merged', track, clips);
    console.log(track.name, 'clips:', clips.length);

    return {
      ...track,
      clips,
      ...(typeof track.gmProgram === 'number' ? { gmProgram: track.gmProgram } : {}),
      midiData: {
        ...track.midiData,
        sectionHarmonyPlayback: { ...prevHarmonicPlayback, ...playbackHarmMerged },
        clips,
        template: preferredTemplateForTrack(track.type, generationState.style),
        noteDensity: generationState.noteDensity,
        intensity: generationState.intensity,
        drumComplexity: generationState.drumComplexity,
        registerHint: generationState.registerHint,
        mood: generationState.mood,
        harmonicStyle: generationState.harmonicStyle,
        chordProgressionBase: chordPlan.progressionBase,
        chordProgression: progression,
        ...(typeof track.midiData?.noteRangeMin === 'number' ? { noteRangeMin: track.midiData.noteRangeMin } : {}),
        ...(typeof track.midiData?.noteRangeMax === 'number' ? { noteRangeMax: track.midiData.noteRangeMax } : {}),
        ...(typeof track.gmProgram === 'number'
          ? { gmProgram: track.gmProgram }
          : typeof track.midiData?.gmProgram === 'number'
            ? { gmProgram: track.midiData.gmProgram }
            : {}),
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

  /** Full timeline only; partial `targetSections` regen skips to avoid injecting on incomplete overlaps. */
  const partialSectionRegen = Boolean(resolvedOptions.targetSections?.length);
  const beatsPerBar = parseBeatsPerBar(workingProject.timeSignature);
  const brainIntensity =
    typeof resolvedOptions.intensity === 'number' && Number.isFinite(resolvedOptions.intensity)
      ? resolvedOptions.intensity
      : typeof workingProject.metadata.intensity === 'number' && Number.isFinite(workingProject.metadata.intensity)
        ? workingProject.metadata.intensity
        : 0.72;

  let tracksForTransitions = tracks;
  if (!partialSectionRegen) {
    const arrangementForIntent = arrangement.map((s) => ({
      id: s.id,
      section: s.section,
      barStart: s.barStart,
      barLength: s.barLength
    }));
    const songIntent = buildSongIntent(arrangementForIntent, _genToken, brain.chordProgression);
    const primaryChorusSlot =
      songIntent &&
      songIntent.primaryMomentIndex + 1 < arrangement.length &&
      arrangement[songIntent.primaryMomentIndex + 1]!.section === 'chorus'
        ? songIntent.primaryMomentIndex + 1
        : undefined;

    const genreArrangementProfile = getGenreArrangement(_genre.id);
    tracksForTransitions = applyTrackMemorySectionVariation(tracks, arrangement, _genToken, {
      intensity: brainIntensity,
      beatsPerBar,
      projectKey: genProject.key ?? 'C Major',
      skip: false,
      genre: _genre,
      genreArrangementProfile,
      ...(primaryChorusSlot !== undefined ? { heroIncomingSectionIndex: primaryChorusSlot } : {})
    });
    tracksForTransitions = applyGenreArrangement(
      tracksForTransitions,
      arrangement,
      _genre.id,
      _genToken
    );
  }

  const { tracks: tracksWithTransitions, summaries: transitionSummaries } = applySectionTransitions(tracksForTransitions, arrangement, {
    genToken: _genToken,
    beatsPerBar,
    intensity: brainIntensity,
    skip: partialSectionRegen
  });

  workingProject.tracks = tracksWithTransitions;
  applyMusicalBrain({
    project: workingProject,
    arrangement,
    genToken: _genToken,
    beatsPerBar,
    intensity: brainIntensity,
    skip: partialSectionRegen,
    genre: _genre
  });

  const aiHarmonyLockedEnd = workingProject.metadata.aiMusicPlanApplied === true;

  let resolvedProgression: string[];

  if (options.recipe?.progression?.length) {
    resolvedProgression = options.recipe.progression;
  } else if (aiHarmonyLockedEnd) {
    throw new Error(
      '[MidiGenerator] AI-led project ended without chord progression metadata; refusing pickChordProgression fallback.'
    );
  } else {
    resolvedProgression = getFallbackProgression(key, resolvedOptions.harmonicStyle ?? 'standard', style, mood);
  }

  console.log('[MidiGen] === PER-TRACK SECTION SUMMARY ===');
  for (const track of workingProject.tracks) {
    const clips = track.midiData?.clips ?? [];
    const totalNotes = noteCount(clips);
    const sections: Record<string, { clips: number; notes: number; bars: number }> = {};
    for (const clip of clips) {
      const sec = clip.section || 'unknown';
      if (!sections[sec]) sections[sec] = { clips: 0, notes: 0, bars: 0 };
      sections[sec].clips += 1;
      sections[sec].notes += clip.notes.length;
      sections[sec].bars += clip.lengthBars || 0;
    }
    const secDetails = Object.entries(sections).map(
      ([sec, s]) => `${sec}(clips=${s.clips} notes=${s.notes} bars=${s.bars} density=${(s.notes / Math.max(1, s.bars)).toFixed(2)})`
    ).join(' ');
    console.log(
      `[MidiGen] Track="${track.name}" Type=${track.type} TotalNotes=${totalNotes} TotalClips=${clips.length} | ${secDetails}`
    );
  }
  console.log('[MidiGen] === END PER-TRACK SUMMARY ===');

  const stripped = stripSyntheticEmptyClips({
    ...workingProject,
    tracks: workingProject.tracks,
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
      ...(options.recipe?.sections ? { sections: options.recipe.sections as JsonValue } : typeof genProject.metadata.sections === 'object' ? { sections: genProject.metadata.sections } : {}),
      ...((options.recipe?.drumPattern ?? genProject.metadata.drumPattern) && typeof (options.recipe?.drumPattern ?? genProject.metadata.drumPattern) === 'object'
        ? { drumPattern: (options.recipe?.drumPattern ?? genProject.metadata.drumPattern) as JsonValue }
        : {}),
      ...((options.recipe?.velocityProfile ?? genProject.metadata.velocityProfile) && typeof (options.recipe?.velocityProfile ?? genProject.metadata.velocityProfile) === 'object'
        ? { velocityProfile: (options.recipe?.velocityProfile ?? genProject.metadata.velocityProfile) as JsonValue }
        : {}),
      ...(typeof (options.recipe?.bassStyle ?? genProject.metadata.bassStyle) === 'string' ? { bassStyle: (options.recipe?.bassStyle ?? genProject.metadata.bassStyle) as string } : {}),
      ...(typeof (options.recipe?.chordStyle ?? genProject.metadata.chordStyle) === 'string' ? { chordStyle: (options.recipe?.chordStyle ?? genProject.metadata.chordStyle) as string } : {}),
      ...(typeof (options.recipe?.padStyle ?? genProject.metadata.padStyle) === 'string' ? { padStyle: (options.recipe?.padStyle ?? genProject.metadata.padStyle) as string } : {}),
      ...(typeof (options.recipe?.melodyIdea ?? genProject.metadata.melodyIdea) === 'string' ? { melodyIdea: (options.recipe?.melodyIdea ?? genProject.metadata.melodyIdea) as string } : {}),
      ...(transitionSummaries.length > 0 ? { midiTransitions: transitionSummaries as unknown as JsonValue } : {}),
      melodySeed: _melodySeed,
      ...(_genCtx ? {
        arrangementBlueprint: _genCtx.arrangementBlueprint as unknown as JsonValue,
        orchestrationBlueprint: _genCtx.orchestrationBlueprint as unknown as JsonValue,
        fullHarmonicPlan: {
          globalKey: _genCtx.fullHarmonicPlan.globalKey,
          sections: Array.from(_genCtx.fullHarmonicPlan.sections.entries()).map(([k, v]) => ({
            section: k,
            progression: v.progression,
            harmonicRhythm: v.harmonicRhythm
          }))
        } as unknown as JsonValue,
        genreDNA: _genCtx.genreDNA.id
      } : {})
    }
  });

  for (const tr of stripped.tracks) {
    logMidiPipelineStage('midiGenerator:export', tr, getTrackClips(tr));
  }

  return stripped;
}

export function generateProjectMidi(project: MusicProject, options: GenerateMidiOptions): MusicProject {
  console.log('Generating MIDI with params from Gemini:', options);
  return generateSongStructure(project, options.style, options.mood ?? 'chill', options);
}
