import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';
import type { GlobalMotif } from './globalMotif';
import {
  getActiveChordAtTime,
  getChordTones,
  getScaleNotes,
  getScalePitchClasses,
  parseProjectKey,
  pickMelodicPitchForTime,
  resolvePitchToChordRole,
  type ScaleType
} from './harmonicContext';

export interface MotifNote {
  time: number;
  pitch: number;
  velocity: number;
  duration: number;
}

export type Density = 'sparse' | 'medium' | 'dense';

export type SectionType = 'intro' | 'verse' | 'chorus' | 'outro' | 'bridge' | 'break' | 'build';

export type VariationType =
  | 'TRANSPOSE'
  | 'RHYTHMIC_SHIFT'
  | 'NOTE_SUBSTITUTE'
  | 'OCTAVE_SHIFT'
  | 'DENSITY_CHANGE';

const PHRASE_VARIATION_TYPES: VariationType[] = ['TRANSPOSE', 'RHYTHMIC_SHIFT', 'NOTE_SUBSTITUTE'];

export interface MotifConfig {
  key: string;
  scale: ScaleType;
  chordProgression: string[];
  bars: number;
  density: Density;
  octaveRange: [number, number];
  token: string;
}

export interface SectionConfig {
  totalBars: number;
  variationLevel: number;
  sectionType: SectionType;
  token: string;
}

export interface PhraseWindow {
  start: number;
  length: number;
}

export interface PhraseMemory {
  notes: MotifNote[];
  intervals: number[];
  rhythm: number[];
  contour: number[];
}

export interface Phrase {
  notes: MotifNote[];
  startBeat: number;
  lengthBeats: number;
}

export interface PhraseStyleConstraints {
  maxNotes?: number;
  preferStepwise?: boolean;
  emphasizeRepetition?: boolean;
}

interface PhraseContext {
  config: MotifConfig;
  phrase: PhraseWindow;
  phraseIndex: number;
  sectionType: SectionType;
  variationLevel: number;
}

const MIN_MIDI = 60;
const MAX_MIDI = 84;
const PHRASE_LENGTH_BARS = 2;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function getStableTones(chordPitchClasses: number[], rootReference: number): number[] {
  if (chordPitchClasses.length === 0) {
    return [clamp(rootReference, MIN_MIDI, MAX_MIDI)];
  }

  return chordPitchClasses
    .slice(0, 3)
    .map((chordPitchClass, index) => {
      const anchor = index === 0 ? rootReference : rootReference + index * 2;
      const octaveBase = Math.floor(anchor / 12) * 12;
      const midi = octaveBase + chordPitchClass;
      const voiced = Math.abs(midi - anchor) <= 6 ? midi : (midi < anchor ? midi + 12 : midi - 12);
      return clamp(voiced, MIN_MIDI, MAX_MIDI);
    });
}

function getDensityNotes(density: Density): { min: number; max: number } {
  switch (density) {
    case 'sparse': return { min: 2, max: 4 };
    case 'medium': return { min: 4, max: 6 };
    case 'dense': return { min: 6, max: 8 };
  }
}

const SECTION_MODIFIERS: Record<SectionType, { densityMult: number; octaveShift: number; velocityBase: number; variationMult: number }> = {
  intro: { densityMult: 0.6, octaveShift: -1, velocityBase: 0.65, variationMult: 0 },
  verse: { densityMult: 1.0, octaveShift: 0, velocityBase: 0.75, variationMult: 0.3 },
  chorus: { densityMult: 1.8, octaveShift: 1, velocityBase: 0.90, variationMult: 0.6 },
  outro: { densityMult: 0.6, octaveShift: -1, velocityBase: 0.60, variationMult: 0.2 },
  bridge: { densityMult: 1.3, octaveShift: 0, velocityBase: 0.80, variationMult: 0.4 },
  break: { densityMult: 0.4, octaveShift: -1, velocityBase: 0.55, variationMult: 0.1 },
  build: { densityMult: 1.7, octaveShift: 0, velocityBase: 0.82, variationMult: 0.5 }
};

function debugLog(message: string, ...args: unknown[]): void {
  if (process.env.DEBUG_MELODY === 'true') {
    console.log(`[MotifEngine] ${message}`, ...args);
  }
}

function sortNotes(notes: MotifNote[]): MotifNote[] {
  return notes.slice().sort((left, right) => left.time - right.time || left.pitch - right.pitch);
}

function candidatePitchesFromPitchClasses(pitchClasses: number[], minMidi: number, maxMidi: number): number[] {
  const candidates: number[] = [];

  for (let midi = minMidi; midi <= maxMidi; midi += 1) {
    if (pitchClasses.includes(pitchClass(midi))) {
      candidates.push(midi);
    }
  }

  return candidates;
}

function chooseNearestPitch(candidates: number[], reference: number, seed: string): number {
  if (candidates.length === 0) {
    return clamp(reference, MIN_MIDI, MAX_MIDI);
  }

  return [...candidates].sort((left, right) => {
    const distanceDelta = Math.abs(left - reference) - Math.abs(right - reference);
    if (Math.abs(distanceDelta) > 0.001) {
      return distanceDelta;
    }

    return deterministicUnit(`${seed}:${left}:${right}`) > 0.5 ? 1 : -1;
  })[0] ?? candidates[0]!;
}

function choosePitchNearReference(
  pitchClasses: number[],
  reference: number,
  seed: string,
  minMidi: number = MIN_MIDI,
  maxMidi: number = MAX_MIDI
): number {
  const candidates = candidatePitchesFromPitchClasses(pitchClasses, minMidi, maxMidi);
  const windows = [2, 4, 7, 12];

  for (const window of windows) {
    const closeCandidates = candidates.filter((candidate) => Math.abs(candidate - reference) <= window);
    if (closeCandidates.length > 0) {
      return chooseNearestPitch(closeCandidates, reference, `${seed}:window:${window}`);
    }
  }

  return chooseNearestPitch(candidates, reference, `${seed}:fallback`);
}

function inferContour(notes: MotifNote[]): number[] {
  return notes.slice(1).map((note, index) => note.pitch - (notes[index]?.pitch ?? note.pitch));
}

function toPhraseMemory(notes: MotifNote[]): PhraseMemory {
  const sorted = sortNotes(notes);
  const firstPitch = sorted[0]?.pitch ?? 60;

  return {
    notes: sorted,
    intervals: sorted.map((note) => note.pitch - firstPitch),
    rhythm: sorted.map((note) => note.time),
    contour: inferContour(sorted)
  };
}

function trimPhraseNotes(notes: MotifNote[], phraseLengthBars: number): MotifNote[] {
  const maxTime = Math.max(0.25, phraseLengthBars * 4);
  const filtered = sortNotes(notes)
    .filter((note) => note.time < maxTime)
    .map((note) => ({
      ...note,
      duration: clamp(Math.min(note.duration, maxTime - note.time), 0.12, Math.max(0.12, maxTime - note.time))
    }))
    .filter((note) => note.duration > 0);

  return filtered.length > 0 ? filtered : [{
    time: 0,
    pitch: 60,
    velocity: 0.72,
    duration: clamp(maxTime * 0.5, 0.5, maxTime)
  }];
}

function buildRhythmPattern(token: string, totalBeats: number): number[] {
  const rhythmPattern: number[] = [];
  let rhythmCursor = 0;

  while (rhythmCursor < totalBeats) {
    const beatDuration = deterministicRange(`${token}:rhythm:${rhythmPattern.length}`, 0.5, 2);
    rhythmPattern.push(beatDuration);
    rhythmCursor += beatDuration;
  }

  return rhythmPattern;
}

function resolvePhraseEnding(
  notes: MotifNote[],
  phrase: PhraseWindow,
  config: MotifConfig,
  seed: string
): MotifNote[] {
  if (notes.length === 0) {
    return notes;
  }

  const usesMinorHarmony = config.scale === 'minor' || config.scale === 'dorian' || config.scale === 'phrygian';
  const resolved = sortNotes(notes);
  const lastIndex = resolved.length - 1;
  const lastNote = resolved[lastIndex];

  if (!lastNote) {
    return resolved;
  }

  resolved[lastIndex] = {
    ...lastNote,
    pitch: resolvePitchToChordRole(
      lastNote.pitch,
      config.chordProgression,
      Math.max(0, phrase.start + phrase.length - 0.001),
      config.key,
      usesMinorHarmony,
      `${seed}:resolve`,
      1,
      MIN_MIDI,
      MAX_MIDI
    )
  };

  return resolved;
}

function revoicePitchToPhraseHarmony(
  referencePitch: number,
  absoluteBarTime: number,
  config: MotifConfig,
  seed: string,
  forceChordTone: boolean = false
): number {
  const usesMinorHarmony = config.scale === 'minor' || config.scale === 'dorian' || config.scale === 'phrygian';
  const scalePitchClasses = getScalePitchClasses(config.key, config.scale);
  const activeChord = getActiveChordAtTime(config.chordProgression, absoluteBarTime, 1);
  const chordPitchClasses = getChordTones(activeChord, config.key, usesMinorHarmony);
  const useChordTones = forceChordTone || Math.abs(absoluteBarTime - Math.round(absoluteBarTime)) < 0.0001
    || deterministicUnit(`${seed}:tone-source`) < 0.3;
  const sourcePitchClasses = useChordTones ? chordPitchClasses : scalePitchClasses;
  return choosePitchNearReference(sourcePitchClasses, referencePitch, `${seed}:revoice`);
}

function getPhraseRootNote(phraseStart: number, config: MotifConfig): number {
  const usesMinorHarmony = config.scale === 'minor' || config.scale === 'dorian' || config.scale === 'phrygian';
  const scaleNotes = getScaleNotes(config.key, config.scale, config.octaveRange, MIN_MIDI, MAX_MIDI);
  const activeChord = getActiveChordAtTime(config.chordProgression, phraseStart, 1);
  const chordPitchClasses = getChordTones(activeChord, config.key, usesMinorHarmony);
  const stableTones = getStableTones(chordPitchClasses, scaleNotes[0] ?? 60);
  return stableTones[0] ?? scaleNotes[0] ?? 60;
}

function selectHookTiming(seed: string, phraseLengthBars: number): number[] {
  const totalBeats = phraseLengthBars * 4;
  const patterns: number[][] = [
    [0, 1, 2, 3],
    [0, 0.75, 2, 3.25],
    [0, 1.5, 2.5, 3.5],
    [0, 0.5, 1.5, 3],
    [0, 1, 2.5, 3.5]
  ];
  const index = Math.floor(deterministicRange(`${seed}:hook-timing`, 0, patterns.length));
  return (patterns[index] ?? patterns[0] ?? [0, 1, 2, 3]).filter((time) => time < totalBeats);
}

export function getPhrases(sectionStart: number, sectionLength: number): PhraseWindow[] {
  const phrases: PhraseWindow[] = [];

  for (let bar = 0; bar < sectionLength; bar += PHRASE_LENGTH_BARS) {
    phrases.push({
      start: sectionStart + bar,
      length: Math.min(PHRASE_LENGTH_BARS, sectionLength - bar)
    });
  }

  return phrases;
}

export function generateMotif(config: MotifConfig): MotifNote[] {
  const { key, scale, chordProgression, bars, density, octaveRange, token } = config;
  const usesMinorHarmony = scale === 'minor' || scale === 'dorian' || scale === 'phrygian';
  const parsedKey = parseProjectKey(`${key} ${usesMinorHarmony ? 'Minor' : 'Major'}`);
  const scaleNotes = getScaleNotes(key, scale, octaveRange, MIN_MIDI, MAX_MIDI);
  const scalePitchClasses = getScalePitchClasses(key, scale);
  const densityRange = getDensityNotes(density);
  const totalBeats = Math.max(4, bars * 4);
  const targetNotes = Math.floor(deterministicRange(`${token}:motif-density`, densityRange.min, densityRange.max));
  const chordSymbol = getActiveChordAtTime(chordProgression, 0, 1);
  const chordPitchClasses = getChordTones(chordSymbol, parsedKey.tonic, parsedKey.isMinor);
  const stableTones = getStableTones(chordPitchClasses, scaleNotes[0] ?? 60);
  const rhythmPattern = buildRhythmPattern(token, totalBeats);

  const motif: MotifNote[] = [];
  let lastPitch = stableTones[0] ?? stableTones[1] ?? 60;
  let currentTime = 0;

  for (let i = 0; i < rhythmPattern.length && motif.length < targetNotes; i += 1) {
    const noteBarTime = currentTime / 4;
    let pitch: number;

    if (i === 0) {
      const idx = Math.floor(deterministicRange(`${token}:start-note`, 0, stableTones.length));
      pitch = stableTones[idx] ?? stableTones[0] ?? 60;
    } else if (i === rhythmPattern.length - 1) {
      pitch = resolvePitchToChordRole(
        lastPitch,
        chordProgression,
        noteBarTime,
        parsedKey.tonic,
        parsedKey.isMinor,
        `${token}:end-note:${i}`,
        1,
        MIN_MIDI,
        MAX_MIDI
      );
    } else {
      pitch = pickMelodicPitchForTime({
        chordProgression,
        time: noteBarTime,
        previousPitch: lastPitch,
        scalePitchClasses,
        tonic: parsedKey.tonic,
        isMinor: parsedKey.isMinor,
        seed: `${token}:pitch:${i}`,
        barsPerChord: 1,
        minMidi: MIN_MIDI,
        maxMidi: MAX_MIDI
      });
    }

    const beatDuration = rhythmPattern[i] ?? 1;
    const velocity = 0.65 + deterministicUnit(`${token}:vel:${i}`) * 0.25;

    motif.push({
      time: currentTime,
      pitch: clamp(pitch, MIN_MIDI, MAX_MIDI),
      velocity: clamp(velocity, 0.5, 0.95),
      duration: beatDuration
    });

    lastPitch = pitch;
    currentTime += beatDuration;
  }

  return sortNotes(motif);
}

export function applyMotifVariation(
  motif: MotifNote[],
  variationType: VariationType,
  level: number,
  config: MotifConfig
): MotifNote[] {
  if (level <= 0 || motif.length === 0) {
    return motif;
  }

  const { token, scale, key, octaveRange } = config;
  const scaleNotes = getScaleNotes(key, scale, octaveRange, MIN_MIDI, MAX_MIDI);
  const scaleDegrees = getScalePitchClasses(key, scale);

  switch (variationType) {
    case 'TRANSPOSE': {
      const maxSteps = Math.floor(level * 5);
      if (maxSteps === 0) return motif;

      const steps = Math.floor(deterministicRange(`${token}:transpose`, -maxSteps, maxSteps + 1));
      const semitoneShift = steps * 2;
      return motif.map((note) => {
        const newPitch = note.pitch + semitoneShift;
        return newPitch >= MIN_MIDI && newPitch <= MAX_MIDI ? { ...note, pitch: newPitch } : note;
      });
    }

    case 'RHYTHMIC_SHIFT': {
      const maxShift = level * 0.125;
      if (maxShift < 0.05) return motif;

      return motif.map((note, index) => {
        if (index === 0 || index === motif.length - 1) return note;
        const shift = deterministicRange(`${token}:rhythm-shift:${index}`, -maxShift, maxShift);
        return { ...note, time: Math.max(0, note.time + shift) };
      });
    }

    case 'NOTE_SUBSTITUTE': {
      const substitutionChance = level * 0.3;

      return motif.map((note, index) => {
        if (index === 0 || index === motif.length - 1) return note;
        if (deterministicUnit(`${token}:substitute:${index}`) > substitutionChance) return note;

        const currentDegree = note.pitch % 12;
        const availableDegrees = scaleDegrees.filter((degree) => Math.abs(degree - currentDegree) <= 3);
        if (availableDegrees.length === 0) return note;

        const degreeIndex = Math.floor(deterministicRange(`${token}:new-degree:${index}`, 0, availableDegrees.length));
        const newDegree = availableDegrees[degreeIndex] ?? currentDegree;
        const octave = Math.floor(note.pitch / 12);
        const newPitch = octave * 12 + newDegree;
        return newPitch >= MIN_MIDI && newPitch <= MAX_MIDI ? { ...note, pitch: newPitch } : note;
      });
    }

    case 'OCTAVE_SHIFT': {
      const shiftChance = level * 0.2;

      return motif.map((note, index) => {
        if (deterministicUnit(`${token}:octave-shift:${index}`) > shiftChance) return note;
        const direction = deterministicUnit(`${token}:octave-dir:${index}`) > 0.5 ? 12 : -12;
        const newPitch = note.pitch + direction;
        return newPitch >= MIN_MIDI && newPitch <= MAX_MIDI
          ? { ...note, pitch: newPitch, velocity: note.velocity * 0.85 }
          : note;
      });
    }

    case 'DENSITY_CHANGE': {
      const densityChange = level * 0.2;
      const result: MotifNote[] = [];

      for (let index = 0; index < motif.length; index += 1) {
        const currentNote = motif[index];
        if (!currentNote) continue;
        result.push(currentNote);

        if (index > 0 && index < motif.length - 1 && deterministicUnit(`${token}:density:${index}`) < densityChange) {
          const previousNote = motif[index - 1];
          if (!previousNote) continue;
          const fillPitch = previousNote.pitch + (deterministicUnit(`${token}:fill:${index}`) > 0.5 ? 2 : -2);

          if (scaleNotes.some((scaleNote) => Math.abs(scaleNote - fillPitch) < 1)) {
            result.push({
              time: previousNote.time + previousNote.duration * 0.5,
              pitch: fillPitch,
              velocity: previousNote.velocity * 0.5,
              duration: previousNote.duration * 0.25
            });
          }
        }
      }

      return sortNotes(result);
    }

    default:
      return motif;
  }
}

export function generateCallPhrase(context: PhraseContext): PhraseMemory {
  const { config, phrase, phraseIndex, sectionType, variationLevel } = context;
  const phraseToken = `${config.token}:call:${sectionType}:${phraseIndex}`;
  const densityConfig: MotifConfig = {
    ...config,
    bars: Math.max(PHRASE_LENGTH_BARS, config.bars),
    token: phraseToken
  };
  const basePhrase = trimPhraseNotes(generateMotif(densityConfig), phrase.length);
  const variedPhrase = phraseIndex > 0 && variationLevel > 0.15 && deterministicUnit(`${phraseToken}:variation-enabled`) > 0.45
    ? applyMotifVariation(
      basePhrase,
      PHRASE_VARIATION_TYPES[Math.floor(deterministicRange(`${phraseToken}:variation-type`, 0, PHRASE_VARIATION_TYPES.length))] ?? 'NOTE_SUBSTITUTE',
      variationLevel * 0.35,
      densityConfig
    )
    : basePhrase;

  return toPhraseMemory(resolvePhraseEnding(trimPhraseNotes(variedPhrase, phrase.length), phrase, config, phraseToken));
}

export function generateResponsePhrase(
  callPhrase: PhraseMemory,
  seed: string,
  config: MotifConfig,
  phrase: PhraseWindow
): PhraseMemory {
  const sortedCall = sortNotes(callPhrase.notes);
  const responseNotes: MotifNote[] = [];
  let previousPitch = sortedCall[0]?.pitch ?? getPhraseRootNote(phrase.start, config);

  sortedCall.forEach((note, index) => {
    const variationSeed = `${seed}:${index}:${note.time}`;
    const variationValue = deterministicRange(variationSeed, 0, 1);
    let pitchShift = 0;

    if (variationValue > 0.6) pitchShift = 2;
    else if (variationValue < 0.3) pitchShift = -2;

    const shiftedReference = clamp(note.pitch + pitchShift, MIN_MIDI, MAX_MIDI);
    const absoluteBarTime = phrase.start + (note.time / 4);
    const targetPitch = revoicePitchToPhraseHarmony(
      shiftedReference,
      absoluteBarTime,
      config,
      `${seed}:revoice:${index}`,
      Math.abs(note.time - Math.round(note.time)) < 0.0001
    );

    const rhythmFactor = deterministicUnit(`${seed}:rhythm:${index}`) > 0.72 ? 0.85 : 1.0;
    const timingShift = index > 0 && deterministicUnit(`${seed}:time:${index}`) > 0.78 ? 0.125 : 0;
    const nextPitch = chooseNearestPitch([targetPitch], previousPitch + (targetPitch - note.pitch), `${seed}:nearest:${index}`);

    responseNotes.push({
      time: Math.max(0, note.time + timingShift),
      pitch: clamp(nextPitch, MIN_MIDI, MAX_MIDI),
      velocity: clamp(note.velocity * 0.92, 0.45, 0.95),
      duration: clamp(note.duration * rhythmFactor, 0.18, phrase.length * 4)
    });

    previousPitch = nextPitch;
  });

  return toPhraseMemory(resolvePhraseEnding(trimPhraseNotes(responseNotes, phrase.length), phrase, config, seed));
}

function simplifyPhrase(notes: MotifNote[]): MotifNote[] {
  const sorted = sortNotes(notes)
    .map((note) => ({
      ...note,
      duration: clamp(note.duration, 0.5, 2)
    }))
    .slice(0, 5);
  return sorted;
}

export function generatePhraseFromMotif(
  motif: GlobalMotif,
  chord: { rootMidi: number; chordTones: number[] },
  variationLevel: number,
  style?: PhraseStyleConstraints
): MotifNote[] {
  const chordPitchClasses = chord.chordTones.map((tone) => pitchClass(tone));
  const notes: MotifNote[] = [];
  let cursor = 0;
  const repetitionMode = style?.emphasizeRepetition === true;

  for (let i = 0; i < motif.intervals.length && i < 5; i += 1) {
    const basePitch = clamp(chord.rootMidi + (motif.intervals[i] ?? 0), MIN_MIDI, MAX_MIDI);
    const isStrongBeat = Math.round(cursor) % 4 === 0 || Math.round(cursor) % 4 === 2;
    const pitch = (isStrongBeat || repetitionMode)
      ? choosePitchNearReference(chordPitchClasses, basePitch, `${motif.seed}:strong:${i}`)
      : choosePitchNearReference(
        [...new Set([...chordPitchClasses, pitchClass(basePitch + 2), pitchClass(basePitch - 2)])],
        basePitch,
        `${motif.seed}:weak:${i}`
      );
    const duration = clamp(motif.rhythm[i % motif.rhythm.length] ?? 1, 0.5, style?.emphasizeRepetition ? 1.5 : 2);
    const limitedPitch = style?.preferStepwise && notes.length > 0
      ? clamp(pitch, (notes[notes.length - 1]?.pitch ?? pitch) - 3, (notes[notes.length - 1]?.pitch ?? pitch) + 3)
      : pitch;
    notes.push({
      time: cursor + (!repetitionMode && variationLevel > 0.2 && i > 0 ? deterministicRange(`${motif.seed}:rshift:${i}`, -0.08, 0.08) : 0),
      pitch: limitedPitch,
      velocity: repetitionMode
        ? clamp(0.74 - i * 0.03, 0.56, 0.9)
        : clamp(0.68 + deterministicRange(`${motif.seed}:vel:${i}`, -0.08, 0.1), 0.5, 0.92),
      duration
    });
    cursor += duration;
  }

  // Resolve phrase toward root/chord tone for recognizability.
  if (notes.length > 0) {
    const last = notes[notes.length - 1]!;
    const resolvedPitch = choosePitchNearReference(chordPitchClasses, chord.rootMidi, `${motif.seed}:resolve`);
    notes[notes.length - 1] = { ...last, pitch: resolvedPitch };
  }

  // Strengthen motif identity: clear contour with a noticeable leap then return.
  if (notes.length >= 3) {
    const leapIndex = 1;
    const leapDirection = deterministicUnit(`${motif.seed}:contour:dir`) > 0.5 ? 1 : -1;
    const leapSize = 4 + Math.floor(deterministicRange(`${motif.seed}:contour:leap`, 0, 2)); // 4..5 semitones
    const leapTarget = clamp((notes[0]?.pitch ?? chord.rootMidi) + leapDirection * leapSize, MIN_MIDI, MAX_MIDI);
    notes[leapIndex] = {
      ...notes[leapIndex]!,
      pitch: choosePitchNearReference(chordPitchClasses, leapTarget, `${motif.seed}:contour:leap-target`)
    };

    // Stepwise return after the leap so the phrase sounds intentional and memorable.
    for (let i = 2; i < notes.length - 1; i += 1) {
      const previous = notes[i - 1]!;
      const towardRoot = chord.rootMidi > previous.pitch ? 2 : -2;
      const stepwise = clamp(previous.pitch + towardRoot, MIN_MIDI, MAX_MIDI);
      notes[i] = { ...notes[i]!, pitch: choosePitchNearReference(chordPitchClasses, stepwise, `${motif.seed}:contour:return:${i}`) };
    }
  }

  const simplified = simplifyPhrase(notes);
  return simplified.slice(0, Math.max(2, Math.min(style?.maxNotes ?? 5, 5)));
}

export function generateHook(seed: string): number[];
export function generateHook(motif: GlobalMotif): Phrase;
export function generateHook(input: string | GlobalMotif): number[] | Phrase {
  if (typeof input === 'string') {
    return [
      0,
      2,
      Math.max(1, Math.floor(deterministicRange(`${input}:hook-interval`, 1, 5))),
      2
    ];
  }

  const motif = input;
  const hookNotes = simplifyPhrase(
    motif.intervals.slice(0, 4).map((interval, index) => ({
      time: (motif.rhythm[index % motif.rhythm.length] ?? 1) * index,
      pitch: clamp(60 + interval, MIN_MIDI, MAX_MIDI),
      velocity: clamp(0.78 + deterministicRange(`${motif.seed}:hook-vel:${index}`, -0.06, 0.08), 0.6, 0.95),
      duration: clamp(motif.rhythm[index % motif.rhythm.length] ?? 1, 0.5, 2)
    }))
  );
  return {
    notes: hookNotes,
    startBeat: 0,
    lengthBeats: Math.max(2, Math.min(4, motif.lengthBeats))
  };
}

export function applyHookToPhrase(
  hook: number[],
  rootNote: number,
  timing: number[],
  config: MotifConfig,
  phrase: PhraseWindow,
  seed: string
): PhraseMemory {
  const totalBeats = phrase.length * 4;
  const notes: MotifNote[] = [];

  timing.forEach((offset, index) => {
    if (offset >= totalBeats) {
      return;
    }

    const referencePitch = clamp(rootNote + (hook[index % hook.length] ?? 0), MIN_MIDI, MAX_MIDI);
    const absoluteBarTime = phrase.start + (offset / 4);
    const pitch = revoicePitchToPhraseHarmony(
      referencePitch,
      absoluteBarTime,
      config,
      `${seed}:hook-note:${index}`,
      index === 0 || Math.abs(offset - Math.round(offset)) < 0.0001
    );
    const nextOffset = timing[index + 1];
    const rawDuration = typeof nextOffset === 'number' ? Math.max(0.5, nextOffset - offset) : Math.max(0.75, totalBeats - offset);

    notes.push({
      time: offset,
      pitch,
      velocity: clamp(0.78 + deterministicUnit(`${seed}:vel:${index}`) * 0.12, 0.62, 0.96),
      duration: clamp(rawDuration * 0.8, 0.2, totalBeats - offset)
    });
  });

  return toPhraseMemory(resolvePhraseEnding(trimPhraseNotes(notes, phrase.length), phrase, config, seed));
}

export function buildMelodyFromMotif(
  motif: MotifNote[],
  sectionConfig: SectionConfig,
  motifConfig?: MotifConfig
): MotifNote[] {
  if (!motifConfig) {
    return sortNotes(motif);
  }

  const phrases = getPhrases(0, sectionConfig.totalBars);
  const chorusHook = sectionConfig.sectionType === 'chorus' ? generateHook(`${sectionConfig.token}:hook`) : null;
  const hookTiming = chorusHook ? selectHookTiming(`${sectionConfig.token}:hook`, PHRASE_LENGTH_BARS) : null;
  const melody: MotifNote[] = [];
  let lastCallPhrase: PhraseMemory | null = null;

  phrases.forEach((phrase, phraseIndex) => {
    let phraseMemory: PhraseMemory;

    if (chorusHook && hookTiming && phraseIndex % 2 === 0) {
      phraseMemory = applyHookToPhrase(
        chorusHook,
        getPhraseRootNote(phrase.start, motifConfig),
        hookTiming,
        motifConfig,
        phrase,
        `${sectionConfig.token}:chorus-hook:${phraseIndex}`
      );
      lastCallPhrase = phraseMemory;
    } else if (phraseIndex % 2 === 0 || !lastCallPhrase) {
      phraseMemory = generateCallPhrase({
        config: motifConfig,
        phrase,
        phraseIndex,
        sectionType: sectionConfig.sectionType,
        variationLevel: sectionConfig.variationLevel
      });
      lastCallPhrase = phraseMemory;
    } else {
      phraseMemory = generateResponsePhrase(
        lastCallPhrase,
        `${sectionConfig.token}:response:${phraseIndex}`,
        motifConfig,
        phrase
      );
    }

    phraseMemory.notes.forEach((note) => {
      melody.push({
        ...note,
        time: phrase.start + (note.time / 4)
      });
    });
  });

  return sortNotes(melody);
}

export function humanizeMotif(notes: MotifNote[], seed: string): MotifNote[] {
  const timingVariation = 0.015;
  const velocityVariation = 0.08;

  return sortNotes(notes.map((note, index) => {
    const noteSeed = `${seed}:${index}:${note.pitch}`;
    const timeOffset = deterministicRange(`${noteSeed}:time`, -timingVariation, timingVariation);
    const velocityOffset = deterministicRange(`${noteSeed}:vel`, -velocityVariation, velocityVariation);

    return {
      ...note,
      time: Math.max(0, note.time + timeOffset),
      velocity: clamp(note.velocity + velocityOffset, 0.4, 1.0)
    };
  }));
}

export function generateMotifMelody(
  config: MotifConfig,
  sectionConfig: SectionConfig
): MotifNote[] {
  debugLog('=== Starting Phrase Intelligence Melody Generation ===');
  debugLog(`Config: ${config.key} ${config.scale}, ${config.bars} bars, ${config.density}`);
  debugLog(`Section: ${sectionConfig.sectionType}, ${sectionConfig.totalBars} bars, variation: ${sectionConfig.variationLevel}`);

  const baseMotif = generateMotif({
    ...config,
    bars: PHRASE_LENGTH_BARS,
    token: `${config.token}:base-phrase`
  });

  const adjustedSectionConfig: SectionConfig = {
    ...sectionConfig,
    variationLevel: sectionConfig.variationLevel * (SECTION_MODIFIERS[sectionConfig.sectionType]?.variationMult ?? 1)
  };

  const melody = buildMelodyFromMotif(baseMotif, adjustedSectionConfig, config);
  const humanized = humanizeMotif(melody, config.token);

  debugLog('=== Phrase Intelligence Melody Generation Complete ===');

  return humanized;
}

export { SECTION_MODIFIERS };
