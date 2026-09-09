import type { SongIntent, Phrase, PhraseNote, ContourType, MotifSignature, SectionHarmonyPlan } from '../types';
import { deterministicInt, deterministicPick, deterministicUnit, deterministicRange } from '../prng';

// ---------------------------------------------------------------------------
// Contour shapes — guides melodic movement with musical intention
// ---------------------------------------------------------------------------

const CONTOUR_SHAPES: Record<ContourType, (phase: number) => number> = {
  ascending:  (p) => p * 7,
  descending: (p) => (1 - p) * 7,
  arch:       (p) => Math.sin(p * Math.PI) * 7,
  wave:       (p) => Math.sin(p * Math.PI * 2) * 5,
  jagged:     (p) => (p < 0.5 ? p * 2 : (1 - p) * 2) * 7 * (Math.floor(p * 4) % 2 === 0 ? 1 : -0.6),
};

const SECTION_OCTAVE_OFFSETS: Record<string, number> = {
  intro: 0, verse: 0, pre_chorus: 0, chorus: 1, bridge: 0,
  build: 0, break: -1, drop: 1, interlude: -1, outro: -1,
};

const SECTION_DENSITY_MULTIPLIERS: Record<string, number> = {
  intro: 0.5, verse: 0.8, pre_chorus: 1.0, chorus: 1.4, bridge: 0.6,
  build: 1.1, break: 0.3, drop: 1.5, interlude: 0.4, outro: 0.5,
};

// ---------------------------------------------------------------------------
// Rhythmic phrase templates — musical patterns, not random durations
// ---------------------------------------------------------------------------

const RHYTHMIC_PHRASES: number[][] = [
  [1, 1, 0.5, 0.5, 1],           // steady 8th variation
  [0.5, 0.5, 1, 0.5, 0.5, 1],   // syncopated feel
  [1.5, 0.5, 1, 1],             // dotted feel
  [2, 1, 0.5, 0.5],             // long-short
  [0.5, 1.5, 1, 1],             // anticipation
  [1, 0.5, 0.5, 0.5, 0.5, 1],  // active middle
  [2, 2],                        // half notes (sparse)
  [1, 1, 2],                     // simple resolution
  [0.5, 0.5, 0.5, 0.5, 2],     // run to rest
  [1.5, 0.5, 1.5, 0.5],         // dotted groove
  [1, 0.5, 1, 0.5, 1],          // swing feel
  [0.5, 0.5, 1, 1, 0.5, 0.5],  // balanced movement
];

// ---------------------------------------------------------------------------
// Interval constraints for singability
// ---------------------------------------------------------------------------

const SINGABLE_INTERVALS_STEP = [-2, -1, 1, 2]; // stepwise motion (most common)
const SINGABLE_INTERVALS_LEAP = [-5, -4, -3, 3, 4, 5, 7]; // leaps (less common)
const SINGABLE_INTERVALS_REPEAT = [-1, 0, 0, 1]; // repetition/neighbor (for hooks)

function pickInterval(phase: number, contour: ContourType, tension: number, seed: string): number {
  const contourTarget = CONTOUR_SHAPES[contour](phase);
  const probability = deterministicUnit(seed);

  if (probability < 0.55) {
    // 55% stepwise — creates smooth, singable lines
    const step = deterministicPick(`${seed}:step`, SINGABLE_INTERVALS_STEP);
    return contourTarget > 0 ? Math.abs(step) : -Math.abs(step);
  } else if (probability < 0.80) {
    // 25% repeat/neighbor — creates memorable hooks
    return deterministicPick(`${seed}:rep`, SINGABLE_INTERVALS_REPEAT);
  } else {
    // 20% leap — creates drama and tension
    const leap = deterministicPick(`${seed}:leap`, SINGABLE_INTERVALS_LEAP);
    return tension > 0.6 ? leap : Math.sign(leap) * Math.min(Math.abs(leap), 4);
  }
}

function snapToScale(pitch: number, scale: number[]): number {
  if (scale.length === 0) return pitch;
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12);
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

/** Snap pitch to nearest chord tone (preferring root/3rd/5th pitch classes). */
function snapToChordTone(pitch: number, chordNotes: number[]): number {
  if (chordNotes.length === 0) return pitch;
  const pcs = [...new Set(chordNotes.map((n) => ((n % 12) + 12) % 12))];
  const pc = ((pitch % 12) + 12) % 12;
  const octave = Math.floor(pitch / 12);
  if (pcs.includes(pc)) return pitch;

  let closest = pcs[0] ?? 0;
  let minDist = 12;
  for (const c of pcs) {
    const dist = Math.min(Math.abs(pc - c), 12 - Math.abs(pc - c));
    if (dist < minDist) {
      minDist = dist;
      closest = c;
    }
  }
  return octave * 12 + closest;
}

function isStrongBeat(beatInSection: number): boolean {
  const beatInBar = ((beatInSection % 4) + 4) % 4;
  return beatInBar < 0.01 || Math.abs(beatInBar - 2) < 0.01;
}

function chordNotesAtBeat(harmonicPlan: SectionHarmonyPlan | undefined, beatInSection: number): number[] {
  if (!harmonicPlan) return [];
  const bar = Math.max(0, Math.floor(beatInSection / 4));
  const chord = harmonicPlan.progression.chords[bar] ?? harmonicPlan.progression.chords[0];
  return chord?.chordNotes ?? [];
}

// ---------------------------------------------------------------------------
// Phrase breathing — intelligent rests between musical ideas
// ---------------------------------------------------------------------------

function shouldInsertRest(phraseIndex: number, beatInPhrase: number, totalBeats: number, energy: number, seed: string): boolean {
  if (energy > 0.85) return false; // High energy sections rarely rest
  const isEndOfPhrase = beatInPhrase > totalBeats * 0.75;
  if (isEndOfPhrase && deterministicUnit(`${seed}:rest-end`) < 0.4) return true;
  if (deterministicUnit(`${seed}:rest-mid`) < 0.15 * (1 - energy)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Build a musically intentional phrase
// ---------------------------------------------------------------------------

function buildMusicalPhrase(
  motif: MotifSignature,
  basePitch: number,
  startBeat: number,
  contour: ContourType,
  scale: number[],
  energy: number,
  phraseBeats: number,
  seed: string,
  harmonicPlan?: SectionHarmonyPlan,
): Phrase {
  const notes: PhraseNote[] = [];
  let currentBeat = startBeat;
  let currentPitch = basePitch;
  const targetEndBeat = startBeat + phraseBeats;

  // Select rhythmic template based on energy
  const rhythmPool = energy > 0.7
    ? RHYTHMIC_PHRASES.filter((_, i) => i < 6 || i > 7) // avoid sparse patterns
    : energy < 0.4
      ? RHYTHMIC_PHRASES.filter((_, i) => i >= 6) // use sparse patterns
      : RHYTHMIC_PHRASES;

  const rhythmTemplate = deterministicPick(`${seed}:rhythm`, rhythmPool.length > 0 ? rhythmPool : RHYTHMIC_PHRASES);

  let noteIndex = 0;
  let rhythmIndex = 0;

  while (currentBeat < targetEndBeat - 0.25) {
    const phase = (currentBeat - startBeat) / phraseBeats;
    const duration = rhythmTemplate[rhythmIndex % rhythmTemplate.length] ?? 1;

    // Check if we should rest for breathing space
    if (shouldInsertRest(noteIndex, currentBeat - startBeat, phraseBeats, energy, `${seed}:rest-${noteIndex}`)) {
      currentBeat += duration;
      rhythmIndex++;
      noteIndex++;
      continue;
    }

    // Calculate interval using motif signature + contour guidance
    let interval: number;
    if (noteIndex < motif.intervals.length) {
      interval = motif.intervals[noteIndex] ?? 0;
      // Blend motif interval with contour direction
      const contourDirection = CONTOUR_SHAPES[contour](phase) > CONTOUR_SHAPES[contour](Math.max(0, phase - 0.1)) ? 1 : -1;
      if (Math.sign(interval) !== contourDirection && deterministicUnit(`${seed}:blend-${noteIndex}`) < 0.4) {
        interval = Math.sign(contourDirection) * Math.abs(interval);
      }
    } else {
      interval = pickInterval(phase, contour, energy, `${seed}:int-${noteIndex}`);
    }

    currentPitch += interval;

    // Keep melody in singable range (C3 to C6)
    if (currentPitch < 48) currentPitch = 48 + (currentPitch % 12);
    if (currentPitch > 84) currentPitch = 72 + (currentPitch % 12);

    let snapped = snapToScale(currentPitch, scale);
    // Strong beats prefer chord tones so melody agrees with harmony
    if (isStrongBeat(currentBeat)) {
      const chordNotes = chordNotesAtBeat(harmonicPlan, currentBeat);
      if (chordNotes.length > 0) {
        snapped = snapToChordTone(snapped, chordNotes);
      }
    }
    currentPitch = snapped;

    // Velocity with phrase-level dynamics
    const phraseArc = Math.sin(phase * Math.PI); // natural phrase arc
    const baseVel = 0.6 + energy * 0.2;
    const velocity = Math.min(1, baseVel + phraseArc * 0.15 + deterministicRange(`${seed}:vel-${noteIndex}`, -0.05, 0.08));

    // Articulation: sometimes shorten notes for expressiveness
    const articulation = deterministicUnit(`${seed}:artic-${noteIndex}`) < 0.2 ? 0.7 : 0.9;
    const actualDuration = Math.max(0.1, duration * articulation);

    notes.push({
      pitch: snapped,
      startBeat: currentBeat,
      duration: actualDuration,
      velocity,
    });

    currentBeat += duration;
    rhythmIndex++;
    noteIndex++;
  }

  return {
    notes,
    contour,
    lengthBars: Math.ceil(phraseBeats / 4),
  };
}

// ---------------------------------------------------------------------------
// Call and response — musical conversation
// ---------------------------------------------------------------------------

function generateCallPhrase(
  motif: MotifSignature,
  basePitch: number,
  startBeat: number,
  scale: number[],
  energy: number,
  phraseBeats: number,
  seed: string,
  harmonicPlan?: SectionHarmonyPlan,
  contourOverride?: ContourType,
): Phrase {
  const contour =
    contourOverride ??
    deterministicPick(`${seed}:call-contour`, ['ascending', 'arch', 'wave'] as ContourType[]);
  return buildMusicalPhrase(motif, basePitch, startBeat, contour, scale, energy, phraseBeats, `${seed}:call`, harmonicPlan);
}

function generateResponsePhrase(
  callPhrase: Phrase,
  motif: MotifSignature,
  basePitch: number,
  startBeat: number,
  scale: number[],
  energy: number,
  phraseBeats: number,
  seed: string,
  harmonicPlan?: SectionHarmonyPlan,
  contourOverride?: ContourType,
): Phrase {
  const inverted: Record<ContourType, ContourType> = {
    ascending: 'descending',
    descending: 'ascending',
    arch: 'wave',
    wave: 'arch',
    jagged: 'arch',
  };
  const contour =
    (contourOverride ? inverted[contourOverride] : undefined) ??
    deterministicPick(`${seed}:resp-contour`, ['descending', 'arch', 'wave'] as ContourType[]);

  // Create a response motif that echoes the call but resolves differently
  const responseIntervals = motif.intervals.map((interval, i) => {
    if (i < 2) return interval; // Start similarly
    // Then diverge
    return deterministicPick(`${seed}:resp-int-${i}`, [-interval, -interval + 1, interval - 2, 0]);
  });

  const responseMotif: MotifSignature = {
    intervals: responseIntervals,
    rhythm: motif.rhythm,
    length: motif.length,
  };

  // Response resolves toward the tonic
  const resolveOffset = deterministicPick(`${seed}:resolve`, [0, -2, 2]);
  return buildMusicalPhrase(responseMotif, basePitch + resolveOffset, startBeat, contour, scale, energy, phraseBeats, `${seed}:resp`, harmonicPlan);
}

// ---------------------------------------------------------------------------
// Motif variation — thematic development across sections
// ---------------------------------------------------------------------------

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
      return {
        intervals: motif.intervals.map(i => -i),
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
        rhythm: motif.rhythm.map(d => d * 1.5),
        length: motif.length,
      };
    }
    case 'diminution': {
      return {
        intervals: [...motif.intervals],
        rhythm: motif.rhythm.map(d => d * 0.75),
        length: motif.length,
      };
    }
    case 'ornament': {
      const ornamented: number[] = [];
      for (const interval of motif.intervals) {
        ornamented.push(interval);
        if (deterministicUnit(`${seed}:orn-${ornamented.length}`) < 0.3) {
          ornamented.push(deterministicPick(`${seed}:orn-note-${ornamented.length}`, [-1, 1, -2, 2]));
        }
      }
      return {
        intervals: ornamented.slice(0, motif.length + 2),
        rhythm: motif.rhythm.map(d => d * 0.8),
        length: Math.min(ornamented.length, motif.length + 2),
      };
    }
    default:
      return { ...motif };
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
  if (occurrence === 0) return motif; // First occurrence: use original motif for memorability

  const variationTypes = ['sequence', 'inversion', 'retrograde', 'fragment', 'augmentation', 'diminution', 'ornament'];

  // Chorus motifs stay close to original for hook reinforcement
  const maxVariations = sectionType === 'chorus' ? 1 : Math.min(occurrence, 2);

  let current = { ...motif };
  for (let i = 0; i < maxVariations; i++) {
    const vt = deterministicPick(`${seed}:var-type-${sectionType}-${occurrence}-${i}`, variationTypes);
    current = generateVariation(current, `${seed}:var-${i}`, vt);
  }

  return current;
}

// ---------------------------------------------------------------------------
// Section phrase generation — the main melody generation entry point
// ---------------------------------------------------------------------------

export interface MelodyPhraseOptions {
  contour?: ContourType;
  phraseLengthBars?: 2 | 4;
  repetitionVsVariation?: number;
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
  harmonicPlan?: SectionHarmonyPlan,
  expressive?: MelodyPhraseOptions,
): Phrase[] {
  const phrases: Phrase[] = [];
  const octaveOffset = SECTION_OCTAVE_OFFSETS[sectionType] ?? 0;
  const actualBase = basePitch + octaveOffset * 12;
  const sectionDensity = SECTION_DENSITY_MULTIPLIERS[sectionType] ?? 1.0;

  const totalBeats = sectionLength * 4;
  const phraseBeats = (expressive?.phraseLengthBars === 4 ? 4 : 2) * 4;
  let currentBeat = 0;
  let phraseIndex = 0;
  const sectionOccurrence = Math.floor(deterministicUnit(`${seed}:occurrence`) * 3);
  const contour = expressive?.contour;
  const keepHook = (expressive?.repetitionVsVariation ?? 0.5) > 0.65 &&
    (sectionType === 'chorus' || sectionType === 'drop');

  const effectiveDensity = sectionDensity * densityMul;

  while (currentBeat < totalBeats - 2) {
    const isCall = phraseIndex % 2 === 0;
    const adjustedMotif = keepHook
      ? motif
      : generateSectionMotif(
          motif, sectionType, sectionOccurrence + Math.floor(phraseIndex / 4),
          actualBase, scale, `${seed}:phrase-${phraseIndex}`
        );

    // Add phrase breathing: sometimes skip a phrase slot for musical space
    if (effectiveDensity < 0.7 && phraseIndex > 0 && deterministicUnit(`${seed}:skip-${phraseIndex}`) < (1 - effectiveDensity) * 0.4) {
      currentBeat += phraseBeats;
      phraseIndex++;
      continue;
    }

    const energy = sectionDensity * 0.7 + (phraseIndex / (totalBeats / phraseBeats)) * 0.3;

    if (isCall) {
      const phrase = generateCallPhrase(
        adjustedMotif, actualBase + 12 * octave, currentBeat, scale, energy, phraseBeats, `${seed}:call-${phraseIndex}`, harmonicPlan, contour
      );
      phrases.push(phrase);
      currentBeat += phraseBeats;
    } else {
      const callPhrase = phrases[phrases.length - 1];
      if (callPhrase) {
        const phrase = generateResponsePhrase(
          callPhrase, adjustedMotif, actualBase + 12 * octave, currentBeat, scale, energy, phraseBeats, `${seed}:resp-${phraseIndex}`, harmonicPlan, contour
        );
        phrases.push(phrase);
        currentBeat += phraseBeats;
      } else {
        const phrase = generateCallPhrase(
          adjustedMotif, actualBase + 12 * octave, currentBeat, scale, energy, phraseBeats, `${seed}:fb-${phraseIndex}`, harmonicPlan, contour
        );
        phrases.push(phrase);
        currentBeat += phraseBeats;
      }
    }
    phraseIndex++;
  }

  return phrases;
}

// ---------------------------------------------------------------------------
// Utility exports
// ---------------------------------------------------------------------------

export function phrasesToNotes(phrases: Phrase[]): PhraseNote[] {
  const allNotes: PhraseNote[] = [];
  for (const phrase of phrases) {
    allNotes.push(...phrase.notes);
  }
  return allNotes.sort((a, b) => a.startBeat - b.startBeat);
}

export function buildMotifSignature(seed: string, length?: number): MotifSignature {
  const len = length ?? deterministicInt(`${seed}:motif-len`, 4, 8);
  const intervals: number[] = [];
  let cumulative = 0;

  for (let i = 0; i < len; i++) {
    const step = pickInterval(i / len, 'arch', 0.5, `${seed}:gen-int-${i}`);
    if (Math.abs(cumulative + step) <= 8) {
      intervals.push(step);
      cumulative += step;
    } else {
      const correction = cumulative > 0 ? -1 : 1;
      intervals.push(correction);
      cumulative += correction;
    }
  }

  const rhythmTemplate = deterministicPick(`${seed}:gen-rhythm`, RHYTHMIC_PHRASES);
  const rhythm = rhythmTemplate.slice(0, len);
  while (rhythm.length < len) {
    rhythm.push(deterministicPick(`${seed}:ext-rhythm-${rhythm.length}`, [0.5, 1, 1, 1.5]));
  }

  return {
    intervals,
    rhythm,
    length: len,
  };
}
