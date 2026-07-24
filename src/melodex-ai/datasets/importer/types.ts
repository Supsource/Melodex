import type { CorpusDocument } from '../../corpus/document/types';
import type { ValidationResult } from '../../validation/result/types';
import type { NormalizationResult } from '../../normalization/result/types';
import type { DatasetManifest } from '../manifest/types';
import type { DatasetId } from '../primitives/ids';

/**
 * Progress / status event for long-running imports (interface only).
 */
export interface DatasetImportProgress {
  datasetId: DatasetId;
  phase: 'download' | 'verify' | 'parse' | 'validate' | 'normalize' | 'write' | 'done' | 'error';
  /** 0–1 when known. */
  fraction?: number;
  message?: string;
}

/**
 * Options passed to an importer (no dataset-specific logic here).
 */
export interface DatasetImportOptions {
  /** Local cache / working directory URI. */
  workdirUri?: string;
  /** Split ids to import; omit for all. */
  splits?: readonly string[];
  /** Skip checksum verification (discouraged). */
  skipChecksum?: boolean;
  /** Max samples for smoke imports. */
  limit?: number;
  extensions?: Record<string, unknown>;
}

/**
 * Output of a successful import batch (architecture only).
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
 * Contract that **future** dataset importers must satisfy.
 *
 * Do not implement importers in this package.
 * Each dataset (or family) provides a module that registers an importer
 * capable of turning source artifacts into `CorpusDocument`s.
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
   * Runtime implementations perform I/O; this package only declares the signature.
   */
  import(options?: DatasetImportOptions): Promise<DatasetImportResult>;

  /**
   * Optional dry-run / probe: verify downloads and checksums without full parse.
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
