import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

export const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

export const SCALE_INTERVALS: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11]
};

const DEFAULT_MIN_MIDI = 60;
const DEFAULT_MAX_MIDI = 84;

export type ScaleType = 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian';

export interface ParsedKey {
  tonic: string;
  isMinor: boolean;
}

interface ParsedChordShape {
  rootPitchClass: number;
  pitchClasses: number[];
}

interface PickMelodicPitchParams {
  chordProgression: string[];
  time: number;
  previousPitch: number;
  scalePitchClasses: number[];
  tonic: string;
  isMinor: boolean;
  seed: string;
  barsPerChord?: number;
  minMidi?: number;
  maxMidi?: number;
  /** 0–1: higher = stronger pull toward chord tones (musicalIntent.chordToneBias). */
  chordTonePreference?: number;
  /** Nudges stepwise motion for melodic contour. */
  melodicContourHint?: 'ascending' | 'descending' | 'arch' | 'wave';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function parseChordShape(chordSymbol: string, tonic: string, isMinor: boolean): ParsedChordShape {
  const match = chordSymbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i);
  const fallbackRoot = NOTE_TO_SEMITONE[tonic] ?? 0;

  if (!match) {
    const fallbackPitchClasses = [fallbackRoot, (fallbackRoot + (isMinor ? 3 : 4)) % 12, (fallbackRoot + 7) % 12];
    return {
      rootPitchClass: fallbackPitchClasses[0] ?? fallbackRoot,
      pitchClasses: fallbackPitchClasses
    };
  }

  const [, rootToken = tonic, qualityToken, extensionToken, alterationToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootPitchClass = NOTE_TO_SEMITONE[rootName] ?? fallbackRoot;
  const quality = (qualityToken ?? '').toLowerCase();
  const intervals = quality === 'dim'
    ? [0, 3, 6]
    : quality === 'aug'
      ? [0, 4, 8]
      : quality === 'sus2'
        ? [0, 2, 7]
        : quality === 'sus4'
          ? [0, 5, 7]
          : quality === 'min' || quality === 'm'
            ? [0, 3, 7]
            : [0, 4, 7];

  const notes = [...intervals];
  const extension = extensionToken ? Number(extensionToken) : 0;

  if (extension >= 7) notes.push(quality === 'min' || quality === 'm' ? 10 : 11);
  if (extension >= 9) notes.push(14);
  if (extension >= 11) notes.push(17);
  if (extension >= 13) notes.push(21);
  if (quality === 'add' && extension === 9) notes.push(14);
  if (alterationToken === '#9') notes.push(15);
  if (alterationToken === 'b9') notes.push(13);

  return {
    rootPitchClass,
    pitchClasses: [...new Set(notes.map((interval) => (rootPitchClass + interval) % 12))]
  };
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
    return clamp(reference, DEFAULT_MIN_MIDI, DEFAULT_MAX_MIDI);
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
  minMidi: number,
  maxMidi: number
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

export function parseProjectKey(key: string): ParsedKey {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonicCandidate = tonicRaw ?? 'A';
  const tonic = NOTE_TO_SEMITONE[tonicCandidate] !== undefined ? tonicCandidate : 'A';

  return {
    tonic,
    isMinor: modeRaw?.toLowerCase().includes('minor') ?? true
  };
}

export function getScalePitchClasses(tonic: string, scaleType: ScaleType): number[] {
  const root = NOTE_TO_SEMITONE[tonic] ?? 0;
  const intervals = SCALE_INTERVALS[scaleType] ?? SCALE_INTERVALS.major ?? [0, 2, 4, 5, 7, 9, 11];
  return intervals.map((interval) => (root + interval) % 12);
}

export function getScaleNotes(
  tonic: string,
  scaleType: ScaleType,
  octaveRange: [number, number],
  minMidi: number = DEFAULT_MIN_MIDI,
  maxMidi: number = DEFAULT_MAX_MIDI
): number[] {
  const intervals = SCALE_INTERVALS[scaleType] ?? SCALE_INTERVALS.major ?? [0, 2, 4, 5, 7, 9, 11];
  const root = NOTE_TO_SEMITONE[tonic] ?? 0;
  const notes: number[] = [];

  for (let octave = octaveRange[0]; octave <= octaveRange[1]; octave += 1) {
    for (const interval of intervals) {
      const midi = 12 * (octave + 1) + root + interval;
      if (midi >= minMidi && midi <= maxMidi) {
        notes.push(midi);
      }
    }
  }

  return notes.sort((left, right) => left - right);
}

export function getActiveChordAtTime(
  chordProgression: string[],
  time: number,
  barsPerChord: number = 1
): string {
  if (chordProgression.length === 0) {
    return 'Cmaj';
  }

  const safeBarsPerChord = Math.max(0.001, barsPerChord);
  const index = Math.floor(Math.max(0, time) / safeBarsPerChord) % chordProgression.length;
  return chordProgression[index] ?? chordProgression[0] ?? 'Cmaj';
}

export function getChordTones(chord: string, tonic: string = 'C', isMinor: boolean = false): number[] {
  return parseChordShape(chord, tonic, isMinor).pitchClasses;
}

export function getResolutionPitchClasses(chord: string, tonic: string = 'C', isMinor: boolean = false): number[] {
  const shape = parseChordShape(chord, tonic, isMinor);
  const thirdPitchClass = shape.pitchClasses.find((entry) => entry !== shape.rootPitchClass) ?? shape.rootPitchClass;
  return [shape.rootPitchClass, thirdPitchClass];
}

export function isStrongBeat(time: number): boolean {
  return Math.abs(time - Math.round(time)) < 0.0001;
}

export function pickMelodicPitchForTime(params: PickMelodicPitchParams): number {
  const {
    chordProgression,
    time,
    previousPitch,
    scalePitchClasses,
    tonic,
    isMinor,
    seed,
    barsPerChord = 1,
    minMidi = DEFAULT_MIN_MIDI,
    maxMidi = DEFAULT_MAX_MIDI,
    chordTonePreference,
    melodicContourHint
  } = params;

  const activeChord = getActiveChordAtTime(chordProgression, time, barsPerChord);
  const chordPitchClasses = getChordTones(activeChord, tonic, isMinor);
  const strongBeat = isStrongBeat(time);
  const baseChordToneProbability = strongBeat ? 1 : 0.38;
  const pref = chordTonePreference !== undefined ? clamp(chordTonePreference, 0, 1) : 0.5;
  const chordToneProbability = clamp(baseChordToneProbability * (strongBeat ? 1 : 0.72 + pref * 0.55), 0.12, 0.995);
  const useChordTones = strongBeat || deterministicUnit(`${seed}:tone-source`) < chordToneProbability;
  const diatonicPassingClasses = scalePitchClasses.filter((entry) => !chordPitchClasses.includes(entry));
  const sourcePitchClasses = useChordTones
    ? chordPitchClasses
    : (diatonicPassingClasses.length > 0 ? diatonicPassingClasses : scalePitchClasses);

  let stepLo = -2;
  let stepHi = 3;
  if (melodicContourHint === 'ascending') {
    stepLo = -1;
    stepHi = 5;
  } else if (melodicContourHint === 'descending') {
    stepLo = -5;
    stepHi = 1;
  } else if (melodicContourHint === 'arch') {
    stepLo = strongBeat ? 0 : -3;
    stepHi = strongBeat ? 4 : 2;
  } else if (melodicContourHint === 'wave') {
    stepLo = -3;
    stepHi = 3;
  }
  const preferredOffset = Math.round(deterministicRange(`${seed}:preferred-step`, stepLo, stepHi + 1));
  const preferredReference = clamp(previousPitch + preferredOffset, minMidi, maxMidi);
  let chosen = choosePitchNearReference(sourcePitchClasses, preferredReference, seed, minMidi, maxMidi);

  const variationStress = deterministicUnit(`${seed}:interv-limit`);
  const maxLeap = variationStress > 0.86 ? 10 : variationStress > 0.72 ? 7 : 5;
  if (Math.abs(chosen - previousPitch) > maxLeap) {
    chosen = clamp(
      chosen > previousPitch ? previousPitch + maxLeap : previousPitch - maxLeap,
      minMidi,
      maxMidi
    );
    chosen = choosePitchNearReference(sourcePitchClasses, chosen, `${seed}:leap-correct`, minMidi, maxMidi);
  }

  const repeatAvoid = deterministicUnit(`${seed}:repeat`);

  if (chosen === previousPitch && !strongBeat && repeatAvoid > 0.33) {
    const bump = deterministicUnit(`${seed}:repeat-dir`) > 0.48 ? 2 : -2;
    chosen = choosePitchNearReference(
      sourcePitchClasses,
      clamp(previousPitch + bump, minMidi, maxMidi),
      `${seed}:repeat-nudge`,
      minMidi,
      maxMidi
    );
  }

  return clamp(chosen, minMidi, maxMidi);
}

export function resolvePitchToChordRole(
  pitch: number,
  chordProgression: string[],
  time: number,
  tonic: string,
  isMinor: boolean,
  seed: string,
  barsPerChord: number = 1,
  minMidi: number = DEFAULT_MIN_MIDI,
  maxMidi: number = DEFAULT_MAX_MIDI
): number {
  const activeChord = getActiveChordAtTime(chordProgression, time, barsPerChord);
  const resolutionPitchClasses = getResolutionPitchClasses(activeChord, tonic, isMinor);
  return choosePitchNearReference(resolutionPitchClasses, pitch, `${seed}:resolve`, minMidi, maxMidi);
}

/**
 * Snap a MIDI pitch to the nearest pitch in `tonic`/`scaleType`.
 * Already in-scale pitches are unchanged. Ties: prefer tonic pitch-class, then lower MIDI.
 */
export function fitPitchToScale(midi: number, tonic: string, scaleType: ScaleType): number {
  const pcs = getScalePitchClasses(tonic, scaleType);
  const tonicPc = NOTE_TO_SEMITONE[tonic] ?? 0;
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const currentPc = pitchClass(clamped);
  if (pcs.includes(currentPc)) {
    return clamped;
  }

  let best = clamped;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let candidate = 0; candidate <= 127; candidate += 1) {
    if (!pcs.includes(pitchClass(candidate))) {
      continue;
    }
    const dist = Math.abs(candidate - clamped);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
      continue;
    }
    if (dist !== bestDist) {
      continue;
    }
    const bestIsTonic = pitchClass(best) === tonicPc;
    const candIsTonic = pitchClass(candidate) === tonicPc;
    if (candIsTonic && !bestIsTonic) {
      best = candidate;
    } else if (candIsTonic === bestIsTonic && candidate < best) {
      best = candidate;
    }
  }
  return best;
}

export function fitNotesToScale(
  notes: Array<{ id: string; pitch: number }>,
  selectedIds: ReadonlySet<string>,
  tonic: string,
  scaleType: ScaleType
): Map<string, number> {
  const next = new Map<string, number>();
  for (const note of notes) {
    if (!selectedIds.has(note.id)) {
      continue;
    }
    next.set(note.id, fitPitchToScale(note.pitch, tonic, scaleType));
  }
  return next;
}
