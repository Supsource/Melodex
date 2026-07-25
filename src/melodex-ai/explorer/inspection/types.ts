import type { CorpusDocumentId } from '../../corpus/primitives/ids';
import type { CorpusMetadata } from '../../corpus/metadata/types';
import type { DatasetProvenance } from '../../corpus/metadata/provenance';
import type { CorpusSchemaMeta } from '../../corpus/schema/version';
import type { CorpusTimeline } from '../../corpus/timeline/types';
import type { HarmonyTimeline } from '../../corpus/harmony/types';
import type { InstrumentId, GenreId, MoodId, ChordId, KeyId, ScaleId, TechniqueId, TimeSignatureId } from '../../knowledge/primitives/ids';
import type { MusicalRole } from '../../knowledge/roles/types';
import type { ClipLocation, NoteLocation, TrackLocation } from '../locations/types';
import type { ExplorerSchemaVersion } from '../schema/version';

export interface ProjectInspection {
  readonly schemaVersion: ExplorerSchemaVersion;
  readonly documentId: CorpusDocumentId;
  readonly schema: CorpusSchemaMeta;
  readonly trackCount: number;
  readonly clipCount: number;
  readonly noteCount: number;
  readonly harmonySpanCount: number;
  readonly automationLaneCount: number;
  readonly relationshipCount: number;
  readonly durationTicks: number | undefined;
  readonly ppq: number;
}

export interface MetadataInspection {
  readonly metadata: CorpusMetadata;
  readonly provenance: DatasetProvenance;
  readonly genreIds: readonly GenreId[];
  readonly moodIds: readonly MoodId[];
  readonly tags: readonly string[];
}

export interface TimelineInspection {
  readonly timeline: CorpusTimeline;
  readonly tempoSpanCount: number;
  readonly meterSpanCount: number;
  readonly regionCount: number;
  readonly regionKinds: readonly string[];
}

export interface TrackInspection {
  readonly location: TrackLocation;
  readonly clips: readonly ClipLocation[];
}

export interface ClipInspection {
  readonly location: ClipLocation;
  readonly notes: readonly NoteLocation[];
  readonly techniqueIds: readonly TechniqueId[];
}

export interface NoteInspection {
  readonly location: NoteLocation;
}

export interface HarmonyInspection {
  readonly harmony: HarmonyTimeline;
  readonly chordIds: readonly ChordId[];
  readonly keyIds: readonly KeyId[];
  readonly scaleIds: readonly ScaleId[];
}

/**
 * Knowledge IDs referenced by the document (for debugging resolution).
 */
export interface KnowledgeRefsInspection {
  readonly instrumentIds: readonly (InstrumentId | 'null')[];
  readonly roles: readonly MusicalRole[];
  readonly genreIds: readonly GenreId[];
  readonly moodIds: readonly MoodId[];
  readonly chordIds: readonly ChordId[];
  readonly keyIds: readonly KeyId[];
  readonly scaleIds: readonly ScaleId[];
  readonly timeSignatureIds: readonly TimeSignatureId[];
  readonly techniqueIds: readonly TechniqueId[];
}
