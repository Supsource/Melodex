import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusDocumentId } from '../../corpus/primitives/ids';
import type { ValidationResult } from '../../validation/result/types';
import type { NormalizationResult } from '../../normalization/result/types';
import type { CorpusAnalyticsReport, DatasetAnalyticsReport } from '../../analytics/reports/types';
import type { DatasetManifest } from '../manifest/types';
import type { DatasetId } from '../primitives/ids';

/**
 * Progress / status event for long-running imports (interface only).
 */
export interface DatasetImportProgress {
  datasetId: DatasetId;
  phase:
    | 'download'
    | 'discover'
    | 'verify'
    | 'parse'
    | 'validate'
    | 'normalize'
    | 'analyze'
    | 'write'
    | 'done'
    | 'error';
  /** 0–1 when known. */
  fraction?: number;
  message?: string;
}

/**
 * Options passed to an importer (no dataset-specific logic here).
 */
export interface DatasetImportOptions {
  /** Local cache / working directory URI (often the dataset root). */
  workdirUri?: string;
  /** Split ids to import; omit for all. */
  splits?: readonly string[];
  /** Skip checksum verification (discouraged). */
  skipChecksum?: boolean;
  /** Max samples for smoke imports. */
  limit?: number;
  /** When false, skip analytics phase (default true for reference importers). */
  runAnalytics?: boolean;
  /** When false, skip normalization (default true). */
  runNormalization?: boolean;
  extensions?: Record<string, unknown>;
}

/**
 * A source item that was discovered but not imported.
 */
export interface DatasetImportSkip {
  sourceItemId: string;
  reason: string;
  path?: string;
}

/**
 * Validation failure for one source item (import continues for others).
 */
export interface DatasetImportValidationFailure {
  sourceItemId: string;
  path?: string;
  result: ValidationResult;
}

/**
 * Compact normalization summary for the import report.
 */
export interface DatasetNormalizationSummary {
  documentId: CorpusDocumentId;
  sourceItemId: string;
  transformCount: number;
  warningCount: number;
  idempotent?: boolean;
}

/**
 * Output of a successful import batch (architecture only).
 * Prefer {@link DatasetImportReport} for end-to-end reference importers.
 */
export interface DatasetImportResult {
  datasetId: DatasetId;
  datasetVersion: string;
  /** Produced corpus documents (or refs in future runtimes). */
  documents: readonly CorpusDocument[];
  /** Per-document validation summaries when the importer ran validation. */
  validation?: readonly ValidationResult[];
  /** Per-document normalization summaries when applied. */
  normalization?: readonly NormalizationResult[];
  warnings?: readonly string[];
}

/**
 * End-to-end import report used by reference importers (MAESTRO, …).
 */
export interface DatasetImportReport extends DatasetImportResult {
  /** Successfully imported (validated + normalized) documents. */
  imported: readonly CorpusDocument[];
  /** Discovered items that were skipped (missing file, parse error, …). */
  skipped: readonly DatasetImportSkip[];
  /** Items that parsed but failed Validation Runtime. */
  validationFailures: readonly DatasetImportValidationFailure[];
  /** Compact normalization summaries for imported documents. */
  normalizationSummaries: readonly DatasetNormalizationSummary[];
  /** Dataset-level analytics over imported documents (when analytics ran). */
  analyticsSummary?: DatasetAnalyticsReport;
  /** Optional per-document analytics. */
  documentAnalytics?: readonly CorpusAnalyticsReport[];
  /** Wall-clock elapsed milliseconds for the import call. */
  elapsedMs: number;
}

/**
 * Contract that dataset importers must satisfy.
 *
 * Implementations live under `src/melodex-ai/importers/<dataset>/`.
 * Each dataset (or family) provides a module that turns source artifacts
 * into `CorpusDocument`s via validate → normalize → analyze.
 */
export interface DatasetImporter {
  /** Dataset id this importer handles. */
  readonly datasetId: DatasetId;

  /** Manifest versions this importer supports (semver or exact). */
  readonly supportedManifestVersions: readonly string[];

  /** Resolve / return the manifest this importer is bound to. */
  getManifest(): DatasetManifest;

  /**
   * Import source material into corpus documents.
   * Reference importers return a full {@link DatasetImportReport}.
   */
  import(options?: DatasetImportOptions): Promise<DatasetImportReport>;

  /**
   * Optional dry-run / probe: verify layout / metadata without full parse.
   */
  probe?(options?: DatasetImportOptions): Promise<DatasetImportProgress>;
}

/**
 * Factory / locator for importers (extension host uses this).
 */
export interface DatasetImporterRegistry {
  register(importer: DatasetImporter): void;
  unregister(datasetId: DatasetId): void;
  get(datasetId: DatasetId): DatasetImporter | undefined;
  list(): readonly DatasetImporter[];
}
