import type { GenNote } from '../types/note';
import type { SectionType } from '../types/song';

export type CompositionMode = 'algorithmic' | 'llm_composed' | 'hybrid';

export type ComposerTrackId = 'chords' | 'bass' | 'melody' | 'drums';

export type ComposerCoverageSource = 'composer' | 'algorithmic' | 'fallback';

/** How the attached ComposerScore was produced. Never `'fixture'` on the live create_song path. */
export type ComposerSource = 'llm' | 'algorithmic' | 'fixture' | 'fallback';

export type ComposerIssueSeverity = 'syntax' | 'musical';

export interface ComposerVariation {
  mode?: 'none' | 'subtle' | undefined;
  ending?: 'none' | 'cadence' | 'rest' | undefined;
  /** Semitones added to pitched notes on copies after the first. Drums are unchanged. */
  octaveShift?: number | undefined;
}

export interface ComposerPhrase {
  notation: string;
  /** Cell length in bars. Notation is timed inside this window only. */
  bars: number;
  /** Default 1: do not stretch or tile. `'fill'` tiles floor(section/cell) copies. */
  repeat?: number | 'fill' | undefined;
  variation?: ComposerVariation | undefined;
}

export interface ComposerSectionSpec {
  id: string;
  name: SectionType;
  order: number;
  startBar: number;
  bars: number;
}

export interface ComposerSectionMaterial {
  id: string;
  name: SectionType;
  order: number;
  tracks: Partial<Record<ComposerTrackId, ComposerPhrase>>;
}

export interface ComposerScore {
  version: 1;
  tempo: number;
  key: string;
  sections: ComposerSectionMaterial[];
}

export interface ComposerRequest {
  userPrompt: string;
  compositionMode: CompositionMode;
  tempo: number;
  key: string;
  timeSignature: string;
  sections: ComposerSectionSpec[];
  tracks: Array<{ role: ComposerTrackId; trackId: string }>;
  harmony?: { progression: string[] };
  motifs?: unknown;
  energyCurve?: unknown;
  constraints?: string[];
  preserve?: string[];
  change?: string[];
  existingScore?: ComposerScore;
}

export interface ComposerIssue {
  sectionId: string;
  track: ComposerTrackId;
  code: string;
  message: string;
  severity: ComposerIssueSeverity;
}

export interface ComposerFallback {
  sectionId: string;
  track: ComposerTrackId;
  reason: string;
}

export interface ComposerCoverageEntry {
  sectionId: string;
  track: ComposerTrackId;
  source: ComposerCoverageSource;
}

export interface ComposerGenerationContext {
  issues: ComposerIssue[];
  fallbacks: ComposerFallback[];
  coverage: ComposerCoverageEntry[];
}

export interface CompileResult {
  notes: GenNote[];
  /** Beats occupied by this compile (cell window, or tiled copies). Never the leftover section. */
  durationBeats: number;
  issues: ComposerIssue[];
  valid: boolean;
}

export type MusicalCheckContext = {
  role: ComposerTrackId;
  sectionId: string;
  sectionBars: number;
  phrase: ComposerPhrase;
  notes: GenNote[];
  key: string;
};

export type MusicalCheck = (ctx: MusicalCheckContext) => ComposerIssue[];
