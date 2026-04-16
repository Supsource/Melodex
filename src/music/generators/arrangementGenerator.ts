/**
 * arrangementGenerator.ts
 *
 * Professional song arrangement generator with:
 * 1. Genre-based song structures
 * 2. Pattern variations for all track types
 * 3. Transition/FX events
 * 4. Automation curves
 */

import type { MusicStyle, TrackType } from '../../common/types';
import type { RuleNote } from '../musicTheory';
import { deterministicRange } from '../../musicEngine/grooveHumanizer';

export type ArrangementSection = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro' | 'build' | 'break';

// ============================================================================
// TYPES
// ============================================================================

export interface ArrangementBlock {
  section: ArrangementSection;
  bars: number;
  startBar: number;
}

export interface Arrangement {
  blocks: ArrangementBlock[];
  totalBars: number;
  genre: string;
  energyLevel: EnergyLevel;
}

export type EnergyLevel = 'low' | 'medium' | 'high';

export type VariationType = 'A' | 'B' | 'C' | 'fill' | 'breakdown';

export interface PatternVariation {
  type: VariationType;
  seed: string;
  density: number;
  velocity: number;
  timing: number;
}

export type TransitionType = 'riser' | 'impact' | 'reverse_cymbal' | 'snare_roll' | 'sweep' | 'fill' | 'drum_roll';

export interface TransitionEvent {
  type: 'fx';
  event: TransitionType;
  startBar: number;
  durationBars: number;
  velocity: number;
}

export type AutomationParameter = 'filterCutoff' | 'trackVolume' | 'reverbAmount' | 'pan' | 'pitch' | 'detune' | 'delayFeedback' | 'chorusAmount';

export interface AutomationPoint {
  bar: number;
  value: number;
  curve?: 'linear' | 'exponential' | 'logarithmic';
}

export interface AutomationLane {
  id: string;
  trackId: string;
  parameter: AutomationParameter;
  points: AutomationPoint[];
}

export interface GeneratedSection {
  block: ArrangementBlock;
  clips: SectionClips;
  transitions: TransitionEvent[];
  automation: AutomationLane[];
}

export interface SectionClips {
  drums?: RuleNote[];
  bass?: RuleNote[];
  pads?: RuleNote[];
  lead?: RuleNote[];
  fx?: TransitionEvent[];
}

// ============================================================================
// GENRE-BASED SONG STRUCTURES
// ============================================================================

/**
 * Song structure templates by genre.
 * Each template defines a sequence of sections with their relative intensity.
 */
const SONG_STRUCTURES: Record<string, { sections: Array<{ type: ArrangementSection; weight: number; minBars: number; maxBars: number }>; repeatVerse?: boolean }> = {
  lofi: {
    sections: [
      { type: 'intro', weight: 1, minBars: 4, maxBars: 8 },
      { type: 'verse', weight: 3, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 4, minBars: 8, maxBars: 16 },
      { type: 'verse', weight: 3, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 4, minBars: 8, maxBars: 16 },
      { type: 'outro', weight: 1, minBars: 4, maxBars: 8 }
    ],
    repeatVerse: true
  },
  edm: {
    sections: [
      { type: 'intro', weight: 1, minBars: 8, maxBars: 16 },
      { type: 'verse', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'build', weight: 3, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 5, minBars: 16, maxBars: 32 },
      { type: 'break', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 5, minBars: 16, maxBars: 32 },
      { type: 'outro', weight: 1, minBars: 8, maxBars: 16 }
    ],
    repeatVerse: false
  },
  hiphop: {
    sections: [
      { type: 'intro', weight: 1, minBars: 4, maxBars: 8 },
      { type: 'verse', weight: 3, minBars: 16, maxBars: 32 },
      { type: 'chorus', weight: 4, minBars: 8, maxBars: 16 },
      { type: 'verse', weight: 3, minBars: 16, maxBars: 32 },
      { type: 'chorus', weight: 4, minBars: 8, maxBars: 16 },
      { type: 'bridge', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 5, minBars: 8, maxBars: 16 },
      { type: 'outro', weight: 1, minBars: 4, maxBars: 8 }
    ],
    repeatVerse: true
  },
  cinematic: {
    sections: [
      { type: 'intro', weight: 1, minBars: 8, maxBars: 16 },
      { type: 'verse', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 4, minBars: 16, maxBars: 32 },
      { type: 'bridge', weight: 3, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 5, minBars: 16, maxBars: 32 },
      { type: 'outro', weight: 1, minBars: 8, maxBars: 24 }
    ],
    repeatVerse: false
  },
  bollywood: {
    sections: [
      { type: 'intro', weight: 1, minBars: 8, maxBars: 16 },
      { type: 'verse', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 4, minBars: 16, maxBars: 24 },
      { type: 'verse', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 4, minBars: 16, maxBars: 24 },
      { type: 'bridge', weight: 3, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 5, minBars: 16, maxBars: 32 },
      { type: 'outro', weight: 1, minBars: 8, maxBars: 16 }
    ],
    repeatVerse: true
  },
  jazz: {
    sections: [
      { type: 'intro', weight: 1, minBars: 4, maxBars: 8 },
      { type: 'verse', weight: 3, minBars: 16, maxBars: 32 },
      { type: 'bridge', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'verse', weight: 3, minBars: 16, maxBars: 32 },
      { type: 'chorus', weight: 4, minBars: 16, maxBars: 32 },
      { type: 'outro', weight: 1, minBars: 4, maxBars: 8 }
    ],
    repeatVerse: false
  },
  ambient: {
    sections: [
      { type: 'intro', weight: 1, minBars: 16, maxBars: 32 },
      { type: 'verse', weight: 2, minBars: 16, maxBars: 32 },
      { type: 'chorus', weight: 3, minBars: 16, maxBars: 32 },
      { type: 'outro', weight: 1, minBars: 16, maxBars: 32 }
    ],
    repeatVerse: false
  },
  rock: {
    sections: [
      { type: 'intro', weight: 1, minBars: 4, maxBars: 8 },
      { type: 'verse', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 4, minBars: 8, maxBars: 16 },
      { type: 'verse', weight: 2, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 4, minBars: 8, maxBars: 16 },
      { type: 'bridge', weight: 3, minBars: 8, maxBars: 16 },
      { type: 'chorus', weight: 5, minBars: 8, maxBars: 16 },
      { type: 'outro', weight: 1, minBars: 4, maxBars: 16 }
    ],
    repeatVerse: true
  }
};

/**
 * Energy profiles affect how intensity scales across sections.
 */
const ENERGY_PROFILES: Record<EnergyLevel, { introMod: number; chorusMod: number; outroMod: number; variationChance: number }> = {
  low: { introMod: 0.5, chorusMod: 0.7, outroMod: 0.4, variationChance: 0.3 },
  medium: { introMod: 0.6, chorusMod: 0.85, outroMod: 0.5, variationChance: 0.5 },
  high: { introMod: 0.7, chorusMod: 1.0, outroMod: 0.6, variationChance: 0.7 }
};

// ============================================================================
// ARRANGEMENT GENERATION
// ============================================================================

/**
 * Generate a full song arrangement based on genre and energy level.
 */
export function generateArrangement(genre: string, energyLevel: EnergyLevel = 'medium', seedBase = 'arrangement'): Arrangement {
  const normalizedGenre = normalizeGenre(genre);
  const template = SONG_STRUCTURES[normalizedGenre] ?? { sections: SONG_STRUCTURES.lofi!.sections, repeatVerse: true };
  const profileSettings = ENERGY_PROFILES[energyLevel];
  
  const blocks: ArrangementBlock[] = [];
  let currentBar = 0;
  let verseCount = 0;
  
  for (const sectionDef of template.sections) {
    // Handle verse repetition
    if (sectionDef.type === 'verse' && template.repeatVerse && verseCount > 0) {
      const prevVerse = blocks.find(b => b.section === 'verse');
      if (prevVerse) {
        blocks.push({
          section: 'verse',
          bars: prevVerse.bars,
          startBar: currentBar
        });
        currentBar += prevVerse.bars;
        verseCount++;
        continue;
      }
    }
    
    // Calculate bar count with some variation
    const barRange = sectionDef.maxBars - sectionDef.minBars;
    const variationSeed = `${seedBase}:${sectionDef.type}:${blocks.length}`;
    const variation = deterministicRange(variationSeed, 0, 1);
    const bars = Math.round(sectionDef.minBars + variation * barRange);
    
    // Round to nearest 4 bars for better looping
    const roundedBars = Math.round(bars / 4) * 4;
    
    blocks.push({
      section: sectionDef.type,
      bars: Math.max(4, roundedBars),
      startBar: currentBar
    });
    
    currentBar += roundedBars;
    
    if (sectionDef.type === 'verse') {
      verseCount++;
    }
  }
  
  return {
    blocks,
    totalBars: currentBar,
    genre: normalizedGenre,
    energyLevel
  };
}

/**
 * Get section intensity modifier based on energy profile.
 */
export function getSectionIntensity(section: ArrangementSection, baseIntensity: number, energy: EnergyLevel): number {
  const profile = ENERGY_PROFILES[energy];
  const modifier = 
    section === 'intro' ? profile.introMod :
    section === 'chorus' ? profile.chorusMod :
    section === 'outro' ? profile.outroMod :
    section === 'bridge' ? 0.75 :
    section === 'build' ? 0.85 :
    0.65;
  
  return baseIntensity * modifier;
}

// ============================================================================
// PATTERN VARIATIONS
// ============================================================================

/**
 * Variation presets for different track types.
 * Each variation has different characteristics for timing, velocity, and density.
 */
export const DRUM_VARIATIONS: Record<VariationType, { kick: number[]; snare: number[]; hat: number[]; velocityMod: number; timingMod: number }> = {
  A: {
    kick: [0, 2],
    snare: [1, 3],
    hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    velocityMod: 1.0,
    timingMod: 0
  },
  B: {
    kick: [0, 1.5, 2.5, 3],
    snare: [1, 3],
    hat: [0, 1, 2, 3],
    velocityMod: 0.95,
    timingMod: 0.02
  },
  C: {
    kick: [0, 1.5, 2.75],
    snare: [1.25, 3.25],
    hat: [0, 0.75, 1.5, 2.25, 3, 3.75],
    velocityMod: 0.9,
    timingMod: 0.03
  },
  fill: {
    kick: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    snare: [0.875, 1, 1.125, 2.875, 3, 3.125],
    hat: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75],
    velocityMod: 1.1,
    timingMod: 0
  },
  breakdown: {
    kick: [0, 2.5],
    snare: [],
    hat: [0, 2],
    velocityMod: 0.7,
    timingMod: 0
  }
};

export const BASS_VARIATIONS: Record<VariationType, { hits: number[]; velocityMod: number; syncopation: number }> = {
  A: { hits: [0, 1, 2, 3], velocityMod: 1.0, syncopation: 0 },
  B: { hits: [0, 0.75, 1.5, 2, 2.75, 3.5], velocityMod: 0.95, syncopation: 0.1 },
  C: { hits: [0, 1.25, 2, 3.25], velocityMod: 0.9, syncopation: 0.15 },
  fill: { hits: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], velocityMod: 1.05, syncopation: 0.05 },
  breakdown: { hits: [0, 2], velocityMod: 0.75, syncopation: 0 }
};

export const PAD_VARIATIONS: Record<VariationType, { density: number; sustain: number; velocityMod: number }> = {
  A: { density: 1.0, sustain: 4, velocityMod: 1.0 },
  B: { density: 0.75, sustain: 2, velocityMod: 0.95 },
  C: { density: 0.5, sustain: 1, velocityMod: 0.85 },
  fill: { density: 0.6, sustain: 0.5, velocityMod: 1.1 },
  breakdown: { density: 0.3, sustain: 8, velocityMod: 0.6 }
};

export const LEAD_VARIATIONS: Record<VariationType, { density: number; rhythmComplexity: number; velocityMod: number }> = {
  A: { density: 0.8, rhythmComplexity: 1.0, velocityMod: 1.0 },
  B: { density: 0.6, rhythmComplexity: 1.2, velocityMod: 0.95 },
  C: { density: 1.0, rhythmComplexity: 0.8, velocityMod: 0.9 },
  fill: { density: 1.2, rhythmComplexity: 1.5, velocityMod: 1.1 },
  breakdown: { density: 0.4, rhythmComplexity: 0.5, velocityMod: 0.7 }
};

/**
 * Select variation type based on bar position and section.
 */
export function selectVariation(barInSection: number, totalBars: number, section: ArrangementSection, seed: string): VariationType {
  const cyclePosition = barInSection % 8;
  const energyPhase = barInSection % 16;
  
  // Fills at the end of 8-bar phrases or before section changes
  if (cyclePosition >= 7 || (section === 'chorus' && energyPhase >= 14)) {
    return 'fill';
  }
  
  // Breakdown for bridge/outro sections
  if (section === 'bridge' || section === 'outro') {
    const breakdownChance = deterministicRange(`${seed}:breakdown:${barInSection}`, 0, 1);
    if (breakdownChance > 0.6) {
      return 'breakdown';
    }
  }
  
  // Standard A/B/C variations in 4-bar cycles
  if (cyclePosition < 4) {
    return 'A';
  } else if (cyclePosition < 6) {
    return 'B';
  } else {
    return 'C';
  }
}

/**
 * Get pattern variation with modifiers applied.
 */
export function getDrumVariation(type: VariationType, seed: string): PatternVariation {
  const variation = DRUM_VARIATIONS[type];
  const timingJitter = deterministicRange(`${seed}:drum:timing`, -variation.timingMod, variation.timingMod);
  
  return {
    type,
    seed,
    density: variation.hat.length / 8,
    velocity: variation.velocityMod,
    timing: timingJitter
  };
}

export function getBassVariation(type: VariationType, seed: string): PatternVariation {
  const variation = BASS_VARIATIONS[type];
  
  return {
    type,
    seed,
    density: variation.hits.length / 4,
    velocity: variation.velocityMod,
    timing: variation.syncopation
  };
}

// ============================================================================
// TRANSITIONS / FX
// ============================================================================

/**
 * Transition event definitions with timing and characteristics.
 */
export const TRANSITION_PRESETS: Record<TransitionType, { durationBars: number; velocity: number; style: string }> = {
  riser: { durationBars: 2, velocity: 0.8, style: 'ascending' },
  impact: { durationBars: 0.5, velocity: 1.0, style: 'hit' },
  reverse_cymbal: { durationBars: 1, velocity: 0.7, style: 'swell' },
  snare_roll: { durationBars: 2, velocity: 0.85, style: 'roll' },
  sweep: { durationBars: 1.5, velocity: 0.75, style: 'sweep' },
  fill: { durationBars: 1, velocity: 0.9, style: 'fill' },
  drum_roll: { durationBars: 2, velocity: 0.8, style: 'roll' }
};

/**
 * Determine which transition type is appropriate for a section change.
 */
export function selectTransition(
  fromSection: ArrangementSection,
  toSection: ArrangementSection,
  seed: string
): TransitionType | null {
  const toDrop = toSection === 'chorus';
  const toBuild = fromSection === 'verse' && toSection === 'build';
  const toBreak = toSection === 'break' || toSection === 'bridge';
  const toOutro = toSection === 'outro';
  
  // EDM drops need risers
  if (toDrop && (fromSection === 'build' || fromSection === 'verse')) {
    const riserChance = deterministicRange(`${seed}:riser`, 0, 1);
    if (riserChance > 0.7) return 'riser';
    if (riserChance > 0.4) return 'sweep';
    return 'impact';
  }
  
  // Build sections lead into drops
  if (toBuild) {
    const buildChance = deterministicRange(`${seed}:build`, 0, 1);
    if (buildChance > 0.5) return 'snare_roll';
    return 'drum_roll';
  }
  
  // Breaks need impacts
  if (toBreak) {
    return 'impact';
  }
  
  // outros can have reverse cymbals
  if (toOutro) {
    const outroChance = deterministicRange(`${seed}:outro`, 0, 1);
    if (outroChance > 0.6) return 'reverse_cymbal';
    return null;
  }
  
  // Standard section changes
  if (toSection === 'chorus') {
    const chorusChance = deterministicRange(`${seed}:chorus`, 0, 1);
    if (chorusChance > 0.5) return 'impact';
    return 'fill';
  }
  
  return null;
}

/**
 * Generate transition events for section changes.
 */
export function generateTransitions(arrangement: Arrangement, seed = 'transitions'): TransitionEvent[] {
  const transitions: TransitionEvent[] = [];
  
  for (let i = 0; i < arrangement.blocks.length - 1; i++) {
    const current = arrangement.blocks[i]!;
    const next = arrangement.blocks[i + 1]!;
    
    const transitionType = selectTransition(current.section, next.section, `${seed}:${i}`);
    
    if (transitionType) {
      const preset = TRANSITION_PRESETS[transitionType];
      const startBar = current.startBar + current.bars - preset.durationBars;
      
      transitions.push({
        type: 'fx',
        event: transitionType,
        startBar: Math.max(current.startBar + current.bars - 4, startBar),
        durationBars: preset.durationBars,
        velocity: preset.velocity
      });
    }
  }
  
  return transitions;
}

// ============================================================================
// AUTOMATION
// ============================================================================

/**
 * Automation curve templates for different musical effects.
 */
export const AUTOMATION_TEMPLATES = {
  buildUp: (startBar: number, endBar: number, startValue: number, endValue: number): AutomationPoint[] => [
    { bar: startBar, value: startValue, curve: 'exponential' },
    { bar: endBar, value: endValue, curve: 'linear' }
  ],
  
  dropDown: (startBar: number, endBar: number, startValue: number, endValue: number): AutomationPoint[] => [
    { bar: startBar, value: startValue, curve: 'linear' },
    { bar: endBar, value: endValue, curve: 'logarithmic' }
  ],
  
  swell: (startBar: number, peakBar: number, endBar: number, startValue: number, peakValue: number, endValue: number): AutomationPoint[] => [
    { bar: startBar, value: startValue, curve: 'linear' },
    { bar: peakBar, value: peakValue, curve: 'linear' },
    { bar: endBar, value: endValue, curve: 'linear' }
  ],
  
  gradualFade: (startBar: number, endBar: number, startValue: number, endValue: number): AutomationPoint[] => [
    { bar: startBar, value: startValue, curve: 'logarithmic' },
    { bar: endBar, value: endValue, curve: 'linear' }
  ],
  
  filterSweep: (startBar: number, endBar: number): AutomationPoint[] => [
    { bar: startBar, value: 200, curve: 'exponential' },
    { bar: endBar, value: 4000, curve: 'linear' }
  ]
};

/**
 * Generate automation lanes for a track based on arrangement.
 */
export function generateAutomation(
  trackId: string,
  arrangement: Arrangement,
  trackType: TrackType,
  seed = 'automation'
): AutomationLane[] {
  const lanes: AutomationLane[] = [];
  
  // Filter cutoff automation for pads and synths
  if (trackType === 'pads' || trackType === 'synth' || trackType === 'ambient') {
    const filterPoints: AutomationPoint[] = [];
    
    for (const block of arrangement.blocks) {
      if (block.section === 'chorus' || block.section === 'build') {
        // Increase filter for high-energy sections
        filterPoints.push(
          { bar: block.startBar, value: 2000, curve: 'exponential' },
          { bar: block.startBar + block.bars, value: 800, curve: 'logarithmic' }
        );
      } else if (block.section === 'break' || block.section === 'bridge') {
        // Sweep filter for breakdowns
        filterPoints.push(
          { bar: block.startBar, value: 500, curve: 'linear' },
          { bar: block.startBar + block.bars / 2, value: 3000, curve: 'exponential' },
          { bar: block.startBar + block.bars, value: 600, curve: 'linear' }
        );
      } else {
        // Gentle filter movement for other sections
        filterPoints.push(
          { bar: block.startBar, value: 800, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 1200, curve: 'linear' }
        );
      }
    }
    
    if (filterPoints.length > 0) {
      lanes.push({
        id: `${trackId}:filterCutoff`,
        trackId,
        parameter: 'filterCutoff',
        points: filterPoints
      });
    }
  }
  
  // Volume automation for dynamics
  if (trackType === 'drums' || trackType === 'percussion') {
    const volumePoints: AutomationPoint[] = [];
    
    for (let i = 0; i < arrangement.blocks.length; i++) {
      const block = arrangement.blocks[i]!;
      
      if (block.section === 'intro') {
        volumePoints.push(
          { bar: block.startBar, value: 0.6, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 0.8, curve: 'linear' }
        );
      } else if (block.section === 'chorus') {
        volumePoints.push(
          { bar: block.startBar, value: 0.85, curve: 'exponential' },
          { bar: block.startBar + block.bars, value: 0.9, curve: 'linear' }
        );
      } else if (block.section === 'break') {
        volumePoints.push(
          { bar: block.startBar, value: 0.5, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 0.95, curve: 'exponential' }
        );
      } else if (block.section === 'outro') {
        volumePoints.push(
          { bar: block.startBar, value: 0.8, curve: 'linear' },
          { bar: block.startBar + block.bars * 0.7, value: 0.6, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 0.2, curve: 'logarithmic' }
        );
      }
    }
    
    if (volumePoints.length > 0) {
      lanes.push({
        id: `${trackId}:volume`,
        trackId,
        parameter: 'trackVolume',
        points: volumePoints
      });
    }
  }
  
  // Reverb automation for ambience
  if (trackType === 'pads' || trackType === 'ambient' || trackType === 'strings') {
    const reverbPoints: AutomationPoint[] = [];
    
    for (const block of arrangement.blocks) {
      if (block.section === 'chorus') {
        reverbPoints.push(
          { bar: block.startBar, value: 0.3, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 0.5, curve: 'linear' }
        );
      } else if (block.section === 'break' || block.section === 'bridge') {
        reverbPoints.push(
          { bar: block.startBar, value: 0.6, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 0.3, curve: 'linear' }
        );
      } else if (block.section === 'outro') {
        reverbPoints.push(
          { bar: block.startBar, value: 0.4, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 0.8, curve: 'exponential' }
        );
      }
    }
    
    if (reverbPoints.length > 0) {
      lanes.push({
        id: `${trackId}:reverb`,
        trackId,
        parameter: 'reverbAmount',
        points: reverbPoints
      });
    }
  }
  
  // Stereo width automation for drops
  if (trackType === 'pads' || trackType === 'lead') {
    const panPoints: AutomationPoint[] = [];
    
    for (const block of arrangement.blocks) {
      if (block.section === 'chorus') {
        panPoints.push(
          { bar: block.startBar, value: -0.3, curve: 'linear' },
          { bar: block.startBar + block.bars / 2, value: 0.3, curve: 'linear' },
          { bar: block.startBar + block.bars, value: 0, curve: 'linear' }
        );
      }
    }
    
    if (panPoints.length > 0) {
      lanes.push({
        id: `${trackId}:pan`,
        trackId,
        parameter: 'pan',
        points: panPoints
      });
    }
  }
  
  return lanes;
}

/**
 * Interpolate automation value at a specific bar.
 */
export function interpolateAutomationValue(lane: AutomationLane, bar: number): number {
  if (lane.points.length === 0) return 0;
  if (lane.points.length === 1) return lane.points[0]!.value;
  
  // Find surrounding points
  let beforePoint = lane.points[0]!;
  let afterPoint = lane.points[0]!;
  
  for (const point of lane.points) {
    if (point.bar <= bar) {
      beforePoint = point;
    }
    if (point.bar >= bar && (afterPoint.bar === 0 || point.bar < afterPoint.bar)) {
      afterPoint = point;
    }
  }
  
  if (beforePoint.bar === afterPoint.bar) {
    return beforePoint.value;
  }
  
  const t = (bar - beforePoint.bar) / (afterPoint.bar - beforePoint.bar);
  const curve = beforePoint.curve ?? 'linear';
  
  // Apply curve
  const curvedT = 
    curve === 'exponential' ? t * t :
    curve === 'logarithmic' ? Math.sqrt(t) :
    t;
  
  return beforePoint.value + (afterPoint.value - beforePoint.value) * curvedT;
}

// ============================================================================
// FULL SECTION GENERATION
// ============================================================================

/**
 * Generate all clips, transitions, and automation for an arrangement.
 */
export function generateFullArrangement(
  genre: string,
  energyLevel: EnergyLevel = 'medium',
  seedBase = 'full'
): {
  arrangement: Arrangement;
  transitions: TransitionEvent[];
  automation: AutomationLane[];
  sectionData: Array<{
    block: ArrangementBlock;
    variation: VariationType;
    intensity: number;
    density: number;
  }>;
} {
  const arrangement = generateArrangement(genre, energyLevel, seedBase);
  const transitions = generateTransitions(arrangement, seedBase);
  
  // Generate automation for all track types
  const automation: AutomationLane[] = [];
  const trackTypes: TrackType[] = ['drums', 'bass', 'pads', 'lead'];
  
  for (const trackType of trackTypes) {
    const trackAutomation = generateAutomation(`track:${trackType}`, arrangement, trackType, seedBase);
    automation.push(...trackAutomation);
  }
  
  // Generate section metadata with variations
  const sectionData = arrangement.blocks.map((block, index) => {
    const variation = selectVariation(index % 4, 4, block.section, `${seedBase}:${index}`);
    const intensity = getSectionIntensity(block.section, 0.8, energyLevel);
    const density = 
      block.section === 'chorus' ? 1.0 :
      block.section === 'build' ? 0.85 :
      block.section === 'verse' ? 0.65 :
      block.section === 'bridge' ? 0.5 :
      block.section === 'outro' ? 0.4 :
      0.6;
    
    return { block, variation, intensity, density };
  });
  
  return { arrangement, transitions, automation, sectionData };
}

// ============================================================================
// UTILITIES
// ============================================================================

function normalizeGenre(genre: string): string {
  const normalized = genre.toLowerCase();
  const genreMap: Record<string, string> = {
    'lo-fi': 'lofi',
    'lofi': 'lofi',
    'hip hop': 'hiphop',
    'hiphop': 'hiphop',
    'edm': 'edm',
    'electronic': 'edm',
    'cinematic': 'cinematic',
    'bollywood': 'bollywood',
    'indian': 'bollywood',
    'jazz': 'jazz',
    'ambient': 'ambient',
    'rock': 'rock',
    'pop': 'lofi'
  };
  
  return genreMap[normalized] ?? 'lofi';
}

/**
 * Get section display name for UI.
 */
export function getSectionDisplayName(section: ArrangementSection): string {
  const names: Record<ArrangementSection, string> = {
    intro: 'Intro',
    verse: 'Verse',
    chorus: 'Chorus',
    bridge: 'Bridge',
    outro: 'Outro',
    build: 'Build',
    break: 'Break'
  };
  return names[section];
}

/**
 * Calculate section energy (0-1) based on position in arrangement.
 */
export function getSectionEnergy(block: ArrangementBlock, arrangement: Arrangement): number {
  const position = block.startBar / arrangement.totalBars;
  const baseEnergy = 
    block.section === 'chorus' ? 1.0 :
    block.section === 'build' ? 0.85 :
    block.section === 'verse' ? 0.6 :
    block.section === 'bridge' ? 0.4 :
    block.section === 'outro' ? position > 0.8 ? 0.3 : 0.5 :
    0.5;
  
  // Energy builds towards the end of the song
  const positionBoost = position > 0.7 && block.section === 'chorus' ? 0.15 : 0;
  
  return Math.min(1, baseEnergy + positionBoost);
}

// Log stats
console.log('[ArrangementGenerator] Loaded with:', {
  genres: Object.keys(SONG_STRUCTURES).length,
  energyLevels: Object.keys(ENERGY_PROFILES).length,
  drumVariations: Object.keys(DRUM_VARIATIONS).length,
  transitionTypes: Object.keys(TRANSITION_PRESETS).length,
  automationParameters: 8
});
