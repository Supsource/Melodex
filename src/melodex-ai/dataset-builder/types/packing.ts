/**
 * How token streams are packed into fixed training sequences.
 *
 * - `document` — one sequence per document (truncate or pad to contextLength)
 * - `fixed` — non-overlapping chunks of contextLength
 * - `sliding` — overlapping windows with stride
 */
export type SequencePackingMode = 'document' | 'fixed' | 'sliding';

export interface SequencePackingConfig {
  readonly mode: SequencePackingMode;
  /** Target sequence length (tokens). */
  readonly contextLength: number;
  /**
   * Sliding-window stride in tokens.
   * Required when mode is `sliding`. Ignored otherwise.
   */
  readonly stride?: number;
  /** Append EOS at the end of each document stream before packing (default true). */
  readonly insertEos?: boolean;
  /**
   * When true and tokenizer already emitted EOS, do not duplicate.
   * Default true.
   */
  readonly skipDuplicateEos?: boolean;
  /** Pad id for short sequences (default 0 = PAD). */
  readonly padId?: number;
  /** Pad payload value (default null). */
  readonly padPayload?: null;
  /**
   * When packing `document` mode and stream is longer than contextLength:
   * `truncate` keeps the prefix; `error` throws.
   * Default `truncate`.
   */
  readonly overflow?: 'truncate' | 'error';
}

export const DEFAULT_PACKING: SequencePackingConfig = {
  mode: 'fixed',
  contextLength: 512,
  insertEos: true,
  skipDuplicateEos: true,
  padId: 0,
  overflow: 'truncate',
};
