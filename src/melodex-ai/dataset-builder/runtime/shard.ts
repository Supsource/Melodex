import type { DatasetSplitName } from '../types/splits';
import type { PackedSequence, TokenShard } from '../types/shard';

function shardId(split: DatasetSplitName, index: number): string {
  return `${split}-${String(index).padStart(5, '0')}`;
}

/**
 * Partition packed sequences into fixed-size shards (deterministic order assumed).
 */
export function shardSequences(
  sequences: readonly PackedSequence[],
  split: DatasetSplitName,
  shardSizeSequences: number
): TokenShard[] {
  if (!Number.isInteger(shardSizeSequences) || shardSizeSequences <= 0) {
    throw new Error(`Invalid shardSizeSequences: ${shardSizeSequences}`);
  }
  if (sequences.length === 0) {
    return [];
  }

  const shards: TokenShard[] = [];
  for (let i = 0; i < sequences.length; i += shardSizeSequences) {
    const chunk = sequences.slice(i, i + shardSizeSequences);
    const index = shards.length;
    const tokenCount = chunk.reduce((n, s) => n + s.typeIds.length, 0);
    shards.push({
      id: shardId(split, index),
      split,
      index,
      sequenceCount: chunk.length,
      tokenCount,
      sequences: chunk,
    });
  }
  return shards;
}
