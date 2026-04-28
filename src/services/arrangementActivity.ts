import type { ArrangementSection, TrackType } from '../common/types';
import { deterministicRange } from '../musicEngine/grooveHumanizer';

type ActivityTrack = 'drums' | 'bass' | 'piano' | 'pads' | 'lead' | 'fx';

function normalizeTrackType(trackType: TrackType): ActivityTrack {
  if (trackType === 'kick' || trackType === 'snare' || trackType === 'hihat' || trackType === 'clap') return 'drums';
  if (trackType === 'sub_bass' || trackType === 'synth_bass') return 'bass';
  if (trackType === 'electric_piano' || trackType === 'organ' || trackType === 'guitar' || trackType === 'acoustic_guitar' || trackType === 'electric_guitar') return 'piano';
  if (trackType === 'strings' || trackType === 'synth' || trackType === 'choir_pad' || trackType === 'ambient' || trackType === 'ambient_pad') return 'pads';
  if (trackType === 'synth_lead' || trackType === 'pluck' || trackType === 'vocals' || trackType === 'violin' || trackType === 'cello' || trackType === 'bansuri' || trackType === 'flute' || trackType === 'sitar') return 'lead';
  if (trackType === 'riser' || trackType === 'impact' || trackType === 'noise' || trackType === 'percussion') return 'fx';
  if (trackType === 'audio' || trackType === 'other') return 'pads';
  return trackType as ActivityTrack;
}

export function shouldTrackPlay(
  trackType: TrackType,
  section: ArrangementSection,
  seed: string
): boolean {
  const t = normalizeTrackType(trackType);
  const r = deterministicRange(`${seed}:${t}:${section}`, 0, 1);

  const rules: Partial<Record<ArrangementSection, Record<ActivityTrack, boolean>>> = {
    intro: {
      drums: r > 0.6,
      bass: r > 0.7,
      piano: true,
      pads: true,
      lead: false,
      fx: r > 0.5
    },
    verse: {
      drums: true,
      bass: true,
      piano: r > 0.2,
      pads: r > 0.4,
      lead: r > 0.7,
      fx: r > 0.3
    },
    chorus: {
      drums: true,
      bass: true,
      piano: true,
      pads: true,
      lead: r > 0.4,
      fx: true
    },
    outro: {
      drums: r > 0.5,
      bass: r > 0.6,
      piano: true,
      pads: true,
      lead: false,
      fx: r > 0.5
    }
  };

  return rules[section]?.[t] ?? true;
}

export function getLoopLength(seed: string): number {
  const r = deterministicRange(seed, 0, 1);
  if (r < 0.62) return 1;
  return 2;
}
