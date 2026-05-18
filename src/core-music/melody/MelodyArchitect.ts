import type { SongIntent, Phrase, PhraseNote, ContourType, MotifSignature } from '../types';
import { deterministicInt, deterministicPick, deterministicUnit, deterministicRange } from '../prng';

const CONTOUR_BIASES: Record<ContourType, number[]> = {
  ascending:  [-2, -1, 1, 2, 3, 4, 5],
  descending: [-5, -4, -3, -2, -1, 1, 2],
  arch:       [3, 5, 4, 2, 0, -2, -3],
  wave:       [3, -1, 4, -2, 3, -1, 2],
  jagged:     [-5, 4, -3, 5, -4, 3, -2],
};

const SECTION_OCTAVE_OFFSETS: Record<string, number> = {
  intro: -1, verse: 0, pre_chorus: 0, chorus: 1, bridge: 0,
  build: 0, break: -1, drop: 1, interlude: -1, outro: -1,
};

const SECTION_DENSITY_MULTIPLIERS: Record<string, number> = {
  intro: 0.6, verse: 1.0, pre_chorus: 1.2, chorus: 1.8, bridge: 0.8,
  build: 1.3, break: 0.3, drop: 1.5, interlude: 0.5, outro: 0.6,
};

function generateMotifIntervals(seed: string, length: number): number[] {
  const intervals: number[] = [];
  let direction = deterministicPick(`${seed}:motif-dir`, [1, 1, -1]);
  let lastStep = 0;

  for (let i = 0; i < length; i++) {
    const stepWeight = deterministicUnit(`${seed}:motif-step-${i}`);
    let step: number;
    if (stepWeight < 0.6) {
      step = deterministicPick(`${seed}:stepwise-${i}`, [-2, -1, 1, 2]);
    } else if (stepWeight < 0.85) {
      step = deterministicPick(`${seed}:leap-${i}`, [-5, -4, -3, 3, 4, 5]);
    } else {
      step = deterministicPick(`${seed}:unison-${i}`, [-1, 0, 1]);
    }

    if (lastStep < -2) direction = 1;
    else if (lastStep > 2) direction = -1;
    step = step * direction;
    lastStep = step;
    intervals.push(step);
  }

  return intervals;
}

function generateMotifRhythm(seed: string, length: number): number[] {
  const rhythm: number[] = [];
  for (let i = 0; i < length; i++) {
    const dur = deterministicPick(`${seed}:rhythm-${i}`, [0.25, 0.25, 0.5, 0.5, 1, 2]);
    rhythm.push(dur);
  }
  return rhythm;
}

function intervalsToNotes(
  intervals: number[],
  rhythm: number[],
  basePitch: number,
  startBeat: number,
  contour: ContourType,
  scale: number[],
): PhraseNote[] {
  const notes: PhraseNote[] = [];
  let currentBeat = startBeat;
  let currentPitch = basePitch;
  const bias = CONTOUR_BIASES[contour];

  for (let i = 0; i < intervals.length; i++) {
    const biasIdx = i % bias.length;
    const intervalVal = intervals[i] ?? 0;
    const biasVal = bias[biasIdx] ?? 0;
    const biasedInterval = intervalVal + biasVal * 0.3;
    const intRound = Math.round(biasedInterval);
    currentPitch += intRound;

    const rhythmVal = rhythm[i] ?? 0.5;
    const snapped = snapToScale(currentPitch, scale);
    notes.push({
      pitch: snapped,
      startBeat: currentBeat,
      duration: rhythmVal,
      velocity: 0.7 + deterministicUnit(`${contour}:vel-${i}`) * 0.25,
    });
    currentBeat += rhythmVal;
  }

  return notes;
}

function snapToScale(pitch: number, scale: number[]): number {
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12);
  if (scale.length === 0) return pitch;
  if (scale.includes(pc)) return pitch;

  let closest = scale[0] ?? 0;
  let minDist = 12;
  for (const s of scale) {
    const dist = Math.min(Math.abs(pc - s), 12 - Math.abs(pc - s));
    if (dist < minDist) {
      minDist = dist;
      closest = s;
    }
  }
  return octave * 12 + closest;
}

function buildPhrase(
  motif: MotifSignature,
  basePitch: number,
  startBeat: number,
  contour: ContourType,
  scale: number[],
  seed: string,
): Phrase {
  const notes = intervalsToNotes(motif.intervals, motif.rhythm, basePitch, startBeat, contour, scale);

  const phrase: Phrase = {
    notes,
    contour,
    lengthBars: 4,
  };
  return phrase;
}

function generateCallPhrase(motif: MotifSignature, basePitch: number, startBeat: number, scale: number[], seed: string): Phrase {
  const contour = deterministicPick(`${seed}:call-contour`, ['ascending', 'arch', 'jagged'] as ContourType[]);
  return buildPhrase(motif, basePitch, startBeat, contour, scale, `${seed}:call`);
}

function generateResponsePhrase(
  callPhrase: Phrase,
  basePitch: number, startBeat: number, scale: number[], seed: string
): Phrase {
  const responseIntervals = callPhrase.notes.map(n => {
    const interval = deterministicPick(`${seed}:resp-interval`, [-5, -3, -2, 2, 3, 5]);
    return interval;
  });
  const responseRhythm = callPhrase.notes.map(() =>
    deterministicPick(`${seed}:resp-rhythm`, [0.25, 0.5, 0.5, 1])
  );

  const responseSignature: MotifSignature = {
    intervals: responseIntervals,
    rhythm: responseRhythm,
    length: responseIntervals.length,
  };

  return buildPhrase(responseSignature, basePitch + 2, startBeat, 'descending', scale, `${seed}:response`);
}

function generateVariation(motif: MotifSignature, seed: string, variationType: string): MotifSignature {
  switch (variationType) {
    case 'sequence': {
      const transposition = deterministicPick(`${seed}:seq-trans`, [-3, -2, 2, 3, 5]);
      return {
        intervals: motif.intervals.map(i => i + transposition),
        rhythm: [...motif.rhythm],
        length: motif.length,
      };
    }
    case 'inversion': {
      const first = motif.intervals[0] ?? 0;
      return {
        intervals: motif.intervals.map(i => first - (i - first)),
        rhythm: [...motif.rhythm],
        length: motif.length,
      };
    }
    case 'retrograde': {
      return {
        intervals: [...motif.intervals].reverse(),
        rhythm: [...motif.rhythm].reverse(),
        length: motif.length,
      };
    }
    case 'fragment': {
      const halfLen = Math.max(2, Math.floor(motif.length / 2));
      return {
        intervals: motif.intervals.slice(0, halfLen),
        rhythm: motif.rhythm.slice(0, halfLen),
        length: halfLen,
      };
    }
    case 'augmentation': {
      return {
        intervals: [...motif.intervals],
        rhythm: motif.rhythm.map(d => d * 2),
        length: motif.length,
      };
    }
    case 'diminution': {
      const newRhythm = motif.rhythm.map(d => d / 2);
      return {
        intervals: motif.intervals.filter((_, i) => i % 2 === 0),
        rhythm: newRhythm.filter((_, i) => i % 2 === 0),
        length: Math.ceil(motif.length / 2),
      };
    }
    default: {
      return { ...motif };
    }
  }
}

export function generateSectionMotif(
  motif: MotifSignature,
  sectionType: string,
  occurrence: number,
  basePitch: number,
  scale: number[],
  seed: string,
): MotifSignature {
  let current = { ...motif };

  if (occurrence > 0) {
    const variationTypes = ['sequence', 'inversion', 'retrograde', 'fragment', 'augmentation', 'diminution'];
    const numVariations = Math.min(occurrence, 2);
    for (let i = 0; i < numVariations; i++) {
      const vt = deterministicPick(`${seed}:var-type-${sectionType}-${occurrence}-${i}`, variationTypes);
      current = generateVariation(current, `${seed}:var-${i}`, vt);
    }
  }

  return current;
}

export function generateSectionPhrases(
  sectionType: string,
  sectionLength: number,
  motif: MotifSignature,
  basePitch: number,
  octave: number,
  scale: number[],
  densityMul: number,
  seed: string,
): Phrase[] {
  const phrases: Phrase[] = [];
  const octaveOffset = SECTION_OCTAVE_OFFSETS[sectionType] ?? 0;
  const actualBase = basePitch + octaveOffset * 12;

  const totalBeats = sectionLength * 4;
  const phraseLenBeats = 8;
  let currentBeat = 0;
  let phraseIndex = 0;

  while (currentBeat < totalBeats - 2) {
    const isCall = phraseIndex % 2 === 0;
    const adjustedMotif = generateSectionMotif(motif, sectionType, Math.floor(phraseIndex / 2), actualBase, scale, `${seed}:phrase-${phraseIndex}`);

    if (isCall) {
      const phrase = generateCallPhrase(adjustedMotif, actualBase + 12 * octave, currentBeat, scale, `${seed}:call-${phraseIndex}`);
      phrases.push(phrase);
      currentBeat += phrase.lengthBars * 4;
    } else {
      const callPhrase = phrases[phrases.length - 1];
      if (callPhrase) {
        const phrase = generateResponsePhrase(callPhrase, actualBase + 12 * octave, currentBeat, scale, `${seed}:resp-${phraseIndex}`);
        phrases.push(phrase);
        currentBeat += phrase.lengthBars * 4;
      } else {
        const phrase = generateCallPhrase(adjustedMotif, actualBase + 12 * octave, currentBeat, scale, `${seed}:fallback-${phraseIndex}`);
        phrases.push(phrase);
        currentBeat += phrase.lengthBars * 4;
      }
    }
    phraseIndex++;
  }

  return phrases;
}

export function phrasesToNotes(phrases: Phrase[]): PhraseNote[] {
  const allNotes: PhraseNote[] = [];
  for (const phrase of phrases) {
    allNotes.push(...phrase.notes);
  }
  return allNotes.sort((a, b) => a.startBeat - b.startBeat);
}

export function buildMotifSignature(seed: string, length?: number): MotifSignature {
  const len = length ?? deterministicInt(`${seed}:motif-len`, 4, 8);
  return {
    intervals: generateMotifIntervals(`${seed}:intervals`, len),
    rhythm: generateMotifRhythm(`${seed}:rhythm`, len),
    length: len,
  };
}
