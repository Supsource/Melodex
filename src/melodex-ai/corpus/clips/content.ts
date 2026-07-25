import type { TechniqueId } from '../../knowledge/primitives/ids';
import type { AssetId } from '../primitives/ids';
import type { ControlEvent, NoteEvent } from './events';

/**
 * Reference to an external audio (or other) asset.
 * Content lives outside the corpus document; this is identity + integrity.
 */
export interface CorpusAssetRef {
  id: AssetId;
  /** URI or dataset-relative path. */
  uri: string;
  /** Content hash (e.g. sha256 hex) for integrity / dedup. */
  contentHash?: string;
  /** MIME type hint, e.g. `audio/wav`. */
  mimeType?: string;
  /** Duration in seconds when known (wall-clock—not tick time). */
  durationSeconds?: number;
}

/** MIDI-only clip body. */
export interface MidiClipContent {
  kind: 'midi';
  notes: readonly NoteEvent[];
  controls?: readonly ControlEvent[];
  /** Performance technique hints (Knowledge TechniqueIds)—not ontology dumps. */
  techniqueIds?: readonly TechniqueId[];
}

/** Audio-only clip body. */
export interface AudioClipContent {
  kind: 'audio';
  asset: CorpusAssetRef;
}

/** Hybrid clip: structured MIDI plus an audio asset. */
export interface HybridClipContent {
  kind: 'hybrid';
  notes: readonly NoteEvent[];
  controls?: readonly ControlEvent[];
  techniqueIds?: readonly TechniqueId[];
  asset: CorpusAssetRef;
}

/** Empty placeholder for structure / AI planning. */
export interface EmptyClipContent {
  kind: 'empty';
}

/**
 * Discriminated clip payload. Project-level note streams are forbidden—
 * all musical events live here.
 */
export type ClipContent =
  | MidiClipContent
  | AudioClipContent
  | HybridClipContent
  | EmptyClipContent;

export type ClipKind = ClipContent['kind'];
