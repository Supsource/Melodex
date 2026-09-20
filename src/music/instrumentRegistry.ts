/**
 * instrumentRegistry.ts
 *
 * Global instrument registry for Melodex Studio.
 * Provides structured metadata for all instruments across categories:
 * - rhythm: kick, snare, hihat, tabla, dholak, shaker
 * - bass: sub_bass, warm_bass, upright_bass, synth_bass
 * - harmony: piano, pads, strings, guitar, organ, harmonium
 * - melody: sitar, violin, flute, lead_synth, bansuri, shehnai
 * - atmosphere: ambient_pad, fx_riser, impact, tanpura
 */

import type { MusicStyle, TrackType } from '../common/types';
import { isInstrumentId } from '../audio/instruments/instrumentRegistry';

export type InstrumentCategory = 'rhythm' | 'bass' | 'harmony' | 'melody' | 'atmosphere';
export type InstrumentRegister = 'low' | 'mid' | 'high';

export interface InstrumentEntry {
  id: string;
  name: string;
  displayName: string;
  category: InstrumentCategory;
  subCategory: string;
  trackType: TrackType;
  instrumentId: string;
  register: InstrumentRegister;
  defaultDensity: number;
  defaultIntensity: number;
  genres: MusicStyle[];
  defaultVolume: number;
  defaultPan: number;
  midiRange: [number, number];
  aliases: string[];
}

function createInstrument(entry: Omit<InstrumentEntry, 'id' | 'name' | 'displayName'>): InstrumentEntry {
  return {
    id: entry.subCategory,
    name: entry.subCategory.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    displayName: entry.subCategory.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    ...entry
  };
}

export const INSTRUMENT_REGISTRY: Record<InstrumentCategory, InstrumentEntry[]> = {
  rhythm: [
    {
      id: 'kick',
      name: 'Kick',
      displayName: 'Kick',
      category: 'rhythm',
      subCategory: 'kick',
      trackType: 'kick',
      instrumentId: 'vinylKit',
      register: 'low',
      defaultDensity: 0.5,
      defaultIntensity: 0.8,
      genres: ['lofi', 'hiphop', 'edm', 'rock', 'cinematic', 'bollywood', 'world'],
      defaultVolume: 0,
      defaultPan: 0,
      midiRange: [35, 45],
      aliases: ['kick', 'kick drum', 'bass drum', 'kik']
    },
    {
      id: 'snare',
      name: 'Snare',
      displayName: 'Snare',
      category: 'rhythm',
      subCategory: 'snare',
      trackType: 'snare',
      instrumentId: 'vinylKit',
      register: 'mid',
      defaultDensity: 0.5,
      defaultIntensity: 0.75,
      genres: ['lofi', 'hiphop', 'edm', 'rock', 'cinematic', 'bollywood', 'world'],
      defaultVolume: -2,
      defaultPan: 0,
      midiRange: [38, 50],
      aliases: ['snare', 'snare drum', 'sn']
    },
    {
      id: 'hihat',
      name: 'HiHat',
      displayName: 'Hi-Hat',
      category: 'rhythm',
      subCategory: 'hihat',
      trackType: 'hihat',
      instrumentId: 'vinylKit',
      register: 'high',
      defaultDensity: 0.7,
      defaultIntensity: 0.6,
      genres: ['lofi', 'hiphop', 'edm', 'rock', 'cinematic', 'bollywood', 'world'],
      defaultVolume: -4,
      defaultPan: 0.1,
      midiRange: [42, 55],
      aliases: ['hihat', 'hi-hat', 'hh', 'hat', 'hats']
    },
    {
      id: 'clap',
      name: 'Clap',
      displayName: 'Clap',
      category: 'rhythm',
      subCategory: 'clap',
      trackType: 'clap',
      instrumentId: 'lofiBreakbeat',
      register: 'mid',
      defaultDensity: 0.4,
      defaultIntensity: 0.7,
      genres: ['hiphop', 'edm', 'cinematic', 'bollywood', 'world'],
      defaultVolume: -3,
      defaultPan: 0,
      midiRange: [39, 52],
      aliases: ['clap', 'handclap', 'clap sound']
    },
    {
      id: 'tabla',
      name: 'Tabla',
      displayName: 'Tabla',
      category: 'rhythm',
      subCategory: 'tabla',
      trackType: 'percussion',
      instrumentId: 'tabla',
      register: 'mid',
      defaultDensity: 0.6,
      defaultIntensity: 0.7,
      genres: ['bollywood', 'world', 'cinematic'],
      defaultVolume: 0,
      defaultPan: 0.15,
      midiRange: [36, 60],
      aliases: ['tabla', 'tabla drums', 'indian drums', 'table']
    },
    {
      id: 'dholak',
      name: 'Dholak',
      displayName: 'Dholak',
      category: 'rhythm',
      subCategory: 'dholak',
      trackType: 'percussion',
      instrumentId: 'dholak',
      register: 'mid',
      defaultDensity: 0.55,
      defaultIntensity: 0.65,
      genres: ['bollywood', 'world', 'cinematic'],
      defaultVolume: 0,
      defaultPan: -0.1,
      midiRange: [38, 62],
      aliases: ['dholak', 'dhol', 'dholki']
    },
    {
      id: 'shaker',
      name: 'Shaker',
      displayName: 'Shaker',
      category: 'rhythm',
      subCategory: 'shaker',
      trackType: 'percussion',
      instrumentId: 'percussion_shaker',
      register: 'high',
      defaultDensity: 0.7,
      defaultIntensity: 0.5,
      genres: ['lofi', 'world', 'bollywood', 'ambient'],
      defaultVolume: -6,
      defaultPan: 0.2,
      midiRange: [70, 85],
      aliases: ['shaker', 'maracas', 'tambourine', 'tamb']
    },
    {
      id: 'lofi_drums',
      name: 'LoFi Drums',
      displayName: 'LoFi Drums',
      category: 'rhythm',
      subCategory: 'lofi_drums',
      trackType: 'drums',
      instrumentId: 'dustyDrums',
      register: 'mid',
      defaultDensity: 0.6,
      defaultIntensity: 0.65,
      genres: ['lofi', 'hiphop'],
      defaultVolume: -2,
      defaultPan: 0,
      midiRange: [35, 60],
      aliases: ['lofi drums', 'dusty drums', 'vintage drums']
    },
    {
      id: 'boom_bap_drums',
      name: 'Boom Bap Drums',
      displayName: 'Boom Bap Drums',
      category: 'rhythm',
      subCategory: 'boom_bap_drums',
      trackType: 'drums',
      instrumentId: 'boomBapKit',
      register: 'mid',
      defaultDensity: 0.7,
      defaultIntensity: 0.75,
      genres: ['hiphop'],
      defaultVolume: -1,
      defaultPan: 0,
      midiRange: [35, 60],
      aliases: ['boom bap', 'boom bap drums', 'old school drums']
    },
    {
      id: 'trap_drums',
      name: 'Trap Drums',
      displayName: 'Trap Drums',
      category: 'rhythm',
      subCategory: 'trap_drums',
      trackType: 'drums',
      instrumentId: 'trapKit',
      register: 'mid',
      defaultDensity: 0.75,
      defaultIntensity: 0.8,
      genres: ['hiphop', 'edm'],
      defaultVolume: 0,
      defaultPan: 0,
      midiRange: [35, 60],
      aliases: ['trap drums', 'trap kit', '808 drums']
    },
    {
      id: 'house_drums',
      name: 'House Drums',
      displayName: 'House Drums',
      category: 'rhythm',
      subCategory: 'house_drums',
      trackType: 'drums',
      instrumentId: 'houseKit',
      register: 'mid',
      defaultDensity: 0.7,
      defaultIntensity: 0.7,
      genres: ['edm'],
      defaultVolume: -1,
      defaultPan: 0,
      midiRange: [35, 60],
      aliases: ['house drums', 'house kit']
    },
    {
      id: 'cinematic_drums',
      name: 'Cinematic Drums',
      displayName: 'Cinematic Drums',
      category: 'rhythm',
      subCategory: 'cinematic_drums',
      trackType: 'drums',
      instrumentId: 'cinematicDrums',
      register: 'mid',
      defaultDensity: 0.65,
      defaultIntensity: 0.85,
      genres: ['cinematic', 'rock'],
      defaultVolume: -1,
      defaultPan: 0,
      midiRange: [35, 60],
      aliases: ['cinematic drums', 'epic drums', 'orchestral drums']
    },
    {
      id: 'rock_drums',
      name: 'Rock Drums',
      displayName: 'Rock Drums',
      category: 'rhythm',
      subCategory: 'rock_drums',
      trackType: 'drums',
      instrumentId: 'rockKit',
      register: 'mid',
      defaultDensity: 0.75,
      defaultIntensity: 0.85,
      genres: ['rock', 'jazz'],
      defaultVolume: 0,
      defaultPan: 0,
      midiRange: [35, 60],
      aliases: ['rock drums', 'rock kit']
    },
    {
      id: 'jazz_drums',
      name: 'Jazz Drums',
      displayName: 'Jazz Drums',
      category: 'rhythm',
      subCategory: 'jazz_drums',
      trackType: 'drums',
      instrumentId: 'jazzBrushKit',
      register: 'mid',
      defaultDensity: 0.6,
      defaultIntensity: 0.7,
      genres: ['jazz'],
      defaultVolume: -2,
      defaultPan: 0,
      midiRange: [35, 60],
      aliases: ['jazz drums', 'brushes']
    }
  ],

  bass: [
    {
      id: 'sub_bass',
      name: 'Sub Bass',
      displayName: 'Sub Bass',
      category: 'bass',
      subCategory: 'sub_bass',
      trackType: 'sub_bass',
      instrumentId: 'lofiSubBass',
      register: 'low',
      defaultDensity: 0.6,
      defaultIntensity: 0.75,
      genres: ['hiphop', 'edm', 'cinematic'],
      defaultVolume: -5,
      defaultPan: 0,
      midiRange: [28, 45],
      aliases: ['sub bass', 'sub', 'sub-bass', '808', 'sub bass line']
    },
    {
      id: 'bass',
      name: 'Bass',
      displayName: 'Bass',
      category: 'bass',
      subCategory: 'bass',
      trackType: 'bass',
      instrumentId: 'bass_finger',
      register: 'low',
      defaultDensity: 0.55,
      defaultIntensity: 0.7,
      genres: ['lofi', 'rock', 'jazz', 'world', 'bollywood'],
      defaultVolume: -4,
      defaultPan: 0,
      midiRange: [36, 55],
      aliases: ['bass', 'bass guitar', 'electric bass', 'bass line']
    },
    {
      id: 'warm_bass',
      name: 'Warm Tape Bass',
      displayName: 'Warm Tape Bass',
      category: 'bass',
      subCategory: 'warm_bass',
      trackType: 'bass',
      instrumentId: 'warmTapeBass',
      register: 'low',
      defaultDensity: 0.5,
      defaultIntensity: 0.65,
      genres: ['lofi', 'hiphop'],
      defaultVolume: -6,
      defaultPan: 0,
      midiRange: [36, 52],
      aliases: ['warm bass', 'tape bass', 'lofi bass', 'warm tape bass']
    },
    {
      id: 'upright_bass',
      name: 'Upright Bass',
      displayName: 'Upright Bass',
      category: 'bass',
      subCategory: 'upright_bass',
      trackType: 'bass',
      instrumentId: 'uprightBass',
      register: 'low',
      defaultDensity: 0.5,
      defaultIntensity: 0.7,
      genres: ['jazz', 'cinematic', 'world', 'bollywood'],
      defaultVolume: -5,
      defaultPan: 0,
      midiRange: [40, 60],
      aliases: ['upright bass', 'double bass', 'acoustic bass', 'contrabass', 'jazz bass']
    },
    {
      id: 'synth_bass',
      name: 'Synth Bass',
      displayName: 'Synth Bass',
      category: 'bass',
      subCategory: 'synth_bass',
      trackType: 'synth_bass',
      instrumentId: 'sawBass',
      register: 'low',
      defaultDensity: 0.65,
      defaultIntensity: 0.8,
      genres: ['edm', 'hiphop'],
      defaultVolume: -6,
      defaultPan: 0,
      midiRange: [36, 55],
      aliases: ['synth bass', 'synth', 'electronic bass', 'saw bass']
    },
    {
      id: '808_bass',
      name: '808 Bass',
      displayName: '808 Bass',
      category: 'bass',
      subCategory: '808_bass',
      trackType: 'sub_bass',
      instrumentId: '808Bass',
      register: 'low',
      defaultDensity: 0.7,
      defaultIntensity: 0.85,
      genres: ['hiphop', 'edm'],
      defaultVolume: -4,
      defaultPan: 0,
      midiRange: [28, 48],
      aliases: ['808', '808 bass', 'trap bass']
    },
    {
      id: 'future_bass',
      name: 'Future Bass',
      displayName: 'Future Bass',
      category: 'bass',
      subCategory: 'future_bass',
      trackType: 'synth_bass',
      instrumentId: 'futureBass',
      register: 'low',
      defaultDensity: 0.6,
      defaultIntensity: 0.8,
      genres: ['edm', 'hiphop'],
      defaultVolume: -5,
      defaultPan: 0,
      midiRange: [36, 55],
      aliases: ['future bass', 'wobble bass']
    }
  ],

  harmony: [
    {
      id: 'piano',
      name: 'Piano',
      displayName: 'Piano',
      category: 'harmony',
      subCategory: 'piano',
      trackType: 'piano',
      instrumentId: 'grandPiano',
      register: 'mid',
      defaultDensity: 0.55,
      defaultIntensity: 0.7,
      genres: ['lofi', 'cinematic', 'jazz', 'rock', 'bollywood'],
      defaultVolume: 0,
      defaultPan: -0.12,
      midiRange: [48, 84],
      aliases: ['piano', 'grand piano', 'acoustic piano', 'keys']
    },
    {
      id: 'rhodes',
      name: 'Rhodes',
      displayName: 'Rhodes Piano',
      category: 'harmony',
      subCategory: 'rhodes',
      trackType: 'piano',
      instrumentId: 'rhodes',
      register: 'mid',
      defaultDensity: 0.5,
      defaultIntensity: 0.65,
      genres: ['lofi', 'hiphop', 'jazz'],
      defaultVolume: -2,
      defaultPan: -0.1,
      midiRange: [48, 80],
      aliases: ['rhodes', 'rhodes piano', 'electric piano', 'ep', 'wurlitzer']
    },
    {
      id: 'pads',
      name: 'Pads',
      displayName: 'Warm Pad',
      category: 'harmony',
      subCategory: 'pads',
      trackType: 'pads',
      instrumentId: 'warmPad',
      register: 'mid',
      defaultDensity: 0.35,
      defaultIntensity: 0.5,
      genres: ['edm', 'cinematic', 'ambient', 'bollywood'],
      defaultVolume: -4,
      defaultPan: 0.14,
      midiRange: [48, 72],
      aliases: ['pads', 'pad', 'synth pad', 'atmospheric pad']
    },
    {
      id: 'strings',
      name: 'Strings',
      displayName: 'Strings',
      category: 'harmony',
      subCategory: 'strings',
      trackType: 'strings',
      instrumentId: 'stringEnsemble',
      register: 'mid',
      defaultDensity: 0.45,
      defaultIntensity: 0.75,
      genres: ['cinematic', 'bollywood', 'world', 'ambient'],
      defaultVolume: -2,
      defaultPan: 0.1,
      midiRange: [48, 84],
      aliases: ['strings', 'string ensemble', 'orchestral strings', 'violins', 'string section']
    },
    {
      id: 'cinematic_strings',
      name: 'Cinematic Strings',
      displayName: 'Cinematic Strings',
      category: 'harmony',
      subCategory: 'cinematic_strings',
      trackType: 'strings',
      instrumentId: 'bollywoodStrings',
      register: 'mid',
      defaultDensity: 0.5,
      defaultIntensity: 0.8,
      genres: ['cinematic', 'bollywood'],
      defaultVolume: 0,
      defaultPan: 0.08,
      midiRange: [48, 84],
      aliases: ['cinematic strings', 'epic strings', 'movie strings', 'orchestral strings']
    },
    {
      id: 'guitar',
      name: 'Guitar',
      displayName: 'Guitar',
      category: 'harmony',
      subCategory: 'guitar',
      trackType: 'guitar',
      instrumentId: 'guitar_clean',
      register: 'mid',
      defaultDensity: 0.5,
      defaultIntensity: 0.7,
      genres: ['lofi', 'rock', 'world', 'bollywood', 'jazz'],
      defaultVolume: -3,
      defaultPan: -0.15,
      midiRange: [52, 76],
      aliases: ['guitar', 'nylon guitar', 'strumming']
    },
    {
      id: 'acoustic_guitar',
      name: 'Acoustic Guitar',
      displayName: 'Acoustic Guitar',
      category: 'harmony',
      subCategory: 'acoustic_guitar',
      trackType: 'acoustic_guitar',
      instrumentId: 'guitar_acoustic',
      register: 'mid',
      defaultDensity: 0.52,
      defaultIntensity: 0.7,
      genres: ['lofi', 'rock', 'world', 'bollywood', 'jazz', 'hiphop'],
      defaultVolume: -3,
      defaultPan: -0.14,
      midiRange: [52, 76],
      aliases: ['acoustic guitar', 'steel guitar', 'fingerpicked guitar', 'fingerpick guitar']
    },
    {
      id: 'harmonium',
      name: 'Harmonium',
      displayName: 'Harmonium',
      category: 'harmony',
      subCategory: 'harmonium',
      trackType: 'piano',
      instrumentId: 'harmonium',
      register: 'mid',
      defaultDensity: 0.55,
      defaultIntensity: 0.7,
      genres: ['bollywood', 'world'],
      defaultVolume: 0,
      defaultPan: 0,
      midiRange: [48, 72],
      aliases: ['harmonium', 'indian harmonium', 'hand pump']
    }
  ],

  melody: [
    {
      id: 'sitar',
      name: 'Sitar',
      displayName: 'Sitar',
      category: 'melody',
      subCategory: 'sitar',
      trackType: 'sitar',
      instrumentId: 'sitar',
      register: 'high',
      defaultDensity: 0.32,
      defaultIntensity: 0.62,
      genres: ['bollywood', 'world', 'cinematic', 'hiphop', 'lofi'],
      defaultVolume: -9,
      defaultPan: 0.1,
      midiRange: [55, 84],
      aliases: ['sitar', 'sitar melody', 'indian sitar', 'classical sitar', 'trap sitar', 'punjabi sitar', 'lofi sitar', 'sitar hook']
    },
    {
      id: 'violin',
      name: 'Violin',
      displayName: 'Indian Violin',
      category: 'melody',
      subCategory: 'violin',
      trackType: 'violin',
      instrumentId: 'indianViolin',
      register: 'high',
      defaultDensity: 0.5,
      defaultIntensity: 0.8,
      genres: ['bollywood', 'world', 'cinematic'],
      defaultVolume: 0,
      defaultPan: -0.05,
      midiRange: [55, 91],
      aliases: ['violin', 'indian violin', 'violin melody', 'violin section']
    },
    {
      id: 'flute',
      name: 'Flute',
      displayName: 'Bansuri Flute',
      category: 'melody',
      subCategory: 'flute',
      trackType: 'lead',
      instrumentId: 'bansuriFlute',
      register: 'high',
      defaultDensity: 0.4,
      defaultIntensity: 0.65,
      genres: ['bollywood', 'world', 'ambient'],
      defaultVolume: 0,
      defaultPan: 0.12,
      midiRange: [60, 84],
      aliases: ['flute', 'bansuri', 'bansuri flute', 'indian flute', ' bamboo flute']
    },
    {
      id: 'lead_synth',
      name: 'Lead Synth',
      displayName: 'Lead Synth',
      category: 'melody',
      subCategory: 'lead_synth',
      trackType: 'lead',
      instrumentId: 'supersawLead',
      register: 'high',
      defaultDensity: 0.55,
      defaultIntensity: 0.8,
      genres: ['edm', 'hiphop'],
      defaultVolume: -2,
      defaultPan: 0,
      midiRange: [60, 84],
      aliases: ['lead synth', 'supersaw', 'synth lead', 'lead', 'saw lead']
    },
    {
      id: 'bansuri',
      name: 'Bansuri',
      displayName: 'Bansuri',
      category: 'melody',
      subCategory: 'bansuri',
      trackType: 'lead',
      instrumentId: 'bansuriFlute',
      register: 'high',
      defaultDensity: 0.4,
      defaultIntensity: 0.65,
      genres: ['bollywood', 'world', 'ambient'],
      defaultVolume: 0,
      defaultPan: 0.12,
      midiRange: [60, 84],
      aliases: ['bansuri', 'bansuri flute', 'indian flute', ' bamboo flute', 'flute']
    },
    {
      id: 'shehnai',
      name: 'Shehnai',
      displayName: 'Shehnai',
      category: 'melody',
      subCategory: 'shehnai',
      trackType: 'lead',
      instrumentId: 'shehnai',
      register: 'high',
      defaultDensity: 0.45,
      defaultIntensity: 0.8,
      genres: ['bollywood', 'world'],
      defaultVolume: 0,
      defaultPan: 0.08,
      midiRange: [58, 82],
      aliases: ['shehnai', 'shahnai', 'indian oboe', 'shehnai melody']
    }
  ],

  atmosphere: [
    {
      id: 'ambient_pad',
      name: 'Ambient Pad',
      displayName: 'Ambient Pad',
      category: 'atmosphere',
      subCategory: 'ambient_pad',
      trackType: 'ambient_pad',
      instrumentId: 'ambientPad',
      register: 'mid',
      defaultDensity: 0.2,
      defaultIntensity: 0.4,
      genres: ['ambient', 'cinematic', 'bollywood'],
      defaultVolume: -4,
      defaultPan: 0.18,
      midiRange: [48, 72],
      aliases: ['ambient pad', 'ambient', 'atmosphere', 'textures', 'pad']
    },
    {
      id: 'fx_riser',
      name: 'FX Riser',
      displayName: 'FX Riser',
      category: 'atmosphere',
      subCategory: 'fx_riser',
      trackType: 'riser',
      instrumentId: 'riser',
      register: 'high',
      defaultDensity: 0.15,
      defaultIntensity: 0.7,
      genres: ['edm', 'cinematic', 'bollywood'],
      defaultVolume: -6,
      defaultPan: 0.2,
      midiRange: [72, 96],
      aliases: ['riser', 'build up', 'ascend', 'fx riser', 'sweep up']
    },
    {
      id: 'impact',
      name: 'Impact',
      displayName: 'Impact Boom',
      category: 'atmosphere',
      subCategory: 'impact',
      trackType: 'impact',
      instrumentId: 'impactBoom',
      register: 'low',
      defaultDensity: 0.1,
      defaultIntensity: 0.9,
      genres: ['cinematic', 'edm', 'bollywood'],
      defaultVolume: -2,
      defaultPan: 0,
      midiRange: [30, 48],
      aliases: ['impact', 'boom', 'hit', 'cinematic impact', 'explosion']
    },
    {
      id: 'tanpura',
      name: 'Tanpura',
      displayName: 'Tanpura Drone',
      category: 'atmosphere',
      subCategory: 'tanpura',
      trackType: 'ambient',
      instrumentId: 'tanpura',
      register: 'low',
      defaultDensity: 0.15,
      defaultIntensity: 0.3,
      genres: ['bollywood', 'world', 'ambient'],
      defaultVolume: -4,
      defaultPan: 0,
      midiRange: [36, 55],
      aliases: ['tanpura', 'drone', 'tanpura drone', 'sustained drone']
    },
    {
      id: 'dark_pad',
      name: 'Dark Pad',
      displayName: 'Dark Pad',
      category: 'atmosphere',
      subCategory: 'dark_pad',
      trackType: 'pads',
      instrumentId: 'darkPad',
      register: 'mid',
      defaultDensity: 0.25,
      defaultIntensity: 0.5,
      genres: ['cinematic', 'ambient'],
      defaultVolume: -6,
      defaultPan: 0.15,
      midiRange: [48, 72],
      aliases: ['dark pad', 'dissonant pad', 'scary', 'ominous']
    }
  ]
};

export function getInstrumentsByCategory(category: InstrumentCategory): InstrumentEntry[] {
  return INSTRUMENT_REGISTRY[category] ?? [];
}

export function getInstrumentsByGenre(genre: MusicStyle): InstrumentEntry[] {
  const all: InstrumentEntry[] = [];
  for (const category of Object.keys(INSTRUMENT_REGISTRY) as InstrumentCategory[]) {
    for (const instrument of INSTRUMENT_REGISTRY[category]) {
      if (instrument.genres.includes(genre)) {
        all.push(instrument);
      }
    }
  }
  return all;
}

export function getInstrumentById(id: string): InstrumentEntry | undefined {
  for (const category of Object.keys(INSTRUMENT_REGISTRY) as InstrumentCategory[]) {
    const found = INSTRUMENT_REGISTRY[category].find(i => i.id === id);
    if (found) return found;
  }
  return undefined;
}

export function getAllInstruments(): InstrumentEntry[] {
  const all: InstrumentEntry[] = [];
  for (const category of Object.keys(INSTRUMENT_REGISTRY) as InstrumentCategory[]) {
    all.push(...INSTRUMENT_REGISTRY[category]);
  }
  return all;
}

/** Drum / rhythm kits suitable for the drum machine kit picker. */
export function getDrumKits(): InstrumentEntry[] {
  return getAllInstruments().filter(
    (entry) =>
      entry.trackType === 'drums' ||
      entry.trackType === 'percussion' ||
      entry.category === 'rhythm'
  );
}

/** Prefer a drum kit that matches the project genre; fall back to LoFi drums. */
export function defaultDrumKitForGenre(genre: MusicStyle): InstrumentEntry {
  const kits = getDrumKits();
  const match = kits.find((k) => k.genres.includes(genre));
  return match ?? getInstrumentById('lofi_drums') ?? kits[0]!;
}

export function detectInstrumentFromPrompt(prompt: string): InstrumentEntry[] {
  const lowered = prompt.toLowerCase();
  const detected: InstrumentEntry[] = [];
  const detectedIds = new Set<string>();
  const wantsAcoustic = /\bacoustic guitar\b/.test(lowered) || /\bfingerpick(?:ed)? guitar\b/.test(lowered);

  for (const instrument of getAllInstruments()) {
    if (wantsAcoustic && instrument.id === 'guitar') {
      continue;
    }
    for (const alias of instrument.aliases) {
      if (lowered.includes(alias.toLowerCase())) {
        if (!detectedIds.has(instrument.id)) {
          detected.push(instrument);
          detectedIds.add(instrument.id);
        }
        break;
      }
    }
  }

  return detected;
}
