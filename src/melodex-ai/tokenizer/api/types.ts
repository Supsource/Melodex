import type { CorpusDocument } from '../../corpus/document/types';
import type { DetokenizationResult, TokenizationResult, CorpusToken } from '../token/types';

export interface CorpusTokenizer {
  /** Encode a validated+normalized corpus into a deterministic token stream. */
  tokenize(document: CorpusDocument): TokenizationResult;
  /** Reconstruct a CorpusDocument from tokens (round-trip). */
  detokenize(tokens: readonly CorpusToken[]): DetokenizationResult;
  /** Detokenize from parallel typeIds + payloads arrays. */
  detokenizeIds(
    typeIds: readonly number[],
    payloads?: readonly (string | number | boolean | null | undefined)[]
  ): DetokenizationResult;
}

export interface CreateCorpusTokenizerOptions {
  /**
   * When true, skip emitting reserved-range placeholder docs (default).
   * Reserved ranges remain allocated in the vocabulary.
   */
  emitReservedPlaceholders?: boolean;
}
