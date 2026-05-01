/**
 * Backbone vs breathe: foundations span sections; melody/FX stay sparse on purpose.
 */

import type { Track, TrackContinuityTier, TrackType } from '../common/types';

function tierFromTrackType(type: TrackType): TrackContinuityTier {
  switch (type) {
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
    case 'piano':
    case 'electric_piano':
    case 'organ':
    case 'pads':
    case 'ambient_pad':
    case 'choir_pad':
    case 'strings':
    case 'cello':
    case 'guitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
    case 'synth':
      return 'foundation';

    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
    case 'percussion':
      return 'rhythm';

    case 'lead':
    case 'synth_lead':
    case 'pluck':
    case 'violin':
    case 'vocals':
    case 'bansuri':
    case 'flute':
    case 'sitar':
      return 'lead';

    case 'ambient':
    case 'fx':
    case 'riser':
    case 'impact':
    case 'noise':
    case 'audio':
    case 'other':
    default:
      return 'fx';
  }
}

/** Explicit `continuityTier` on the track overrides the default from `type`. */
export function resolveTrackContinuityTier(track: Pick<Track, 'type' | 'continuityTier'>): TrackContinuityTier {
  if (track.continuityTier) {
    return track.continuityTier;
  }
  return tierFromTrackType(track.type);
}
