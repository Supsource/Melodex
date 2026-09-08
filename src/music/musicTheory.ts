import { deterministicRange } from '../musicEngine/grooveHumanizer';

export type SupportedGenre = 'lofi' | 'pop' | 'hiphop' | 'cinematic';
export type ChordType = 'minor' | 'major' | 'maj7' | 'min7';

export interface TheoryChord {
  root: number;
  type: ChordType;
  notes: number[];
  symbol: string;
}

export interface RuleNote {
  time: number;
  pitch: number;
  velocity: number;
  duration: number;
}

interface KeyInfo {
  tonic: string;
  mode: 'major' | 'minor';
  tonicMidi: number;
}

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11
};

const SEMITONE_TO_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];

const PROGRESSION_PATTERNS: Record<SupportedGenre, { major: string[]; minor: string[] }> = {
  lofi: {
    major: ['I', 'V', 'vi', 'IV'],
    minor: ['i', 'VII', 'VI', 'VII']
  },
  pop: {
    major: ['I', 'V', 'vi', 'IV'],
    minor: ['i', 'VI', 'III', 'VII']
  },
  hiphop: {
    major: ['vi', 'IV', 'I', 'V'],
    minor: ['i', 'VI', 'III', 'VII']
  },
  cinematic: {
    major: ['I', 'iii', 'IV', 'V'],
    minor: ['i', 'VII', 'VI', 'v']
  }
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function normalizeNoteName(value: string): string {
  if (!value) {
    return 'A';
  }

  const trimmed = value.trim();
  return trimmed.length === 1
    ? trimmed.toUpperCase()
    : `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}

function parseKeySignature(key: string): KeyInfo {
  const normalized = key.trim() || 'A minor';
  const [tonicRaw = 'A', modeRaw = 'minor'] = normalized.split(/\s+/);
  const tonic = NOTE_TO_SEMITONE[normalizeNoteName(tonicRaw)] !== undefined ? normalizeNoteName(tonicRaw) : 'A';
  const mode = modeRaw.toLowerCase().includes('maj') ? 'major' : 'minor';
  let tonicMidi = 60 + (NOTE_TO_SEMITONE[tonic] ?? 9);

  if (tonicMidi > 67) {
    tonicMidi -= 12;
  }

  return { tonic, mode, tonicMidi };
}

function romanToDegree(roman: string): number {
  const cleaned = roman.replace(/[^ivIV]/g, '').toUpperCase();
  if (cleaned === 'I') return 0;
  if (cleaned === 'II') return 1;
  if (cleaned === 'III') return 2;
  if (cleaned === 'IV') return 3;
  if (cleaned === 'V') return 4;
  if (cleaned === 'VI') return 5;
  if (cleaned === 'VII') return 6;
  return 0;
}

function chordTypeForRoman(roman: string, mode: KeyInfo['mode']): ChordType {
  const cleaned = roman.replace(/[^ivIV]/g, '');
  const isUpper = cleaned === cleaned.toUpperCase();

  if (mode === 'minor') {
    if (roman === 'i') return 'min7';
    if (roman === 'v') return 'minor';
    return isUpper ? 'major' : 'minor';
  }

  if (roman === 'I' || roman === 'IV') return 'maj7';
  if (roman === 'vi') return 'min7';
  return isUpper ? 'major' : 'minor';
}

function buildChord(root: number, type: ChordType): TheoryChord {
  const intervals =
    type === 'minor'
      ? [0, 3, 7]
      : type === 'major'
        ? [0, 4, 7]
        : type === 'maj7'
          ? [0, 4, 7, 11]
          : [0, 3, 7, 10];
  const noteName = SEMITONE_TO_SHARP[modulo(root, 12)] ?? 'C';
  const suffix = type === 'minor' ? 'm' : type === 'major' ? '' : type === 'maj7' ? 'maj7' : 'm7';

  return {
    root,
    type,
    notes: intervals.map((interval) => root + interval),
    symbol: `${noteName}${suffix}`
  };
}

export function getScale(key: string): number[] {
  const keyInfo = parseKeySignature(key);
  const intervals = keyInfo.mode === 'major' ? MAJOR_INTERVALS : MINOR_INTERVALS;
  return intervals.map((interval) => keyInfo.tonicMidi + interval);
}

export function chordsFromRomanProgression(key: string, pattern: readonly string[]): TheoryChord[] {
  const keyInfo = parseKeySignature(key);
  const intervals = keyInfo.mode === 'major' ? MAJOR_INTERVALS : MINOR_INTERVALS;
  return pattern.map((roman) => {
    const degree = romanToDegree(roman);
    const root = keyInfo.tonicMidi + (intervals[degree] ?? 0);
    return buildChord(root, chordTypeForRoman(roman, keyInfo.mode));
  }).map((chord) => ({
    ...chord,
    notes: chord.notes.map((note) => {
      const octaveLift = chord.root < 55 ? 12 : 0;
      return note + octaveLift;
    })
  }));
}

export function getChordProgression(key: string, genre: string, seed = `${key}:${genre}`): TheoryChord[] {
  const keyInfo = parseKeySignature(key);
  const normalizedGenre = (genre.toLowerCase() in PROGRESSION_PATTERNS ? genre.toLowerCase() : 'lofi') as SupportedGenre;
  const families = PROGRESSION_PATTERNS[normalizedGenre];
  const variants = [families[keyInfo.mode]];
  const pattern = variants[Math.floor(deterministicRange(`${seed}:pattern`, 0, variants.length - 0.001))] ?? families[keyInfo.mode];
  return chordsFromRomanProgression(key, pattern);
}

export function voiceChord(chord: TheoryChord): number[] {
  const voiced = [...new Set(chord.notes)].sort((left, right) => left - right);
  const centered = voiced.map((note, index) => {
    let next = note;
    while (next < 60) {
      next += 12;
    }
    while (next > 76) {
      next -= 12;
    }
    if (index >= 2 && next < 64) {
      next += 12;
    }
    return next;
  });

  return centered.sort((left, right) => left - right);
}

export function generateBassline(chords: TheoryChord[], seed = 'bassline'): RuleNote[] {
  const notes: RuleNote[] = [];

  chords.forEach((chord, barIndex) => {
    const root = chord.root >= 48 ? chord.root - 24 : chord.root - 12;
    const nextRoot = chords[(barIndex + 1) % chords.length]?.root ?? chord.root;
    const passingChance = deterministicRange(`${seed}:passing:${barIndex}`, 0, 1);

    notes.push({ time: barIndex, pitch: root, velocity: 0.72, duration: 0.24 });
    notes.push({ time: barIndex + 0.5, pitch: root, velocity: 0.66, duration: 0.22 });

    if (passingChance > 0.55) {
      const direction = nextRoot >= chord.root ? 1 : -1;
      const passingPitch = clamp(root + direction * 2, 28, 52);
      notes.push({ time: barIndex + 0.75, pitch: passingPitch, velocity: 0.58, duration: 0.12 });
    }
  });

  return notes;
}

export function randomNoteFromScale(scale: number[], seed = 'scale-note'): number {
  if (scale.length === 0) {
    return 60;
  }

  const index = Math.floor(deterministicRange(seed, 0, scale.length - 0.001));
  return scale[index] ?? scale[0] ?? 60;
}

export function chordSymbolsFromProgression(chords: TheoryChord[]): string[] {
  return chords.map((chord) => chord.symbol);
}

export function progressionFromSymbols(symbols: string[] | undefined, key: string): TheoryChord[] {
  if (!symbols || symbols.length === 0) {
    return getChordProgression(key, 'lofi');
  }

  return symbols.map((symbol) => chordFromSymbol(symbol, key));
}

export function chordFromSymbol(symbol: string, key: string): TheoryChord {
  const keyInfo = parseKeySignature(key);
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(maj7|m7|m)?$/i);

  if (!match) {
    return buildChord(keyInfo.tonicMidi, keyInfo.mode === 'major' ? 'maj7' : 'min7');
  }

  const [, tonicRaw, qualityRaw = ''] = match;
  const tonic = normalizeNoteName(tonicRaw ?? keyInfo.tonic);
  let root = 60 + (NOTE_TO_SEMITONE[tonic] ?? NOTE_TO_SEMITONE[keyInfo.tonic] ?? 0);
  if (root > 67) {
    root -= 12;
  }

  const type: ChordType =
    qualityRaw.toLowerCase() === 'maj7'
      ? 'maj7'
      : qualityRaw.toLowerCase() === 'm7'
        ? 'min7'
        : qualityRaw.toLowerCase() === 'm'
          ? 'minor'
          : 'major';

  return buildChord(root, type);
}
