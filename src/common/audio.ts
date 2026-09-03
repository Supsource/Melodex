import { INSTRUMENT_ID_ALIASES, normalizeInstrumentQuery } from '../audio/instruments/instrumentAliases';
import {
  getInstrumentDefinition,
  isInstrumentId,
  type InstrumentId
} from '../audio/instruments/instrumentRegistry';
import { GM_LIBRARY_INSTRUMENTS } from './instruments';
import type { Track, TrackType } from './types';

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

const GM_NAME_TO_ID = new Map<string, InstrumentId>(
  GM_LIBRARY_INSTRUMENTS.map((entry) => [normalizeInstrumentQuery(entry.name), entry.id as InstrumentId])
);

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

export function applyTrackInstrumentSelection(track: Track, instrumentId: InstrumentId): Track {
  const definition = getInstrumentDefinition(instrumentId);
  const { gmProgram: _previousProgram, ...rest } = track;

  return {
    ...rest,
    instrumentId,
    ...(definition && !definition.isPercussion ? { gmProgram: definition.programNumber } : {})
  };
}

/**
 * Resolve a user-provided instrument name to one canonical InstrumentId.
 * Search may return multiple matches; this function does not.
 */
export function instrumentIdFromName(name: string, _trackType?: TrackType): InstrumentId | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return null;
  }

  if (isInstrumentId(trimmed)) {
    return trimmed;
  }

  const normalized = normalizeInstrumentQuery(trimmed);
  const aliased = INSTRUMENT_ID_ALIASES[normalized];
  if (aliased) {
    return aliased;
  }

  const fromGmName = GM_NAME_TO_ID.get(normalized);
  if (fromGmName) {
    return fromGmName;
  }

  return null;
}
