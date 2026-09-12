import { getLibraryCatalog, type LibraryCatalogEntry } from '../audio/instruments/instrumentBrowser';
import { keyTonicSemitone } from '../common/libraryMidiInsert';
import type { MidiContentClipMeta, MidiLibraryCategory } from '../common/midiContentPack';
import type { MusicStyle } from '../common/types';

export type StudioLibraryRole = 'drums' | 'bass' | 'chords' | 'lead' | 'support' | 'pads';

export interface StudioLibraryQuery {
  prompt: string;
  genre: MusicStyle;
  mood: string;
  key: string;
  bpm: number;
  seed: string;
  roles: readonly StudioLibraryRole[];
}

export interface RankedMidiClip {
  clip: MidiContentClipMeta;
  score: number;
  role: StudioLibraryRole;
}

export interface RankedLibraryInstrument {
  id: string;
  name: string;
  category: string;
  score: number;
  role: StudioLibraryRole;
}

export interface StudioLibraryBundle {
  clips: Partial<Record<StudioLibraryRole, MidiContentClipMeta>>;
  instruments: Partial<Record<StudioLibraryRole, RankedLibraryInstrument>>;
  ranked: RankedMidiClip[];
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'have',
  'beat', 'song', 'track', 'music', 'make', 'create', 'generate', 'compose',
  'build', 'please', 'cool', 'some', 'just'
]);

const ROLE_CATEGORIES: Record<StudioLibraryRole, readonly MidiLibraryCategory[]> = {
  drums: ['Drums'],
  bass: ['Bass'],
  chords: ['Chords', 'Piano'],
  lead: ['Melodies', 'Arpeggios', 'Brass', 'Woodwinds', 'Synth'],
  support: ['Guitar', 'Strings'],
  pads: ['Synth']
};

const DRUM_TRACK_TYPES = new Set(['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion']);
const BASS_TRACK_TYPES = new Set(['bass', 'sub_bass', 'synth_bass']);
const CHORD_TRACK_TYPES = new Set(['piano', 'electric_piano', 'organ']);
const LEAD_TRACK_TYPES = new Set(['lead', 'synth_lead', 'pluck', 'melody']);
const SUPPORT_TRACK_TYPES = new Set(['guitar', 'acoustic_guitar', 'electric_guitar', 'strings', 'violin', 'cello']);
const PAD_TRACK_TYPES = new Set(['pads', 'ambient', 'ambient_pad', 'synth']);

export function inferStudioGenre(prompt: string, fallback: MusicStyle = 'lofi'): MusicStyle {
  const lowered = prompt.toLowerCase();
  const matches: Array<[MusicStyle, boolean]> = [
    ['bollywood', lowered.includes('bollywood') || lowered.includes('desi') || lowered.includes('indian')],
    ['lofi', lowered.includes('lofi') || lowered.includes('lo-fi') || lowered.includes('chillhop')],
    [
      'hiphop',
      lowered.includes('hip hop') ||
        lowered.includes('hip-hop') ||
        lowered.includes('hiphop') ||
        lowered.includes('boom bap') ||
        lowered.includes('trap')
    ],
    ['jazz', lowered.includes('jazz') || lowered.includes('swing') || lowered.includes('bebop')],
    ['edm', lowered.includes('edm') || lowered.includes('house') || lowered.includes('trance') || lowered.includes('electro')],
    [
      'cinematic',
      lowered.includes('cinematic') ||
        lowered.includes('orchestra') ||
        lowered.includes('score') ||
        lowered.includes('epic')
    ],
    ['ambient', lowered.includes('ambient') || lowered.includes('drone')],
    ['world', lowered.includes('world') || lowered.includes('folk') || lowered.includes('ethnic')],
    ['rock', lowered.includes('rock') || lowered.includes('metal') || lowered.includes('punk')]
  ];
  return matches.find(([, hit]) => hit)?.[0] ?? fallback;
}

export function neededLibraryRolesFromPrompt(prompt: string, genre: MusicStyle): StudioLibraryRole[] {
  const roles: StudioLibraryRole[] = ['drums', 'bass', 'chords'];
  const p = prompt.toLowerCase();
  const wantsLead = /\b(lead|melody|hook|solo|arp|flute|sax)\b/.test(p);
  const full = /\b(song|full|finished|cinematic|emotional|anthem|polished)\b/.test(p);
  if (wantsLead || (full && genre !== 'lofi' && genre !== 'ambient')) roles.push('lead');
  const wantsSupport =
    /\b(guitar|strings|violin|cello)\b/.test(p) ||
    full ||
    genre === 'cinematic' ||
    (genre === 'rock' && !/lofi|lo-fi|chillhop/.test(p)) ||
    (/\brock\b/.test(p) && /lofi|lo-fi|chillhop/.test(p));
  if (wantsSupport) {
    roles.push('support');
  }
  if (/\b(pad|atmosphere|ambient|texture)\b/.test(p) || genre === 'lofi' || genre === 'ambient') {
    roles.push('pads');
  }
  return roles;
}

export function libraryRoleForTrackType(type: string): StudioLibraryRole | null {
  const t = type.toLowerCase();
  if (DRUM_TRACK_TYPES.has(t)) return 'drums';
  if (BASS_TRACK_TYPES.has(t)) return 'bass';
  if (CHORD_TRACK_TYPES.has(t)) return 'chords';
  if (LEAD_TRACK_TYPES.has(t)) return 'lead';
  if (SUPPORT_TRACK_TYPES.has(t)) return 'support';
  if (PAD_TRACK_TYPES.has(t)) return 'pads';
  return null;
}

export function preferredMidiCategoryForTrack(type: string): MidiLibraryCategory | null {
  const t = type.toLowerCase();
  if (DRUM_TRACK_TYPES.has(t)) return 'Drums';
  if (BASS_TRACK_TYPES.has(t)) return 'Bass';
  if (t === 'piano' || t === 'electric_piano') return 'Piano';
  if (t === 'organ') return 'Chords';
  if (LEAD_TRACK_TYPES.has(t)) return 'Melodies';
  if (t === 'guitar' || t === 'acoustic_guitar' || t === 'electric_guitar') return 'Guitar';
  if (t === 'strings' || t === 'violin' || t === 'cello') return 'Strings';
  if (PAD_TRACK_TYPES.has(t)) return 'Synth';
  return null;
}

export function supportLayerKey(track: { type: string; name?: string }): 'support-guitar' | 'support-strings' {
  const t = track.type.toLowerCase();
  const name = (track.name ?? '').toLowerCase();
  if (t === 'strings' || t === 'violin' || t === 'cello' || /string|violin|cello/.test(name)) {
    return 'support-strings';
  }
  return 'support-guitar';
}

export function midiCategoriesForRole(role: StudioLibraryRole): readonly MidiLibraryCategory[] {
  return ROLE_CATEGORIES[role];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function promptTokens(prompt: string): string[] {
  return prompt
    .toLowerCase()
    .split(/[^a-z0-9#]+/g)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

function normalizeGenreLabel(value: string | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z]/g, '');
}

function genreAliases(genre: MusicStyle): string[] {
  switch (genre) {
    case 'hiphop':
      return ['hiphop', 'trap', 'boombap', 'rap'];
    case 'lofi':
      return ['lofi', 'chillhop', 'chill'];
    case 'edm':
      return ['edm', 'house', 'electro', 'dance'];
    case 'cinematic':
      return ['cinematic', 'orchestral', 'film', 'score'];
    default:
      return [genre];
  }
}

function bpmScore(clipBpm: number, target: number): number {
  if (!Number.isFinite(clipBpm) || clipBpm <= 0) return 0;
  const delta = Math.abs(clipBpm - target);
  if (delta <= 6) return 5;
  if (delta <= 14) return 3;
  if (Math.abs(clipBpm * 2 - target) <= 8 || Math.abs(clipBpm / 2 - target) <= 8) return 2;
  if (delta <= 25) return 1;
  return 0;
}

function keyScore(clipKey: string | undefined, projectKey: string): number {
  if (!clipKey) return 0;
  try {
    if (keyTonicSemitone(clipKey) === keyTonicSemitone(projectKey)) return 4;
  } catch {
    return 0;
  }
  return 0;
}

function haystack(clip: MidiContentClipMeta): string {
  return [
    clip.name,
    clip.category,
    clip.genre,
    clip.mood,
    clip.subCategory,
    clip.musicalRole,
    clip.sourceFamily,
    ...(clip.tags ?? [])
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function scoreMidiClipForRole(
  clip: MidiContentClipMeta,
  role: StudioLibraryRole,
  query: StudioLibraryQuery,
  seedClip?: MidiContentClipMeta
): number {
  const categories = ROLE_CATEGORIES[role];
  if (!categories.includes(clip.category)) return -1;
  let score = 8;
  const tokens = promptTokens(query.prompt);
  const text = haystack(clip);
  for (const token of tokens) {
    if (text.includes(token)) score += 2;
  }
  const clipGenre = normalizeGenreLabel(clip.genre);
  if (clipGenre && genreAliases(query.genre).some((alias) => clipGenre.includes(alias))) {
    score += 6;
  }
  if (clip.mood && clip.mood.toLowerCase().includes(query.mood.toLowerCase())) score += 3;
  score += bpmScore(clip.bpm, query.bpm);
  score += keyScore(clip.key, query.key);
  if (clip.provenance === 'melodex-authored') score += 1;
  if (seedClip) {
    const seedGenre = normalizeGenreLabel(seedClip.genre);
    if (seedGenre && clipGenre && seedGenre === clipGenre) score += 4;
    const seedTags = new Set((seedClip.tags ?? []).map((tag) => tag.toLowerCase()));
    for (const tag of clip.tags ?? []) {
      if (seedTags.has(tag.toLowerCase())) score += 2;
    }
    if (seedClip.mood && clip.mood && seedClip.mood.toLowerCase() === clip.mood.toLowerCase()) {
      score += 2;
    }
  }
  return score;
}

function pickFromTop<T>(items: T[], seed: string): T | undefined {
  if (items.length === 0) return undefined;
  const index = hashString(seed) % items.length;
  return items[index];
}

export function rankMidiClipsForRole(
  clips: readonly MidiContentClipMeta[],
  role: StudioLibraryRole,
  query: StudioLibraryQuery,
  seedClip?: MidiContentClipMeta
): RankedMidiClip[] {
  const ranked: RankedMidiClip[] = [];
  for (const clip of clips) {
    const score = scoreMidiClipForRole(clip, role, query, seedClip);
    if (score >= 8) ranked.push({ clip, score, role });
  }
  ranked.sort((left, right) => right.score - left.score || left.clip.id.localeCompare(right.clip.id));
  return ranked;
}

export function pickLibraryBundle(
  clips: readonly MidiContentClipMeta[],
  query: StudioLibraryQuery
): StudioLibraryBundle {
  const used = new Set<string>();
  const picked: Partial<Record<StudioLibraryRole, MidiContentClipMeta>> = {};
  const ranked: RankedMidiClip[] = [];
  const roles = query.roles.length > 0 ? query.roles : neededLibraryRolesFromPrompt(query.prompt, query.genre);

  let seedClip: MidiContentClipMeta | undefined;
  for (const role of roles) {
    const matches = rankMidiClipsForRole(clips, role, query, seedClip).filter((entry) => !used.has(entry.clip.id));
    ranked.push(...matches.slice(0, 6));
    const best = matches[0]?.score ?? 0;
    const top = matches.filter((entry) => entry.score >= best - 1).slice(0, 6);
    const chosen = pickFromTop(top, `${query.seed}:${role}`)?.clip;
    if (!chosen) continue;
    used.add(chosen.id);
    picked[role] = chosen;
    if (!seedClip && (role === 'drums' || role === 'chords')) seedClip = chosen;
  }

  const instruments: Partial<Record<StudioLibraryRole, RankedLibraryInstrument>> = {};
  for (const role of roles) {
    const rankedInstruments = rankInstrumentsForRole(role, query);
    if (rankedInstruments[0]) instruments[role] = rankedInstruments[0];
  }

  return { clips: picked, instruments, ranked };
}

/** Unique top clips per role so hydration can assign a different loop to each track. */
export function selectHydrationClips(
  clips: readonly MidiContentClipMeta[],
  query: StudioLibraryQuery,
  perRole = 4
): MidiContentClipMeta[] {
  const used = new Set<string>();
  const selected: MidiContentClipMeta[] = [];
  const roles = query.roles.length > 0 ? query.roles : neededLibraryRolesFromPrompt(query.prompt, query.genre);
  let seedClip: MidiContentClipMeta | undefined;
  for (const role of roles) {
    const matches = rankMidiClipsForRole(clips, role, query, seedClip);
    let taken = 0;
    for (const entry of matches) {
      if (used.has(entry.clip.id)) continue;
      used.add(entry.clip.id);
      selected.push(entry.clip);
      taken += 1;
      if (!seedClip && (role === 'drums' || role === 'chords')) seedClip = entry.clip;
      if (taken >= perRole) break;
    }
  }
  return selected;
}

function instrumentRoleHint(entry: LibraryCatalogEntry): StudioLibraryRole[] {
  const category = entry.category;
  const id = entry.definition.id.toLowerCase();
  const name = `${entry.definition.name} ${category}`.toLowerCase();
  if (category === 'Drums' || entry.definition.isPercussion || /kit|drum/.test(id)) return ['drums'];
  if (category === 'Percussion') return ['drums'];
  if (category === 'Bass' || /bass/.test(id)) return ['bass'];
  if (category === 'Synth Pad' || /pad/.test(name)) return ['pads'];
  if (category === 'Guitar' || category === 'Strings' || category === 'Ensemble') return ['support', 'chords'];
  if (category === 'Synth Lead' || category === 'Brass' || category === 'Woodwinds' || category === 'Ethnic') {
    return ['lead'];
  }
  if (category === 'Piano' || category === 'Organ' || category === 'Chromatic Percussion') return ['chords'];
  if (category === 'Indian') return /tabla|dholak|mridangam/.test(id) ? ['drums'] : ['lead'];
  if (category === 'Electronic') {
    if (/bass|808/.test(id)) return ['bass'];
    if (/kit|drum/.test(id)) return ['drums'];
    if (/pad/.test(id)) return ['pads'];
    if (/lead/.test(id)) return ['lead'];
    return ['chords'];
  }
  return ['chords'];
}

export function rankInstrumentsForRole(
  role: StudioLibraryRole,
  query: StudioLibraryQuery,
  catalog: readonly LibraryCatalogEntry[] = getLibraryCatalog()
): RankedLibraryInstrument[] {
  const tokens = promptTokens(query.prompt);
  const ranked: RankedLibraryInstrument[] = [];
  for (const entry of catalog) {
    const roles = instrumentRoleHint(entry);
    if (!roles.includes(role)) continue;
    const name = (entry.label ?? entry.definition.name).toLowerCase();
    const id = entry.definition.id.toLowerCase();
    let score = entry.definition.id.startsWith('gm-') ? 3 : 5;
    for (const token of tokens) {
      if (name.includes(token) || id.includes(token.replace(/-/g, ''))) score += 4;
    }
    if (query.genre === 'hiphop' && /808|trap|hiphop|muted|ep|piano/.test(`${id} ${name}`)) score += 3;
    if (query.genre === 'jazz' && /jazz|upright|ep|sax|brush/.test(`${id} ${name}`)) score += 3;
    if (query.genre === 'lofi' && /lofi|vinyl|felt|rhodes|tape|warm/.test(`${id} ${name}`)) score += 3;
    if (query.genre === 'cinematic' && /string|ensemble|orchestra|pad|brass/.test(`${id} ${name}`)) score += 3;
    ranked.push({
      id: entry.definition.id,
      name: entry.label ?? entry.definition.name,
      category: entry.category,
      score,
      role
    });
  }
  ranked.sort((left, right) => right.score - left.score || left.id.localeCompare(right.id));
  return ranked;
}

export function formatStudioLibraryBlock(input: {
  instrumentCount: number;
  clipCount: number;
  packVersion?: number | null;
  bundle: StudioLibraryBundle;
  installed: boolean;
}): string {
  const lines = [
    'STUDIO LIBRARY (workspace — prefer these assets over inventing MIDI or generic patches):',
    `Instruments indexed: ${input.instrumentCount}. MIDI Core ${
      input.installed ? `v${input.packVersion ?? '?'} · ${input.clipCount} clips` : 'not installed'
    }.`
  ];
  const instrumentHits = Object.values(input.bundle.instruments)
    .filter((entry): entry is RankedLibraryInstrument => Boolean(entry))
    .slice(0, 8)
    .map((entry) => `${entry.name} (${entry.id})`);
  if (instrumentHits.length > 0) {
    lines.push(`Relevant instruments: ${instrumentHits.join(', ')}.`);
  }
  const clipHits = (Object.entries(input.bundle.clips) as Array<[StudioLibraryRole, MidiContentClipMeta]>)
    .filter((entry): entry is [StudioLibraryRole, MidiContentClipMeta] => Boolean(entry[1]))
    .map(([role, clip]) => {
      const bits = [`${role}`, clip.name, `id=${clip.id}`, `${clip.bpm}bpm`];
      if (clip.key) bits.push(clip.key);
      if (clip.genre) bits.push(clip.genre);
      return `  - ${bits.join(' · ')}`;
    });
  if (clipHits.length > 0) {
    lines.push('Relevant MIDI clips:');
    lines.push(...clipHits);
  } else if (!input.installed) {
    lines.push('MIDI pack unavailable — generate MIDI as usual; still prefer indexed instrument names.');
  }
  lines.push(
    'Use searchLibraryMidi / insertLibraryMidi to place clips, and searchLibraryInstruments / setTrackInstrument to pick sounds from this catalog.'
  );
  return lines.join('\n');
}

export function queryFromProject(
  prompt: string,
  project: { bpm: number; key: string; metadata?: { style?: unknown; mood?: unknown } }
): StudioLibraryQuery {
  const fallbackStyle = typeof project.metadata?.style === 'string' ? project.metadata.style : 'lofi';
  const genre = inferStudioGenre(prompt, fallbackStyle as MusicStyle);
  const mood = typeof project.metadata?.mood === 'string' ? project.metadata.mood : 'chill';
  return {
    prompt,
    genre,
    mood,
    key: project.key,
    bpm: project.bpm,
    seed: prompt,
    roles: neededLibraryRolesFromPrompt(prompt, genre)
  };
}

export function catalogSize(): number {
  return getLibraryCatalog().length;
}
