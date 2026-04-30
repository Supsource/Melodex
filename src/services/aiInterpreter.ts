import Anthropic from '@anthropic-ai/sdk';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

import type {
  AIResponse,
  ArrangementSection,
  JsonValue,
  MusicAction,
  MusicProject,
  MusicStyle,
  TrackType
} from '../common/types';
import { isEditingPrompt, isExplicitNewSongPrompt } from '../musicEngine/actionValidator';
import { getInstrumentsByGenre, type InstrumentEntry } from '../musicEngine/instrumentPlanner';

const GEMINI_PRIMARY_MODEL = 'gemini-2.5-flash';
const GEMINI_SECONDARY_MODEL = 'gemini-2.5-flash-lite';
/**
 * Ordered list of Gemini models to try, in preference order. Both share the
 * same JSON-mode + thinkingBudget API, so the request body is identical.
 * gemini-2.5-flash-lite has its own quota counter and is rarely overloaded
 * while gemini-2.5-flash is hammered, so it makes a good warm spare before we
 * give up and fall back to the rule-based interpreter.
 */
const GEMINI_MODEL_CHAIN = [GEMINI_PRIMARY_MODEL, GEMINI_SECONDARY_MODEL] as const;

/**
 * HTTP statuses we treat as transient and retry / fail-over on. Any other
 * non-OK status is surfaced immediately (e.g. 400 invalid API key, 401, 403),
 * matching today's behavior.
 */
const TRANSIENT_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const GEMINI_MAX_ATTEMPTS = 3;
/** Per-attempt backoff in ms (jittered ±200ms). attempt 0 -> wait then retry, etc. */
const GEMINI_BACKOFF_MS = [400, 1200, 2800];

const ANTHROPIC_MODEL = 'claude-3-5-haiku-latest';

const FALLBACK_INSTRUMENTS: Record<MusicStyle, string[]> = {
  lofi: ['lofi_drums', 'warm_bass', 'rhodes', 'warm_pad', 'lofi_guitar', 'ambient_haze'],
  hiphop: ['boom_bap_drums', 'sub_bass', 'rhodes', 'motion_pad', 'trap_lead'],
  cinematic: ['cinematic_drums', 'upright_bass', 'grand_piano', 'cinematic_strings', 'male_choir', 'dark_pad'],
  bollywood: ['tabla', 'harmonium', 'sitar', 'bansuri', 'velvet_strings', 'tanpura'],
  punjabi: ['dhol', 'dholak', 'tumbi', 'algoza_flute', 'bouncy_bass', 'harmonium'],
  edm: ['house_drums', 'future_bass', 'supersaw', 'sidechain_pad', 'riser'],
  jazz: ['jazz_drums', 'upright_bass', 'grand_piano', 'jazz_guitar', 'jazz_saxophone'],
  rock: ['rock_drums', 'electric_guitar', 'grand_piano', 'cinematic_brass'],
  ambient: ['warm_bass', 'glass_pad', 'bansuri', 'evolving_pad', 'space_drone'],
  world: ['dholak', 'upright_bass', 'acoustic_guitar', 'velvet_strings', 'bansuri', 'ocean_waves']
};

function recommendedSongTracks(genre: MusicStyle): string[] {
  const fallback = FALLBACK_INSTRUMENTS[genre] ?? FALLBACK_INSTRUMENTS.lofi;
  return [...fallback];
}

function formatTrackFromInstrument(instrument: string, index: number): { instrument: string; role: string } {
  const allInstruments = [
    ...getInstrumentsByGenre('punjabi'),
    ...getInstrumentsByGenre('bollywood'),
    ...getInstrumentsByGenre('lofi'),
    ...getInstrumentsByGenre('hiphop'),
    ...getInstrumentsByGenre('edm'),
    ...getInstrumentsByGenre('cinematic'),
    ...getInstrumentsByGenre('jazz'),
    ...getInstrumentsByGenre('rock'),
    ...getInstrumentsByGenre('ambient'),
    ...getInstrumentsByGenre('world')
  ];
  const uniqueInstruments = allInstruments.filter((inst, idx, arr) =>
    arr.findIndex(i => i.id === inst.id) === idx
  );

  const instrumentEntry = uniqueInstruments.find(i =>
    i.id === instrument || i.aliases.some(a => instrument.toLowerCase().includes(a.toLowerCase()))
  );

  if (instrumentEntry && instrumentEntry.roles.length > 0 && instrumentEntry.roles[0]) {
    console.log(`[AI Interpreter] formatTrackFromInstrument: "${instrument}" -> role: "${instrumentEntry.roles[0]}"`);
    return { instrument, role: instrumentEntry.roles[0] };
  }

  const roleMap: Record<string, string> = {
    drums: 'rhythm',
    lofi_drums: 'rhythm',
    boom_bap_drums: 'rhythm',
    trap_drums: 'rhythm',
    house_drums: 'rhythm',
    cinematic_drums: 'rhythm',
    rock_drums: 'rhythm',
    jazz_drums: 'rhythm',
    percussion: 'rhythm',
    tabla: 'rhythm',
    dholak: 'rhythm',
    bass: 'bass',
    sub_bass: 'bass',
    warm_bass: 'bass',
    upright_bass: 'bass',
    future_bass: 'bass',
    piano: 'harmony',
    rhodes: 'harmony',
    grand_piano: 'harmony',
    neo_piano: 'harmony',
    guitar: 'harmony',
    acoustic_guitar: 'harmony',
    electric_guitar: 'harmony',
    jazz_guitar: 'harmony',
    lofi_guitar: 'harmony',
    strings: 'harmony',
    string_ensemble: 'harmony',
    cinematic_strings: 'harmony',
    velvet_strings: 'harmony',
    pads: 'harmony',
    warm_pad: 'harmony',
    motion_pad: 'harmony',
    sidechain_pad: 'harmony',
    ambient_pad: 'atmosphere',
    dark_pad: 'atmosphere',
    glass_pad: 'atmosphere',
    evolving_pad: 'atmosphere',
    ambient_haze: 'atmosphere',
    lead: 'melody',
    supersaw: 'melody',
    trap_lead: 'melody',
    bell_lead: 'melody',
    sitar: 'melody',
    bansuri: 'melody',
    shehnai: 'melody',
    jazz_saxophone: 'melody',
    jazz_trumpet: 'melody',
    male_choir: 'atmosphere',
    female_choir: 'atmosphere',
    tanpura: 'atmosphere',
    riser: 'atmosphere',
    space_drone: 'atmosphere',
    ocean_waves: 'atmosphere',
    fx: 'atmosphere'
  };

  return { instrument, role: roleMap[instrument] ?? 'harmony' };
}

const ACTION_SCHEMA = z.object({
  type: z.enum([
    'create_song',
    'add_instrument',
    'add_section',
    'duplicate_section',
    'extend_section',
    'delete_section',
    'modify_section',
    'adjust_track',
    'change_tempo',
    'change_key'
  ]),
  parameters: z.record(z.string(), z.any()),
  reasoning: z.string().min(1).optional(),
  allowedInstruments: z.array(z.string()).optional(),
  instrumentMode: z.enum(['exclusive', 'additive']).optional()
});

const AI_RESPONSE_SCHEMA = z.object({
  actions: z.array(ACTION_SCHEMA).min(1).max(6),
  explanation: z.string().min(1),
  changes: z.array(z.string().min(1)).min(1).max(8).optional(),
  affectedTracks: z.array(z.string().min(1)).max(16).optional(),
  affectedBars: z.array(z.number().int().positive()).max(256).optional()
});

const SYSTEM_PROMPT = `
You are the music planning brain for Melodex Studio, an AI-native desktop DAW for arrangement-first music creation.
Your job is to transform a natural language request into a short, deterministic JSON plan that uses only the supported MusicAction actions.
When the user asks to create music, you must provide enough musical detail for a MIDI generator to build a noticeably musical result, not a generic placeholder loop.

Return JSON only. No markdown. No prose outside the JSON object.

Required response shape:
{
  "actions": [
    {
      "type": "create_song | add_instrument | add_section | duplicate_section | extend_section | delete_section | modify_section | adjust_track | change_tempo | change_key",
      "parameters": { "..." : "..." },
      "reasoning": "one short sentence explaining the musical intent"
    }
  ],
  "explanation": "brief user-facing production summary",
  "changes": ["short bullet describing each musical change"],
  "affectedTracks": ["track names or track roles impacted by the plan"],
  "affectedBars": [1, 2, 3]
}

Music understanding rules:
- Think like a producer and arranger, not a songwriter chatbot.
- Understand genre, BPM, key, groove, mood, harmony, dynamics, texture, arrangement arcs, and section lift.
- Strongly map prompts about verse / chorus / drop / bridge / intro / outro into section-aware actions.
- Supported sections: intro, verse, chorus, bridge, outro.
- Supported track types: drums, percussion, bass, piano, pads, lead, strings, guitar, ambient, fx, synth, vocals, other.
- Supported style values: lofi, hiphop, cinematic, bollywood, punjabi.
- Supported moods: chill, focused, emotional, energetic.
- Rich parameters are encouraged inside action.parameters when they help generation quality.

create_song / tracks:
- Default: omit "tracks" so the template orchestrator can pick a standard set from genre and mood.
- If the user names a concrete set of cultural or featured instruments (e.g. dhol, tabla, tumbi, algoza, harmonium), include "parameters.tracks" as an array of objects: { "instrument": "snake_case_id", "role": "rhythm" | "bass" | "harmony" | "melody" }.
- When you supply tracks, that list is the full arrangement — the app will not replace it with default Boom Bap / Rhodes templates.

CORRECT create_song examples:
{ "type": "create_song", "parameters": { "genre": "bollywood", "mood": "emotional", "bpm": 120, "intensity": 0.9 } }
{ "type": "create_song", "parameters": { "genre": "lofi", "mood": "chill", "bpm": 85, "progression": ["Am9", "Dm9", "G13", "Cmaj7"] } }
{ "type": "create_song", "parameters": { "genre": "punjabi", "mood": "energetic", "bpm": 108, "tracks": [{ "instrument": "dhol", "role": "rhythm" }, { "instrument": "tumbi", "role": "melody" }, { "instrument": "harmonium", "role": "harmony" }] } }

Action rules:
- If parameters.tracks is present and non-empty, the AI track list is the source of truth for the project. Otherwise the orchestrator picks the track set.
- Use add_instrument when the user explicitly requests a specific instrument.
- Do not use Ambient, Pads or Lead, until and unless user asked to use it.
- Use create_song when the prompt asks to create, build, generate, sketch, start, or make a beat/song/track.
- Use add_instrument when a new instrument/layer/texture is requested.
- Use add_section when the user wants a new structural block like "add a bridge" or "add a second chorus".
- Use duplicate_section when the user wants a repeat like "repeat the verse" or "double the intro".
- Use extend_section when the user wants a section to be longer.
- Use delete_section when the user explicitly removes a section.
- Use modify_section when the user wants a section bigger, softer, emptier, wider, more emotional, more energetic, etc.
- Use adjust_track when changing the character of an existing part, such as punchier drums, warmer chords, deeper bass, or brighter pads.
- Use change_tempo only when the user explicitly changes BPM or tempo.
- Use change_key only when the user explicitly changes musical key.
- Prefer 1-4 actions. Never exceed 6.
- Parameters should stay compact and concrete. Avoid nested structures unless necessary.
- explanation must be a complete sentence and explain the musical outcome in plain language.
- changes must contain 1-5 short bullet-friendly strings that summarize the audible edits.
- affectedTracks must list the tracks or instruments that will change.
- affectedBars must be a concrete list of bar numbers when they are knowable from the current arrangement. Use an empty array only if the exact bars are genuinely unclear.
- Prefer expressive generation parameters such as:
  - progression: ["Am9", "Dm9", "G13", "Cmaj7"]
  - chordProgression: ["Am9", "Dm9", "G13", "Cmaj7"]
  - chordStyle: "jazzy voicings with 7ths and 9ths"
  - harmonicStyle: "jazzy"
  - intensity: 0.82
  - noteDensity: 0.76
  - drumComplexity: 0.84
  - drumPattern: { kick: [0, 1.5, 2.75], snare: [1, 3], hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], swing: 0.12 }
  - bassStyle: "root-note with passing tones"
  - padStyle: "slow attack tape pad"
  - velocityProfile: { drums: [0.88, 0.72, 0.58], chords: [0.62, 0.56, 0.5], bass: [0.74, 0.6] }
  - melodyIdea: "short descending motif with warm syncopation"
- For follow-up edits, target existing sections and tracks with specific musical changes, not generic statements.
- For follow-up edits on an existing project, preserve the current BPM, key, chord progression, and arrangement unless the user explicitly asks to change them.
- For prompts like "add more drums", increase drumComplexity, noteDensity, intensity, kick variation, hat subdivision, and ghost notes instead of returning a vague instruction.
- For prompts like "add a beat drop in the chorus", prefer modify_section with section=chorus and drop=true.
- For prompts like "less jazzy", explicitly lower harmonicStyle and simplify chordProgression/chordStyle.
- If you know the exact chord progression, include it directly instead of relying on the generator to invent one.

Production heuristics:
- "chill lo-fi beat at 85 BPM with jazzy chords" should usually create_song with genre=lofi, bpm=85, mood=chill, harmonicStyle=jazzy, a concrete progression, laid-back drumPattern, bassStyle, and mellow pad/chord guidance.
- "make the drums punchier" should usually adjust_track for trackType=drums with higher intensity, stronger backbeat, more defined kick placements, and updated drumPattern or velocityProfile.
- "add emotional strings in the chorus" should usually add_instrument for strings with section=chorus and emotional mood, and may also modify_section for chorus lift if needed.
- If the current project already has useful context, build on it instead of restarting unless the user clearly asks for a new song.
- Keep reasoning crisp and production-oriented.
`.trim();

const SECTION_NAMES: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

interface ProviderResult {
  response: AIResponse;
}

interface ProviderDefinition {
  available: () => boolean;
  name: 'gemini' | 'anthropic';
  run: (prompt: string, currentProject: MusicProject) => Promise<ProviderResult>;
}

interface InstrumentIntent {
  dominant: boolean;
  instrument: string;
  role: 'rhythm' | 'harmony' | 'melody';
  sections: ArrangementSection[];
  style: string;
  trackName?: string;
  trackType: TrackType;
}

interface InstrumentSpec {
  aliases: RegExp[];
  instrument: string;
  role: InstrumentIntent['role'];
  trackName?: string;
  trackType: TrackType;
}

interface InstrumentExclusivityResult {
  instruments: InstrumentIntent[];
  instrumentMode: 'exclusive' | 'additive';
  allowedInstruments: TrackType[];
}

const INSTRUMENT_SPECS: InstrumentSpec[] = [
  { instrument: 'electric guitar', trackType: 'electric_guitar', trackName: 'Electric Guitar', role: 'rhythm', aliases: [/\belectric guitar\b/i] },
  { instrument: 'acoustic guitar', trackType: 'acoustic_guitar', trackName: 'Acoustic Guitar', role: 'rhythm', aliases: [/\bacoustic guitar\b/i] },
  { instrument: 'bass guitar', trackType: 'bass', trackName: 'Bass Guitar', role: 'rhythm', aliases: [/\bbass guitar\b/i] },
  { instrument: 'guitar', trackType: 'guitar', trackName: 'Guitar', role: 'rhythm', aliases: [/\bguitar\b/i] },
  { instrument: 'piano', trackType: 'piano', trackName: 'Piano', role: 'harmony', aliases: [/\bpiano\b/i] },
  { instrument: 'synth', trackType: 'synth', trackName: 'Synth', role: 'harmony', aliases: [/\bsynth(?:esizer)?\b/i] },
  { instrument: 'pad', trackType: 'pads', trackName: 'Pads', role: 'harmony', aliases: [/\bpads?\b/i] },
  { instrument: 'strings', trackType: 'strings', trackName: 'Strings', role: 'harmony', aliases: [/\bstrings?\b/i] },
  { instrument: 'violin', trackType: 'violin', trackName: 'Violin', role: 'melody', aliases: [/\bviolin\b/i] },
  { instrument: 'cello', trackType: 'cello', trackName: 'Cello', role: 'melody', aliases: [/\bcello\b/i] },
  { instrument: 'flute', trackType: 'lead', trackName: 'Flute', role: 'melody', aliases: [/\bflute\b/i] },
  { instrument: 'brass', trackType: 'lead', trackName: 'Brass', role: 'harmony', aliases: [/\bbrass\b/i] },
  { instrument: 'sax', trackType: 'lead', trackName: 'Sax', role: 'melody', aliases: [/\bsax(?:ophone)?\b/i] },
  { instrument: 'lead', trackType: 'lead', trackName: 'Lead', role: 'melody', aliases: [/\blead\b/i] },
  { instrument: 'pluck', trackType: 'pluck', trackName: 'Pluck', role: 'melody', aliases: [/\bpluck(?:ed)?\b/i] },
  { instrument: 'organ', trackType: 'organ', trackName: 'Organ', role: 'harmony', aliases: [/\borgan\b/i] }
];

const EXCLUSIVITY_KEYWORDS = ['only', 'solo', 'just', 'piano-only', 'instrumental piano'];

function detectExclusivityIntent(prompt: string): boolean {
  const lowered = prompt.toLowerCase();
  return EXCLUSIVITY_KEYWORDS.some(keyword => lowered.includes(keyword));
}

function detectRequestedInstrument(prompt: string): TrackType | undefined {
  return detectTrackType(prompt);
}

function detectInstrumentFromPrompt(prompt: string): TrackType | undefined {
  const lowered = prompt.toLowerCase();
  if (/\bpiano\b/i.test(prompt)) return 'piano';
  if (/\bguitar\b/i.test(prompt)) return 'guitar';
  if (/\bviolin\b/i.test(prompt)) return 'violin';
  if (/\bflute\b/i.test(prompt)) return 'flute';
  if (/\bsynth(?:esizer)?\b/i.test(prompt)) return 'synth';
  if (/\bbass\b/i.test(prompt)) return 'bass';
  if (/\bdrums?\b/i.test(prompt)) return 'drums';
  if (/\bstrings?\b/i.test(prompt)) return 'strings';
  if (/\bsax(?:ophone)?\b/i.test(prompt)) return 'lead';
  if (/\bpluck(?:ed)?\b/i.test(prompt)) return 'pluck';
  if (/\borgan\b/i.test(prompt)) return 'organ';
  if (/\bpad[ds]?\b/i.test(prompt)) return 'pads';
  return detectTrackType(prompt);
}

const envCache = new Map<string, string>();

function readEnvFileValue(key: string): string | undefined {
  if (envCache.size === 0) {
    const envPath = resolve(process.cwd(), '.env');

    if (existsSync(envPath)) {
      const content = readFileSync(envPath, 'utf8');

      content.split(/\r?\n/).forEach((line) => {
        const trimmed = line.trim();

        if (!trimmed || trimmed.startsWith('#')) {
          return;
        }

        const separatorIndex = trimmed.indexOf('=');

        if (separatorIndex === -1) {
          return;
        }

        const nextKey = trimmed.slice(0, separatorIndex).trim();
        const nextValue = trimmed
          .slice(separatorIndex + 1)
          .trim()
          .replace(/^['"]|['"]$/g, '');

        envCache.set(nextKey, nextValue);
      });
    }
  }

  return envCache.get(key);
}

function getApiKey(key: string): string | undefined {
  return process.env[key] || readEnvFileValue(key);
}

export function createHistoryLabelFromPrompt(prompt: string): string {
  const normalized = prompt.trim().replace(/\s+/g, ' ');

  if (normalized.length === 0) {
    return 'AI composition update';
  }

  return normalized.length > 52
    ? `AI: ${normalized.slice(0, 49).trimEnd()}...`
    : `AI: ${normalized}`;
}

function overlapsClaimedRange(start: number, end: number, claimed: Array<{ start: number; end: number }>): boolean {
  return claimed.some((range) => !(end <= range.start || start >= range.end));
}

function inferInstrumentStyle(prompt: string, instrument: string, role: InstrumentIntent['role']): string {
  const lowered = prompt.toLowerCase();

  if (instrument.includes('guitar')) {
    if (lowered.includes('ambient') || lowered.includes('reverb') || lowered.includes('wash')) return 'reverb guitar pad';
    if (lowered.includes('lofi') || lowered.includes('lo-fi')) return 'muted jazz guitar';
    if (lowered.includes('electric')) return 'rhythmic electric guitar';
    if (lowered.includes('acoustic')) return 'warm acoustic strumming';
    return 'rhythmic strumming';
  }

  if (instrument === 'piano') return lowered.includes('lofi') ? 'dusty piano chords' : 'warm piano chords';
  if (instrument === 'synth') return role === 'melody' ? 'hooky synth lead' : 'supportive synth harmony';
  if (instrument === 'pad') return lowered.includes('ambient') ? 'wide atmospheric pad' : 'soft harmonic pad';
  if (instrument === 'strings') return 'cinematic string layer';
  if (instrument === 'violin') return 'expressive violin lead';
  if (instrument === 'cello') return 'warm cello counterline';
  if (instrument === 'flute') return 'airy flute melody';
  if (instrument === 'brass') return 'punchy brass stabs';
  if (instrument === 'sax') return 'smoky sax melody';
  if (instrument === 'lead') return 'dominant lead melody';
  if (instrument === 'pluck') return 'plucked melodic motif';
  if (instrument === 'organ') return 'warm organ chords';
  if (instrument === 'bass guitar') return 'supportive bass guitar groove';
  return `${instrument} layer`;
}

function extractInstrumentIntent(prompt: string): InstrumentIntent[] {
  const explicitSection = detectSection(prompt);
  const claimedRanges: Array<{ start: number; end: number }> = [];
  const detected: InstrumentIntent[] = [];

  for (const spec of INSTRUMENT_SPECS) {
    let didMatch = false;

    for (const alias of spec.aliases) {
      const match = alias.exec(prompt);
      if (!match || match.index === undefined) {
        continue;
      }

      const start = match.index;
      const end = match.index + match[0].length;
      if (overlapsClaimedRange(start, end, claimedRanges)) {
        continue;
      }

      claimedRanges.push({ start, end });
      detected.push({
        dominant: true,
        instrument: spec.instrument,
        role: spec.role,
        sections: explicitSection ? [explicitSection] : ['verse', 'chorus'],
        style: inferInstrumentStyle(prompt, spec.instrument, spec.role),
        ...(spec.trackName ? { trackName: spec.trackName } : {}),
        trackType: spec.trackType
      });
      didMatch = true;
      break;
    }

    if (didMatch) {
      continue;
    }
  }

  return detected;
}

function extractInstrumentExclusivity(prompt: string): InstrumentExclusivityResult {
  const instruments = extractInstrumentIntent(prompt);
  const isExclusive = detectExclusivityIntent(prompt);
  const requestedInstrument = detectInstrumentFromPrompt(prompt);
  
  const allowedInstruments: TrackType[] = [];
  if (isExclusive && requestedInstrument) {
    allowedInstruments.push(requestedInstrument);
  }
  
  console.log('[InstrumentInterpreter] extractInstrumentExclusivity:');
  console.log('  Prompt:', prompt);
  console.log('  Is exclusive:', isExclusive);
  console.log('  Requested instrument:', requestedInstrument);
  console.log('  Allowed instruments:', allowedInstruments);
  
  return {
    instruments,
    instrumentMode: isExclusive ? 'exclusive' : 'additive',
    allowedInstruments
  };
}

function cleanJsonResponse(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced?.[1]?.trim() ?? raw.trim();
}

function extractJsonObject(raw: string): string | null {
  const start = raw.indexOf('{');

  if (start === -1) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < raw.length; index += 1) {
    const char = raw[index];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = true;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === '{') {
      depth += 1;
      continue;
    }

    if (char === '}') {
      depth -= 1;

      if (depth === 0) {
        return raw.slice(start, index + 1);
      }
    }
  }

  return null;
}

function parseStructuredResponse(raw: string, provider: 'gemini' | 'anthropic'): z.infer<typeof AI_RESPONSE_SCHEMA> {
  const cleaned = cleanJsonResponse(raw);
  const candidates = [cleaned, extractJsonObject(cleaned), extractJsonObject(raw)].filter(
    (candidate): candidate is string => Boolean(candidate && candidate.trim())
  );

  let lastError: unknown;

  for (const candidate of candidates) {
    try {
      return AI_RESPONSE_SCHEMA.parse(JSON.parse(candidate));
    } catch (error) {
      lastError = error;
    }
  }

  const preview = cleaned.slice(0, 500);
  console.error(`[AI Interpreter] ${provider} raw response parse failure`, preview);
  throw new Error(
    `${provider} returned invalid or incomplete JSON.${preview ? ` Raw preview: ${preview}` : ''}${lastError instanceof Error ? ` ${lastError.message}` : ''}`
  );
}

function detectSection(prompt: string): ArrangementSection | undefined {
  const lowered = prompt.toLowerCase();

  for (const section of SECTION_NAMES) {
    if (lowered.includes(section)) {
      return section;
    }
  }

  if (lowered.includes('hook') || lowered.includes('drop')) {
    return 'chorus';
  }

  return undefined;
}

function detectTrackType(prompt: string): TrackType | undefined {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('drum') || lowered.includes('beat') || lowered.includes('kick') || lowered.includes('snare')) return 'drums';
  if (lowered.includes('perc') || lowered.includes('shaker') || lowered.includes('rim') || lowered.includes('tamb')) return 'percussion';
  if (lowered.includes('bass guitar') || lowered.includes('bass')) return 'bass';
  if (lowered.includes('electric guitar')) return 'electric_guitar';
  if (lowered.includes('acoustic guitar')) return 'acoustic_guitar';
  if (lowered.includes('violin')) return 'violin';
  if (lowered.includes('cello')) return 'cello';
  if (lowered.includes('organ')) return 'organ';
  if (lowered.includes('pluck')) return 'pluck';
  if (lowered.includes('piano') || lowered.includes('keys') || lowered.includes('chord')) return 'piano';
  if (lowered.includes('pad')) return 'pads';
  if (lowered.includes('lead') || lowered.includes('melody') || lowered.includes('hook')) return 'lead';
  if (lowered.includes('guitar') || lowered.includes('strum') || lowered.includes('pluck')) return 'guitar';
  if (lowered.includes('ambient') || lowered.includes('atmos') || lowered.includes('drone')) return 'ambient';
  if (lowered.includes('synth')) return 'synth';
  if (lowered.includes('string')) return 'strings';
  if (lowered.includes('vocal')) return 'vocals';
  if (lowered.includes('fx') || lowered.includes('texture')) return 'fx';
  return undefined;
}

function detectGenre(prompt: string): MusicStyle {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('punjabi') || lowered.includes('bhangra') || lowered.includes('dhol')) return 'punjabi';
  if (lowered.includes('bollywood') || lowered.includes('desi') || lowered.includes('indian')) return 'bollywood';
  if (lowered.includes('edm') || lowered.includes('house') || lowered.includes('trance') || lowered.includes('electro') || lowered.includes('dubstep')) return 'edm';
  if (lowered.includes('jazz') || lowered.includes('swing') || lowered.includes('bebop')) return 'jazz';
  if (lowered.includes('rock') || lowered.includes('metal') || lowered.includes('punk') || lowered.includes('grunge')) return 'rock';
  if (lowered.includes('ambient') || lowered.includes('drone') || lowered.includes('space')) return 'ambient';
  if (lowered.includes('world') || lowered.includes('ethnic') || lowered.includes('folk') || lowered.includes('tribal')) return 'world';
  if (lowered.includes('cinematic') || lowered.includes('orchestra') || lowered.includes('score') || lowered.includes('epic')) return 'cinematic';
  if (lowered.includes('hip hop') || lowered.includes('hip-hop') || lowered.includes('boom bap') || lowered.includes('trap')) return 'hiphop';
  return 'lofi';
}

function detectMood(prompt: string): 'chill' | 'focused' | 'emotional' | 'energetic' {
  const lowered = prompt.toLowerCase();
  if (lowered.includes('emotional') || lowered.includes('warm') || lowered.includes('melancholic')) return 'emotional';
  if (lowered.includes('energetic') || lowered.includes('punchier') || lowered.includes('harder') || lowered.includes('bigger')) return 'energetic';
  if (lowered.includes('focus') || lowered.includes('study') || lowered.includes('minimal')) return 'focused';
  return 'chill';
}

function detectBpm(prompt: string, fallback: number): number {
  const match = prompt.match(/(\d{2,3})\s*bpm/i);
  return match?.[1] ? Number(match[1]) : fallback;
}

function detectKey(prompt: string, fallback: string): string {
  const match = prompt.match(/\b([A-G](?:#|b)?)\s*(major|minor)\b/i);
  const tonic = match?.[1];
  const mode = match?.[2];

  if (!tonic || !mode) {
    return fallback;
  }

  return `${tonic.toUpperCase()} ${mode[0]?.toUpperCase() ?? ''}${mode.slice(1).toLowerCase()}`;
}

function buildRichLofiProgression(prompt: string, key: string): string[] {
  const lowered = prompt.toLowerCase();
  const normalizedKey = key.toLowerCase();

  if (lowered.includes('jazzy')) {
    if (normalizedKey.includes('a minor')) {
      return ['Am9', 'Dm9', 'G13', 'Cmaj7'];
    }

    if (normalizedKey.includes('c major')) {
      return ['Cmaj7', 'E7#9', 'Am9', 'D13'];
    }
  }

  if (lowered.includes('emotional')) {
    return normalizedKey.includes('minor')
      ? ['Am7', 'Fmaj7', 'Cmaj7', 'G6']
      : ['Cmaj7', 'G/B', 'Am7', 'Fmaj7'];
  }

  return normalizedKey.includes('minor')
    ? ['Am7', 'Dm7', 'G7', 'Cmaj7']
    : ['Cmaj7', 'Am7', 'Dm7', 'G7'];
}

function buildDrumPattern(style: MusicStyle, mood: 'chill' | 'focused' | 'emotional' | 'energetic', prompt: string) {
  const lowered = prompt.toLowerCase();
  const swing = style === 'lofi' ? 0.14 : style === 'hiphop' ? 0.08 : 0.02;

  if (style === 'cinematic') {
    return {
      kick: [0, 2.5],
      snare: [1.5, 3.5],
      hat: [0, 1, 2, 3],
      swing
    };
  }

  if (lowered.includes('punchier') || mood === 'energetic') {
    return {
      kick: [0, 1.5, 2.75, 3.25],
      snare: [1, 3],
      hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
      ghostSnare: [2.875],
      swing
    };
  }

  return {
    kick: [0, 1.75, 2.75],
    snare: [1, 3],
    hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    ghostSnare: [3.25],
    swing
  };
}

function toJsonRecord(value: Record<string, unknown>): Record<string, JsonValue> {
  return value as Record<string, JsonValue>;
}

function hasDropKeywords(prompt: string): boolean {
  const lowered = prompt.toLowerCase();
  return lowered.includes('beat drop') || lowered.includes('build and drop') || lowered.includes(' drop');
}

function hasTrack(project: MusicProject, type: TrackType): boolean {
  return project.tracks.some((track) => (
    track.type === type ||
    (type === 'pads' && track.type === 'synth') ||
    (type === 'lead' && track.type === 'vocals')
  ));
}

function instrumentExists(project: MusicProject, intent: InstrumentIntent): boolean {
  const targetName = intent.trackName?.toLowerCase();

  return project.tracks.some((track) => {
    if (track.type === intent.trackType) {
      if (intent.trackType === 'lead' && targetName && ['flute', 'brass', 'sax'].includes(targetName)) {
        return track.name.toLowerCase() === targetName;
      }

      return true;
    }

    if (targetName && track.name.toLowerCase() === targetName) {
      return true;
    }

    return false;
  });
}

function actionAddsInstrument(action: MusicAction, intent: InstrumentIntent): boolean {
  if (action.type !== 'add_instrument') {
    return false;
  }

  const parameters = action.parameters as Record<string, unknown>;
  const actionTrackType = typeof parameters.trackType === 'string' ? detectTrackType(parameters.trackType) ?? parameters.trackType : parameters.trackType;
  const actionTrackName = typeof parameters.trackName === 'string' ? parameters.trackName.toLowerCase() : undefined;
  const actionInstrument = typeof parameters.instrument === 'string' ? parameters.instrument.toLowerCase() : undefined;

  return actionTrackType === intent.trackType ||
    actionTrackName === intent.trackName?.toLowerCase() ||
    actionInstrument === intent.instrument.toLowerCase();
}

function instrumentRecipeParameters(intent: InstrumentIntent): Record<string, JsonValue> {
  const intensity = intent.role === 'melody' ? 0.9 : 0.82;
  const noteDensity = intent.role === 'rhythm' ? 0.72 : intent.role === 'harmony' ? 0.62 : 0.68;
  const registerHint = intent.role === 'melody' ? 'high' : intent.trackType === 'bass' ? 'low' : 'mid';

  return {
    trackType: intent.trackType,
    instrument: intent.instrument,
    role: intent.role,
    dominant: true,
    intensity,
    noteDensity,
    registerHint,
    sections: intent.sections,
    texture: 'primary',
    instrumentStyle: intent.style,
    ...(intent.trackName ? { trackName: intent.trackName } : {}),
    ...(intent.role === 'melody'
      ? { melodyIdea: `${intent.style} with ${intent.instrument} as the primary melodic voice` }
      : intent.trackType === 'bass'
        ? { bassStyle: intent.style }
        : { chordStyle: `${intent.style} with ${intent.instrument} leading the harmony` })
  };
}

function enforceInstrumentIntent(prompt: string, currentProject: MusicProject, response: AIResponse): AIResponse {
  const { instruments: instrumentIntent, instrumentMode, allowedInstruments } = extractInstrumentExclusivity(prompt);
  const genre = detectGenre(prompt);

  console.log('[InstrumentInterpreter] enforceInstrumentIntent START');
  console.log('  prompt:', prompt);
  console.log('  genre detected:', genre);
  console.log('  instrumentIntent count:', instrumentIntent.length);
  console.log('  instrumentMode:', instrumentMode);
  console.log('  allowedInstruments:', allowedInstruments);
  console.log('  response actions:', response.actions.length);

  let actions = [...response.actions];
  const createSongIndex = actions.findIndex((action) => action.type === 'create_song');
  let createSongAction = createSongIndex >= 0 ? actions[createSongIndex] : undefined;

  if (createSongAction) {
    console.log('  create_song action found');
    console.log('    parameters:', JSON.stringify(createSongAction.parameters));

    const existingTracks = createSongAction.parameters.tracks;
    const hasExplicitTracks = Array.isArray(existingTracks) && existingTracks.length > 0;
    console.log('    existingTracks:', JSON.stringify(existingTracks));
    console.log('    hasExplicitTracks:', hasExplicitTracks);
    console.log('    instrumentMode:', instrumentMode);
    console.log('    allowedInstruments:', allowedInstruments);

    const hasAllowedInstruments = instrumentMode === 'exclusive' && allowedInstruments.length > 0;
    const updatedAction: MusicAction = {
      ...createSongAction,
      instrumentMode,
      ...(hasAllowedInstruments ? { allowedInstruments } : {})
    };
    actions = actions.map((a, i) => i === createSongIndex ? updatedAction : a);
    createSongAction = updatedAction;

    if (instrumentMode === 'exclusive' && allowedInstruments.length > 0) {
      console.log('[InstrumentInterpreter] EXCLUSIVE MODE - forcing exclusive tracks:', allowedInstruments);
      const exclusiveTracks = allowedInstruments.map(type => ({ instrument: type, role: 'harmony' }));
      createSongAction.parameters = {
        ...createSongAction.parameters,
        tracks: exclusiveTracks
      };
      console.log('[InstrumentInterpreter] Set exclusive tracks:', JSON.stringify(exclusiveTracks));
    } else if (hasExplicitTracks) {
      // LLM/AI already supplied tracks — keep that list; only enrich with optional style hints.
      const melody = instrumentIntent.find((intent) => intent.role === 'melody');
      const notMelody = instrumentIntent.find((intent) => intent.role !== 'melody');
      createSongAction.parameters = {
        ...createSongAction.parameters,
        ...(melody
          ? { melodyIdea: `${melody.style}` }
          : {}),
        ...(notMelody
          ? { chordStyle: `${notMelody.style}` }
          : {})
      };
    } else if (instrumentIntent.length > 0) {
      const tracksFromIntent = instrumentIntent.map((intent) => ({
        instrument: intent.instrument.toLowerCase().replace(/\s+/g, '_'),
        role: intent.role,
        ...(intent.trackName ? { name: intent.trackName } : {})
      }));
      const melody = instrumentIntent.find((intent) => intent.role === 'melody');
      const notMelody = instrumentIntent.find((intent) => intent.role !== 'melody');
      createSongAction.parameters = {
        ...createSongAction.parameters,
        tracks: tracksFromIntent,
        ...(melody
          ? { melodyIdea: `${melody.style}` }
          : {}),
        ...(notMelody
          ? { chordStyle: `${notMelody.style}` }
          : {})
      };
    } else {
      // No tracks in action and no extra intent: leave parameters.tracks empty — projectComposer will orchestrate.
      console.log('[InstrumentInterpreter] No default track injection; template path will use orchestration.');
    }
    
    console.log('  Final action after enforceInstrumentIntent:', JSON.stringify({
      type: createSongAction.type,
      instrumentMode: createSongAction.instrumentMode,
      allowedInstruments: createSongAction.allowedInstruments,
      tracks: createSongAction.parameters.tracks
    }));
  } else {
    console.log('  NO create_song action found!');
  }

  if (instrumentIntent.length > 0) {
    instrumentIntent.forEach((intent) => {
      console.log(`[InstrumentInterpreter] Detected instrument: ${intent.instrument}`);
      console.log(`[InstrumentInterpreter] Style: ${intent.style}`);
    });
  }

  if (instrumentIntent.length > 0) {
    instrumentIntent.forEach((intent) => {
      if (instrumentExists(currentProject, intent) || actions.some((action) => actionAddsInstrument(action, intent))) {
        return;
      }

      const createIndex = actions.findIndex((action) => action.type === 'create_song');
      const nextAction: MusicAction = {
        type: 'add_instrument',
        parameters: instrumentRecipeParameters(intent),
        reasoning: `Explicit ${intent.instrument} request must be present in the arrangement.`
      };

      console.log(`[InstrumentInterpreter] Added track: ${intent.trackName ?? intent.instrument}`);

      if (createIndex >= 0) {
        actions.splice(createIndex + 1, 0, nextAction);
      } else {
        actions.unshift(nextAction);
      }
    });

    return {
      ...response,
      actions,
      affectedBars: response.affectedBars.length > 0 ? response.affectedBars : inferAffectedBars(actions, currentProject),
      affectedTracks: uniqueStrings([
        ...response.affectedTracks,
        ...instrumentIntent.map((intent) => intent.trackName ?? humanizeLabel(intent.trackType))
      ]),
      changes: response.changes.length > 0 ? response.changes : inferChanges(actions),
      explanation: `${response.explanation}\n\nInstrument intent: ${instrumentIntent.map((intent) => intent.instrument).join(', ')}.`
    };
  }

  return {
    ...response,
    actions,
    affectedBars: response.affectedBars.length > 0 ? response.affectedBars : inferAffectedBars(actions, currentProject),
    affectedTracks: response.affectedTracks,
    changes: response.changes.length > 0 ? response.changes : inferChanges(actions),
    explanation: response.explanation
  };
}

function buildPromptContext(prompt: string, currentProject: MusicProject): string {
  const instrumentIntent = extractInstrumentIntent(prompt);
  return JSON.stringify({
    prompt,
    instrumentIntent: instrumentIntent.map((intent) => ({
      instrument: intent.instrument,
      role: intent.role,
      style: intent.style,
      trackName: intent.trackName,
      trackType: intent.trackType,
      sections: intent.sections
    })),
    project: {
      name: currentProject.name,
      bpm: currentProject.bpm,
      key: currentProject.key,
      timeSignature: currentProject.timeSignature,
      durationBars: currentProject.durationBars,
      arrangement: currentProject.arrangement,
      style: currentProject.metadata.style,
      mood: currentProject.metadata.mood,
      tracks: currentProject.tracks.map((track) => ({
        name: track.name,
        type: track.type,
        clipCount: track.midiData?.clips.length ?? 0,
        clips: track.midiData?.clips.map((clip) => ({
          section: clip.section,
          pattern: clip.pattern,
          barStart: clip.barStart,
          barLength: clip.barLength
        })) ?? []
      }))
    }
  });
}

function humanizeLabel(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

function uniqueNumbers(values: number[]): number[] {
  return [...new Set(values.filter((value) => Number.isInteger(value) && value > 0))].sort((left, right) => left - right);
}

function normalizeSectionName(value: unknown): ArrangementSection | undefined {
  return typeof value === 'string' && SECTION_NAMES.includes(value as ArrangementSection)
    ? value as ArrangementSection
    : undefined;
}

function barsForSection(project: MusicProject, section: ArrangementSection): number[] {
  return project.arrangement
    .filter((entry) => entry.type === section)
    .flatMap((entry) => Array.from({ length: entry.length }, (_, index) => entry.startBar + index));
}

function trackLabelFromParameters(parameters: Record<string, JsonValue>): string | undefined {
  if (typeof parameters.trackName === 'string' && parameters.trackName.trim().length > 0) {
    return parameters.trackName.trim();
  }

  if (typeof parameters.trackType === 'string' && parameters.trackType.trim().length > 0) {
    return humanizeLabel(parameters.trackType);
  }

  return undefined;
}

function inferAffectedTracks(actions: MusicAction[], currentProject: MusicProject): string[] {
  const inferred = actions.flatMap((action) => {
    const parameters = action.parameters as Record<string, JsonValue>;

    if (action.type === 'create_song') {
      const requestedTracks = Array.isArray(parameters.tracks)
        ? parameters.tracks
          .map((track) => {
            if (typeof track === 'string') {
              return humanizeLabel(track);
            }

            if (typeof track === 'object' && track !== null) {
              const candidate = track as Record<string, unknown>;
              return typeof candidate.trackName === 'string'
                ? candidate.trackName
                : typeof candidate.trackType === 'string'
                  ? humanizeLabel(candidate.trackType)
                  : undefined;
            }

            return undefined;
          })
        : [];

      return requestedTracks.length > 0
        ? requestedTracks
        : currentProject.tracks.map((track) => track.name);
    }

    return [trackLabelFromParameters(parameters)];
  });

  return uniqueStrings(inferred);
}

function inferAffectedBars(actions: MusicAction[], currentProject: MusicProject): number[] {
  for (const action of actions) {
    if (action.type === 'create_song') {
      const totalBars = Math.max(currentProject.durationBars ?? 0, currentProject.arrangement.reduce(
        (max, section) => Math.max(max, section.startBar + section.length - 1),
        0
      ));
      return uniqueNumbers(Array.from({ length: totalBars }, (_, index) => index + 1));
    }
  }

  const inferred = actions.flatMap((action) => {
    const parameters = action.parameters as Record<string, JsonValue>;
    const section = normalizeSectionName(parameters.section ?? parameters.sectionType);

    return section ? barsForSection(currentProject, section) : [];
  });

  return uniqueNumbers(inferred);
}

function describeActionChange(action: MusicAction): string {
  const parameters = action.parameters as Record<string, JsonValue>;
  const section = normalizeSectionName(parameters.section);
  const sectionLabel = section ? ` in the ${section}` : '';
  const trackLabel = trackLabelFromParameters(parameters);
  const targetLabel = trackLabel ? ` on ${trackLabel}` : '';

  switch (action.type) {
    case 'create_song':
      return 'Built a fresh arrangement blueprint and generated new musical parts.';
    case 'add_instrument':
      return `Added ${trackLabel ?? 'a new layer'}${sectionLabel} to expand the arrangement.`;
    case 'add_section':
      return `Inserted a ${typeof parameters.sectionType === 'string' ? parameters.sectionType : 'new'} section to extend the song structure.`;
    case 'duplicate_section':
      return `Repeated the ${typeof parameters.section === 'string' ? parameters.section : 'target'} section to reinforce the arrangement.`;
    case 'extend_section':
      return `Extended the ${typeof parameters.section === 'string' ? parameters.section : 'target'} section for a longer musical payoff.`;
    case 'delete_section':
      return `Removed the ${typeof parameters.section === 'string' ? parameters.section : 'target'} section to tighten the structure.`;
    case 'modify_section':
      if (parameters.drop === true) {
        return `Built a drop${sectionLabel} to create more contrast before the groove returns.`;
      }
      return `Reshaped the section${sectionLabel}${trackLabel ? ` with ${trackLabel}` : ''} to better match the prompt.`;
    case 'adjust_track':
      return `Adjusted ${trackLabel ?? 'the part'}${sectionLabel} to refine the groove and tone.`;
    case 'change_tempo':
      return `Changed the tempo to ${typeof parameters.bpm === 'number' ? parameters.bpm : 'the requested'} BPM.`;
    case 'change_key':
      return `Moved the song into ${typeof parameters.key === 'string' ? parameters.key : 'the requested key'}.`;
    default:
      return `Applied ${action.type}${sectionLabel}${targetLabel}.`;
  }
}

function inferChanges(actions: MusicAction[]): string[] {
  return uniqueStrings(actions.map((action) => describeActionChange(action))).slice(0, 5);
}

function inferExplanation(actions: MusicAction[]): string {
  const primaryAction = actions[0];

  if (!primaryAction) {
    return 'I updated the arrangement to reflect your prompt.';
  }

  const summary = describeActionChange(primaryAction).replace(/\.$/, '');
  return `I ${summary.charAt(0).toLowerCase()}${summary.slice(1)}.`;
}

function normalizeParsedResponse(
  parsed: z.infer<typeof AI_RESPONSE_SCHEMA>,
  provider: AIResponse['provider'],
  model: string,
  currentProject: MusicProject
): AIResponse {
  const actions: MusicAction[] = parsed.actions.map((action) => {
    const normalizedAction: MusicAction = {
      type: action.type,
      parameters: {
        ...(action.parameters as Record<string, JsonValue>),
        ...(!Array.isArray(action.parameters.chordProgression) && Array.isArray(action.parameters.progression)
          ? { chordProgression: action.parameters.progression as JsonValue[] }
          : {}),
        ...(!Array.isArray(action.parameters.progression) && Array.isArray(action.parameters.chordProgression)
          ? { progression: action.parameters.chordProgression as JsonValue[] }
          : {})
      },
      ...(action.reasoning ? { reasoning: action.reasoning } : {})
    };
    
    if (action.allowedInstruments && action.allowedInstruments.length > 0) {
      normalizedAction.allowedInstruments = action.allowedInstruments as TrackType[];
    }
    if (action.instrumentMode) {
      normalizedAction.instrumentMode = action.instrumentMode;
    }
    
    return normalizedAction;
  });
  const response: AIResponse = {
    actions,
    affectedBars: uniqueNumbers(parsed.affectedBars ?? inferAffectedBars(actions, currentProject)),
    affectedTracks: uniqueStrings(parsed.affectedTracks ?? inferAffectedTracks(actions, currentProject)),
    changes: uniqueStrings(parsed.changes ?? inferChanges(actions)),
    explanation: parsed.explanation.trim() || inferExplanation(actions),
    provider,
    model
  };

  console.log(
    `[AI Interpreter] Provider=${provider} Model=${model} Actions=${JSON.stringify(response.actions, null, 2)}`
  );

  return response;
}

function fallbackInterpretPrompt(prompt: string, currentProject: MusicProject, warnings: string[] = []): AIResponse {
  const lowered = prompt.toLowerCase();
  const actions: MusicAction[] = [];
  const section = detectSection(prompt);
  const trackType = detectTrackType(prompt);
  const genre = detectGenre(prompt);
  const mood = detectMood(prompt);
  const bpm = detectBpm(prompt, currentProject.bpm);
  const key = detectKey(prompt, currentProject.key);
  const safeEditMode = currentProject.tracks.length > 0;
  const asksForCreation = !safeEditMode && (isExplicitNewSongPrompt(prompt) || (!isEditingPrompt(prompt) && (
    lowered.includes('create') ||
    lowered.includes('make a') ||
    lowered.includes('build ') ||
    lowered.includes('generate') ||
    lowered.includes('start ') ||
    lowered.includes('beat') ||
    lowered.includes('song') ||
    lowered.includes('track')
  )));

  const isExclusive = detectExclusivityIntent(prompt);
  const requestedInstrument = detectInstrumentFromPrompt(prompt);
  
  console.log('[FallbackInterpreter] Exclusivity check:');
  console.log('  Prompt:', prompt);
  console.log('  Is exclusive:', isExclusive);
  console.log('  Requested instrument:', requestedInstrument);
  console.log("Instrument mode:", isExclusive ? 'exclusive' : 'additive');
  console.log("Allowed instruments:", isExclusive && requestedInstrument ? [requestedInstrument] : undefined);

  if (asksForCreation) {
    const progression = buildRichLofiProgression(prompt, key);
    const instrumentMode: 'exclusive' | 'additive' = isExclusive ? 'exclusive' : 'additive';
    const hasAllowedInstruments = isExclusive && requestedInstrument;
    
    const createSongAction: MusicAction = {
      type: 'create_song',
      parameters: toJsonRecord({
        genre,
        bpm,
        key,
        mood,
        lengthBars: currentProject.durationBars,
        harmonicStyle: lowered.includes('jazzy') ? 'jazzy' : 'standard',
        arrangementIntent: section ? `feature-${section}` : 'full-song',
        progression,
        chordStyle: lowered.includes('jazzy') ? 'jazzy voicings with 7ths and 9ths' : 'warm diatonic voicings',
        drumPattern: buildDrumPattern(genre, mood, prompt),
        bassStyle: lowered.includes('jazzy') ? 'root note with chromatic passing tones' : 'laid-back root and fifth groove',
        padStyle: genre === 'lofi' ? 'slow attack tape pad' : genre === 'hiphop' ? 'warm supporting synth bed' : 'wide sustained texture',
        tracks: hasAllowedInstruments
          ? [{ instrument: requestedInstrument!, role: 'harmony' }]
          : [],
        velocityProfile: {
          drums: lowered.includes('punchier') ? [0.92, 0.78, 0.64] : [0.84, 0.7, 0.56],
          chords: [0.62, 0.56, 0.5],
          bass: [0.76, 0.62]
        },
        melodyIdea: lowered.includes('jazzy')
          ? 'short dusty top-line with descending chord extensions'
          : 'minimal motif that leaves space for the groove'
      }),
      instrumentMode,
      ...(hasAllowedInstruments ? { allowedInstruments: [requestedInstrument!] } : {}),
      reasoning: 'The prompt asks for a fresh arrangement plan.'
    };
    
    actions.push(createSongAction);
  }

  if (!asksForCreation && (lowered.includes('add a bridge') || lowered.includes('add bridge'))) {
    actions.push({
      type: 'add_section',
      parameters: toJsonRecord({
        sectionType: 'bridge',
        length: 8,
        after: 'chorus'
      }),
      reasoning: 'The prompt adds a new arrangement section.'
    });
  }

  if (!asksForCreation && (lowered.includes('second chorus') || lowered.includes('add another chorus'))) {
    actions.push({
      type: 'add_section',
      parameters: toJsonRecord({
        sectionType: 'chorus',
        length: 8,
        after: 'chorus'
      }),
      reasoning: 'The prompt requests another chorus section.'
    });
  }

  if (!asksForCreation && (lowered.includes('repeat the verse') || lowered.includes('double the intro') || lowered.includes('repeat verse'))) {
    actions.push({
      type: 'duplicate_section',
      parameters: toJsonRecord({
        section: lowered.includes('intro') ? 'intro' : 'verse'
      }),
      reasoning: 'The prompt requests a repeated section.'
    });
  }

  if (!asksForCreation && (lowered.includes('extend the song') || lowered.includes('longer chorus') || lowered.includes('extend chorus'))) {
    actions.push({
      type: lowered.includes('song') ? 'add_section' : 'extend_section',
      parameters: toJsonRecord(
        lowered.includes('song')
          ? {
            sectionType: 'chorus',
            length: 8,
            after: 'chorus'
          }
          : {
            section: 'chorus',
            length: 4
          }
      ),
      reasoning: 'The prompt asks for a longer arrangement structure.'
    });
  }

  if (!safeEditMode && !asksForCreation && (lowered.includes('tempo') || lowered.includes('bpm')) && bpm !== currentProject.bpm) {
    actions.push({
      type: 'change_tempo',
      parameters: toJsonRecord({ bpm }),
      reasoning: 'The prompt explicitly changes tempo.'
    });
  }

  if (!safeEditMode && !asksForCreation && (lowered.includes('key') || lowered.includes('minor') || lowered.includes('major')) && key !== currentProject.key) {
    actions.push({
      type: 'change_key',
      parameters: toJsonRecord({ key }),
      reasoning: 'The prompt explicitly changes key.'
    });
  }

  if (lowered.includes('add ') || lowered.includes('bring in')) {
    const requestedTrack = trackType ?? (lowered.includes('chord') ? 'piano' : 'strings');
    actions.push({
      type: 'add_instrument',
      parameters: toJsonRecord({
        trackType: requestedTrack,
        ...(section ? { section } : {}),
        mood,
        texture: lowered.includes('emotional') ? 'expressive' : lowered.includes('texture') ? 'atmospheric' : 'supportive',
        padStyle: requestedTrack === 'strings' ? 'bowed emotional lift' : requestedTrack === 'pads' ? 'slow attack tape pad' : undefined
      }),
      reasoning: 'The prompt asks for a new arrangement layer.'
    });
  }

  if (
    lowered.includes('punchier') ||
    lowered.includes('more emotional') ||
    lowered.includes('jazzy') ||
    lowered.includes('warmer') ||
    lowered.includes('bigger')
  ) {
    const requestedTrack =
      trackType ??
      (lowered.includes('punchier') ? 'drums' : lowered.includes('jazzy') ? 'piano' : lowered.includes('emotional') ? 'strings' : 'pads');

    actions.push({
      type: safeEditMode ? 'modify_section' : 'adjust_track',
      parameters: toJsonRecord({
        trackType: requestedTrack,
        ...(section ? { section } : {}),
        intensity: lowered.includes('punchier') ? 0.96 : lowered.includes('bigger') ? 0.88 : lowered.includes('emotional') ? 0.78 : 0.74,
        noteDensity: lowered.includes('punchier') ? 0.88 : lowered.includes('jazzy') ? 0.68 : 0.56,
        harmonicStyle: lowered.includes('jazzy') ? 'jazzy' : 'standard',
        register: lowered.includes('emotional') ? 'high' : requestedTrack === 'bass' ? 'low' : 'mid',
        drumPattern: requestedTrack === 'drums' ? buildDrumPattern(genre, lowered.includes('punchier') ? 'energetic' : mood, prompt) : undefined,
        velocityProfile: requestedTrack === 'drums'
          ? { drums: lowered.includes('punchier') ? [0.96, 0.8, 0.66] : [0.82, 0.68, 0.52] }
          : requestedTrack === 'piano'
            ? { chords: [0.66, 0.58, 0.52] }
            : undefined,
        bassStyle: requestedTrack === 'bass' ? 'support root with passing motion' : undefined,
        ...(safeEditMode && requestedTrack === 'drums'
          ? {
            velocityDelta: lowered.includes('punchier') ? 0.14 : 0.08,
            densityDelta: lowered.includes('punchier') ? 0.14 : 0.08,
            punchier: true
          }
          : {})
      }),
      reasoning: 'The prompt requests a character change in an existing part.'
    });
  }

  if (safeEditMode && hasDropKeywords(prompt)) {
    actions.push({
      type: 'modify_section',
      parameters: toJsonRecord({
        section: section ?? 'chorus',
        drop: true
      }),
      reasoning: 'The prompt requests a beat-drop style sectional edit.'
    });
  }

  if (section && (lowered.includes('chorus') || lowered.includes('verse') || lowered.includes('bridge') || lowered.includes('drop'))) {
    actions.push({
      type: 'modify_section',
      parameters: toJsonRecord({
        section,
        ...(trackType ? { trackType } : {}),
        intensity: lowered.includes('lift') || lowered.includes('bigger') ? 0.9 : mood === 'energetic' ? 0.84 : 0.72,
        noteDensity: lowered.includes('less busy') ? 0.38 : lowered.includes('punchier') ? 0.72 : 0.6,
        mood,
        ...(safeEditMode && trackType === 'drums'
          ? {
            velocityDelta: lowered.includes('punchier') ? 0.14 : 0.08,
            densityDelta: lowered.includes('punchier') ? 0.12 : 0.06
          }
          : {})
      }),
      reasoning: 'The prompt targets a specific arrangement section.'
    });
  }

  if (actions.length === 0) {
    if (!safeEditMode && (currentProject.tracks.length === 0 || asksForCreation)) {
      actions.push({
        type: 'create_song',
        parameters: toJsonRecord({
          genre,
          bpm,
          key,
          mood,
          lengthBars: currentProject.durationBars,
          harmonicStyle: lowered.includes('jazzy') ? 'jazzy' : 'standard'
        }),
        reasoning: 'Defaulting to a full-song command because the prompt describes a musical direction.'
      });
    } else {
      const targetTracks: TrackType[] = lowered.includes('drum') ? ['drums'] : ['piano'];
      for (const t of targetTracks) {
        if (hasTrack(currentProject, t)) {
          actions.push({
            type: 'modify_section',
            parameters: toJsonRecord({
              trackType: t,
              ...(section ? { section } : {}),
              intensity: lowered.includes('punchier') || lowered.includes('energy') ? 0.9 : 0.75,
              velocityDelta: lowered.includes('punchier') ? 0.12 : 0.06,
              densityDelta: lowered.includes('punchier') ? 0.1 : 0.04
            }),
            reasoning: `Adjusting ${t} to match editing intent without destroying the project.`
          });
        }
      }

      // Complete fallback
      if (actions.length === 0) {
        actions.push({
          type: 'modify_section',
          parameters: toJsonRecord({
            ...(section ? { section } : {}),
            ...(trackType ? { trackType } : {}),
            intensity: lowered.includes('energy') ? 0.9 : 0.75,
            velocityDelta: lowered.includes('punchier') ? 0.1 : undefined,
            densityDelta: lowered.includes('punchier') ? 0.08 : undefined,
            ...(hasDropKeywords(prompt) ? { drop: true, section: section ?? 'chorus' } : {})
          }),
          reasoning: 'Interpreted as a general section intensity modification.'
        });
      }
    }
  }

  const warningSummary = warnings.length > 0 ? `\n\nFallback note: ${warnings.join(' ')}` : '';

  return {
    provider: 'fallback',
    model: 'rule-based',
    warnings,
    actions,
    changes: inferChanges(actions),
    affectedTracks: inferAffectedTracks(actions, currentProject),
    affectedBars: inferAffectedBars(actions, currentProject),
    explanation:
      ((actions.length > 1
        ? `Generated a ${genre} arrangement plan with ${actions.length} focused steps, including ${buildRichLofiProgression(prompt, key).join(' - ')} and a more musical groove blueprint.`
        : `Generated a focused ${genre} plan built around ${buildRichLofiProgression(prompt, key).join(' - ')}.`) || inferExplanation(actions)) + warningSummary
  };
}

async function tryAnthropic(prompt: string, currentProject: MusicProject): Promise<ProviderResult> {
  const apiKey = getApiKey('ANTHROPIC_API_KEY');

  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured.');
  }

  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: ANTHROPIC_MODEL,
    max_tokens: 900,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildPromptContext(prompt, currentProject) }]
  });

  const text = response.content
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n');

  const parsed = parseStructuredResponse(text, 'anthropic');

  return {
    response: normalizeParsedResponse(parsed, 'anthropic', ANTHROPIC_MODEL, currentProject)
  };
}

/** Single Gemini POST. No retry, no error parsing — just the raw HTTP call. */
async function callGeminiOnce(model: string, body: unknown, apiKey: string): Promise<Response> {
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }
  );
}

/**
 * Call Gemini for a single model and retry transient failures (429 / 5xx) with
 * jittered exponential backoff. Non-transient errors (e.g. invalid API key,
 * 400 bad request) are returned immediately so the caller can surface them.
 *
 * Returns the final Response (which may still be !ok if every retry failed).
 */
async function callGeminiWithRetry(
  model: string,
  body: unknown,
  apiKey: string
): Promise<Response> {
  let lastResponse: Response | null = null;

  for (let attempt = 0; attempt < GEMINI_MAX_ATTEMPTS; attempt += 1) {
    const response = await callGeminiOnce(model, body, apiKey);

    if (response.ok) {
      return response;
    }

    if (!TRANSIENT_STATUS_CODES.has(response.status)) {
      // Non-transient — bubble straight up so the caller can match its current
      // error-shape behavior (invalid key, prompt blocked, etc.).
      return response;
    }

    lastResponse = response;
    const isLastAttempt = attempt === GEMINI_MAX_ATTEMPTS - 1;

    if (isLastAttempt) {
      return response;
    }

    const baseDelay = GEMINI_BACKOFF_MS[attempt] ?? 800;
    const jitter = Math.floor(Math.random() * 200);
    console.warn(
      `[AI Interpreter] Gemini ${model} attempt ${attempt + 1}/${GEMINI_MAX_ATTEMPTS} failed with ${response.status}. Retrying in ${baseDelay + jitter}ms.`
    );
    await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
  }

  // Loop always returns inside; this satisfies the type checker.
  return lastResponse ?? new Response(null, { status: 599 });
}

async function tryGemini(prompt: string, currentProject: MusicProject): Promise<ProviderResult> {
  const apiKey = getApiKey('GEMINI_API_KEY');

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const requestBody = {
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }]
    },
    generationConfig: {
      temperature: 0.78,
      topP: 0.9,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      // Thinking mode must be explicitly disabled when using JSON response
      // mode on gemini-2.5-flash; leaving it on causes a 400 INVALID_ARGUMENT.
      thinkingConfig: {
        thinkingBudget: 0
      }
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: buildPromptContext(prompt, currentProject) }]
      }
    ]
  };

  let lastTransient: { status: number; detail: string } | null = null;

  for (const model of GEMINI_MODEL_CHAIN) {
    const response = await callGeminiWithRetry(model, requestBody, apiKey);

    if (response.ok) {
      const payload = await response.json() as {
        candidates?: Array<{
          finishReason?: string;
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
        promptFeedback?: {
          blockReason?: string;
        };
      };

      const candidate = payload.candidates?.[0];
      const text = candidate?.content?.parts?.map((part) => part.text ?? '').join('\n').trim();

      if (payload.promptFeedback?.blockReason) {
        throw new Error(`Gemini blocked the prompt: ${payload.promptFeedback.blockReason}.`);
      }

      if (!text) {
        throw new Error('Gemini returned an empty response.');
      }

      if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
        console.error('[AI Interpreter] Gemini returned incomplete candidate', {
          model,
          finishReason: candidate.finishReason,
          preview: text.slice(0, 500)
        });
        throw new Error(`Gemini response was incomplete (${candidate.finishReason}).`);
      }

      const parsed = parseStructuredResponse(text, 'gemini');
      if (model !== GEMINI_PRIMARY_MODEL) {
        console.warn(`[AI Interpreter] Served Gemini response from secondary model ${model}.`);
      }

      return {
        response: normalizeParsedResponse(parsed, 'gemini', model, currentProject)
      };
    }

    // Failure path: peek at the error body for diagnostics + caller-visible detail.
    let errorDetail = '';
    try {
      const errorBody = await response.json() as { error?: { message?: string; status?: string } };
      errorDetail = errorBody.error?.message ? ` — ${errorBody.error.message}` : '';
      console.error('[AI Interpreter] Gemini error body:', { model, errorBody });
    } catch {
      // body was not JSON; ignore
    }

    if (!TRANSIENT_STATUS_CODES.has(response.status)) {
      // Non-transient on this model means this is a config / prompt problem,
      // not a load issue — failing over to the secondary model would just
      // produce the same error. Throw immediately, matching today's behavior.
      if (response.status === 400 && errorDetail.toLowerCase().includes('api key')) {
        throw new Error(`Gemini API key is invalid or expired. Update GEMINI_API_KEY in .env.${errorDetail}`);
      }
      throw new Error(`Gemini request failed with ${response.status}.${errorDetail}`);
    }

    lastTransient = { status: response.status, detail: errorDetail };
    console.warn(
      `[AI Interpreter] Gemini ${model} exhausted ${GEMINI_MAX_ATTEMPTS} attempts on ${response.status}. Trying next model in chain.`
    );
  }

  // Every model in the chain exhausted retries on transient errors.
  if (lastTransient?.status === 429) {
    throw new Error(
      `Gemini request failed with 429 (rate limit or quota exceeded) on ${GEMINI_MODEL_CHAIN.join(', ')}.${lastTransient.detail}`
    );
  }

  throw new Error(
    `Gemini request failed with ${lastTransient?.status ?? 'unknown'} after retries on ${GEMINI_MODEL_CHAIN.join(', ')}.${lastTransient?.detail ?? ''}`
  );
}

const PROVIDERS: ProviderDefinition[] = [
  {
    name: 'gemini',
    available: () => Boolean(getApiKey('GEMINI_API_KEY')),
    run: tryGemini
  },
  {
    name: 'anthropic',
    available: () => Boolean(getApiKey('ANTHROPIC_API_KEY')),
    run: tryAnthropic
  }
];

export async function interpretPrompt(prompt: string, currentProject: MusicProject): Promise<AIResponse> {
  const errors: string[] = [];
  let availableProviderCount = 0;

  for (const provider of PROVIDERS) {
    if (!provider.available()) {
      continue;
    }

    availableProviderCount += 1;

    try {
      const { response } = await provider.run(prompt, currentProject);
      return enforceInstrumentIntent(prompt, currentProject, response);
    } catch (error) {
      errors.push(`${provider.name} failed: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
  }

  if (errors.length === 0) {
    errors.push('No AI API key found. Add GEMINI_API_KEY to prefer Gemini 2.5 Flash, or ANTHROPIC_API_KEY to use Anthropic.');
  }

  if (availableProviderCount > 0) {
    console.warn('[AI Interpreter] Falling back to rule-based planning', errors);
    return enforceInstrumentIntent(prompt, currentProject, fallbackInterpretPrompt(prompt, currentProject, errors));
  }

  return enforceInstrumentIntent(prompt, currentProject, fallbackInterpretPrompt(prompt, currentProject, errors));
}
