import type { TrackType } from './types';

/**
 * Deterministic, desaturated accents by instrument role (professional DAW aesthetic).
 * Warm neutrals / steel blues — no rainbow or random assignment.
 */
export const TRACK_COLORS: Record<TrackType, string> = {
  drums: '#9a8678',
  kick: '#9a8678',
  snare: '#9a8678',
  hihat: '#9a8678',
  clap: '#9a8678',
  percussion: '#8f7f6f',
  bass: '#6b87a8',
  sub_bass: '#6b87a8',
  synth_bass: '#6789aa',
  piano: '#979063',
  electric_piano: '#979063',
  organ: '#979063',
  pads: '#7580a8',
  ambient_pad: '#7180aa',
  choir_pad: '#7a8098',
  lead: '#957fa8',
  synth_lead: '#957fa8',
  pluck: '#8c7faa',
  guitar: '#97866a',
  acoustic_guitar: '#97866a',
  electric_guitar: '#947c68',
  synth: '#7a84a8',
  strings: '#6d978b',
  violin: '#6d9489',
  cello: '#6a9088',
  ambient: '#6a9388',
  vocals: '#957fa8',
  fx: '#6e9684',
  riser: '#6e967f',
  impact: '#7a9180',
  noise: '#7d8588',
  other: '#798088',
  audio: '#758088',
  bansuri: '#8a8490',
  flute: '#848a94',
  sitar: '#968772'
};

export function trackColorFor(type: TrackType): string {
  return TRACK_COLORS[type] ?? TRACK_COLORS.other;
}
