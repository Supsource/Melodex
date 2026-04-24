import type { ArrangementSection, MidiNoteEvent } from '../common/types'

export const SECTION_ENERGY_MULTIPLIERS: Record<ArrangementSection, number> = {
  intro: 0.7,
  verse: 0.9,
  chorus: 1.2,
  bridge: 0.85,
  outro: 0.6,
  build: 1.15,
  break: 0.5,
}

export function applySectionEnergy(
  notes: MidiNoteEvent[],
  section: ArrangementSection
): MidiNoteEvent[] {
  const energyMultiplier = SECTION_ENERGY_MULTIPLIERS[section] ?? 1.0

  if (energyMultiplier === 1.0 || notes.length === 0) {
    return notes
  }

  return notes.map((note) => {
    const scaledVelocity = note.velocity * energyMultiplier
    const clampedVelocity = Math.max(0.12, Math.min(1, scaledVelocity))

    return {
      ...note,
      velocity: clampedVelocity,
    }
  })
}

export function getSectionEnergy(section: ArrangementSection): number {
  return SECTION_ENERGY_MULTIPLIERS[section] ?? 1.0
}

export function calculateEffectiveVelocity(
  baseVelocity: number,
  section: ArrangementSection,
  moodMultiplier: number = 1.0
): number {
  const sectionEnergy = getSectionEnergy(section)
  const effectiveVelocity = baseVelocity * sectionEnergy * moodMultiplier
  return Math.max(0.12, Math.min(1, effectiveVelocity))
}

export const SECTION_INTENSITY: Record<ArrangementSection, number> = {
  intro: 0.35,
  verse: 0.55,
  chorus: 1.0,
  bridge: 0.70,
  outro: 0.30,
  build: 0.85,
  break: 0.25,
}

export function getSectionIntensity(section: ArrangementSection): number {
  return SECTION_INTENSITY[section] ?? 0.5
}

export const SECTION_DENSITY: Record<ArrangementSection, number> = {
  intro: 0.3,
  verse: 0.5,
  chorus: 0.9,
  bridge: 0.65,
  outro: 0.3,
  build: 0.85,
  break: 0.2,
}

export function getSectionDensity(section: ArrangementSection): number {
  return SECTION_DENSITY[section] ?? 0.5;
}

export const SECTION_OCTAVE_SHIFT: Record<ArrangementSection, number> = {
  intro: -1,
  verse: 0,
  chorus: 1,
  bridge: 0,
  outro: -1,
  build: 0,
  break: -1,
};

export function getSectionOctaveShift(section: ArrangementSection): number {
  return SECTION_OCTAVE_SHIFT[section] ?? 0;
}

export type RhythmComplexity = 'sparse' | 'steady' | 'active' | 'dynamic';

export const SECTION_RHYTHM: Record<ArrangementSection, RhythmComplexity> = {
  intro: 'sparse',
  verse: 'steady',
  chorus: 'active',
  bridge: 'dynamic',
  outro: 'sparse',
  build: 'dynamic',
  break: 'sparse',
};

export function getSectionRhythm(section: ArrangementSection): RhythmComplexity {
  return SECTION_RHYTHM[section] ?? 'steady';
}

export const SECTION_VELOCITY: Record<ArrangementSection, number> = {
  intro: 0.65,
  verse: 0.75,
  chorus: 0.90,
  bridge: 0.80,
  outro: 0.60,
  build: 0.82,
  break: 0.55,
};

export function getSectionVelocity(section: ArrangementSection): number {
  return SECTION_VELOCITY[section] ?? 0.75;
}

export interface SectionTransitionParams {
  fromSection: ArrangementSection;
  toSection: ArrangementSection;
  barsIntoSource: number;
  targetBars: number;
}

export function calculateTransitionVelocity(params: SectionTransitionParams): number {
  const { fromSection, toSection, barsIntoSource, targetBars } = params;
  const fromVelocity = getSectionVelocity(fromSection);
  const toVelocity = getSectionVelocity(toSection);
  
  const progress = Math.min(1, barsIntoSource / Math.max(1, targetBars - 1));
  const easedProgress = progress * progress * (3 - 2 * progress);
  
  return fromVelocity + (toVelocity - fromVelocity) * easedProgress;
}

export function calculateTransitionDensity(params: SectionTransitionParams): number {
  const { fromSection, toSection, barsIntoSource, targetBars } = params;
  const fromDensity = getSectionDensity(fromSection);
  const toDensity = getSectionDensity(toSection);
  
  const progress = Math.min(1, barsIntoSource / Math.max(1, targetBars - 1));
  const easedProgress = progress * progress * (3 - 2 * progress);
  
  return fromDensity + (toDensity - fromDensity) * easedProgress;
}

export function calculateTransitionOctave(params: SectionTransitionParams): number {
  const { fromSection, toSection, barsIntoSource, targetBars } = params;
  const fromOctave = getSectionOctaveShift(fromSection);
  const toOctave = getSectionOctaveShift(toSection);
  
  if (fromOctave === toOctave) return fromOctave;
  
  const progress = Math.min(1, barsIntoSource / Math.max(1, targetBars - 1));
  const easedProgress = progress * progress * (3 - 2 * progress);
  
  return fromOctave + (toOctave - fromOctave) * easedProgress;
}