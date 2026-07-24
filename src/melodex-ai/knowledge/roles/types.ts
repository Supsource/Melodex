import type { NormalizedAttribute } from '../primitives/ranges';

/**
 * Canonical musical-role identity.
 *
 * Values ARE the immutable IDs used in the knowledge graph
 * (e.g. `role.harmony`). There is no separate RoleId type.
 */
export enum MusicalRole {
  Lead = 'role.lead',
  Harmony = 'role.harmony',
  Bass = 'role.bass',
  Rhythm = 'role.rhythm',
  Drums = 'role.drums',
  Pad = 'role.pad',
  FX = 'role.fx',
  CounterMelody = 'role.counter_melody',
  Texture = 'role.texture',
  Other = 'role.other',
}

/**
 * Metadata for a musical role—self-describing only.
 * Cross-entity affinities (instruments, techniques) live exclusively in the graph.
 *
 * {@link id} is the sole role identity (`MusicalRole`).
 */
export interface RoleDefinition {
  /** Canonical identity, e.g. `role.harmony`. */
  id: MusicalRole;
  description?: string;
  /**
   * Typical register bias: `0` = very low, `1` = very high.
   * Optional guidance for orchestration models.
   */
  typicalRegister?: NormalizedAttribute;
  /**
   * Typical textural density contribution: `0` = sparse, `1` = dense.
   */
  typicalDensity?: NormalizedAttribute;
}
