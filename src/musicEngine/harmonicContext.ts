import type { ArrangementSection } from '../common/types';
import type { GlobalMotif } from '../music/globalMotif';
import {
  deterministicUnit,
  deterministicRange,
} from './grooveHumanizer';
import { voiceLead } from '../music/productionMidi';
import { getSectionEnergy } from './arrangementSectionEnergy';

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10];

const STANDARD_BEATS: number[] = [
  1.0, 0.6, 0.85, 0.55, 0.95, 0.5, 0.8, 0.45,
  0.9, 0.55, 0.75, 0.5, 0.85, 0.45, 0.7, 0.4,
];
const BACKBEAT_BEATS: number[] = [
  0.8, 0.55, 0.7, 0.5, 1.0, 0.55, 0.75, 0.45,
  0.85, 0.5, 0.7, 0.45, 1.0, 0.5, 0.7, 0.4,
];
const SYNCOPATED_BEATS: number[] = [
  0.9, 0.45, 0.75, 0.6, 0.7, 0.85, 0.55, 0.65,
  0.85, 0.5, 0.8, 0.55, 0.65, 0.75, 0.5, 0.7,
];
const FOUR_ON_FLOOR_BEATS: number[] = [
  1.0, 0.65, 0.8, 0.6, 1.0, 0.6, 0.75, 0.55,
  1.0, 0.6, 0.8, 0.55, 1.0, 0.55, 0.75, 0.5,
];

function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

function parseChordPitchClasses(symbol: string, tonic: string, isMinor: boolean): number[] {
  const match = symbol.trim().match(
    /^([A-G](?:#|b)?)(maj9|maj7|maj|min|dim7|dim|aug|m11|m9|m7|m|sus4|sus2|add9|add|11|13|9|7)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i
  );
  const fallbackRoot = NOTE_TO_SEMITONE[tonic] ?? 0;

  if (!match) {
    return [fallbackRoot, (fallbackRoot + (isMinor ? 3 : 4)) % 12, (fallbackRoot + 7) % 12];
  }

  const [, rootToken = tonic, qualityToken, , slashToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootPc = NOTE_TO_SEMITONE[rootName] ?? fallbackRoot;
  const quality = (qualityToken ?? '').toLowerCase();

  let intervals: number[];
  let isMinorQuality = false;
  let hasSeventh = false;

  if (quality === 'dim7') {
    intervals = [0, 3, 6, 9];
    hasSeventh = true;
  } else if (quality === 'dim') {
    intervals = [0, 3, 6];
  } else if (quality === 'aug') {
    intervals = [0, 4, 8];
  } else if (quality === 'sus2') {
    intervals = [0, 2, 7];
  } else if (quality === 'sus4') {
    intervals = [0, 5, 7];
  } else if (quality === 'min' || quality === 'm' || quality === 'm7' || quality === 'm9' || quality === 'm11') {
    intervals = [0, 3, 7];
    isMinorQuality = true;
    if (quality === 'm7' || quality === 'm9' || quality === 'm11') hasSeventh = true;
  } else if (quality === 'maj' || quality === 'maj7' || quality === 'maj9') {
    intervals = [0, 4, 7];
    if (quality === 'maj7' || quality === 'maj9') hasSeventh = true;
  } else if (quality === '7' || quality === '9' || quality === '11' || quality === '13') {
    intervals = [0, 4, 7];
    hasSeventh = true;
  } else {
    intervals = [0, isMinor ? 3 : 4, 7];
  }

  const pitchClasses = intervals.map((i) => (rootPc + i) % 12);

  if (hasSeventh && !pitchClasses.includes((rootPc + 10) % 12) && !pitchClasses.includes((rootPc + 11) % 12)) {
    pitchClasses.push((rootPc + (isMinorQuality ? 10 : 11)) % 12);
  }
  if (quality === 'm9' || quality === '9') {
    pitchClasses.push((rootPc + 14) % 12);
  }
  if (quality === 'm11' || quality === '11') {
    pitchClasses.push((rootPc + 17) % 12);
  }
  if (quality === '13') {
    pitchClasses.push((rootPc + 21) % 12);
  }
  if (quality === 'add9' || quality === 'add') {
    pitchClasses.push((rootPc + 14) % 12);
  }

  if (slashToken) {
    const slashName = slashToken[0]?.toUpperCase() + slashToken.slice(1);
    const slashPc = NOTE_TO_SEMITONE[slashName];
    if (slashPc !== undefined && !pitchClasses.includes(slashPc)) {
      pitchClasses.push(slashPc);
    }
  }

  return [...new Set(pitchClasses)];
}

function midiFromPc(pc: number, octave: number): number {
  return 12 * (octave + 1) + pc;
}

function candidatePitches(pitchClasses: number[], minMidi: number, maxMidi: number): number[] {
  const result: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    if (pitchClasses.includes(pitchClass(m))) {
      result.push(m);
    }
  }
  return result;
}

function scaleDegreeOfMidi(midi: number, scalePc: number[]): number {
  const pc = pitchClass(midi);
  const idx = scalePc.indexOf(pc);
  return idx >= 0 ? idx + 1 : 0;
}

function chooseNearest(candidates: number[], reference: number, seed: string): number {
  if (candidates.length === 0) return reference;
  return [...candidates].sort((a, b) => {
    const da = Math.abs(a - reference);
    const db = Math.abs(b - reference);
    if (da !== db) return da - db;
    return deterministicUnit(`${seed}:${a}:${b}`) > 0.5 ? 1 : -1;
  })[0] ?? candidates[0]!;
}

export interface HarmonicContext {
  readonly section: ArrangementSection;
  readonly barStart: number;
  readonly barLength: number;
  readonly key: { tonic: string; isMinor: boolean };
  readonly chordProgression: readonly string[];
  readonly scalePitchClasses: number[];
  readonly energy: number;
  readonly intensity: number;
  readonly motif: GlobalMotif | null;

  chordSymbolAt(time: number): string;
  chordTonesAt(time: number, octave?: number): number[];
  chordRootMidiAt(time: number, octave?: number): number;
  chordBassMidiAt(time: number, octave?: number): number;
  chordExtensionsAt(time: number): number[];
  isChordTone(midi: number, time: number): boolean;
  scaleDegree(midi: number): number;
  getScaleNotes(minMidi?: number, maxMidi?: number): number[];

  voiceLead(notes: number[], style?: 'smooth' | 'open' | 'cluster'): number[];
  resetVoiceLeading(): void;

  beatWeight(sixteenth: number): number;
  tensionAt(time: number): number;
  isTransitionBar(bar: number): boolean;

  randomChordTone(time: number, seed: string): number;
  randomScaleNote(range: [number, number], seed: string): number;
}

const FALLBACK_TONIC = 'C';
const DEFAULT_OCTAVE = 4;

export function createHarmonicContext(params: {
  section: ArrangementSection;
  barStart: number;
  barLength: number;
  key: { tonic: string; isMinor: boolean };
  chordProgression: readonly string[];
  intensity: number;
  motif?: GlobalMotif | null;
  seed: string;
}): HarmonicContext {
  const {
    section,
    barStart,
    barLength,
    key,
    chordProgression,
    intensity,
    motif = null,
    seed: ctxSeed,
  } = params;

  const energy = getSectionEnergy(section);

  const tonic = key.tonic || FALLBACK_TONIC;
  const rootPc = NOTE_TO_SEMITONE[tonic] ?? 0;
  const scaleIntervals = key.isMinor ? MINOR_SCALE_INTERVALS : MAJOR_SCALE_INTERVALS;
  const scalePc = scaleIntervals.map((i) => (rootPc + i) % 12);

  const cpLen = Math.max(chordProgression.length, 1);
  const tonicFallback = key.isMinor ? `${tonic}m7` : `${tonic}maj7`;

  let voiceLeadPrev: number[] | null = null;

  // Pre-compute tension per bar for the section
  const tensionCurve: number[] = [];
  for (let b = 0; b < barLength; b++) {
    const globalBar = barStart + b;
    const phase = (b / Math.max(1, barLength));
    const towardEnd = phase;

    // Build tension toward section end (transition to next section)
    let tension = 0;
    if (section === 'build') {
      tension = 0.3 + 0.7 * towardEnd;
    } else if (section === 'verse') {
      tension = towardEnd > 0.6 ? (towardEnd - 0.6) * 2.5 * 0.5 : 0.1;
    } else if (section === 'chorus') {
      tension = 0; // release
    } else if (section === 'bridge') {
      tension = 0.2 + 0.4 * towardEnd;
    } else if (section === 'intro') {
      tension = 0.5 * towardEnd;
    } else if (section === 'break') {
      tension = 0;
    } else {
      tension = 0.15 * towardEnd;
    }
    tension += intensity * 0.15;
    tensionCurve.push(Math.min(1, Math.max(0, tension)));
  }

  function chordSymbolAt(time: number): string {
    const barOffset = Math.floor(Math.max(0, time - (barStart - 1)));
    const idx = barOffset % cpLen;
    return chordProgression[idx] ?? chordProgression[0] ?? tonicFallback;
  }

  function chordTonesAt(time: number, octave: number = DEFAULT_OCTAVE): number[] {
    const sym = chordSymbolAt(time);
    const pcs = parseChordPitchClasses(sym, tonic, key.isMinor);
    const midiNotes = [...new Set(pcs.map((pc) => midiFromPc(pc, octave)))].sort((a, b) => a - b);
    return midiNotes;
  }

  function chordRootMidiAt(time: number, octave: number = DEFAULT_OCTAVE): number {
    const sym = chordSymbolAt(time);
    const match = sym.trim().match(/^([A-G](?:#|b)?)/i);
    const rootName = match?.[1] ? match[1][0]!.toUpperCase() + match[1].slice(1) : tonic;
    const semitone = NOTE_TO_SEMITONE[rootName] ?? NOTE_TO_SEMITONE[tonic] ?? 0;
    return midiFromPc(semitone, octave);
  }

  function chordBassMidiAt(time: number, octave: number = DEFAULT_OCTAVE): number {
    const sym = chordSymbolAt(time);
    const slashMatch = sym.trim().match(/\/([A-G](?:#|b)?)$/);
    const bassName = slashMatch?.[1];
    if (bassName) {
      const semitone = NOTE_TO_SEMITONE[bassName] ?? 0;
      return midiFromPc(semitone, octave);
    }
    return chordRootMidiAt(time, octave);
  }

  function chordExtensionsAt(time: number): number[] {
    const sym = chordSymbolAt(time);
    const pcs = parseChordPitchClasses(sym, tonic, key.isMinor);
    const triad = chordTonesAt(time, DEFAULT_OCTAVE);
    const triadPcs = triad.map(pitchClass);
    return pcs.filter((pc) => !triadPcs.includes(pc));
  }

  function isChordTone(midi: number, time: number): boolean {
    const sym = chordSymbolAt(time);
    const pcs = parseChordPitchClasses(sym, tonic, key.isMinor);
    return pcs.includes(pitchClass(midi));
  }

  function scaleDegree(midi: number): number {
    return scaleDegreeOfMidi(midi, scalePc);
  }

  function getScaleNotes(minMidi: number = 48, maxMidi: number = 96): number[] {
    return candidatePitches(scalePc, minMidi, maxMidi);
  }

  function voiceLeadFn(notes: number[], style: 'smooth' | 'open' | 'cluster' = 'smooth'): number[] {
    const registerMid = notes.length > 0
      ? notes.reduce((s, n) => s + n, 0) / notes.length
      : 60;
    const led = voiceLead(voiceLeadPrev, notes, registerMid, style);
    voiceLeadPrev = led.slice().sort((a, b) => a - b);
    return led;
  }

  function resetVoiceLeading(): void {
    voiceLeadPrev = null;
  }

  function beatWeight(sixteenth: number): number {
    const idx = Math.max(0, Math.min(Math.round(sixteenth), STANDARD_BEATS.length - 1));
    return STANDARD_BEATS[idx] ?? 0.5;
  }

  function tensionAt(time: number): number {
    const barOffset = Math.floor(Math.max(0, time - (barStart - 1)));
    if (barOffset < 0 || barOffset >= tensionCurve.length) return 0;
    return tensionCurve[barOffset] ?? 0;
  }

  function isTransitionBar(bar: number): boolean {
    const barOffset = bar - barStart;
    return barOffset >= barLength - 2 && barOffset < barLength;
  }

  function randomChordTone(time: number, seed: string): number {
    const tones = chordTonesAt(time, DEFAULT_OCTAVE);
    if (tones.length === 0) return midiFromPc(scalePc[0] ?? 0, DEFAULT_OCTAVE);
    const idx = Math.floor(deterministicUnit(`${seed}:rct`) * tones.length);
    return tones[idx] ?? tones[0]!;
  }

  function randomScaleNote(range: [number, number], seed: string): number {
    const notes = getScaleNotes(range[0], range[1]);
    if (notes.length === 0) return range[0];
    const idx = Math.floor(deterministicUnit(`${seed}:rsn`) * notes.length);
    return notes[idx] ?? notes[0]!;
  }

  return {
    section,
    barStart,
    barLength,
    key,
    chordProgression,
    scalePitchClasses: scalePc,
    energy,
    intensity,
    motif,

    chordSymbolAt,
    chordTonesAt,
    chordRootMidiAt,
    chordBassMidiAt,
    chordExtensionsAt,
    isChordTone,
    scaleDegree,
    getScaleNotes,

    voiceLead: voiceLeadFn,
    resetVoiceLeading,

    beatWeight,
    tensionAt,
    isTransitionBar,

    randomChordTone,
    randomScaleNote,
  };
}
