import type { KnowledgeCatalogPack } from '../types';
import { GENRES_CORE_CATALOG } from './genres-core';
import { GM_BASIC_CATALOG } from './gm-basic';
import { MOODS_CORE_CATALOG } from './moods-core';
import { ROLES_CORE_CATALOG } from './roles-core';
import { TECHNIQUES_CORE_CATALOG } from './techniques-core';
import { THEORY_CORE_CATALOG } from './theory-core';

/**
 * Ordered catalog packs loaded at Melodex AI knowledge-runtime startup.
 *
 * Additional packs (ethnic instruments, extended GM, dataset overlays) can be
 * appended via {@link import('../../runtime/createKnowledgeRuntime').createKnowledgeRuntime}.
 */
export const CORE_STARTUP_CATALOG_PACKS: readonly KnowledgeCatalogPack[] = [
  ROLES_CORE_CATALOG,
  THEORY_CORE_CATALOG,
  GM_BASIC_CATALOG,
  TECHNIQUES_CORE_CATALOG,
  MOODS_CORE_CATALOG,
  GENRES_CORE_CATALOG,
];
