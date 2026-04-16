import type { Mood } from './moodEngine'

export type StyleMood = 'chill' | 'focused' | 'emotional' | 'energetic'

export interface MoodMappingOptions {
  seed: string
}

interface MoodWeight {
  mood: Mood
  weight: number
}

const STYLE_MOOD_MAPPING: Record<StyleMood, MoodWeight[]> = {
  chill: [
    { mood: 'chill', weight: 0.55 },
    { mood: 'sad', weight: 0.25 },
    { mood: 'romantic', weight: 0.15 },
    { mood: 'cinematic', weight: 0.05 },
  ],
  focused: [
    { mood: 'tense', weight: 0.45 },
    { mood: 'epic', weight: 0.30 },
    { mood: 'cinematic', weight: 0.15 },
    { mood: 'dark', weight: 0.10 },
  ],
  emotional: [
    { mood: 'romantic', weight: 0.40 },
    { mood: 'sad', weight: 0.30 },
    { mood: 'cinematic', weight: 0.20 },
    { mood: 'happy', weight: 0.10 },
  ],
  energetic: [
    { mood: 'happy', weight: 0.45 },
    { mood: 'epic', weight: 0.35 },
    { mood: 'dark', weight: 0.12 },
    { mood: 'tense', weight: 0.08 },
  ],
}

function weightedSelect(options: MoodWeight[], seed: string): Mood {
  const hashStr = (s: string): number => {
    let hash = 2166136261
    for (let i = 0; i < s.length; i += 1) {
      hash ^= s.charCodeAt(i)
      hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
  }

  const totalWeight = options.reduce((sum, opt) => sum + opt.weight, 0)
  const randomValue = hashStr(seed) / 4294967295
  let cumulative = 0

  for (const option of options) {
    cumulative += option.weight / totalWeight
    if (randomValue <= cumulative) {
      return option.mood
    }
  }

  return options[0]?.mood ?? 'chill'
}

export function styleMoodToEmotionMood(
  styleMood: StyleMood | undefined,
  options: MoodMappingOptions
): Mood {
  if (!styleMood) {
    return 'chill'
  }

  const mapping = STYLE_MOOD_MAPPING[styleMood]
  if (!mapping) {
    return 'chill'
  }

  return weightedSelect(mapping, options.seed)
}

export function emotionMoodToStyleMood(emotionMood: Mood): StyleMood {
  const reverseMap: Record<Mood, StyleMood> = {
    happy: 'energetic',
    sad: 'emotional',
    dark: 'focused',
    epic: 'energetic',
    chill: 'chill',
    cinematic: 'emotional',
    romantic: 'emotional',
    tense: 'focused',
  }

  return reverseMap[emotionMood] ?? 'chill'
}