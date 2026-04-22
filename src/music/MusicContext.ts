import type { ArrangementSection } from '@common/types';

export interface ChordStep {
  bar: number;
  chord: string;
  rootMidi: number;
  chordNotes: number[];
  quality: string;
}

export interface MusicContext {
  sectionType: ArrangementSection;
  genre: string;
  key: string;
  isMinor: boolean;
  bpm: number;
  barStart: number;
  barLength: number;
  chordProgression: ChordStep[];
  intensity: number;
  noteDensity: number;
  drumComplexity: number;
  seed: string;
}

export interface SectionDefaults {
  intensity: number;
  noteDensity: number;
  drumComplexity: number;
}

export const SECTION_DEFAULTS: Record<ArrangementSection, SectionDefaults> = {
  intro: { intensity: 0.4, noteDensity: 0.34, drumComplexity: 0.18 },
  verse: { intensity: 0.68, noteDensity: 0.56, drumComplexity: 0.58 },
  chorus: { intensity: 0.94, noteDensity: 0.84, drumComplexity: 0.9 },
  bridge: { intensity: 0.74, noteDensity: 0.54, drumComplexity: 0.42 },
  outro: { intensity: 0.36, noteDensity: 0.22, drumComplexity: 0.16 },
  build: { intensity: 0.8, noteDensity: 0.7, drumComplexity: 0.75 },
  break: { intensity: 0.5, noteDensity: 0.3, drumComplexity: 0.3 }
};

export function createMusicContext(params: {
  sectionType: ArrangementSection;
  genre: string;
  key: string;
  isMinor: boolean;
  bpm: number;
  barStart: number;
  barLength: number;
  chordProgression: ChordStep[];
  seed: string;
}): MusicContext {
  const defaults = SECTION_DEFAULTS[params.sectionType] ?? SECTION_DEFAULTS.verse;
  
  return {
    ...params,
    intensity: defaults.intensity,
    noteDensity: defaults.noteDensity,
    drumComplexity: defaults.drumComplexity
  };
}