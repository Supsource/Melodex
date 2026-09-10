import {
  GM_LIBRARY_INSTRUMENTS,
  type GmInstrumentFamily
} from '../../common/instruments';

export const INSTRUMENT_CATEGORIES = [
  'piano',
  'bass',
  'guitar',
  'synth',
  'pads',
  'strings',
  'brass',
  'leads',
  'plucks',
  'ambient',
  'fx',
  'drums',
  'percussion'
] as const;

export type InstrumentCategory = typeof INSTRUMENT_CATEGORIES[number];
export type InstrumentType = 'soundfont';

export interface InstrumentDefinition {
  id: string;
  name: string;
  type: InstrumentType;
  category: InstrumentCategory;
  programNumber: number;
  isPercussion?: boolean;
}

const LEGACY_INSTRUMENT_IDS = [
  'acoustic_grand_piano',
  'electric_bass_finger',
  'pad_2_warm',
  'string_ensemble_1',
  'acoustic_guitar_nylon',
  'electric_guitar_clean',
  'choir_aahs',
  'fx_4_atmosphere',
  'synth_drum',
  'fallback_drums',
  'fallback_bass',
  'fallback_piano',
  'fallback_pad',
  'fallback_lead',
  'fallback_percussion',
  'fallback_strings',
  'fallback_guitar',
  'fallback_ambient',
  'fallback_vocals',
  'fallback_fx',
  'fallback_generic',
  'fx_pad',
  'fx_riser',
  'vinylKit',
  'dustyDrums',
  'lofiBreakbeat',
  'lofiSubBass',
  'warmTapeBass',
  'rhodes',
  'detunedPiano',
  'feltPiano',
  'warmPad',
  'analogPad',
  'tapePad',
  'jazzGuitar',
  'lofiBell',
  'softLead',
  'vinylNoise',
  'tapeHiss',
  'rainAmbience',
  'tabla',
  'dholak',
  'mridangam',
  'ghatam',
  'kanjira',
  'bollywoodStrings',
  'indianViolin',
  'sarangi',
  'tanpura',
  'bansuriFlute',
  'shehnai',
  'sitar',
  'santoor',
  'acousticBollywoodGuitar',
  'harmonium',
  'cinematicDrums',
  'epicTaikos',
  'hybridDrums',
  'lowStrings',
  'highStrings',
  'stringEnsemble',
  'stringStaccato',
  'cinematicBrass',
  'hornEnsemble',
  'maleChoir',
  'femaleChoir',
  'darkPad',
  'atmosPad',
  'evolvingPad',
  'impactBoom',
  'riser',
  'reverseHit',
  'trapKit',
  'boomBapKit',
  '808Drums',
  '808Bass',
  'distortedSub',
  'slideBass',
  'trapLead',
  'bellLead',
  'squareLead',
  'hiphopKeys',
  'darkTrapPad',
  'vintagePad',
  'edmKick',
  'houseKit',
  'bigRoomKit',
  'futureBass',
  'sawBass',
  'reeseBass',
  'supersawLead',
  'pluckyLead',
  'festivalLead',
  'sidechainPad',
  'airyPad',
  'jazzBrushKit',
  'swingKit',
  'uprightBass',
  'grandPiano',
  'jazzPiano',
  'hollowBodyGuitar',
  'saxophone',
  'trumpet',
  'trombone',
  'organ',
  'rockKit',
  'arenaDrums',
  'rockBass',
  'distortedGuitar',
  'leadElectricGuitar',
  'rhythmElectricGuitar',
  'rockOrgan',
  'synthLead',
  'ambientPad',
  'spacePad',
  'shimmerPad',
  'granularPad',
  'windTexture',
  'oceanWaves',
  'spaceDrone',
  'atmosDrone',
  'djembe',
  'udu',
  'cajon',
  'koto',
  'erhu',
  'oud',
  'balalaika',
  'panFlute',
  'synth_poly',
  'ambient_space',
  'fx_noise'
] as const;

export type LegacyInstrumentId = typeof LEGACY_INSTRUMENT_IDS[number];

const INSTRUMENT_GROUPS = [
  {
    category: 'piano',
    prefix: 'piano',
    programBase: 0,
    names: ['grand', 'felt', 'lofi', 'upright', 'bright', 'mellow', 'neo', 'cinematic'] as const
  },
  {
    category: 'bass',
    prefix: 'bass',
    programBase: 32,
    names: ['finger', 'pick', 'sub', 'analog', 'acid', 'deep', 'round', 'slide'] as const
  },
  {
    category: 'guitar',
    prefix: 'guitar',
    programBase: 24,
    names: ['clean', 'acoustic', 'jazz', 'muted', 'chorus', 'dream', 'nylon', 'electric'] as const
  },
  {
    category: 'synth',
    prefix: 'synth',
    programBase: 80,
    names: ['analog', 'retro', 'digital', 'hybrid', 'mono', 'poly', 'vintage', 'metallic'] as const
  },
  {
    category: 'pads',
    prefix: 'pad',
    programBase: 88,
    names: ['analog', 'dream', 'warm', 'choir', 'shimmer', 'glass', 'motion', 'cloud'] as const
  },
  {
    category: 'strings',
    prefix: 'strings',
    programBase: 48,
    names: ['ensemble', 'chamber', 'cinematic', 'legato', 'staccato', 'velvet', 'swarm', 'lyric'] as const
  },
  {
    category: 'brass',
    prefix: 'brass',
    programBase: 56,
    names: ['section', 'horns', 'trumpet', 'trombone', 'epic', 'warm', 'punch', 'muted'] as const
  },
  {
    category: 'leads',
    prefix: 'lead',
    programBase: 80,
    names: ['saw', 'square', 'analog', 'fusion', 'bell', 'glass', 'mono', 'wide'] as const
  },
  {
    category: 'plucks',
    prefix: 'pluck',
    programBase: 8,
    names: ['soft', 'bright', 'harp', 'marimba', 'digital', 'analog', 'wood', 'crystal'] as const
  },
  {
    category: 'ambient',
    prefix: 'ambient',
    programBase: 88,
    names: ['air', 'texture', 'drone', 'mist', 'space', 'haze', 'bloom', 'echo'] as const
  },
  {
    category: 'fx',
    prefix: 'fx',
    programBase: 96,
    names: ['riser', 'impact', 'sweep', 'noise', 'spark', 'fall', 'reverse', 'glitch'] as const
  },
  {
    category: 'drums',
    prefix: 'drum',
    programBase: 0,
    isPercussion: true,
    names: ['lofi', 'trap', 'acoustic', 'boom', 'break', 'room', 'house', 'vintage'] as const
  },
  {
    category: 'percussion',
    prefix: 'percussion',
    programBase: 0,
    isPercussion: true,
    names: ['shaker', 'tambourine', 'hand', 'claves', 'bongo', 'conga', 'tabla', 'wood'] as const
  }
] as const;

type InstrumentGroup = typeof INSTRUMENT_GROUPS[number];
type GroupIds<Group extends InstrumentGroup> = `${Group['prefix']}_${Group['names'][number]}`;

export type RegistryInstrumentId = GroupIds<InstrumentGroup>;
export type GmLibraryInstrumentId = `gm-${string}`;
export type InstrumentId = RegistryInstrumentId | LegacyInstrumentId | GmLibraryInstrumentId;

function titleCase(value: string): string {
  return value
    .split(/[_-]/g)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function createDefinition(
  group: InstrumentGroup,
  name: InstrumentGroup['names'][number],
  index: number
): InstrumentDefinition {
  const id = `${group.prefix}_${name}`;
  const isPercussion = 'isPercussion' in group && group.isPercussion === true;

  return {
    id,
    name: `${titleCase(name)} ${titleCase(group.prefix)}`,
    type: 'soundfont',
    category: group.category,
    programNumber: isPercussion ? 0 : Math.min(127, group.programBase + index),
    ...(isPercussion ? { isPercussion: true } : {})
  };
}

const instrumentDefinitions = INSTRUMENT_GROUPS.flatMap((group) =>
  group.names.map((name, index) => createDefinition(group, name, index))
);

const generatedInstrumentRegistry: Record<string, InstrumentDefinition> = Object.fromEntries(
  instrumentDefinitions.map((definition) => [definition.id, definition])
);

function gmFamilyToPlaybackCategory(family: GmInstrumentFamily): InstrumentCategory {
  switch (family) {
    case 'Piano':
    case 'Organ':
      return 'piano';
    case 'Chromatic Percussion':
      return 'plucks';
    case 'Guitar':
      return 'guitar';
    case 'Bass':
      return 'bass';
    case 'Strings':
    case 'Ensemble':
      return 'strings';
    case 'Brass':
      return 'brass';
    case 'Reed':
    case 'Pipe':
    case 'Synth Lead':
    case 'Ethnic':
      return 'leads';
    case 'Synth Pad':
      return 'pads';
    case 'Synth Effects':
    case 'Sound Effects':
      return 'fx';
    case 'Percussive':
      return 'percussion';
    default:
      return 'synth';
  }
}

const gmLibraryDefinitions: InstrumentDefinition[] = GM_LIBRARY_INSTRUMENTS.map((entry) => ({
  id: entry.id,
  name: entry.name,
  type: 'soundfont',
  category: gmFamilyToPlaybackCategory(entry.family),
  programNumber: entry.gmProgram
}));

const LEGACY_INSTRUMENT_DEFINITIONS: Partial<Record<LegacyInstrumentId, InstrumentDefinition>> = {
  rhodes: { id: 'rhodes', name: 'Rhodes', type: 'soundfont', category: 'piano', programNumber: 4 },
  vinylKit: { id: 'vinylKit', name: 'Vinyl Kit', type: 'soundfont', category: 'drums', programNumber: 0, isPercussion: true },
  dustyDrums: { id: 'dustyDrums', name: 'Dusty Drums', type: 'soundfont', category: 'drums', programNumber: 0, isPercussion: true },
  lofiBreakbeat: { id: 'lofiBreakbeat', name: 'Lo-Fi Breakbeat', type: 'soundfont', category: 'drums', programNumber: 0, isPercussion: true },
  warmPad: { id: 'warmPad', name: 'Warm Pad', type: 'soundfont', category: 'pads', programNumber: 89 },
  analogPad: { id: 'analogPad', name: 'Analog Pad', type: 'soundfont', category: 'pads', programNumber: 88 },
  tapePad: { id: 'tapePad', name: 'Tape Pad', type: 'soundfont', category: 'pads', programNumber: 89 },
  fx_pad: { id: 'fx_pad', name: 'FX Pad', type: 'soundfont', category: 'pads', programNumber: 89 },
  fx_riser: { id: 'fx_riser', name: 'FX Riser', type: 'soundfont', category: 'pads', programNumber: 89 },
  fallback_fx: { id: 'fallback_fx', name: 'FX Pad', type: 'soundfont', category: 'pads', programNumber: 89 },
  fallback_pad: { id: 'fallback_pad', name: 'Pad', type: 'soundfont', category: 'pads', programNumber: 88 },
  vinylNoise: { id: 'vinylNoise', name: 'Vinyl Noise', type: 'soundfont', category: 'ambient', programNumber: 97 },
  tapeHiss: { id: 'tapeHiss', name: 'Tape Hiss', type: 'soundfont', category: 'ambient', programNumber: 97 },
  rainAmbience: { id: 'rainAmbience', name: 'Rain Ambience', type: 'soundfont', category: 'ambient', programNumber: 97 },
  jazzGuitar: { id: 'jazzGuitar', name: 'Jazz Guitar', type: 'soundfont', category: 'guitar', programNumber: 26 },
  lofiBell: { id: 'lofiBell', name: 'Lo-Fi Bell', type: 'soundfont', category: 'leads', programNumber: 98 },
  softLead: { id: 'softLead', name: 'Soft Lead', type: 'soundfont', category: 'leads', programNumber: 80 },
  detunedPiano: { id: 'detunedPiano', name: 'Detuned Piano', type: 'soundfont', category: 'piano', programNumber: 1 },
  feltPiano: { id: 'feltPiano', name: 'Felt Piano', type: 'soundfont', category: 'piano', programNumber: 0 },
  grandPiano: { id: 'grandPiano', name: 'Grand Piano', type: 'soundfont', category: 'piano', programNumber: 0 },
  jazzPiano: { id: 'jazzPiano', name: 'Jazz Piano', type: 'soundfont', category: 'piano', programNumber: 2 },
  harmonium: { id: 'harmonium', name: 'Harmonium', type: 'soundfont', category: 'piano', programNumber: 19 },
  organ: { id: 'organ', name: 'Organ', type: 'soundfont', category: 'piano', programNumber: 16 },
  rockOrgan: { id: 'rockOrgan', name: 'Rock Organ', type: 'soundfont', category: 'piano', programNumber: 17 },
  hiphopKeys: { id: 'hiphopKeys', name: 'Hip Hop Keys', type: 'soundfont', category: 'piano', programNumber: 5 },
  uprightBass: { id: 'uprightBass', name: 'Upright Bass', type: 'soundfont', category: 'bass', programNumber: 32 },
  lofiSubBass: { id: 'lofiSubBass', name: 'Lo-Fi Sub Bass', type: 'soundfont', category: 'bass', programNumber: 38 },
  warmTapeBass: { id: 'warmTapeBass', name: 'Warm Tape Bass', type: 'soundfont', category: 'bass', programNumber: 33 },
  '808Bass': { id: '808Bass', name: '808 Bass', type: 'soundfont', category: 'bass', programNumber: 38 },
  distortedSub: { id: 'distortedSub', name: 'Distorted Sub', type: 'soundfont', category: 'bass', programNumber: 39 },
  slideBass: { id: 'slideBass', name: 'Slide Bass', type: 'soundfont', category: 'bass', programNumber: 38 },
  futureBass: { id: 'futureBass', name: 'Future Bass', type: 'soundfont', category: 'bass', programNumber: 39 },
  sawBass: { id: 'sawBass', name: 'Saw Bass', type: 'soundfont', category: 'bass', programNumber: 38 },
  reeseBass: { id: 'reeseBass', name: 'Reese Bass', type: 'soundfont', category: 'bass', programNumber: 39 },
  tabla: { id: 'tabla', name: 'Tabla', type: 'soundfont', category: 'percussion', programNumber: 0, isPercussion: true },
  dholak: { id: 'dholak', name: 'Dholak', type: 'soundfont', category: 'percussion', programNumber: 0, isPercussion: true },
  mridangam: { id: 'mridangam', name: 'Mrídangam', type: 'soundfont', category: 'percussion', programNumber: 0, isPercussion: true },
  ghatam: { id: 'ghatam', name: 'Ghatam', type: 'soundfont', category: 'percussion', programNumber: 0, isPercussion: true },
  kanjira: { id: 'kanjira', name: 'Kanjira', type: 'soundfont', category: 'percussion', programNumber: 0, isPercussion: true },
  indianViolin: { id: 'indianViolin', name: 'Indian Violin', type: 'soundfont', category: 'strings', programNumber: 40 },
  stringEnsemble: { id: 'stringEnsemble', name: 'String Ensemble', type: 'soundfont', category: 'strings', programNumber: 48 },
  lowStrings: { id: 'lowStrings', name: 'Low Strings', type: 'soundfont', category: 'strings', programNumber: 42 },
  highStrings: { id: 'highStrings', name: 'High Strings', type: 'soundfont', category: 'strings', programNumber: 40 },
  stringStaccato: { id: 'stringStaccato', name: 'String Staccato', type: 'soundfont', category: 'strings', programNumber: 45 },
  bollywoodStrings: { id: 'bollywoodStrings', name: 'Bollywood Strings', type: 'soundfont', category: 'strings', programNumber: 48 },
  cinematicBrass: { id: 'cinematicBrass', name: 'Cinematic Brass', type: 'soundfont', category: 'brass', programNumber: 61 },
  hornEnsemble: { id: 'hornEnsemble', name: 'Horn Ensemble', type: 'soundfont', category: 'brass', programNumber: 60 },
  trumpet: { id: 'trumpet', name: 'Trumpet', type: 'soundfont', category: 'brass', programNumber: 56 },
  trombone: { id: 'trombone', name: 'Trombone', type: 'soundfont', category: 'brass', programNumber: 57 },
  saxophone: { id: 'saxophone', name: 'Saxophone', type: 'soundfont', category: 'leads', programNumber: 64 },
  maleChoir: { id: 'maleChoir', name: 'Male Choir', type: 'soundfont', category: 'pads', programNumber: 91 },
  femaleChoir: { id: 'femaleChoir', name: 'Female Choir', type: 'soundfont', category: 'pads', programNumber: 92 },
  bansuriFlute: { id: 'bansuriFlute', name: 'Bansuri Flute', type: 'soundfont', category: 'leads', programNumber: 73 },
  panFlute: { id: 'panFlute', name: 'Pan Flute', type: 'soundfont', category: 'leads', programNumber: 75 },
  shehnai: { id: 'shehnai', name: 'Shehnai', type: 'soundfont', category: 'leads', programNumber: 111 },
  sitar: { id: 'sitar', name: 'Sitar', type: 'soundfont', category: 'leads', programNumber: 104 },
  santoor: { id: 'santoor', name: 'Santoor', type: 'soundfont', category: 'plucks', programNumber: 9 },
  sarangi: { id: 'sarangi', name: 'Sarangi', type: 'soundfont', category: 'strings', programNumber: 110 },
  acousticBollywoodGuitar: { id: 'acousticBollywoodGuitar', name: 'Bollywood Guitar', type: 'soundfont', category: 'guitar', programNumber: 24 },
  trapLead: { id: 'trapLead', name: 'Trap Lead', type: 'soundfont', category: 'leads', programNumber: 81 },
  bellLead: { id: 'bellLead', name: 'Bell Lead', type: 'soundfont', category: 'leads', programNumber: 98 },
  squareLead: { id: 'squareLead', name: 'Square Lead', type: 'soundfont', category: 'leads', programNumber: 80 },
  supersawLead: { id: 'supersawLead', name: 'Supersaw Lead', type: 'soundfont', category: 'leads', programNumber: 81 },
  pluckyLead: { id: 'pluckyLead', name: 'Plucky Lead', type: 'soundfont', category: 'plucks', programNumber: 10 },
  festivalLead: { id: 'festivalLead', name: 'Festival Lead', type: 'soundfont', category: 'leads', programNumber: 82 },
  ambientPad: { id: 'ambientPad', name: 'Ambient Pad', type: 'soundfont', category: 'pads', programNumber: 88 },
  darkPad: { id: 'darkPad', name: 'Dark Pad', type: 'soundfont', category: 'pads', programNumber: 89 },
  atmosPad: { id: 'atmosPad', name: 'Atmos Pad', type: 'soundfont', category: 'pads', programNumber: 90 },
  evolvingPad: { id: 'evolvingPad', name: 'Evolving Pad', type: 'soundfont', category: 'pads', programNumber: 95 },
  spacePad: { id: 'spacePad', name: 'Space Pad', type: 'soundfont', category: 'pads', programNumber: 92 },
  shimmerPad: { id: 'shimmerPad', name: 'Shimmer Pad', type: 'soundfont', category: 'pads', programNumber: 94 },
  granularPad: { id: 'granularPad', name: 'Granular Pad', type: 'soundfont', category: 'pads', programNumber: 95 },
  sidechainPad: { id: 'sidechainPad', name: 'Sidechain Pad', type: 'soundfont', category: 'pads', programNumber: 89 },
  airyPad: { id: 'airyPad', name: 'Airy Pad', type: 'soundfont', category: 'pads', programNumber: 93 },
  impactBoom: { id: 'impactBoom', name: 'Impact Boom', type: 'soundfont', category: 'fx', programNumber: 116 },
  riser: { id: 'riser', name: 'Riser', type: 'soundfont', category: 'fx', programNumber: 99 },
  reverseHit: { id: 'reverseHit', name: 'Reverse Hit', type: 'soundfont', category: 'fx', programNumber: 103 },
  windTexture: { id: 'windTexture', name: 'Wind Texture', type: 'soundfont', category: 'ambient', programNumber: 97 },
  oceanWaves: { id: 'oceanWaves', name: 'Ocean Waves', type: 'soundfont', category: 'ambient', programNumber: 122 },
  spaceDrone: { id: 'spaceDrone', name: 'Space Drone', type: 'soundfont', category: 'ambient', programNumber: 99 },
  atmosDrone: { id: 'atmosDrone', name: 'Atmos Drone', type: 'soundfont', category: 'ambient', programNumber: 98 },
  tanpura: { id: 'tanpura', name: 'Tanpura Drone', type: 'soundfont', category: 'ambient', programNumber: 97 },
  synth_poly: { id: 'synth_poly', name: 'Poly Synth', type: 'soundfont', category: 'synth', programNumber: 80 },
  ambient_space: { id: 'ambient_space', name: 'Space Ambient', type: 'soundfont', category: 'ambient', programNumber: 99 },
  fx_noise: { id: 'fx_noise', name: 'Noise FX', type: 'soundfont', category: 'fx', programNumber: 99 }
};

export const instrumentRegistry: Record<string, InstrumentDefinition> = {
  ...generatedInstrumentRegistry,
  ...Object.fromEntries(gmLibraryDefinitions.map((definition) => [definition.id, definition])),
  ...Object.fromEntries(
    Object.entries(LEGACY_INSTRUMENT_DEFINITIONS).filter((entry): entry is [string, InstrumentDefinition] => Boolean(entry[1]))
  )
};

const registryIds = new Set(Object.keys(generatedInstrumentRegistry));
const legacyIds = new Set<string>(LEGACY_INSTRUMENT_IDS);
const gmLibraryIds = new Set(gmLibraryDefinitions.map((definition) => definition.id));

export function isInstrumentCategory(value: string): value is InstrumentCategory {
  return (INSTRUMENT_CATEGORIES as readonly string[]).includes(value);
}

export function isRegistryInstrumentId(value: string): value is RegistryInstrumentId {
  return registryIds.has(value);
}

export function isInstrumentId(value: string): value is InstrumentId {
  return registryIds.has(value) || legacyIds.has(value) || gmLibraryIds.has(value);
}

export function getInstrumentDefinition(instrumentId: string): InstrumentDefinition | undefined {
  return instrumentRegistry[instrumentId];
}

export function getInstrumentProgramNumber(instrumentId: string): number | undefined {
  return instrumentRegistry[instrumentId]?.programNumber;
}

export function getInstrumentsByCategory(category: string): InstrumentDefinition[] {
  if (!isInstrumentCategory(category)) {
    return [];
  }

  return instrumentDefinitions
    .filter((definition) => definition.category === category)
    .sort((left, right) => left.name.localeCompare(right.name));
}
