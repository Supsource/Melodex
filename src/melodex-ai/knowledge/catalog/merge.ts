import type {
  KnowledgeCatalogPack,
  MergeCatalogOptions,
  MergedKnowledgeCatalog,
} from './types';

type EntityMap<T extends { id: string }> = Map<string, T>;

function mergeEntities<T extends { id: string }>(
  target: EntityMap<T>,
  items: readonly T[] | undefined,
  packId: string,
  kind: string,
  onConflict: 'throw' | 'override'
): void {
  if (!items) {
    return;
  }
  for (const item of items) {
    const key = String(item.id);
    if (target.has(key)) {
      if (onConflict === 'throw') {
        throw new Error(
          `Knowledge catalog conflict: ${kind} id "${key}" already defined (pack "${packId}")`
        );
      }
    }
    target.set(key, item);
  }
}

/**
 * Merge composable catalog packs into flat lookup tables.
 * Packs are applied in array order.
 */
export function mergeCatalogPacks(
  packs: readonly KnowledgeCatalogPack[],
  options: MergeCatalogOptions = {}
): MergedKnowledgeCatalog {
  const onConflict = options.onConflict ?? 'throw';
  const merged: MergedKnowledgeCatalog = {
    instruments: new Map(),
    roles: new Map(),
    techniques: new Map(),
    genres: new Map(),
    moods: new Map(),
    chords: new Map(),
    scales: new Map(),
    intervals: new Map(),
    keys: new Map(),
    timeSignatures: new Map(),
    loadedPackIds: packs.map((p) => p.id),
  };

  for (const pack of packs) {
    mergeEntities(merged.instruments, pack.instruments, pack.id, 'instrument', onConflict);
    mergeEntities(merged.roles, pack.roles, pack.id, 'role', onConflict);
    mergeEntities(merged.techniques, pack.techniques, pack.id, 'technique', onConflict);
    mergeEntities(merged.genres, pack.genres, pack.id, 'genre', onConflict);
    mergeEntities(merged.moods, pack.moods, pack.id, 'mood', onConflict);
    mergeEntities(merged.chords, pack.chords, pack.id, 'chord', onConflict);
    mergeEntities(merged.scales, pack.scales, pack.id, 'scale', onConflict);
    mergeEntities(merged.intervals, pack.intervals, pack.id, 'interval', onConflict);
    mergeEntities(merged.keys, pack.keys, pack.id, 'key', onConflict);
    mergeEntities(
      merged.timeSignatures,
      pack.timeSignatures,
      pack.id,
      'time_signature',
      onConflict
    );
  }

  return merged;
}
