import type { DatasetCapabilityKey } from '../capabilities/types';
import type { DatasetManifest } from '../manifest/types';
import type { DatasetId } from '../primitives/ids';

/**
 * Query filters for discovering datasets in the registry.
 */
export interface DatasetQuery {
  /** Require all listed capabilities to be true. */
  requiresCapabilities?: readonly DatasetCapabilityKey[];
  /** Substring match on id / displayName / tags (runtime-defined). */
  text?: string;
  /** Only proprietary or only public. */
  proprietary?: boolean;
  /** Expected format filter. */
  expectedFormat?: DatasetManifest['expectedFormat'];
  /**
   * Minimum corpus schema the dataset claims to support
   * (semver compare is a runtime concern).
   */
  minCorpusSchemaVersion?: string;
  /** Minimum knowledge schema pin. */
  minKnowledgeSchemaVersion?: string;
  /** Prefer a specific normalization profile id. */
  normalizationProfile?: string;
}

/**
 * Result of a version-compatibility check between a manifest and the host.
 */
export interface DatasetVersionCompatibility {
  datasetId: DatasetId;
  datasetVersion: string;
  compatible: boolean;
  /** Human-readable reasons when incompatible. */
  reasons?: readonly string[];
  /** Manifest corpus pin. */
  corpusSchemaVersion: string;
  /** Host / requested corpus pin. */
  hostCorpusSchemaVersion: string;
  knowledgeSchemaVersion: string;
  hostKnowledgeSchemaVersion: string;
}

/**
 * Host environment pins used for compatibility queries.
 */
export interface DatasetHostSchemaPins {
  corpusSchemaVersion: string;
  knowledgeSchemaVersion: string;
  datasetRegistrySchemaVersion?: string;
}

/**
 * Registry of every dataset Melodex AI knows about.
 *
 * Interface only—no in-memory implementation in this package.
 * Supports dozens of public and proprietary datasets over time.
 */
export interface DatasetRegistry {
  /** Register or replace a manifest by {@link DatasetManifest.id} + version policy. */
  register(manifest: DatasetManifest): void;

  /** Remove a dataset id (all versions or a specific version—runtime policy). */
  unregister(id: DatasetId, version?: string): void;

  /** Lookup by id; optional version selects a specific release. */
  get(id: DatasetId, version?: string): DatasetManifest | undefined;

  /** List all registered manifests (latest or all—runtime policy documented by impl). */
  list(): readonly DatasetManifest[];

  /** Query / filter registered datasets. */
  query(query: DatasetQuery): readonly DatasetManifest[];

  /** Whether an id is registered. */
  has(id: DatasetId): boolean;

  /**
   * Compare manifest schema pins against host pins.
   * Semver logic is implemented by runtimes; this declares the contract.
   */
  checkCompatibility(
    id: DatasetId,
    host: DatasetHostSchemaPins,
    version?: string
  ): DatasetVersionCompatibility | undefined;

  /** List known versions for a dataset id. */
  listVersions(id: DatasetId): readonly string[];
}
