import Anthropic from '@anthropic-ai/sdk';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

import type {
  AIResponse,
  AiPlannerProvider,
  ArrangementSection,
  JsonValue,
  MusicAction,
  MusicProject,
  MusicStyle,
  TrackType
} from '../common/types';
import { isEditingPrompt, isExplicitNewSongPrompt } from '../musicEngine/actionValidator';
import { validateAndExpandMusicPlansActions } from './musicPlan';
import {
  applyFollowUpIntent,
  extractCurrentUserRequest,
  type FollowUpContext,
} from './chatSession';
import {
  applyClarificationResponse,
  barsFromRange,
  clarificationExplanation,
  isAmbiguousEditPrompt,
  readAllowedBarRange,
} from './editPlan';
import { buildInterpreterProjectContext } from './interpreterProjectContext';
import {
  contextualIntentToAction,
  parseContextualEditIntent,
} from './musicalEditContext';
import {
  humanizeLabel,
  normalizeInstrumentActionParameters,
  resolveTrackReferenceFromParameters,
} from '../musicEngine/trackReference';

const GEMINI_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'] as const;
const DEFAULT_OPENAI_MODELS = ['gpt-4o-mini', 'gpt-4o'] as const;
const EXPERIENTIAL_OPENAI_MODELS = ['gpt-6-astra'] as const;
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const EXPERIENTIAL_BASE_URL = 'https://api.experientiallabs.ai/v1';
const ANTHROPIC_MODEL = 'claude-3-5-haiku-latest';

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
  actions: z.array(ACTION_SCHEMA).min(0).max(6),
  explanation: z.string().min(1),
  changes: z.array(z.string().min(1)).max(8).optional(),
  affectedTracks: z.array(z.string().min(1)).max(16).optional(),
  affectedBars: z.array(z.number().int().positive()).max(256).optional(),
  warnings: z.array(z.string()).optional()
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
      "reasoning": "one short user-safe rationale, e.g. Adds harmonic support to make the chorus feel fuller."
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
- Supported sections: intro, verse, chorus, bridge, outro, build, break.
- Supported moods: chill, focused, emotional, energetic.
- The MIDI engine translates your plan mechanically — it must not invent harmony if you omit it.

IMPORTANT — EVERY create_song MUST set parameters.musicPlan (strict JSON validated by the app). Required fields inside musicPlan:
- tempo (number BPM), key (string, e.g. "A Minor"),
- genre (string: lofi, hiphop, cinematic, jazz, bollywood, edm, rock, ambient, world — pick one),
- mood (exactly one of chill | focused | emotional | energetic),
- optional durationMinutes (number): when the user asks for runtime (e.g. 3–4 minutes, two minutes). If omitted and the sketch is tiny, bar counts are stretched toward ~3 minutes of material at this tempo — still provide a sane section blueprint.
- structure: ordered array of { "section": "intro|verse|chorus|bridge|outro|build|break", "bars": number, optional "behavior": "minimal|full|groove|empty..." },
- harmony: { "progression": string[] chord symbols — min length 1, "rhythmPattern": short rhythm label e.g. "syncopated", optional "voicingMotion": "smooth" | "open" | "cluster" (piano chord spacing / voice-leading feel) },
- optional expressive: { optional "melodicContour": "ascending"|"descending"|"arch"|"wave", "melodicRole": "hook"|"answer"|"counter"|"ambient", "chordToneBias": 0–1, "phraseLengthBars": 2 or 4, "repetitionVsVariation": 0–1 (high = return verse hook in chorus), "dynamicArc": "lift_to_chorus"|"flat"|"crescendo" } — use for memorable, beautiful MIDI (hooks, contour, dynamics).
- tracks: non-empty array; each element is ONE of:
    { "type": "drums", optional "pattern" string, optional "density" 0–1, optional "instrumentHint" e.g. "vinylKit"|"dustyDrums"|"trapKit"|"boomBapKit"|"houseKit"|"jazzBrushKit" },
    { "type": "bass", optional "style" string, optional "sync" string (e.g. "kick"), optional "instrumentHint" e.g. "lofiSubBass"|"warmTapeBass"|"808Bass"|"uprightBass"|"sawBass" },
    { "type": "chords", optional "voicing" string, optional "instrumentHint" e.g. "rhodes"|"feltPiano"|"grandPiano"|"hiphopKeys"|"organ"|"guitar_jazz" },
    { "type": "pads", optional "instrumentHint" e.g. "warmPad"|"tapePad"|"darkTrapPad"|"sidechainPad"|"atmosPad", optional "density" 0–1 },
    { "type": "melody", optional "presence" string, optional "target" string (e.g. "chord tones"), optional "instrumentHint" e.g. "softLead"|"bellLead"|"saxophone"|"supersawLead" }
Vary instrumentHint by genre — do NOT always pick rhodes+vinylKit. Lofi pool: vinylKit/dustyDrums, lofiSubBass/warmTapeBass, rhodes/feltPiano, warmPad/tapePad. Hiphop: trapKit/boomBapKit, 808Bass, hiphopKeys, darkTrapPad. EDM: houseKit, sawBass, supersawLead, sidechainPad. Jazz: jazzBrushKit, uprightBass, jazzPiano/saxophone.
Default lofi / chill beat orchestration: drums, bass, chords, pads — do NOT include melody/lead unless the user asks for a lead, melody, hook, solo, or named melodic instrument.
For other genres, include melody when the musical intent needs a lead line.
Include drums, bass, chords, pads, and (when appropriate) melody — be specific (densities, styles, rhythmic intent, instrumentHint).

CORRECT sketch (lofi — no lead):
{ "type": "create_song", "parameters": { "musicPlan": {
  "tempo": 85,
  "key": "A minor",
  "genre": "lofi",
  "mood": "chill",
  "durationMinutes": 3.5,
  "structure": [
    { "section": "intro", "bars": 4, "behavior": "minimal" },
    { "section": "verse", "bars": 12, "behavior": "groove" },
    { "section": "chorus", "bars": 12, "behavior": "full" }
  ],
  "harmony": { "progression": ["Am9", "Dm9", "G13", "Cmaj7"], "rhythmPattern": "syncopated", "voicingMotion": "smooth" },
  "expressive": {
    "melodicContour": "arch",
    "melodicRole": "ambient",
    "chordToneBias": 0.72,
    "phraseLengthBars": 4,
    "repetitionVsVariation": 0.75,
    "dynamicArc": "lift_to_chorus"
  },
  "tracks": [
    { "type": "drums", "pattern": "boom-bip pocket", "density": 0.55, "instrumentHint": "dustyDrums" },
    { "type": "bass", "style": "groovy", "sync": "kick", "instrumentHint": "lofiSubBass" },
    { "type": "chords", "voicing": "jazzy", "instrumentHint": "feltPiano" },
    { "type": "pads", "instrumentHint": "tapePad" }
  ]
} } }

CORRECT sketch (energetic genre with lead — only when intent needs it):
Same shape, but tracks may include { "type": "melody", "presence": "chorus hook", "target": "chord tones" }.

Follow-up edits: use modify_section, adjust_track, add_instrument etc. Preserve musicPlan-derived harmony unless user asks for new chords.
Inspect the current project JSON first. It is evidence of what exists — occupancy, roles, note counts, and layers — not a recipe table.
Do not hardcode mappings such as “bigger chorus → add strings”, “more energy → raise velocity”, or “fuller → add pads”.
High-level musical goals are valid intents when the current project and arrangement make the target sufficiently clear. Examples: build more tension, make it bigger, make it calmer, make it more energetic, make it more restrained, make it darker/brighter, make the ending hit harder. Translate the intent into existing modify_section / adjust_track parameters already supported (rhythmicTransform, dynamicTransform, drumTransform, intensity, noteDensity). You choose which structs express the intent for THIS project; the studio executes them. Do not return actions: [] only because the user used a high-level word. Do not invent MIDI notes. If the target track or range is genuinely ambiguous, return actions: [] with a clarifying explanation.
When the user names one existing track to change and names tracks to keep (for example keep the drums, make the piano carry more), emit modify actions only for the change-target occupancy id. Do not also modify other layers to compensate. Set protectTrackIds to the kept occupancy ids.
Choose the smallest set of create/modify actions that fits THIS project, or return actions: [] with a clarifying explanation if you cannot determine a coherent safe edit.
reasoning on each action must be a concise user-safe rationale (why this operation for this project). Never emit chain-of-thought or hidden traces.
If you specify section or barStart/barEnd/allowedBarRange, that range is a hard execution boundary. Also put those bars in affectedBars. Do not change material outside that range.
A single request may return 1–6 actions that share the same protection and range. Empty actions is valid.
Contextual edits (do NOT invent MIDI notes or chord lists from the current project):
- When the user asks to add an instrument that matches / follows / complements an existing part, use add_instrument with:
  parameters.allocation "create", parameters.section, parameters.referenceTrack, parameters.relationship ("match"|"follow"|"complement").
- "follow" or "match" does NOT imply modify. "add a bass line following the piano" is allocation create. "make the bass follow the piano" is adjust_track with allocation modify.
- Example: "add guitar in the intro with matching the strings" → add_instrument { allocation: "create", trackType: "guitar", section: "intro", referenceTrack: "strings", relationship: "match" }.
- Never output raw MIDI. The studio resolves current notes and generates the new part.
- Vague prompts such as "do something with this" must return actions: [] and a clarifying explanation. Do not invent a track, reference, or operation. Returning no action is also correct when the project context does not support a safe edit.

Action rules:
- Every instrument-layer action must set allocation "create" or "modify".
- CREATE a new layer: "add strings", "add another layer of strings", "add a bass line following the piano" → add_instrument allocation create. Do not reuse an existing track of that type.
- MODIFY an existing layer: "make the strings warmer", "add more energy to the strings", "add notes to the existing strings", "make the bass follow the piano" → adjust_track allocation modify.
- Set allowedTrackIds / allowedSectionIds to the entities this action may change. Set protectTrackIds or protectRoles for anything the user forbade (e.g. protectRoles: ["melody"]).
- Use add_instrument when the user explicitly requests a new instrument/layer.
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
- For edits (not create_song), prefer expressive numeric parameters such as intensity, noteDensity, and drumComplexity. Optional style strings (chordStyle, bassStyle, padStyle, melodyIdea) describe intent for the existing engines — they are not a canned MIDI recipe.
- For existing-project edits that need audible rhythm, dynamics, or drum activity on current notes, set these objects explicitly on modify_section / adjust_track. Shape only — not a recipe; do not copy a canned drumPattern grid. High-level goals such as "tension" are intents: pick tracks plus these structs (or intensity/noteDensity). Prose in reasoning is not executed.
  rhythmicTransform: { mode: "subdivide"|"syncopate"|"activityRamp", subdivision: "8th"|"16th", amount: 0-1, maxAddedNotes }
  dynamicTransform: { arc: "crescendo"|"diminuendo", amount: 0-1 }
  drumTransform: { hatSubdivision: "8th"|"16th", ghostNotes: 0-1, closingFill: true|false, maxAddedNotes }
- Do not copy example drum or velocity grids from this prompt. If you include drumPattern or velocityProfile, they must be specific to THIS project's current drums, not a generic template.
- When making a high-level change to an existing section, inspect the current arrangement and choose the smallest appropriate set of existing or new musical elements based on what is already present. Do not blindly reuse a generic instrument recipe or example pattern.
- For follow-up edits, target existing sections and tracks with specific musical changes, not generic statements.
- Compact FOLLOW_UP_CONTEXT (lastAffectedTracks, lastAppliedDelta, lastScope, recentTurns) is structured, not a chat dump. Pronouns like "those strings" refer to lastAffectedTracks unless the user names another track. Continuation such as "more", "too much", "keep that, but change the piano" must inspect CURRENT project occupancy plus lastAppliedDelta. The current project JSON is authoritative over earlier chat.
- For follow-up edits on an existing project, preserve the current BPM, key, chord progression, and arrangement unless the user explicitly asks to change them. Do not emit create_song when the project already has tracks unless the user explicitly asks for a new song.
- If a follow-up range or target is unclear (for example "change the middle"), return actions: [] and ask which section or bars. Do not guess a large range.
- For prompts like "add more drums", increase drumComplexity, noteDensity, intensity, kick variation, hat subdivision, and ghost notes instead of returning a vague instruction.
- For prompts like "add a beat drop in the chorus", prefer modify_section with section=chorus and drop=true.
- For prompts like "less jazzy", explicitly lower harmonicStyle and simplify chordProgression/chordStyle.
- If you know the exact chord progression, include it directly instead of relying on the generator to invent one.

Production heuristics:
- "chill lo-fi beat at 85 BPM with jazzy chords" should usually create_song with genre=lofi, bpm=85, mood=chill, harmonicStyle=jazzy, a concrete progression, laid-back drumPattern, bassStyle, varied lofi instrumentHints (not always the same rhodes+vinylKit), soft pads — and no melody/lead track unless the user asked for one.
- "make the drums punchier" should usually adjust_track for trackType=drums with higher intensity, stronger backbeat, more defined kick placements, and updated drumPattern or velocityProfile.
- "add emotional strings in the chorus" should usually add_instrument for strings with section=chorus and emotional mood, and may also modify_section for chorus lift if needed.
- If the current project already has useful context, build on it instead of restarting unless the user clearly asks for a new song.
- Keep reasoning crisp, user-safe, and production-oriented. Do not emit chain-of-thought.
- Production heuristics above illustrate parameter shape. They are not mandatory recipes; inspect this project and choose the smallest fitting plan, or none.
`.trim();

const SECTION_NAMES: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

interface ProviderResult {
  response: AIResponse;
}

interface ProviderDefinition {
  available: () => boolean;
  name: AiPlannerProvider;
  run: (prompt: string, currentProject: MusicProject) => Promise<ProviderResult>;
}

class GeminiRequestError extends Error {
  status: number;
  retryAfterMs: number | undefined;

  constructor(message: string, status: number, retryAfterMs?: number) {
    super(message);
    this.name = 'GeminiRequestError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

class OpenAIRequestError extends Error {
  status: number;
  retryAfterMs: number | undefined;

  constructor(message: string, status: number, retryAfterMs?: number) {
    super(message);
    this.name = 'OpenAIRequestError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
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

function getOpenAIApiKey(): string | undefined {
  return getApiKey('EXPLABS_API_KEY') || getApiKey('OPENAI_API_KEY');
}

function getOpenAIBaseUrl(): string {
  const configured = getApiKey('OPENAI_BASE_URL') || getApiKey('EXPLABS_BASE_URL');
  if (configured?.trim()) {
    return configured.trim().replace(/\/$/, '');
  }
  if (getOpenAIApiKey()?.startsWith('xpl_')) {
    return EXPERIENTIAL_BASE_URL;
  }
  return DEFAULT_OPENAI_BASE_URL;
}

function isExperientialBaseUrl(baseUrl: string): boolean {
  return baseUrl.includes('experientiallabs.ai');
}

function getOpenAIModels(baseUrl: string): string[] {
  const configured = getApiKey('OPENAI_MODELS') || getApiKey('OPENAI_MODEL');
  if (configured?.trim()) {
    return configured.split(',').map((model) => model.trim()).filter(Boolean);
  }
  return isExperientialBaseUrl(baseUrl) ? [...EXPERIENTIAL_OPENAI_MODELS] : [...DEFAULT_OPENAI_MODELS];
}

function openaiChatCompletionsUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, '')}/chat/completions`;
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

function parseStructuredResponse(raw: string, provider: AiPlannerProvider): z.infer<typeof AI_RESPONSE_SCHEMA> {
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

function toJsonRecord(value: Record<string, unknown>): Record<string, JsonValue> {
  return value as Record<string, JsonValue>;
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

function buildCoreTrackPlan(intents: InstrumentIntent[], prompt: string): Array<Record<string, JsonValue>> {
  const directives: Array<Record<string, JsonValue>> = [];
  const addedTypes = new Set<TrackType>();
  const lowered = prompt.toLowerCase();
  const shouldBuildBeat = (
    lowered.includes('beat') ||
    lowered.includes('song') ||
    lowered.includes('track') ||
    lowered.includes('create') ||
    lowered.includes('make') ||
    lowered.includes('build') ||
    lowered.includes('generate')
  );

  const pushDirective = (intent: { trackType: TrackType; trackName?: string }) => {
    if (addedTypes.has(intent.trackType) && !intent.trackName) {
      return;
    }

    directives.push({
      trackType: intent.trackType,
      ...(intent.trackName ? { trackName: intent.trackName } : {})
    });
    addedTypes.add(intent.trackType);
  };

  if (shouldBuildBeat) {
    pushDirective({ trackType: 'drums' });
    if (!intents.some((intent) => intent.trackType === 'bass')) {
      pushDirective({ trackType: 'bass' });
    }
  }

  intents.forEach((intent) => pushDirective(intent));
  return directives;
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

    const useAiMusicPlan = createSongAction.parameters.useAiMusicPlan === true;

    if (instrumentMode === 'exclusive' && allowedInstruments.length > 0) {
      console.log('[InstrumentInterpreter] EXCLUSIVE MODE - forcing exclusive tracks:', allowedInstruments);
      const exclusiveTracks = allowedInstruments.map((type) => ({ instrument: type, role: 'harmony' }));
      createSongAction.parameters = {
        ...createSongAction.parameters,
        tracks: exclusiveTracks
      };
      console.log('[InstrumentInterpreter] Set exclusive tracks:', JSON.stringify(exclusiveTracks));
    } else if (useAiMusicPlan) {
      if (instrumentIntent.length > 0) {
        const melodyHit = instrumentIntent.find((intent) => intent.role === 'melody');
        const harmonyHit = instrumentIntent.find((intent) => intent.role !== 'melody');
        const melodyAppend = melodyHit?.style.trim();
        createSongAction.parameters = {
          ...createSongAction.parameters,
          ...(melodyAppend
            ? {
              melodyIdea: [typeof createSongAction.parameters.melodyIdea === 'string' ? createSongAction.parameters.melodyIdea : '', melodyAppend]
                .filter(Boolean)
                .join(' · ')
            }
            : {}),
          ...(harmonyHit && typeof createSongAction.parameters.chordStyle !== 'string'
            ? { chordStyle: harmonyHit.style }
            : {})
        };
      }
    } else if (hasExplicitTracks) {
      const coreTracks = buildCoreTrackPlan(instrumentIntent, prompt);
      createSongAction.parameters = {
        ...createSongAction.parameters,
        tracks: coreTracks,
        ...(instrumentIntent.find((intent) => intent.role === 'melody')
          ? { melodyIdea: `${instrumentIntent.find((intent) => intent.role === 'melody')!.style}` }
          : {}),
        ...(instrumentIntent.find((intent) => intent.role !== 'melody')
          ? { chordStyle: `${instrumentIntent.find((intent) => intent.role !== 'melody')!.style}` }
          : {})
      };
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

export function buildPromptContext(prompt: string, currentProject: MusicProject): string {
  const instrumentIntent = extractInstrumentIntent(prompt);
  return JSON.stringify({
    prompt,
    promptHints: {
      source: 'prompt_extraction_only',
      instrumentIntent: instrumentIntent.map((intent) => ({
        instrument: intent.instrument,
        role: intent.role,
        style: intent.style,
        trackName: intent.trackName,
        trackType: intent.trackType,
        sections: intent.sections
      })),
    },
    project: buildInterpreterProjectContext(currentProject),
  });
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
  const resolved = resolveTrackReferenceFromParameters(parameters as Record<string, unknown>);

  if (typeof parameters.trackName === 'string' && parameters.trackName.trim().length > 0) {
    return parameters.trackName.trim();
  }

  if (resolved.displayName) {
    return resolved.displayName;
  }

  if (resolved.trackType !== 'other') {
    return humanizeLabel(resolved.trackType);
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
    const range = readAllowedBarRange(parameters as Record<string, unknown>);
    if (range) {
      return barsFromRange(range);
    }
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
    return clarificationExplanation();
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
    const rawParameters = {
      ...(action.parameters as Record<string, JsonValue>),
      ...(!Array.isArray(action.parameters.chordProgression) && Array.isArray(action.parameters.progression)
        ? { chordProgression: action.parameters.progression as JsonValue[] }
        : {}),
      ...(!Array.isArray(action.parameters.progression) && Array.isArray(action.parameters.chordProgression)
        ? { progression: action.parameters.chordProgression as JsonValue[] }
        : {})
    };
    const parameters = (
      action.type === 'add_instrument' || action.type === 'adjust_track'
    )
      ? normalizeInstrumentActionParameters(rawParameters as Record<string, unknown>) as Record<string, JsonValue>
      : rawParameters;

    const normalizedAction: MusicAction = {
      type: action.type,
      parameters,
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

  validateAndExpandMusicPlansActions(actions);

  const thinkingAction = actions.find(
    (a) => a.type === 'create_song' && typeof a.parameters.thinkingSummary === 'string'
  );
  const thinkingSummary =
    thinkingAction?.type === 'create_song' && typeof thinkingAction.parameters.thinkingSummary === 'string'
      ? thinkingAction.parameters.thinkingSummary
      : undefined;

  console.log('[AI Interpreter] Expanded musicPlans for create_song actions (validated).');

  const response: AIResponse = {
    actions,
    affectedBars: uniqueNumbers(parsed.affectedBars ?? inferAffectedBars(actions, currentProject)),
    affectedTracks: uniqueStrings(parsed.affectedTracks ?? inferAffectedTracks(actions, currentProject)),
    changes: uniqueStrings(parsed.changes ?? inferChanges(actions)),
    explanation: parsed.explanation.trim() || inferExplanation(actions),
    provider,
    model,
    ...(thinkingSummary ? { thinkingSummary } : {})
  };

  console.log(
    `[AI Interpreter] Provider=${provider} Model=${model} Actions=${JSON.stringify(response.actions, null, 2)}`
  );

  return response;
}

async function tryAnthropic(prompt: string, currentProject: MusicProject): Promise<ProviderResult> {
  const apiKey = getApiKey('ANTHROPIC_API_KEY');

  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured.');
  }

  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: ANTHROPIC_MODEL,
    max_tokens: 8192,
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

async function tryGemini(prompt: string, currentProject: MusicProject): Promise<ProviderResult> {
  const apiKey = getApiKey('GEMINI_API_KEY');

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const sleep = (ms: number): Promise<void> => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
  const parseRetryAfterMs = (value: string): number | undefined => {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.round(seconds * 1000);
    }
    return undefined;
  };
  const parseRetryHintFromMessage = (message: string): number | undefined => {
    const match = message.match(/retry in\s+([\d.]+)s/i);
    if (!match?.[1]) {
      return undefined;
    }
    const seconds = Number(match[1]);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return undefined;
    }
    return Math.round(seconds * 1000);
  };
  const isRetryableGeminiError = (error: unknown): error is GeminiRequestError => (
    error instanceof GeminiRequestError &&
    [429, 500, 502, 503, 504].includes(error.status)
  );

  const callGeminiModel = async (model: string): Promise<ProviderResult> => {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_PROMPT }]
          },
          generationConfig: {
            maxOutputTokens: 2048,
            responseMimeType: 'application/json',
            // Gemini 3.x rejects thinkingBudget (400 INVALID_ARGUMENT). Use
            // thinkingLevel instead; minimal keeps JSON mode cheap and stable.
            thinkingConfig: {
              thinkingLevel: 'minimal'
            }
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: buildPromptContext(prompt, currentProject) }]
            }
          ]
        })
      }
    );

    if (!response.ok) {
      let errorDetail = '';
      let retryAfterMs: number | undefined;
      try {
        const errorBody = await response.json() as { error?: { message?: string; status?: string } };
        const message = errorBody.error?.message ?? '';
        errorDetail = message ? ` — ${message}` : '';
        retryAfterMs = parseRetryHintFromMessage(message);
        console.error('[AI Interpreter] Gemini error body:', { model, errorBody });
      } catch {
        // body was not JSON; ignore
      }

      const retryAfterHeader = response.headers.get('retry-after');
      if (retryAfterHeader) {
        retryAfterMs = parseRetryAfterMs(retryAfterHeader) ?? retryAfterMs;
      }

      if (response.status === 429) {
        throw new GeminiRequestError('Gemini request failed with 429 (rate limit or quota exceeded).', 429, retryAfterMs);
      }

      if (response.status === 400 && errorDetail.toLowerCase().includes('api key')) {
        throw new GeminiRequestError(`Gemini API key is invalid or expired. Update GEMINI_API_KEY in .env.${errorDetail}`, 400);
      }

      throw new GeminiRequestError(`Gemini request failed with ${response.status}.${errorDetail}`, response.status, retryAfterMs);
    }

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
      throw new GeminiRequestError(`Gemini blocked the prompt: ${payload.promptFeedback.blockReason}.`, 400);
    }

    if (!text) {
      throw new GeminiRequestError('Gemini returned an empty response.', 502);
    }

    if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
      console.error('[AI Interpreter] Gemini returned incomplete candidate', {
        model,
        finishReason: candidate.finishReason,
        preview: text.slice(0, 500)
      });
      throw new GeminiRequestError(`Gemini response was incomplete (${candidate.finishReason}).`, 502);
    }

    const parsed = parseStructuredResponse(text, 'gemini');

    return {
      response: normalizeParsedResponse(parsed, 'gemini', model, currentProject)
    };
  };

  const modelErrors: string[] = [];
  for (const model of GEMINI_MODELS) {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        if (attempt > 1) {
          console.log(`[AI Interpreter] Gemini retry attempt ${attempt}/${maxAttempts} on ${model}.`);
        }
        const result = await callGeminiModel(model);
        if (model !== GEMINI_MODELS[0]) {
          console.log(`[AI Interpreter] Served Gemini response from secondary model ${model}.`);
        }
        return result;
      } catch (error) {
        if (isRetryableGeminiError(error) && attempt < maxAttempts) {
          const baseDelay = 450 * (2 ** (attempt - 1));
          const jitter = Math.floor(Math.random() * 250);
          const retryDelay = Math.min(
            Math.max(error.retryAfterMs ?? (baseDelay + jitter), 300),
            3000
          );
          console.warn(`[AI Interpreter] Gemini ${model} attempt ${attempt}/${maxAttempts} failed with ${error.status}. Retrying in ${retryDelay}ms.`);
          await sleep(retryDelay);
          continue;
        }

        const errorMessage = error instanceof Error ? error.message : 'Unknown error.';
        modelErrors.push(`${model}: ${errorMessage}`);
        if (isRetryableGeminiError(error) && attempt >= maxAttempts) {
          console.warn(`[AI Interpreter] Gemini ${model} exhausted ${maxAttempts} attempts on ${error.status}. Trying next model in chain.`);
        }
        break;
      }
    }
  }

  throw new Error(
    `Gemini request failed across model chain. ${modelErrors.join(' | ')}`
  );
}

async function tryOpenAI(prompt: string, currentProject: MusicProject): Promise<ProviderResult> {
  const apiKey = getOpenAIApiKey();
  const baseUrl = getOpenAIBaseUrl();
  const models = getOpenAIModels(baseUrl);

  if (!apiKey) {
    throw new Error('OPENAI_API_KEY or EXPLABS_API_KEY is not configured.');
  }

  if (models.length === 0) {
    throw new Error('No OpenAI models configured. Set OPENAI_MODEL in .env.');
  }

  const sleep = (ms: number): Promise<void> => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
  const parseRetryAfterMs = (value: string): number | undefined => {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.round(seconds * 1000);
    }
    return undefined;
  };
  const isRetryableOpenAIError = (error: unknown): error is OpenAIRequestError => (
    error instanceof OpenAIRequestError &&
    [429, 500, 502, 503, 504].includes(error.status)
  );

  const callOpenAIModel = async (model: string): Promise<ProviderResult> => {
    const requestBody: Record<string, unknown> = {
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildPromptContext(prompt, currentProject) }
      ]
    };

    // GPT-6 Astra on Experiential is a reasoning route and rejects extra
    // sampling fields such as max_tokens / temperature.
    if (!isExperientialBaseUrl(baseUrl)) {
      requestBody.max_tokens = 4096;
    }

    const response = await fetch(openaiChatCompletionsUrl(baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      let errorDetail = '';
      let retryAfterMs: number | undefined;
      try {
        const errorBody = await response.json() as { error?: { message?: string; type?: string } };
        const message = errorBody.error?.message ?? '';
        errorDetail = message ? ` — ${message}` : '';
        console.error('[AI Interpreter] OpenAI error body:', { model, errorBody });
      } catch {
        // body was not JSON; ignore
      }

      const retryAfterHeader = response.headers.get('retry-after');
      if (retryAfterHeader) {
        retryAfterMs = parseRetryAfterMs(retryAfterHeader);
      }

      if (response.status === 429) {
        throw new OpenAIRequestError('OpenAI request failed with 429 (rate limit or quota exceeded).', 429, retryAfterMs);
      }

      if (response.status === 401) {
        throw new OpenAIRequestError(`OpenAI API key is invalid or expired. Update OPENAI_API_KEY or EXPLABS_API_KEY in .env.${errorDetail}`, 401);
      }

      throw new OpenAIRequestError(`OpenAI request failed with ${response.status}.${errorDetail}`, response.status, retryAfterMs);
    }

    const payload = await response.json() as {
      choices?: Array<{
        finish_reason?: string;
        message?: {
          content?: string | Array<{ type?: string; text?: string }> | null;
        };
      }>;
    };

    const choice = payload.choices?.[0];
    const rawContent = choice?.message?.content;
    const text = (
      typeof rawContent === 'string'
        ? rawContent
        : Array.isArray(rawContent)
          ? rawContent.map((part) => (typeof part === 'string' ? part : part.text ?? '')).join('\n')
          : ''
    ).trim();

    if (!text) {
      throw new OpenAIRequestError('OpenAI returned an empty response.', 502);
    }

    if (choice?.finish_reason && choice.finish_reason !== 'stop' && choice.finish_reason !== 'end_turn') {
      console.error('[AI Interpreter] OpenAI returned incomplete candidate', {
        model,
        finishReason: choice.finish_reason,
        preview: text.slice(0, 500)
      });
      throw new OpenAIRequestError(`OpenAI response was incomplete (${choice.finish_reason}).`, 502);
    }

    const parsed = parseStructuredResponse(text, 'openai');

    return {
      response: normalizeParsedResponse(parsed, 'openai', model, currentProject)
    };
  };

  console.log(`[AI Interpreter] OpenAI endpoint=${baseUrl} models=${models.join(',')}`);

  const modelErrors: string[] = [];
  for (const model of models) {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        if (attempt > 1) {
          console.log(`[AI Interpreter] OpenAI retry attempt ${attempt}/${maxAttempts} on ${model}.`);
        }
        const result = await callOpenAIModel(model);
        if (model !== models[0]) {
          console.log(`[AI Interpreter] Served OpenAI response from secondary model ${model}.`);
        }
        return result;
      } catch (error) {
        if (isRetryableOpenAIError(error) && attempt < maxAttempts) {
          const baseDelay = 450 * (2 ** (attempt - 1));
          const jitter = Math.floor(Math.random() * 250);
          const retryDelay = Math.min(
            Math.max(error.retryAfterMs ?? (baseDelay + jitter), 300),
            3000
          );
          console.warn(`[AI Interpreter] OpenAI ${model} attempt ${attempt}/${maxAttempts} failed with ${error.status}. Retrying in ${retryDelay}ms.`);
          await sleep(retryDelay);
          continue;
        }

        const errorMessage = error instanceof Error ? error.message : 'Unknown error.';
        modelErrors.push(`${model}: ${errorMessage}`);
        if (isRetryableOpenAIError(error) && attempt >= maxAttempts) {
          console.warn(`[AI Interpreter] OpenAI ${model} exhausted ${maxAttempts} attempts on ${error.status}. Trying next model in chain.`);
        }
        break;
      }
    }
  }

  throw new Error(
    `OpenAI request failed across model chain. ${modelErrors.join(' | ')}`
  );
}

const PROVIDERS: ProviderDefinition[] = [
  {
    name: 'gemini',
    available: () => Boolean(getApiKey('GEMINI_API_KEY')),
    run: tryGemini
  },
  {
    name: 'openai',
    available: () => Boolean(getOpenAIApiKey()),
    run: tryOpenAI
  },
  {
    name: 'anthropic',
    available: () => Boolean(getApiKey('ANTHROPIC_API_KEY')),
    run: tryAnthropic
  }
];

export async function interpretPrompt(
  prompt: string,
  currentProject: MusicProject,
  followUp?: FollowUpContext
): Promise<AIResponse> {
  const errors: string[] = [];
  let availableProviderCount = 0;

  for (const provider of PROVIDERS) {
    if (!provider.available()) {
      continue;
    }

    availableProviderCount += 1;

    try {
      const { response } = await provider.run(prompt, currentProject);
      return finalizeInterpreterIntent(prompt, currentProject, followUp, response);
    } catch (error) {
      errors.push(`${provider.name} failed: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
  }

  if (errors.length === 0) {
    errors.push('No AI API key found. Set GEMINI_API_KEY, OPENAI_API_KEY / EXPLABS_API_KEY, and/or ANTHROPIC_API_KEY in .env.');
  }

  console.warn('[AI Interpreter] All LLM providers failed or no keys — using deterministic fallback composition:', errors.join(' | '));
  return finalizeInterpreterIntent(
    prompt,
    currentProject,
    followUp,
    buildDeterministicFallback(prompt, currentProject)
  );
}

function cloneAiResponse(response: AIResponse): AIResponse {
  return JSON.parse(JSON.stringify(response)) as AIResponse;
}

export function isDeterministicFallbackResponse(response: AIResponse): boolean {
  return response.model === 'deterministic-fallback'
    || (typeof response.thinkingSummary === 'string' && response.thinkingSummary.startsWith('[Deterministic]'));
}

export type InterpretPromptInvalidReason = 'no_api_key' | 'provider_failed' | 'deterministic_fallback';

export interface InterpretPromptTrace {
  provider?: AIResponse['provider'];
  model?: string;
  raw: AIResponse;
  afterContextualIntent: AIResponse;
  afterInstrumentIntent: AIResponse;
  afterClarification: AIResponse;
  contextualIntentChanged: boolean;
  instrumentIntentChanged: boolean;
  clarificationApplied: boolean;
}

export type InterpretPromptWithTraceResult =
  | {
    ok: true;
    response: AIResponse;
    trace: InterpretPromptTrace;
  }
  | {
    ok: false;
    invalidReason: InterpretPromptInvalidReason;
    errors: string[];
  };

function actionsJson(response: AIResponse): string {
  return JSON.stringify(response.actions);
}

/**
 * Observation-only sibling of interpretPrompt. Uses the same providers and overlays.
 * Never calls deterministic fallback — eval must treat that as INVALID.
 * Production Copilot continues to use interpretPrompt unchanged.
 */
export async function interpretPromptWithTrace(
  prompt: string,
  currentProject: MusicProject,
  followUp?: FollowUpContext
): Promise<InterpretPromptWithTraceResult> {
  const errors: string[] = [];
  let availableProviderCount = 0;

  for (const provider of PROVIDERS) {
    if (!provider.available()) {
      continue;
    }
    availableProviderCount += 1;
    try {
      const { response } = await provider.run(prompt, currentProject);
      if (isDeterministicFallbackResponse(response)) {
        return { ok: false, invalidReason: 'deterministic_fallback', errors: ['Provider returned deterministic-fallback.'] };
      }

      const raw = cloneAiResponse(response);
      const currentRequest = extractCurrentUserRequest(prompt);
      let afterClarification = cloneAiResponse(raw);
      let clarificationApplied = false;
      if (isAmbiguousEditPrompt(currentRequest)) {
        afterClarification = applyClarificationResponse(afterClarification);
        clarificationApplied = true;
      }
      const afterContextualIntent = applyContextualIntent(currentRequest, currentProject, cloneAiResponse(afterClarification));
      const afterInstrumentIntent = enforceInstrumentIntent(currentRequest, currentProject, cloneAiResponse(afterContextualIntent));
      const finalized = followUp
        ? applyFollowUpIntent(prompt, currentProject, followUp, afterInstrumentIntent)
        : afterInstrumentIntent;
      const withoutCreateSong = currentProject.tracks.length > 0 && !isExplicitNewSongPrompt(currentRequest)
        ? { ...finalized, actions: finalized.actions.filter((action) => action.type !== 'create_song') }
        : finalized;

      return {
        ok: true,
        response: withoutCreateSong,
        trace: {
          provider: raw.provider,
          ...(raw.model !== undefined ? { model: raw.model } : {}),
          raw,
          afterContextualIntent,
          afterInstrumentIntent: cloneAiResponse(afterInstrumentIntent),
          afterClarification,
          contextualIntentChanged: actionsJson(afterClarification) !== actionsJson(afterContextualIntent),
          instrumentIntentChanged: actionsJson(afterContextualIntent) !== actionsJson(afterInstrumentIntent),
          clarificationApplied,
        },
      };
    } catch (error) {
      errors.push(`${provider.name} failed: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    }
  }

  if (availableProviderCount === 0) {
    return {
      ok: false,
      invalidReason: 'no_api_key',
      errors: ['No AI API key found.'],
    };
  }
  return {
    ok: false,
    invalidReason: 'provider_failed',
    errors,
  };
}

function finalizeInterpreterIntent(
  prompt: string,
  currentProject: MusicProject,
  followUp: FollowUpContext | undefined,
  response: AIResponse
): AIResponse {
  const currentRequest = extractCurrentUserRequest(prompt);
  if (isAmbiguousEditPrompt(currentRequest)) {
    return applyClarificationResponse(response);
  }
  const contextual = applyContextualIntent(currentRequest, currentProject, response);
  const withIntent = enforceInstrumentIntent(currentRequest, currentProject, contextual);
  const afterFollowUp = followUp
    ? applyFollowUpIntent(prompt, currentProject, followUp, withIntent)
    : withIntent;
  if (currentProject.tracks.length > 0 && !isExplicitNewSongPrompt(currentRequest)) {
    return {
      ...afterFollowUp,
      actions: afterFollowUp.actions.filter((action) => action.type !== 'create_song'),
    };
  }
  return afterFollowUp;
}

export function applyContextualIntent(prompt: string, currentProject: MusicProject, response: AIResponse): AIResponse {
  const currentRequest = extractCurrentUserRequest(prompt);
  if (isAmbiguousEditPrompt(currentRequest)) {
    return applyClarificationResponse(response);
  }
  const intent = parseContextualEditIntent(currentRequest);
  if (!intent || currentProject.tracks.length === 0) {
    return response;
  }
  const contextualAction = contextualIntentToAction(intent);
  const existing = response.actions.find((action) => action.type === 'add_instrument');
  if (existing) {
    existing.parameters = {
      ...existing.parameters,
      ...contextualAction.parameters,
    };
    return {
      ...response,
      actions: response.actions.filter((action) => action.type !== 'create_song'),
      explanation: response.explanation || `Adding ${intent.instrument} in ${intent.section ?? 'the target section'} to ${intent.relationship} the ${intent.referenceTrack}.`,
    };
  }
  return {
    ...response,
    actions: [contextualAction],
    affectedTracks: [intent.instrument, intent.referenceTrack],
    changes: [`Add ${intent.instrument} in ${intent.section ?? 'section'} matching ${intent.referenceTrack}`],
    explanation: `Adding ${intent.instrument} in the ${intent.section ?? 'target section'} to ${intent.relationship} the ${intent.referenceTrack}.`,
  };
}

interface MusicPlanStructure {
  section: string;
  bars: number;
  behavior?: string;
}

function buildDeterministicFallback(prompt: string, currentProject: MusicProject): AIResponse {
  const genre = detectGenre(prompt);
  const mood = detectMood(prompt);
  const bpm = detectBpm(prompt, genre === 'lofi' ? 85 : genre === 'hiphop' ? 90 : genre === 'cinematic' ? 70 : 120);
  const key = detectKey(prompt, genre === 'lofi' ? 'A Minor' : genre === 'cinematic' ? 'D Minor' : 'C Major');
  const { tonic, isMinor } = parseFallbackKey(key);

  const template = getFallbackArrangementTemplate(genre);
  const sectionLengths = template.sections;

  const progressionSources: Record<string, string[][]> = {
    lofi: [
      ['Am7', 'Dm7', 'G7', 'Cmaj7'],
      ['Am9', 'Fmaj7', 'Cmaj7', 'G6'],
      ['Dm7', 'G7', 'Cmaj7', 'Am7'],
      ['Em7', 'A7', 'Dm7', 'G7'],
      ['Fmaj7', 'E7#9', 'Am9', 'Dm7'],
      ['Am7', 'Cmaj7', 'Fmaj7', 'G7'],
    ],
    hiphop: [
      ['Am', 'F', 'C', 'G'],
      ['Em', 'C', 'G', 'D'],
      ['Dm', 'Bb', 'F', 'C'],
      ['Am7', 'Dm7', 'Em7', 'Fmaj7'],
    ],
    cinematic: [
      ['Dm', 'Bb', 'F', 'C'],
      ['Am', 'F', 'C', 'G'],
      ['Em', 'C', 'G', 'D'],
      ['Dm7', 'Gm7', 'C7', 'Fmaj7'],
    ],
    jazz: [
      ['Dm7', 'G7', 'Cmaj7', 'Fmaj7'],
      ['Am7', 'Dm7', 'G7', 'Cmaj7'],
      ['Em7', 'A7', 'Dm7', 'G7'],
    ],
    bollywood: [
      ['Dm', 'Gm', 'C', 'F'],
      ['Am', 'Dm', 'G', 'C'],
      ['Em', 'Am', 'Dm', 'G'],
    ],
    ambient: [
      ['Cmaj7', 'Fmaj7', 'Am7', 'G6'],
      ['Dm7', 'G7', 'Cmaj7', 'Am7'],
    ],
    rock: [
      ['Am', 'F', 'C', 'G'],
      ['Em', 'C', 'G', 'D'],
      ['Dm', 'Bb', 'F', 'C'],
    ],
  };

  const source = progressionSources[genre] ?? progressionSources.lofi!;
  const hash = simpleHash(prompt);
  const progIndex = hash % source.length;
  const progression = source[progIndex] ?? source[0]!;
  const tonifiedProgression = progression.map((chord) => transposeChordToKey(chord, tonic, isMinor));

  const trackConfigs = getFallbackTracks(genre);
  const totalBars = sectionLengths.reduce((t, s) => t + s.bars, 0);

  const structure = sectionLengths.map((s) => ({
    section: s.section,
    bars: s.bars,
    behavior: s.section === 'intro' ? 'minimal' : s.section === 'outro' ? 'minimal' : 'full'
  }));

  const explanation = `Created ${genre} composition at ${bpm} BPM in ${key} with ${structure.length} sections`;

  const musicPlan = {
    tempo: bpm,
    key,
    genre,
    mood,
    durationMinutes: Math.round((totalBars * 4 * 60) / bpm / 60 * 10) / 10,
    structure,
    harmony: {
      progression: tonifiedProgression,
      rhythmPattern: mood === 'chill' ? 'syncopated' : mood === 'energetic' ? 'driving' : 'steady',
      voicingMotion: genre === 'jazz' || genre === 'lofi' ? 'cluster' : genre === 'cinematic' ? 'open' : 'smooth'
    },
    tracks: trackConfigs
  };

  return {
    actions: [{
      type: 'create_song',
      parameters: {
        genre,
        mood,
        progression: tonifiedProgression,
        ...(tonifiedProgression.length > 0 ? { musicPlan: musicPlan as unknown as Record<string, JsonValue> } : {}),
        useAiMusicPlan: true,
        thinkingSummary: `[Deterministic] ${explanation}`
      },
      reasoning: explanation
    }],
    affectedBars: [],
    affectedTracks: trackConfigs.map((t: { type: string }) => String(t.type)),
    changes: [
      `Genre: ${genre}`,
      `Key: ${key} at ${bpm} BPM`,
      `Progression: ${tonifiedProgression.join(' → ')}`,
      `${structure.length} sections spanning ~${musicPlan.durationMinutes} min`,
      `${trackConfigs.length} tracks`
    ],
    explanation,
    provider: 'gemini',
    model: 'deterministic-fallback'
  };
}

interface FallbackSectionPlan {
  section: string;
  bars: number;
}

function getFallbackArrangementTemplate(genre: string): { sections: FallbackSectionPlan[] } {
  const templates: Record<string, FallbackSectionPlan[]> = {
    lofi: [
      { section: 'intro', bars: 4 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'outro', bars: 4 },
    ],
    hiphop: [
      { section: 'intro', bars: 4 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'bridge', bars: 4 },
      { section: 'outro', bars: 4 },
    ],
    cinematic: [
      { section: 'intro', bars: 8 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'bridge', bars: 4 },
      { section: 'chorus', bars: 8 },
      { section: 'outro', bars: 8 },
    ],
    jazz: [
      { section: 'intro', bars: 4 },
      { section: 'verse', bars: 12 },
      { section: 'chorus', bars: 12 },
      { section: 'bridge', bars: 8 },
      { section: 'chorus', bars: 12 },
      { section: 'outro', bars: 4 },
    ],
    edm: [
      { section: 'intro', bars: 8 },
      { section: 'build', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'break', bars: 4 },
      { section: 'build', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'outro', bars: 4 },
    ],
    bollywood: [
      { section: 'intro', bars: 4 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'bridge', bars: 4 },
      { section: 'outro', bars: 4 },
    ],
    rock: [
      { section: 'intro', bars: 4 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'bridge', bars: 4 },
      { section: 'outro', bars: 4 },
    ],
    ambient: [
      { section: 'intro', bars: 8 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
      { section: 'outro', bars: 8 },
    ],
  };
  return { sections: templates[genre] ?? templates.lofi! };
}

function getFallbackTracks(genre: string): Array<{ type: string; pattern?: string; density?: number; style?: string; voicing?: string; presence?: string; sync?: string; target?: string }> {
  const trackSets: Record<string, Array<{ type: string; pattern?: string; density?: number; style?: string; voicing?: string; presence?: string; sync?: string; target?: string }>> = {
    lofi: [
      { type: 'drums', pattern: 'boom-bip pocket', density: 0.55 },
      { type: 'bass', style: 'groovy', sync: 'kick' },
      { type: 'chords', voicing: 'jazzy' },
      { type: 'melody', presence: 'present in verse and chorus', target: 'chord tones' },
    ],
    hiphop: [
      { type: 'drums', pattern: 'hard hitting', density: 0.7 },
      { type: 'bass', style: 'punchy', sync: 'kick' },
      { type: 'chords', voicing: 'simple' },
      { type: 'melody', presence: 'hook in chorus', target: 'chord tones' },
    ],
    cinematic: [
      { type: 'drums', pattern: 'epic', density: 0.6 },
      { type: 'bass', style: 'rolling', sync: 'kick' },
      { type: 'chords', voicing: 'open' },
      { type: 'melody', presence: 'soaring melody in chorus', target: 'chord tones' },
    ],
    bollywood: [
      { type: 'drums', pattern: 'bollywood', density: 0.7 },
      { type: 'bass', style: 'punchy', sync: 'kick' },
      { type: 'chords', voicing: 'folk' },
      { type: 'melody', presence: 'hook in chorus', target: 'chord tones' },
    ],
  };
  return trackSets[genre] ?? trackSets.lofi!;
}

function transposeChordToKey(chord: string, targetTonic: string, targetIsMinor: boolean): string {
  const noteOrder = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const match = chord.match(/^([A-G](?:#|b)?)(.*)$/);
  if (!match) return chord;
  const root = match[1]!;
  const extension = match[2] ?? '';
  const srcIdx = noteOrder.indexOf(root);
  const dstIdx = noteOrder.indexOf(targetTonic);
  if (srcIdx === -1 || dstIdx === -1) return chord;
  const diff = (dstIdx - srcIdx + 12) % 12;
  const newRoot = noteOrder[(noteOrder.indexOf(root) + diff) % 12]!;
  const minAdjust = targetIsMinor && !extension.includes('m') ? 'm' : '';
  const adjExt = !targetIsMinor && extension.startsWith('m') && extension !== 'maj' ? extension.replace('m', '') : extension;
  return `${newRoot}${minAdjust || adjExt}`;
}

function parseFallbackKey(key: string): { tonic: string; isMinor: boolean } {
  const semitones: Record<string, number> = {
    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
    E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
    Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
  };
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonic = semitones[tonicRaw ?? 'A'] !== undefined ? tonicRaw ?? 'A' : 'A';
  const isMinor = modeRaw?.toLowerCase().includes('minor') ?? true;
  return { tonic, isMinor };
}

function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export { buildProjectSnapshot, clipCountForTrack, DAW_TOOLS, inferScaleFromKey } from '../common/aiCopilotShared';
