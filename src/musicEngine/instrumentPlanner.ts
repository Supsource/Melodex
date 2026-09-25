/**
 * instrumentPlanner.ts
 *
 * Dynamic instrument planning system that selects instruments based on:
 * - Genre/style
 * - Track roles (rhythm, bass, harmony, melody, atmosphere)
 * - Prompt intent (explicit instrument requests)
 * - Random variation (different combinations per generation)
 *
 * This replaces static track templates with dynamic, genre-appropriate instrument selection.
 */

import type { ArrangementSection, AudioInstrumentId, MusicStyle, TrackType } from '../common/types';

export type InstrumentCategory = 'indian' | 'electronic' | 'acoustic' | 'orchestral';

export type TrackRole = 'rhythm' | 'bass' | 'harmony' | 'melody' | 'atmosphere';

export interface InstrumentEntry {
  id: string;
  name: string;
  category: InstrumentCategory;
  trackType: TrackType;
  instrumentId: AudioInstrumentId;
  roles: TrackRole[];
  genres: MusicStyle[];
  aliases: string[];
  intensity: 'low' | 'medium' | 'high';
}

export interface PlannedInstrument {
  instrument: InstrumentEntry;
  role: TrackRole;
  section: ArrangementSection;
  trackType: TrackType;
  instrumentId: AudioInstrumentId;
}

export interface InstrumentPlanResult {
  genre: MusicStyle;
  prompt: string;
  plannedInstruments: PlannedInstrument[];
  forcedInstruments: InstrumentEntry[];
  sections: ArrangementSection[];
  totalTracks: number;
}

const INSTRUMENT_LIBRARY: InstrumentEntry[] = [
  // INDIAN INSTRUMENTS
  {
    id: 'tabla',
    name: 'Tabla',
    category: 'indian',
    trackType: 'percussion',
    instrumentId: 'tabla',
    roles: ['rhythm'],
    genres: ['bollywood', 'world'],
    aliases: ['tabla', 'tabla drums', 'indian drums'],
    intensity: 'medium'
  },
  {
    id: 'dholak',
    name: 'Dholak',
    category: 'indian',
    trackType: 'percussion',
    instrumentId: 'dholak',
    roles: ['rhythm'],
    genres: ['bollywood', 'world'],
    aliases: ['dholak', 'dhol'],
    intensity: 'medium'
  },
  {
    id: 'sitar',
    name: 'Sitar',
    category: 'indian',
    trackType: 'sitar',
    instrumentId: 'sitar',
    roles: ['melody'],
    genres: ['bollywood', 'world', 'hiphop', 'lofi'],
    aliases: ['sitar', 'sitar melody', 'indian sitar', 'trap sitar', 'punjabi sitar', 'lofi sitar', 'sitar hook'],
    intensity: 'high'
  },
  {
    id: 'sarangi',
    name: 'Sarangi',
    category: 'indian',
    trackType: 'strings',
    instrumentId: 'sarangi',
    roles: ['melody', 'harmony'],
    genres: ['bollywood', 'world'],
    aliases: ['sarangi'],
    intensity: 'medium'
  },
  {
    id: 'bansuri',
    name: 'Bansuri Flute',
    category: 'indian',
    trackType: 'lead',
    instrumentId: 'bansuriFlute',
    roles: ['melody'],
    genres: ['bollywood', 'world', 'ambient'],
    aliases: ['bansuri', 'flute', 'bansuri flute', 'indian flute', ' bamboo flute'],
    intensity: 'medium'
  },
  {
    id: 'tanpura',
    name: 'Tanpura',
    category: 'indian',
    trackType: 'ambient',
    instrumentId: 'tanpura',
    roles: ['atmosphere'],
    genres: ['bollywood', 'world', 'ambient'],
    aliases: ['tanpura', 'drone', 'tanpura drone'],
    intensity: 'low'
  },
  {
    id: 'harmonium',
    name: 'Harmonium',
    category: 'indian',
    trackType: 'piano',
    instrumentId: 'harmonium',
    roles: ['harmony', 'bass'],
    genres: ['bollywood', 'world'],
    aliases: ['harmonium', 'indian harmonium'],
    intensity: 'medium'
  },
  {
    id: 'shehnai',
    name: 'Shehnai',
    category: 'indian',
    trackType: 'lead',
    instrumentId: 'shehnai',
    roles: ['melody'],
    genres: ['bollywood', 'world'],
    aliases: ['shehnai', 'shahnai', 'indian oboe'],
    intensity: 'high'
  },

  // ELECTRONIC INSTRUMENTS
  {
    id: 'analog_synth',
    name: 'Analog Synth',
    category: 'electronic',
    trackType: 'synth',
    instrumentId: 'synth_analog',
    roles: ['harmony', 'melody'],
    genres: ['edm', 'hiphop', 'ambient'],
    aliases: ['analog synth', 'analog', 'synth', 'synthesizer'],
    intensity: 'high'
  },
  {
    id: 'pluck_synth',
    name: 'Pluck Synth',
    category: 'electronic',
    trackType: 'pluck',
    instrumentId: 'pluckyLead',
    roles: ['melody'],
    genres: ['edm', 'hiphop'],
    aliases: ['pluck synth', 'pluck', 'plucky', 'plucked synth'],
    intensity: 'high'
  },
  {
    id: 'arp_synth',
    name: 'ARP Synth',
    category: 'electronic',
    trackType: 'lead',
    instrumentId: 'lead_wide',
    roles: ['melody'],
    genres: ['edm', 'ambient'],
    aliases: ['arp', 'arp synth', 'arpeggio'],
    intensity: 'high'
  },
  {
    id: 'sub_bass',
    name: 'Sub Bass',
    category: 'electronic',
    trackType: 'bass',
    instrumentId: 'bass_sub',
    roles: ['bass'],
    genres: ['edm', 'hiphop'],
    aliases: ['sub bass', 'sub', 'sub-bass', '808'],
    intensity: 'high'
  },
  {
    id: 'supersaw',
    name: 'Supersaw Lead',
    category: 'electronic',
    trackType: 'lead',
    instrumentId: 'supersawLead',
    roles: ['melody', 'harmony'],
    genres: ['edm'],
    aliases: ['supersaw', 'saw', 'saw lead', 'lead synth'],
    intensity: 'high'
  },
  {
    id: 'future_bass',
    name: 'Future Bass',
    category: 'electronic',
    trackType: 'bass',
    instrumentId: 'futureBass',
    roles: ['bass'],
    genres: ['edm'],
    aliases: ['future bass', 'wobble'],
    intensity: 'high'
  },
  {
    id: 'sidechain_pad',
    name: 'Sidechain Pad',
    category: 'electronic',
    trackType: 'pads',
    instrumentId: 'sidechainPad',
    roles: ['harmony', 'atmosphere'],
    genres: ['edm', 'hiphop'],
    aliases: ['sidechain', 'pumping pad', 'edm pad'],
    intensity: 'medium'
  },
  {
    id: 'trap_lead',
    name: 'Trap Lead',
    category: 'electronic',
    trackType: 'lead',
    instrumentId: 'trapLead',
    roles: ['melody'],
    genres: ['hiphop', 'edm'],
    aliases: ['trap lead', 'hip hop lead', 'trap synth'],
    intensity: 'high'
  },
  {
    id: 'bell_lead',
    name: 'Bell Lead',
    category: 'electronic',
    trackType: 'lead',
    instrumentId: 'bellLead',
    roles: ['melody'],
    genres: ['hiphop', 'lofi', 'ambient'],
    aliases: ['bell', 'bell lead', 'bell synth'],
    intensity: 'medium'
  },
  {
    id: 'motion_pad',
    name: 'Motion Pad',
    category: 'electronic',
    trackType: 'pads',
    instrumentId: 'pad_motion',
    roles: ['harmony', 'atmosphere'],
    genres: ['edm', 'hiphop', 'ambient'],
    aliases: ['motion pad', 'moving pad', 'filter pad'],
    intensity: 'medium'
  },
  {
    id: 'cloud_pad',
    name: 'Cloud Pad',
    category: 'electronic',
    trackType: 'pads',
    instrumentId: 'pad_cloud',
    roles: ['harmony', 'atmosphere'],
    genres: ['edm', 'ambient', 'lofi'],
    aliases: ['cloud pad', 'cloud', 'soft pad'],
    intensity: 'low'
  },

  // ACOUSTIC INSTRUMENTS
  {
    id: 'acoustic_guitar',
    name: 'Acoustic Guitar',
    category: 'acoustic',
    trackType: 'acoustic_guitar',
    instrumentId: 'guitar_acoustic',
    roles: ['harmony', 'rhythm'],
    genres: ['lofi', 'rock', 'world', 'bollywood', 'jazz'],
    aliases: ['acoustic guitar', 'steel guitar', 'fingerpicked guitar', 'fingerpick guitar', 'spanish guitar'],
    intensity: 'medium'
  },
  {
    id: 'electric_guitar',
    name: 'Electric Guitar',
    category: 'acoustic',
    trackType: 'electric_guitar',
    instrumentId: 'guitar_electric',
    roles: ['harmony', 'rhythm', 'melody'],
    genres: ['rock', 'jazz', 'hiphop', 'lofi'],
    aliases: ['electric guitar', 'electric', 'e-guitar', 'guitar'],
    intensity: 'high'
  },
  {
    id: 'jazz_guitar',
    name: 'Jazz Guitar',
    category: 'acoustic',
    trackType: 'guitar',
    instrumentId: 'guitar_jazz',
    roles: ['harmony'],
    genres: ['jazz', 'lofi'],
    aliases: ['jazz guitar', 'jazz', 'clean guitar'],
    intensity: 'medium'
  },
  {
    id: 'lofi_guitar',
    name: 'Lo-fi Guitar',
    category: 'acoustic',
    trackType: 'guitar',
    instrumentId: 'guitar_muted',
    roles: ['harmony'],
    genres: ['lofi'],
    aliases: ['lofi guitar', 'lo-fi guitar', 'muted guitar', 'dusty guitar'],
    intensity: 'low'
  },
  {
    id: 'rhodes',
    name: 'Rhodes Piano',
    category: 'acoustic',
    trackType: 'piano',
    instrumentId: 'rhodes',
    roles: ['harmony'],
    genres: ['lofi', 'jazz', 'hiphop'],
    aliases: ['rhodes', 'rhodes piano', 'electric piano', 'ep', 'wurlitzer'],
    intensity: 'medium'
  },
  {
    id: 'grand_piano',
    name: 'Grand Piano',
    category: 'acoustic',
    trackType: 'piano',
    instrumentId: 'grandPiano',
    roles: ['harmony', 'melody'],
    genres: ['jazz', 'cinematic', 'rock', 'bollywood'],
    aliases: ['piano', 'grand piano', 'acoustic piano', 'upright piano'],
    intensity: 'high'
  },
  {
    id: 'neo_piano',
    name: 'Neo Piano',
    category: 'acoustic',
    trackType: 'piano',
    instrumentId: 'piano_neo',
    roles: ['harmony'],
    genres: ['hiphop', 'lofi'],
    aliases: ['neo piano', 'modern piano', 'contemporary piano'],
    intensity: 'medium'
  },
  {
    id: 'organ',
    name: 'Organ',
    category: 'acoustic',
    trackType: 'organ',
    instrumentId: 'organ',
    roles: ['harmony', 'bass'],
    genres: ['jazz', 'rock', 'world'],
    aliases: ['organ', 'hammond', 'church organ', 'electric organ'],
    intensity: 'medium'
  },
  {
    id: 'upright_bass',
    name: 'Upright Bass',
    category: 'acoustic',
    trackType: 'bass',
    instrumentId: 'uprightBass',
    roles: ['bass'],
    genres: ['jazz', 'world', 'rock'],
    aliases: ['upright bass', 'double bass', 'acoustic bass', 'contrabass'],
    intensity: 'medium'
  },
  {
    id: 'warm_bass',
    name: 'Warm Tape Bass',
    category: 'acoustic',
    trackType: 'bass',
    instrumentId: 'warmTapeBass',
    roles: ['bass'],
    genres: ['lofi', 'hiphop'],
    aliases: ['tape bass', 'warm bass', 'lofi bass'],
    intensity: 'medium'
  },

  // ORCHESTRAL INSTRUMENTS
  {
    id: 'string_ensemble',
    name: 'String Ensemble',
    category: 'orchestral',
    trackType: 'strings',
    instrumentId: 'stringEnsemble',
    roles: ['harmony', 'atmosphere'],
    genres: ['cinematic', 'bollywood', 'ambient', 'world'],
    aliases: ['strings', 'string ensemble', 'orchestral strings', 'violins'],
    intensity: 'high'
  },
  {
    id: 'cinematic_strings',
    name: 'Cinematic Strings',
    category: 'orchestral',
    trackType: 'strings',
    instrumentId: 'strings_cinematic',
    roles: ['harmony', 'melody', 'atmosphere'],
    genres: ['cinematic', 'bollywood'],
    aliases: ['cinematic strings', 'epic strings', 'movie strings'],
    intensity: 'high'
  },
  {
    id: 'velvet_strings',
    name: 'Velvet Strings',
    category: 'orchestral',
    trackType: 'strings',
    instrumentId: 'strings_velvet',
    roles: ['harmony'],
    genres: ['cinematic', 'bollywood', 'ambient'],
    aliases: ['velvet strings', 'soft strings', 'romantic strings'],
    intensity: 'medium'
  },
  {
    id: 'indian_violin',
    name: 'Indian Violin',
    category: 'orchestral',
    trackType: 'strings',
    instrumentId: 'indianViolin',
    roles: ['melody', 'harmony'],
    genres: ['bollywood', 'world'],
    aliases: ['indian violin', 'violin', 'violin melody'],
    intensity: 'high'
  },
  {
    id: 'chamber_strings',
    name: 'Chamber Strings',
    category: 'orchestral',
    trackType: 'strings',
    instrumentId: 'strings_chamber',
    roles: ['harmony'],
    genres: ['world', 'cinematic', 'jazz'],
    aliases: ['chamber strings', 'small ensemble'],
    intensity: 'medium'
  },
  {
    id: 'cinematic_brass',
    name: 'Cinematic Brass',
    category: 'orchestral',
    trackType: 'lead',
    instrumentId: 'cinematicBrass',
    roles: ['harmony', 'melody'],
    genres: ['cinematic', 'rock'],
    aliases: ['brass', 'cinematic brass', 'orchestral brass', 'horn'],
    intensity: 'high'
  },
  {
    id: 'horn_ensemble',
    name: 'Horn Ensemble',
    category: 'orchestral',
    trackType: 'lead',
    instrumentId: 'hornEnsemble',
    roles: ['harmony', 'melody'],
    genres: ['cinematic'],
    aliases: ['horns', 'french horn', 'horn section'],
    intensity: 'high'
  },
  {
    id: 'male_choir',
    name: 'Male Choir',
    category: 'orchestral',
    trackType: 'vocals',
    instrumentId: 'maleChoir',
    roles: ['atmosphere', 'harmony'],
    genres: ['cinematic', 'bollywood', 'ambient'],
    aliases: ['male choir', 'men choir', 'choir', 'gregorian'],
    intensity: 'high'
  },
  {
    id: 'female_choir',
    name: 'Female Choir',
    category: 'orchestral',
    trackType: 'vocals',
    instrumentId: 'femaleChoir',
    roles: ['atmosphere', 'harmony'],
    genres: ['cinematic', 'bollywood', 'ambient'],
    aliases: ['female choir', 'women choir', 'soprano'],
    intensity: 'high'
  },
  {
    id: 'jazz_saxophone',
    name: 'Jazz Saxophone',
    category: 'orchestral',
    trackType: 'lead',
    instrumentId: 'saxophone',
    roles: ['melody'],
    genres: ['jazz', 'world'],
    aliases: ['saxophone', 'sax', 'tenor sax', 'alto sax'],
    intensity: 'high'
  },
  {
    id: 'jazz_trumpet',
    name: 'Jazz Trumpet',
    category: 'orchestral',
    trackType: 'lead',
    instrumentId: 'trumpet',
    roles: ['melody'],
    genres: ['jazz'],
    aliases: ['trumpet', 'flugelhorn'],
    intensity: 'high'
  },

  // DRUM KITS
  {
    id: 'lofi_drums',
    name: 'Lo-fi Drums',
    category: 'acoustic',
    trackType: 'drums',
    instrumentId: 'drum_lofi',
    roles: ['rhythm'],
    genres: ['lofi'],
    aliases: ['lofi drums', 'lo-fi drums', 'dusty drums', 'chill drums'],
    intensity: 'low'
  },
  {
    id: 'boom_bap_drums',
    name: 'Boom Bap Drums',
    category: 'acoustic',
    trackType: 'drums',
    instrumentId: 'boomBapKit',
    roles: ['rhythm'],
    genres: ['hiphop'],
    aliases: ['boom bap', 'boom bap drums', 'classic hip hop drums'],
    intensity: 'high'
  },
  {
    id: 'trap_drums',
    name: 'Trap Drums',
    category: 'electronic',
    trackType: 'drums',
    instrumentId: 'drum_trap',
    roles: ['rhythm'],
    genres: ['hiphop', 'edm'],
    aliases: ['trap drums', 'trap beat', '808 drums'],
    intensity: 'high'
  },
  {
    id: 'house_drums',
    name: 'House Drums',
    category: 'electronic',
    trackType: 'drums',
    instrumentId: 'drum_house',
    roles: ['rhythm'],
    genres: ['edm'],
    aliases: ['house drums', 'four on the floor', 'dance drums'],
    intensity: 'high'
  },
  {
    id: 'cinematic_drums',
    name: 'Cinematic Drums',
    category: 'orchestral',
    trackType: 'percussion',
    instrumentId: 'drum_room',
    roles: ['rhythm'],
    genres: ['cinematic', 'bollywood'],
    aliases: ['cinematic drums', 'orchestral drums', 'movie drums'],
    intensity: 'high'
  },
  {
    id: 'rock_drums',
    name: 'Rock Drums',
    category: 'acoustic',
    trackType: 'drums',
    instrumentId: 'drum_acoustic',
    roles: ['rhythm'],
    genres: ['rock'],
    aliases: ['rock drums', 'rock beat'],
    intensity: 'high'
  },
  {
    id: 'jazz_drums',
    name: 'Jazz Drums',
    category: 'acoustic',
    trackType: 'drums',
    instrumentId: 'drum_vintage',
    roles: ['rhythm'],
    genres: ['jazz'],
    aliases: ['jazz drums', 'jazz kit', 'acoustic kit'],
    intensity: 'medium'
  },

  // AMBIENT/TEXTURE
  {
    id: 'ambient_pad',
    name: 'Ambient Pad',
    category: 'electronic',
    trackType: 'pads',
    instrumentId: 'ambientPad',
    roles: ['atmosphere', 'harmony'],
    genres: ['ambient', 'cinematic', 'lofi'],
    aliases: ['ambient pad', 'ambient', 'atmosphere', 'textures'],
    intensity: 'low'
  },
  {
    id: 'dark_pad',
    name: 'Dark Pad',
    category: 'electronic',
    trackType: 'pads',
    instrumentId: 'darkPad',
    roles: ['atmosphere'],
    genres: ['cinematic', 'ambient'],
    aliases: ['dark pad', 'dissonant pad', 'scary'],
    intensity: 'medium'
  },
  {
    id: 'warm_pad',
    name: 'Warm Pad',
    category: 'acoustic',
    trackType: 'pads',
    instrumentId: 'pad_warm',
    roles: ['harmony', 'atmosphere'],
    genres: ['lofi', 'ambient', 'jazz'],
    aliases: ['warm pad', 'tape pad', 'vintage pad'],
    intensity: 'low'
  },
  {
    id: 'glass_pad',
    name: 'Glass Pad',
    category: 'electronic',
    trackType: 'pads',
    instrumentId: 'pad_glass',
    roles: ['atmosphere', 'harmony'],
    genres: ['ambient', 'cinematic', 'edm'],
    aliases: ['glass pad', 'shimmer pad', 'ethereal'],
    intensity: 'medium'
  },
  {
    id: 'evolving_pad',
    name: 'Evolving Pad',
    category: 'electronic',
    trackType: 'pads',
    instrumentId: 'evolvingPad',
    roles: ['atmosphere'],
    genres: ['ambient', 'cinematic'],
    aliases: ['evolving pad', 'evolving texture', 'long evolve'],
    intensity: 'low'
  },
  {
    id: 'wind_texture',
    name: 'Wind Texture',
    category: 'electronic',
    trackType: 'ambient',
    instrumentId: 'windTexture',
    roles: ['atmosphere'],
    genres: ['ambient', 'cinematic', 'world'],
    aliases: ['wind', 'wind texture', 'whoosh', 'air'],
    intensity: 'low'
  },
  {
    id: 'ocean_waves',
    name: 'Ocean Waves',
    category: 'electronic',
    trackType: 'ambient',
    instrumentId: 'oceanWaves',
    roles: ['atmosphere'],
    genres: ['ambient', 'world'],
    aliases: ['ocean', 'waves', 'water', 'sea'],
    intensity: 'low'
  },
  {
    id: 'space_drone',
    name: 'Space Drone',
    category: 'electronic',
    trackType: 'ambient',
    instrumentId: 'spaceDrone',
    roles: ['atmosphere'],
    genres: ['ambient', 'cinematic'],
    aliases: ['space drone', 'drone', 'sci-fi', 'cosmic'],
    intensity: 'low'
  },
  {
    id: 'ambient_haze',
    name: 'Ambient Haze',
    category: 'acoustic',
    trackType: 'ambient',
    instrumentId: 'ambient_haze',
    roles: ['atmosphere'],
    genres: ['lofi', 'ambient'],
    aliases: ['ambient haze', 'haze', 'fog', 'texture'],
    intensity: 'low'
  },

  // FX
  {
    id: 'impact_boom',
    name: 'Impact Boom',
    category: 'electronic',
    trackType: 'fx',
    instrumentId: 'impactBoom',
    roles: ['atmosphere'],
    genres: ['cinematic', 'edm', 'hiphop'],
    aliases: ['impact', 'boom', 'hit', 'cinematic impact'],
    intensity: 'high'
  },
  {
    id: 'riser',
    name: 'Riser',
    category: 'electronic',
    trackType: 'riser',
    instrumentId: 'riser',
    roles: ['atmosphere'],
    genres: ['edm', 'cinematic'],
    aliases: ['riser', 'build up', 'ascend'],
    intensity: 'high'
  },
  {
    id: 'reverse_hit',
    name: 'Reverse Hit',
    category: 'electronic',
    trackType: 'fx',
    instrumentId: 'reverseHit',
    roles: ['atmosphere'],
    genres: ['cinematic', 'edm'],
    aliases: ['reverse hit', 'reverse', 'swell'],
    intensity: 'medium'
  }
];

const INSTRUMENTS_BY_ID = new Map<string, InstrumentEntry>(
  INSTRUMENT_LIBRARY.map((inst) => [inst.id, inst])
);

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickRandomly<T>(items: T[], seed: string): T {
  const index = hashString(seed) % items.length;
  return items[index] as T;
}

function pickMultipleRandomly<T>(items: T[], count: number, seed: string): T[] {
  if (count >= items.length) {
    return [...items];
  }
  const shuffled = [...items].sort((a, b) => {
    const aHash = hashString(`${seed}:${JSON.stringify(a)}`);
    const bHash = hashString(`${seed}:${JSON.stringify(b)}`);
    return aHash - bHash;
  });
  return shuffled.slice(0, count);
}

const GENRE_ROLE_PREFERENCES: Record<MusicStyle, Record<TrackRole, string[]>> = {
  lofi: {
    rhythm: ['lofi_drums'],
    bass: ['warm_bass', 'upright_bass'],
    harmony: ['rhodes', 'warm_pad', 'lofi_guitar', 'neo_piano'],
    melody: ['bell_lead', 'jazz_guitar', 'pluck_synth'],
    atmosphere: ['ambient_haze', 'warm_pad', 'cloud_pad']
  },
  hiphop: {
    rhythm: ['boom_bap_drums', 'trap_drums'],
    bass: ['sub_bass', 'warm_bass'],
    harmony: ['rhodes', 'neo_piano', 'motion_pad'],
    melody: ['trap_lead', 'bell_lead', 'electric_guitar'],
    atmosphere: ['cloud_pad', 'motion_pad', 'ambient_haze']
  },
  cinematic: {
    rhythm: ['cinematic_drums', 'jazz_drums'],
    bass: ['upright_bass', 'warm_bass'],
    harmony: ['string_ensemble', 'cinematic_brass', 'grand_piano', 'velvet_strings'],
    melody: ['cinematic_strings', 'cinematic_brass', 'grand_piano', 'indian_violin'],
    atmosphere: ['dark_pad', 'evolving_pad', 'ambient_pad', 'male_choir', 'female_choir', 'impact_boom']
  },
  bollywood: {
    rhythm: ['tabla', 'dholak', 'cinematic_drums'],
    bass: ['harmonium', 'warm_bass'],
    harmony: ['harmonium', 'velvet_strings', 'indian_violin', 'grand_piano'],
    melody: ['bansuri', 'sitar', 'shehnai', 'indian_violin', 'sarangi'],
    atmosphere: ['tanpura', 'velvet_strings', 'female_choir', 'ambient_pad']
  },
  edm: {
    rhythm: ['house_drums', 'trap_drums'],
    bass: ['future_bass', 'sub_bass'],
    harmony: ['sidechain_pad', 'analog_synth', 'glass_pad'],
    melody: ['supersaw', 'pluck_synth', 'trap_lead', 'arp_synth'],
    atmosphere: ['motion_pad', 'riser', 'impact_boom', 'cloud_pad']
  },
  jazz: {
    rhythm: ['jazz_drums'],
    bass: ['upright_bass', 'warm_bass'],
    harmony: ['grand_piano', 'rhodes', 'organ', 'jazz_guitar'],
    melody: ['jazz_saxophone', 'jazz_trumpet', 'grand_piano'],
    atmosphere: ['ambient_haze', 'warm_pad']
  },
  rock: {
    rhythm: ['rock_drums'],
    bass: ['electric_guitar', 'upright_bass'],
    harmony: ['electric_guitar', 'grand_piano', 'cinematic_brass'],
    melody: ['electric_guitar', 'cinematic_brass'],
    atmosphere: ['ambient_pad']
  },
  ambient: {
    rhythm: [],
    bass: ['warm_bass'],
    harmony: ['glass_pad', 'ambient_pad', 'warm_pad'],
    melody: ['bansuri', 'cinematic_strings', 'bell_lead'],
    atmosphere: ['evolving_pad', 'space_drone', 'ocean_waves', 'wind_texture', 'ambient_haze', 'male_choir', 'female_choir']
  },
  world: {
    rhythm: ['dholak', 'tabla', 'cinematic_drums', 'jazz_drums'],
    bass: ['upright_bass', 'harmonium'],
    harmony: ['acoustic_guitar', 'velvet_strings', 'chamber_strings', 'organ'],
    melody: ['bansuri', 'jazz_saxophone', 'indian_violin', 'chamber_strings'],
    atmosphere: ['ocean_waves', 'wind_texture', 'ambient_pad']
  }
};

export function detectInstrumentsFromPrompt(prompt: string): InstrumentEntry[] {
  const lowered = prompt.toLowerCase();
  const detected: InstrumentEntry[] = [];
  const detectedIds = new Set<string>();
  const wantsAcoustic = /\bacoustic guitar\b/.test(lowered) || /\bfingerpick(?:ed)? guitar\b/.test(lowered);

  for (const instrument of INSTRUMENT_LIBRARY) {
    if (wantsAcoustic && (instrument.id === 'electric_guitar' || instrument.id === 'jazz_guitar')) {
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

function getInstrumentsForRole(
  role: TrackRole,
  genre: MusicStyle,
  seed: string,
  count: number = 2
): InstrumentEntry[] {
  const preferences = GENRE_ROLE_PREFERENCES[genre][role] ?? [];
  const candidates: InstrumentEntry[] = [];

  for (const prefId of preferences) {
    const instrument = INSTRUMENTS_BY_ID.get(prefId);
    if (instrument) {
      candidates.push(instrument);
    }
  }

  if (candidates.length === 0) {
    for (const instrument of INSTRUMENT_LIBRARY) {
      if (instrument.roles.includes(role) && instrument.genres.includes(genre)) {
        candidates.push(instrument);
      }
    }
  }

  const shuffled = candidates.sort((a, b) => {
    const aHash = hashString(`${seed}:${a.id}`);
    const bHash = hashString(`${seed}:${b.id}`);
    return aHash - bHash;
  });

  return shuffled.slice(0, Math.min(count, shuffled.length));
}

function selectInstrumentsForSection(
  section: ArrangementSection,
  genre: MusicStyle,
  seed: string,
  forcedInstruments: InstrumentEntry[],
  existingTrackTypes: Set<TrackType>
): PlannedInstrument[] {
  const planned: PlannedInstrument[] = [];
  const usedTrackTypes = new Set<TrackType>(existingTrackTypes);

  const needsRhythm = section === 'verse' || section === 'chorus';
  const needsMelody = section === 'chorus' || (section === 'bridge' && genre !== 'lofi');
  const needsAtmosphere = section === 'intro' || section === 'outro' || section === 'bridge';

  for (const forced of forcedInstruments) {
    planned.push({
      instrument: forced,
      role: forced.roles[0] ?? 'harmony',
      section,
      trackType: forced.trackType,
      instrumentId: forced.instrumentId
    });
    usedTrackTypes.add(forced.trackType);
  }

  if (needsRhythm && !usedTrackTypes.has('drums') && !usedTrackTypes.has('percussion')) {
    const rhythmInstruments = getInstrumentsForRole('rhythm', genre, `${seed}:${section}:rhythm`);
    const selected = rhythmInstruments[0];
    if (selected) {
      planned.push({
        instrument: selected,
        role: 'rhythm',
        section,
        trackType: selected.trackType,
        instrumentId: selected.instrumentId
      });
      usedTrackTypes.add(selected.trackType);
    }
  }

  if (!usedTrackTypes.has('bass')) {
    const bassInstruments = getInstrumentsForRole('bass', genre, `${seed}:${section}:bass`, 1);
    const selected = bassInstruments[0];
    if (selected) {
      planned.push({
        instrument: selected,
        role: 'bass',
        section,
        trackType: selected.trackType,
        instrumentId: selected.instrumentId
      });
      usedTrackTypes.add(selected.trackType);
    }
  }

  const harmonyCount = section === 'chorus' ? 2 : section === 'bridge' ? 1 : 1;
  if (!usedTrackTypes.has('piano') && !usedTrackTypes.has('pads') && !usedTrackTypes.has('guitar') && !usedTrackTypes.has('strings')) {
    const harmonyInstruments = getInstrumentsForRole('harmony', genre, `${seed}:${section}:harmony`, harmonyCount);
    for (const selected of harmonyInstruments) {
      if (!usedTrackTypes.has(selected.trackType)) {
        planned.push({
          instrument: selected,
          role: 'harmony',
          section,
          trackType: selected.trackType,
          instrumentId: selected.instrumentId
        });
        usedTrackTypes.add(selected.trackType);
        break;
      }
    }
  }

  if (needsMelody && !usedTrackTypes.has('lead') && !usedTrackTypes.has('synth')) {
    const melodyInstruments = getInstrumentsForRole('melody', genre, `${seed}:${section}:melody`, 1);
    const selected = melodyInstruments[0];
    if (selected) {
      planned.push({
        instrument: selected,
        role: 'melody',
        section,
        trackType: selected.trackType,
        instrumentId: selected.instrumentId
      });
      usedTrackTypes.add(selected.trackType);
    }
  }

  if (needsAtmosphere && !usedTrackTypes.has('ambient') && !usedTrackTypes.has('pads') && !usedTrackTypes.has('fx')) {
    const atmosphereInstruments = getInstrumentsForRole('atmosphere', genre, `${seed}:${section}:atmosphere`, 1);
    const selected = atmosphereInstruments[0];
    if (selected) {
      planned.push({
        instrument: selected,
        role: 'atmosphere',
        section,
        trackType: selected.trackType,
        instrumentId: selected.instrumentId
      });
      usedTrackTypes.add(selected.trackType);
    }
  }

  return planned;
}

export function createInstrumentPlan(
  genre: MusicStyle,
  prompt: string,
  sections: ArrangementSection[],
  existingTrackTypes: Set<TrackType> = new Set(),
  seed: string = `${genre}:${Date.now()}:${Math.random().toString(36).slice(2)}`
): InstrumentPlanResult {
  const forcedInstruments = detectInstrumentsFromPrompt(prompt);
  const allPlanned: PlannedInstrument[] = [];

  for (const section of sections) {
    const sectionInstruments = selectInstrumentsForSection(
      section,
      genre,
      `${seed}:${section}`,
      forcedInstruments,
      new Set(allPlanned.map((p) => p.trackType))
    );
    allPlanned.push(...sectionInstruments);
  }

  const uniqueInstruments = Array.from(
    new Map(allPlanned.map((p) => [p.instrument.id, p.instrument])).values()
  );

  console.log('[InstrumentPlanner]');
  console.log(`  genre: ${genre}`);
  console.log(`  prompt: "${prompt}"`);
  console.log(`  seed: ${seed}`);
  console.log('  selected:');
  for (const inst of uniqueInstruments) {
    console.log(`    - ${inst.name} (${inst.id}) [${inst.roles.join(', ')}]`);
  }
  console.log(`  total tracks: ${uniqueInstruments.length}`);

  return {
    genre,
    prompt,
    plannedInstruments: allPlanned,
    forcedInstruments,
    sections,
    totalTracks: uniqueInstruments.length
  };
}

export function getInstrumentsByGenre(genre: MusicStyle): InstrumentEntry[] {
  return INSTRUMENT_LIBRARY.filter((inst) => inst.genres.includes(genre));
}

export function getInstrumentsByRole(role: TrackRole): InstrumentEntry[] {
  return INSTRUMENT_LIBRARY.filter((inst) => inst.roles.includes(role));
}

export function getInstrumentsByCategory(category: InstrumentCategory): InstrumentEntry[] {
  return INSTRUMENT_LIBRARY.filter((inst) => inst.category === category);
}

export function getAllInstruments(): InstrumentEntry[] {
  return [...INSTRUMENT_LIBRARY];
}

export function getInstrumentById(id: string): InstrumentEntry | undefined {
  return INSTRUMENTS_BY_ID.get(id);
}

export function formatInstrumentPlanDebug(result: InstrumentPlanResult): string {
  const lines: string[] = [];
  lines.push('[InstrumentPlanner]');
  lines.push(`  genre: ${result.genre}`);
  lines.push(`  prompt: "${result.prompt}"`);
  lines.push('  selected:');
  for (const inst of result.plannedInstruments) {
    lines.push(`    - ${inst.instrument.name} (${inst.instrument.id}) [${inst.role}]`);
  }
  if (result.forcedInstruments.length > 0) {
    lines.push('  forced by prompt:');
    for (const inst of result.forcedInstruments) {
      lines.push(`    - ${inst.name} (${inst.id})`);
    }
  }
  lines.push(`  total tracks: ${result.totalTracks}`);
  return lines.join('\n');
}

export function logInstrumentSelection(genre: MusicStyle, prompt: string, selectedInstruments: InstrumentEntry[]): void {
  console.log('[InstrumentPlanner]');
  console.log(`  genre: ${genre}`);
  console.log('  selected:');
  for (const inst of selectedInstruments) {
    console.log(`    - ${inst.name} (${inst.id}) [${inst.roles.join(', ')}]`);
  }
}
