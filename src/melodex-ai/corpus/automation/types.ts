import type { NormalizedAttribute } from '../../knowledge/primitives/ranges';
import type { AutomationLaneId, ClipId, TrackId } from '../primitives/ids';
import type { Tick } from '../primitives/time';

/**
 * What an automation lane modulates.
 */
export type AutomationTarget =
  | { scope: 'track'; trackId: TrackId; param: 'gain' | 'pan' | 'mute' }
  | { scope: 'clip'; clipId: ClipId; param: 'gain' | 'mute' }
  | {
      scope: 'param';
      /** Owning track when the param is track-level. */
      trackId?: TrackId;
      /** Owning clip when the param is clip-level. */
      clipId?: ClipId;
      /** Opaque parameter key (plugin/param id)—not a knowledge concept. */
      key: string;
    };

/**
 * A single automation breakpoint on the document timeline.
 */
export interface AutomationPoint {
  tick: Tick;
  /**
   * Normalized `[0, 1]` when the target is unitless (prefer branded values),
   * or a raw number for dB / MIDI-scaled params (document scale in lane metadata).
   */
  value: NormalizedAttribute | number;
}

/**
 * First-class automation lane so v1 documents can carry automation packs.
 */
export interface AutomationLane {
  id: AutomationLaneId;
  target: AutomationTarget;
  points: readonly AutomationPoint[];
  /** Optional curve hint for consumers (`linear`, `step`, …). */
  interpolation?: 'linear' | 'step' | 'other';
  name?: string;
}
