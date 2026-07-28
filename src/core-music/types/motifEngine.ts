import type { Hook } from './hook';

export type MotifTransformationType =
  | 'transpose'
  | 'invert'
  | 'retrograde'
  | 'rhythmic_variation'
  | 'ornamentation'
  | 'octave_displacement';

export interface MotifTransformationOptions {
  semitones?: number;
  axisPitch?: number;
  rhythmFactor?: number;
  octaves?: number;
  seed?: string | number;
}

export interface SectionMotifAssignment {
  sectionId: string;
  sectionName: string;
  sectionType: string;
  baseHookId: string;
  transformation?: MotifTransformationType | undefined;
  motifLabel: string; // e.g. "A", "A'", "B", "A''"
}

export interface MotifStructurePlan {
  assignments: SectionMotifAssignment[];
  motifSequenceLabel: string; // e.g. "A - A - B - A'"
}
