export type ChordQuality =
  | 'maj' | 'min' | 'dim' | 'aug' | 'sus2' | 'sus4'
  | '7' | 'maj7' | 'm7' | 'm7b5' | 'dim7' | '6' | 'm6'
  | '9' | 'maj9' | 'm9' | 'add9' | 'madd9'
  | '7#9' | '7b9' | '7#11' | '7b13' | 'maj7#11'
  | '11' | '13';

export interface ChordStep {
  bar: number;
  chord: string;
  rootMidi: number;
  quality: ChordQuality;
  chordNotes: number[];
  extension?: number[];
  tension: number;
}

export interface ChordProgression {
  romanNumerals: string[];
  chords: ChordStep[];
  key: string;
  tonic: number;
  isMinor: boolean;
}

export interface SectionHarmonyPlan {
  sectionId: string;
  progression: ChordProgression;
  voicingDensity: 'sparse' | 'medium' | 'dense';
  tensionArc: number[];
}

export interface VoiceLeadingResult {
  previousChord: number[];
  nextChord: number[];
  smoothConnections: [number, number][];
}
