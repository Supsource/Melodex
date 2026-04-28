import type { MusicStyle } from '../common/types';

export interface GenreProfile {
  tempoRange: [number, number];
  rhythmStyle: 'swing' | 'straight' | 'varied' | 'bouncy';
  drumPattern: 'lofi' | 'bollywood' | 'punjabi';
  melodyStyle: 'smooth' | 'expressive' | 'repetitive';
  chordStyle: 'jazzy' | 'emotional' | 'open';
  density: 'low' | 'medium' | 'high';
}

const DEFAULT_GENRE_PROFILE: GenreProfile = {
  tempoRange: [78, 96],
  rhythmStyle: 'straight',
  drumPattern: 'lofi',
  melodyStyle: 'smooth',
  chordStyle: 'open',
  density: 'medium'
};

export const GENRE_PROFILES: Record<MusicStyle, GenreProfile> = {
  lofi: {
    tempoRange: [68, 92],
    rhythmStyle: 'swing',
    drumPattern: 'lofi',
    melodyStyle: 'smooth',
    chordStyle: 'jazzy',
    density: 'low'
  },
  hiphop: {
    tempoRange: [80, 110],
    rhythmStyle: 'straight',
    drumPattern: 'lofi',
    melodyStyle: 'repetitive',
    chordStyle: 'open',
    density: 'medium'
  },
  cinematic: {
    tempoRange: [72, 108],
    rhythmStyle: 'varied',
    drumPattern: 'bollywood',
    melodyStyle: 'expressive',
    chordStyle: 'emotional',
    density: 'medium'
  },
  bollywood: {
    tempoRange: [86, 124],
    rhythmStyle: 'varied',
    drumPattern: 'bollywood',
    melodyStyle: 'expressive',
    chordStyle: 'emotional',
    density: 'medium'
  },
  punjabi: {
    tempoRange: [98, 136],
    rhythmStyle: 'bouncy',
    drumPattern: 'punjabi',
    melodyStyle: 'repetitive',
    chordStyle: 'open',
    density: 'high'
  },
  edm: {
    tempoRange: [118, 138],
    rhythmStyle: 'straight',
    drumPattern: 'lofi',
    melodyStyle: 'repetitive',
    chordStyle: 'open',
    density: 'high'
  },
  jazz: {
    tempoRange: [96, 128],
    rhythmStyle: 'swing',
    drumPattern: 'lofi',
    melodyStyle: 'smooth',
    chordStyle: 'jazzy',
    density: 'medium'
  },
  rock: {
    tempoRange: [108, 144],
    rhythmStyle: 'straight',
    drumPattern: 'lofi',
    melodyStyle: 'expressive',
    chordStyle: 'open',
    density: 'high'
  },
  ambient: {
    tempoRange: [60, 88],
    rhythmStyle: 'straight',
    drumPattern: 'lofi',
    melodyStyle: 'smooth',
    chordStyle: 'open',
    density: 'low'
  },
  world: {
    tempoRange: [84, 120],
    rhythmStyle: 'varied',
    drumPattern: 'bollywood',
    melodyStyle: 'expressive',
    chordStyle: 'emotional',
    density: 'medium'
  }
};

export function getGenreProfile(style: MusicStyle): GenreProfile {
  return GENRE_PROFILES[style] ?? DEFAULT_GENRE_PROFILE;
}
