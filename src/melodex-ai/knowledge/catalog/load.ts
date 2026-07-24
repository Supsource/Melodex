import type { KnowledgeCatalogPack, MergeCatalogOptions, MergedKnowledgeCatalog } from './types';
import { mergeCatalogPacks } from './merge';

/**
 * Load and merge catalog packs into flat tables ready for a registry.
 */
export function loadCatalogs(
  packs: readonly KnowledgeCatalogPack[],
  options?: MergeCatalogOptions
): MergedKnowledgeCatalog {
  if (packs.length === 0) {
    throw new Error('loadCatalogs requires at least one KnowledgeCatalogPack');
  }
  return mergeCatalogPacks(packs, options);
}
