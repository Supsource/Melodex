/**
 * patternToMidi.ts
 *
 * Converts a PatternGrid into an array of MidiNoteEvent objects.
 *
 * Pipeline:
 *   StepEvent.step → beat (beatToBars) → absolute time (bars) → MidiNoteEvent
 *
 * The conversion respects the clip's barStart offset so that notes are placed
 * at the correct absolute position within the project timeline.
 */

import type { MidiNoteEvent } from '../common/types';
import {
  type PatternGrid,
  BEATS_PER_BAR,
  stepsToBars,
  sortedEvents
} from './patternGrid';

// ---------------------------------------------------------------------------
// Pitch helpers
// ---------------------------------------------------------------------------

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

function midiToPitch(midi: number): string {
  const noteIndex = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[noteIndex] ?? 'C'}${octave}`;
}

// ---------------------------------------------------------------------------
// Core conversion
// ---------------------------------------------------------------------------

/**
 * Convert a PatternGrid into MidiNoteEvent[].
 *
 * @param pattern  The step-grid pattern to convert.
 * @param bpm      Project BPM — used to validate timing (not used for note time
 *                 calculation since the engine uses bar-based timing internally).
 * @param barStart 1-based bar where this clip starts in the project timeline.
 *                 Defaults to 1.  Set to the clip's `barStart` value.
 */
export function generateMidiFromPattern(
  pattern: PatternGrid,
  bpm: number,
  barStart = 1
): MidiNoteEvent[] {
  if (bpm <= 0 || !Number.isFinite(bpm)) {
    console.warn('[patternToMidi] Invalid BPM, defaulting to 120:', bpm);
  }

  const clipOffset = barStart - 1;           // 0-based bar offset in project
  const stepsPerBar = pattern.stepsPerBar;
  const events = sortedEvents(pattern);

  return events.map((event) => {
    /**
     * step → bar-relative time (0-based floating bars)
     *
     * Each step represents (1 / stepsPerBar) of a bar, which equals
     * BEATS_PER_BAR / stepsPerBar beats.
     *
     * Example (stepsPerBar = 16):
     *   step 4  → 4/16 bar = 0.25 bar = beat 1  relative
     *   step 8  → 8/16 bar = 0.50 bar = beat 2  relative
     *   step 12 → 12/16 bar = 0.75 bar = beat 3 relative
     */
    const relativeTime = event.step / stepsPerBar;          // bars from clip start
    const absoluteTime = clipOffset + relativeTime;          // bars from project start

    // Duration: durationSteps steps → bars
    const durationBars = stepsToBars(event.durationSteps, stepsPerBar);

    const midi = Math.max(0, Math.min(127, Math.round(event.pitch)));

    return {
      id: crypto.randomUUID(),
      midi,
      pitch: midiToPitch(midi),
      time: absoluteTime,
      duration: Math.max(1 / stepsPerBar / 2, durationBars),  // minimum: half a step
      velocity: Math.max(0.01, Math.min(1, event.velocity))
    };
  });
}

// ---------------------------------------------------------------------------
// Reverse conversion: MIDI → PatternGrid
// ---------------------------------------------------------------------------

/**
 * Reverse-engineer a PatternGrid from existing MidiNoteEvent[].
 *
 * This is used for **backward compatibility** — clips that were saved before
 * the step-grid system was introduced can be re-hydrated into an editable
 * PatternGrid.
 *
 * @param notes    Existing MIDI notes for the clip.
 * @param barStart 1-based bar start of the clip.
 * @param barLength Number of bars in the clip.
 * @param bpm      Project BPM (informational, for potential future use).
 * @param stepsPerBar Step resolution to quantise into.
 */
export function patternFromMidiNotes(
  notes: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  bpm: number,    // eslint-disable-line @typescript-eslint/no-unused-vars
  stepsPerBar = 16
): PatternGrid {
  const clipOffset = barStart - 1;

  const events = notes.map((note) => {
    // Note time is absolute bars (0-based); convert to clip-relative bar time
    const relativeTime = note.time - clipOffset;

    // Quantise to nearest step (snap)
    const step = Math.max(0, Math.min(
      barLength * stepsPerBar - 1,
      Math.round(relativeTime * stepsPerBar)
    ));

    const durationSteps = Math.max(1, Math.round(note.duration * stepsPerBar));

    return {
      id: crypto.randomUUID(),
      step,
      pitch: note.midi,
      velocity: note.velocity,
      durationSteps
    };
  });

  return {
    bars: barLength,
    stepsPerBar,
    events
  };
}

// ---------------------------------------------------------------------------
// Beat annotation helpers (for timeline rendering)
// ---------------------------------------------------------------------------

/**
 * Returns an array of step indices that represent beat boundaries.
 * Beat lines occur every `stepsPerBar / BEATS_PER_BAR` steps.
 *
 * @example beatStepsInPattern({ bars: 2, stepsPerBar: 16, events: [] })
 *   // → [0, 4, 8, 12, 16, 20, 24, 28]
 */
export function beatStepsInPattern(pattern: PatternGrid): number[] {
  const stepsPerBeat = pattern.stepsPerBar / BEATS_PER_BAR;
  const total = pattern.bars * pattern.stepsPerBar;
  const beats: number[] = [];

  for (let step = 0; step < total; step += stepsPerBeat) {
    beats.push(Math.round(step));
  }

  return beats;
}

/**
 * Returns an array of step indices that represent bar boundaries.
 */
export function barStepsInPattern(pattern: PatternGrid): number[] {
  const total = pattern.bars * pattern.stepsPerBar;
  const bars: number[] = [];

  for (let step = 0; step < total; step += pattern.stepsPerBar) {
    bars.push(step);
  }

  return bars;
}
