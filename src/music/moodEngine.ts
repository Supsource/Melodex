export type Mood =
  | 'happy'
  | 'sad'
  | 'dark'
  | 'epic'
  | 'chill'
  | 'cinematic'
  | 'romantic'
  | 'tense'

export type ScaleType =
  | 'major'
  | 'minor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'

export interface MoodProfile {
  mood: Mood
  scale: ScaleType
  tempoRange: [number, number]
  chordProgressions: string[][]
  instruments: string[]
  velocityRange: [number, number]
  rhythmDensity: number
  register: 'low' | 'mid' | 'high'
  melodyInterval: number
}

export const MOOD_LIBRARY: Record<Mood, MoodProfile> = {
  happy: {
    mood: 'happy',
    scale: 'major',
    tempoRange: [100, 140],
    chordProgressions: [
      ['I', 'V', 'vi', 'IV'],
      ['I', 'IV', 'V'],
      ['I', 'vi', 'IV', 'V'],
      ['ii', 'V', 'I'],
    ],
    instruments: ['piano', 'guitar', 'synth', 'drums'],
    velocityRange: [0.55, 0.86],
    rhythmDensity: 0.75,
    register: 'mid',
    melodyInterval: 6,
  },
  sad: {
    mood: 'sad',
    scale: 'minor',
    tempoRange: [60, 100],
    chordProgressions: [
      ['i', 'VI', 'III', 'VII'],
      ['i', 'iv', 'VI', 'V'],
      ['i', 'VII', 'VI', 'V'],
      ['i', 'iv', 'VII', 'VI'],
    ],
    instruments: ['piano', 'strings', 'pad', 'drums'],
    velocityRange: [0.24, 0.47],
    rhythmDensity: 0.35,
    register: 'mid',
    melodyInterval: 3,
  },
  dark: {
    mood: 'dark',
    scale: 'phrygian',
    tempoRange: [70, 120],
    chordProgressions: [
      ['i', 'VII', 'VI', 'V'],
      ['i', 'iv', 'VII', 'i'],
      ['i', 'bII', 'v', 'i'],
      ['i', 'bVII', 'iv', 'V'],
    ],
    instruments: ['bass', 'strings', 'pad', 'drums'],
    velocityRange: [0.3, 0.6],
    rhythmDensity: 0.5,
    register: 'low',
    melodyInterval: 4,
  },
  epic: {
    mood: 'epic',
    scale: 'minor',
    tempoRange: [90, 140],
    chordProgressions: [
      ['i', 'iv', 'v', 'i'],
      ['i', 'VI', 'III', 'VII'],
      ['i', 'iv', 'VII', 'VI'],
      ['i', 'III', 'iv', 'V'],
    ],
    instruments: ['strings', 'brass', 'percussion', 'choir'],
    velocityRange: [0.71, 0.94],
    rhythmDensity: 0.65,
    register: 'high',
    melodyInterval: 8,
  },
  chill: {
    mood: 'chill',
    scale: 'dorian',
    tempoRange: [70, 100],
    chordProgressions: [
      ['i', 'IV', 'v', 'i'],
      ['i', 'VII', 'IV', 'i'],
      ['i', 'VI', 'IV', 'V'],
      ['i', 'ii', 'V', 'i'],
    ],
    instruments: ['rhodes', 'pad', 'soft_drums', 'bass'],
    velocityRange: [0.31, 0.55],
    rhythmDensity: 0.4,
    register: 'mid',
    melodyInterval: 4,
  },
  cinematic: {
    mood: 'cinematic',
    scale: 'minor',
    tempoRange: [60, 100],
    chordProgressions: [
      ['i', 'VI', 'iv', 'V'],
      ['i', 'iv', 'VI', 'V'],
      ['i', 'VII', 'VI', 'iv'],
      ['i', 'III', 'iv', 'VI'],
    ],
    instruments: ['strings', 'piano', 'brass', 'choir'],
    velocityRange: [0.35, 0.65],
    rhythmDensity: 0.45,
    register: 'high',
    melodyInterval: 5,
  },
  romantic: {
    mood: 'romantic',
    scale: 'major',
    tempoRange: [70, 110],
    chordProgressions: [
      ['I', 'vi', 'IV', 'V'],
      ['I', 'V', 'vi', 'IV'],
      ['I', 'vi', 'ii', 'V'],
      ['IV', 'V', 'iii', 'vi'],
    ],
    instruments: ['piano', 'strings', 'guitar', 'flute'],
    velocityRange: [0.4, 0.7],
    rhythmDensity: 0.4,
    register: 'mid',
    melodyInterval: 5,
  },
  tense: {
    mood: 'tense',
    scale: 'lydian',
    tempoRange: [80, 130],
    chordProgressions: [
      ['I', 'bVII', 'IV', 'V'],
      ['I', 'III', 'IV', 'V'],
      ['i', 'bVII', 'IV', 'V'],
      ['I', 'iv', 'bVII', 'I'],
    ],
    instruments: ['synth', 'strings', 'bass', 'percussion'],
    velocityRange: [0.45, 0.75],
    rhythmDensity: 0.55,
    register: 'mid',
    melodyInterval: 5,
  },
}

export function getMoodProfile(mood: Mood): MoodProfile {
  return MOOD_LIBRARY[mood]
}

export function chooseChordProgression(profile: MoodProfile, seed: string): string[] {
  const hashStr = (s: string): number => {
    let hash = 2166136261
    for (let i = 0; i < s.length; i += 1) {
      hash ^= s.charCodeAt(i)
      hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
  }
  const index = hashStr(seed) % profile.chordProgressions.length
  return profile.chordProgressions[index] ?? profile.chordProgressions[0] ?? ['I', 'V', 'vi', 'IV']
}

export function clampTempoToMood(profile: MoodProfile, bpm: number): number {
  const [min, max] = profile.tempoRange
  return Math.max(min, Math.min(max, bpm))
}

export const DEBUG_MUSIC_GENERATION = process.env.NODE_ENV === 'development' || process.env.DEBUG === 'true'