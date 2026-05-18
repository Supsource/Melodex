export type PatchTarget = 'section' | 'track' | 'global';

export type PatchOperation =
  | 'increase_energy' | 'decrease_energy'
  | 'increase_density' | 'decrease_density'
  | 'change_mood' | 'change_key'
  | 'add_tension' | 'remove_tension'
  | 'simplify' | 'complexify'
  | 'add_layer' | 'remove_layer'
  | 'make_brighter' | 'make_darker'
  | 'more_rhythmic' | 'less_rhythmic'
  | 'extend_section' | 'shorten_section';

export interface SectionPatch {
  type: 'section_patch';
  sectionId: string;
  operations: PatchOperation[];
  parameters: Record<string, number | string | boolean>;
}

export interface TrackPatch {
  type: 'track_patch';
  trackId: string;
  sectionId?: string;
  operations: PatchOperation[];
  parameters: Record<string, number | string | boolean>;
}

export interface GlobalPatch {
  type: 'global_patch';
  operations: PatchOperation[];
  parameters: Record<string, number | string | boolean>;
}

export type AiPatch = SectionPatch | TrackPatch | GlobalPatch;

export interface PatchResult {
  originalIntent: string;
  patches: AiPatch[];
  affectedSections: string[];
  affectedTracks: string[];
  requiresRegeneration: boolean;
}
