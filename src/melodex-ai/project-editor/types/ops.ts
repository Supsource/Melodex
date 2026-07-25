import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusClip } from '../../corpus/clips/types';
import type { NoteEvent } from '../../corpus/clips/events';
import type { CorpusTrack } from '../../corpus/tracks/types';
import type { InstrumentId } from '../../knowledge/primitives/ids';
import type { TrackId, ClipId } from '../../corpus/primitives/ids';

/**
 * High-level edit intent parsed from natural language.
 * Does not mutate the document — planners emit these, then ops materialize them.
 */
export type EditIntentKind =
  | 'punchier_drums'
  | 'replace_instrument'
  | 'add_counter_melody'
  | 'simplify_bass'
  | 'scale_energy'
  | 'unknown';

export interface EditIntent {
  readonly kind: EditIntentKind;
  readonly instruction: string;
  /** Optional free-form params (instrument names, factors, etc.). */
  readonly params?: Readonly<Record<string, string | number | boolean>>;
  /** Confidence in [0, 1] for the parse (heuristic planners). */
  readonly confidence: number;
}

/**
 * Scope limits which tracks/clips an edit may touch.
 * Unscoped fields mean “all matching role targets from the intent”.
 */
export interface EditScope {
  readonly trackIds?: readonly TrackId[];
  readonly clipIds?: readonly ClipId[];
  readonly roles?: readonly string[];
}

/**
 * Atomic, invertible corpus edit operation.
 * Every apply must be able to emit a precise inverse.
 */
export type CorpusEditOp =
  | {
      readonly kind: 'scale_velocities';
      readonly trackIds: readonly TrackId[];
      readonly clipIds?: readonly ClipId[];
      readonly factor: number;
      /** Absolute previous velocities keyed by note id (for exact undo). */
      readonly previousByNoteId: Readonly<Record<string, number>>;
    }
  | {
      readonly kind: 'set_instrument';
      readonly trackId: TrackId;
      readonly instrumentId: InstrumentId | null;
      readonly previousInstrumentId: InstrumentId | null;
      readonly previousName?: string;
      readonly nextName?: string;
    }
  | {
      readonly kind: 'replace_clip_notes';
      readonly clipId: ClipId;
      readonly notes: readonly NoteEvent[];
      readonly previousNotes: readonly NoteEvent[];
    }
  | {
      readonly kind: 'add_track_with_clips';
      readonly track: CorpusTrack;
      readonly clips: readonly CorpusClip[];
    }
  | {
      readonly kind: 'remove_track_with_clips';
      readonly track: CorpusTrack;
      readonly clips: readonly CorpusClip[];
    }
  | {
      readonly kind: 'set_default_bpm';
      readonly bpm: number;
      readonly previousBpm: number;
    };

export interface EditPlan {
  readonly instruction: string;
  readonly intents: readonly EditIntent[];
  readonly ops: readonly CorpusEditOp[];
  readonly scope: EditScope;
  readonly summary: string;
}

export interface EditResult {
  readonly document: CorpusDocument;
  readonly plan: EditPlan;
  /** Ops that were applied (may be empty if no-op). */
  readonly appliedOps: readonly CorpusEditOp[];
  /** Exact inverse ops in reverse apply order (undo without full snapshot). */
  readonly inverseOps: readonly CorpusEditOp[];
  /** Snapshot before edit — for Melodex history / snapshotCommand. */
  readonly before: CorpusDocument;
  readonly unchanged: boolean;
  readonly warnings: readonly string[];
}

export interface ProjectEditorHistoryEntry {
  readonly id: string;
  readonly label: string;
  readonly instruction: string;
  readonly before: CorpusDocument;
  readonly after: CorpusDocument;
  readonly inverseOps: readonly CorpusEditOp[];
  readonly timestamp: string;
}
