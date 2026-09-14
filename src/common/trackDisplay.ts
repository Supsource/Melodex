import type { TrackType } from './types';

const DEFAULT_TRACK_DISPLAY_NAMES: Record<TrackType, string> = {
  drums: 'Drums',
  kick: 'Kick',
  snare: 'Snare',
  hihat: 'Hi-Hat',
  clap: 'Clap',
  percussion: 'Percussion',
  bass: 'Bass',
  sub_bass: 'Sub Bass',
  synth_bass: 'Synth Bass',
  piano: 'Piano',
  electric_piano: 'Electric Piano',
  organ: 'Organ',
  pads: 'Pads',
  ambient_pad: 'Ambient Pad',
  choir_pad: 'Choir Pad',
  lead: 'Lead',
  synth_lead: 'Synth Lead',
  pluck: 'Pluck',
  guitar: 'Guitar',
  acoustic_guitar: 'Acoustic Guitar',
  electric_guitar: 'Electric Guitar',
  synth: 'Synth',
  strings: 'Strings',
  violin: 'Violin',
  cello: 'Cello',
  ambient: 'Ambient',
  vocals: 'Vocals',
  fx: 'FX',
  riser: 'Riser',
  impact: 'Impact',
  noise: 'Noise',
  other: 'Track',
  audio: 'Audio',
  bansuri: 'Bansuri',
  flute: 'Flute',
  sitar: 'Sitar'
};

export function defaultTrackDisplayName(type: TrackType): string {
  return DEFAULT_TRACK_DISPLAY_NAMES[type];
}

export function isKnownTrackType(value: string | undefined): value is TrackType {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DEFAULT_TRACK_DISPLAY_NAMES, value);
}
