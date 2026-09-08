/**
 * instrumentSelector.ts
 *
 * Instrument Diversity Engine for Melodex.
 * Selects instruments dynamically based on genre and mood so songs feel different every generation.
 *
 * Usage:
 *   const instruments = selectInstrumentsForSong('lofi');
 *   // Returns: { drums: 'lofi_kit', bass: 'warm_bass', chords: 'rhodes', lead: 'bell', fx: 'ambient_haze' }
 */

import type { MusicStyle, TrackType } from '../common/types';
import type { InstrumentId } from '../audio/instruments/instrumentRegistry';
import { preferPaletteInstrumentId } from '../audio/instruments/palette';
import { shouldPreferInstrument } from './genreTemplates';
import { deterministicUnit } from '../musicEngine/grooveHumanizer';

function pickWeightedFromPool(pool: InstrumentProfile[], seed: string, genre: string): InstrumentProfile {
  if (pool.length === 0) {
    throw new Error('Cannot pick from empty pool');
  }
  
  const preferredPool: InstrumentProfile[] = [];
  const generalPool: InstrumentProfile[] = [];
  
  for (const item of pool) {
    if (shouldPreferInstrument(item.name, genre, seed)) {
      preferredPool.push(item);
    } else {
      generalPool.push(item);
    }
  }
  
  const usePreferred = preferredPool.length > 0 && deterministicUnit(seed + ':prefer') < 0.7;
  const finalPool = usePreferred ? preferredPool : (generalPool.length > 0 ? generalPool : preferredPool);
  
  const index = hashString(seed) % finalPool.length;
  return finalPool[index]!;
}

export type InstrumentCategory = 'drums' | 'bass' | 'chords' | 'lead' | 'fx';

export interface InstrumentProfile {
  name: string;
  category: InstrumentCategory;
  instrumentId: InstrumentId;
  trackType: TrackType;
  genres?: MusicStyle[];
}

const INSTRUMENT_LIBRARY: InstrumentProfile[] = [
  // Palette (preferred)
  { name: 'palette-acoustic-kit', category: 'drums', instrumentId: 'kit_acoustic_dry', trackType: 'drums', genres: ['rock', 'jazz', 'cinematic'] },
  { name: 'palette-lofi-kit', category: 'drums', instrumentId: 'kit_lofi', trackType: 'drums', genres: ['lofi', 'hiphop'] },
  { name: 'palette-trap-kit', category: 'drums', instrumentId: 'kit_trap', trackType: 'drums', genres: ['hiphop', 'edm'] },
  { name: 'palette-808-clean', category: 'bass', instrumentId: '808_clean_sub', trackType: 'sub_bass', genres: ['hiphop', 'edm'] },
  { name: 'palette-808-dist', category: 'bass', instrumentId: '808_distorted', trackType: 'sub_bass', genres: ['edm', 'hiphop'] },
  { name: 'palette-pick-bass', category: 'bass', instrumentId: 'bass_pick_electric', trackType: 'bass', genres: ['rock', 'jazz', 'lofi'] },
  { name: 'palette-moog-bass', category: 'bass', instrumentId: 'bass_synth_moog', trackType: 'synth_bass', genres: ['edm', 'hiphop'] },
  { name: 'palette-upright-piano', category: 'chords', instrumentId: 'piano_upright_close', trackType: 'piano', genres: ['lofi', 'jazz', 'ambient'] },
  { name: 'palette-grand-piano', category: 'chords', instrumentId: 'piano_grand_studio', trackType: 'piano', genres: ['jazz', 'cinematic', 'rock', 'bollywood'] },
  { name: 'palette-analog-lead', category: 'lead', instrumentId: 'synth_analog_lead', trackType: 'lead', genres: ['edm', 'hiphop'] },
  { name: 'palette-pluck', category: 'lead', instrumentId: 'synth_pluck', trackType: 'pluck', genres: ['edm', 'hiphop', 'lofi'] },
  { name: 'palette-warm-pad', category: 'chords', instrumentId: 'pad_warm_analog', trackType: 'pads', genres: ['ambient', 'lofi', 'edm'] },
  { name: 'palette-cinematic-pad', category: 'fx', instrumentId: 'pad_evolving_cinematic', trackType: 'pads', genres: ['cinematic', 'ambient'] },
  { name: 'palette-strat', category: 'chords', instrumentId: 'guitar_clean_strat', trackType: 'guitar', genres: ['rock', 'lofi'] },
  { name: 'palette-nylon', category: 'chords', instrumentId: 'guitar_nylon_intimate', trackType: 'guitar', genres: ['world', 'bollywood', 'lofi', 'jazz'] },

  // DRUMS
  { name: 'lofi-kit', category: 'drums', instrumentId: 'drum_lofi', trackType: 'drums', genres: ['lofi', 'hiphop'] },
  { name: 'acoustic-kit', category: 'drums', instrumentId: 'drum_acoustic', trackType: 'drums', genres: ['rock', 'jazz'] },
  { name: 'trap-kit', category: 'drums', instrumentId: 'drum_trap', trackType: 'drums', genres: ['hiphop', 'edm'] },
  { name: 'boom-bap-kit', category: 'drums', instrumentId: 'boomBapKit', trackType: 'drums', genres: ['hiphop'] },
  { name: 'house-kit', category: 'drums', instrumentId: 'drum_house', trackType: 'drums', genres: ['edm'] },
  { name: 'vinyl-kit', category: 'drums', instrumentId: 'vinylKit', trackType: 'drums', genres: ['lofi'] },
  { name: 'cinematic-kit', category: 'drums', instrumentId: 'cinematicDrums', trackType: 'drums', genres: ['cinematic', 'bollywood'] },
  { name: 'jazz-kit', category: 'drums', instrumentId: 'jazzBrushKit', trackType: 'drums', genres: ['jazz'] },
  { name: 'rock-kit', category: 'drums', instrumentId: 'rockKit', trackType: 'drums', genres: ['rock'] },
  { name: 'dusty-kit', category: 'drums', instrumentId: 'dustyDrums', trackType: 'drums', genres: ['lofi', 'ambient'] },

  // BASS
  { name: 'sub-bass', category: 'bass', instrumentId: 'bass_sub', trackType: 'bass', genres: ['hiphop', 'edm'] },
  { name: 'electric-bass', category: 'bass', instrumentId: 'bass_finger', trackType: 'bass', genres: ['rock', 'jazz'] },
  { name: 'soft-bass', category: 'bass', instrumentId: 'warmTapeBass', trackType: 'bass', genres: ['lofi'] },
  { name: '808-bass', category: 'bass', instrumentId: '808Bass', trackType: 'sub_bass', genres: ['hiphop', 'edm'] },
  { name: 'upright-bass', category: 'bass', instrumentId: 'uprightBass', trackType: 'bass', genres: ['jazz', 'cinematic', 'world', 'bollywood'] },
  { name: 'synth-bass', category: 'bass', instrumentId: 'sawBass', trackType: 'synth_bass', genres: ['edm', 'hiphop'] },
  { name: 'future-bass', category: 'bass', instrumentId: 'futureBass', trackType: 'synth_bass', genres: ['edm'] },
  { name: 'lofi-sub', category: 'bass', instrumentId: 'lofiSubBass', trackType: 'bass', genres: ['lofi'] },

  // CHORDS
  { name: 'piano', category: 'chords', instrumentId: 'grandPiano', trackType: 'piano', genres: ['jazz', 'cinematic', 'rock', 'bollywood'] },
  { name: 'electric-piano', category: 'chords', instrumentId: 'rhodes', trackType: 'piano', genres: ['lofi', 'hiphop'] },
  { name: 'rhodes', category: 'chords', instrumentId: 'rhodes', trackType: 'piano', genres: ['lofi', 'jazz', 'hiphop'] },
  { name: 'synth-pad', category: 'chords', instrumentId: 'warmPad', trackType: 'pads', genres: ['ambient', 'cinematic', 'edm'] },
  { name: 'guitar', category: 'chords', instrumentId: 'guitar_acoustic', trackType: 'guitar', genres: ['world', 'bollywood'] },
  { name: 'lofi-guitar', category: 'chords', instrumentId: 'guitar_muted', trackType: 'guitar', genres: ['lofi'] },
  { name: 'jazz-guitar', category: 'chords', instrumentId: 'guitar_jazz', trackType: 'guitar', genres: ['jazz', 'lofi'] },
  { name: 'organ', category: 'chords', instrumentId: 'organ', trackType: 'organ', genres: ['jazz', 'rock'] },
  { name: 'harmonium', category: 'chords', instrumentId: 'harmonium', trackType: 'piano', genres: ['bollywood', 'world'] },
  { name: 'felt-piano', category: 'chords', instrumentId: 'feltPiano', trackType: 'piano', genres: ['lofi', 'ambient'] },
  { name: 'neo-piano', category: 'chords', instrumentId: 'piano_neo', trackType: 'piano', genres: ['hiphop', 'lofi'] },
  { name: 'analog-synth', category: 'chords', instrumentId: 'synth_analog', trackType: 'synth', genres: ['edm', 'hiphop'] },
  { name: 'glass-pad', category: 'chords', instrumentId: 'pad_glass', trackType: 'pads', genres: ['ambient', 'cinematic'] },
  { name: 'dark-pad', category: 'chords', instrumentId: 'darkPad', trackType: 'pads', genres: ['cinematic', 'ambient'] },
  { name: 'string-ensemble', category: 'chords', instrumentId: 'stringEnsemble', trackType: 'strings', genres: ['cinematic', 'bollywood', 'world'] },

  // LEAD
  { name: 'synth-lead', category: 'lead', instrumentId: 'supersawLead', trackType: 'lead', genres: ['edm'] },
  { name: 'pluck', category: 'lead', instrumentId: 'pluckyLead', trackType: 'pluck', genres: ['edm', 'hiphop'] },
  { name: 'bell', category: 'lead', instrumentId: 'bellLead', trackType: 'lead', genres: ['lofi', 'ambient'] },
  { name: 'trap-lead', category: 'lead', instrumentId: 'trapLead', trackType: 'lead', genres: ['hiphop', 'edm'] },
  { name: 'soft-lead', category: 'lead', instrumentId: 'softLead', trackType: 'lead', genres: ['lofi', 'ambient'] },
  { name: 'bansuri', category: 'lead', instrumentId: 'bansuriFlute', trackType: 'lead', genres: ['bollywood', 'world', 'ambient'] },
  { name: 'sitar', category: 'lead', instrumentId: 'sitar', trackType: 'lead', genres: ['bollywood', 'world'] },
  { name: 'jazz-sax', category: 'lead', instrumentId: 'saxophone', trackType: 'lead', genres: ['jazz'] },
  { name: 'jazz-trumpet', category: 'lead', instrumentId: 'trumpet', trackType: 'lead', genres: ['jazz'] },
  { name: 'cinematic-brass', category: 'lead', instrumentId: 'cinematicBrass', trackType: 'lead', genres: ['cinematic', 'rock'] },
  { name: 'violin', category: 'lead', instrumentId: 'indianViolin', trackType: 'violin', genres: ['bollywood', 'world'] },

  // FX / AMBIENT
  { name: 'ambient-haze', category: 'fx', instrumentId: 'ambient_haze', trackType: 'ambient', genres: ['lofi', 'ambient'] },
  { name: 'riser', category: 'fx', instrumentId: 'riser', trackType: 'riser', genres: ['edm', 'cinematic'] },
  { name: 'impact', category: 'fx', instrumentId: 'impactBoom', trackType: 'impact', genres: ['cinematic', 'edm'] },
  { name: 'wind-texture', category: 'fx', instrumentId: 'windTexture', trackType: 'ambient', genres: ['ambient', 'cinematic'] },
  { name: 'ocean-waves', category: 'fx', instrumentId: 'oceanWaves', trackType: 'ambient', genres: ['ambient', 'world'] },
  { name: 'space-drone', category: 'fx', instrumentId: 'spaceDrone', trackType: 'ambient', genres: ['ambient', 'cinematic'] },
  { name: 'tanpura', category: 'fx', instrumentId: 'tanpura', trackType: 'ambient', genres: ['bollywood', 'world', 'ambient'] },
  { name: 'male-choir', category: 'fx', instrumentId: 'maleChoir', trackType: 'vocals', genres: ['cinematic', 'bollywood'] },
  { name: 'female-choir', category: 'fx', instrumentId: 'femaleChoir', trackType: 'vocals', genres: ['cinematic', 'bollywood'] },
];

export interface SelectedInstruments {
  drums: InstrumentProfile;
  bass: InstrumentProfile;
  chords: InstrumentProfile;
  lead: InstrumentProfile | null;
  fx: InstrumentProfile | null;
  generatedAt: number;
  token: string;
  genre: MusicStyle;
}

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function withPaletteId(profile: InstrumentProfile): InstrumentProfile {
  const nextId = preferPaletteInstrumentId(profile.instrumentId);
  if (nextId === profile.instrumentId) {
    return profile;
  }
  return { ...profile, instrumentId: nextId as InstrumentId };
}

export function getInstrumentsForGenre(genre: MusicStyle): Record<InstrumentCategory, InstrumentProfile[]> {
  const result: Record<InstrumentCategory, InstrumentProfile[]> = {
    drums: [],
    bass: [],
    chords: [],
    lead: [],
    fx: []
  };

  for (const instrument of INSTRUMENT_LIBRARY) {
    if (!instrument.genres || instrument.genres.includes(genre)) {
      const category = instrument.category;
      if (result[category]) {
        result[category].push(instrument);
      }
    }
  }

  if (result.drums.length === 0) {
    result.drums = INSTRUMENT_LIBRARY.filter(i => i.category === 'drums');
  }
  if (result.bass.length === 0) {
    result.bass = INSTRUMENT_LIBRARY.filter(i => i.category === 'bass');
  }
  if (result.chords.length === 0) {
    result.chords = INSTRUMENT_LIBRARY.filter(i => i.category === 'chords');
  }
  if (result.lead.length === 0) {
    result.lead = INSTRUMENT_LIBRARY.filter(i => i.category === 'lead');
  }
  if (result.fx.length === 0) {
    result.fx = INSTRUMENT_LIBRARY.filter(i => i.category === 'fx');
  }

  return result;
}

export function selectInstrumentsForSong(
  genre: MusicStyle,
  token?: string,
  includeLead: boolean = true,
  includeFx: boolean = false
): SelectedInstruments {
  const effectiveToken = token ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const pool = getInstrumentsForGenre(genre);

  const drums = withPaletteId(pickWeightedFromPool(pool.drums, `${effectiveToken}:drums:${genre}`, genre));
  const bass = withPaletteId(pickWeightedFromPool(pool.bass, `${effectiveToken}:bass:${genre}`, genre));
  const chords = withPaletteId(pickWeightedFromPool(pool.chords, `${effectiveToken}:chords:${genre}`, genre));

  let lead: InstrumentProfile | null = null;
  if (includeLead && pool.lead.length > 0) {
    lead = withPaletteId(pickWeightedFromPool(pool.lead, `${effectiveToken}:lead:${genre}`, genre));
  }

  let fx: InstrumentProfile | null = null;
  if (includeFx && pool.fx.length > 0) {
    fx = withPaletteId(pickWeightedFromPool(pool.fx, `${effectiveToken}:fx:${genre}`, genre));
  }

  console.log('[InstrumentSelector] Selected instruments for song:', {
    genre,
    token: effectiveToken,
    drums: drums.name,
    bass: bass.name,
    chords: chords.name,
    lead: lead?.name,
    fx: fx?.name
  });

  return {
    drums,
    bass,
    chords,
    lead,
    fx,
    generatedAt: Date.now(),
    token: effectiveToken,
    genre
  };
}

export function getInstrumentNames(selected: SelectedInstruments): Record<string, string> {
  return {
    drums: selected.drums.name,
    bass: selected.bass.name,
    chords: selected.chords.name,
    ...(selected.lead ? { lead: selected.lead.name } : {}),
    ...(selected.fx ? { fx: selected.fx.name } : {})
  };
}

export function getInstrumentIds(selected: SelectedInstruments): Record<string, InstrumentId> {
  return {
    drums: selected.drums.instrumentId,
    bass: selected.bass.instrumentId,
    chords: selected.chords.instrumentId,
    ...(selected.lead ? { lead: selected.lead.instrumentId } : {}),
    ...(selected.fx ? { fx: selected.fx.instrumentId } : {})
  };
}

export function getTrackTypesForInstrumentProfile(profile: InstrumentProfile): TrackType[] {
  const types: TrackType[] = [profile.trackType];

  if (profile.category === 'chords') {
    if (profile.name.includes('pad')) {
      types.push('pads', 'ambient');
    }
    if (profile.name.includes('guitar')) {
      types.push('acoustic_guitar', 'electric_guitar');
    }
  }

  if (profile.category === 'lead') {
    types.push('synth_lead', 'pluck');
  }

  if (profile.category === 'bass') {
    types.push('sub_bass', 'synth_bass');
  }

  return types;
}

export { INSTRUMENT_LIBRARY };