import type { InstrumentFamily } from '../instruments/family';
import type { InstrumentDefinition } from '../instruments/types';
import type { GenreDefinition } from '../genres/types';
import type { MoodAttributeVector } from '../moods/dimensions';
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
import type { TechniqueDefinition } from '../techniques/types';
import type {
  ChordDefinition,
  IntervalDefinition,
  KeyDefinition,
  ScaleDefinition,
  TimeSignatureDefinition,
} from '../theory';
import type { KnowledgeEdgeKind } from './edgeKinds';
import type {
  AnyKnowledgeEdge,
  HarmonyNodeRef,
  KnowledgeEdge,
  KnowledgeEdgeFilter,
} from './edges';

/**
 * Optional filters when listing instruments from a knowledge registry / graph.
 * Filters resolve via graph edges where relationships are involved.
 */
export interface InstrumentQuery {
  family?: InstrumentFamily;
  role?: MusicalRole;
  genreId?: GenreId;
  techniqueId?: TechniqueId;
  isPercussion?: boolean;
}

/**
 * Read-only registry of knowledge entities (nodes).
 * Implementations load catalogs; this interface is the contract only.
 * Relationships are not stored on entities—use {@link KnowledgeGraph}.
 */
export interface KnowledgeRegistry {
  readonly meta?: KnowledgeSchemaMeta;

  getInstrument(id: InstrumentId): InstrumentDefinition | undefined;
  listInstruments(query?: InstrumentQuery): readonly InstrumentDefinition[];

  getRole(id: MusicalRole): RoleDefinition | undefined;
  listRoles(): readonly RoleDefinition[];

  getTechnique(id: TechniqueId): TechniqueDefinition | undefined;
  listTechniques(): readonly TechniqueDefinition[];

  getGenre(id: GenreId): GenreDefinition | undefined;
  listGenres(): readonly GenreDefinition[];

  getMood(id: MoodId): MoodDefinition | undefined;
  listMoods(): readonly MoodDefinition[];

  getChord(id: ChordId): ChordDefinition | undefined;
  listChords(): readonly ChordDefinition[];

  getScale(id: ScaleId): ScaleDefinition | undefined;
  listScales(): readonly ScaleDefinition[];

  getInterval(id: IntervalId): IntervalDefinition | undefined;
  listIntervals(): readonly IntervalDefinition[];

  getKey(id: KeyId): KeyDefinition | undefined;
  listKeys(): readonly KeyDefinition[];

  getTimeSignature(id: TimeSignatureId): TimeSignatureDefinition | undefined;
  listTimeSignatures(): readonly TimeSignatureDefinition[];
}

/**
 * Queryable musical knowledge graph: entities + typed weighted edges.
 *
 * The graph is the single source of truth for cross-entity relationships.
 */
export interface KnowledgeGraph extends KnowledgeRegistry {
  /** All edges matching an optional filter. */
  edges(filter?: KnowledgeEdgeFilter): readonly AnyKnowledgeEdge[];

  /** Edges of a specific kind (sugar over {@link edges}), preserving endpoint types. */
  edgesOfKind<K extends KnowledgeEdgeKind>(kind: K): readonly KnowledgeEdge<K>[];

  /** Techniques supported by an instrument (via graph edges only). */
  techniquesForInstrument(id: InstrumentId): readonly TechniqueDefinition[];

  /** Instruments suitable for a genre (via graph edges only). */
  instrumentsForGenre(id: GenreId): readonly InstrumentDefinition[];

  /** Instruments that support a role (via graph edges only). */
  instrumentsForRole(role: MusicalRole): readonly InstrumentDefinition[];

  /** Genres that commonly use a technique (via graph edges only). */
  genresForTechnique(id: TechniqueId): readonly GenreDefinition[];

  /** Moods nearest to a query attribute vector (distance metric left to implementers). */
  moodsNear(vector: MoodAttributeVector, limit?: number): readonly MoodDefinition[];

  /** Harmony nodes (chords / scales) associated with a mood (via graph edges only). */
  harmonyForMood(id: MoodId): readonly HarmonyNodeRef[];
}
