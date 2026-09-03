import { defaultInstrumentForTrackType } from '../../common/audio';
import { GM_LIBRARY_INSTRUMENTS, type GmInstrumentFamily } from '../../common/instruments';
import type { TrackType } from '../../common/types';
import { INSTRUMENT_ID_ALIASES, normalizeInstrumentQuery } from './instrumentAliases';
import {
  getInstrumentDefinition,
  type InstrumentDefinition,
  type InstrumentId
} from './instrumentRegistry';

export const SPECIALIZED_LIBRARY_IDS = [
  'rhodes',
  '808Bass',
  'sitar',
  'tabla',
  'dholak',
  'tanpura',
  'harmonium',
  'lofiSubBass',
  'futureBass',
  'sawBass',
  'trapLead',
  'supersawLead',
  'sidechainPad',
  'ambientPad',
  'darkPad',
  'atmosPad',
  'bellLead',
  'pluckyLead',
  'bansuriFlute',
  'shehnai',
  'santoor',
  'sarangi',
  'mridangam',
  'ghatam',
  'kanjira'
] as const;

export type LibraryBrowserCategory =
  | 'Piano'
  | 'Chromatic Percussion'
  | 'Organ'
  | 'Guitar'
  | 'Bass'
  | 'Strings'
  | 'Ensemble'
  | 'Brass'
  | 'Woodwinds'
  | 'Synth Lead'
  | 'Synth Pad'
  | 'Synth Effects'
  | 'Ethnic'
  | 'Drums'
  | 'Percussion'
  | 'Electronic'
  | 'Indian'
  | 'Melodex';

export const LIBRARY_CATEGORY_ORDER: readonly LibraryBrowserCategory[] = [
  'Piano',
  'Chromatic Percussion',
  'Organ',
  'Guitar',
  'Bass',
  'Strings',
  'Ensemble',
  'Brass',
  'Woodwinds',
  'Synth Lead',
  'Synth Pad',
  'Synth Effects',
  'Ethnic',
  'Drums',
  'Percussion',
  'Electronic',
  'Indian',
  'Melodex'
];

export interface LibraryCatalogEntry {
  definition: InstrumentDefinition;
  category: LibraryBrowserCategory;
  label?: string;
}

const INDIAN_SPECIALIZED = new Set([
  'sitar',
  'tabla',
  'dholak',
  'tanpura',
  'harmonium',
  'bansuriFlute',
  'shehnai',
  'santoor',
  'sarangi',
  'mridangam',
  'ghatam',
  'kanjira'
]);

const ELECTRONIC_SPECIALIZED = new Set([
  'rhodes',
  '808Bass',
  'lofiSubBass',
  'futureBass',
  'sawBass',
  'trapLead',
  'supersawLead',
  'sidechainPad',
  'ambientPad',
  'darkPad',
  'atmosPad',
  'bellLead',
  'pluckyLead'
]);

function gmFamilyToLibraryCategory(family: GmInstrumentFamily): LibraryBrowserCategory {
  switch (family) {
    case 'Reed':
    case 'Pipe':
      return 'Woodwinds';
    case 'Percussive':
      return 'Percussion';
    case 'Sound Effects':
      return 'Synth Effects';
    default:
      return family as LibraryBrowserCategory;
  }
}

function specializedLibraryCategory(id: string): LibraryBrowserCategory {
  if (INDIAN_SPECIALIZED.has(id)) {
    return 'Indian';
  }
  if (ELECTRONIC_SPECIALIZED.has(id)) {
    return 'Electronic';
  }
  return 'Melodex';
}

export const STARTER_LIBRARY_INSTRUMENTS: readonly {
  label: string;
  instrumentId: InstrumentId;
  category: LibraryBrowserCategory;
  type: TrackType;
}[] = [
  { label: 'Drum Kit', instrumentId: defaultInstrumentForTrackType('drums'), category: 'Drums', type: 'drums' },
  { label: 'Bass Synth', instrumentId: defaultInstrumentForTrackType('bass'), category: 'Bass', type: 'bass' },
  { label: 'Piano', instrumentId: defaultInstrumentForTrackType('piano'), category: 'Piano', type: 'piano' },
  { label: 'Pads', instrumentId: defaultInstrumentForTrackType('pads'), category: 'Synth Pad', type: 'pads' },
  { label: 'Lead Synth', instrumentId: defaultInstrumentForTrackType('lead'), category: 'Synth Lead', type: 'lead' },
  { label: 'Guitar', instrumentId: defaultInstrumentForTrackType('guitar'), category: 'Guitar', type: 'guitar' },
  { label: 'Strings', instrumentId: defaultInstrumentForTrackType('strings'), category: 'Strings', type: 'strings' },
  { label: 'Ambient', instrumentId: defaultInstrumentForTrackType('ambient'), category: 'Synth Pad', type: 'ambient' }
];

const gmCatalog: LibraryCatalogEntry[] = GM_LIBRARY_INSTRUMENTS.map((entry) => {
  const definition = getInstrumentDefinition(entry.id);
  if (!definition) {
    throw new Error(`Missing GM library definition for ${entry.id}`);
  }
  return {
    definition,
    category: gmFamilyToLibraryCategory(entry.family)
  };
});

const specializedCatalog: LibraryCatalogEntry[] = SPECIALIZED_LIBRARY_IDS.flatMap((id) => {
  const definition = getInstrumentDefinition(id);
  if (!definition) {
    return [];
  }
  return [{ definition, category: specializedLibraryCategory(id) }];
});

const starterCatalog: LibraryCatalogEntry[] = STARTER_LIBRARY_INSTRUMENTS.flatMap((starter) => {
  const definition = getInstrumentDefinition(starter.instrumentId);
  if (!definition) {
    return [];
  }
  return [{ definition, category: starter.category, label: starter.label }];
});

const libraryCatalog: LibraryCatalogEntry[] = (() => {
  const byId = new Map<string, LibraryCatalogEntry>();
  for (const entry of [...gmCatalog, ...specializedCatalog, ...starterCatalog]) {
    byId.set(entry.definition.id, entry);
  }
  return [...byId.values()];
})();

const aliasTermsById = new Map<string, string[]>();
for (const [alias, instrumentId] of Object.entries(INSTRUMENT_ID_ALIASES)) {
  const list = aliasTermsById.get(instrumentId) ?? [];
  list.push(alias);
  aliasTermsById.set(instrumentId, list);
}

export function getLibraryCatalog(): LibraryCatalogEntry[] {
  return libraryCatalog;
}

export function libraryCategoryToTrackType(category: LibraryBrowserCategory): TrackType {
  switch (category) {
    case 'Piano':
    case 'Organ':
    case 'Chromatic Percussion':
      return 'piano';
    case 'Guitar':
      return 'guitar';
    case 'Bass':
      return 'bass';
    case 'Strings':
    case 'Ensemble':
      return 'strings';
    case 'Brass':
    case 'Woodwinds':
    case 'Synth Lead':
      return 'lead';
    case 'Synth Pad':
      return 'pads';
    case 'Synth Effects':
      return 'fx';
    case 'Ethnic':
    case 'Melodex':
      return 'other';
    case 'Drums':
      return 'drums';
    case 'Percussion':
      return 'percussion';
    case 'Electronic':
      return 'synth';
    case 'Indian':
      return 'sitar';
    default:
      return 'other';
  }
}

export function catalogEntryLabel(entry: LibraryCatalogEntry): string {
  return entry.label ?? entry.definition.name;
}

export function catalogEntryToTrackType(entry: LibraryCatalogEntry): TrackType {
  const starter = STARTER_LIBRARY_INSTRUMENTS.find((item) => item.instrumentId === entry.definition.id);
  if (starter) {
    return starter.type;
  }
  const { category, definition } = entry;
  if (definition.category === 'drums') {
    return 'drums';
  }
  if (INDIAN_SPECIALIZED.has(definition.id) && definition.id === 'sitar') {
    return 'sitar';
  }
  if (definition.id === 'tabla' || definition.id === 'dholak' || definition.id === 'mridangam') {
    return 'percussion';
  }
  if (definition.id === 'rhodes') {
    return 'electric_piano';
  }
  if (definition.id === '808Bass' || definition.id === 'lofiSubBass') {
    return 'synth_bass';
  }
  return libraryCategoryToTrackType(category);
}

export function searchLibraryCatalog(query: string): LibraryCatalogEntry[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return libraryCatalog;
  }

  const needle = normalizeInstrumentQuery(trimmed);
  const rawLower = trimmed.toLowerCase();

  return libraryCatalog.filter((entry) => {
    const { definition, category } = entry;
    if (normalizeInstrumentQuery(catalogEntryLabel(entry)).includes(needle)) {
      return true;
    }
    if (normalizeInstrumentQuery(definition.name).includes(needle)) {
      return true;
    }
    if (normalizeInstrumentQuery(definition.id).includes(needle)) {
      return true;
    }
    if (category.toLowerCase().includes(rawLower)) {
      return true;
    }
    const aliases = aliasTermsById.get(definition.id) ?? [];
    return aliases.some((alias) => alias.includes(needle) || needle.includes(alias));
  });
}

export function getLibraryCatalogByCategory(
  entries: LibraryCatalogEntry[] = libraryCatalog
): Array<{ category: LibraryBrowserCategory; items: LibraryCatalogEntry[] }> {
  return LIBRARY_CATEGORY_ORDER.map((category) => ({
    category,
    items: entries
      .filter((entry) => entry.category === category)
      .sort((left, right) => Number(Boolean(right.label)) - Number(Boolean(left.label)))
  })).filter((group) => group.items.length > 0);
}
