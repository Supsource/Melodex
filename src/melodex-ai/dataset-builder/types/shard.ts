import type { TokenPayload } from '../../tokenizer/token/types';
import type { DatasetSplitName } from './splits';

/**
 * One packed training sequence (fixed length after padding).
 */
export interface PackedSequence {
  /** Source corpus document id. */
  readonly documentId: string;
  /** Window index within the document (0 for document mode). */
  readonly windowIndex: number;
  /** Training token type ids (length === contextLength). */
  readonly typeIds: readonly number[];
  /**
   * Parallel payloads (same length). Null for pad / absent payloads.
   * Included for lossless reproducibility of tokenized content.
   */
  readonly payloads: readonly (TokenPayload | null)[];
  /** Number of non-pad tokens before packing pad. */
  readonly validTokenCount: number;
}

/**
 * A deterministic shard of packed sequences for one split.
 */
export interface TokenShard {
  /** Stable shard id, e.g. `train-00000`. */
  readonly id: string;
  readonly split: DatasetSplitName;
  /** Zero-based shard index within the split. */
  readonly index: number;
  readonly sequenceCount: number;
  readonly tokenCount: number;
  readonly sequences: readonly PackedSequence[];
}
