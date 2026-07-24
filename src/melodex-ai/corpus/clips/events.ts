import type { TechniqueId } from '../../knowledge/primitives/ids';
import type { ControlEventId, NoteEventId } from '../primitives/ids';
import type { Tick } from '../primitives/time';

/**
 * MIDI-like note inside a clip. Times are **relative to clip start**.
 */
export interface NoteEvent {
  id: NoteEventId;
  /** Onset in ticks from clip start (≥ 0). */
  startTick: Tick;
  /** Duration in ticks (> 0). */
  durationTicks: Tick;
  /** MIDI note number `[0, 127]`. */
  pitch: number;
  /** MIDI velocity `[1, 127]` (or `0` for note-off style encodings if needed). */
  velocity: number;
  /** Optional MIDI channel `[0, 15]`. */
  channel?: number;
}

/**
 * Continuous-controller or typed control change inside a clip (clip-relative).
 */
export interface ControlEvent {
  id: ControlEventId;
  startTick: Tick;
  /**
   * Controller identity: standard MIDI CC number, or a named key
   * (e.g. `pitch_bend`, `sustain`, `mod_wheel`).
   */
  controller: number | string;
  /** Value; for MIDI CC typically `[0, 127]`; named controls document their scale. */
  value: number;
  channel?: number;
  /** Optional Knowledge technique this control realizes. */
  techniqueId?: TechniqueId;
}
