export type SubdivisionType = '8th' | '16th' | 'triplet';

export interface DrumPatternDNA {
  kickHits: number[]; // 16th note grid positions (0-15)
  snareHits: number[];
  hihatPositions: number[];
  openhatPositions: number[];
  ghostNotePositions: number[];
}

export interface SectionGroovePlan {
  sectionId: string;
  sectionName: string;
  sectionType: string;
  drumPattern: DrumPatternDNA;
  syncopation: number; // 0-1 off-beat emphasis score
  swing: number; // 0-1 swing timing offset
  subdivision: SubdivisionType;
  accents: number[]; // 16-element velocity accent multipliers (0-1)
  rhythmicMotif: number[]; // e.g. [1, 0.5, 0.5, 2]
  evolution: string; // Description of how groove evolved for this section
}

export interface RhythmIdentity {
  coreMotif: number[];
  commonAccents: number[];
}

export interface RhythmPlan {
  genre: string;
  tempo: number;
  globalSubdivision: SubdivisionType;
  globalSwing: number;
  sectionGrooves: SectionGroovePlan[];
  rhythmIdentity: RhythmIdentity;
}
