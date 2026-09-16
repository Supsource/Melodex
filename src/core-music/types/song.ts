export type SectionType =
  | 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro'
  | 'build' | 'break' | 'pre_chorus' | 'drop' | 'interlude';

export type EmotionalArc = 'dark_to_bright' | 'bright_to_dark' | 'steady' | 'wave' | 'climax';

export type DominantRole = 'build_up' | 'release' | 'climax' | 'cooldown' | 'transition';

export interface EnergyPoint {
  bar: number;
  energy: number;
  density: number;
  tension: number;
}

export interface SectionIntent {
  id: string;
  type: SectionType;
  index: number;
  startBar: number;
  length: number;
  energy: number;
  density: number;
  intensity: number;
  harmonicTension: number;
  dominantRole: DominantRole;
  transitionIn: string | null;
  transitionOut: string | null;
}

export interface InstrumentRole {
  trackId: string;
  name: string;
  type: string;
  gmProgram: number;
  role: 'melody' | 'harmony' | 'bass' | 'rhythm' | 'texture' | 'fx';
  octave: number;
  densityMultiplier: number;
  /** Section kinds this track should play in. When set, ArrangementEngine honors it over energy gates. */
  activeIn?: string[];
}

export interface MotifIntent {
  id: string;
  intervals: number[];
  rhythm: number[];
  contour: 'ascending' | 'descending' | 'arch' | 'wave' | 'jagged';
  phraseLength: number;
  seed: number;
}

export interface TransitionIntent {
  id: string;
  fromSection: string;
  toSection: string;
  type: 'buildup' | 'breakdown' | 'fill' | 'cut' | 'crossfade' | 'drop' | 'lift';
  lengthBars: number;
  intensity: number;
}

export interface SongIntent {
  id: string;
  tempo: number;
  key: string;
  tonic: number;
  isMinor: boolean;
  scale: number[];
  timeSignature: [number, number];
  emotionalArc: EmotionalArc;
  sections: SectionIntent[];
  motifs: MotifIntent[];
  instrumentRoles: InstrumentRole[];
  transitions: TransitionIntent[];
  energyCurve: EnergyPoint[];
  totalBars: number;
  seed: number;
  genre: string;
  mood: string;
  /** LLM MusicPlan chord symbols, e.g. ["Dm","Bb","F","C"]. When set, HarmonicArchitect must use them. */
  explicitProgression?: string[];
  /** Set when explicitProgression was supplied but could not be parsed; genre templates are used instead. */
  harmonyFallbackReason?: string;
  dna?: import('./songDNA').SongDNA | undefined;
  structurePlan?: import('./structurePlan').SongStructurePlan | undefined;
  hooks?: import('./hook').HookSet | undefined;
  harmonyPlan?: import('./harmonyPlan').HarmonyPlan | undefined;
  rhythmPlan?: import('./rhythmPlan').RhythmPlan | undefined;
  arrangementTimeline?: import('./arrangementTimeline').ArrangementTimeline | undefined;
  motifPlan?: import('./motifEngine').MotifStructurePlan | undefined;
  productionPlan?: import('./production').ProductionPlan | undefined;
  /** From musicPlan.expressive — consumed by MelodyArchitect. */
  expressive?: {
    melodicContour?: 'ascending' | 'descending' | 'arch' | 'wave';
    phraseLengthBars?: 2 | 4;
    repetitionVsVariation?: number;
    dynamicArc?: 'lift_to_chorus' | 'flat' | 'crescendo';
  };
  /** Phrase-level performance recipe (Phase 2). */
  performancePlan?: import('./performance').PerformancePlan | undefined;
  /** When set and not `algorithmic`, SongGenerator consults composerScore. Default is algorithmic. */
  compositionMode?: import('../composer/types').CompositionMode;
  composerScore?: import('../composer/types').ComposerScore;
  composerSource?: import('../composer/types').ComposerSource;
  composerIssues?: import('../composer/types').ComposerIssue[];
  composerFallbacks?: import('../composer/types').ComposerFallback[];
  composerCoverage?: import('../composer/types').ComposerCoverageEntry[];
}

export interface PlanSectionSpec {
  id: string;
  type: SectionType;
  bars: number;
}

export interface SongBrainInput {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
  sectionOverrides?: Partial<SectionIntent>[] | undefined;
  /** Exact MusicPlan structure — skips GENRE_STRUCTURES and bar rounding. */
  planSections?: PlanSectionSpec[];
  /** Existing DAW tracks mapped to generation roles — skips genre palettes. */
  instrumentRoles?: InstrumentRole[];
    explicitProgression?: string[];
    harmonyFallbackReason?: string;
    expressive?: SongIntent['expressive'];
}
