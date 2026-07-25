import type { ClipId, RegionId, TrackId } from '../primitives/ids';
import type { Tick } from '../primitives/time';
import type { ClipContent, ClipKind } from './content';

/**
 * Atomic editable unit of the corpus—the primary target for AI edit ops.
 *
 * Placement is on the document timeline; musical events inside
 * {@link content} are clip-relative.
 */
export interface CorpusClip {
  id: ClipId;
  /** Owning track. */
  trackId: TrackId;
  /** Absolute start on the document timeline. */
  startTick: Tick;
  /** Length on the document timeline. */
  lengthTicks: Tick;
  /** Mirrors {@link content.kind} for cheap filtering without inspecting content. */
  kind: ClipKind;
  content: ClipContent;
  /** Optional arrangement region this clip belongs to. */
  regionId?: RegionId;
  loop?: boolean;
  mute?: boolean;
  /** Display name—not identity. */
  name?: string;
  /** Clip gain in dB. */
  gainDb?: number;
  /** Semitone transpose applied when interpreting MIDI content. */
  transpose?: number;
}
