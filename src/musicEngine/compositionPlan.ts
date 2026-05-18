/**
 * CompositionPlan
 *
 * A unified, flattened per-section view over GenerationContext that every track
 * generator can directly consume. Built once before any MIDI is generated and
 * accessible via module-level variable in midiGenerator.ts.
 *
 * This bridges the gap between the rich plans produced by the new engine
 * modules (arrangementArchitect, harmonicArchitect, melodyArchitect, etc.) and
 * the legacy per-track generators that currently ignore those plans.
 */

import type { GenerationContext, SectionMotifBank } from './generationContext';
import type { ArrangementBlueprint } from './arrangementArchitect';

// ---------------------------------------------------------------------------
// Per-section flattened plan
// ---------------------------------------------------------------------------

export interface SectionCompositionPlan {
  /** Section identifier (verse, chorus, bridge, etc.) */
  section: string;
  barStart: number;
  barLength: number;

  // --- Energy / density / tension targets from arrangementBlueprint ---
  energyTarget: number;
  densityTarget: number;
  tensionTarget: number;

  // --- Harmonic info from fullHarmonicPlan ---
  /** Chord symbols for this section */
  chords: string[];
  /** Chord hold durations in bars */
  harmonicRhythmBars: number[];
  /** How densely the harmony should be voiced (fewer notes = lower, more = higher) */
  voicingRichness: number; // 0-1: 0 = sparse triads, 1 = full extended voicings
  /** Whether to add tension extensions (7ths, 9ths, etc.) */
  useTensionExtensions: boolean;

  // --- Bass behavior ---
  bassMotion: 'root' | 'walking' | 'octave' | 'arpeggio';
  bassOctave: number; // register hint for bass

  // --- Drum / groove ---
  /** 0-1: how intense/active the drums should be */
  drumsEnergy: number;
  /** 0-1: ghost note density multiplier */
  ghostNoteFactor: number;
  /** Whether drums should add fills near section boundaries */
  drumFillsEnabled: boolean;

  // --- Melody / lead ---
  /** What phase of motif development this section is in */
  motifPhase: 'introduce' | 'develop' | 'climax' | 'resolve' | 'contrast';
  /** How biased melody should be toward chord tones (0 = any scale tone, 1 = chord tones only) */
  melodyChordToneBias: number;
  /** Typical phrase length in bars */
  phraseLengthBars: number;
  /** Melodic contour direction */
  melodicContour: 'ascending' | 'descending' | 'arch' | 'wave' | 'jagged';
  /** Octave shift relative to default (+1 = up, -1 = down, 0 = default) */
  melodyOctaveShift: number;

  // --- Texture / pads ---
  /** Register for texture/pad instruments */
  textureRegister: 'low' | 'mid' | 'high' | 'wide';
  /** 0-1: how dense texture should be */
  textureDensity: number;

  // --- Cross-track coupling hints ---
  bassFollowsChordRoot: boolean;
  melodyHitsChordTones: boolean;
  textureReactsToArrangement: boolean;

  // --- Transition awareness ---
  /** If true, this section should add a fill/riser at the end */
  hasLeadOut: boolean;
  /** If true, this section expects a fill/riser at the start */
  hasLeadIn: boolean;
}

// ---------------------------------------------------------------------------
// Full song plan
// ---------------------------------------------------------------------------

export interface CompositionPlan {
  sections: SectionCompositionPlan[];
  globalKey: { tonic: string; isMinor: boolean };
  emotionalArc: 'crescendo' | 'wave' | 'lift' | 'neutral';
  peakSection: string;
  /** Section lookup by name */
  bySection: ReadonlyMap<string, SectionCompositionPlan>;
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

/**
 * Build a flat, per-section CompositionPlan from the rich GenerationContext.
 * This is called once at the start of generateSongStructure, before any MIDI
 * generation, making the plan available to ALL track generators.
 */
export function buildCompositionPlan(ctx: GenerationContext): CompositionPlan {
  const bp = ctx.arrangementBlueprint;
  const hp = ctx.fullHarmonicPlan;
  const mp = ctx.melodyPlan;
  const motifBank = ctx.motifBank;
  const emotionalCurve = ctx.emotionalCurve;

  const sections: SectionCompositionPlan[] = [];

  for (const secPlan of bp.sections) {
    const harmonicSec = hp.sections.get(secPlan.section as any);
    const melodySec = mp.sections.get(secPlan.section);
    const motifDev = motifBank[secPlan.section as keyof SectionMotifBank];

    const chords = harmonicSec?.progression ?? ['C'];
    const hRhythm = harmonicSec?.harmonicRhythm.chordHoldBars ?? [4];

    // Derive motif phase from section type and position in arrangement
    const motifPhase = deriveMotifPhase(secPlan.section, bp);

    // Derive bass motion from section energy and genre
    const bassMotion = deriveBassMotion(secPlan, ctx);

    // Derive melodic contour
    const melodicContour: SectionCompositionPlan['melodicContour'] =
      melodySec?.motif.contour
      ?? motifDev?.contour.shape
      ?? deriveContour(secPlan.section);

    // Derive texture register
    const textureRegister = deriveTextureRegister(secPlan.section, secPlan.energyTarget, bp);

    // Voicing richness: higher energy/tension = richer voicings
    const voicingRichness = clamp(
      (secPlan.energyTarget * 0.5 + secPlan.tensionTarget * 0.5 + 0.2) * 1.2,
      0, 1
    );

    // Melody chord tone bias: higher tension = more chord tones
    const melodyChordToneBias = clamp(
      secPlan.tensionTarget > 0.6 ? 0.7 : secPlan.tensionTarget > 0.4 ? 0.55 : 0.4,
      0, 1
    );

    // Phrase length: varies with section energy and type
    const phraseLengthBars = derivePhraseLength(secPlan.section, secPlan.energyTarget);

    // Texture density: follows section density
    const textureDensity = clamp(secPlan.densityTarget * 0.9 + 0.1, 0, 1);

    // Ghost note factor: higher in low-energy sections (subtle detail), lower in high-energy (power)
    const ghostNoteFactor = clamp(1.0 - secPlan.energyTarget * 0.5, 0.2, 0.9);

    // Drums energy: follows section energy with slight emphasis
    const drumsEnergy = clamp(secPlan.energyTarget * 0.9 + 0.1, 0, 1);

    // Melody octave shift: higher energy = higher register
    const melodyOctaveShift = deriveMelodyOctaveShift(secPlan.section, secPlan.energyTarget);

    // Bass octave: lower for relaxed sections, can go up for variation
    const bassOctave = secPlan.energyTarget < 0.4 ? 1 : secPlan.energyTarget > 0.8 ? 2 : 2;

    sections.push({
      section: secPlan.section,
      barStart: secPlan.barStart,
      barLength: secPlan.barLength,
      energyTarget: secPlan.energyTarget,
      densityTarget: secPlan.densityTarget,
      tensionTarget: secPlan.tensionTarget,
      chords,
      harmonicRhythmBars: hRhythm,
      voicingRichness,
      useTensionExtensions: secPlan.tensionTarget > 0.4,
      bassMotion,
      bassOctave,
      drumsEnergy,
      ghostNoteFactor,
      drumFillsEnabled: secPlan.transitionOut !== null || secPlan.transitionIn !== null,
      motifPhase,
      melodyChordToneBias,
      phraseLengthBars,
      melodicContour,
      melodyOctaveShift,
      textureRegister,
      textureDensity,
      bassFollowsChordRoot: secPlan.energyTarget >= 0.3,
      melodyHitsChordTones: secPlan.tensionTarget > 0.3,
      textureReactsToArrangement: true,
      hasLeadOut: secPlan.transitionOut !== null,
      hasLeadIn: secPlan.transitionIn !== null,
    });
  }

  const bySection = new Map(sections.map((s) => [s.section, s]));

  return {
    sections,
    globalKey: ctx.key,
    emotionalArc: emotionalCurve.arc,
    peakSection: emotionalCurve.peakSection,
    bySection,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, v));
}

function deriveMotifPhase(
  section: string,
  bp: ArrangementBlueprint
): SectionCompositionPlan['motifPhase'] {
  switch (section) {
    case 'intro':
      return 'introduce';
    case 'verse':
      return 'develop';
    case 'preChorus':
      return 'develop';
    case 'chorus':
      return 'climax';
    case 'bridge':
      return 'contrast';
    case 'build':
      return 'develop';
    case 'break':
      return 'resolve';
    case 'drop':
      return 'climax';
    case 'outro':
      return 'resolve';
    case 'interlude':
      return 'contrast';
    default:
      return 'develop';
  }
}

function deriveContour(section: string): SectionCompositionPlan['melodicContour'] {
  switch (section) {
    case 'intro':
      return 'descending';
    case 'verse':
      return 'arch';
    case 'chorus':
      return 'ascending';
    case 'bridge':
      return 'wave';
    case 'preChorus':
      return 'ascending';
    case 'build':
      return 'ascending';
    case 'break':
      return 'descending';
    case 'drop':
      return 'jagged';
    case 'outro':
      return 'descending';
    default:
      return 'arch';
  }
}

function deriveBassMotion(
  secPlan: ArrangementBlueprint['sections'][number],
  ctx: GenerationContext
): SectionCompositionPlan['bassMotion'] {
  if (secPlan.densityTarget < 0.3) return 'root';
  if (secPlan.section === 'bridge' && secPlan.tensionTarget > 0.5) return 'walking';
  if (secPlan.section === 'chorus' || secPlan.section === 'drop') return 'octave';
  if (secPlan.energyTarget > 0.7) return 'octave';
  if (secPlan.energyTarget > 0.4) return 'arpeggio';
  return 'root';
}

function deriveTextureRegister(
  section: string,
  energy: number,
  bp: ArrangementBlueprint
): SectionCompositionPlan['textureRegister'] {
  const peakBar = bp.primaryMoment;
  const isNearPeak = peakBar >= 0; // simplified
  if (energy > 0.8 && section !== 'intro') return 'wide';
  if (energy > 0.6) return 'high';
  if (energy > 0.3) return 'mid';
  return 'low';
}

function derivePhraseLength(section: string, energy: number): number {
  switch (section) {
    case 'intro':
      return 4;
    case 'verse':
      return 2;
    case 'chorus':
      return energy > 0.7 ? 4 : 2;
    case 'bridge':
      return 4;
    case 'preChorus':
      return 1;
    case 'outro':
      return 4;
    default:
      return 2;
  }
}

function deriveMelodyOctaveShift(section: string, energy: number): number {
  switch (section) {
    case 'intro':
      return -1;
    case 'verse':
      return 0;
    case 'chorus':
      return energy > 0.7 ? 1 : 0;
    case 'bridge':
      return -1;
    case 'preChorus':
      return 0;
    case 'build':
      return 0;
    case 'drop':
      return 1;
    case 'outro':
      return -1;
    default:
      return 0;
  }
}
