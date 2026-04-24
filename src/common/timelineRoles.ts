import type { ArrangementSection, Track, TrackRole, TrackType } from './types';

/** Canonical buckets for timeline ordering and grouping. */
export type TimelineRoleBucket = 'drums' | 'bass' | 'harmony' | 'lead' | 'fx' | 'other';

const BUCKET_ORDER: TimelineRoleBucket[] = ['drums', 'bass', 'harmony', 'lead', 'fx', 'other'];

export function timelineRoleBucketIndex(bucket: TimelineRoleBucket): number {
  const index = BUCKET_ORDER.indexOf(bucket);
  return index === -1 ? BUCKET_ORDER.length : index;
}

const DRUM_TYPES: TrackType[] = [
  'drums',
  'kick',
  'snare',
  'hihat',
  'clap',
  'percussion'
];

const BASS_TYPES: TrackType[] = ['bass', 'sub_bass', 'synth_bass'];

const LEADISH_TYPES: TrackType[] = ['lead', 'synth_lead', 'pluck', 'vocals', 'bansuri', 'flute', 'sitar'];

const FX_TYPES: TrackType[] = ['fx', 'riser', 'impact', 'noise'];

export function inferTrackRoleFromType(type: TrackType): TrackRole | undefined {
  if (DRUM_TYPES.includes(type)) {
    return 'drums';
  }
  if (BASS_TYPES.includes(type)) {
    return 'bass';
  }
  if (LEADISH_TYPES.includes(type)) {
    return 'lead';
  }
  if (FX_TYPES.includes(type)) {
    return 'fx';
  }
  if (type === 'pads' || type === 'ambient_pad' || type === 'choir_pad' || type === 'strings' || type === 'ambient') {
    return 'harmony';
  }
  if (
    type === 'piano' ||
    type === 'electric_piano' ||
    type === 'organ' ||
    type === 'guitar' ||
    type === 'acoustic_guitar' ||
    type === 'electric_guitar' ||
    type === 'violin' ||
    type === 'cello' ||
    type === 'synth'
  ) {
    return 'harmony';
  }
  return undefined;
}

/** Maps stored roles + track type to a display bucket for sorting and separators. */
export function getTimelineRoleBucket(track: Track): TimelineRoleBucket {
  const role = track.role ?? inferTrackRoleFromType(track.type);

  switch (role) {
    case 'drums':
    case 'rhythm':
      return 'drums';
    case 'bass':
      return 'bass';
    case 'harmony':
    case 'texture':
      return 'harmony';
    case 'melody':
    case 'lead':
      return 'lead';
    case 'fx':
      return 'fx';
    default: {
      const inferred = inferTrackRoleFromType(track.type);
      if (inferred === 'drums' || inferred === 'rhythm') {
        return 'drums';
      }
      if (inferred === 'bass') {
        return 'bass';
      }
      if (inferred === 'lead') {
        return 'lead';
      }
      if (inferred === 'fx') {
        return 'fx';
      }
      if (inferred === 'harmony') {
        return 'harmony';
      }
      return 'other';
    }
  }
}

export function sortTracksForTimeline(tracks: Track[]): Track[] {
  return [...tracks].sort((a, b) => {
    const bucketDiff = timelineRoleBucketIndex(getTimelineRoleBucket(a)) - timelineRoleBucketIndex(getTimelineRoleBucket(b));
    if (bucketDiff !== 0) {
      return bucketDiff;
    }
    return a.name.localeCompare(b.name);
  });
}

export function defaultClipEnergyFromSection(section: ArrangementSection): number {
  switch (section) {
    case 'intro':
    case 'outro':
    case 'break':
      return 0.35;
    case 'verse':
    case 'bridge':
      return 0.55;
    case 'chorus':
    case 'build':
      return 0.85;
    default:
      return 0.5;
  }
}
