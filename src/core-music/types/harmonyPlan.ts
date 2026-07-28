import type { ChordStep, SectionHarmonyPlan } from './chord';

export interface SectionHarmony {
  sectionId: string;
  sectionName: string;
  chords: ChordStep[];
  romanNumerals: string[];
  borrowedChordsUsed: string[];
  tensionProfile: number[]; // 0-1 per bar
  releasePoints: number[]; // bar numbers where tension releases
  inversionsUsed: number[]; // 0 = root, 1 = 1st inv, 2 = 2nd inv
}

export interface VoiceLeadingConnection {
  fromBar: number;
  toBar: number;
  voiceDistances: number[];
  averageDistance: number;
}

export interface HarmonyPlan {
  key: string;
  tonic: number;
  isMinor: boolean;
  sections: SectionHarmony[];
  fullHarmonicPlans: SectionHarmonyPlan[];
  voiceLeadingSummary: VoiceLeadingConnection[];
  modalInterchangeCount: number;
  averageTension: number;
}
