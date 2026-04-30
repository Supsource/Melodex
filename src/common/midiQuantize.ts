import type { MidiNoteEvent } from './types';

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
  if (stepBars <= 0 || strength <= 0) return time;
  const s = Math.min(1, Math.max(0, strength));
  const q = Math.round(time / stepBars) * stepBars;
  return time + (q - time) * s;
}

/** Apply onset quantize blend to AI-generated notes; preserves note identity/order. */
export function applyAiQuantizeStrength(
  notes: MidiNoteEvent[],
  beatsPerBar: number,
  strength = DEFAULT_AI_QUANTIZE_STRENGTH
): MidiNoteEvent[] {
  const step = sixteenthStepInBars(beatsPerBar);
  const s = Math.min(1, Math.max(0, strength));
  if (notes.length === 0 || s <= 0) return notes;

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
