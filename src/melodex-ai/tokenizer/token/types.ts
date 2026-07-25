import type { TokenTypeName } from '../vocabulary/tokenTypes';

/** Payload carried alongside a type id for lossless round-trip. */
export type TokenPayload = string | number | boolean | null;

/**
 * One token in the Melodex AI symbolic stream.
 * `typeId` is the training vocabulary id; `payload` preserves exact values.
 */
export interface CorpusToken {
  readonly type: TokenTypeName;
  readonly typeId: number;
  readonly payload?: TokenPayload;
}

export interface TokenizationResult {
  readonly schemaVersion: string;
  readonly tokens: readonly CorpusToken[];
  /** Parallel type-id stream for model training. */
  readonly typeIds: readonly number[];
  /** Parallel payloads (undefined entries omitted as null in array). */
  readonly payloads: readonly (TokenPayload | undefined)[];
  readonly tokenCount: number;
}

export interface DetokenizationResult {
  readonly schemaVersion: string;
  readonly document: import('../../corpus/document/types').CorpusDocument;
}
