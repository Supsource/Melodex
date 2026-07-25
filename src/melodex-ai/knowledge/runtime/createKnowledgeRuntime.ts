import { CORE_STARTUP_CATALOG_PACKS } from '../catalog/packs/startup';
import type { KnowledgeCatalogPack, MergeCatalogOptions } from '../catalog/types';
import type { KnowledgeSchemaMeta } from '../schema/version';
import { KNOWLEDGE_SCHEMA_VERSION } from '../schema/version';
import { InMemoryKnowledgeRegistry } from './InMemoryKnowledgeRegistry';

export interface CreateKnowledgeRuntimeOptions extends MergeCatalogOptions {
  /**
   * Extra packs merged after {@link CORE_STARTUP_CATALOG_PACKS}.
   * Default conflict policy for extras is `override`.
   */
  additionalPacks?: readonly KnowledgeCatalogPack[];
  /** Replace the default startup pack list entirely. */
  packs?: readonly KnowledgeCatalogPack[];
  meta?: KnowledgeSchemaMeta;
}

/**
 * Create an in-memory knowledge runtime with Melodex AI core catalogs loaded.
 *
 * Default: composable startup packs (roles, theory, gm-basic, techniques, moods, genres).
 * Pass `additionalPacks` to extend without forking core.
 */
export function createKnowledgeRuntime(
  options: CreateKnowledgeRuntimeOptions = {}
): InMemoryKnowledgeRegistry {
  const basePacks = options.packs ?? CORE_STARTUP_CATALOG_PACKS;
  const additional = options.additionalPacks ?? [];
  const packs =
    additional.length === 0 ? basePacks : [...basePacks, ...additional];

  const onConflict =
    options.onConflict ?? (additional.length > 0 ? 'override' : 'throw');

  return InMemoryKnowledgeRegistry.fromCatalogs(packs, {
    onConflict,
    meta: options.meta ?? {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      name: 'melodex-ai-startup',
    },
  });
}
