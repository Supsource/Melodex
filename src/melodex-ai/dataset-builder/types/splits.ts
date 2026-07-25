/** Training dataset split labels. */
export type DatasetSplitName = 'train' | 'validation' | 'test';

export const DATASET_SPLIT_NAMES: readonly DatasetSplitName[] = [
  'train',
  'validation',
  'test',
] as const;

export interface SplitRatios {
  readonly train: number;
  readonly validation: number;
  readonly test: number;
}

export const DEFAULT_SPLIT_RATIOS: SplitRatios = {
  train: 0.8,
  validation: 0.1,
  test: 0.1,
};

/**
 * How documents are assigned to splits.
 *
 * - `metadata` — use per-document split from `add(..., { split })` or source metadata
 * - `ratios` — deterministic hash of document id into ratio buckets
 * - `explicit` — all documents must supply split via add options (alias of strict metadata)
 */
export type SplitAssignmentMode = 'metadata' | 'ratios' | 'explicit';

export interface SplitConfig {
  readonly mode: SplitAssignmentMode;
  /** Used when mode is `ratios`. Must sum to 1 (± epsilon). */
  readonly ratios?: SplitRatios;
  /**
   * Default split when mode is `metadata` and a document has no split.
   * Default: `train`.
   */
  readonly defaultSplit?: DatasetSplitName;
}
