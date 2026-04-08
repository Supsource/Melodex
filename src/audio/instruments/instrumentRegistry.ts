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
  'panFlute'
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
export type InstrumentId = RegistryInstrumentId | LegacyInstrumentId;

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

export const instrumentRegistry: Record<string, InstrumentDefinition> = Object.fromEntries(
  instrumentDefinitions.map((definition) => [definition.id, definition])
);

const registryIds = new Set(Object.keys(instrumentRegistry));
const legacyIds = new Set<string>(LEGACY_INSTRUMENT_IDS);

export function isInstrumentCategory(value: string): value is InstrumentCategory {
  return (INSTRUMENT_CATEGORIES as readonly string[]).includes(value);
}

export function isRegistryInstrumentId(value: string): value is RegistryInstrumentId {
  return registryIds.has(value);
}

export function isInstrumentId(value: string): value is InstrumentId {
  return registryIds.has(value) || legacyIds.has(value);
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
