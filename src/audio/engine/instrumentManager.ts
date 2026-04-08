import type { TrackType } from '@common/types';
import {
  getInstrumentDefinition,
  type InstrumentCategory,
  type InstrumentId
} from '../instruments/instrumentRegistry';
import { getNativeAudioContext } from './audioContext';
import { soundfontEngine, type SoundfontEngineInstrument } from './soundfontEngine';

const CATEGORY_PROGRAMS: Record<
  InstrumentCategory,
  {
    programNumber: number;
    isPercussion?: boolean;
  }
> = {
  piano: { programNumber: 0 },
  bass: { programNumber: 32 },
  guitar: { programNumber: 24 },
  synth: { programNumber: 80 },
  pads: { programNumber: 88 },
  strings: { programNumber: 48 },
  brass: { programNumber: 56 },
  leads: { programNumber: 80 },
  plucks: { programNumber: 8 },
  ambient: { programNumber: 88 },
  fx: { programNumber: 96 },
  drums: { programNumber: 0, isPercussion: true },
  percussion: { programNumber: 0, isPercussion: true }
};

export interface ManagedInstrument extends SoundfontEngineInstrument {
  instrumentId: InstrumentId;
  category: InstrumentCategory;
}

export interface InstrumentRequest {
  channel?: number;
  trackType?: TrackType;
}

const loadedInstruments = new WeakMap<BaseAudioContext, Map<string, Promise<ManagedInstrument>>>();

function instrumentCacheForContext(context: BaseAudioContext): Map<string, Promise<ManagedInstrument>> {
  const cached = loadedInstruments.get(context);

  if (cached) {
    return cached;
  }

  const nextCache = new Map<string, Promise<ManagedInstrument>>();
  loadedInstruments.set(context, nextCache);
  return nextCache;
}

function fallbackCategoryForTrackType(trackType?: TrackType): InstrumentCategory {
  switch (trackType) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
      return 'drums';
    case 'percussion':
      return 'percussion';
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    case 'piano':
    case 'electric_piano':
    case 'organ':
      return 'piano';
    case 'guitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
      return 'guitar';
    case 'strings':
    case 'violin':
    case 'cello':
      return 'strings';
    case 'pads':
    case 'ambient_pad':
    case 'choir_pad':
      return 'pads';
    case 'lead':
    case 'synth_lead':
      return 'leads';
    case 'pluck':
      return 'plucks';
    case 'fx':
    case 'riser':
    case 'impact':
    case 'noise':
      return 'fx';
    case 'ambient':
    case 'vocals':
      return 'ambient';
    case 'synth':
    case 'other':
    default:
      return 'synth';
  }
}

function inferCategoryFromInstrumentId(instrumentId: string): InstrumentCategory | undefined {
  const normalized = instrumentId.toLowerCase();

  if (normalized.includes('drum') || normalized.includes('kick') || normalized.includes('snare')) {
    return 'drums';
  }

  if (
    normalized.includes('percussion') ||
    normalized.includes('tabla') ||
    normalized.includes('conga') ||
    normalized.includes('bongo') ||
    normalized.includes('shaker')
  ) {
    return 'percussion';
  }

  if (normalized.includes('bass')) {
    return 'bass';
  }

  if (
    normalized.includes('piano') ||
    normalized.includes('rhodes') ||
    normalized.includes('keys') ||
    normalized.includes('organ')
  ) {
    return 'piano';
  }

  if (
    normalized.includes('guitar') ||
    normalized.includes('sitar') ||
    normalized.includes('oud') ||
    normalized.includes('balalaika')
  ) {
    return 'guitar';
  }

  if (
    normalized.includes('strings') ||
    normalized.includes('violin') ||
    normalized.includes('cello') ||
    normalized.includes('choir') ||
    normalized.includes('sarangi')
  ) {
    return 'strings';
  }

  if (normalized.includes('brass') || normalized.includes('horn') || normalized.includes('trumpet')) {
    return 'brass';
  }

  if (normalized.includes('pad')) {
    return 'pads';
  }

  if (normalized.includes('lead') || normalized.includes('bell')) {
    return 'leads';
  }

  if (normalized.includes('pluck') || normalized.includes('harp') || normalized.includes('marimba')) {
    return 'plucks';
  }

  if (
    normalized.includes('ambient') ||
    normalized.includes('drone') ||
    normalized.includes('texture') ||
    normalized.includes('wind') ||
    normalized.includes('ocean')
  ) {
    return 'ambient';
  }

  if (
    normalized.includes('fx') ||
    normalized.includes('riser') ||
    normalized.includes('impact') ||
    normalized.includes('noise')
  ) {
    return 'fx';
  }

  return undefined;
}

function resolveInstrumentCategory(
  instrumentId: string,
  trackType?: TrackType
): {
  category: InstrumentCategory;
  programNumber: number;
  isPercussion: boolean;
} {
  const definition = getInstrumentDefinition(instrumentId);

  if (definition) {
    return {
      category: definition.category,
      programNumber: definition.programNumber,
      isPercussion: definition.isPercussion ?? false
    };
  }

  const category = inferCategoryFromInstrumentId(instrumentId) ?? fallbackCategoryForTrackType(trackType);
  const fallback = CATEGORY_PROGRAMS[category];

  return {
    category,
    programNumber: fallback.programNumber,
    isPercussion: fallback.isPercussion ?? false
  };
}

class InstrumentManager {
  async getInstrument(
    instrumentId: InstrumentId,
    request?: InstrumentRequest
  ): Promise<ManagedInstrument> {
    const context = getNativeAudioContext();
    const cache = instrumentCacheForContext(context);
    const channel = request?.channel ?? 0;
    const cacheKey = `${channel}:${instrumentId}:${request?.trackType ?? 'track'}`;
    const cached = cache.get(cacheKey);

    if (cached) {
      return cached;
    }

    const resolved = resolveInstrumentCategory(instrumentId, request?.trackType);
    const nextInstrument = soundfontEngine
      .getInstrument(resolved.programNumber, {
        channel,
        isPercussion: resolved.isPercussion
      })
      .then((instrument) => ({
        ...instrument,
        instrumentId,
        category: resolved.category
      }));

    cache.set(cacheKey, nextInstrument);
    return nextInstrument;
  }

  releaseInstrument(_instrumentId: InstrumentId, _request?: InstrumentRequest): void {
    // SoundFont programs stay cached for fast reuse.
  }

  async noteOn(
    instrument: ManagedInstrument,
    midiNote: number,
    velocity: number,
    time: number
  ): Promise<void> {
    await soundfontEngine.noteOn(instrument, midiNote, velocity, time);
  }

  async noteOff(instrument: ManagedInstrument, midiNote: number, time: number): Promise<void> {
    await soundfontEngine.noteOff(instrument, midiNote, time);
  }

  async stopAll(force = true): Promise<void> {
    await soundfontEngine.stopAll(force);
  }
}

export const instrumentManager = new InstrumentManager();
