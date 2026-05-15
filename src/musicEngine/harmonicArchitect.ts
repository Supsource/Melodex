import type { GenreDNA, ExtendedSection } from './genreDNA';
import { deterministicUnit } from './grooveHumanizer';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface VoiceLeadingNote {
  midi: number;
  isChordTone: boolean;
  isApproach: boolean;
  isPassing: boolean;
  tension: number;
}

export interface VoiceLeadingResult {
  voices: VoiceLeadingNote[];
  movement: number[];
  averageMovement: number;
}

export interface ChordProgressionWithSection {
  section: ExtendedSection;
  chords: string[];
  barPositions: number[];
  harmonicRhythm: number[];
  energy: number;
  tension: number;
}

export interface ChordBankEntry {
  progression: string[];
  tensionArc: number[];
  energyMultiplier: number;
  harmonicRhythm: number[];
  label: string;
}

export interface SectionChordBank {
  primary: ChordBankEntry[];
  alternative: ChordBankEntry[];
  transition: ChordBankEntry[];
}

export interface ChordVoicing {
  pitchClasses: number[];
  root: number;
  bass: number;
  extensions: number[];
  tensionNotes: number[];
}

export interface HarmonicRhythmPlan {
  chordHoldBars: number[];
  sectionDurationBars: number;
  numChords: number;
  rhythmLabel: string;
}

export interface TensionArcPoint {
  bar: number;
  tension: number;
  release: number;
  dominant: boolean;
}

export interface SectionHarmonicPlan {
  progression: string[];
  voicings: ChordVoicing[];
  harmonicRhythm: HarmonicRhythmPlan;
  tensionArc: TensionArcPoint[];
  entryChord?: string | undefined;
  exitChord?: string | undefined;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const SEMITONE_TO_NOTE: Record<number, string> = {
  0: 'C', 1: 'C#', 2: 'D', 3: 'D#', 4: 'E',
  5: 'F', 6: 'F#', 7: 'G', 8: 'G#', 9: 'A',
  10: 'A#', 11: 'B',
};

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];
const MELODIC_MINOR = [0, 2, 3, 5, 7, 9, 11];

const DOMINANT_SEVENTH_PCS = [0, 4, 7, 10];
const DIMINISHED_SEVENTH_PCS = [0, 3, 6, 9];
const AUGMENTED_TRIAD_PCS = [0, 4, 8];

const CHORD_QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  'maj': [0, 4, 7],
  'm': [0, 3, 7],
  'min': [0, 3, 7],
  'dim': [0, 3, 6],
  'aug': [0, 4, 8],
  '7': [0, 4, 7, 10],
  'maj7': [0, 4, 7, 11],
  'm7': [0, 3, 7, 10],
  'dim7': [0, 3, 6, 9],
  'm7b5': [0, 3, 6, 10],
  'sus2': [0, 2, 7],
  'sus4': [0, 5, 7],
  '6': [0, 4, 7, 9],
  'm6': [0, 3, 7, 9],
  '9': [0, 4, 7, 10, 14],
  'maj9': [0, 4, 7, 11, 14],
  'm9': [0, 3, 7, 10, 14],
  '11': [0, 4, 7, 10, 14, 17],
  '13': [0, 4, 7, 10, 14, 21],
  '7#9': [0, 4, 7, 10, 15],
  '7b9': [0, 4, 7, 10, 13],
  '7#11': [0, 4, 7, 10, 18],
  '7b13': [0, 4, 7, 10, 20],
  'maj7#11': [0, 4, 7, 11, 18],
  'add9': [0, 4, 7, 14],
  'madd9': [0, 3, 7, 14],
};

// Voice leading weights
const CHORD_TONE_WEIGHT = 0.0;
const PASSING_WEIGHT = 2.0;
const APPROACH_WEIGHT = 1.5;
const LEAP_WEIGHT = 3.0;

// Standard chord qualities for secondary dominants
const SECONDARY_DOMINANT_TYPES: Record<string, string> = {
  '': '7',
  'm': '7',
  'min': '7',
  'dim': 'dim7',
  'm7b5': 'dim7',
  'm7': '7',
  'maj': 'maj7',
  'maj7': 'maj7',
  '7': '7',
};

// Borrowed chord substitutions (modal interchange)
const BORROWED_SUBSTITUTIONS: Record<string, Array<{ from: string; to: string }>> = {
  major: [
    { from: 'IV', to: 'iv' },
    { from: 'II', to: 'ii°' },
    { from: 'III', to: 'bIII' },
    { from: 'VI', to: 'bVI' },
    { from: 'VII', to: 'bVII' },
    { from: 'V', to: 'v' },
  ],
  minor: [
    { from: 'iv', to: 'IV' },
    { from: 'bVI', to: 'VI' },
    { from: 'bIII', to: 'III' },
    { from: 'bVII', to: 'vii°' },
  ],
};

const SECTION_TENSION_BASE: Record<ExtendedSection, { tension: number; release: number }> = {
  intro: { tension: 0.15, release: 0.1 },
  verse: { tension: 0.35, release: 0.3 },
  chorus: { tension: 0.25, release: 0.5 },
  bridge: { tension: 0.6, release: 0.25 },
  outro: { tension: 0.1, release: 0.15 },
  build: { tension: 0.8, release: 0.1 },
  break: { tension: 0.05, release: 0.05 },
  preChorus: { tension: 0.7, release: 0.15 },
  drop: { tension: 0.15, release: 0.6 },
  interlude: { tension: 0.2, release: 0.3 },
};

const SECTION_ENTRY_EXIT_CHORD_MAP: Record<ExtendedSection, { entry: string; exit: string }> = {
  intro: { entry: 'tonic', exit: 'tonic' },
  verse: { entry: 'tonic', exit: 'dominant' },
  chorus: { entry: 'dominant', exit: 'tonic' },
  bridge: { entry: 'subdominant', exit: 'dominant' },
  outro: { entry: 'subdominant', exit: 'tonic' },
  build: { entry: 'tonic', exit: 'dominant' },
  break: { entry: 'tonic', exit: 'tonic' },
  preChorus: { entry: 'subdominant', exit: 'dominant' },
  drop: { entry: 'dominant', exit: 'tonic' },
  interlude: { entry: 'tonic', exit: 'tonic' },
};

const SECTION_CHORD_PATTERNS: Record<
  ExtendedSection,
  Array<{ label: string; rhythm: number[]; pattern: string[] }>
> = {
  intro: [
    { label: 'sustained', rhythm: [4], pattern: ['I'] },
    { label: 'alternating', rhythm: [2, 2], pattern: ['I', 'IV'] },
    { label: 'pedal', rhythm: [1, 1, 1, 1], pattern: ['I', 'I', 'IV', 'I'] },
  ],
  verse: [
    { label: 'standard', rhythm: [1, 1, 1, 1], pattern: ['I', 'V', 'vi', 'IV'] },
    { label: 'descending', rhythm: [2, 2], pattern: ['I', 'bVII'] },
    { label: 'folk', rhythm: [1, 1, 1, 1], pattern: ['I', 'IV', 'V', 'IV'] },
    { label: 'minor-verse', rhythm: [1, 1, 1, 1], pattern: ['i', 'iv', 'i', 'V'] },
  ],
  chorus: [
    { label: 'lift', rhythm: [1, 1, 1, 1], pattern: ['IV', 'I', 'V', 'I'] },
    { label: 'anthem', rhythm: [2, 2], pattern: ['I', 'V'] },
    { label: 'emotional', rhythm: [1, 1, 2], pattern: ['vi', 'IV', 'I'] },
    { label: 'power', rhythm: [2, 1, 1], pattern: ['I', 'V', 'vi'] },
  ],
  bridge: [
    { label: 'contrast', rhythm: [2, 2], pattern: ['IV', 'I'] },
    { label: 'tension', rhythm: [1, 1, 1, 1], pattern: ['ii', 'V', 'iii', 'vi'] },
    { label: 'climb', rhythm: [2, 1, 1], pattern: ['bVII', 'I', 'V'] },
  ],
  outro: [
    { label: 'fade', rhythm: [4], pattern: ['I'] },
    { label: 'plagal', rhythm: [2, 2], pattern: ['IV', 'I'] },
    { label: 'resolution', rhythm: [1, 1, 2], pattern: ['ii', 'V', 'I'] },
  ],
  build: [
    { label: 'rise', rhythm: [1, 1, 1, 1], pattern: ['I', 'V', 'IV', 'V'] },
    { label: 'dominant-pedal', rhythm: [2, 2], pattern: ['V', 'V'] },
    { label: 'accelerate', rhythm: [2, 1, 0.5, 0.5], pattern: ['I', 'V', 'IV', 'V'] },
  ],
  break: [
    { label: 'suspend', rhythm: [4], pattern: ['I'] },
    { label: 'hollow', rhythm: [2, 2], pattern: ['I', 'v'] },
  ],
  preChorus: [
    { label: 'lift', rhythm: [1, 1, 1, 1], pattern: ['IV', 'V', 'vi', 'V'] },
    { label: 'climb', rhythm: [2, 2], pattern: ['ii', 'V'] },
    { label: 'urgency', rhythm: [0.5, 0.5, 1, 1, 1], pattern: ['IV', 'iv', 'I', 'V', 'V'] },
  ],
  drop: [
    { label: 'impact', rhythm: [2, 2], pattern: ['I', 'IV'] },
    { label: 'release', rhythm: [1, 1, 1, 1], pattern: ['I', 'V', 'vi', 'IV'] },
    { label: 'groove', rhythm: [1, 1, 2], pattern: ['I', 'vi', 'IV'] },
  ],
  interlude: [
    { label: 'respite', rhythm: [2, 2], pattern: ['vi', 'IV'] },
    { label: 'dream', rhythm: [4], pattern: ['I'] },
  ],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function noteName(rootPc: number): string {
  return SEMITONE_TO_NOTE[rootPc] ?? 'C';
}

function clamp(v: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, v));
}

function scaleIntervals(tonic: number, isMinor: boolean): number[] {
  return (isMinor ? MINOR_SCALE : MAJOR_SCALE).map((i) => (tonic + i) % 12);
}

function scaleDegreeOfPc(pc: number, scalePc: number[]): number {
  const idx = scalePc.indexOf(pc);
  return idx >= 0 ? idx + 1 : 0;
}

function romanToDegree(roman: string): number {
  const map: Record<string, number> = {
    'i': 1, 'I': 1, 'ii': 2, 'II': 2, 'ii°': 2,
    'iii': 3, 'III': 3, 'iv': 4, 'IV': 4,
    'v': 5, 'V': 5, 'vi': 6, 'VI': 6,
    'vii°': 7, 'VII': 7, 'bIII': 3, 'bVI': 6, 'bVII': 7,
  };
  const normalized = roman
    .replace('♭', 'b')
    .replace('♯', '#');
  return map[normalized] ?? 1;
}

function chordQualityFromRoman(roman: string): string {
  const upper = roman.toUpperCase();
  const hasFlat = roman.includes('b') || roman.includes('♭');
  const hasSharp = roman.includes('#') || roman.includes('♯');
  const base = roman.replace(/[b♭#♯]/g, '');
  const isUpper = base === base.toUpperCase();
  if (roman.includes('°')) return 'dim';
  if (isUpper) return hasFlat || hasSharp ? 'maj' : 'maj';
  return 'm';
}

// ---------------------------------------------------------------------------
// Chord parsing
// ---------------------------------------------------------------------------

export function parseChordSymbol(symbol: string): { rootPc: number; quality: string; bassPc: number | null; intervals: number[] } {
  const trimmed = symbol.trim();
  const slashMatch = trimmed.match(/\/([A-G](?:#|b)?)$/);
  const chordPart = slashMatch ? trimmed.slice(0, slashMatch.index).trim() : trimmed;
  const bassToken = slashMatch?.[1] ?? null;

  const rootMatch = chordPart.match(/^([A-G](?:#|b)?)(.*)$/i);
  const rootName = rootMatch?.[1] ?? 'C';
  const qualityStr = (rootMatch?.[2] ?? '').toLowerCase().trim();

  const rootPc = NOTE_TO_SEMITONE[rootName] ?? 0;
  const quality = qualityStr || 'maj';

  const intervals = CHORD_QUALITIES[quality] ?? CHORD_QUALITIES['maj']!;
  const bassPc = bassToken ? (NOTE_TO_SEMITONE[bassToken] ?? null) : null;

  return { rootPc, quality, bassPc, intervals };
}

export function chordPitchClasses(symbol: string): number[] {
  const { rootPc, intervals, bassPc } = parseChordSymbol(symbol);
  const pcs = [...new Set(intervals.map((i) => (rootPc + i) % 12))];
  if (bassPc !== null && !pcs.includes(bassPc % 12)) {
    pcs.push(bassPc % 12);
  }
  return pcs.sort((a, b) => a - b);
}

export function chordRoot(symbol: string): number {
  return parseChordSymbol(symbol).rootPc;
}

export function chordBass(symbol: string): number {
  const { bassPc, rootPc } = parseChordSymbol(symbol);
  return bassPc ?? rootPc;
}

export function romanToChordSymbol(
  roman: string,
  tonic: number,
  isMinor: boolean,
  extensions: 'none' | 'sevenths' | 'extended' | 'alterations' = 'none'
): string {
  const degree = romanToDegree(roman);
  const scalePc = scaleIntervals(tonic, isMinor);
  const isBorrowed = roman.startsWith('b') || roman.startsWith('♭');
  const quality = chordQualityFromRoman(roman);
  const isDim = roman.includes('°');

  let rootPc: number;
  if (isBorrowed) {
    const cleanRoman = roman.replace(/[b♭]/g, '');
    const cleanDegree = romanToDegree(cleanRoman);
    const naturalPc = scalePc[(cleanDegree - 1 + 7) % 7]!;
    rootPc = (naturalPc - 1 + 12) % 12;
  } else {
    rootPc = scalePc[(degree - 1 + 7) % 7]!;
  }

  const rootName = noteName(rootPc);

  if (isDim) {
    return `${rootName}dim7`;
  }

  const isMinorQuality = quality === 'm' || quality === 'min';

  if (extensions === 'none' || extensions === 'sevenths') {
    if (isMinorQuality && degree === 5) {
      return `${rootName}m`; // v chord in minor
    }
    if (isMinorQuality) {
      return extensions === 'sevenths' ? `${rootName}m7` : `${rootName}m`;
    }
    if (degree === 5 || degree === 7) {
      return extensions === 'sevenths' ? `${rootName}7` : `${rootName}`;
    }
    return extensions === 'sevenths' ? `${rootName}maj7` : `${rootName}`;
  }

  if (extensions === 'extended') {
    if (isMinorQuality) return `${rootName}m9`;
    if (degree === 5) return `${rootName}13`;
    return `${rootName}maj9`;
  }

  // alterations
  if (isMinorQuality) return `${rootName}m9`;
  if (degree === 5) return `${rootName}7#9`;
  return `${rootName}maj7#11`;
}

// ---------------------------------------------------------------------------
// Voice leading
// ---------------------------------------------------------------------------

export function voiceLeadBetween(
  prevChord: string,
  nextChord: string,
  key: { tonic: number; isMinor: boolean },
  smoothness: number,
  seed: string
): VoiceLeadingResult {
  const prevPcs = chordPitchClasses(prevChord);
  const nextPcs = chordPitchClasses(nextChord);
  const scalePc = scaleIntervals(key.tonic, key.isMinor);

  // Resolve each pitch class of prev chord to nearest in next chord
  const voices: VoiceLeadingNote[] = [];
  const movement: number[] = [];

  for (const prevPc of prevPcs) {
    const resolved = resolvePitchClass(prevPc, nextPcs, scalePc, smoothness, `${seed}:vl:${prevPc}`);
    const isCt = nextPcs.includes(resolved);
    const isApp = nextPcs.includes((resolved - 1 + 12) % 12) || nextPcs.includes((resolved + 1) % 12);
    const isPass = !isCt && !isApp;

    voices.push({
      midi: resolved + 60,
      isChordTone: isCt,
      isApproach: isApp,
      isPassing: isPass,
      tension: isCt ? 0 : isApp ? 0.3 : 0.6,
    });
    movement.push(calculateMovement(prevPc, resolved));
  }

  const avgMovement = movement.length > 0
    ? movement.reduce((a, b) => a + b, 0) / movement.length
    : 0;

  return { voices, movement, averageMovement: avgMovement };
}

function resolvePitchClass(
  prevPc: number,
  targetPcs: number[],
  scalePc: number[],
  smoothness: number,
  seed: string
): number {
  if (targetPcs.length === 0) return prevPc;

  // If prev is already a chord tone, prefer staying
  if (targetPcs.includes(prevPc)) return prevPc;

  // Find nearest chord tone
  const candidates = targetPcs.map((tp) => {
    const up = ((tp - prevPc + 12) % 12);
    const down = ((prevPc - tp + 12) % 12);
    return { pc: tp, dist: Math.min(up, down) };
  });
  candidates.sort((a, b) => a.dist - b.dist);

  // Smoothness weight: high smoothness prefers stepwise movement
  const roll = deterministicUnit(`${seed}`);
  if (smoothness > 0.6 && roll > 0.3) {
    // Try to resolve by step
    const stepUp = (prevPc + 1) % 12;
    const stepDown = (prevPc - 1 + 12) % 12;
    if (targetPcs.includes(stepUp)) return stepUp;
    if (targetPcs.includes(stepDown)) return stepDown;
  }

  // Pick from candidates weighted by distance
  const best = candidates[0]!;
  if (candidates.length > 1 && deterministicUnit(`${seed}:tiebreak`) > 0.6) {
    return candidates[1]!.pc;
  }
  return best.pc;
}

function calculateMovement(pc1: number, pc2: number): number {
  const up = ((pc2 - pc1 + 12) % 12);
  const down = ((pc1 - pc2 + 12) % 12);
  return Math.min(up, down);
}

export function voiceLead(
  prevChordSymbols: string[],
  nextChordSymbols: string[],
  key: { tonic: number; isMinor: boolean },
  smoothness: number,
  seed: string
): VoiceLeadingResult[] {
  if (prevChordSymbols.length !== nextChordSymbols.length) {
    return [];
  }

  const results: VoiceLeadingResult[] = [];
  for (let i = 0; i < prevChordSymbols.length; i++) {
    results.push(
      voiceLeadBetween(prevChordSymbols[i]!, nextChordSymbols[i]!, key, smoothness, `${seed}:${i}`)
    );
  }
  return results;
}

// ---------------------------------------------------------------------------
// Chord progression banking
// ---------------------------------------------------------------------------

export function buildSectionChordBank(
  genreDNA: GenreDNA,
  key: { tonic: string; isMinor: boolean },
  section: ExtendedSection,
  numBars: number,
  seed: string
): ChordBankEntry[] {
  const tonicPc = NOTE_TO_SEMITONE[key.tonic] ?? 0;
  const tonicName = noteName(tonicPc);
  const isMin = key.isMinor;

  const patterns = SECTION_CHORD_PATTERNS[section] ?? SECTION_CHORD_PATTERNS.verse!;
  const entry = SECTION_ENTRY_EXIT_CHORD_MAP[section];

  const entries: ChordBankEntry[] = patterns.map((pattern, idx) => {
    const chords = pattern.pattern.map((roman) =>
      romanToChordSymbol(roman, tonicPc, isMin, genreDNA.harmonic.chordExtensionsPreference)
    );

    // Resolve specific scale-degree patterns to actual chord names
    const resolvedChords = chords.map((c, ci) => {
      // If romanToChordSymbol already gave us a real name, use it
      if (c.includes('maj') || c.includes('m') || c.includes('dim') || c.includes('aug') || c.includes('7') || c.includes('sus')) {
        return c;
      }
      // Otherwise interpret the roman numeral directly
      return romanToChordSymbol(pattern.pattern[ci] ?? 'I', tonicPc, isMin, genreDNA.harmonic.chordExtensionsPreference);
    });

    // Calculate tension arc based on section and pattern
    const baseTension = SECTION_TENSION_BASE[section]?.tension ?? 0.3;
    const numChordsInProg = pattern.rhythm.length;
    const tensionArc = pattern.rhythm.map((_, bi) => {
      const pos = bi / Math.max(1, numChordsInProg - 1);
      const tensionRise = pos * 0.3;
      return clamp(baseTension + tensionRise + deterministicUnit(`${seed}:tension:${idx}:${bi}`) * 0.1);
    });

    const energyMult = 0.7 + deterministicUnit(`${seed}:energy:${idx}`) * 0.3;

    return {
      progression: resolvedChords,
      tensionArc,
      energyMultiplier: energyMult,
      harmonicRhythm: pattern.rhythm,
      label: pattern.label,
    };
  });

  // Sort by how well they fit the entry/exit requirements
  return entries.sort((a, b) => {
    // Prefer progressions that start/end on the right function
    const aEntry = entry ? chordMatchesFunction(a.progression[0] ?? 'C', entry.entry, tonicPc, isMin) : true;
    const bEntry = entry ? chordMatchesFunction(b.progression[0] ?? 'C', entry.entry, tonicPc, isMin) : true;
    const aExit = entry ? chordMatchesFunction(a.progression[a.progression.length - 1] ?? 'C', entry.exit, tonicPc, isMin) : true;
    const bExit = entry ? chordMatchesFunction(b.progression[b.progression.length - 1] ?? 'C', entry.exit, tonicPc, isMin) : true;
    const aScore = (aEntry ? 1 : 0) + (aExit ? 1 : 0);
    const bScore = (bEntry ? 1 : 0) + (bExit ? 1 : 0);
    return bScore - aScore || deterministicUnit(`${seed}:tie:${a.label}`) > 0.5 ? 1 : -1;
  });
}

function chordMatchesFunction(chord: string, func: string, tonicPc: number, isMinor: boolean): boolean {
  const rootPc = chordRoot(chord);
  const scalePc = scaleIntervals(tonicPc, isMinor);

  if (func === 'tonic') return rootPc === scalePc[0]! || rootPc === scalePc[5]!; // I or vi
  if (func === 'dominant') return rootPc === scalePc[4]!; // V
  if (func === 'subdominant') return rootPc === scalePc[3]! || rootPc === scalePc[1]!; // IV or ii

  return true;
}

export function selectSectionProgression(
  bank: ChordBankEntry[],
  energyTarget: number,
  tensionTarget: number,
  seed: string
): ChordBankEntry {
  if (bank.length === 0) {
    return { progression: ['C', 'F', 'G', 'C'], tensionArc: [0.3, 0.4, 0.5, 0.4], energyMultiplier: 1, harmonicRhythm: [1, 1, 1, 1], label: 'fallback' };
  }

  const scored = bank.map((entry, idx) => {
    const avgTension = entry.tensionArc.reduce((a, b) => a + b, 0) / Math.max(1, entry.tensionArc.length);
    const tensionFit = 1 - Math.abs(avgTension - tensionTarget);
    const energyFit = 1 - Math.abs(entry.energyMultiplier - energyTarget);
    const score = tensionFit * 0.5 + energyFit * 0.3 + deterministicUnit(`${seed}:score:${idx}`) * 0.2;
    return { entry, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]!.entry;
}

// ---------------------------------------------------------------------------
// Secondary dominants
// ---------------------------------------------------------------------------

export function applySecondaryDominants(
  progression: string[],
  key: { tonic: string; isMinor: boolean },
  probability: number,
  seed: string
): string[] {
  const tonicPc = NOTE_TO_SEMITONE[key.tonic] ?? 0;
  const isMin = key.isMinor;
  const scalePc = scaleIntervals(tonicPc, isMin);

  const result = [...progression];

  for (let i = 0; i < result.length; i++) {
    const current = result[i]!;
    const next = result[i + 1];
    if (!next) continue;

    const roll = deterministicUnit(`${seed}:secDom:${i}`);
    if (roll > probability) continue;

    const nextRoot = chordRoot(next);
    const nextQuality = parseChordSymbol(next).quality;
    const targetIsMinor = nextQuality.startsWith('m') || nextQuality === 'dim';

    // Build secondary dominant: V/nextChord
    const fifthUp = (nextRoot + 7) % 12;
    const fifthName = noteName(fifthUp);

    // Determine dominant quality based on target
    let dominantChord: string;
    if (targetIsMinor) {
      dominantChord = `${fifthName}7`; // V7 of target (harmonic minor)
    } else if (nextQuality === 'dim' || nextQuality === 'dim7') {
      dominantChord = `${fifthName}dim7`;
    } else {
      dominantChord = deterministicUnit(`${seed}:domType:${i}`) > 0.5 ? `${fifthName}7` : `${fifthName}7#9`;
    }

    result[i] = dominantChord;
  }

  return result;
}

// ---------------------------------------------------------------------------
// Borrowed chords (modal interchange)
// ---------------------------------------------------------------------------

export function applyBorrowedChords(
  progression: string[],
  key: { tonic: string; isMinor: boolean },
  probability: number,
  seed: string
): string[] {
  if (probability <= 0) return progression;

  const tonicPc = NOTE_TO_SEMITONE[key.tonic] ?? 0;
  const isMin = key.isMinor;
  const scalePc = scaleIntervals(tonicPc, isMin);
  const result = [...progression];

  const substitutions = BORROWED_SUBSTITUTIONS[isMin ? 'minor' : 'major'] ?? [];

  for (let i = 0; i < result.length; i++) {
    const current = result[i]!;
    const roll = deterministicUnit(`${seed}:borrowed:${i}`);
    if (roll > probability) continue;

    // Don't borrow the first or last chord (structural)
    if (i === 0 || i === result.length - 1) continue;

    const currentRoot = chordRoot(current);
    const currentDegree = scaleDegreeOfPc(currentRoot, scalePc);

    // Find a matching substitution
    for (const sub of substitutions) {
      const subRoman = sub.from;
      const mappedDegree = romanToDegree(subRoman);
      if (mappedDegree === currentDegree) {
        const borrowedChord = romanToChordSymbol(
          sub.to,
          tonicPc,
          isMin,
          'sevenths'
        );
        if (borrowedChord) {
          result[i] = borrowedChord;
        }
        break;
      }
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Harmonic rhythm
// ---------------------------------------------------------------------------

export function buildHarmonicRhythmPlan(
  genreDNA: GenreDNA,
  section: ExtendedSection,
  numBars: number,
  bpm: number,
  seed: string
): HarmonicRhythmPlan {
  const genreRhythmOptions = genreDNA.harmonic.chordHoldBars;
  const preferredOption = Math.floor(deterministicUnit(`${seed}:h rhythm:${section}`) * genreRhythmOptions.length);
  const chordHoldBars = genreRhythmOptions[preferredOption] ?? [2, 2];

  // Scale to fit numBars
  const totalHold = chordHoldBars.reduce((a, b) => a + b, 0);
  const repeats = Math.max(1, Math.floor(numBars / totalHold));
  let adjusted: number[] = [];
  for (let r = 0; r < repeats; r++) {
    adjusted = adjusted.concat(chordHoldBars);
  }

  // Trim to fit numBars
  let sum = 0;
  const trimmed: number[] = [];
  for (const dur of adjusted) {
    if (sum + dur <= numBars) {
      trimmed.push(dur);
      sum += dur;
    } else {
      const remaining = numBars - sum;
      if (remaining > 0) {
        trimmed.push(remaining);
      }
      break;
    }
  }

  if (trimmed.length === 0) {
    trimmed.push(numBars);
  }

  const rhythmLabels = ['slow', 'moderate', 'fast', 'mixed'];
  const rhythmIdx = preferredOption % rhythmLabels.length;

  return {
    chordHoldBars: trimmed,
    sectionDurationBars: numBars,
    numChords: trimmed.length,
    rhythmLabel: rhythmLabels[rhythmIdx]!,
  };
}

// ---------------------------------------------------------------------------
// Tension/release computation
// ---------------------------------------------------------------------------

export function computeSectionTensionArc(
  section: ExtendedSection,
  numBars: number,
  progression: string[],
  tensionTarget: number,
  seed: string
): TensionArcPoint[] {
  const base = SECTION_TENSION_BASE[section] ?? { tension: 0.3, release: 0.3 };
  const points: TensionArcPoint[] = [];

  for (let bar = 0; bar < numBars; bar++) {
    const phase = bar / Math.max(1, numBars - 1);
    const chordIdx = Math.min(
      Math.floor((bar / Math.max(1, numBars)) * progression.length),
      progression.length - 1
    );
    const chord = progression[chordIdx] ?? 'C';
    const isDom = chord.endsWith('7') && !chord.includes('maj7') && !chord.includes('m7');

    // Tension builds based on section type
    let tension: number;
    if (section === 'build' || section === 'preChorus') {
      tension = base.tension + phase * 0.4;
    } else if (section === 'bridge') {
      tension = base.tension + phase * 0.25;
    } else if (section === 'chorus' || section === 'drop') {
      tension = base.tension + (1 - phase) * 0.2; // release tension
    } else if (section === 'verse') {
      tension = base.tension + phase * 0.15;
    } else {
      tension = base.tension + phase * 0.1;
    }

    // Dominant chords increase tension
    if (isDom) {
      tension += 0.15;
    }

    // Modulation randomness
    tension += deterministicUnit(`${seed}:tension:${bar}`) * 0.08;
    tension = clamp(tension);

    const release = clamp(1 - tension);
    points.push({ bar, tension, release, dominant: isDom });
  }

  return points;
}

// ---------------------------------------------------------------------------
// Chord voicing
// ---------------------------------------------------------------------------

export function computeChordVoicing(
  chordSymbol: string,
  key: { tonic: string; isMinor: boolean },
  voicingDensity: 'sparse' | 'medium' | 'dense',
  seed: string
): ChordVoicing {
  const { rootPc, intervals, bassPc } = parseChordSymbol(chordSymbol);
  const tonicPc = NOTE_TO_SEMITONE[key.tonic] ?? 0;
  const scalePc = scaleIntervals(tonicPc, key.isMinor);

  const pcs = [...new Set(intervals.map((i) => (rootPc + i) % 12))].sort((a, b) => a - b);
  const bass = bassPc ?? rootPc;

  // Determine extensions (non-chord scale tones that add color)
  const triadPcs = [rootPc, (rootPc + 4) % 12, (rootPc + 7) % 12];
  const extensions = pcs.filter((pc) => !triadPcs.includes(pc));

  // Tension notes: extensions that aren't in the scale
  const tensionNotes = extensions.filter((pc) => !scalePc.includes(pc));

  return {
    pitchClasses: pcs,
    root: rootPc,
    bass,
    extensions,
    tensionNotes,
  };
}

export function voicingMidiNotes(
  voicing: ChordVoicing,
  lowOctave: number,
  highOctave: number,
  seed: string
): number[] {
  const notes: number[] = [];
  const usedPcs = new Set<number>();

  // Bass note in low octave
  notes.push(12 * (lowOctave + 1) + voicing.bass);
  usedPcs.add(voicing.bass);

  // Spread remaining tones across the range
  for (const pc of voicing.pitchClasses) {
    if (usedPcs.has(pc)) continue;
    if (pc === voicing.bass) continue;

    // Place in available octave range
    let placed = false;
    for (let oct = lowOctave + 1; oct <= highOctave; oct++) {
      const midi = 12 * (oct + 1) + pc;
      if (midi >= 12 * (lowOctave + 1) && midi <= 12 * (highOctave + 1)) {
        notes.push(midi);
        usedPcs.add(pc);
        placed = true;
        break;
      }
    }
    if (!placed) {
      notes.push(12 * (lowOctave + 2) + pc);
      usedPcs.add(pc);
    }
  }

  return notes.sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// Main factory: build a complete section harmonic plan
// ---------------------------------------------------------------------------

export function buildSectionHarmonicPlan(
  genreDNA: GenreDNA,
  key: { tonic: string; isMinor: boolean },
  section: ExtendedSection,
  numBars: number,
  energyTarget: number,
  tensionTarget: number,
  seed: string
): SectionHarmonicPlan {
  // 1. Build chord bank for this section
  const bank = buildSectionChordBank(genreDNA, key, section, numBars, `${seed}:bank`);

  // 2. Select best progression
  const selected = selectSectionProgression(bank, energyTarget, tensionTarget, `${seed}:select`);

  // 3. Apply secondary dominants
  let progression = selected.progression;
  if (genreDNA.harmonic.useSecondaryDominants && numBars >= 4) {
    progression = applySecondaryDominants(
      progression,
      key,
      genreDNA.harmonic.useSecondaryDominants ? 0.35 : 0,
      `${seed}:secDom`
    );
  }

  // 4. Apply borrowed chords
  if (genreDNA.harmonic.useBorrowedChords && numBars >= 4) {
    progression = applyBorrowedChords(
      progression,
      key,
      genreDNA.harmonic.useBorrowedChords ? 0.3 : 0,
      `${seed}:borrowed`
    );
  }

  // 5. Build harmonic rhythm
  const harmonicRhythm = buildHarmonicRhythmPlan(genreDNA, section, numBars, 120, `${seed}:rhythm`);

  // 6. Compute voicings for each chord
  const voicings = progression.map((chord) =>
    computeChordVoicing(chord, key, genreDNA.harmonic.voicingDensity, `${seed}:voicing`)
  );

  // 7. Compute tension arc
  const tensionArc = computeSectionTensionArc(section, numBars, progression, tensionTarget, `${seed}:tension`);

  // 8. Entry and exit chords
  const entryExit = SECTION_ENTRY_EXIT_CHORD_MAP[section];

  return {
    progression,
    voicings,
    harmonicRhythm,
    tensionArc,
    entryChord: progression[0],
    exitChord: progression[progression.length - 1],
  };
}

// ---------------------------------------------------------------------------
// Full song harmonic plan
// ---------------------------------------------------------------------------

export interface FullSongHarmonicPlan {
  sections: Map<ExtendedSection, SectionHarmonicPlan>;
  globalKey: { tonic: string; isMinor: boolean };
  modulations: Array<{ bar: number; fromKey: string; toKey: string }>;
  overallTensionArc: TensionArcPoint[];
}

export function buildFullSongHarmonicPlan(
  genreDNA: GenreDNA,
  key: { tonic: string; isMinor: boolean },
  sectionPlan: Array<{ section: ExtendedSection; barStart: number; barLength: number; energy: number; tension: number }>,
  seed: string
): FullSongHarmonicPlan {
  const sections = new Map<ExtendedSection, SectionHarmonicPlan>();

  for (const sp of sectionPlan) {
    const plan = buildSectionHarmonicPlan(
      genreDNA,
      key,
      sp.section,
      sp.barLength,
      sp.energy,
      sp.tension,
      `${seed}:${sp.section}:${sp.barStart}`
    );
    sections.set(sp.section, plan);
  }

  // Compute overall tension arc across all sections
  const overallTensionArc: TensionArcPoint[] = [];
  let globalBar = 0;
  for (const sp of sectionPlan) {
    const plan = sections.get(sp.section);
    if (!plan) continue;
    for (const point of plan.tensionArc) {
      const { bar, ...rest } = point;
      overallTensionArc.push({
        bar: globalBar + bar,
        ...rest,
      });
    }
    globalBar += sp.barLength;
  }

  return {
    sections,
    globalKey: key,
    modulations: [],
    overallTensionArc,
  };
}

// ---------------------------------------------------------------------------
// Utility: check if a MIDI note is a chord tone
// ---------------------------------------------------------------------------

export function isChordTone(midi: number, chordSymbol: string): boolean {
  const pcs = chordPitchClasses(chordSymbol);
  return pcs.includes(pitchClass(midi));
}

export function nearestChordTone(midi: number, chordSymbol: string): number {
  const pcs = chordPitchClasses(chordSymbol);
  const pc = pitchClass(midi);

  if (pcs.includes(pc)) return midi;

  const candidates = pcs.map((cp) => {
    const up = ((cp - pc + 12) % 12);
    const down = ((pc - cp + 12) % 12);
    const dist = Math.min(up, down);
    return { midi: midi - (pc - cp), dist };
  });

  candidates.sort((a, b) => a.dist - b.dist);
  return candidates[0]!.midi;
}

// ---------------------------------------------------------------------------
// Scale/chord helpers for melody generation
// ---------------------------------------------------------------------------

export function chordToneMidiNotes(
  chordSymbol: string,
  octave: number
): number[] {
  const pcs = chordPitchClasses(chordSymbol);
  return [...new Set(pcs.map((pc) => 12 * (octave + 1) + pc))].sort((a, b) => a - b);
}

export function scaleMidiNotes(
  key: { tonic: string; isMinor: boolean },
  lowOctave: number,
  highOctave: number
): number[] {
  const tonicPc = NOTE_TO_SEMITONE[key.tonic] ?? 0;
  const scalePc = scaleIntervals(tonicPc, key.isMinor);
  const notes: number[] = [];
  for (let oct = lowOctave; oct <= highOctave; oct++) {
    for (const pc of scalePc) {
      notes.push(12 * (oct + 1) + pc);
    }
  }
  return notes;
}
