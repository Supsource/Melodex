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
  dna?: import('./songDNA').SongDNA | undefined;
  structurePlan?: import('./structurePlan').SongStructurePlan | undefined;
  hooks?: import('./hook').HookSet | undefined;
  harmonyPlan?: import('./harmonyPlan').HarmonyPlan | undefined;
  rhythmPlan?: import('./rhythmPlan').RhythmPlan | undefined;
  arrangementTimeline?: import('./arrangementTimeline').ArrangementTimeline | undefined;
  motifPlan?: import('./motifEngine').MotifStructurePlan | undefined;
  productionPlan?: import('./production').ProductionPlan | undefined;
}

export interface SongBrainInput {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
  sectionOverrides?: Partial<SectionIntent>[] | undefined;
}
