import type { MidiGenNote, MusicStyle } from '../common/types';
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
  introDensity: 0.35,
  verseDensity: 0.65,
  chorusDensity: 0.85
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
  introDensity: 0.4,
  verseDensity: 0.75,
  chorusDensity: 1.0
};

export const HIPHOP_CONFIG: GenreConfig = {
  id: 'hiphop',
  swing: 0.25,
  timingHumanize: 0.15,
  drumStyle: 'lofi',
  drumDensity: 0.5,
  bassStyle: 'punchy',
  bassRhythmComplexity: 0.6,
  chordStyle: 'simple',
  chordDensity: 0.35,
  melodyStyle: 'hooky',
  motifRepetition: 0.6,
  introDensity: 0.3,
  verseDensity: 0.5,
  chorusDensity: 0.8,
};

export const CINEMATIC_CONFIG: GenreConfig = {
  id: 'cinematic',
  swing: 0.1,
  timingHumanize: 0.05,
  drumStyle: 'edm',
  drumDensity: 0.6,
  bassStyle: 'smooth',
  bassRhythmComplexity: 0.4,
  chordStyle: 'ambient',
  chordDensity: 0.7,
  melodyStyle: 'sparse',
  motifRepetition: 0.3,
  introDensity: 0.3,
  verseDensity: 0.5,
  chorusDensity: 0.9,
};

export const EDM_CONFIG: GenreConfig = {
  id: 'edm',
  swing: 0.05,
  timingHumanize: 0.03,
  drumStyle: 'edm',
  drumDensity: 0.8,
  bassStyle: 'rolling',
  bassRhythmComplexity: 0.7,
  chordStyle: 'simple',
  chordDensity: 0.6,
  melodyStyle: 'hooky',
  motifRepetition: 0.5,
  introDensity: 0.2,
  verseDensity: 0.45,
  chorusDensity: 0.95,
};

export const JAZZ_CONFIG: GenreConfig = {
  id: 'jazz',
  swing: 0.5,
  timingHumanize: 0.3,
  drumStyle: 'lofi',
  drumDensity: 0.3,
  bassStyle: 'smooth',
  bassRhythmComplexity: 0.5,
  chordStyle: 'jazzy',
  chordDensity: 0.7,
  melodyStyle: 'jazzy',
  motifRepetition: 0.3,
  introDensity: 0.4,
  verseDensity: 0.6,
  chorusDensity: 0.85,
};

export const ROCK_CONFIG: GenreConfig = {
  id: 'rock',
  swing: 0.1,
  timingHumanize: 0.1,
  drumStyle: 'trap',
  drumDensity: 0.7,
  bassStyle: 'punchy',
  bassRhythmComplexity: 0.6,
  chordStyle: 'simple',
  chordDensity: 0.7,
  melodyStyle: 'hooky',
  motifRepetition: 0.5,
  introDensity: 0.3,
  verseDensity: 0.55,
  chorusDensity: 0.9,
};

export const AMBIENT_CONFIG: GenreConfig = {
  id: 'ambient',
  swing: 0.2,
  timingHumanize: 0.25,
  drumStyle: 'lofi',
  drumDensity: 0.15,
  bassStyle: 'smooth',
  bassRhythmComplexity: 0.15,
  chordStyle: 'ambient',
  chordDensity: 0.6,
  melodyStyle: 'sparse',
  motifRepetition: 0.2,
  introDensity: 0.2,
  verseDensity: 0.4,
  chorusDensity: 0.65,
};

export const BOLLYWOOD_CONFIG: GenreConfig = {
  id: 'bollywood',
  swing: 0.05,
  timingHumanize: 0.05,
  drumStyle: 'punjabi',
  drumDensity: 0.7,
  bassStyle: 'punchy',
  bassRhythmComplexity: 0.6,
  chordStyle: 'folk',
  chordDensity: 0.6,
  melodyStyle: 'hooky',
  motifRepetition: 0.7,
  introDensity: 0.35,
  verseDensity: 0.7,
  chorusDensity: 0.95,
};

export function styleToGenreConfig(style: MusicStyle): GenreConfig {
  switch (style) {
    case 'lofi': return LOFI_CONFIG;
    case 'hiphop': return HIPHOP_CONFIG;
    case 'cinematic': return CINEMATIC_CONFIG;
    case 'edm': return EDM_CONFIG;
    case 'jazz': return JAZZ_CONFIG;
    case 'rock': return ROCK_CONFIG;
    case 'ambient': return AMBIENT_CONFIG;
    case 'bollywood': return BOLLYWOOD_CONFIG;
    case 'world': return BOLLYWOOD_CONFIG;
    default: return LOFI_CONFIG;
  }
}

export function resolveGenre(prompt: string): GenreConfig {
  const p = prompt.toLowerCase();

  if (p.includes('punjabi')) return PUNJABI_CONFIG;
  if (p.includes('lofi')) return LOFI_CONFIG;

  return LOFI_CONFIG;
}

/**
 * Post-generation swing + micro-timing + velocity humanization (deterministic).
 */
export function applyGroove(notes: MidiGenNote[], genre: GenreConfig, seedBase: string): MidiGenNote[] {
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
