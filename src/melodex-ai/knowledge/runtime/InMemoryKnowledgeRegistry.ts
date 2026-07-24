import type { GenreDefinition } from '../genres/types';
import type { InstrumentDefinition } from '../instruments/types';
import type { MoodDefinition } from '../moods/types';
import type {
  ChordId,
  GenreId,
  InstrumentId,
  IntervalId,
  KeyId,
  MoodId,
  ScaleId,
  TechniqueId,
  TimeSignatureId,
} from '../primitives/ids';
import type { MusicalRole, RoleDefinition } from '../roles/types';
import type { KnowledgeSchemaMeta } from '../schema/version';
import { KNOWLEDGE_SCHEMA_VERSION } from '../schema/version';
import type { TechniqueDefinition } from '../techniques/types';
import type {
  ChordDefinition,
  IntervalDefinition,
  KeyDefinition,
  ScaleDefinition,
  TimeSignatureDefinition,
} from '../theory';
import type {
  InstrumentQuery,
  KnowledgeRegistry,
} from '../relationships/graph';
import type { KnowledgeCatalogPack, MergeCatalogOptions, MergedKnowledgeCatalog } from '../catalog/types';
import { loadCatalogs } from '../catalog/load';

/**
 * In-memory {@link KnowledgeRegistry} backed by composable catalog packs.
 *
 * Optimized for O(1) id lookup via Maps. Role / genre / technique filters on
 * {@link listInstruments} require a KnowledgeGraph and are ignored here
 * (family + isPercussion only).
 */
export class InMemoryKnowledgeRegistry implements KnowledgeRegistry {
  readonly meta: KnowledgeSchemaMeta;
  private readonly data: MergedKnowledgeCatalog;

  private constructor(data: MergedKnowledgeCatalog, meta?: KnowledgeSchemaMeta) {
    this.data = data;
    this.meta = meta ?? {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      name: 'in-memory',
    };
  }

  /** Build a registry by loading and merging catalog packs. */
  static fromCatalogs(
    packs: readonly KnowledgeCatalogPack[],
    options?: MergeCatalogOptions & { meta?: KnowledgeSchemaMeta }
  ): InMemoryKnowledgeRegistry {
    const data = loadCatalogs(packs, options);
    return new InMemoryKnowledgeRegistry(data, options?.meta);
  }

  /** Pack ids that were merged into this registry, in load order. */
  get loadedPackIds(): readonly string[] {
    return this.data.loadedPackIds;
  }

  /**
   * Return a new registry with additional packs merged in.
   * Default conflict policy is `override` so extensions can refine startup data.
   */
  withCatalogs(
    packs: readonly KnowledgeCatalogPack[],
    options?: MergeCatalogOptions
  ): InMemoryKnowledgeRegistry {
    const onConflict = options?.onConflict ?? 'override';
    const combined: KnowledgeCatalogPack[] = [
      {
        id: 'catalog.__snapshot__',
        instruments: [...this.data.instruments.values()],
        roles: [...this.data.roles.values()],
        techniques: [...this.data.techniques.values()],
        genres: [...this.data.genres.values()],
        moods: [...this.data.moods.values()],
        chords: [...this.data.chords.values()],
        scales: [...this.data.scales.values()],
        intervals: [...this.data.intervals.values()],
        keys: [...this.data.keys.values()],
        timeSignatures: [...this.data.timeSignatures.values()],
      },
      ...packs,
    ];
    const data = loadCatalogs(combined, { onConflict });
    // Preserve real pack history (exclude synthetic snapshot id).
    const loadedPackIds = [
      ...this.data.loadedPackIds,
      ...packs.map((p) => p.id),
    ];
    const patched: MergedKnowledgeCatalog = { ...data, loadedPackIds };
    return new InMemoryKnowledgeRegistry(patched, this.meta);
  }

  getInstrument(id: InstrumentId): InstrumentDefinition | undefined {
    return this.data.instruments.get(String(id));
  }

  listInstruments(query?: InstrumentQuery): readonly InstrumentDefinition[] {
    let list = [...this.data.instruments.values()];
    if (query?.family !== undefined) {
      list = list.filter((i) => i.family === query.family);
    }
    if (query?.isPercussion !== undefined) {
      list = list.filter((i) => i.isPercussion === query.isPercussion);
    }
    // role / genreId / techniqueId require KnowledgeGraph edges — not applied here.
    return list;
  }

  getRole(id: MusicalRole): RoleDefinition | undefined {
    return this.data.roles.get(String(id));
  }

  listRoles(): readonly RoleDefinition[] {
    return [...this.data.roles.values()];
  }

  getTechnique(id: TechniqueId): TechniqueDefinition | undefined {
    return this.data.techniques.get(String(id));
  }

  listTechniques(): readonly TechniqueDefinition[] {
    return [...this.data.techniques.values()];
  }

  getGenre(id: GenreId): GenreDefinition | undefined {
    return this.data.genres.get(String(id));
  }

  listGenres(): readonly GenreDefinition[] {
    return [...this.data.genres.values()];
  }

  getMood(id: MoodId): MoodDefinition | undefined {
    return this.data.moods.get(String(id));
  }

  listMoods(): readonly MoodDefinition[] {
    return [...this.data.moods.values()];
  }

  getChord(id: ChordId): ChordDefinition | undefined {
    return this.data.chords.get(String(id));
  }

  listChords(): readonly ChordDefinition[] {
    return [...this.data.chords.values()];
  }

  getScale(id: ScaleId): ScaleDefinition | undefined {
    return this.data.scales.get(String(id));
  }

  listScales(): readonly ScaleDefinition[] {
    return [...this.data.scales.values()];
  }

  getInterval(id: IntervalId): IntervalDefinition | undefined {
    return this.data.intervals.get(String(id));
  }

  listIntervals(): readonly IntervalDefinition[] {
    return [...this.data.intervals.values()];
  }

  getKey(id: KeyId): KeyDefinition | undefined {
    return this.data.keys.get(String(id));
  }

  listKeys(): readonly KeyDefinition[] {
    return [...this.data.keys.values()];
  }

  getTimeSignature(id: TimeSignatureId): TimeSignatureDefinition | undefined {
    return this.data.timeSignatures.get(String(id));
  }

  listTimeSignatures(): readonly TimeSignatureDefinition[] {
    return [...this.data.timeSignatures.values()];
  }

  /** True if an instrument id resolves. */
  hasInstrument(id: InstrumentId): boolean {
    return this.data.instruments.has(String(id));
  }

  /** Entity counts for diagnostics. */
  counts(): Record<string, number> {
    return {
      instruments: this.data.instruments.size,
      roles: this.data.roles.size,
      techniques: this.data.techniques.size,
      genres: this.data.genres.size,
      moods: this.data.moods.size,
      chords: this.data.chords.size,
      scales: this.data.scales.size,
      intervals: this.data.intervals.size,
      keys: this.data.keys.size,
      timeSignatures: this.data.timeSignatures.size,
    };
  }
}
