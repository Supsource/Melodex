import type { ProductionPlanSchemaVersion } from '../schema/version';

export type ProductionPlanSectionKind =
  | 'intro'
  | 'verse'
  | 'chorus'
  | 'bridge'
  | 'outro'
  | 'build'
  | 'break';

export interface ProductionPlanStructureEntry {
  readonly section: ProductionPlanSectionKind;
  readonly bars: number;
  readonly behavior?: string;
}

export interface ProductionPlanHarmony {
  readonly progression: readonly string[];
  readonly rhythmPattern: string;
  readonly voicingMotion?: 'smooth' | 'open' | 'cluster';
}

export interface ProductionPlanTrack {
  readonly type: 'drums' | 'bass' | 'chords' | 'melody' | string;
  readonly pattern?: string;
  readonly density?: number;
  readonly style?: string;
  readonly sync?: string;
  readonly voicing?: string;
  readonly presence?: string;
  readonly target?: string;
  readonly instrumentHint?: string;
  readonly role?: string;
  readonly activeIn?: readonly ProductionPlanSectionKind[];
}

export interface ProductionPlanExpressive {
  readonly melodicContour?: 'ascending' | 'descending' | 'arch' | 'wave';
  readonly melodicRole?: 'hook' | 'answer' | 'counter' | 'ambient';
  readonly chordToneBias?: number;
  readonly phraseLengthBars?: 2 | 4;
  readonly repetitionVsVariation?: number;
  readonly dynamicArc?: 'lift_to_chorus' | 'flat' | 'crescendo';
}

export interface ProductionPlanPlannerMeta {
  readonly id: 'gemini' | 'openai' | 'anthropic' | 'deterministic' | string;
  readonly model?: string;
}

/**
 * Stable contract between any musical planner and the Project Foundation Model.
 * Planners emit this; PFM consumes only this (never Gemini-specific types).
 */
export interface ProductionPlan {
  readonly schemaVersion: ProductionPlanSchemaVersion;
  readonly prompt: string;
  readonly planner?: ProductionPlanPlannerMeta;

  readonly genre: string;
  readonly mood: string;
  readonly tempoBpm: number;
  readonly key: string;
  /** Requested idea length in bars, clamped to PRODUCTION_PLAN_MAX_BARS. Full structure still carried. */
  readonly bars?: number;
  /** Energy in [0, 1]. */
  readonly energy?: number;

  readonly structure: readonly ProductionPlanStructureEntry[];
  readonly durationMinutes?: number;

  readonly harmony: ProductionPlanHarmony;
  readonly tracks: readonly ProductionPlanTrack[];
  readonly expressive?: ProductionPlanExpressive;

  readonly drumComplexity?: number;
  readonly noteDensity?: number;
  readonly bassStyle?: string;
  readonly melodyIdea?: string;
  readonly energyProfile?: number[] | string;
  readonly chordStyle?: string;
  readonly harmonicStyle?: string;

  readonly extensions?: Readonly<Record<string, unknown>>;
}
