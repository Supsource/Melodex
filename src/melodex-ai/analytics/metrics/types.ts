/**
 * Stable, machine-readable metric identity.
 * Core metrics use `core.*`; custom modules use `custom.<module>.*`.
 */
export type MetricId = string;

/** Scalar or structured metric payload. */
export type MetricValue =
  | number
  | string
  | boolean
  | null
  | CountDistribution
  | NumericSummary
  | TempoSummary
  | Readonly<Record<string, number | string | boolean | null>>;

/**
 * Deterministic frequency map.
 * Keys are always sorted lexicographically when produced by the runtime.
 */
export interface CountDistribution {
  /** Lexicographically sorted key → count. */
  readonly counts: Readonly<Record<string, number>>;
  /** Sum of all counts. */
  readonly total: number;
  /** Number of distinct keys. */
  readonly unique: number;
}

/** Min / max / mean over a numeric sample (mean omitted when count is 0). */
export interface NumericSummary {
  readonly count: number;
  readonly min?: number;
  readonly max?: number;
  /** Arithmetic mean; present when count > 0. */
  readonly mean?: number;
  readonly sum?: number;
}

/** Tempo map summary for a corpus document. */
export interface TempoSummary {
  readonly spanCount: number;
  readonly defaultBpm?: number;
  readonly bpm: NumericSummary;
}

/** Named core metric contribution inside a report. */
export interface NamedMetric {
  readonly id: MetricId;
  readonly value: MetricValue;
  readonly label?: string;
}
