import {
  getInstrumentDefinition,
  isInstrumentId,
  type InstrumentId
} from '../audio/instruments/instrumentRegistry';
import type { TrackType } from './types';

const DEFAULT_TRACK_INSTRUMENTS: Partial<Record<TrackType, InstrumentId>> = {
  drums: 'drum_acoustic',
  kick: 'drum_acoustic',
  snare: 'drum_acoustic',
  hihat: 'drum_acoustic',
  clap: 'drum_acoustic',
  percussion: 'percussion_shaker',
  bass: 'bass_round',
  sub_bass: 'bass_sub',
  synth_bass: '808Bass',
  piano: 'grandPiano',
  electric_piano: 'rhodes',
  organ: 'organ',
  pads: 'pad_warm',
  ambient_pad: 'ambientPad',
  choir_pad: 'maleChoir',
  synth: 'synth_analog',
  lead: 'lead_bell',
  synth_lead: 'supersawLead',
  pluck: 'pluck_crystal',
  strings: 'stringEnsemble',
  violin: 'highStrings',
  cello: 'lowStrings',
  guitar: 'guitar_clean',
  acoustic_guitar: 'guitar_acoustic',
  electric_guitar: 'guitar_electric',
  vocals: 'femaleChoir',
  ambient: 'ambientPad',
  fx: 'fx_riser',
  riser: 'riser',
  impact: 'impactBoom',
  noise: 'fx_noise',
  other: 'synth_poly'
};

export function defaultInstrumentForTrackType(type: TrackType): InstrumentId {
  return DEFAULT_TRACK_INSTRUMENTS[type] ?? 'synth_poly';
}

export function isSoundfontInstrumentId(value: unknown): value is InstrumentId {
  return isAudioInstrumentId(value);
}

export function isAudioInstrumentId(value: unknown): value is InstrumentId {
  return typeof value === 'string' && isInstrumentId(value);
}

export function getAudioInstrumentDefinition(instrumentId: string) {
  return getInstrumentDefinition(instrumentId);
}

/**
 * Resolve a user-provided instrument name (e.g. "rhodes", "808Bass") to an InstrumentId.
 * Falls back to the track type default if no match is found.
 */
export function instrumentIdFromName(name: string, trackType: TrackType): InstrumentId | null {
  if (isInstrumentId(name)) return name as InstrumentId;
  const lower = name.toLowerCase().replace(/[\s_-]+/g, '');
  for (const [type, id] of Object.entries(DEFAULT_TRACK_INSTRUMENTS)) {
    if (id && id.toLowerCase().replace(/[\s_-]+/g, '') === lower) return id;
  }
  return null;
}
