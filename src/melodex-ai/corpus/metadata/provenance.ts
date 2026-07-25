/**
 * License / rights annotation for dataset consumers.
 */
export interface CorpusLicense {
  /** SPDX id or short label, e.g. `CC-BY-4.0`, `proprietary`. */
  spdxOrLabel: string;
  /** Optional human-readable terms URI. */
  uri?: string;
}

/**
 * Attribution for the original work or collector.
 */
export interface SourceAttribution {
  /** Artist, composer, or dataset curator name. */
  name?: string;
  /** Contact or homepage URI. */
  uri?: string;
  /** Free-form credit line. */
  notice?: string;
}

/**
 * One step in a provenance transform chain (opaque label—no runtime engine).
 */
export interface ProvenanceTransformStep {
  /** Machine-oriented step id, e.g. `quantize`, `transpose`, `augment.velocity`. */
  step: string;
  /** ISO-8601 timestamp when the step was applied. */
  at?: string;
  /** Optional parameters for reproducibility (JSON-serializable). */
  params?: Record<string, unknown>;
}

/**
 * Dataset lineage for training and audit.
 * Required on every corpus document so trainers can filter / cite sources.
 */
export interface DatasetProvenance {
  /** Dataset name or URI (e.g. pack id, bucket prefix). */
  source: string;
  /** Stable id of this item within the source dataset. */
  sourceItemId?: string;
  /** ISO-8601 collection / export time. */
  collectedAt?: string;
  license?: CorpusLicense;
  attribution?: SourceAttribution;
  /** Ordered history of transforms applied to produce this document. */
  transformHistory?: ProvenanceTransformStep[];
}
