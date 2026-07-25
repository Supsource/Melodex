import type { TimeSignatureId } from '../../knowledge/primitives/ids';
import type { RegionId } from '../primitives/ids';
import type { MusicalTimeSpan, Ppq, Tick } from '../primitives/time';

/**
 * Structural arrangement labels (song form)—not Knowledge Layer genres.
 */
export type ArrangementRegionKind =
  | 'intro'
  | 'verse'
  | 'pre_chorus'
  | 'chorus'
  | 'bridge'
  | 'breakdown'
  | 'drop'
  | 'outro'
  | 'fill'
  | 'other';

/**
 * Continuous tempo for a tick span (BPM at the start of the span).
 * Linear ramps can be represented as adjacent spans or via automation later.
 */
export interface TempoSpan {
  startTick: Tick;
  /** Exclusive end, or omit for open-ended until the next span / document end. */
  endTick?: Tick;
  bpm: number;
}

/**
 * Meter change over a tick span. Prefer Knowledge `TimeSignatureId` for identity.
 */
export interface MeterSpan {
  startTick: Tick;
  endTick?: Tick;
  /** Canonical knowledge id, e.g. `time_signature.4_4`. */
  timeSignatureId: TimeSignatureId;
  /** Optional explicit numerator/denominator when id resolution is unavailable. */
  numerator?: number;
  denominator?: number;
}

/**
 * Labeled arrangement region for section-aware models and editors.
 */
export interface ArrangementRegion {
  id: RegionId;
  kind: ArrangementRegionKind;
  span: MusicalTimeSpan;
  /** Display label—not identity. */
  name?: string;
}

/**
 * Global musical timeline for the corpus document.
 */
export interface CorpusTimeline {
  /** Pulses per quarter note; all ticks in the document use this PPQ. */
  ppq: Ppq;
  /**
   * Default tempo when no {@link tempoSpans} cover a tick.
   * Prefer explicit spans for training clarity.
   */
  defaultBpm?: number;
  tempoSpans: readonly TempoSpan[];
  meterSpans: readonly MeterSpan[];
  regions: readonly ArrangementRegion[];
  /** Optional exclusive end of the project in ticks. */
  lengthTicks?: Tick;
}
