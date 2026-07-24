import type { CorpusDocument } from '../../corpus/document/types';
import type {
  CorpusTokenizer,
  CreateCorpusTokenizerOptions,
} from '../api/types';
import type { CorpusToken, DetokenizationResult, TokenizationResult } from '../token/types';
import { encodeCorpusDocument } from './encode';
import { decodeCorpusTokens, tokensFromIds } from './decode';

/**
 * Create the canonical Melodex AI corpus tokenizer.
 */
export function createCorpusTokenizer(
  _options: CreateCorpusTokenizerOptions = {}
): CorpusTokenizer {
  return {
    tokenize(document: CorpusDocument): TokenizationResult {
      return encodeCorpusDocument(document);
    },

    detokenize(tokens: readonly CorpusToken[]): DetokenizationResult {
      return decodeCorpusTokens(tokens);
    },

    detokenizeIds(typeIds, payloads): DetokenizationResult {
      return decodeCorpusTokens(tokensFromIds(typeIds, payloads));
    },
  };
}
