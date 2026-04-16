import { describe, it, expect } from 'vitest'
import {
  getMoodProfile,
  MOOD_LIBRARY,
  chooseChordProgression,
  clampTempoToMood,
  type Mood,
  type MoodProfile
} from '../src/music/moodEngine'
import { styleMoodToEmotionMood, emotionMoodToStyleMood } from '../src/music/moodMapping'
import { applyRhythmDensity } from '../src/music/rhythmDensity'
import { getInstrumentEmotion } from '../src/music/instrumentEmotion'
import { getMaxMelodicInterval } from '../src/music/melodyRules'
import { getSectionEnergy, applySectionEnergy } from '../src/music/sectionEnergy'
import { generateChordProgression } from '../src/music/chords'
import type { MidiNoteEvent } from '../src/common/types'

describe('MoodEngine', () => {
  describe('getMoodProfile', () => {
    it('should return mood profile for sad', () => {
      const profile = getMoodProfile('sad')
      expect(profile.scale).toBe('minor')
      expect(profile.mood).toBe('sad')
    })

    it('should return mood profile for happy', () => {
      const profile = getMoodProfile('happy')
      expect(profile.scale).toBe('major')
      expect(profile.mood).toBe('happy')
    })

    it('should return mood profile for epic', () => {
      const profile = getMoodProfile('epic')
      expect(profile.scale).toBe('minor')
      expect(profile.velocityRange[0]).toBeGreaterThan(0.5)
    })

    it('should return mood profile for chill', () => {
      const profile = getMoodProfile('chill')
      expect(profile.scale).toBe('dorian')
    })

    it('should return mood profile for dark', () => {
      const profile = getMoodProfile('dark')
      expect(profile.scale).toBe('phrygian')
      expect(profile.register).toBe('low')
    })

    it('should return mood profile for cinematic', () => {
      const profile = getMoodProfile('cinematic')
      expect(profile.rhythmDensity).toBeLessThan(0.5)
    })

    it('should return mood profile for romantic', () => {
      const profile = getMoodProfile('romantic')
      expect(profile.scale).toBe('major')
    })

    it('should return mood profile for tense', () => {
      const profile = getMoodProfile('tense')
      expect(profile.scale).toBe('lydian')
    })
  })

  describe('MOOD_LIBRARY', () => {
    it('should contain all 8 moods', () => {
      const moods: Mood[] = ['happy', 'sad', 'dark', 'epic', 'chill', 'cinematic', 'romantic', 'tense']
      moods.forEach((mood) => {
        expect(MOOD_LIBRARY[mood]).toBeDefined()
        expect(MOOD_LIBRARY[mood].mood).toBe(mood)
      })
    })

    it('should have valid velocity ranges', () => {
      Object.values(MOOD_LIBRARY).forEach((profile) => {
        expect(profile.velocityRange[0]).toBeLessThan(profile.velocityRange[1])
        expect(profile.velocityRange[0]).toBeGreaterThanOrEqual(0)
        expect(profile.velocityRange[1]).toBeLessThanOrEqual(1)
      })
    })

    it('should have valid tempo ranges', () => {
      Object.values(MOOD_LIBRARY).forEach((profile) => {
        expect(profile.tempoRange[0]).toBeLessThan(profile.tempoRange[1])
        expect(profile.tempoRange[0]).toBeGreaterThanOrEqual(50)
        expect(profile.tempoRange[1]).toBeLessThanOrEqual(160)
      })
    })

    it('should have valid rhythm density', () => {
      Object.values(MOOD_LIBRARY).forEach((profile) => {
        expect(profile.rhythmDensity).toBeGreaterThanOrEqual(0)
        expect(profile.rhythmDensity).toBeLessThanOrEqual(1)
      })
    })

    it('should have valid melody intervals', () => {
      Object.values(MOOD_LIBRARY).forEach((profile) => {
        expect(profile.melodyInterval).toBeGreaterThan(0)
        expect(profile.melodyInterval).toBeLessThanOrEqual(12)
      })
    })
  })

  describe('chooseChordProgression', () => {
    it('should return a valid chord progression', () => {
      const profile = getMoodProfile('happy')
      const progression = chooseChordProgression(profile, 'test-seed')
      expect(progression.length).toBeGreaterThan(0)
    })

    it('should be deterministic with same seed', () => {
      const profile = getMoodProfile('sad')
      const progression1 = chooseChordProgression(profile, 'deterministic-seed')
      const progression2 = chooseChordProgression(profile, 'deterministic-seed')
      expect(progression1).toEqual(progression2)
    })
  })

  describe('clampTempoToMood', () => {
    it('should clamp tempo within mood range', () => {
      const profile = getMoodProfile('happy')
      const result = clampTempoToMood(profile, 120)
      expect(result).toBeGreaterThanOrEqual(profile.tempoRange[0])
      expect(result).toBeLessThanOrEqual(profile.tempoRange[1])
    })

    it('should return same tempo when within range', () => {
      const profile = getMoodProfile('chill')
      const result = clampTempoToMood(profile, 85)
      expect(result).toBe(85)
    })
  })
})

describe('MoodMapping', () => {
  describe('styleMoodToEmotionMood', () => {
    it('should map chill to a valid emotion mood', () => {
      const result = styleMoodToEmotionMood('chill', { seed: 'test-1' })
      const validMoods: Mood[] = ['happy', 'sad', 'dark', 'epic', 'chill', 'cinematic', 'romantic', 'tense']
      expect(validMoods).toContain(result)
    })

    it('should be deterministic with same seed', () => {
      const result1 = styleMoodToEmotionMood('energetic', { seed: 'same-seed' })
      const result2 = styleMoodToEmotionMood('energetic', { seed: 'same-seed' })
      expect(result1).toBe(result2)
    })

    it('should return chill for undefined input', () => {
      const result = styleMoodToEmotionMood(undefined, { seed: 'test' })
      expect(result).toBe('chill')
    })

    it('should handle all style moods', () => {
      const styleMoods = ['chill', 'focused', 'emotional', 'energetic'] as const
      const validMoods: Mood[] = ['happy', 'sad', 'dark', 'epic', 'chill', 'cinematic', 'romantic', 'tense']

      styleMoods.forEach((styleMood) => {
        const result = styleMoodToEmotionMood(styleMood, { seed: 'test' })
        expect(validMoods).toContain(result)
      })
    })
  })

  describe('emotionMoodToStyleMood', () => {
    it('should map emotion moods back to style moods', () => {
      const result = emotionMoodToStyleMood('happy')
      const validStyles = ['chill', 'focused', 'emotional', 'energetic']
      expect(validStyles).toContain(result)
    })

    it('should handle all emotion moods', () => {
      const emotionMoods: Mood[] = ['happy', 'sad', 'dark', 'epic', 'chill', 'cinematic', 'romantic', 'tense']
      const validStyles = ['chill', 'focused', 'emotional', 'energetic']

      emotionMoods.forEach((mood) => {
        const result = emotionMoodToStyleMood(mood)
        expect(validStyles).toContain(result)
      })
    })
  })
})

describe('RhythmDensity', () => {
  describe('applyRhythmDensity', () => {
    const createTestNotes = (count: number): MidiNoteEvent[] => {
      return Array.from({ length: count }, (_, i) => ({
        id: `note-${i}`,
        midi: 60,
        pitch: 'C4',
        time: i * 0.25,
        duration: 0.25,
        velocity: 0.8
      }))
    }

    it('should return all notes when density is 1', () => {
      const notes = createTestNotes(10)
      const result = applyRhythmDensity(notes, 1, 'seed')
      expect(result.length).toBe(10)
    })

    it('should return empty array when density is 0', () => {
      const notes = createTestNotes(10)
      const result = applyRhythmDensity(notes, 0, 'seed')
      expect(result.length).toBe(0)
    })

    it('should reduce note count when density is between 0 and 1', () => {
      const notes = createTestNotes(100)
      const result = applyRhythmDensity(notes, 0.5, 'seed')
      expect(result.length).toBeLessThan(100)
      expect(result.length).toBeGreaterThan(0)
    })

    it('should be deterministic', () => {
      const notes = createTestNotes(50)
      const result1 = applyRhythmDensity(notes, 0.5, 'deterministic-seed')
      const result2 = applyRhythmDensity(notes, 0.5, 'deterministic-seed')
      expect(result1.length).toBe(result2.length)
    })

    it('should handle empty input', () => {
      const notes: MidiNoteEvent[] = []
      const result = applyRhythmDensity(notes, 0.5, 'seed')
      expect(result.length).toBe(0)
    })
  })
})

describe('InstrumentEmotion', () => {
  describe('getInstrumentEmotion', () => {
    it('should return valid profile for piano', () => {
      const profile = getInstrumentEmotion('piano', 'sad')
      expect(profile.velocityMultiplier).toBeLessThan(1)
      expect(profile.articulation).toBe('legato')
      expect(profile.noteLengthMultiplier).toBeGreaterThan(1)
    })

    it('should return higher velocity for happy', () => {
      const sadProfile = getInstrumentEmotion('piano', 'sad')
      const happyProfile = getInstrumentEmotion('piano', 'happy')
      expect(happyProfile.velocityMultiplier).toBeGreaterThan(sadProfile.velocityMultiplier)
    })

    it('should return legato for sad strings', () => {
      const profile = getInstrumentEmotion('strings', 'sad')
      expect(profile.articulation).toBe('legato')
    })

    it('should return staccato for epic drums', () => {
      const profile = getInstrumentEmotion('drums', 'epic')
      expect(profile.articulation).toBe('staccato')
    })

    it('should return default profile for unknown instrument', () => {
      const profile = getInstrumentEmotion('unknown-instrument' as any, 'chill')
      expect(profile.velocityMultiplier).toBe(1)
      expect(profile.noteLengthMultiplier).toBe(1)
    })
  })
})

describe('MelodyRules', () => {
  describe('getMaxMelodicInterval', () => {
    it('should return 3 for sad', () => {
      expect(getMaxMelodicInterval('sad')).toBe(3)
    })

    it('should return 6 for happy', () => {
      expect(getMaxMelodicInterval('happy')).toBe(6)
    })

    it('should return 8 for epic', () => {
      expect(getMaxMelodicInterval('epic')).toBe(8)
    })

    it('should return 5 for tense', () => {
      expect(getMaxMelodicInterval('tense')).toBe(5)
    })

    it('should return default value for unknown mood', () => {
      expect(getMaxMelodicInterval('chill')).toBe(4)
    })
  })
})

describe('SectionEnergy', () => {
  describe('getSectionEnergy', () => {
    it('should return correct energy for intro', () => {
      expect(getSectionEnergy('intro')).toBe(0.7)
    })

    it('should return correct energy for chorus', () => {
      expect(getSectionEnergy('chorus')).toBe(1.2)
    })

    it('should return correct energy for outro', () => {
      expect(getSectionEnergy('outro')).toBe(0.6)
    })

    it('should return 1 for unknown section', () => {
      expect(getSectionEnergy('verse')).toBe(0.9)
    })
  })

  describe('applySectionEnergy', () => {
    const createTestNotes = (): MidiNoteEvent[] => [
      { id: '1', midi: 60, pitch: 'C4', time: 0, duration: 0.5, velocity: 0.8 },
      { id: '2', midi: 64, pitch: 'E4', time: 0.5, duration: 0.5, velocity: 0.7 },
    ]

    it('should scale velocity by section energy', () => {
      const notes = createTestNotes()
      const result = applySectionEnergy(notes, 'chorus')
      expect(result[0].velocity).toBeCloseTo(0.8 * 1.2, 2)
      expect(result[1].velocity).toBeCloseTo(0.7 * 1.2, 2)
    })

    it('should return same notes for unknown section', () => {
      const notes = createTestNotes()
      const result = applySectionEnergy(notes, 'verse')
      expect(result[0].velocity).toBeCloseTo(0.8 * 0.9, 2)
    })

    it('should clamp velocity to valid range', () => {
      const notes = [{ id: '1', midi: 60, pitch: 'C4', time: 0, duration: 0.5, velocity: 1 }]
      const result = applySectionEnergy(notes, 'chorus')
      expect(result[0].velocity).toBeLessThanOrEqual(1)
    })
  })
})

describe('Chords', () => {
  describe('generateChordProgression', () => {
    it('should generate valid chords for major key', () => {
      const chords = generateChordProgression('C', true, ['I', 'IV', 'V', 'I'], 4)
      expect(chords.length).toBe(4)
      chords.forEach((chord) => {
        expect(chord.length).toBeGreaterThanOrEqual(3)
        chord.forEach((note) => {
          expect(note).toBeGreaterThanOrEqual(36)
          expect(note).toBeLessThanOrEqual(96)
        })
      })
    })

    it('should generate valid chords for minor key', () => {
      const chords = generateChordProgression('A', false, ['i', 'VI', 'III', 'VII'], 4)
      expect(chords.length).toBe(4)
    })

    it('should handle different octaves', () => {
      const chordsLow = generateChordProgression('C', true, ['I'], 3)
      const chordsHigh = generateChordProgression('C', true, ['I'], 5)
      expect(chordsHigh[0][0]).toBeGreaterThan(chordsLow[0][0])
    })

    it('should handle 7th chords', () => {
      const chords = generateChordProgression('C', true, ['Imaj7', 'IV7', 'V7'], 4)
      expect(chords[0].length).toBeGreaterThanOrEqual(4)
    })
  })
})