import { asNormalizedAttribute } from '../../primitives/ranges';
import { MusicalRole, type RoleDefinition } from '../../roles/types';
import type { KnowledgeCatalogPack } from '../types';

const n = asNormalizedAttribute;

const ROLES: readonly RoleDefinition[] = [
  { id: MusicalRole.Lead, description: 'Primary melodic voice.', typicalRegister: n(0.7), typicalDensity: n(0.45) },
  { id: MusicalRole.Harmony, description: 'Chordal / harmonic support.', typicalRegister: n(0.5), typicalDensity: n(0.55) },
  { id: MusicalRole.Bass, description: 'Low-end harmonic foundation.', typicalRegister: n(0.15), typicalDensity: n(0.35) },
  { id: MusicalRole.Rhythm, description: 'Rhythmic accompaniment (non-kit).', typicalRegister: n(0.45), typicalDensity: n(0.6) },
  { id: MusicalRole.Drums, description: 'Drum kit / percussion groove.', typicalRegister: n(0.4), typicalDensity: n(0.65) },
  { id: MusicalRole.Pad, description: 'Sustained atmospheric layer.', typicalRegister: n(0.55), typicalDensity: n(0.4) },
  { id: MusicalRole.FX, description: 'Transitions and sound design.', typicalRegister: n(0.6), typicalDensity: n(0.25) },
  { id: MusicalRole.CounterMelody, description: 'Secondary melodic line.', typicalRegister: n(0.65), typicalDensity: n(0.4) },
  { id: MusicalRole.Texture, description: 'Textural / ambient fill.', typicalRegister: n(0.5), typicalDensity: n(0.35) },
  { id: MusicalRole.Other, description: 'Unclassified role.', typicalRegister: n(0.5), typicalDensity: n(0.5) },
];

/** Core arrangement roles required at Melodex AI startup. */
export const ROLES_CORE_CATALOG: KnowledgeCatalogPack = {
  id: 'catalog.roles-core',
  version: '1.0.0',
  description: 'Canonical MusicalRole definitions.',
  roles: ROLES,
};
