import type { MidiNoteEvent } from '../common/types'
import { deterministicUnit } from '../musicEngine/grooveHumanizer'

export function applyRhythmDensity(
  notes: MidiNoteEvent[],
  density: number,
  seed: string
): MidiNoteEvent[] {
  if (density >= 1 || notes.length === 0) {
    return notes
  }

  if (density <= 0) {
    return []
  }

  const clampedDensity = Math.max(0, Math.min(1, density))
  const removeProbability = 1 - clampedDensity

  const result: MidiNoteEvent[] = []

  notes.forEach((note, index) => {
    const noteSeed = `${seed}:density:${index}:${note.midi}:${Math.round(note.time * 1000)}`
    const randomValue = deterministicUnit(noteSeed)

    if (randomValue >= removeProbability) {
      result.push(note)
    }
  })

  return result
}

export function calculateNoteProbability(
  noteIndex: number,
  totalNotes: number,
  density: number,
  seed: string
): number {
  const baseProbability = density

  const phrasePosition = (noteIndex % 16) / 16
  const positionBonus = phrasePosition > 0.2 && phrasePosition < 0.8 ? 0.1 : 0

  const noteSeed = `${seed}:prob:${noteIndex}`
  const randomFactor = deterministicUnit(noteSeed) * 0.2

  return Math.max(0, Math.min(1, baseProbability + positionBonus - randomFactor))
}