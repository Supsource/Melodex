/**
 * trackOrchestrator.ts
 *
 * Converts genre + mood into a full instrument plan with 10-16 tracks.
 * Provides layered orchestration like a professional DAW.
 */

import type { ArrangementSection, MusicStyle, TrackType } from '../common/types';
import {
  INSTRUMENT_REGISTRY,
  getInstrumentsByGenre,
  getInstrumentById,
  detectInstrumentFromPrompt,
  type InstrumentEntry,
  type InstrumentCategory
} from './instrumentRegistry';

export interface TrackPlan {
  id: string;
  name: string;
  type: TrackType;
  layer: InstrumentCategory;
  instrumentId: string;
  volume: number;
  pan: number;
  sections: ArrangementSection[];
  density: number;
  intensity: number;
  midiRange: [number, number];
  /** When set by GM catalog binding, matches SF3 program change for melodic tracks (0 for drums). */
  gmProgram?: number;
  fadeInSection?: ArrangementSection | undefined;
  fadeOutSection?: ArrangementSection | undefined;
  isPrimaryMelody?: boolean;
  isSecondaryMelody?: boolean;
}

export interface OrchestrationConfig {
  genre: MusicStyle;
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  energy: number;
  prompt?: string;
  seed?: string;
  instrumentMode?: 'exclusive' | 'additive';
  allowedInstruments?: TrackType[];
}

const GENRE_LAYER_PREFERENCES: Record<MusicStyle, {
  rhythm: string[];
  bass: string[];
  harmony: string[];
  melody: string[];
  atmosphere: string[];
}> = {
  bollywood: {
    rhythm: ['kick', 'snare', 'hihat', 'tabla', 'dholak', 'shaker', 'percussion', 'mridangam', 'ghatam'],
    bass: ['bass', 'sub_bass', 'warm_bass', 'upright_bass'],
    harmony: ['piano', 'harmonium', 'strings', 'cinematic_strings', 'pads', 'guitar', 'acoustic_guitar', 'electric_guitar'],
    melody: ['sitar', 'violin', 'flute', 'bansuri', 'shehnai', 'santoor', 'viola', 'cello'],
    atmosphere: ['tanpura', 'ambient_pad', 'dark_pad', 'sitar', 'shehnai', 'space_drone']
  },
  cinematic: {
    rhythm: ['kick', 'snare', 'hihat', 'perc', 'cinematic_drums', 'taiko', 'taikos'],
    bass: ['bass', 'sub_bass', 'upright_bass', 'low_strings'],
    harmony: ['piano', 'strings', 'cinematic_strings', 'pads', 'brass', 'horn', 'choir'],
    melody: ['violin', 'viola', 'cello', 'lead_synth', 'flute', 'brass', 'trumpet'],
    atmosphere: ['ambient_pad', 'dark_pad', 'fx_riser', 'impact', 'space_drone', 'wind_texture']
  },
  lofi: {
    rhythm: ['kick', 'snare', 'hihat', 'shaker', 'lofi_drums', 'vinyl_noise'],
    bass: ['warm_bass', 'lofi_sub_bass', 'sub_bass', 'upright_bass'],
    harmony: ['piano', 'rhodes', 'pads', 'guitar', 'lofi_guitar', 'acoustic_guitar', 'felt_piano', 'detuned_piano'],
    melody: ['bell_lead', 'flute', 'bell', 'soft_lead'],
    atmosphere: ['ambient_pad', 'ambient_haze', 'rain_ambience', 'tape_hiss']
  },
  hiphop: {
    rhythm: ['kick', 'snare', 'hihat', 'clap', 'boom_bap_drums', 'trap_drums', '808_drums'],
    bass: ['sub_bass', '808_bass', 'warm_bass', 'slide_bass', 'distorted_sub'],
    harmony: ['piano', 'rhodes', 'pads', 'vintage_pad', 'dark_trap_pad', 'hiphop_keys'],
    melody: ['lead_synth', 'trap_lead', 'bell_lead', 'square_lead', 'plucky_lead'],
    atmosphere: ['ambient_pad', 'motion_pad', 'space_drone']
  },
  edm: {
    rhythm: ['kick', 'snare', 'hihat', 'house_drums', 'edm_kick', 'big_room_kit'],
    bass: ['sub_bass', 'synth_bass', 'future_bass', 'saw_bass', 'reese_bass', 'distorted_sub'],
    harmony: ['pads', 'sidechain_pad', 'analog_pad', 'vintage_pad', 'dark_pad'],
    melody: ['lead_synth', 'supersaw', 'trap_lead', 'festival_lead', 'plucky_lead', 'square_lead'],
    atmosphere: ['fx_riser', 'impact', 'riser', 'reverse_hit', 'space_pad']
  },
  jazz: {
    rhythm: ['kick', 'snare', 'hihat', 'jazz_drums', 'jazz_brush_kit', 'swing_kit'],
    bass: ['upright_bass', 'bass', 'warm_bass', 'finger_bass'],
    harmony: ['piano', 'grand_piano', 'jazz_piano', 'guitar', 'jazz_guitar', 'organ', 'rock_organ'],
    melody: ['saxophone', 'jazz_saxophone', 'trumpet', 'trombone', 'flute'],
    atmosphere: ['ambient_pad', 'ambient_haze', 'piano']
  },
  rock: {
    rhythm: ['kick', 'snare', 'hihat', 'rock_drums', 'rock_kit'],
    bass: ['bass', 'electric_guitar', 'rock_bass', 'distorted_guitar'],
    harmony: ['guitar', 'electric_guitar', 'piano', 'grand_piano', 'organ', 'rock_organ'],
    melody: ['electric_guitar', 'lead_electric_guitar', 'distorted_guitar', 'brass'],
    atmosphere: []
  },
  ambient: {
    rhythm: [],
    bass: ['warm_bass', 'sub_bass', 'space_drone'],
    harmony: ['pads', 'ambient_pad', 'dark_pad', 'evolving_pad', 'glass_pad', 'shimmer_pad', 'granular_pad'],
    melody: ['flute', 'bansuri', 'pan_flute', 'bell_lead', 'soft_lead'],
    atmosphere: ['ambient_pad', 'dark_pad', 'evolving_pad', 'space_drone', 'atmos_drone', 'wind_texture', 'ocean_waves']
  },
  world: {
    rhythm: ['kick', 'snare', 'hihat', 'tabla', 'dholak', 'shaker', 'djembe', 'udu', 'cajon', 'percussion'],
    bass: ['bass', 'upright_bass', 'oud', 'erhu'],
    harmony: ['guitar', 'acoustic_guitar', 'strings', 'piano', 'koto', 'pan_flute'],
    melody: ['violin', 'flute', 'bansuri', 'erhu', 'balalaika', 'koto', 'sitar'],
    atmosphere: ['ambient_pad', 'ocean_waves', 'tanpura', 'wind_texture']
  }
};

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}







