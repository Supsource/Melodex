import type { DatasetManifest } from '../manifest/types';
import type { DatasetRegistry } from '../registry/types';
import type { DatasetImporter, DatasetImporterRegistry } from '../importer/types';

/**
 * Extension point for third-party / proprietary datasets.
 *
 * External packages register manifests (and optionally importers) without
 * modifying Melodex core. Prefer ids under `dataset.<org>.<name>`.
 */
export interface DatasetExtensionRegistration {
  manifest: DatasetManifest;
  /** Optional importer shipped with the extension package. */
  importer?: DatasetImporter;
}

/**
 * Host that accepts third-party dataset plugins.
 */
export interface DatasetExtensionHost {
  readonly registry: DatasetRegistry;
  readonly importers: DatasetImporterRegistry;

  /**
   * Register a third-party dataset (manifest + optional importer).
   */
  registerExtension(registration: DatasetExtensionRegistration): void;

  unregisterExtension(datasetId: DatasetManifest['id']): void;

  listExtensions(): readonly DatasetExtensionRegistration[];
}

export const THIRD_PARTY_DATASET_ID_PREFIX = 'dataset.' as const;
