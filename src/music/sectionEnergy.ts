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
  intro: 0.4,
  verse: 0.7,
  chorus: 1.0,
  bridge: 0.75,
  outro: 0.35,
  build: 0.9,
  break: 0.3,
}

export function getSectionIntensity(section: ArrangementSection): number {
  return SECTION_INTENSITY[section] ?? 0.5
}

export const SECTION_DENSITY: Record<ArrangementSection, number> = {
  intro: 0.3,
  verse: 0.6,
  chorus: 1.0,
  bridge: 0.5,
  outro: 0.25,
  build: 0.85,
  break: 0.2,
}

export function getSectionDensity(section: ArrangementSection): number {
  return SECTION_DENSITY[section] ?? 0.5
}