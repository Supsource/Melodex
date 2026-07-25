import type { CorpusDocument } from '../corpus/document/types';
import type { UnifiedCorpusBuild } from '../corpus-builder';

/** Thresholds that gate densify / train. */
export interface CorpusValidationThresholds {
  /** Minimum unique document IDs (production default 50). */
  readonly minSongs: number;
  /** Max fraction of documents with structural corruption. */
  readonly maxCorruptionRate: number;
  /** Max fraction of docs that share a content fingerprint with another doc. */
  readonly maxDuplicateContentRate: number;
  /** Minimum pitch entropy (bits) across all notes. */
  readonly minPitchEntropy: number;
  /** Require at least this many distinct MIDI pitches when notes exist. */
  readonly minDistinctPitches: number;
}

export const DEFAULT_PRODUCTION_THRESHOLDS: CorpusValidationThresholds = {
  minSongs: 50,
  maxCorruptionRate: 0.02,
  maxDuplicateContentRate: 0.05,
  minPitchEntropy: 2.5,
  minDistinctPitches: 12,
};

/** Looser gate for synthetic fixture smoke runs. */
export const SMOKE_THRESHOLDS: CorpusValidationThresholds = {
  minSongs: 1,
  maxCorruptionRate: 0.0,
  maxDuplicateContentRate: 1.0,
  minPitchEntropy: 0.5,
  minDistinctPitches: 1,
};

export interface CorpusDocumentStats {
  readonly documentId: string;
  readonly source: string;
  readonly sourceItemId: string;
  readonly title: string;
  readonly genres: readonly string[];
  readonly tempoBpm: number;
  readonly trackCount: number;
  readonly noteCount: number;
  readonly lengthTicks: number;
  readonly barsApprox: number;
  readonly pitchMin: number | null;
  readonly pitchMax: number | null;
  readonly noteDensityPerBar: number;
  readonly phraseLengthsTicks: readonly number[];
  readonly roles: readonly string[];
  readonly sectionKinds: readonly string[];
  readonly contentFingerprint: string;
  readonly corruptReasons: readonly string[];
}

export interface CorpusValidationReport {
  readonly corpusId: string;
  readonly createdAt: string;
  readonly generatedAt: string;
  readonly uniqueSongs: number;
  readonly documentIds: readonly string[];
  readonly genres: Readonly<Record<string, number>>;
  readonly tempos: {
    readonly min: number;
    readonly max: number;
    readonly mean: number;
    readonly histogram: Readonly<Record<string, number>>;
  };
  readonly pitchDistribution: Readonly<Record<string, number>>;
  readonly pitchEntropyBits: number;
  readonly distinctPitches: number;
  readonly noteDensity: {
    readonly meanPerBar: number;
    readonly p50: number;
    readonly p90: number;
  };
  readonly phraseLengths: {
    readonly count: number;
    readonly meanTicks: number;
    readonly p50Ticks: number;
    readonly p90Ticks: number;
  };
  readonly trackCounts: {
    readonly mean: number;
    readonly histogram: Readonly<Record<string, number>>;
  };
  readonly roles: Readonly<Record<string, number>>;
  readonly sections: Readonly<Record<string, number>>;
  readonly corruption: {
    readonly count: number;
    readonly rate: number;
    readonly byReason: Readonly<Record<string, number>>;
    readonly documentIds: readonly string[];
  };
  readonly duplicates: {
    /** Same content fingerprint, different document IDs. */
    readonly contentGroups: readonly {
      readonly fingerprint: string;
      readonly documentIds: readonly string[];
    }[];
    readonly contentDuplicateDocCount: number;
    readonly contentDuplicateRate: number;
    /** Same document ID appearing more than once (should never happen on disk). */
    readonly idCollisionCount: number;
    /** Same ID mapped to different fingerprints (ID reuse for different music). */
    readonly idContentConflicts: readonly {
      readonly documentId: string;
      readonly fingerprints: readonly string[];
    }[];
  };
  readonly sources: Readonly<Record<string, number>>;
  readonly thresholds: CorpusValidationThresholds;
  readonly failures: readonly string[];
  readonly passed: boolean;
  readonly perDocument: readonly CorpusDocumentStats[];
}

export interface WriteCorpusResult {
  readonly outDir: string;
  readonly documentsDir: string;
  readonly documentPaths: readonly string[];
  readonly manifestPath: string;
}

export interface PreviewExportResult {
  readonly previewDir: string;
  readonly midiPaths: readonly string[];
  readonly indexPath: string;
}

export interface RealCorpusPipelineOptions {
  readonly corpusId: string;
  readonly createdAt: string;
  readonly outDir: string;
  readonly sources: {
    readonly maestro?: { rootDir: string; limit?: number };
    readonly pop909?: { rootDir: string; limit?: number };
    readonly slakh2100?: { rootDir: string; limit?: number };
  };
  readonly thresholds?: CorpusValidationThresholds;
  /** Number of documents to decode to MIDI for listening (default 20). */
  readonly previewCount?: number;
  readonly runSourceAnalytics?: boolean;
}

export interface RealCorpusPipelineResult {
  readonly build: UnifiedCorpusBuild;
  readonly write: WriteCorpusResult;
  readonly validation: CorpusValidationReport;
  readonly previews: PreviewExportResult;
  readonly reportPath: string;
  readonly validationPath: string;
  readonly documents: readonly CorpusDocument[];
}
