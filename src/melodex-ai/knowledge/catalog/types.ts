import type { GenreDefinition } from '../genres/types';
import type { InstrumentDefinition } from '../instruments/types';
import type { MoodDefinition } from '../moods/types';
import type { RoleDefinition } from '../roles/types';
import type { TechniqueDefinition } from '../techniques/types';
import type {
  ChordDefinition,
  IntervalDefinition,
  KeyDefinition,
  ScaleDefinition,
  TimeSignatureDefinition,
} from '../theory';

/**
 * A composable knowledge catalog pack.
 *
 * Packs are merged by id within each entity kind. Load multiple packs to
 * assemble Melodex AI startup knowledge or dataset-specific extensions.
 */
export interface KnowledgeCatalogPack {
  /** Stable pack id, e.g. `catalog.gm-basic`, `catalog.roles-core`. */
  id: string;
  /** Human description. */
  description?: string;
  /** Optional semver for the pack contents. */
  version?: string;

  instruments?: readonly InstrumentDefinition[];
  roles?: readonly RoleDefinition[];
  techniques?: readonly TechniqueDefinition[];
  genres?: readonly GenreDefinition[];
  moods?: readonly MoodDefinition[];
  chords?: readonly ChordDefinition[];
  scales?: readonly ScaleDefinition[];
  intervals?: readonly IntervalDefinition[];
  keys?: readonly KeyDefinition[];
  timeSignatures?: readonly TimeSignatureDefinition[];
}

/**
 * Flat entity tables produced by merging one or more packs.
 */
export interface MergedKnowledgeCatalog {
  instruments: Map<string, InstrumentDefinition>;
  roles: Map<string, RoleDefinition>;
  techniques: Map<string, TechniqueDefinition>;
  genres: Map<string, GenreDefinition>;
  moods: Map<string, MoodDefinition>;
  chords: Map<string, ChordDefinition>;
  scales: Map<string, ScaleDefinition>;
  intervals: Map<string, IntervalDefinition>;
  keys: Map<string, KeyDefinition>;
  timeSignatures: Map<string, TimeSignatureDefinition>;
  /** Pack ids that contributed to this merge, in load order. */
  loadedPackIds: readonly string[];
}

export type CatalogConflictPolicy = 'throw' | 'override';

export interface MergeCatalogOptions {
  /**
   * When two packs define the same entity id:
   * - `throw` (default) — fail fast
   * - `override` — later pack wins
   */
  onConflict?: CatalogConflictPolicy;
}
