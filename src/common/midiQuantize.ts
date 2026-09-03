import { barsToTicks } from './clips';
import type { MidiGenNote, MidiNoteEvent } from './types';

/** Default blended quantize toward the grid for AI-generated MIDI (manual clips use editor controls). */
export const DEFAULT_AI_QUANTIZE_STRENGTH = 0.7;

/**
 * Parses the numerator of a time signature string (beats per bar). Falls back to 4.
 */
export function parseBeatsPerBar(timeSignature?: string | null): number {
  const s =
    typeof timeSignature === 'string' && timeSignature.trim().length > 0
      ? timeSignature.trim()
      : '4/4';
  const m = s.match(/^(\d+)\s*\/\s*\d+/);
  const beats = m ? Number(m[1]) : 4;
  return Number.isFinite(beats) && beats > 0 ? Math.min(24, beats) : 4;
}

/** One sixteenth-note step length in fractional bars (4 sixteenths per beat). */
export function sixteenthStepInBars(beatsPerBar: number): number {
  const b = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  return 1 / (b * 4);
}

/**
 * Move `time` partway from its current value toward the nearest grid line at `stepBars`.
 * strength 0 = unchanged, 1 = full snap.
 */
export function blendQuantizeTime(time: number, stepBars: number, strength: number): number {
  if (stepBars <= 0 || strength <= 0) {
    return time;
  }
  const s = Math.min(1, Math.max(0, strength));
  const q = Math.round(time / stepBars) * stepBars;
  return time + (q - time) * s;
}

export function blendQuantizeTimeTicks(startTick: number, stepTicks: number, strength: number): number {
  if (stepTicks <= 0 || strength <= 0) {
    return startTick;
  }
  const s = Math.min(1, Math.max(0, strength));
  const q = Math.round(startTick / stepTicks) * stepTicks;
  return Math.round(startTick + (q - startTick) * s);
}

/** Apply onset quantize blend to clip-relative tick notes; preserves note identity/order. */
export function applyAiQuantizeStrength(
  notes: MidiNoteEvent[],
  beatsPerBar: number,
  strength = DEFAULT_AI_QUANTIZE_STRENGTH
): MidiNoteEvent[] {
  const stepTicks = Math.max(1, barsToTicks(sixteenthStepInBars(beatsPerBar)));
  const s = Math.min(1, Math.max(0, strength));
  if (notes.length === 0 || s <= 0) {
    return notes;
  }
  const minDur = Math.max(1, Math.round(stepTicks * 0.25));

  return notes.map((n) => {
    const startTick =
      typeof n.startTick === 'number' && Number.isFinite(n.startTick)
        ? n.startTick
        : typeof n.time === 'number' && Number.isFinite(n.time)
          ? barsToTicks(n.time)
          : 0;
    const durationTicks =
      typeof n.durationTicks === 'number' && Number.isFinite(n.durationTicks)
        ? n.durationTicks
        : typeof n.duration === 'number' && Number.isFinite(n.duration)
          ? Math.max(1, barsToTicks(n.duration))
          : minDur;
    const qt = blendQuantizeTimeTicks(startTick, stepTicks, s);
    return {
      ...n,
      startTick: qt,
      durationTicks: Math.max(minDur, durationTicks),
      ...(typeof n.time === 'number' && Number.isFinite(n.time) ? { time: qt / barsToTicks(1) } : {})
    };
  });
}

/** Bar-timeline quantize for pre-clip {@link MidiGenNote} pipelines (AI generation). */
export function applyAiQuantizeGenNotes(
  notes: MidiGenNote[],
  beatsPerBar: number,
  strength = DEFAULT_AI_QUANTIZE_STRENGTH
): MidiGenNote[] {
  const step = sixteenthStepInBars(beatsPerBar);
  const s = Math.min(1, Math.max(0, strength));
  if (notes.length === 0 || s <= 0) {
    return notes;
  }

  return notes.map((n) => {
    const qt = blendQuantizeTime(n.time, step, s);
    const minDur = step * 0.25;
    return {
      ...n,
      time: Number(qt.toFixed(5)),
      duration: Number(Math.max(minDur, n.duration).toFixed(5))
    };
  });
}

/** Partial-onset quantize for piano-roll / editor (0 = unchanged, 1 = snap to `gridTicks`). */
export function quantizeMidiNotesWithStrength(
  notes: MidiNoteEvent[],
  targetIds: ReadonlySet<string> | null,
  gridTicks: number,
  strength: number
): MidiNoteEvent[] {
  const step = Math.max(1, Math.round(gridTicks));
  const s = Math.min(1, Math.max(0, strength));
  if (notes.length === 0 || s <= 0 || step <= 0) {
    return notes;
  }
  return notes.map((n) => {
    if (targetIds && !targetIds.has(n.id)) {
      return n;
    }
    const startTick = blendQuantizeTimeTicks(n.startTick, step, s);
    const durationTicks =
      s >= 0.999
        ? Math.max(step, Math.round(n.durationTicks / step) * step)
        : Math.max(1, n.durationTicks);
    return { ...n, startTick, durationTicks };
  });
}
