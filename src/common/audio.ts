import {
  getInstrumentDefinition,
  isInstrumentId,
  type InstrumentId
} from '../audio/instruments/instrumentRegistry';
import type { TrackType } from './types';

const DEFAULT_TRACK_INSTRUMENTS: Partial<Record<TrackType, InstrumentId>> = {
  drums: 'drum_lofi',
  bass: 'bass_sub',
  piano: 'piano_lofi',
  pads: 'pad_analog',
  synth: 'synth_analog',
  lead: 'lead_saw',
  percussion: 'percussion_shaker',
  strings: 'strings_ensemble',
  guitar: 'guitar_clean',
  ambient: 'ambient_air',
  vocals: 'lead_glass',
  fx: 'fx_riser',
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
