import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

export interface GenreTemplate {
  bpmRange: [number, number];
  swing: number;
  preferredInstruments: string[];
  chordStyle: 'major' | 'minor' | 'modal';
}

export const GENRE_TEMPLATES: Record<string, GenreTemplate> = {
  lofi: {
    bpmRange: [70, 90],
    swing: 0.14,
    preferredInstruments: [
      'rhodes',
      'felt-piano',
      'neo-piano',
      'detuned-piano',
      'lofi-guitar',
      'jazz-guitar',
      'soft-bass',
      'lofi-sub',
      'round-bass',
      'lofi-kit',
      'vinyl-kit',
      'dusty-kit',
      'breakbeat-kit',
    ],
    chordStyle: 'minor'
  },
  hiphop: {
    bpmRange: [80, 120],
    swing: 0.08,
    preferredInstruments: ['808', 'trap-kit', 'dark-pad'],
    chordStyle: 'minor'
  },
  trap: {
    bpmRange: [140, 150],
    swing: 0.05,
    preferredInstruments: ['808', 'trap-kit', 'dark-lead'],
    chordStyle: 'minor'
  },
  cinematic: {
    bpmRange: [80, 110],
    swing: 0.02,
    preferredInstruments: ['strings', 'grand-piano', 'taiko'],
    chordStyle: 'minor'
  },
  edm: {
    bpmRange: [120, 140],
    swing: 0.02,
    preferredInstruments: ['supersaw', 'house-kit', 'sidechain'],
    chordStyle: 'major'
  },
  jazz: {
    bpmRange: [100, 130],
    swing: 0.12,
    preferredInstruments: ['rhodes', 'upright-bass', 'jazz-kit'],
    chordStyle: 'major'
  },
  rock: {
    bpmRange: [110, 140],
    swing: 0.06,
    preferredInstruments: ['electric-guitar', 'rock-kit'],
    chordStyle: 'major'
  },
  ambient: {
    bpmRange: [60, 90],
    swing: 0.0,
    preferredInstruments: ['ambient-pad', 'field-recording'],
    chordStyle: 'modal'
  },
  bollywood: {
    bpmRange: [80, 120],
    swing: 0.08,
    preferredInstruments: ['bansuri', 'tabla', 'string-ensemble'],
    chordStyle: 'minor'
  },
  world: {
    bpmRange: [80, 120],
    swing: 0.06,
    preferredInstruments: ['acoustic-guitar', 'percussion-world'],
    chordStyle: 'minor'
  }
};

export function getGenreTemplate(genre: string): GenreTemplate {
  return GENRE_TEMPLATES[genre] ?? GENRE_TEMPLATES.lofi as GenreTemplate;
}

export function suggestBpmForGenre(genre: string, token: string): number {
  const template = getGenreTemplate(genre);
  const index = deterministicRange(`${token}:genre-bpm:${genre}`, template.bpmRange[0], template.bpmRange[1]);
  return Math.round(index);
}

export function shouldPreferInstrument(instrument: string, genre: string, token: string): boolean {
  const template = getGenreTemplate(genre);
  const isPreferred = template.preferredInstruments.includes(instrument);
  
  if (isPreferred) {
    return deterministicUnit(`${token}:prefer:${genre}:${instrument}`) < 0.7;
  }
  
  return deterministicUnit(`${token}:prefer:${genre}:${instrument}`) < 0.3;
}

export function getChordStyle(genre: string): 'major' | 'minor' | 'modal' {
  return getGenreTemplate(genre).chordStyle;
}

export function getSwingAmount(genre: string): number {
  return getGenreTemplate(genre).swing;
}

export function applySwingToStep(stepIndex: number, swingAmount: number): number {
  if (stepIndex % 2 === 1 && swingAmount > 0) {
    return swingAmount * 0.25;
  }
  return 0;
}