import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

export interface GlobalMotif {
  intervals: number[];
  rhythmPattern: number[];
  rootPitchClass: number;
  seed: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function generateGlobalMotif(seed: string): GlobalMotif {
  const intervals = generateMelodicIntervals(seed);
  const rhythmPattern = generateRhythmPattern(seed);
  const rootPitchClass = determineRootPitchClass(seed);

  return {
    intervals,
    rhythmPattern,
    rootPitchClass,
    seed
  };
}

function generateMelodicIntervals(seed: string): number[] {
  const intervals: number[] = [0];
  
  const secondInterval = Math.floor(deterministicRange(`${seed}:interval-2`, 2, 6));
  intervals.push(secondInterval);
  
  const thirdInterval = Math.floor(deterministicRange(`${seed}:interval-3`, 5, 10));
  intervals.push(thirdInterval);
  
  if (deterministicUnit(`${seed}:four-note`) > 0.6) {
    const fourthInterval = Math.floor(deterministicRange(`${seed}:interval-4`, 9, 13));
    intervals.push(fourthInterval);
  }
  
  return intervals;
}

function generateRhythmPattern(seed: string): number[] {
  const pattern: number[] = [1];
  
  const patternLength = Math.floor(deterministicRange(`${seed}:rhythm-length`, 4, 8));
  
  for (let i = 1; i < patternLength; i++) {
    const useExisting = deterministicUnit(`${seed}:rhythm-use:${i}`) > 0.4;
    
    if (useExisting && pattern.length >= 2) {
      const existingIndex = Math.floor(deterministicRange(`${seed}:rhythm-pick:${i}`, 0, pattern.length));
      const existingValue = pattern[existingIndex];
      pattern.push(existingValue ?? 0.5);
    } else {
      const newDuration = deterministicRange(`${seed}:rhythm-new:${i}`, 0.25, 1.5);
      pattern.push(clamp(Math.round(newDuration * 4) / 4, 0.25, 1.5));
    }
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
  return motif.rhythmPattern[index % motif.rhythmPattern.length] ?? 0.5;
}

export function getMotifRhythmAtBar(
  motif: GlobalMotif,
  barPosition: number,
  beatsPerBar: number = 4
): number[] {
  const result: number[] = [];
  let accumulatedBeats = 0;
  
  for (let i = 0; i < motif.rhythmPattern.length; i++) {
    const rhythmValue = motif.rhythmPattern[i];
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