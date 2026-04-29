import type { MusicStyle, Track, TrackMidiData, TrackType } from '../common/types';
import { inferTrackRoleFromType } from '../common/timelineRoles';
import { coreStyleFor } from '../musicEngine/generationVariation';
import { normalizeInstrumentKey } from '../audio/instrumentResolution';

/**
 * Re-export for callers that need the same normalization as track storage.
 * Playback resolution (registry + fallback) lives in `audio/instrumentResolution.ts` only.
 */
export {
  INSTRUMENT_REGISTRY,
  resolveTrackInstrumentIdForPlayback
} from '../audio/instrumentResolution';

export function formatTrackName(instrument: string): string {
  return instrument
    .trim()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function bucketFromRoleHint(role: string | undefined, instrument: string): 'drums' | 'bass' | 'melody' | 'harmony' {
  if (role) {
    const r = role.toLowerCase();
    if (r === 'rhythm' || r === 'drums') return 'drums';
    if (r === 'bass') return 'bass';
    if (r === 'melody' || r === 'lead') return 'melody';
    if (r === 'harmony' || r === 'atmosphere' || r === 'texture') return 'harmony';
  }
  const i = instrument.toLowerCase();
  if (
    /dhol|tabla|drum|kick|snare|hihat|perc|clap|kit|break/.test(i)
  ) {
    return 'drums';
  }
  if (/bass|808|sub/.test(i)) {
    return 'bass';
  }
  if (/piano|harmonium|organ|pad|string|guitar|keys|reeds?|choir/.test(i)) {
    return 'harmony';
  }
  if (/flute|lead|sitar|bansuri|sarangi|violin|vocal|algoza|sax|pluck|tumbi|melody/.test(i)) {
    return 'melody';
  }
  return 'melody';
}

function mapBucketToTrackType(
  instrument: string,
  bucket: 'drums' | 'bass' | 'melody' | 'harmony'
): TrackType {
  const i = instrument.toLowerCase();
  if (bucket === 'drums') {
    if (i.includes('hihat') || i.includes('hi_hat')) return 'hihat';
    if (i.includes('kick')) return 'kick';
    if (i.includes('snare')) return 'snare';
    if (i.includes('perc') && !i.includes('dhol')) return 'percussion';
    return 'drums';
  }
  if (bucket === 'bass') {
    if (i.includes('sub') || i.includes('808')) return 'sub_bass';
    if (i.includes('synth') || /bouncy_bass/.test(i)) return 'synth_bass';
    return 'bass';
  }
  if (bucket === 'harmony') {
    if (i.includes('harmonium') || (i.includes('organ') && !i.includes('piano'))) return 'organ';
    if (i.includes('pad') || /warm_pad|motion|glass|ambient_haze/.test(i)) return 'pads';
    if (i.includes('piano') || /rhodes|neo_piano|grand_piano|electric_piano/.test(i)) {
      if (i.includes('electric') && i.includes('piano')) return 'electric_piano';
      return 'piano';
    }
    if (i.includes('guitar') && /acoustic/.test(i)) return 'acoustic_guitar';
    if (i.includes('guitar')) return 'electric_guitar';
    if (i.includes('tumbi')) return 'pluck';
    return 'piano';
  }
  if (i.includes('bansuri') || i.includes('flute') || /algoza/.test(i) || /ney/.test(i)) {
    if (i.includes('bansuri') || /bansuriFlute|bansuri/.test(i)) return 'bansuri';
    return 'flute';
  }
  if (i.includes('sitar') || /santoor|sarod/.test(i)) return 'sitar';
  if ((i.includes('synth') && i.includes('lead')) || /trap_lead|supersaw|bell_lead|festival|trap/.test(i)) {
    if (i.includes('bell')) return 'synth_lead';
    return 'lead';
  }
  if (i.includes('tumbi') || i.includes('pluck')) return 'pluck';
  if (i.includes('violin') || i.includes('cello')) {
    if (i.includes('cello')) return 'cello';
    return 'violin';
  }
  if (i.includes('lead') || /melody|sarangi|shehnai/.test(i)) return 'lead';
  return 'lead';
}

export function mapInstrumentToTrackType(instrument: string, role?: string): TrackType {
  const b = bucketFromRoleHint(role, instrument);
  return mapBucketToTrackType(instrument, b);
}

function defaultMidiData(type: TrackType, style: MusicStyle): TrackMidiData {
  const t = coreStyleFor(style);
  const base: TrackMidiData = {
    clips: [],
    template:
      type === 'drums' ||
      type === 'percussion' ||
      type === 'lead' ||
      type === 'pluck' ||
      type === 'bansuri' ||
      type === 'flute' ||
      type === 'sitar'
        ? 'hiphop'
        : type === 'strings' || type === 'ambient'
          ? 'cinematic'
          : 'lofi',
    noteDensity: 0.58,
    intensity: 0.72,
    registerHint: 'mid',
    mood: 'chill',
    harmonicStyle: 'standard'
  };
  if (type === 'drums' || type === 'hihat' || type === 'kick' || type === 'snare' || type === 'clap' || type === 'percussion') {
    return { ...base, template: t, noteDensity: 0.62, intensity: 0.78, drumComplexity: 0.64, mood: 'chill' };
  }
  if (type === 'bass' || type === 'sub_bass' || type === 'synth_bass') {
    return { ...base, template: t, noteDensity: 0.52, intensity: 0.68, registerHint: 'low' };
  }
  if (type === 'pads' || type === 'ambient' || type === 'ambient_pad' || type === 'synth' || type === 'choir_pad') {
    return { ...base, noteDensity: 0.46, intensity: 0.66, mood: 'chill' };
  }
  return { ...base, template: t };
}

const DEFAULT_COLORS: Partial<Record<TrackType, string>> = {
  drums: '#ff7a59',
  kick: '#ff7a59',
  snare: '#ff7a59',
  hihat: '#ff7a59',
  clap: '#ff7a59',
  percussion: '#ff9b71',
  bass: '#58d5ff',
  sub_bass: '#58d5ff',
  synth_bass: '#58d5ff',
  piano: '#ffd166',
  electric_piano: '#ffd166',
  organ: '#ffd166',
  pads: '#b785ff',
  lead: '#ff9ecf',
  synth_lead: '#ff9ecf',
  pluck: '#ff9ecf',
  strings: '#7fe7c4',
  guitar: '#ffcf7d',
  acoustic_guitar: '#ffcf7d',
  electric_guitar: '#ffcf7d',
  flute: '#ff9ecf',
  bansuri: '#ff9ecf',
  sitar: '#ffcf7d',
  violin: '#7fe7c4',
  cello: '#7fe7c4',
  vocals: '#ff9ecf',
  other: '#9aa3b2'
};

function defaultVolumeForType(type: TrackType): number {
  if (type === 'drums' || type === 'hihat' || type === 'kick' || type === 'snare' || type === 'clap' || type === 'percussion') {
    return -3;
  }
  if (type === 'bass' || type === 'sub_bass' || type === 'synth_bass') {
    return -4;
  }
  if (type === 'fx' || type === 'ambient' || type === 'noise') {
    return -10;
  }
  return -6;
}

export function parseAIMetadataRole(
  input: { role?: string; type?: string } | null | undefined
): string | undefined {
  if (typeof input?.role === 'string' && input.role.length > 0) {
    return input.role;
  }
  if (typeof input?.type === 'string' && input.type.length > 0) {
    if (['melody', 'harmony', 'bass', 'rhythm', 'texture', 'drums', 'lead', 'atmosphere'].includes(input.type)) {
      return input.type;
    }
  }
  return undefined;
}

function normalizeToTrackRole(role: string | undefined, type: TrackType) {
  if (!role) {
    return inferTrackRoleFromType(type);
  }
  const r = role.toLowerCase();
  if (r === 'drums' || r === 'rhythm') return 'rhythm';
  if (r === 'bass') return 'bass';
  if (r === 'melody' || r === 'lead') return 'melody';
  if (r === 'harmony') return 'harmony';
  if (r === 'texture' || r === 'atmosphere') return 'texture';
  return inferTrackRoleFromType(type);
}

export type AITrackListItem = {
  instrument: string;
  role?: string;
  name?: string;
  id?: string;
  trackType?: string;
  type?: string;
};

function isObjectRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}

export function isAITrackObjectList(value: unknown): value is AITrackListItem[] {
  if (!Array.isArray(value) || value.length === 0) {
    return false;
  }
  return value.every((row) => {
    if (!isObjectRecord(row)) {
      return false;
    }
    if (typeof row.instrument === 'string' && row.instrument.length > 0) {
      return true;
    }
    return false;
  });
}

/**
 * Build a project track with **AI instrument intent preserved** on `instrumentId` (normalized key).
 * Engine id resolution happens only in the audio layer.
 */
export function buildTrackFromAIData(
  item: AITrackListItem,
  style: MusicStyle,
  index: number
): Track {
  const inst = item.instrument.trim();
  const roleHint = item.role ?? parseAIMetadataRole(item) ?? (typeof item.type === 'string' ? item.type : undefined) ?? (typeof item.trackType === 'string' ? item.trackType : undefined);
  const type = mapInstrumentToTrackType(inst, roleHint);
  const name =
    typeof item.name === 'string' && item.name.trim()
      ? item.name.trim()
      : formatTrackName(inst);
  const id = typeof item.id === 'string' && item.id.length > 0 ? item.id : crypto.randomUUID();
  const role = normalizeToTrackRole(roleHint, type) ?? 'melody';
  const storageKey = normalizeInstrumentKey(inst);
  return {
    id,
    name,
    type,
    role,
    source: `ai:${storageKey}`,
    clips: [],
    instrumentId: storageKey,
    color: DEFAULT_COLORS[type] ?? DEFAULT_COLORS.other!,
    volume: defaultVolumeForType(type) + (index * 0.1),
    pan: 0,
    muted: false,
    solo: false,
    userCreated: false,
    midiData: defaultMidiData(type, style)
  };
}
