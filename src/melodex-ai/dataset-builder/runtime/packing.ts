import type { TokenPayload } from '../../tokenizer/token/types';
import type { SequencePackingConfig } from '../types/packing';
import type { PackedSequence } from '../types/shard';

const EOS_TYPE_ID = 1;

export interface DocumentTokenStream {
  readonly documentId: string;
  readonly typeIds: readonly number[];
  readonly payloads: readonly (TokenPayload | undefined)[];
}

function ensureEos(
  typeIds: readonly number[],
  payloads: readonly (TokenPayload | undefined)[],
  config: SequencePackingConfig
): { typeIds: number[]; payloads: (TokenPayload | null)[] } {
  const insert = config.insertEos !== false;
  const skipDup = config.skipDuplicateEos !== false;
  const ids = [...typeIds];
  const pays: (TokenPayload | null)[] = payloads.map((p) =>
    p === undefined ? null : p
  );

  if (!insert) {
    return { typeIds: ids, payloads: pays };
  }
  const last = ids[ids.length - 1];
  if (skipDup && last === EOS_TYPE_ID) {
    return { typeIds: ids, payloads: pays };
  }
  ids.push(EOS_TYPE_ID);
  pays.push(null);
  return { typeIds: ids, payloads: pays };
}

function padToLength(
  typeIds: number[],
  payloads: (TokenPayload | null)[],
  contextLength: number,
  padId: number
): { typeIds: number[]; payloads: (TokenPayload | null)[]; valid: number } {
  const valid = typeIds.length;
  while (typeIds.length < contextLength) {
    typeIds.push(padId);
    payloads.push(null);
  }
  if (typeIds.length > contextLength) {
    typeIds.length = contextLength;
    payloads.length = contextLength;
  }
  return { typeIds, payloads, valid: Math.min(valid, contextLength) };
}

function makeSequence(
  documentId: string,
  windowIndex: number,
  typeIds: number[],
  payloads: (TokenPayload | null)[],
  contextLength: number,
  padId: number
): PackedSequence {
  const padded = padToLength([...typeIds], [...payloads], contextLength, padId);
  return {
    documentId,
    windowIndex,
    typeIds: padded.typeIds,
    payloads: padded.payloads,
    validTokenCount: padded.valid,
  };
}

/**
 * Pack a document token stream into fixed-length training sequences.
 */
export function packDocumentStream(
  stream: DocumentTokenStream,
  config: SequencePackingConfig
): PackedSequence[] {
  const contextLength = config.contextLength;
  if (!Number.isInteger(contextLength) || contextLength <= 0) {
    throw new Error(`Invalid contextLength: ${contextLength}`);
  }
  const padId = config.padId ?? 0;
  const prepared = ensureEos(stream.typeIds, stream.payloads, config);
  let { typeIds, payloads } = prepared;

  if (config.mode === 'document') {
    if (typeIds.length > contextLength) {
      if (config.overflow === 'error') {
        throw new Error(
          `Document ${stream.documentId} token length ${typeIds.length} exceeds contextLength ${contextLength}`
        );
      }
      typeIds = typeIds.slice(0, contextLength);
      payloads = payloads.slice(0, contextLength);
    }
    return [
      makeSequence(stream.documentId, 0, typeIds, payloads, contextLength, padId),
    ];
  }

  if (typeIds.length === 0) {
    return [
      makeSequence(stream.documentId, 0, [], [], contextLength, padId),
    ];
  }

  if (config.mode === 'fixed') {
    const out: PackedSequence[] = [];
    let windowIndex = 0;
    for (let start = 0; start < typeIds.length; start += contextLength) {
      const chunkIds = typeIds.slice(start, start + contextLength);
      const chunkPays = payloads.slice(start, start + contextLength);
      out.push(
        makeSequence(
          stream.documentId,
          windowIndex,
          chunkIds,
          chunkPays,
          contextLength,
          padId
        )
      );
      windowIndex += 1;
    }
    return out;
  }

  // sliding
  const stride = config.stride ?? Math.max(1, Math.floor(contextLength / 2));
  if (!Number.isInteger(stride) || stride <= 0) {
    throw new Error(`Invalid stride: ${stride}`);
  }
  const out: PackedSequence[] = [];
  let windowIndex = 0;
  for (let start = 0; start < typeIds.length; start += stride) {
    const chunkIds = typeIds.slice(start, start + contextLength);
    const chunkPays = payloads.slice(start, start + contextLength);
    out.push(
      makeSequence(
        stream.documentId,
        windowIndex,
        chunkIds,
        chunkPays,
        contextLength,
        padId
      )
    );
    windowIndex += 1;
    if (start + contextLength >= typeIds.length) {
      break;
    }
  }
  return out;
}
