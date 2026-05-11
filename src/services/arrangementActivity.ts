import type { ArrangementSection, TrackType } from '../common/types';
import { deterministicRange } from '../musicEngine/grooveHumanizer';
import { resolveTrackContinuityTier } from '../musicEngine/trackContinuity';

/** Legacy coarse bucket for stochastic lead/FX thinning (tier-specific rules win first). */
type ActivityTrack = 'drums' | 'bass' | 'piano' | 'pads' | 'lead' | 'fx';

function normalizeTrackType(trackType: TrackType): ActivityTrack {
  if (trackType === 'kick' || trackType === 'snare' || trackType === 'hihat' || trackType === 'clap') {
    return 'drums';
  }
  if (trackType === 'sub_bass' || trackType === 'synth_bass') {
    return 'bass';
  }
  if (
    trackType === 'electric_piano'
    || trackType === 'organ'
    || trackType === 'guitar'
    || trackType === 'acoustic_guitar'
    || trackType === 'electric_guitar'
  ) {
    return 'piano';
  }
  if (
    trackType === 'strings'
    || trackType === 'synth'
    || trackType === 'choir_pad'
    || trackType === 'ambient'
    || trackType === 'ambient_pad'
  ) {
    return 'pads';
  }
  if (
    trackType === 'synth_lead'
    || trackType === 'pluck'
    || trackType === 'vocals'
    || trackType === 'violin'
    || trackType === 'cello'
    || trackType === 'bansuri'
    || trackType === 'flute'
    || trackType === 'sitar'
  ) {
    return 'lead';
  }
  if (trackType === 'riser' || trackType === 'impact' || trackType === 'noise' || trackType === 'percussion') {
    return 'fx';
  }
  if (trackType === 'audio' || trackType === 'other') {
    return 'pads';
  }
  return trackType as ActivityTrack;
}

/** Optional hints so AI-orchestrated primary melody is not randomly muted. */
export type TrackPlayOptions = {
  aiMusicPlanApplied?: boolean;
  primaryMelody?: boolean;
};

/**
 * Whether a track participates in this section — tier-first so bass/pads/chords aren't
 * diced by random omission (foundation), rhythm stays mostly on, melody/FX can drop.
 */
export function shouldTrackPlay(
  trackType: TrackType,
  section: ArrangementSection,
  seed: string,
  opts?: TrackPlayOptions
): boolean {
  const tier = resolveTrackContinuityTier({ type: trackType });
  const r = deterministicRange(`${seed}:${tier}:${normalizeTrackType(trackType)}:${section}`, 0, 1);

  const leadKind = normalizeTrackType(trackType) === 'lead';
  if (
    opts?.aiMusicPlanApplied === true &&
    opts?.primaryMelody === true &&
    leadKind &&
    (section === 'verse' || section === 'chorus' || section === 'bridge' || section === 'build')
  ) {
    return true;
  }

  if (tier === 'foundation') {
    if (section === 'break') {
      return r > 0.35;
    }
    return true;
  }

  if (tier === 'rhythm') {
    if (section === 'break') {
      return r > 0.42;
    }
    /* Bed tracks should not RNG-mute entire intro/outro spans — that reads as broken timelines. */
    return true;
  }

  const t = normalizeTrackType(trackType);

  const rules: Partial<Record<ArrangementSection, Record<ActivityTrack, boolean>>> = {
    intro: {
      drums: r > 0.55,
      bass: true,
      piano: true,
      pads: true,
      lead: false,
      fx: r > 0.5
    },
    verse: {
      drums: true,
      bass: true,
      piano: true,
      pads: true,
      lead: r > 0.62,
      fx: r > 0.38
    },
    chorus: {
      drums: true,
      bass: true,
      piano: true,
      pads: true,
      lead: r > 0.48,
      fx: true
    },
    bridge: {
      drums: true,
      bass: true,
      piano: true,
      pads: true,
      lead: r > 0.55,
      fx: r > 0.42
    },
    build: {
      drums: true,
      bass: true,
      piano: true,
      pads: true,
      lead: r > 0.58,
      fx: true
    },
    outro: {
      drums: r > 0.48,
      bass: true,
      piano: true,
      pads: true,
      lead: false,
      fx: r > 0.5
    },
    break: {
      drums: r > 0.45,
      bass: true,
      piano: r > 0.5,
      pads: r > 0.52,
      lead: r > 0.72,
      fx: true
    }
  };

  return rules[section]?.[t] ?? true;
}

export function getLoopLength(seed: string): number {
  const r = deterministicRange(seed, 0, 1);
  if (r < 0.28) {
    return 1;
  }
  if (r < 0.58) {
    return 2;
  }
  if (r < 0.82) {
    return 4;
  }
  return 8;
}
