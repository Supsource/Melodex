import type { MusicStyle, TrackType } from '@common/types';
import { getGenreProfile } from '../../music/genreProfiles';
import type { MasterBusConfig } from '../../renderer/audio/masterBus';
import type { SendBusesConfig } from './sendBuses';

export interface GenreMixRecipe {
  sends: SendBusesConfig;
  master: MasterBusConfig;
  trackSends: Partial<Record<TrackType, { reverb?: number; delay?: number }>>;
}

const DEFAULT_RECIPE: GenreMixRecipe = {
  sends: {
    reverbWet: 0.18,
    reverbDecay: 1.8,
    delayWet: 0.1,
    delayFeedback: 0.28,
    delayTimeSeconds: 0.375
  },
  master: {
    lowCutHz: 30,
    presenceHz: 6500,
    presenceGainDb: 1.2,
    glueThresholdDb: -10,
    glueRatio: 1.6,
    saturationDrive: 0.1,
    limiterThresholdDb: -1,
    outputGain: 0.85
  },
  trackSends: {
    drums: { reverb: 0.05, delay: 0 },
    bass: { reverb: 0.02, delay: 0.01 },
    piano: { reverb: 0.24, delay: 0.12 },
    pads: { reverb: 0.34, delay: 0.1 },
    lead: { reverb: 0.32, delay: 0.18 }
  }
};

const RECIPES: Partial<Record<MusicStyle, GenreMixRecipe>> = {
  lofi: {
    ...DEFAULT_RECIPE,
    sends: { reverbWet: 0.22, reverbDecay: 2.2, delayWet: 0.14, delayFeedback: 0.33, delayTimeSeconds: 0.42 },
    master: { lowCutHz: 32, presenceHz: 5200, presenceGainDb: 0.4, glueThresholdDb: -12, glueRatio: 1.4, saturationDrive: 0.16, limiterThresholdDb: -1.2, outputGain: 0.82 }
  },
  punjabi: {
    ...DEFAULT_RECIPE,
    sends: { reverbWet: 0.1, reverbDecay: 1.1, delayWet: 0.06, delayFeedback: 0.2, delayTimeSeconds: 0.32 },
    master: { lowCutHz: 28, presenceHz: 7000, presenceGainDb: 1.8, glueThresholdDb: -9, glueRatio: 1.8, saturationDrive: 0.08, limiterThresholdDb: -0.8, outputGain: 0.9 }
  },
  bollywood: {
    ...DEFAULT_RECIPE,
    sends: { reverbWet: 0.27, reverbDecay: 2.8, delayWet: 0.15, delayFeedback: 0.3, delayTimeSeconds: 0.46 },
    master: { lowCutHz: 30, presenceHz: 6200, presenceGainDb: 1.4, glueThresholdDb: -10, glueRatio: 1.6, saturationDrive: 0.1, limiterThresholdDb: -1, outputGain: 0.86 }
  },
  edm: {
    ...DEFAULT_RECIPE,
    sends: { reverbWet: 0.15, reverbDecay: 1.5, delayWet: 0.08, delayFeedback: 0.24, delayTimeSeconds: 0.3 },
    master: { lowCutHz: 35, presenceHz: 7800, presenceGainDb: 2, glueThresholdDb: -8, glueRatio: 2.2, saturationDrive: 0.12, limiterThresholdDb: -0.5, outputGain: 0.92 }
  }
};

export function recipeForStyle(style: MusicStyle | string | undefined): GenreMixRecipe {
  const normalized = (style ?? 'lofi') as MusicStyle;
  const profile = getGenreProfile(normalized);
  const base = RECIPES[normalized] ?? DEFAULT_RECIPE;
  const profileMix = profile.mixRecipe;
  const merged: GenreMixRecipe = profileMix
    ? {
        ...base,
        sends: {
          ...base.sends,
          reverbWet: profileMix.reverb.wet,
          reverbDecay: profileMix.reverb.decay,
          delayWet: profileMix.delay.wet,
          delayFeedback: profileMix.delay.feedback,
          delayTimeSeconds: profileMix.delay.timeSeconds
        },
        master: {
          ...base.master,
          ...profileMix.master
        }
      }
    : base;

  if (profile.density === 'high') {
    return {
      ...merged,
      master: {
        ...merged.master,
        glueThresholdDb: (merged.master.glueThresholdDb ?? -10) - 1
      }
    };
  }
  return merged;
}

export function defaultTrackSendForType(
  recipe: GenreMixRecipe,
  trackType: TrackType
): { reverb: number; delay: number } {
  const config = recipe.trackSends[trackType] ?? {};
  return {
    reverb: config.reverb ?? 0.14,
    delay: config.delay ?? 0.06
  };
}
