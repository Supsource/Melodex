export interface SectionArrangement {
  sectionId: string;
  sectionName: string;
  sectionType: string;
  activeInstruments: string[];
  mutedInstruments: string[];
  entrances: string[];
  exits: string[];
  layering: string[];
  octaveDoubling: string[];
  contrastScore: number; // 0-1
}

export interface ArrangementTimeline {
  songId: string;
  totalSections: number;
  sectionArrangements: SectionArrangement[];
  allInstruments: string[];
  maxContrast: boolean;
}
