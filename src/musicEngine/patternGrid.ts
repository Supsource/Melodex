/**
 * patternGrid.ts
 *
 * Defines the step-grid pattern system used as the primary music representation layer.
 * Clips are authored as PatternGrids first, then rendered to MidiNoteEvent arrays.
 *
 *   Pattern Grid → MIDI Notes → Playback
 *
 * Resolution: 4 beats per bar, 16 steps per bar (each step = 1 sixteenth note).
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Number of beats in one bar (4/4 time). */
export const BEATS_PER_BAR = 4;

/** Number of steps in one bar — 16th-note grid. */
export const STEPS_PER_BAR = 16;

/** Number of steps per beat (= STEPS_PER_BAR / BEATS_PER_BAR = 4). */
export const STEPS_PER_BEAT = STEPS_PER_BAR / BEATS_PER_BAR;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A single musical event placed on the step grid.
 * `step` is a 0-based index within the clip (0 = first sixteenth note of bar 1).
 */
export interface StepEvent {
  /** Unique identifier for the event. */
  id: string;
  /** Zero-based step index within the clip. */
  step: number;
  /** MIDI note number [0–127]. */
  pitch: number;
  /** Normalised velocity [0–1]. */
  velocity: number;
  /** Duration expressed in steps (e.g. 1 = one sixteenth, 4 = one beat). */
  durationSteps: number;
  /** Optional label for display purposes (e.g. "kick", "snare"). */
  label?: string;
}

/**
 * A complete pattern grid for one clip.
 * `bars` × `stepsPerBar` gives the total number of steps.
 */
export interface PatternGrid {
  /** Total number of bars covered by this pattern. */
  bars: number;
  /** Step resolution per bar (default: 16). */
  stepsPerBar: number;
  /** All step events in the pattern. */
  events: StepEvent[];
}

// ---------------------------------------------------------------------------
// Conversion helpers
// ---------------------------------------------------------------------------

/**
 * Convert a step index to the corresponding beat number (0-based, floating).
 *
 * @example stepToBeat(4)  // → 1   (beat 1 of bar 1)
 * @example stepToBeat(8)  // → 2   (beat 2 of bar 1)
 */
export function stepToBeat(step: number, stepsPerBar = STEPS_PER_BAR): number {
  return (step / stepsPerBar) * BEATS_PER_BAR;
}

/**
 * Convert a step index to seconds.
 * Useful for Audio Worklet scheduling.
 *
 * @param step  Zero-based step index.
 * @param bpm   Project BPM.
 * @param stepsPerBar  Steps per bar (default 16).
 */
export function stepToTime(step: number, bpm: number, stepsPerBar = STEPS_PER_BAR): number {
  const secondsPerBeat = 60 / bpm;
  const secondsPerStep = secondsPerBeat / (stepsPerBar / BEATS_PER_BAR);
  return step * secondsPerStep;
}

/**
 * Convert a beat (0-based, floating) to the nearest step index.
 *
 * @example beatToStep(1, 16) // → 4
 */
export function beatToStep(beat: number, stepsPerBar = STEPS_PER_BAR): number {
  return Math.round((beat / BEATS_PER_BAR) * stepsPerBar);
}

/**
 * Convert a bar-relative time (bars, 0-based) to a step index.
 * Used when mapping existing MIDI note times into the grid.
 */
export function barTimeToStep(barTime: number, stepsPerBar = STEPS_PER_BAR): number {
  return Math.round(barTime * stepsPerBar);
}

/**
 * Convert a step count back to bars (floating).
 */
export function stepsToBars(steps: number, stepsPerBar = STEPS_PER_BAR): number {
  return steps / stepsPerBar;
}

/**
 * Total number of steps in a pattern.
 */
export function totalSteps(grid: PatternGrid): number {
  return grid.bars * grid.stepsPerBar;
}

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

/**
 * Create an empty PatternGrid with no events.
 */
export function createEmptyPatternGrid(bars: number, stepsPerBar = STEPS_PER_BAR): PatternGrid {
  return { bars, stepsPerBar, events: [] };
}

/**
 * Create a new StepEvent with a generated ID.
 */
export function createStepEvent(
  step: number,
  pitch: number,
  velocity: number,
  durationSteps: number,
  label?: string
): StepEvent {
  return {
    id: crypto.randomUUID(),
    step,
    pitch,
    velocity,
    durationSteps,
    ...(label ? { label } : {})
  };
}

// ---------------------------------------------------------------------------
// Pattern editing helpers
// ---------------------------------------------------------------------------

/**
 * Move a step event to a new step position.
 * Returns a new PatternGrid (immutable update).
 */
export function moveStepEvent(
  grid: PatternGrid,
  eventId: string,
  newStep: number
): PatternGrid {
  const total = totalSteps(grid);
  const clampedStep = Math.max(0, Math.min(total - 1, newStep));

  return {
    ...grid,
    events: grid.events.map((event) =>
      event.id === eventId ? { ...event, step: clampedStep } : event
    )
  };
}

/**
 * Add a new step event to the pattern.
 * Returns a new PatternGrid (immutable update).
 */
export function addStepEvent(
  grid: PatternGrid,
  step: number,
  pitch: number,
  velocity = 0.8,
  durationSteps = 1,
  label?: string
): PatternGrid {
  const event = createStepEvent(step, pitch, velocity, durationSteps, label);
  return { ...grid, events: [...grid.events, event] };
}

/**
 * Remove a step event by ID.
 * Returns a new PatternGrid (immutable update).
 */
export function removeStepEvent(grid: PatternGrid, eventId: string): PatternGrid {
  return { ...grid, events: grid.events.filter((event) => event.id !== eventId) };
}

/**
 * Update the velocity of a specific step event.
 */
export function setStepEventVelocity(
  grid: PatternGrid,
  eventId: string,
  velocity: number
): PatternGrid {
  return {
    ...grid,
    events: grid.events.map((event) =>
      event.id === eventId
        ? { ...event, velocity: Math.max(0, Math.min(1, velocity)) }
        : event
    )
  };
}

/**
 * Update the pitch of a specific step event.
 */
export function setStepEventPitch(
  grid: PatternGrid,
  eventId: string,
  pitch: number
): PatternGrid {
  return {
    ...grid,
    events: grid.events.map((event) =>
      event.id === eventId
        ? { ...event, pitch: Math.max(0, Math.min(127, Math.round(pitch))) }
        : event
    )
  };
}

/**
 * Return all events sorted by step ascending.
 */
export function sortedEvents(grid: PatternGrid): StepEvent[] {
  return [...grid.events].sort((a, b) => a.step - b.step);
}

/**
 * Return all events at a specific step.
 */
export function eventsAtStep(grid: PatternGrid, step: number): StepEvent[] {
  return grid.events.filter((event) => event.step === step);
}

/**
 * Return events within a step range [from, to) (exclusive end).
 */
export function eventsInRange(grid: PatternGrid, fromStep: number, toStep: number): StepEvent[] {
  return grid.events.filter((event) => event.step >= fromStep && event.step < toStep);
}

/**
 * Snap a pixel-space offset to the nearest step, given pixels-per-step.
 */
export function snapToStep(pixelOffset: number, pixelsPerStep: number): number {
  return Math.round(pixelOffset / pixelsPerStep);
}
