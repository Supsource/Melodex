import type { SectionType, EmotionalArc, DominantRole } from './song';

export type DynamicLevel = 'Sparse' | 'Medium' | 'Dense';

export interface SectionDNA {
  id: string;
  name: string;
  type: SectionType;
  startBar: number;
  lengthBars: number;
  energy: number; // 0-100 scale
  density: DynamicLevel;
  role: DominantRole;
}

export interface InstrumentDNA {
  id: string;
  name: string;
  type: string;
  gmProgram: number;
  role: 'melody' | 'harmony' | 'bass' | 'rhythm' | 'texture' | 'fx';
  octave: number;
  densityMultiplier: number;
}

export interface SongDNA {
  id: string;
  theme: string;
  mood: string;
  genre: string;
  tempo: number;
  key: string;
  timeSignature: [number, number];
  sections: SectionDNA[];
  energyCurve: number[]; // 0-100 values
  emotionalArc: EmotionalArc | string;
  instrumentPalette: InstrumentDNA[];
  mainHookId: string;
  secondaryMotifIds: string[];
  dynamics: DynamicLevel[];
  arrangementDensity: number; // 0-1
  seed: number;
  totalBars: number;
}

export interface SongDNAPlanningInput {
  theme?: string | undefined;
  mood?: string | undefined;
  genre?: string | undefined;
  tempo?: number | undefined;
  key?: string | undefined;
  timeSignature?: [number, number] | undefined;
  seed?: number | undefined;
  durationBars?: number | undefined;
  prompt?: string | undefined;
}
