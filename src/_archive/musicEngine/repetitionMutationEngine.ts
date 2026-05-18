/**
 * repetitionMutationEngine.ts
 *
 * Prevents repetition fatigue by mutating patterns every 4 bars:
 * - Slightly alter rhythm
 * - Add/remove ghost notes
 * - Vary voicing
 * - Add fills
 *
 * This is a lightweight post-generation pass that introduces
 * controlled variation while preserving the core groove and harmony.
 */

import type { MidiNoteEvent, ArrangementSection, TrackRole } from '../common/types';
import { deterministicUnit, deterministicRange } from './grooveHumanizer';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MutationConfig {
  genreId: string;
  role: TrackRole;
  section: ArrangementSection;
  barLength: number;
  barStart: number;
  intensity: number;
  seed: string;
  mutationInterval: number; // bars between mutations (default 4)
}

// ---------------------------------------------------------------------------
// Mutation operations
// ---------------------------------------------------------------------------

type Mutation = 'rhythm_shift' | 'ghost_toggle' | 'voicing_vary' | 'fill_add' | 'velocity_boost';

function pickMutation(seed: string, phraseIndex: number): Mutation {
  const roll = deterministicUnit(`${seed}:mutation:${phraseIndex}`);
  if (roll < 0.25) return 'rhythm_shift';
  if (roll < 0.45) return 'ghost_toggle';
  if (roll < 0.65) return 'voicing_vary';
  if (roll < 0.82) return 'fill_add';
  return 'velocity_boost';
}

// ---------------------------------------------------------------------------
// Rhythm shift: slightly nudge note timings within a phrase
// ---------------------------------------------------------------------------

function applyRhythmShift(
  notes: MidiNoteEvent[],
  phraseStartBar: number,
  phraseEndBar: number,
  seed: string,
  phraseIndex: number
): MidiNoteEvent[] {
  const shiftSeed = `${seed}:rhythm:${phraseIndex}`;
  return notes.map((n) => {
    if (n.time < phraseStartBar || n.time >= phraseEndBar) return n;
    const nudge = deterministicRange(`${shiftSeed}:${n.time.toFixed(3)}`, -0.02, 0.03);
    return {
      ...n,
      time: Number((n.time + nudge).toFixed(4)),
    };
  });
}

// ---------------------------------------------------------------------------
// Ghost toggle: add/remove low-velocity notes
// ---------------------------------------------------------------------------

function applyGhostToggle(
  notes: MidiNoteEvent[],
  phraseStartBar: number,
  phraseEndBar: number,
  seed: string,
  phraseIndex: number
): MidiNoteEvent[] {
  const toggleSeed = `${seed}:ghost:${phraseIndex}`;
  const isDrum = notes.some((n) => n.midi >= 36 && n.midi <= 56);

  if (isDrum) {
    const addGhost = deterministicUnit(`${toggleSeed}:add`) > 0.5;
    if (addGhost && phraseEndBar - phraseStartBar >= 1) {
      const ghostTime = phraseStartBar + (deterministicUnit(`${toggleSeed}:time`) * (phraseEndBar - phraseStartBar));
      const ghostMidi = deterministicUnit(`${toggleSeed}:pitch`) > 0.5 ? 38 : 36;
      const existing = notes.find((n) => Math.abs(n.time - ghostTime) < 0.1 && n.midi === ghostMidi);
      if (!existing) {
        return [
          ...notes,
          makeMutationNote(
            ghostMidi,
            ghostTime,
            0.05,
            0.18,
            `${toggleSeed}:new`
          ),
        ];
      }
    }
    const ghostIdx = notes.findIndex(
      (n) =>
        n.time >= phraseStartBar &&
        n.time < phraseEndBar &&
        n.velocity < 0.25
    );
    if (ghostIdx >= 0) {
      return notes.filter((_, i) => i !== ghostIdx);
    }
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Voicing variation: shift some notes by a small interval
// ---------------------------------------------------------------------------

function applyVoicingVariation(
  notes: MidiNoteEvent[],
  phraseStartBar: number,
  phraseEndBar: number,
  seed: string,
  phraseIndex: number
): MidiNoteEvent[] {
  const voicingSeed = `${seed}:voicing:${phraseIndex}`;
  const interval = deterministicUnit(`${voicingSeed}:interval`) > 0.5 ? 2 : -2;

  return notes.map((n) => {
    if (n.time < phraseStartBar || n.time >= phraseEndBar) return n;
    if (deterministicUnit(`${voicingSeed}:apply:${n.time.toFixed(3)}`) < 0.3) {
      return {
        ...n,
        midi: clamp(n.midi + interval, 24, 96),
        pitch: clamp(n.midi + interval, 24, 96),
      };
    }
    return n;
  });
}

// ---------------------------------------------------------------------------
// Velocity boost: bump velocities in this phrase
// ---------------------------------------------------------------------------

function applyVelocityBoost(
  notes: MidiNoteEvent[],
  phraseStartBar: number,
  phraseEndBar: number,
  seed: string,
  phraseIndex: number
): MidiNoteEvent[] {
  const boostSeed = `${seed}:velboost:${phraseIndex}`;
  return notes.map((n) => {
    if (n.time < phraseStartBar || n.time >= phraseEndBar) return n;
    return {
      ...n,
      velocity: clamp(
        n.velocity * deterministicRange(`${boostSeed}:${n.time.toFixed(3)}`, 1.05, 1.2),
        0.08,
        1
      ),
    };
  });
}

// ---------------------------------------------------------------------------
// Main mutation function
// ---------------------------------------------------------------------------

export function applyRepetitionMutation(
  notes: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  config: MutationConfig
): MidiNoteEvent[] {
  if (notes.length < 2) return notes;

  const interval = config.mutationInterval;
  const seed = `${config.seed}:mutate`;

  let result = [...notes];

  for (let phraseStart = 0; phraseStart < barLength; phraseStart += interval) {
    const phraseEnd = Math.min(phraseStart + interval, barLength);
    const phraseIndex = Math.floor(phraseStart / interval);

    if (phraseIndex === 0) continue;

    const phraseBarStart = barStart - 1 + phraseStart;
    const phraseBarEnd = barStart - 1 + phraseEnd;

    const mutation = pickMutation(seed, phraseIndex);

    switch (mutation) {
      case 'rhythm_shift':
        result = applyRhythmShift(result, phraseBarStart, phraseBarEnd, seed, phraseIndex);
        break;
      case 'ghost_toggle':
        result = applyGhostToggle(result, phraseBarStart, phraseBarEnd, seed, phraseIndex);
        break;
      case 'voicing_vary':
        result = applyVoicingVariation(result, phraseBarStart, phraseBarEnd, seed, phraseIndex);
        break;
      case 'velocity_boost':
        result = applyVelocityBoost(result, phraseBarStart, phraseBarEnd, seed, phraseIndex);
        break;
      case 'fill_add':
        if (config.role === 'drums' || config.role === 'rhythm') {
          result = addDrumFillAtPhraseEnd(result, phraseBarEnd, seed, phraseIndex);
        }
        break;
    }
  }

  return result.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

// ---------------------------------------------------------------------------
// Phrase-end drum fill
// ---------------------------------------------------------------------------

function addDrumFillAtPhraseEnd(
  notes: MidiNoteEvent[],
  phraseEndBar: number,
  seed: string,
  phraseIndex: number
): MidiNoteEvent[] {
  const fillSeed = `${seed}:fill:${phraseIndex}`;
  const fillSteps = deterministicUnit(`${fillSeed}:pattern`) > 0.5
    ? [3.25, 3.5, 3.75]
    : [3.5, 3.625, 3.75];

  const additions: MidiNoteEvent[] = [];
  const fillStart = phraseEndBar - 0.5;

  fillSteps.forEach((step, i) => {
    const noteTime = fillStart + (step - 3) / 4;
    if (noteTime >= phraseEndBar) return;
    const pitch = i % 2 === 0 ? 36 : 38;
    const velocity = clamp(0.5 + 0.15 * (i / fillSteps.length), 0.2, 0.8);
    additions.push(makeMutationNote(
      pitch,
      noteTime,
      0.05,
      velocity,
      `${fillSeed}:${i}`
    ));
  });

  return [...notes, ...additions];
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

let _noteUid = 0;

function makeMutationNote(
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  seed: string
): MidiNoteEvent {
  _noteUid++;
  const id = `mut-${((_noteUid * 2654435761) >>> 0).toString(16).slice(0, 8)}`;
  void seed;
  return {
    id,
    pitch: midi,
    midi,
    time: Number(time.toFixed(4)),
    duration: Number(Math.max(0.04, duration).toFixed(4)),
    velocity: clamp(velocity, 0.08, 1),
    startTick: 0,
    durationTicks: 0,
    channel: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
