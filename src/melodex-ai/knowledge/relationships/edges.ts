import type { InstrumentFamily } from '../instruments/family';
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
import type { NormalizedAttribute } from '../primitives/ranges';
import type { AffinityScore } from '../primitives/scores';
import type { MusicalRole } from '../roles/types';
import type { KnowledgeEdgeKind } from './edgeKinds';

/** Instrument node reference. */
export type InstrumentNodeRef = { kind: 'instrument'; id: InstrumentId };

/** Technique node reference (includes articulations). */
export type TechniqueNodeRef = { kind: 'technique'; id: TechniqueId };

/** Genre node reference. */
export type GenreNodeRef = { kind: 'genre'; id: GenreId };

/** Mood node reference. */
export type MoodNodeRef = { kind: 'mood'; id: MoodId };

/**
 * Role node reference. {@link MusicalRole} is the sole canonical identity
 * (e.g. `role.harmony`)—no separate RoleId.
 */
export type RoleNodeRef = { kind: 'role'; id: MusicalRole };

/** Chord-type node reference. */
export type ChordNodeRef = { kind: 'chord'; id: ChordId };

/** Scale node reference. */
export type ScaleNodeRef = { kind: 'scale'; id: ScaleId };

/** Interval node reference. */
export type IntervalNodeRef = { kind: 'interval'; id: IntervalId };

/** Key node reference. */
export type KeyNodeRef = { kind: 'key'; id: KeyId };

/** Time-signature node reference. */
export type TimeSignatureNodeRef = { kind: 'time_signature'; id: TimeSignatureId };

/** Instrument-family node reference (for family-level technique inheritance). */
export type InstrumentFamilyNodeRef = {
  kind: 'instrument_family';
  family: InstrumentFamily;
};

/** Harmony targets for mood association. */
export type HarmonyNodeRef = ChordNodeRef | ScaleNodeRef;

/**
 * Discriminated union of all knowledge-graph node refs.
 * Prefer kind-specific refs when constructing typed edges.
 */
export type KnowledgeNodeRef =
  | InstrumentNodeRef
  | TechniqueNodeRef
  | GenreNodeRef
  | MoodNodeRef
  | RoleNodeRef
  | ChordNodeRef
  | ScaleNodeRef
  | IntervalNodeRef
  | KeyNodeRef
  | TimeSignatureNodeRef
  | InstrumentFamilyNodeRef;

/**
 * Compile-time endpoint constraints per {@link KnowledgeEdgeKind}.
 * Invalid from/to combinations fail at the type checker.
 */
export interface KnowledgeEdgeEndpoints {
  [KnowledgeEdgeKind.InstrumentSuitableForGenre]: {
    from: InstrumentNodeRef;
    to: GenreNodeRef;
  };
  [KnowledgeEdgeKind.InstrumentSupportsRole]: {
    from: InstrumentNodeRef;
    to: RoleNodeRef;
  };
  [KnowledgeEdgeKind.InstrumentSupportsTechnique]: {
    from: InstrumentNodeRef;
    to: TechniqueNodeRef;
  };
  [KnowledgeEdgeKind.GenreCommonlyUsesTechnique]: {
    from: GenreNodeRef;
    to: TechniqueNodeRef;
  };
  [KnowledgeEdgeKind.MoodAssociatedWithHarmony]: {
    from: MoodNodeRef;
    to: HarmonyNodeRef;
  };
  [KnowledgeEdgeKind.GenreEvokesMood]: {
    from: GenreNodeRef;
    to: MoodNodeRef;
  };
  [KnowledgeEdgeKind.RoleFavorsTechnique]: {
    from: RoleNodeRef;
    to: TechniqueNodeRef;
  };
  [KnowledgeEdgeKind.InstrumentFamilySharesTechnique]: {
    from: InstrumentFamilyNodeRef;
    to: TechniqueNodeRef;
  };
}

/**
 * Typed directed edge between knowledge nodes.
 *
 * The knowledge graph is the **only** place relationships are authored.
 * Entity definitions must not duplicate these links.
 */
export type KnowledgeEdge<K extends KnowledgeEdgeKind> = {
  /** Stable edge identity within a graph pack. */
  id: string;
  kind: K;
  from: KnowledgeEdgeEndpoints[K]['from'];
  to: KnowledgeEdgeEndpoints[K]['to'];
  /** Suitability / commonality weight. */
  weight: AffinityScore;
  /**
   * Optional open metadata (provenance, corpus counts, notes).
   * Keep payloads small; typed extensions can narrow this later per edge kind.
   */
  metadata?: Record<string, unknown>;
};

/** Heterogeneous edge union for graph storage and untyped iteration. */
export type AnyKnowledgeEdge = {
  [K in KnowledgeEdgeKind]: KnowledgeEdge<K>;
}[KnowledgeEdgeKind];

/**
 * Identity helper that preserves endpoint typing for a specific edge kind.
 * Prefer this over asserting `KnowledgeEdge` manually.
 */
export function defineKnowledgeEdge<K extends KnowledgeEdgeKind>(
  edge: KnowledgeEdge<K>
): KnowledgeEdge<K> {
  return edge;
}

/** Filter for edge queries (runtime; not kind-endpoint checked). */
export interface KnowledgeEdgeFilter {
  kind?: KnowledgeEdgeKind;
  from?: KnowledgeNodeRef;
  to?: KnowledgeNodeRef;
  /** Minimum affinity value inclusive (`NormalizedAttribute` or raw `[0,1]` literal). */
  minWeight?: NormalizedAttribute | number;
}
