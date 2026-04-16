import type { Mood } from './moodEngine'
import { deterministicRange } from '../musicEngine/grooveHumanizer'

const MAX_MELODIC_INTERVALS: Record<Mood, number> = {
  happy: 6,
  sad: 3,
  dark: 4,
  epic: 8,
  chill: 4,
  cinematic: 5,
  romantic: 5,
  tense: 5,
}

export function getMaxMelodicInterval(mood: Mood): number {
  return MAX_MELODIC_INTERVALS[mood] ?? 4
}

export function generateMelodicStep(
  previousPitch: number,
  maxInterval: number,
  seed: string
): number {
  const direction = deterministicRange(`${seed}:direction`, 0, 1)
  const stepSize = deterministicRange(`${seed}:step`, 0, maxInterval + 1)
  const roundedStep = Math.round(stepSize)

  if (direction > 0.5) {
    return previousPitch + roundedStep
  } else {
    return previousPitch - roundedStep
  }
}

export function generateMelodicDirection(seed: string): number {
  const value = deterministicRange(seed, -1, 1)
  return value > 0.3 ? 1 : value < -0.3 ? -1 : 0
}

export function applyMelodicConstraints(
  pitch: number,
  minPitch: number = 36,
  maxPitch: number = 96
): number {
  return Math.max(minPitch, Math.min(maxPitch, pitch))
}