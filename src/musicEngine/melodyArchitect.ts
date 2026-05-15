import type { GenreDNA } from './genreDNA';
import { deterministicUnit } from './grooveHumanizer';
import { chordPitchClasses, chordRoot, chordToneMidiNotes } from './harmonicArchitect';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ContourShape = 'ascending' | 'descending' | 'arch' | 'wave' | 'jagged';
export type OrnamentationLevel = 'none' | 'light' | 'moderate' | 'heavy';
export type MotifVariation = 'repeat' | 'sequence' | 'inversion' | 'retrograde' | 'fragmentation' | 'augmentation' | 'diminution';

export interface MotifPattern {
  intervals: number[];
  rhythm: number[];
  contour: ContourShape;
  baseOctave: number;
}

export interface MelodyNote {
  midi: number;
  startBeat: number;
  duration: number;
  velocity: number;
  isChordTone: boolean;
  isPassingTone: boolean;
  phraseIndex: number;
}

export interface MelodyPhrase {
  notes: MelodyNote[];
  contour: ContourShape;
  startBeat: number;
  endBeat: number;
  isCall: boolean;
  isResponse: boolean;
}

export interface SectionMelodyPlan {
  section: string;
  phrases: MelodyPhrase[];
  motif: MotifPattern;
  totalBeats: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SCALE_INTERVALS_MAJOR = [0, 2, 4, 5, 7, 9, 11];
const SCALE_INTERVALS_MINOR = [0, 2, 3, 5, 7, 8, 10];

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const CONTOUR_BIAS: Record<ContourShape, number[]> = {
  ascending: [0.1, 0.2, 0.35, 0.55, 0.8],
  descending: [0.8, 0.55, 0.35, 0.2, 0.1],
  arch: [0.1, 0.3, 0.7, 0.4, 0.2],
  wave: [0.2, 0.6, 0.2, 0.6, 0.2],
  jagged: [0.5, 0.1, 0.8, 0.2, 0.6],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function clamp(v: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, v));
}

function scalePitchClasses(tonic: number, isMinor: boolean): number[] {
  return (isMinor ? SCALE_INTERVALS_MINOR : SCALE_INTERVALS_MAJOR).map((i) => (tonic + i) % 12);
}

function noteInScale(midi: number, scalePc: number[]): boolean {
  return scalePc.includes(pitchClass(midi));
}

// ---------------------------------------------------------------------------
// Motif generation
// ---------------------------------------------------------------------------

export function generateMotif(
  key: { tonic: string; isMinor: boolean },
  genreDNA: GenreDNA,
  section: string,
  seed: string
): MotifPattern {
  const tonicPc = NOTE_TO_SEMITONE[key.tonic] ?? 0;
  const isMin = key.isMinor;
  const melodyDNA = genreDNA.melody;

  const phraseLength = melodyDNA.phraseLengthBars;
  const contour = melodyDNA.contourPreference;
  const baseOctave = section === 'chorus' || section === 'drop' ? 5 : section === 'bridge' ? 4 : 4;

  // Generate motif intervals based on scale
  const scalePc = scalePitchClasses(tonicPc, isMin);
  const numNotes = 4 + Math.floor(deterministicUnit(`${seed}:motifLen`) * 4);

  const intervals: number[] = [];
  let currentPc = scalePc[deterministicUnit(`${seed}:startNote`) < 0.5 ? 0 : 2]!;

  for (let i = 0; i < numNotes; i++) {
    intervals.push(currentPc);

    // Step to next note based on interval preference
    const bias = deterministicUnit(`${seed}:step:${i}`);
    if (melodyDNA.intervalPreference === 'stepwise' || bias < 0.6) {
      const step = deterministicUnit(`${seed}:dir:${i}`) < 0.5 ? 1 : -1;
      const nextIdx = (scalePc.indexOf(currentPc) + step + 7) % 7;
      currentPc = scalePc[nextIdx] ?? currentPc;
    } else if (melodyDNA.intervalPreference === 'leaping') {
      const leap = Math.floor(deterministicUnit(`${seed}:leap:${i}`) * 3 + 2) * (deterministicUnit(`${seed}:leapDir:${i}`) < 0.5 ? 1 : -1);
      const nextIdx = (scalePc.indexOf(currentPc) + leap + 7) % 7;
      currentPc = scalePc[nextIdx] ?? currentPc;
    } else {
      // Mixed
      const step = deterministicUnit(`${seed}:mixed:${i}`) < 0.7
        ? (deterministicUnit(`${seed}:mixedDir:${i}`) < 0.5 ? 1 : -1)
        : Math.floor(deterministicUnit(`${seed}:mixedLeap:${i}`) * 2 + 2) * (deterministicUnit(`${seed}:mixedLeapDir:${i}`) < 0.5 ? 1 : -1);
      const nextIdx = (scalePc.indexOf(currentPc) + step + 7) % 7;
      currentPc = scalePc[nextIdx] ?? currentPc;
    }
  }

  // Generate rhythm pattern
  const rhythm: number[] = [];
  let beat = 0;
  const beatsPerBar = 4;
  const totalBeats = phraseLength * beatsPerBar;

  while (beat < totalBeats) {
    const beatSeed = deterministicUnit(`${seed}:rhythm:${beat}`);
    let dur: number;
    if (beatSeed < 0.5) dur = 0.5;
    else if (beatSeed < 0.75) dur = 1;
    else if (beatSeed < 0.9) dur = 2;
    else dur = 0.25;

    dur = Math.min(dur, totalBeats - beat);
    if (dur > 0) rhythm.push(dur);
    beat += dur;
  }

  return {
    intervals,
    rhythm,
    contour,
    baseOctave,
  };
}

// ---------------------------------------------------------------------------
// Phrase generation
// ---------------------------------------------------------------------------

export function generatePhrase(
  key: { tonic: string; isMinor: boolean },
  chordSymbols: string[],
  chordBarMap: Array<{ chord: string; startBar: number; durationBars: number }>,
  motif: MotifPattern,
  section: string,
  barStart: number,
  barLength: number,
  phraseIndex: number,
  isCall: boolean,
  energy: number,
  seed: string
): MelodyPhrase {
  const tonicPc = NOTE_TO_SEMITONE[key.tonic] ?? 0;
  const scalePc = scalePitchClasses(tonicPc, key.isMinor);
  const melodyDNA = {} as GenreDNA['melody']; // Will be passed differently in practice
  const notes: MelodyNote[] = [];
  const beatsPerBar = 4;
  const startBeat = barStart * beatsPerBar;
  const totalBeats = barLength * beatsPerBar;

  // Get contour bias for this bar position
  const contourWeights = CONTOUR_BIAS[motif.contour] ?? CONTOUR_BIAS.arch!;
  const barOffset = barStart % barLength;

  // Generate notes
  let beat = 0;
  let motifIdx = 0;

  while (beat < totalBeats) {
    const chord = getChordAtBeat(chordSymbols, chordBarMap, barStart, beat / beatsPerBar);
    const chordPcs = chord ? chordPitchClasses(chord) : scalePc;

    // Determine pitch from motif interval
    const intervalIdx = motifIdx % Math.max(1, motif.intervals.length);
    const targetPc = motif.intervals[intervalIdx] ?? scalePc[0]!;

    // Resolve to nearest chord tone or scale note
    let midi: number;
    if (chordPcs.includes(targetPc)) {
      // Motif note is already a chord tone — use directly
      midi = 12 * (motif.baseOctave + 1) + targetPc;
    } else {
      // Find nearest chord tone
      const nearest = nearestPc(targetPc, chordPcs);
      midi = 12 * (motif.baseOctave + 1) + nearest;
    }

    // Apply contour modulation
    const contourPhase = (barOffset + beat / beatsPerBar) / Math.max(1, barLength);
    const contourIdx = Math.min(Math.floor(contourPhase * contourWeights.length), contourWeights.length - 1);
    const contourShift = (contourWeights[contourIdx] ?? 0.5) - 0.5;
    midi += Math.round(contourShift * 12);

    // Syncopation: shift note slightly off grid
    const syncopationShift = (deterministicUnit(`${seed}:sync:${phraseIndex}:${beat}`) - 0.5) * 0.15;

    // Duration from motif rhythm
    const rhythmIdx = motifIdx % Math.max(1, motif.rhythm.length);
    let duration = motif.rhythm[rhythmIdx] ?? 0.5;
    duration = Math.min(duration, (totalBeats - beat) / beatsPerBar);

    // Velocity based on energy and position
    const velocityBase = 60 + energy * 40;
    const velocity = Math.round(
      velocityBase + deterministicUnit(`${seed}:vel:${phraseIndex}:${beat}`) * 30
    );

    notes.push({
      midi: Math.round(midi),
      startBeat: startBeat + beat,
      duration,
      velocity: clamp(velocity, 30, 127),
      isChordTone: chordPcs.includes(pitchClass(midi)),
      isPassingTone: !chordPcs.includes(pitchClass(midi)),
      phraseIndex,
    });

    beat += duration * beatsPerBar;
    motifIdx++;
  }

  return {
    notes,
    contour: motif.contour,
    startBeat,
    endBeat: startBeat + totalBeats,
    isCall,
    isResponse: !isCall,
  };
}

function getChordAtBeat(
  chordSymbols: string[],
  chordBarMap: Array<{ chord: string; startBar: number; durationBars: number }>,
  sectionBarStart: number,
  globalBar: number
): string | null {
  if (chordBarMap.length === 0 && chordSymbols.length > 0) {
    const idx = Math.floor(globalBar) % chordSymbols.length;
    return chordSymbols[idx] ?? null;
  }
  for (const entry of chordBarMap) {
    const endBar = entry.startBar + entry.durationBars;
    if (globalBar >= entry.startBar && globalBar < endBar) {
      return entry.chord;
    }
  }
  return chordSymbols[0] ?? null;
}

function nearestPc(target: number, pool: number[]): number {
  if (pool.length === 0) return target;
  let best = pool[0]!;
  let bestDist = 12;
  for (const pc of pool) {
    const dist = Math.min((pc - target + 12) % 12, (target - pc + 12) % 12);
    if (dist < bestDist) {
      bestDist = dist;
      best = pc;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Motif variation engine
// ---------------------------------------------------------------------------

export function varyMotif(motif: MotifPattern, variation: MotifVariation, seed: string): MotifPattern {
  switch (variation) {
    case 'repeat':
      return { ...motif };

    case 'sequence': {
      const shift = Math.floor(deterministicUnit(`${seed}:seqShift`) * 5 + 2);
      return {
        ...motif,
        intervals: motif.intervals.map((i) => (i + shift) % 12),
      };
    }

    case 'inversion': {
      const base = motif.intervals[0] ?? 60;
      return {
        ...motif,
        intervals: motif.intervals.map((i) => (base - (i - base) + 12) % 12),
      };
    }

    case 'retrograde': {
      return {
        ...motif,
        intervals: [...motif.intervals].reverse(),
        rhythm: [...motif.rhythm].reverse(),
      };
    }

    case 'fragmentation': {
      const half = Math.max(1, Math.floor(motif.intervals.length / 2));
      return {
        ...motif,
        intervals: motif.intervals.slice(0, half),
        rhythm: motif.rhythm.slice(0, Math.max(1, Math.floor(motif.rhythm.length / 2))),
      };
    }

    case 'augmentation': {
      return {
        ...motif,
        rhythm: motif.rhythm.map((r) => r * 2),
      };
    }

    case 'diminution': {
      return {
        ...motif,
        rhythm: motif.rhythm.map((r) => Math.max(0.125, r / 2)),
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Call/response
// ---------------------------------------------------------------------------

export function buildCallResponsePhrases(
  phrase: MelodyPhrase,
  numResponses: number,
  key: { tonic: string; isMinor: boolean },
  chordSymbols: string[],
  chordBarMap: Array<{ chord: string; startBar: number; durationBars: number }>,
  motif: MotifPattern,
  section: string,
  barStart: number,
  barLength: number,
  seed: string
): MelodyPhrase[] {
  const phrases: MelodyPhrase[] = [phrase];

  for (let i = 0; i < numResponses; i++) {
    const responseSeed = `${seed}:response:${i}`;
    const variationType: MotifVariation = ['sequence', 'inversion', 'retrograde', 'fragmentation', 'repeat'][
      Math.floor(deterministicUnit(responseSeed) * 5)
    ] as MotifVariation;

    const variedMotif = varyMotif(motif, variationType, responseSeed);
    const responsePhrase = generatePhrase(
      key,
      chordSymbols,
      chordBarMap,
      variedMotif,
      section,
      barStart + (i + 1) * barLength,
      barLength,
      i + 1,
      false,
      0.7,
      responseSeed
    );

    phrases.push(responsePhrase);
  }

  return phrases;
}

// ---------------------------------------------------------------------------
// Ornamentation
// ---------------------------------------------------------------------------

export function applyOrnamentation(
  phrase: MelodyPhrase,
  level: OrnamentationLevel,
  seed: string
): MelodyPhrase {
  if (level === 'none') return phrase;

  const density = level === 'light' ? 0.2 : level === 'moderate' ? 0.4 : 0.6;
  const ornamented: MelodyNote[] = [];

  for (let i = 0; i < phrase.notes.length; i++) {
    const note = phrase.notes[i]!;
    ornamented.push(note);

    // Add grace note or trill before/after
    if (deterministicUnit(`${seed}:orn:${i}`) < density) {
      const type = deterministicUnit(`${seed}:ornType:${i}`);
      if (type < 0.5) {
        // Grace note above
        ornamented.push({
          midi: note.midi + 2,
          startBeat: note.startBeat - 0.125,
          duration: 0.125,
          velocity: note.velocity - 20,
          isChordTone: false,
          isPassingTone: true,
          phraseIndex: note.phraseIndex,
        });
      } else {
        // Grace note below
        ornamented.push({
          midi: note.midi - 2,
          startBeat: note.startBeat - 0.125,
          duration: 0.125,
          velocity: note.velocity - 20,
          isChordTone: false,
          isPassingTone: true,
          phraseIndex: note.phraseIndex,
        });
      }
    }

    // Add trill after note
    if (deterministicUnit(`${seed}:trill:${i}`) < density * 0.5 && note.duration > 0.5) {
      const numTrills = 2 + Math.floor(deterministicUnit(`${seed}:trillCount:${i}`) * 2);
      for (let t = 0; t < numTrills; t++) {
        const trillPitch = t % 2 === 0 ? note.midi + 2 : note.midi;
        ornamented.push({
          midi: trillPitch,
          startBeat: note.startBeat + note.duration + t * 0.125,
          duration: 0.125,
          velocity: note.velocity - 10,
          isChordTone: t % 2 === 0 ? false : note.isChordTone,
          isPassingTone: t % 2 === 0,
          phraseIndex: note.phraseIndex,
        });
      }
    }
  }

  return {
    ...phrase,
    notes: ornamented,
  };
}

// ---------------------------------------------------------------------------
// Section melody generation
// ---------------------------------------------------------------------------

export function buildSectionMelodyPlan(
  key: { tonic: string; isMinor: boolean },
  chordSymbols: string[],
  chordBarMap: Array<{ chord: string; startBar: number; durationBars: number }>,
  genreDNA: GenreDNA,
  section: string,
  barStart: number,
  barLength: number,
  energy: number,
  seed: string
): SectionMelodyPlan {
  const melodyDNA = genreDNA.melody;

  // Generate motif
  const motif = generateMotif(key, genreDNA, section, `${seed}:motif`);

  // Generate call phrase
  const callPhrase = generatePhrase(
    key,
    chordSymbols,
    chordBarMap,
    motif,
    section,
    barStart,
    barLength,
    0,
    true,
    energy,
    `${seed}:call`
  );

  // Determine if response is needed
  const callResponseRatio = melodyDNA.callResponseRatio;
  const numResponses = deterministicUnit(`${seed}:responses`) < callResponseRatio ? 1 : 0;

  // Build call/response
  const phrases = buildCallResponsePhrases(
    callPhrase,
    numResponses,
    key,
    chordSymbols,
    chordBarMap,
    motif,
    section,
    barStart,
    barLength,
    `${seed}:resp`
  );

  // Apply ornamentation
  const ornamentedPhrases = phrases.map((p, i) =>
    applyOrnamentation(p, melodyDNA.ornamentation as OrnamentationLevel, `${seed}:orn:${i}`)
  );

  return {
    section,
    phrases: ornamentedPhrases,
    motif,
    totalBeats: barLength * 4,
  };
}

// ---------------------------------------------------------------------------
// Full melody generation across sections
// ---------------------------------------------------------------------------

export interface FullMelodyPlan {
  sections: Map<string, SectionMelodyPlan>;
  globalMotif: MotifPattern;
}

export function buildFullMelodyPlan(
  key: { tonic: string; isMinor: boolean },
  genreDNA: GenreDNA,
  sectionPlans: Array<{ section: string; barStart: number; barLength: number; energy: number }>,
  chordSymbols: string[],
  chordBarMap: Array<{ chord: string; startBar: number; durationBars: number }>,
  seed: string
): FullMelodyPlan {
  const globalMotif = generateMotif(key, genreDNA, 'verse', `${seed}:globalMotif`);
  const sections = new Map<string, SectionMelodyPlan>();

  for (const sp of sectionPlans) {
    const plan = buildSectionMelodyPlan(
      key,
      chordSymbols,
      chordBarMap,
      genreDNA,
      sp.section,
      sp.barStart,
      sp.barLength,
      sp.energy,
      `${seed}:${sp.section}:${sp.barStart}`
    );
    sections.set(sp.section, plan);
  }

  return { sections, globalMotif };
}
