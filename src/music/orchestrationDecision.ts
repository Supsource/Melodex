/**
 * Single orchestration decision for a MusicPlan.
 * PFM ProductionPlan tracks and rule-path explicitOrchestration both adapt this object.
 */

import {
  getInstrumentDefinition,
  instrumentRegistry,
  isInstrumentId,
  type InstrumentCategory,
  type InstrumentDefinition,
} from '../audio/instruments/instrumentRegistry';
import { instrumentIdFromName } from '../common/audio';
import type { MusicStyle, TrackType } from '../common/types';
import { humanizeLabel } from '../musicEngine/trackReference';
import { INSTRUMENT_LIBRARY, type InstrumentProfile } from './instrumentSelector';

export type OrchestrationRole =
  | 'drums'
  | 'bass'
  | 'harmonicFoundation'
  | 'harmonicSupport'
  | 'lead'
  | 'counterMelody'
  | 'padTexture'
  | 'transitionalFx'
  | 'earCandy';

export type OrchestrationSection =
  | 'intro'
  | 'verse'
  | 'chorus'
  | 'bridge'
  | 'outro'
  | 'build'
  | 'break';

export interface OrchestrationTrack {
  role: OrchestrationRole;
  trackType: TrackType;
  instrumentId: string;
  name: string;
  activeIn: OrchestrationSection[];
  density?: number;
}

export interface OrchestrationDecision {
  seed: string;
  genre: MusicStyle;
  mood: string;
  tracks: OrchestrationTrack[];
}

export interface OrchestrationInputTrack {
  type: string;
  instrumentHint?: string;
  density?: number;
  pattern?: string;
  style?: string;
  voicing?: string;
  presence?: string;
  target?: string;
  sync?: string;
  activeIn?: string[];
}

export interface OrchestrationInput {
  genre: string;
  mood: string;
  tempo?: number;
  key?: string;
  prompt?: string;
  structure: ReadonlyArray<{ section: string; bars: number; behavior?: string }>;
  tracks: ReadonlyArray<OrchestrationInputTrack>;
}

const SECTIONS: readonly OrchestrationSection[] = [
  'intro',
  'verse',
  'chorus',
  'bridge',
  'outro',
  'build',
  'break',
];

const BASS_TYPES = new Set(['bass', 'sub_bass', 'synth_bass']);
const DRUM_TYPES = new Set(['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion']);
const TEXTURE_FAMILY_TRACK_TYPES = new Set(['pads', 'ambient', 'ambient_pad', 'synth']);
const SUPPORT_TRACK_TYPES = new Set(['guitar', 'acoustic_guitar', 'electric_guitar', 'strings']);

export function isTextureFamilyTrackType(type: string): boolean {
  return TEXTURE_FAMILY_TRACK_TYPES.has(type.toLowerCase());
}

export function isPadFamilyInstrument(instrumentId: string, name?: string): boolean {
  const blob = `${instrumentId} ${name ?? ''}`.toLowerCase();
  return /pad/.test(blob) || /texture/.test(blob) || /atmos/.test(blob);
}

export function isTextureFamilyTrack(track: {
  role?: string;
  trackType?: string;
  instrumentId?: string;
  name?: string;
}): boolean {
  if (track.role === 'padTexture') return true;
  if (track.trackType && isTextureFamilyTrackType(track.trackType)) return true;
  if (track.instrumentId && isPadFamilyInstrument(track.instrumentId, track.name)) return true;
  return false;
}

const HINT_ALIASES: Record<string, string> = {
  warmtapebass: 'warmTapeBass',
  softbass: 'warmTapeBass',
  lofisub: 'lofiSubBass',
  lofisubbass: 'lofiSubBass',
  feltpiano: 'feltPiano',
  tapepad: 'tapePad',
  warmpad: 'warmPad',
  analogpad: 'analogPad',
  guitarjazz: 'guitar_jazz',
  jazzguitar: 'jazzGuitar',
  mutedguitar: 'guitar_muted',
  lofiguitar: 'guitar_muted',
  neopiano: 'piano_neo',
  dustykit: 'dustyDrums',
  dustydrums: 'dustyDrums',
  vinylkit: 'vinylKit',
  lofikit: 'drum_lofi',
  rhodes: 'rhodes',
  electricpiano: 'rhodes',
  sitar: 'sitar',
  trapsitar: 'sitar',
  punjabisitar: 'sitar',
  lofisitar: 'sitar',
};

const RELATED_GENRES: Partial<Record<MusicStyle, MusicStyle[]>> = {
  lofi: ['hiphop', 'jazz', 'ambient'],
  hiphop: ['lofi', 'edm'],
  jazz: ['lofi', 'cinematic'],
  ambient: ['lofi', 'cinematic'],
  edm: ['hiphop', 'ambient'],
  cinematic: ['ambient', 'world'],
  rock: ['jazz', 'edm'],
  bollywood: ['world', 'cinematic'],
  world: ['bollywood', 'cinematic', 'jazz'],
};

const PAD_IDS_BY_STYLE: Partial<Record<MusicStyle, string[]>> = {
  lofi: ['warmPad', 'tapePad', 'analogPad', 'pad_warm'],
  ambient: ['ambientPad', 'spacePad', 'shimmerPad', 'atmosPad'],
  hiphop: ['darkTrapPad', 'vintagePad', 'warmPad'],
  edm: ['sidechainPad', 'airyPad', 'warmPad'],
  cinematic: ['darkPad', 'evolvingPad', 'atmosPad'],
  jazz: ['warmPad', 'analogPad'],
  rock: ['warmPad', 'analogPad'],
  bollywood: ['warmPad', 'atmosPad'],
  world: ['warmPad', 'atmosPad'],
};

const LOFI_COHERENT = {
  drums: ['vinylKit', 'dustyDrums', 'drum_lofi', 'drum_vintage', 'drum_break', 'drum_room', 'lofiBreakbeat', 'boomBapKit', 'jazzBrushKit'],
  bass: ['warmTapeBass', 'lofiSubBass', 'bass_round', 'bass_deep', 'bass_analog', 'bass_finger', 'uprightBass'],
  harmonicFoundation: [
    'feltPiano',
    'rhodes',
    'piano_neo',
    'piano_lofi',
    'piano_mellow',
    'piano_upright',
    'guitar_muted',
    'guitar_jazz',
    'guitar_dream',
    'guitar_chorus',
    'detunedPiano',
    'hiphopKeys',
    'synth_retro',
    'synth_vintage',
  ],
  padTexture: [
    'warmPad',
    'tapePad',
    'analogPad',
    'pad_warm',
    'pad_analog',
    'pad_dream',
    'pad_motion',
    'pad_cloud',
    'ambientPad',
    'ambient_haze',
    'ambient_bloom',
    'ambient_echo',
  ],
} as const;

const recentInstrumentIds: string[] = [];
const RECENT_CAP = 32;

const ROLE_DEFAULT_ACTIVITY: Record<OrchestrationRole, OrchestrationSection[]> = {
  drums: ['intro', 'verse', 'chorus', 'bridge', 'build'],
  bass: ['verse', 'chorus', 'bridge', 'build'],
  harmonicFoundation: ['intro', 'verse', 'chorus', 'bridge', 'outro'],
  harmonicSupport: ['chorus', 'bridge', 'outro'],
  lead: ['chorus', 'bridge'],
  counterMelody: ['chorus', 'bridge'],
  padTexture: ['intro', 'verse', 'chorus', 'bridge', 'outro'],
  transitionalFx: ['chorus', 'build', 'outro'],
  earCandy: ['intro', 'chorus', 'outro'],
};

const BUILDER_ROLES = new Set<OrchestrationRole>([
  'drums',
  'bass',
  'harmonicFoundation',
  'harmonicSupport',
  'lead',
  'counterMelody',
  'padTexture',
  'transitionalFx',
  'earCandy',
]);

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hashUnit(seed: string): number {
  return (hashString(seed) % 1_000_000) / 1_000_000;
}

function normalizeGenre(raw: string): MusicStyle {
  const g = raw.toLowerCase();
  if (g.includes('bollywood') || g.includes('desi') || g.includes('indian')) return 'bollywood';
  if (g.includes('edm') || g.includes('house') || g.includes('trance') || g.includes('electro')) return 'edm';
  if (g.includes('jazz')) return 'jazz';
  if (g.includes('rock') || g.includes('metal')) return 'rock';
  if (g.includes('ambient') || g.includes('drone')) return 'ambient';
  if (g.includes('world') || g.includes('folk')) return 'world';
  if (g.includes('cinema') || g.includes('orchestr')) return 'cinematic';
  if (g.includes('hip') || g.includes('trap') || g.includes('boom')) return 'hiphop';
  if (g.includes('lofi') || g.includes('lo-fi') || g.includes('chillhop')) return 'lofi';
  return 'lofi';
}

function asSection(raw: string): OrchestrationSection | null {
  const s = raw.toLowerCase().replace(/[\s-]+/g, '_') as OrchestrationSection;
  return SECTIONS.includes(s) ? s : null;
}

function playableId(id: string): string | undefined {
  if (isInstrumentId(id)) return id;
  const aliased = HINT_ALIASES[id.toLowerCase().replace(/[\s_-]+/g, '')];
  if (aliased && isInstrumentId(aliased)) return aliased;
  return undefined;
}

function rememberId(id: string): void {
  recentInstrumentIds.push(id);
  while (recentInstrumentIds.length > RECENT_CAP) {
    recentInstrumentIds.shift();
  }
}

function recentWeight(id: string): number {
  const hits = recentInstrumentIds.filter((entry) => entry === id).length;
  if (hits <= 0) return 1;
  return Math.max(0.22, 1 / (1 + hits));
}

function genreWeight(profile: InstrumentProfile, genre: MusicStyle): number {
  if (!profile.genres || profile.genres.length === 0) return 1;
  if (profile.genres.includes(genre)) return 4;
  const related = RELATED_GENRES[genre] ?? [];
  if (profile.genres.some((g) => related.includes(g))) return 1.4;
  return 0;
}

function categoriesForRole(role: OrchestrationRole): InstrumentCategory[] {
  switch (role) {
    case 'drums':
      return ['drums', 'percussion'];
    case 'bass':
      return ['bass'];
    case 'harmonicFoundation':
      return ['piano', 'guitar', 'synth', 'plucks'];
    case 'harmonicSupport':
      return ['guitar', 'strings', 'synth', 'plucks'];
    case 'lead':
    case 'counterMelody':
      return ['leads', 'plucks', 'brass', 'strings', 'guitar'];
    case 'padTexture':
      return ['pads', 'ambient', 'strings'];
    case 'transitionalFx':
    case 'earCandy':
      return ['fx', 'ambient', 'plucks'];
    default:
      return [];
  }
}

function roleCompatibleDefinition(role: OrchestrationRole, definition: InstrumentDefinition | undefined): boolean {
  if (!definition) return false;
  return categoriesForRole(role).includes(definition.category);
}

const UNMUSICAL_GM_NAME = /gunshot|helicopter|telephone|applause|seashore|bird tweet|breath noise|fret noise|reverse cymbal|timpani|taiko|melodic tom|woodblock|steel drums|orchestra hit/;

const GM_CATEGORY_GENRES: Partial<Record<InstrumentCategory, MusicStyle[]>> = {
  piano: ['lofi', 'jazz', 'hiphop', 'cinematic', 'rock'],
  guitar: ['rock', 'lofi', 'jazz', 'world', 'hiphop'],
  bass: ['hiphop', 'rock', 'jazz', 'edm', 'lofi'],
  strings: ['cinematic', 'bollywood', 'world', 'jazz', 'lofi'],
  brass: ['jazz', 'cinematic', 'rock'],
  leads: ['edm', 'hiphop', 'jazz', 'world', 'bollywood', 'cinematic'],
  pads: ['lofi', 'ambient', 'edm', 'cinematic'],
  fx: ['edm', 'cinematic'],
  percussion: ['world', 'cinematic', 'bollywood'],
  plucks: ['lofi', 'cinematic', 'world'],
  synth: ['edm', 'hiphop', 'lofi'],
  ambient: ['ambient', 'cinematic', 'lofi'],
};

function isUnmusicalGm(definition: InstrumentDefinition): boolean {
  if (!definition.id.startsWith('gm-')) return false;
  if (definition.programNumber >= 119) return true;
  return UNMUSICAL_GM_NAME.test(definition.name.toLowerCase());
}

function coherentForGenre(role: OrchestrationRole, genre: MusicStyle, id: string): boolean {
  const definition = getInstrumentDefinition(id);
  const blob = `${id} ${definition?.name ?? ''}`.toLowerCase();
  const normalizedBlob = blob.replace(/[_-]+/g, ' ');
  if (
    genre !== 'bollywood'
    && genre !== 'world'
    && /\b(bollywood|indian|sitar|tabla|dholak|mridangam|ghatam|kanjira|shehnai|bansuri|tanpura|sarangi)\b/.test(normalizedBlob)
  ) {
    return false;
  }
  if (genre !== 'lofi') return true;
  if (/\b(bollywood|indian|sitar|tabla|dholak|mridangam|ghatam|kanjira|shehnai|bansuri|tanpura|sarangi|choir|brass|horn|trumpet|trombone)\b/.test(normalizedBlob)) {
    return false;
  }
  if (role === 'drums' && /\b(808|trap|rock|arena|cinematic|hybrid|house|edm|bigroom|stadium|festival)\b/.test(normalizedBlob)) {
    return false;
  }
  if (role === 'drums') {
    return (
      (LOFI_COHERENT.drums as readonly string[]).includes(id)
      || /^drum_/.test(id)
      || /^percussion_/.test(id)
    );
  }
  if (role === 'harmonicFoundation') {
    return (
      (LOFI_COHERENT.harmonicFoundation as readonly string[]).includes(id)
      || /piano|rhodes|keys|guitar|synth/i.test(normalizedBlob)
    );
  }
  if (role === 'padTexture') {
    return (LOFI_COHERENT.padTexture as readonly string[]).includes(id);
  }
  if (roleCompatibleDefinition(role, definition)) return true;
  if (role === 'bass') {
    return (LOFI_COHERENT.bass as readonly string[]).includes(id);
  }
  return true;
}

function trackTypeForDefinition(definition: InstrumentDefinition, role: OrchestrationRole): TrackType {
  if (definition.id === 'sitar') return 'sitar';
  switch (definition.category) {
    case 'drums':
      return 'drums';
    case 'percussion':
      return role === 'drums' ? 'drums' : 'percussion';
    case 'bass':
      return 'bass';
    case 'piano':
      return 'piano';
    case 'guitar':
      return role === 'lead' || role === 'counterMelody' ? 'lead' : 'guitar';
    case 'strings':
      return role === 'lead' || role === 'counterMelody' ? 'lead' : 'strings';
    case 'pads':
      return 'pads';
    case 'ambient':
      return 'ambient';
    case 'synth':
      return role === 'lead' || role === 'counterMelody' ? 'lead' : role === 'padTexture' ? 'pads' : 'synth';
    case 'leads':
    case 'brass':
      return 'lead';
    case 'plucks':
      return role === 'harmonicFoundation' || role === 'harmonicSupport' ? 'piano' : 'pluck';
    case 'fx':
      return 'fx';
    default:
      return roleToTrackType(role);
  }
}

function trackTypeForInstrumentRole(instrumentId: string, role: OrchestrationRole, fallback: TrackType): TrackType {
  const definition = getInstrumentDefinition(instrumentId);
  return definition ? trackTypeForDefinition(definition, role) : fallback;
}

function profileFromDefinition(definition: InstrumentDefinition, role: OrchestrationRole): InstrumentProfile | null {
  if (isUnmusicalGm(definition)) return null;
  if (role === 'drums' && definition.id.startsWith('gm-')) return null;
  if (
    (role === 'harmonicSupport' || role === 'harmonicFoundation' || role === 'padTexture')
    && /timpani|taiko|tom|woodblock|steel drums|orchestra hit/.test(definition.name.toLowerCase())
  ) {
    return null;
  }
  if (!roleCompatibleDefinition(role, definition)) return null;
  const category: InstrumentProfile['category'] =
    role === 'drums'
      ? 'drums'
      : role === 'bass'
        ? 'bass'
        : role === 'lead' || role === 'counterMelody'
          ? 'lead'
          : role === 'transitionalFx' || role === 'earCandy'
            ? 'fx'
            : 'chords';
  const gmGenres = definition.id.startsWith('gm-') ? GM_CATEGORY_GENRES[definition.category] : undefined;
  return {
    name: definition.name,
    category,
    instrumentId: definition.id as InstrumentProfile['instrumentId'],
    trackType: trackTypeForDefinition(definition, role),
    ...(gmGenres ? { genres: gmGenres } : {}),
  };
}

function registryProfilesForRole(role: OrchestrationRole): InstrumentProfile[] {
  return Object.values(instrumentRegistry)
    .map((definition) => profileFromDefinition(definition, role))
    .filter((profile): profile is InstrumentProfile => Boolean(profile));
}

function dedupeProfiles(profiles: InstrumentProfile[]): InstrumentProfile[] {
  const seen = new Set<string>();
  const out: InstrumentProfile[] = [];
  for (const profile of profiles) {
    if (seen.has(profile.instrumentId)) continue;
    seen.add(profile.instrumentId);
    out.push(profile);
  }
  return out;
}

function catalogForRole(role: OrchestrationRole, genre: MusicStyle): InstrumentProfile[] {
  const wantedCategory =
    role === 'drums'
      ? 'drums'
      : role === 'bass'
        ? 'bass'
        : role === 'lead' || role === 'counterMelody'
          ? 'lead'
          : role === 'transitionalFx' || role === 'earCandy'
            ? 'fx'
            : 'chords';

  const wantedTrackTypes: TrackType[] =
    role === 'padTexture'
      ? ['pads', 'ambient', 'ambient_pad']
      : role === 'harmonicSupport'
        ? [...SUPPORT_TRACK_TYPES] as TrackType[]
        : role === 'harmonicFoundation'
          ? ['piano', 'electric_piano', 'organ', 'synth', 'guitar']
          : [];

  const rolePool = dedupeProfiles([...INSTRUMENT_LIBRARY, ...registryProfilesForRole(role)]);
  const out: InstrumentProfile[] = [];
  for (const profile of rolePool) {
    if (!playableId(profile.instrumentId)) continue;
    if ((genre === 'lofi' || genre === 'ambient') && profile.instrumentId.startsWith('gm-')) continue;
    if (!coherentForGenre(role, genre, profile.instrumentId)) continue;
    const name = profile.name.toLowerCase();
    if (role === 'padTexture') {
      const definition = getInstrumentDefinition(profile.instrumentId);
      if (profile.category === 'fx' && !name.includes('pad')) continue;
      if (
        profile.trackType !== 'pads'
        && profile.trackType !== 'ambient'
        && definition?.category !== 'pads'
        && definition?.category !== 'ambient'
        && !name.includes('pad')
      ) continue;
    } else if (role === 'harmonicSupport') {
      if (!wantedTrackTypes.includes(profile.trackType) && !name.includes('guitar')) continue;
      if (isPadFamilyInstrument(profile.instrumentId, profile.name)) continue;
      if (isTextureFamilyTrackType(profile.trackType)) continue;
    } else if (role === 'harmonicFoundation') {
      const definition = getInstrumentDefinition(profile.instrumentId);
      if (profile.category !== 'chords' && !['piano', 'guitar', 'synth', 'plucks'].includes(definition?.category ?? '')) continue;
      if (profile.trackType === 'pads') continue;
    } else if (profile.category !== wantedCategory) {
      continue;
    }
    if (genreWeight(profile, genre) <= 0) continue;
    out.push(profile);
  }

  if (role === 'padTexture') {
    for (const id of PAD_IDS_BY_STYLE[genre] ?? ['warmPad', 'tapePad']) {
      if (!playableId(id)) continue;
      if (out.some((p) => p.instrumentId === id)) continue;
      out.push({
        name: id,
        category: 'chords',
        instrumentId: id as InstrumentProfile['instrumentId'],
        trackType: 'pads',
        genres: [genre],
      });
    }
  }

  if (out.length === 0) {
    if (role === 'harmonicSupport') {
      return [];
    }
    for (const profile of rolePool) {
      if (!playableId(profile.instrumentId)) continue;
      if ((genre === 'lofi' || genre === 'ambient') && profile.instrumentId.startsWith('gm-')) continue;
      if (!coherentForGenre(role, genre, profile.instrumentId)) continue;
      if (role === 'padTexture' && (profile.trackType === 'pads' || profile.name.includes('pad'))) {
        out.push(profile);
      } else if (role === 'harmonicFoundation' && profile.category === 'chords' && profile.trackType !== 'pads') {
        out.push(profile);
      } else if (profile.category === wantedCategory) {
        out.push(profile);
      }
    }
  }
  return dedupeProfiles(out);
}

function pickWeighted(pool: InstrumentProfile[], seed: string, genre: MusicStyle, usedIds: Set<string>): InstrumentProfile | undefined {
  const eligible = pool.filter((p) => !usedIds.has(p.instrumentId) && playableId(p.instrumentId));
  const fallback = eligible.length > 0 ? eligible : pool.filter((p) => playableId(p.instrumentId));
  if (fallback.length === 0) return undefined;

  const weights = fallback.map((profile) => {
    const g = genreWeight(profile, genre) || 0.5;
    const gmBias = profile.instrumentId.startsWith('gm-') ? 0.9 : 1;
    return g * recentWeight(profile.instrumentId) * gmBias;
  });
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return fallback[0];
  let cursor = hashUnit(seed) * total;
  for (let i = 0; i < fallback.length; i += 1) {
    cursor -= weights[i]!;
    if (cursor <= 0) return fallback[i];
  }
  return fallback[fallback.length - 1];
}

export function resolveInstrumentHint(
  hint: string | undefined,
  role: OrchestrationRole,
  trackType: TrackType,
  genre: MusicStyle,
): string | undefined {
  if (!hint || !hint.trim()) return undefined;
  const raw = hint.trim();
  if (isInstrumentId(raw)) return raw;
  const aliased = HINT_ALIASES[raw.toLowerCase().replace(/[\s_-]+/g, '')];
  if (aliased && isInstrumentId(aliased)) return aliased;
  const named = instrumentIdFromName(raw, trackType);
  if (named) return named;

  const norm = raw.toLowerCase().replace(/[\s_-]+/g, '');
  const pool = catalogForRole(role, genre);
  const namedMatch = pool.find((p) => {
    const idNorm = p.instrumentId.toLowerCase().replace(/[\s_-]+/g, '');
    const nameNorm = p.name.toLowerCase().replace(/[\s_-]+/g, '');
    return idNorm === norm || nameNorm === norm || idNorm.includes(norm) || nameNorm.includes(norm);
  });
  if (namedMatch) return playableId(namedMatch.instrumentId);

  if (norm.includes('piano') || norm.includes('rhodes') || norm.includes('keys')) {
    return pool.find((p) => /piano|rhodes|keys/i.test(p.instrumentId) || /piano|rhodes/i.test(p.name))?.instrumentId;
  }
  if (norm.includes('bass')) {
    return catalogForRole('bass', genre)[0] && playableId(catalogForRole('bass', genre)[0]!.instrumentId);
  }
  if (norm.includes('pad') || norm.includes('texture')) {
    return catalogForRole('padTexture', genre)[0] && playableId(catalogForRole('padTexture', genre)[0]!.instrumentId);
  }
  if (norm.includes('kit') || norm.includes('drum')) {
    return catalogForRole('drums', genre)[0] && playableId(catalogForRole('drums', genre)[0]!.instrumentId);
  }
  if (norm.includes('guitar')) {
    return catalogForRole('harmonicSupport', genre)[0]?.instrumentId
      ?? catalogForRole('harmonicFoundation', genre).find((p) => p.trackType.includes('guitar'))?.instrumentId;
  }
  return undefined;
}

function mapPlanTypeToRole(type: string): OrchestrationRole | null {
  const t = type.toLowerCase();
  if (DRUM_TYPES.has(t)) return 'drums';
  if (t === 'sub_bass' || t === 'synth_bass' || t === 'bass') return 'bass';
  if (t === 'chords' || t === 'piano' || t === 'electric_piano' || t === 'organ') return 'harmonicFoundation';
  if (t === 'pads' || t === 'ambient' || t === 'ambient_pad' || t === 'synth') return 'padTexture';
  if (t === 'melody' || t === 'lead' || t === 'synth_lead' || t === 'sitar') return 'lead';
  if (t === 'guitar' || t === 'acoustic_guitar' || t === 'electric_guitar' || t === 'strings') {
    return 'harmonicSupport';
  }
  if (t === 'fx' || t === 'riser' || t === 'impact') return 'transitionalFx';
  if (t === 'pluck' || t === 'counter') return 'counterMelody';
  return null;
}

function roleToTrackType(role: OrchestrationRole, sourceType?: string): TrackType {
  if (sourceType) {
    const mapped = mapPlanTypeToRole(sourceType);
    if (mapped === role) {
      if (sourceType === 'chords') return 'piano';
      if (sourceType === 'melody') return 'lead';
      return sourceType as TrackType;
    }
  }
  switch (role) {
    case 'drums':
      return 'drums';
    case 'bass':
      return 'bass';
    case 'harmonicFoundation':
      return 'piano';
    case 'harmonicSupport':
      return 'guitar';
    case 'lead':
    case 'counterMelody':
      return 'lead';
    case 'padTexture':
      return 'pads';
    case 'transitionalFx':
    case 'earCandy':
      return 'fx';
    default:
      return 'other';
  }
}

function roleToProductionType(role: OrchestrationRole, trackType: TrackType): string {
  if (role === 'harmonicFoundation') return 'chords';
  if (role === 'lead' || role === 'counterMelody') return 'melody';
  if (role === 'padTexture') return 'pads';
  if (role === 'harmonicSupport') return trackType === 'strings' ? 'guitar' : trackType;
  if (role === 'transitionalFx' || role === 'earCandy') return 'fx';
  if (role === 'drums') return 'drums';
  if (role === 'bass') return 'bass';
  return trackType;
}

function displayName(instrumentId: string, role: OrchestrationRole): string {
  const definition = getInstrumentDefinition(instrumentId);
  if (definition?.name) return definition.name;
  const defHint = humanizeLabel(instrumentId.replace(/([a-z])([A-Z])/g, '$1 $2'));
  if (role === 'padTexture' && /pad/i.test(defHint)) return defHint;
  return defHint;
}

function sectionsFromStructure(structure: OrchestrationInput['structure']): OrchestrationSection[] {
  const found: OrchestrationSection[] = [];
  for (const entry of structure) {
    const section = asSection(entry.section);
    if (section && !found.includes(section)) found.push(section);
  }
  return found.length > 0 ? found : ['verse', 'chorus'];
}

function usesChillPadStackThinning(genre: MusicStyle, mood: string): boolean {
  return (genre === 'lofi' || genre === 'ambient') && mood.toLowerCase() === 'chill';
}

function defaultActivityForRole(
  role: OrchestrationRole,
  genre: MusicStyle,
  mood: string,
): OrchestrationSection[] {
  if (usesChillPadStackThinning(genre, mood) && (role === 'drums' || role === 'bass')) {
    return ['verse', 'chorus', 'bridge', 'build'];
  }
  return ROLE_DEFAULT_ACTIVITY[role];
}

function activityFromExplicit(raw: string[] | undefined): OrchestrationSection[] {
  if (!raw || raw.length === 0) return [];
  return raw.map((s) => asSection(s)).filter((s): s is OrchestrationSection => Boolean(s));
}

function activityForRole(
  role: OrchestrationRole,
  structure: OrchestrationInput['structure'],
  mood: string,
  genre: MusicStyle,
  prompt = '',
): OrchestrationSection[] {
  const present = sectionsFromStructure(structure);
  const defaults = defaultActivityForRole(role, genre, mood);
  let active = defaults.filter((section) => present.includes(section));
  if (active.length === 0) {
    active = present.filter((section) => section === 'verse' || section === 'chorus');
  }

  for (const entry of structure) {
    const section = asSection(entry.section);
    if (!section) continue;
    const behavior = (entry.behavior ?? '').toLowerCase();
    if (behavior.includes('empty') || behavior.includes('silence')) {
      active = active.filter((s) => s !== section);
      continue;
    }
    if (behavior.includes('minimal') || behavior.includes('sparse')) {
      if (
        role === 'bass'
        || role === 'lead'
        || role === 'harmonicSupport'
        || role === 'counterMelody'
        || (usesChillPadStackThinning(genre, mood) && role === 'drums')
      ) {
        active = active.filter((s) => s !== section);
      }
    }
    if (
      behavior.includes('full')
      && (role === 'harmonicSupport' || role === 'padTexture' || role === 'lead' || role === 'drums')
    ) {
      if (!active.includes(section)) active.push(section);
    }
  }

  if (mood === 'chill' && role === 'drums' && active.includes('outro')) {
    active = active.filter((s) => s !== 'outro');
  }
  const promptNorm = prompt.toLowerCase();
  const wantsNaturalArrangement = /\b(song|track|great|full|finished|complete|professional|polished|radio|suno|song-like|songlike|rich|lush|cinematic|emotional|anthem|anthemic|epic)\b/.test(promptNorm)
    && !/\b(minimal|simple|basic|sketch|loop|only|solo)\b/.test(promptNorm);
  if (wantsNaturalArrangement) {
    const keep = (sections: OrchestrationSection[]) => sections.filter((section) => present.includes(section));
    if (role === 'harmonicFoundation') {
      active = keep(['intro', 'verse', 'chorus', 'bridge', 'outro']);
    } else if (role === 'padTexture') {
      active = keep(genre === 'cinematic'
        ? ['intro', 'chorus', 'bridge', 'outro']
        : ['intro', 'chorus', 'bridge', 'outro']);
    } else if (role === 'harmonicSupport') {
      active = keep(['verse', 'chorus', 'bridge']);
      if (active.length > 2 && promptNorm.includes('cinematic')) {
        active = active.filter((section) => section !== 'verse');
      }
    } else if (role === 'lead') {
      active = keep(['chorus', 'bridge']);
      if (active.length === 0) active = keep(['verse', 'chorus']);
    } else if (role === 'counterMelody') {
      active = keep(['verse', 'bridge']);
      if (active.length === 0) active = keep(['chorus']);
    } else if (role === 'transitionalFx') {
      active = keep(['intro', 'build', 'chorus', 'bridge', 'outro']);
    } else if (role === 'earCandy') {
      active = keep(['intro', 'verse', 'chorus', 'outro']);
    }
  }
  if (active.length === 0 && (role === 'harmonicFoundation' || role === 'padTexture')) {
    active = present.slice(0, 1);
  }
  if (active.length === 0 && (role === 'transitionalFx' || role === 'earCandy')) {
    active = present.filter((section) => section === 'intro' || section === 'chorus' || section === 'outro').slice(0, 2);
  }
  return active;
}

function wantsLead(input: OrchestrationInput): boolean {
  const prompt = (input.prompt ?? '').toLowerCase();
  if (/\b(lead|melody|hook|solo|flute|sax|riff)\b/.test(prompt)) return true;
  if (wantsFullProduction(input) && !/\b(no lead|no melody|without lead|without melody)\b/.test(prompt)) return true;
  const genre = normalizeGenre(input.genre);
  if (genre === 'lofi' || genre === 'ambient') return false;
  return input.tracks.some((t) => t.type === 'melody' || t.type === 'lead');
}

function wantsFullProduction(input: OrchestrationInput): boolean {
  const prompt = (input.prompt ?? '').toLowerCase();
  return /\b(song|track|great|full|finished|complete|professional|polished|radio|suno|song-like|songlike|rich|lush|cinematic|emotional|anthem|anthemic|epic)\b/.test(prompt);
}

export function buildOrchestrationDecision(input: OrchestrationInput, seed: string): OrchestrationDecision {
  const genre = normalizeGenre(input.genre);
  const mood = input.mood || 'chill';
  const usedIds = new Set<string>();
  const usedRoles = new Set<OrchestrationRole>();
  const tracks: OrchestrationTrack[] = [];
  let sawExplicitSubBass = false;
  let sawBass = false;

  const pushTrack = (track: OrchestrationTrack): void => {
    if (!BUILDER_ROLES.has(track.role)) return;
    if (track.activeIn.length === 0) return;
    const id = playableId(track.instrumentId);
    if (!id) return;
    if (track.role === 'harmonicSupport' && (
      isPadFamilyInstrument(id, track.name)
      || isTextureFamilyTrackType(track.trackType)
    )) {
      return;
    }
    if (usedRoles.has(track.role) && track.role !== 'bass') return;
    if (track.role === 'bass' && usedRoles.has('bass') && !sawExplicitSubBass) return;
    if (usedIds.has(id)) return;
    if (
      track.role === 'padTexture'
      && isTextureFamilyTrack({ ...track, instrumentId: id })
      && tracks.some((existing) => existing.role === 'padTexture' && isTextureFamilyTrack(existing))
    ) {
      return;
    }
    usedIds.add(id);
    usedRoles.add(track.role);
    rememberId(id);
    tracks.push({ ...track, instrumentId: id, name: displayName(id, track.role) });
  };

  for (const source of input.tracks) {
    const role = mapPlanTypeToRole(source.type);
    if (!role) continue;
    if (source.type === 'sub_bass') sawExplicitSubBass = true;
    if (BASS_TYPES.has(source.type.toLowerCase())) {
      if (sawBass && source.type !== 'sub_bass') continue;
      sawBass = true;
    }
    if (role === 'lead' && !wantsLead(input) && (genre === 'lofi' || genre === 'ambient')) {
      continue;
    }

    const fallbackTrackType = roleToTrackType(role, source.type);
    const hinted = resolveInstrumentHint(source.instrumentHint, role, fallbackTrackType, genre);
    let instrumentId = hinted;
    if (!instrumentId) {
      const picked = pickWeighted(catalogForRole(role, genre), `${seed}:${role}:${source.type}`, genre, usedIds);
      instrumentId = picked ? playableId(picked.instrumentId) : undefined;
    }
    if (!instrumentId) continue;
    const trackType = trackTypeForInstrumentRole(instrumentId, role, fallbackTrackType);

    const explicit = activityFromExplicit(source.activeIn);
    pushTrack({
      role,
      trackType,
      instrumentId,
      name: displayName(instrumentId, role),
      activeIn: explicit.length > 0 ? explicit : activityForRole(role, input.structure, mood, genre, input.prompt),
      ...(typeof source.density === 'number' ? { density: source.density } : {}),
    });
  }

  const ensureRole = (role: OrchestrationRole): void => {
    if (usedRoles.has(role)) return;
    if (role === 'harmonicSupport' && tracks.some((existing) => isTextureFamilyTrack(existing) && existing.role === 'harmonicSupport')) {
      return;
    }
    const picked = pickWeighted(catalogForRole(role, genre), `${seed}:fill:${role}`, genre, usedIds);
    const instrumentId = picked ? playableId(picked.instrumentId) : undefined;
    if (!instrumentId) return;
    if (role === 'harmonicSupport' && isPadFamilyInstrument(instrumentId, picked?.name)) return;
    pushTrack({
      role,
      trackType: roleToTrackType(role),
      instrumentId,
      name: displayName(instrumentId, role),
      activeIn: activityForRole(role, input.structure, mood, genre, input.prompt),
    });
  };

  if (input.tracks.length === 0) {
    ensureRole('drums');
    ensureRole('bass');
    ensureRole('harmonicFoundation');
    ensureRole('padTexture');
    if (wantsLead(input) && genre !== 'lofi' && genre !== 'ambient') {
      ensureRole('lead');
    }
  } else {
    if ((genre === 'lofi' || genre === 'ambient' || genre === 'edm' || genre === 'cinematic') && !usedRoles.has('padTexture')) {
      ensureRole('padTexture');
    }
  }

  const supportRoll = hashUnit(`${seed}:add-support`);
  const hasChorus = sectionsFromStructure(input.structure).includes('chorus');
  const fullProduction = wantsFullProduction(input);
  const supportChance = fullProduction ? 0.88 : mood === 'energetic' || mood === 'emotional' ? 0.72 : mood === 'chill' ? 0.42 : 0.35;
  if (
    hasChorus
    && !usedRoles.has('harmonicSupport')
    && usedRoles.has('harmonicFoundation')
    && (fullProduction || supportRoll < supportChance)
  ) {
    ensureRole('harmonicSupport');
  }

  if (
    fullProduction
    && !usedRoles.has('counterMelody')
    && wantsLead(input)
  ) {
    ensureRole('counterMelody');
  }

  if (fullProduction) {
    if (!usedRoles.has('padTexture') && genre !== 'lofi') {
      ensureRole('padTexture');
    }
    if (!usedRoles.has('transitionalFx')) {
      ensureRole('transitionalFx');
    }
    if (!usedRoles.has('earCandy')) {
      ensureRole('earCandy');
    }
  }

  return {
    seed,
    genre,
    mood,
    tracks,
  };
}

export function toExplicitOrchestration(decision: OrchestrationDecision): Array<{
  role: OrchestrationRole;
  name: string;
  trackType: TrackType;
  instrumentId: string;
  activeIn: OrchestrationSection[];
  isPrimaryMelody?: boolean;
  isSecondaryMelody?: boolean;
}> {
  return decision.tracks.map((track) => ({
    role: track.role,
    name: track.name,
    trackType: track.trackType,
    instrumentId: track.instrumentId,
    activeIn: track.activeIn,
    ...(track.role === 'lead' ? { isPrimaryMelody: true as const } : {}),
    ...(track.role === 'counterMelody' ? { isSecondaryMelody: true as const } : {}),
  }));
}

export function toProductionPlanTracks(decision: OrchestrationDecision): Array<{
  type: string;
  instrumentHint: string;
  role: OrchestrationRole;
  activeIn: OrchestrationSection[];
  density?: number;
}> {
  return decision.tracks.map((track) => ({
    type: roleToProductionType(track.role, track.trackType),
    instrumentHint: track.instrumentId,
    role: track.role,
    activeIn: track.activeIn,
    ...(typeof track.density === 'number' ? { density: track.density } : {}),
  }));
}

export function parseOrchestrationDecision(value: unknown): OrchestrationDecision | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  if (!Array.isArray(o.tracks) || typeof o.seed !== 'string') return null;
  const tracks: OrchestrationTrack[] = [];
  for (const item of o.tracks) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const role = t.role as OrchestrationRole;
    const trackType = t.trackType as TrackType;
    const instrumentId = typeof t.instrumentId === 'string' ? playableId(t.instrumentId) : undefined;
    const name = typeof t.name === 'string' ? t.name : instrumentId ?? 'Track';
    const activeIn = Array.isArray(t.activeIn)
      ? t.activeIn.map((s) => asSection(String(s))).filter((s): s is OrchestrationSection => Boolean(s))
      : [];
    if (!role || !trackType || !instrumentId) continue;
    if (isTextureFamilyTrack({ role, trackType, instrumentId, name }) && tracks.some((existing) => isTextureFamilyTrack(existing))) {
      continue;
    }
    if (role === 'harmonicSupport' && (isPadFamilyInstrument(instrumentId, name) || isTextureFamilyTrackType(trackType))) {
      continue;
    }
    tracks.push({
      role,
      trackType,
      instrumentId,
      name,
      activeIn: activeIn.length > 0 ? activeIn : ROLE_DEFAULT_ACTIVITY[role] ?? ['verse', 'chorus'],
      ...(typeof t.density === 'number' ? { density: t.density } : {}),
    });
  }
  if (tracks.length === 0) return null;
  return {
    seed: o.seed,
    genre: normalizeGenre(typeof o.genre === 'string' ? o.genre : 'lofi'),
    mood: typeof o.mood === 'string' ? o.mood : 'chill',
    tracks,
  };
}

export function lofiCoherentIds(role: keyof typeof LOFI_COHERENT): readonly string[] {
  return LOFI_COHERENT[role];
}

export function clearRecentInstrumentMemory(): void {
  recentInstrumentIds.length = 0;
}

export { SECTIONS as ORCHESTRATION_SECTIONS, TEXTURE_FAMILY_TRACK_TYPES, SUPPORT_TRACK_TYPES };
