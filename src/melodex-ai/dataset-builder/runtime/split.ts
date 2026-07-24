import type { DatasetSplitName, SplitConfig, SplitRatios } from '../types/splits';
import { DEFAULT_SPLIT_RATIOS } from '../types/splits';
import { hashUnitInterval } from './hash';

function assertRatios(ratios: SplitRatios): void {
  const sum = ratios.train + ratios.validation + ratios.test;
  if (Math.abs(sum - 1) > 1e-9) {
    throw new Error(`Split ratios must sum to 1 (got ${sum})`);
  }
  if (ratios.train < 0 || ratios.validation < 0 || ratios.test < 0) {
    throw new Error('Split ratios must be non-negative');
  }
}

/**
 * Assign a split from unit interval u ∈ [0, 1) using cumulative ratios.
 */
export function splitFromUnitInterval(
  u: number,
  ratios: SplitRatios = DEFAULT_SPLIT_RATIOS
): DatasetSplitName {
  assertRatios(ratios);
  if (u < ratios.train) return 'train';
  if (u < ratios.train + ratios.validation) return 'validation';
  return 'test';
}

export interface DocumentSplitInput {
  readonly documentId: string;
  readonly explicitSplit?: DatasetSplitName;
}

/**
 * Resolve the split for a document under the active split config.
 */
export function resolveDocumentSplit(
  input: DocumentSplitInput,
  config: SplitConfig
): DatasetSplitName {
  const mode = config.mode;

  if (mode === 'explicit') {
    if (!input.explicitSplit) {
      throw new Error(
        `Document ${input.documentId} missing required explicit split`
      );
    }
    return input.explicitSplit;
  }

  if (mode === 'metadata') {
    if (input.explicitSplit) return input.explicitSplit;
    return config.defaultSplit ?? 'train';
  }

  // ratios — ignore explicit unless we want preference; prefer hash for purity,
  // but if explicit is provided use it (imported MAESTRO metadata).
  if (input.explicitSplit) {
    return input.explicitSplit;
  }
  const ratios = config.ratios ?? DEFAULT_SPLIT_RATIOS;
  return splitFromUnitInterval(hashUnitInterval(input.documentId), ratios);
}
