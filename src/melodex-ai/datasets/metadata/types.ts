/**
 * Named split within a dataset (train / val / test / custom).
 */
export interface DatasetSplit {
  /** Stable split id, e.g. `train`, `validation`, `test`. */
  id: string;
  /** Display name. */
  name?: string;
  /** Number of pieces / songs / documents in this split when known. */
  sampleCount?: number;
  /** Aggregate audio or musical duration in seconds when known. */
  durationSeconds?: number;
  /** Optional path or download id for this split. */
  downloadId?: string;
}

/**
 * Aggregate statistics and licensing notes beyond the manifest header.
 */
export interface DatasetMetadata {
  /** Available splits. */
  splits?: readonly DatasetSplit[];
  /** Total sample / piece count across splits when known. */
  sampleCount?: number;
  /** Total duration in seconds when known. */
  durationSeconds?: number;
  /** Distinct instrument label count when known. */
  instrumentCount?: number;
  /** Track / stem count statistics when known. */
  trackCount?: number;
  /** Additional license notes (e.g. per-split differences). */
  licenseNotes?: string;
  /** Free-form tags for discovery (`orchestral`, `pop`, `synthetic`, …). */
  tags?: readonly string[];
  /** ISO-8601 publication or release date. */
  releasedAt?: string;
  /** Opaque extension bag for dataset cards. */
  extensions?: Record<string, unknown>;
}
