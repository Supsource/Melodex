import type { ClipId, NoteEventId, TrackId } from '../../corpus/primitives/ids';
import type { CorpusMetadata } from '../../corpus/metadata/types';
import type { NoteLocation, ClipLocation } from '../locations/types';

export type CorpusDiffKind =
  | 'metadata'
  | 'note_added'
  | 'note_removed'
  | 'note_changed'
  | 'clip_added'
  | 'clip_removed'
  | 'clip_changed'
  | 'track_added'
  | 'track_removed'
  | 'track_changed';

export interface CorpusDiffEntry {
  readonly kind: CorpusDiffKind;
  readonly path: string;
  readonly message: string;
  readonly before?: unknown;
  readonly after?: unknown;
  readonly noteId?: NoteEventId;
  readonly clipId?: ClipId;
  readonly trackId?: TrackId;
}

export interface CorpusDiffSummary {
  readonly addedNotes: number;
  readonly removedNotes: number;
  readonly changedNotes: number;
  readonly addedClips: number;
  readonly removedClips: number;
  readonly changedClips: number;
  readonly metadataChanges: number;
  readonly trackChanges: number;
  readonly total: number;
}

/**
 * Deterministic diff between two CorpusDocuments (developer tooling).
 */
export interface CorpusDiff {
  readonly leftDocumentId: string;
  readonly rightDocumentId: string;
  readonly entries: readonly CorpusDiffEntry[];
  readonly summary: CorpusDiffSummary;
  /** Convenience: notes present only in right. */
  readonly addedNotes: readonly NoteLocation[];
  /** Convenience: notes present only in left. */
  readonly removedNotes: readonly NoteLocation[];
  /** Convenience: clips present only in right. */
  readonly addedClips: readonly ClipLocation[];
  /** Convenience: clips present only in left. */
  readonly removedClips: readonly ClipLocation[];
  readonly metadataBefore: CorpusMetadata;
  readonly metadataAfter: CorpusMetadata;
}
