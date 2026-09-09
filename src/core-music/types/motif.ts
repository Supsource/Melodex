export type ContourType = 'ascending' | 'descending' | 'arch' | 'wave' | 'jagged';

export type MotifVariationType =
  | 'repeat' | 'sequence' | 'inversion' | 'retrograde'
  | 'fragment' | 'augmentation' | 'diminution';

export interface MotifSignature {
  intervals: number[];
  rhythm: number[];
  length: number;
}

export interface PhraseNote {
  pitch: number;
  startBeat: number;
  duration: number;
  velocity: number;
  articulation?: import('./performance').ArticulationType;
}

export interface Phrase {
  notes: PhraseNote[];
  contour: ContourType;
  lengthBars: number;
}

export interface MotifState {
  role: string;
  sectionType: string;
  occurrence: number;
  signature: MotifSignature;
  variations: MotifSignature[];
}
