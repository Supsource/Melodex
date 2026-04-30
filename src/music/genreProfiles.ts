import type { MusicStyle } from '../common/types';

export interface GenreProfile {
  tempoRange: [number, number];
  rhythmStyle: 'swing' | 'straight' | 'varied' | 'bouncy';
  drumPattern: 'lofi' | 'bollywood' | 'punjabi';
  melodyStyle: 'smooth' | 'expressive' | 'repetitive';
  chordStyle: 'jazzy' | 'emotional' | 'open';
  density: 'low' | 'medium' | 'high';
  mixRecipe?: {
    reverb: { wet: number; decay: number };
    delay: { wet: number; feedback: number; timeSeconds: number };
    master: {
      lowCutHz: number;
      presenceHz: number;
      presenceGainDb: number;
      glueThresholdDb: number;
      glueRatio: number;
      saturationDrive: number;
      limiterThresholdDb: number;
      outputGain: number;
    };
  };
}

const DEFAULT_GENRE_PROFILE: GenreProfile = {
  tempoRange: [78, 96],
  rhythmStyle: 'straight',
  drumPattern: 'lofi',
  melodyStyle: 'smooth',
  chordStyle: 'open',
  density: 'medium',
  mixRecipe: {
    reverb: { wet: 0.18, decay: 1.8 },
    delay: { wet: 0.1, feedback: 0.28, timeSeconds: 0.375 },
    master: {
      lowCutHz: 30,
      presenceHz: 6500,
      presenceGainDb: 1.25,
      glueThresholdDb: -10,
      glueRatio: 1.6,
      saturationDrive: 0.1,
      limiterThresholdDb: -1,
      outputGain: 0.85
    }
  }
};

export const GENRE_PROFILES: Record<MusicStyle, GenreProfile> = {
  lofi: {
    tempoRange: [68, 92],
    rhythmStyle: 'swing',
    drumPattern: 'lofi',
    melodyStyle: 'smooth',
    chordStyle: 'jazzy',
    density: 'low',
    mixRecipe: {
      reverb: { wet: 0.22, decay: 2.2 },
      delay: { wet: 0.14, feedback: 0.33, timeSeconds: 0.42 },
      master: {
        lowCutHz: 32,
        presenceHz: 5200,
        presenceGainDb: 0.4,
        glueThresholdDb: -12,
        glueRatio: 1.4,
        saturationDrive: 0.16,
        limiterThresholdDb: -1.2,
        outputGain: 0.82
      }
    }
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
    density: 'medium',
    mixRecipe: {
      reverb: { wet: 0.27, decay: 2.8 },
      delay: { wet: 0.15, feedback: 0.3, timeSeconds: 0.46 },
      master: {
        lowCutHz: 30,
        presenceHz: 6200,
        presenceGainDb: 1.4,
        glueThresholdDb: -10,
        glueRatio: 1.6,
        saturationDrive: 0.1,
        limiterThresholdDb: -1,
        outputGain: 0.86
      }
    }
  },
  punjabi: {
    tempoRange: [98, 136],
    rhythmStyle: 'bouncy',
    drumPattern: 'punjabi',
    melodyStyle: 'repetitive',
    chordStyle: 'open',
    density: 'high',
    mixRecipe: {
      reverb: { wet: 0.1, decay: 1.1 },
      delay: { wet: 0.06, feedback: 0.2, timeSeconds: 0.32 },
      master: {
        lowCutHz: 28,
        presenceHz: 7000,
        presenceGainDb: 1.8,
        glueThresholdDb: -9,
        glueRatio: 1.8,
        saturationDrive: 0.08,
        limiterThresholdDb: -0.8,
        outputGain: 0.9
      }
    }
  },
  edm: {
    tempoRange: [118, 138],
    rhythmStyle: 'straight',
    drumPattern: 'lofi',
    melodyStyle: 'repetitive',
    chordStyle: 'open',
    density: 'high',
    mixRecipe: {
      reverb: { wet: 0.15, decay: 1.5 },
      delay: { wet: 0.08, feedback: 0.24, timeSeconds: 0.3 },
      master: {
        lowCutHz: 35,
        presenceHz: 7800,
        presenceGainDb: 2,
        glueThresholdDb: -8,
        glueRatio: 2.2,
        saturationDrive: 0.12,
        limiterThresholdDb: -0.5,
        outputGain: 0.92
      }
    }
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
