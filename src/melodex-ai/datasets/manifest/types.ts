import type { NormalizationProfileIdValue } from '../../normalization/profile/types';
import type { DatasetCapabilities } from '../capabilities/types';
import type { DatasetMetadata } from '../metadata/types';
import type { DatasetId } from '../primitives/ids';
import type {
  DatasetAuthor,
  DatasetChecksum,
  DatasetCitation,
  DatasetDownload,
  DatasetExpectedFormat,
  DatasetLicenseInfo,
} from './parts';

/**
 * Schema pins this dataset's imported documents are expected to satisfy.
 */
export interface DatasetSchemaPins {
  /** Melodex corpus schema semver (or range note in documentation). */
  corpusSchemaVersion: string;
  /** Knowledge Layer schema semver documents should resolve against. */
  knowledgeSchemaVersion: string;
  /** Dataset registry contract version used to author this manifest. */
  datasetRegistrySchemaVersion: string;
}

/**
 * Canonical description of a Melodex-supported dataset.
 *
 * Manifests are declarative. They do not import data. Future importers
 * implement {@link import('../importer/types').DatasetImporter} against a manifest.
 */
export interface DatasetManifest {
  /** Immutable dataset identity, e.g. `dataset.lakh_midi`. */
  id: DatasetId;
  /** Human-facing name. */
  displayName: string;
  /** Dataset release version (dataset authors' versioning, not Melodex corpus). */
  version: string;
  description: string;
  authors: readonly DatasetAuthor[];
  license: DatasetLicenseInfo;
  citation?: DatasetCitation;
  /** Primary source / paper / card URL. */
  sourceUrl?: string;
  /** Project homepage. */
  homepage?: string;
  /** One or more downloadable artifacts with optional checksums. */
  downloads: readonly DatasetDownload[];
  /** On-disk / wire format before Melodex import. */
  expectedFormat: DatasetExpectedFormat;
  /** What the dataset can provide. */
  capabilities: DatasetCapabilities;
  /** Corpus / knowledge / registry schema pins. */
  schema: DatasetSchemaPins;
  /**
   * When true, at least one download publishes a checksum and importers
   * SHOULD verify integrity before parse.
   */
  checksumSupport: boolean;
  /**
   * Default normalization profile for imported documents
   * (`training`, `inference`, `editing`, or `dataset.*`).
   */
  defaultNormalizationProfile: NormalizationProfileIdValue;
  /** Splits, counts, duration, instrument stats. */
  metadata?: DatasetMetadata;
  /** Optional default checksum algorithm advertised by the dataset. */
  preferredChecksumAlgorithm?: DatasetChecksum['algorithm'];
  /** Proprietary / gated access flag. */
  proprietary?: boolean;
  /** Free-form notes for operators. */
  notes?: string;
}
