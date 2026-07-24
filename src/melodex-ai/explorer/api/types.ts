import type { CorpusDocument } from '../../corpus/document/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { ClipId, NoteEventId, TrackId } from '../../corpus/primitives/ids';
import type { InstrumentId } from '../../knowledge/primitives/ids';
import type { MusicalRole } from '../../knowledge/roles/types';
import type {
  ClipInspection,
  HarmonyInspection,
  KnowledgeRefsInspection,
  MetadataInspection,
  NoteInspection,
  ProjectInspection,
  TimelineInspection,
  TrackInspection,
} from '../inspection/types';
import type { ClipLocation, NoteLocation, TrackLocation } from '../locations/types';
import type { ProjectNavNode } from '../navigation/types';
import type { DiagnosticsSummary, ExplorerDiagnosticsInput } from '../diagnostics/types';
import type { CorpusDiff } from '../diff/types';

export interface PrettyPrintOptions {
  /** Include note listings under clips (default true, capped). */
  includeNotes?: boolean;
  /** Max notes printed per clip (default 32). */
  maxNotesPerClip?: number;
  /** Include diagnostics section when available (default true). */
  includeDiagnostics?: boolean;
  /** Include knowledge refs section (default true). */
  includeKnowledgeRefs?: boolean;
}

/**
 * Developer Corpus Explorer — inspect, search, navigate, print, and diff.
 * Not part of the user-facing Melodex application.
 */
export interface CorpusExplorer {
  readonly document: CorpusDocument;

  // —— Inspection ——
  inspectProject(): ProjectInspection;
  inspectMetadata(): MetadataInspection;
  inspectTimeline(): TimelineInspection;
  inspectHarmony(): HarmonyInspection;
  inspectKnowledgeRefs(): KnowledgeRefsInspection;
  inspectTrack(trackId: TrackId | string): TrackInspection | undefined;
  inspectClip(clipId: ClipId | string): ClipInspection | undefined;
  inspectNote(noteId: NoteEventId | string): NoteInspection | undefined;

  // —— Search ——
  findNoteById(noteId: NoteEventId | string): NoteLocation | undefined;
  findClipById(clipId: ClipId | string): ClipLocation | undefined;
  findTrackById(trackId: TrackId | string): TrackLocation | undefined;
  findInstrumentUsage(instrumentId: InstrumentId | string | null): readonly TrackLocation[];
  findRoleUsage(role: MusicalRole | string): readonly TrackLocation[];

  // —— Navigation ——
  /** Project → Timeline + Tracks → Clips → Notes tree. */
  navigationTree(): ProjectNavNode;

  // —— Diagnostics ——
  diagnostics(): DiagnosticsSummary;

  // —— Pretty printer ——
  print(options?: PrettyPrintOptions): string;

  // —— Diff ——
  diff(other: CorpusDocument): CorpusDiff;
}

export interface CreateCorpusExplorerOptions {
  readonly document: CorpusDocument;
  /** Optional knowledge for richer knowledge-ref labeling (not required). */
  readonly knowledge?: KnowledgeRegistry;
  /** Optional precomputed validation / normalization / analytics. */
  readonly diagnostics?: ExplorerDiagnosticsInput;
  /**
   * When true and knowledge is provided, run analytics live if not supplied
   * in diagnostics. Default false (explorer stays read-only / cheap).
   */
  readonly liveAnalytics?: boolean;
  /**
   * When true and knowledge is provided, run validation live if not supplied.
   * Default false.
   */
  readonly liveValidation?: boolean;
}
