/**
 * chordLibrary.ts
 *
 * Supplementary chord progression library for Melodex.
 * Provides Roman numeral progressions by genre with chord quality mappings.
 *
 * Usage:
 *   const progression = selectProgression('lofi', token);
 *   const chords = convertRomanToChord('Am', progression, 'lofi');
 *   // Returns: ['Am9', 'Dm11', 'Gmaj7', 'Cmaj9']
 */

import type { MusicStyle } from '../common/types';

export type ChordQuality = 'triad' | 'm7' | 'maj7' | 'm9' | 'add9' | 'sus' | 'dim' | 'aug';

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

const SEMITONE_TO_NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10];

const ROMAN_TO_DEGREE: Record<string, number> = {
  'i': 0, 'ii': 1, 'iii': 2, 'iv': 3, 'v': 4, 'vi': 5, 'vii': 6,
  'I': 0, 'II': 1, 'III': 2, 'IV': 3, 'V': 4, 'VI': 5, 'VII': 6,
};

const CHORD_QUALITY_SUFFIXES: Record<ChordQuality, string> = {
  triad: '',
  m7: 'm7',
  maj7: 'maj7',
  m9: 'm9',
  add9: 'add9',
  sus: 'sus',
  dim: 'dim',
  aug: 'aug',
};

interface ChordQualityProfile {
  defaultQuality: ChordQuality;
  qualities: ChordQuality[];
}

const CHORD_QUALITIES_BY_GENRE_MAP: Record<string, ChordQualityProfile> = {
  lofi: {
    defaultQuality: 'm7',
    qualities: ['m7', 'maj7', 'add9', 'm9', 'sus'],
  },
  pop: {
    defaultQuality: 'triad',
    qualities: ['triad', 'maj7', 'sus'],
  },
  cinematic: {
    defaultQuality: 'triad',
    qualities: ['triad', 'sus', 'dim', 'aug', 'maj7'],
  },
  trap: {
    defaultQuality: 'triad',
    qualities: ['triad', 'm7'],
  },
  hiphop: {
    defaultQuality: 'm7',
    qualities: ['m7', 'triad', 'sus'],
  },
  edm: {
    defaultQuality: 'triad',
    qualities: ['triad', 'sus', 'maj7', 'aug'],
  },
  jazz: {
    defaultQuality: 'm7',
    qualities: ['m7', 'maj7', 'm9', 'dim'],
  },
  ambient: {
    defaultQuality: 'triad',
    qualities: ['triad', 'sus', 'm7', 'maj7'],
  },
  bollywood: {
    defaultQuality: 'triad',
    qualities: ['triad', 'm7', 'maj7', 'sus'],
  },
  rock: {
    defaultQuality: 'triad',
    qualities: ['triad', 'm7', 'sus'],
  },
  world: {
    defaultQuality: 'triad',
    qualities: ['triad', 'm7', 'sus'],
  },
};

const PROGRESSIONS_MAP: Record<string, string[][]> = {
  lofi: [
    ['i', 'VII', 'VI', 'VII'],
    ['i', 'iv', 'VII', 'III'],
    ['vi', 'IV', 'I', 'V'],
    ['i', 'III', 'VI', 'VII'],
    ['i', 'v', 'VI', 'IV'],
    ['i', 'VII', 'iv', 'III'],
    ['ii', 'V', 'I', 'IV'],
    ['i', 'VI', 'iv', 'V'],
    ['i', 'III', 'VII', 'VI'],
    ['iv', 'III', 'II', 'V'],
    ['i', 'iv', 'VII', 'III'],
    ['vi', 'iv', 'V', 'IV'],
    ['i', 'VII', 'III', 'VI'],
    ['II', 'V', 'i', 'iv'],
  ],
  pop: [
    ['I', 'V', 'vi', 'IV'],
    ['IV', 'I', 'V', 'vi'],
    ['I', 'vi', 'IV', 'V'],
    ['I', 'IV', 'V', 'I'],
    ['vi', 'IV', 'I', 'V'],
    ['IV', 'V', 'vi', 'IV'],
    ['I', 'V', 'IV', 'V'],
    ['I', 'IV', 'vi', 'III'],
    ['ii', 'V', 'I', 'IV'],
    ['I', 'III', 'IV', 'V'],
    ['V', 'IV', 'I', 'vi'],
    ['I', 'V', 'vi', 'IV'],
    ['IV', 'I', 'ii', 'V'],
    ['vi', 'III', 'IV', 'V'],
  ],
  cinematic: [
    ['i', 'VI', 'III', 'VII'],
    ['i', 'v', 'VI', 'iv'],
    ['i', 'III', 'iv', 'V'],
    ['i', 'iv', 'VII', 'III'],
    ['i', 'VI', 'iv', 'V'],
    ['i', 'VII', 'VI', 'iv'],
    ['I', 'VI', 'IV', 'V'],
    ['I', 'III', 'VI', 'VII'],
    ['i', 'III', 'VII', 'VI'],
    ['i', 'v', 'IV', 'VI'],
    ['ii', 'iv', 'I', 'V'],
    ['i', 'iv', 'III', 'VII'],
    ['I', 'IV', 'VII', 'I'],
    ['i', 'VI', 'VII', 'III'],
  ],
  trap: [
    ['i', 'iv', 'i', 'iv'],
    ['i', 'v', 'i', 'iv'],
    ['i', 'iv', 'VII', 'i'],
    ['i', 'III', 'i', 'v'],
    ['i', 'v', 'i', 'i'],
    ['i', 'iv', 'i', 'III'],
    ['i', 'VI', 'i', 'v'],
    ['i', 'VII', 'i', 'iv'],
    ['i', 'iv', 'v', 'i'],
    ['i', 'i', 'iv', 'v'],
  ],
  hiphop: [
    ['i', 'VII', 'VI', 'VII'],
    ['i', 'iv', 'v', 'VI'],
    ['i', 'III', 'VI', 'VII'],
    ['i', 'iv', 'VII', 'III'],
    ['i', 'v', 'VI', 'iv'],
    ['i', 'VI', 'III', 'VII'],
    ['ii', 'V', 'I', 'IV'],
    ['i', 'iv', 'III', 'VII'],
    ['i', 'v', 'i', 'iv'],
    ['i', 'iv', 'i', 'v'],
  ],
  edm: [
    ['i', 'IV', 'v', 'VI'],
    ['I', 'IV', 'V', 'I'],
    ['i', 'VI', 'iv', 'V'],
    ['I', 'V', 'vi', 'IV'],
    ['i', 'iv', 'V', 'i'],
    ['IV', 'I', 'V', 'IV'],
    ['i', 'v', 'IV', 'i'],
    ['I', 'vi', 'IV', 'V'],
    ['i', 'IV', 'i', 'V'],
    ['IV', 'vi', 'I', 'V'],
  ],
  jazz: [
    ['ii', 'V', 'I', 'I'],
    ['ii', 'V', 'I', 'vi'],
    ['I', 'vi', 'ii', 'V'],
    ['ii', 'V', 'I', 'IV'],
    ['I', 'iii', 'vi', 'II'],
    ['ii', 'V', 'I', 'iii'],
    ['vi', 'II', 'V', 'I'],
    ['ii', 'V', 'I', 'vi'],
    ['iii', 'vi', 'ii', 'V'],
    ['I', 'IV', 'V', 'I'],
  ],
  ambient: [
    ['i', 'VI', 'i', 'VI'],
    ['i', 'iv', 'i', 'iv'],
    ['i', 'i', 'iv', 'iv'],
    ['i', 'v', 'i', 'v'],
    ['i', 'VI', 'iv', 'v'],
    ['I', 'VI', 'IV', 'VI'],
    ['i', 'III', 'v', 'iv'],
    ['i', 'iv', 'VI', 'v'],
    ['i', 'v', 'iv', 'VI'],
    ['I', 'IV', 'I', 'IV'],
  ],
  bollywood: [
    ['I', 'VI', 'IV', 'V'],
    ['i', 'iv', 'v', 'i'],
    ['I', 'IV', 'V', 'I'],
    ['i', 'III', 'iv', 'V'],
    ['I', 'V', 'vi', 'IV'],
    ['i', 'v', 'iv', 'III'],
    ['I', 'vi', 'IV', 'V'],
    ['i', 'iv', 'III', 'V'],
    ['i', 'VI', 'iv', 'V'],
    ['I', 'IV', 'I', 'V'],
  ],
  rock: [
    ['I', 'IV', 'V', 'I'],
    ['i', 'iv', 'v', 'i'],
    ['I', 'V', 'IV', 'I'],
    ['i', 'v', 'iv', 'i'],
    ['I', 'IV', 'I', 'IV'],
    ['i', 'VII', 'i', 'v'],
    ['I', 'V', 'I', 'V'],
    ['i', 'iv', 'i', 'v'],
    ['I', 'IV', 'V', 'IV'],
    ['i', 'v', 'i', 'iv'],
  ],
  world: [
    ['i', 'iv', 'v', 'i'],
    ['I', 'IV', 'V', 'I'],
    ['i', 'VI', 'iv', 'v'],
    ['I', 'V', 'IV', 'V'],
    ['i', 'v', 'i', 'iv'],
    ['I', 'IV', 'I', 'V'],
    ['i', 'iv', 'i', 'III'],
    ['I', 'IV', 'V', 'IV'],
    ['i', 'VI', 'i', 'iv'],
    ['I', 'V', 'I', 'IV'],
  ],
};

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function selectProgression(
  genre: MusicStyle,
  token?: string
): string[] {
  let progressions = PROGRESSIONS_MAP[genre];
  if (!progressions) {
    progressions = PROGRESSIONS_MAP.lofi;
  }
  if (!progressions) {
    return ['i', 'VI', 'IV', 'V'];
  }
  const effectiveToken = token ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const index = hashString(effectiveToken) % progressions.length;
  const selected = progressions[index];
  return selected ?? progressions[0] ?? ['i', 'VI', 'IV', 'V'];
}

export function getChordQualityForDegree(
  degreeIndex: number,
  totalChords: number,
  genre: MusicStyle
): ChordQuality {
  const profile = CHORD_QUALITIES_BY_GENRE_MAP[genre] ?? CHORD_QUALITIES_BY_GENRE_MAP.lofi;
  if (!profile) {
    return 'm7';
  }
  const index = degreeIndex % profile.qualities.length;
  return profile.qualities[index] ?? profile.defaultQuality;
}

function convertDegreeToNote(
  tonicNote: string,
  tonicMinor: boolean,
  degree: number
): string {
  const intervals = tonicMinor ? MINOR_SCALE_INTERVALS : MAJOR_SCALE_INTERVALS;
  const semitone = NOTE_TO_SEMITONE[tonicNote] ?? 9;
  const targetSemitone = semitone + (intervals[degree] ?? 0);
  const normalizedSemitone = targetSemitone % 12;
  return SEMITONE_TO_NOTE[normalizedSemitone] ?? 'C';
}

function isMinorRoot(romanNumeral: string): boolean {
  const firstChar = romanNumeral.charAt(0);
  return firstChar === firstChar.toLowerCase();
}

export function convertRomanToChord(
  key: string,
  progression: string[],
  genre: MusicStyle = 'lofi'
): string[] {
  const keyClean = key.replace(/\s+/g, '').trim();
  const tonicMatch = keyClean.match(/^([A-G][#b]?)/i);
  const tonicNote = tonicMatch ? tonicMatch[1]! : 'C';

  const keyLower = keyClean.toLowerCase();
  const tonicMinor = keyLower.endsWith('m');

  const result: string[] = [];

  for (let i = 0; i < progression.length; i++) {
    const roman = progression[i]!;
    const degreeMatch = roman.match(/^[iv]+/i);
    const degree = degreeMatch ? ROMAN_TO_DEGREE[degreeMatch[0]?.toLowerCase() ?? 'i'] ?? 0 : 0;

    const isMinor = isMinorRoot(roman);
    const actualTonicMinor = isMinor || tonicMinor;

    const rootNote = convertDegreeToNote(tonicNote, tonicMinor, degree);
    const quality = getChordQualityForDegree(i, progression.length, genre);
    const suffix = CHORD_QUALITY_SUFFIXES[quality] ?? '';

    if (actualTonicMinor) {
      result.push(`${rootNote.toUpperCase()}m${suffix}`);
    } else {
      result.push(`${rootNote.toUpperCase()}${suffix}`);
    }
  }

  return result;
}

export function selectAndConvertChordProgression(
  key: string,
  genre: MusicStyle,
  token?: string
): string[] {
  const progression = selectProgression(genre, token);
  return convertRomanToChord(key, progression, genre);
}

export { PROGRESSIONS_MAP, CHORD_QUALITIES_BY_GENRE_MAP };