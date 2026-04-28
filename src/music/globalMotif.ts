import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

export interface GlobalMotif {
  intervals: number[];
  rhythm: number[];
  rhythmPattern: number[];
  lengthBeats: number;
  rootPitchClass: number;
  seed: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function generateGlobalMotif(seed: string): GlobalMotif {
  const intervals = generateMelodicIntervals(seed);
  const rhythm = generateRhythmPattern(seed);
  const rootPitchClass = determineRootPitchClass(seed);

  return {
    intervals,
    rhythm,
    rhythmPattern: rhythm,
    lengthBeats: rhythm.reduce((sum, value) => sum + value, 0),
    rootPitchClass,
    seed
  };
}

function generateMelodicIntervals(seed: string): number[] {
  const noteCount = Math.max(3, Math.min(5, Math.round(deterministicRange(`${seed}:motif-note-count`, 3, 5))));
  const shapeRoll = deterministicUnit(`${seed}:shape`);
  const shape = shapeRoll < 0.34 ? 'ascending' : shapeRoll < 0.68 ? 'descending' : 'wave';
  const intervals: number[] = [0];

  for (let i = 1; i < noteCount; i += 1) {
    const stepMagnitude = Math.max(1, Math.min(5, Math.round(deterministicRange(`${seed}:step-mag:${i}`, 1, 5))));
    let step = stepMagnitude;
    if (shape === 'descending') {
      step = -stepMagnitude;
    } else if (shape === 'wave') {
      step = i % 2 === 0 ? -stepMagnitude : stepMagnitude;
    }
    const previous = intervals[i - 1] ?? 0;
    intervals.push(clamp(previous + step, -7, 7));
  }

  // Force recognizable closure: final note resolves toward root (<=2 semitones away)
  const final = intervals[intervals.length - 1] ?? 0;
  if (Math.abs(final) > 2) {
    intervals[intervals.length - 1] = final > 0 ? 2 : -2;
  }

  return intervals.map((value, index) => {
    if (index === 0) return 0;
    const prev = intervals[index - 1] ?? 0;
    const jump = value - prev;
    if (Math.abs(jump) <= 5) return value;
    return prev + (jump > 0 ? 5 : -5);
  });
}

function generateRhythmPattern(seed: string): number[] {
  const targetLength = Math.round(deterministicRange(`${seed}:rhythm-length-beats`, 2, 4));
  const noteCount = Math.max(3, Math.min(5, Math.round(deterministicRange(`${seed}:rhythm-note-count`, 3, 5))));
  const pattern: number[] = [];
  let consumed = 0;

  for (let i = 0; i < noteCount; i += 1) {
    const remainingSlots = noteCount - i;
    const remainingBeats = Math.max(0.5 * remainingSlots, targetLength - consumed);
    const maxAllowed = Math.max(0.5, remainingBeats - 0.5 * (remainingSlots - 1));
    const duration = deterministicUnit(`${seed}:rhythm:${i}`) > 0.6
      ? 1
      : deterministicUnit(`${seed}:rhythm-long:${i}`) > 0.75
        ? 2
        : 0.5;
    const snapped = clamp(duration, 0.5, maxAllowed);
    pattern.push(snapped);
    consumed += snapped;
  }

  const total = pattern.reduce((sum, value) => sum + value, 0);
  const delta = targetLength - total;
  if (Math.abs(delta) > 0.001) {
    const lastIndex = pattern.length - 1;
    const last = pattern[lastIndex] ?? 1;
    pattern[lastIndex] = clamp(last + delta, 0.5, 2);
  }

  return pattern;
}

function determineRootPitchClass(seed: string): number {
  return Math.floor(deterministicRange(`${seed}:root-pitch`, 0, 12));
}

export function getMotifPitch(
  motif: GlobalMotif,
  index: number,
  rootMidi: number,
  octaveShift: number = 0
): number {
  const interval = motif.intervals[index % motif.intervals.length] ?? 0;
  return clamp(rootMidi + interval + (octaveShift * 12), 36, 96);
}

export function getMotifRhythm(
  motif: GlobalMotif,
  index: number
): number {
  const source = motif.rhythm.length > 0 ? motif.rhythm : motif.rhythmPattern;
  return source[index % source.length] ?? 0.5;
}

export function getMotifRhythmAtBar(
  motif: GlobalMotif,
  barPosition: number,
  beatsPerBar: number = 4
): number[] {
  const result: number[] = [];
  let accumulatedBeats = 0;
  const source = motif.rhythm.length > 0 ? motif.rhythm : motif.rhythmPattern;
  
  for (let i = 0; i < source.length; i++) {
    const rhythmValue = source[i];
    if (rhythmValue === undefined) continue;
    const beatPosition = barPosition * beatsPerBar + accumulatedBeats;
    
    if (beatPosition >= barPosition * beatsPerBar && beatPosition < (barPosition + 1) * beatsPerBar) {
      result.push(beatPosition - (barPosition * beatsPerBar));
    }
    
    accumulatedBeats += rhythmValue;
  }
  
  return result;
}

export function transposeMotif(motif: GlobalMotif, semitones: number): GlobalMotif {
  return {
    ...motif,
    intervals: motif.intervals.map(i => i + semitones),
    rootPitchClass: (motif.rootPitchClass + semitones) % 12
  };
}

export function invertMotif(motif: GlobalMotif): GlobalMotif {
  const maxInterval = Math.max(...motif.intervals);
  return {
    ...motif,
    intervals: motif.intervals.map(i => maxInterval - i)
  };
}

export function retrogradeMotif(motif: GlobalMotif): GlobalMotif {
  return {
    ...motif,
    intervals: [...motif.intervals].reverse()
  };
}