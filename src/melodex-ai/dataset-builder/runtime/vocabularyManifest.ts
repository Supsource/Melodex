import {
  TOKEN_TYPE_IDS,
  TOKENIZER_SCHEMA_VERSION,
  TokenType,
  VocabRange,
} from '../../tokenizer';
import { VOCABULARY_MANIFEST_VERSION } from '../schema/version';
import type { VocabularyManifest } from '../types/manifest';

/**
 * Build a deterministic vocabulary manifest from the canonical tokenizer.
 */
export function buildVocabularyManifest(): VocabularyManifest {
  const typeIds: Record<string, number> = {};
  for (const key of Object.keys(TOKEN_TYPE_IDS).sort()) {
    typeIds[key] = TOKEN_TYPE_IDS[key as keyof typeof TOKEN_TYPE_IDS];
  }

  const ranges: Record<string, { start: number; end: number }> = {};
  for (const key of Object.keys(VocabRange).sort()) {
    const r = VocabRange[key as keyof typeof VocabRange];
    ranges[key] = { start: r.start, end: r.end };
  }

  return {
    vocabularyVersion: VOCABULARY_MANIFEST_VERSION,
    tokenizerVersion: TOKENIZER_SCHEMA_VERSION,
    padId: TOKEN_TYPE_IDS[TokenType.Pad],
    eosId: TOKEN_TYPE_IDS[TokenType.Eos],
    unkId: TOKEN_TYPE_IDS[TokenType.Unk],
    vocabSizeHint: VocabRange.EditAction.end + 1,
    ranges,
    typeIds,
  };
}
