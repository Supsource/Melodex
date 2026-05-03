import type { MidiNoteEvent } from '../common/types';
import { deterministicRange } from './grooveHumanizer';
import { applyGroove as applyProductionGroove } from '../music/productionMidi';

export interface GenreConfig {
  id: string;

  swing: number;
  timingHumanize: number;

  drumStyle: 'lofi' | 'punjabi' | 'trap' | 'edm';
  drumDensity: number;

  bassStyle: 'smooth' | 'punchy' | 'rolling';
  bassRhythmComplexity: number;

  chordStyle: 'jazzy' | 'simple' | 'folk' | 'ambient';
  chordDensity: number;

  melodyStyle: 'sparse' | 'jazzy' | 'folk' | 'hooky';
  motifRepetition: number;

  introDensity: number;
  verseDensity: number;
  chorusDensity: number;
}

export const LOFI_CONFIG: GenreConfig = {
  id: 'lofi',
  swing: 0.35,
  timingHumanize: 0.2,
  drumStyle: 'lofi',
  drumDensity: 0.4,
  bassStyle: 'smooth',
  bassRhythmComplexity: 0.3,
  chordStyle: 'jazzy',
  chordDensity: 0.5,
  melodyStyle: 'jazzy',
  motifRepetition: 0.4,
  introDensity: 0.2,
  verseDensity: 0.5,
  chorusDensity: 0.7
};

export const PUNJABI_CONFIG: GenreConfig = {
  id: 'punjabi',
  swing: 0.05,
  timingHumanize: 0.05,
  drumStyle: 'punjabi',
  drumDensity: 0.8,
  bassStyle: 'punchy',
  bassRhythmComplexity: 0.7,
  chordStyle: 'folk',
  chordDensity: 0.6,
  melodyStyle: 'hooky',
  motifRepetition: 0.8,
  introDensity: 0.3,
  verseDensity: 0.7,
  chorusDensity: 1.0
};

export function resolveGenre(prompt: string): GenreConfig {
  const p = prompt.toLowerCase();

  if (p.includes('punjabi')) return PUNJABI_CONFIG;
  if (p.includes('lofi')) return LOFI_CONFIG;

  return LOFI_CONFIG;
}

/**
 * Post-generation swing + micro-timing + velocity humanization (deterministic).
 */
export function applyGroove(notes: MidiNoteEvent[], genre: GenreConfig, seedBase: string): MidiNoteEvent[] {
  return applyProductionGroove(notes, genre, seedBase);
}

export function genreSectionDensityFactor(section: string, genre: GenreConfig): number {
  switch (section) {
    case 'intro':
      return genre.introDensity;
    case 'verse':
      return genre.verseDensity;
    case 'chorus':
      return genre.chorusDensity;
    case 'bridge':
    case 'build':
    case 'break':
    case 'outro':
      return clamp01((genre.verseDensity + genre.chorusDensity) / 2);
    default:
      return genre.verseDensity;
  }
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0.05, x));
}
