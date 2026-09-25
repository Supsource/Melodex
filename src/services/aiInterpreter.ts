import { z } from 'zod';

import { completeChat } from '../ai/airouter/client';
import { INTERPRETER_MAX_TOKENS, airouterNotConfiguredMessage, isAirouterConfigured, modelForProvider } from '../ai/airouter/config';
import type { AirouterChatMessage } from '../ai/airouter/types';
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
import { isEmptyProjectCreateSongPrompt } from './createSongPrompt';
import {
  coerceGenerateInstrumentResponse,
  isGenerateInstrumentPrompt
} from '../common/generateInstrument';
import { hasValidCreateSongPlan, shouldRetryEmptyProjectCreateSongPlan } from './generationOutput';
import { validateAndExpandMusicPlansActions } from './musicPlan';
import {
  applyFollowUpIntent,
  extractCurrentUserRequest,
  type FollowUpContext,
} from './chatSession';
import { AiJobAbortError, isAbortError } from './aiJob';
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

const ACTION_SCHEMA = z.object({
  type: z.enum([
    'create_song',
    'add_instrument',
    'generate_instrument',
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
      "type": "create_song | add_instrument | generate_instrument | add_section | duplicate_section | extend_section | delete_section | modify_section | adjust_track | change_tempo | change_key",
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
- Feeling first: decide how the listener should feel (calm, groove, tension, release, melancholy), then pick tempo, harmony, and density that inevitably create that feeling.
- Prioritize harmony → rhythm → texture → atmosphere. Drums alone do not make a song — every create_song must include drums + bass + chords or pads (a harmonic bed). Texture is optional. Melody/lead only if the user asked or the genre needs a hook.
- Voice budget: 3–6 tracks. Restraint is taste. Do not add a layer because something feels weak; change voicing, filter, or density instead. Density is not intensity.
- Mood mechanics: chill/calm → 60–90 BPM, slow harmonic rhythm, soft attacks, space. Groove → kick and bass locked, micro-variation not new patterns. Emotional/melancholy → minor or modal, space, simple melody. Energetic → lift at chorus/drop, not every section loud.
- Arrangement is an arc, not a loop: intro establishes the bed, verse adds groove, chorus/drop adds one layer, breakdown subtracts drums or thins the pad, then return. Change one dimension per section.
- Understand genre, BPM, key, groove, mood, harmony, dynamics, texture, arrangement arcs, and section lift.
- Strongly map prompts about verse / chorus / drop / bridge / intro / outro into section-aware actions.
- Supported sections: intro, verse, chorus, bridge, outro, build, break.
- Supported moods: chill, focused, emotional, energetic.
- The MIDI engine translates your plan mechanically — it must not invent harmony if you omit it.

EMPTY PROJECT (0 tracks) — HARD RULE:
If the current project has no tracks and the user asked to generate, create, make, build, sketch, compose, or start a beat/song/track/music/melody/lead/hook/riff, you MUST return exactly ONE action of type create_song with parameters.musicPlan filled in. Genre (lofi, rock, cinematic, hiphop, jazz, …) only changes fields inside musicPlan — never the action type. "Generate a rock melody" is still create_song (full bed + a melody track), not metadata and not add_instrument.
Exception — isolated instrument parts: if the user asks to generate a single isolated part such as a bassline, synth lead, piano part, pluck melody, or sitar melody (not a beat/song/arrangement), return exactly ONE generate_instrument action even on an empty project. Example: "Generate an 8-bar dark syncopated bassline in F minor at 95 BPM" → generate_instrument { provider: "lyria", instrument: "electric_bass", prompt: "dark syncopated bassline", key: "F minor", bpm: 95, bars: 8, monophonic: true, outputMode: "midi" }. Supported instruments: electric_bass, synth_lead, piano, pluck, sitar. Do not emit create_song or add_instrument for those isolated-part prompts.
Do NOT return add_instrument, adjust_track, or a list of layers to start a new beat. add_instrument is ONLY for a project that already has tracks.
WRONG: actions: [{ type: "add_instrument", ...drums }, { type: "add_instrument", ...bass }, ...].
RIGHT: actions: [{ type: "create_song", parameters: { musicPlan: { tempo, key, genre, mood, structure, harmony, tracks } } }].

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
    { "type": "melody", optional "presence" string, optional "target" string (e.g. "chord tones"), optional "instrumentHint" e.g. "softLead"|"bellLead"|"saxophone"|"supersawLead"|"sitar" }
Vary instrumentHint by genre — do NOT always pick rhodes+vinylKit. Lofi pool: vinylKit/dustyDrums/drum_lofi, lofiSubBass/warmTapeBass, rhodes/feltPiano/piano_neo/guitar_muted/guitar_jazz, warmPad/tapePad/analogPad. Hiphop: trapKit/boomBapKit, 808Bass, hiphopKeys, darkTrapPad. EDM: houseKit, sawBass, supersawLead, sidechainPad. Jazz: jazzBrushKit, uprightBass, jazzPiano/saxophone.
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

CORRECT sketch (energetic / rock with lead — only when intent needs it):
Same create_song + musicPlan shape. Rock/energetic tracks may include { "type": "melody", "presence": "chorus hook", "target": "chord tones" }. Still exactly one create_song — never add_instrument to start the song.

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
- CREATE a new layer when the project already has tracks: "add strings", "add another layer of strings", "add a bass line following the piano" → add_instrument allocation create. Do not reuse an existing track of that type.
- MODIFY an existing layer: "make the strings warmer", "add more energy to the strings", "add notes to the existing strings", "make the bass follow the piano" → adjust_track allocation modify.
- Set allowedTrackIds / allowedSectionIds to the entities this action may change. Set protectTrackIds or protectRoles for anything the user forbade (e.g. protectRoles: ["melody"]).
- Use create_song when the prompt asks to create, build, generate, sketch, start, or make a beat/song/track — especially when the project has 0 tracks. That is one create_song with musicPlan, never a stack of add_instrument.
- Use generate_instrument when the user wants an isolated instrument clip (bassline / synth lead / piano part / pluck) generated as audio+MIDI via Lyria. Not for full songs and not for "add a bass following the piano".
- Use add_instrument ONLY when the current project already has tracks AND the user explicitly requests a new instrument/layer/texture.
- Do not use Ambient, Pads or Lead, until and unless user asked to use it. Exception: empty-project create_song may include pads in musicPlan.tracks for lofi/chill beats as shown in the sketch.
- Use add_section when the user wants a new structural block like "add a bridge" or "add a second chorus".
- Use duplicate_section when the user wants a repeat like "repeat the verse" or "double the intro".
- Use extend_section when the user wants a section to be longer.
- Use delete_section when the user explicitly removes a section.
- Use modify_section when the user wants a section bigger, softer, emptier, wider, more emotional, more energetic, etc.
- Use adjust_track when changing the character of an existing part, such as punchier drums, warmer chords, deeper bass, or brighter pads.
- Use change_tempo only when the user explicitly changes BPM or tempo.
- Use change_key only when the user explicitly changes musical key.
- Prefer 1-4 actions. Never exceed 6. Empty-project generate/create beat/song is exactly 1 action (create_song).
- Parameters should stay compact and concrete. Exception: create_song MUST nest parameters.musicPlan. Do not flatten musicPlan.tracks into add_instrument actions.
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

export const EMPTY_PROJECT_CREATE_SONG_RETRY_USER = `
The current project has 0 tracks. This request MUST be exactly one create_song action with parameters.musicPlan (tempo, key, genre, mood, structure, harmony, tracks).
Your previous JSON used the wrong shape: add_instrument layers, metadata-only, or create_song without a valid musicPlan.
Do not emit add_instrument. Put drums/bass/chords/pads/melody in musicPlan.tracks. If the user asked for a melody, lead, hook, riff, or solo, include a melody track. Genre (lofi, rock, cinematic, …) only changes musicPlan fields, not the action type.
Return JSON only.
`.trim();

const SECTION_NAMES: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

interface ProviderResult {
  response: AIResponse;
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
  { instrument: 'sitar', trackType: 'sitar', trackName: 'Sitar', role: 'melody', aliases: [/\bsitar\b/i] },
  { instrument: 'electric guitar', trackType: 'electric_guitar', trackName: 'Electric Guitar', role: 'rhythm', aliases: [/\belectric guitar\b/i] },
  { instrument: 'acoustic guitar', trackType: 'acoustic_guitar', trackName: 'Acoustic Guitar', role: 'harmony', aliases: [/\bacoustic guitar\b/i, /\bfingerpick(?:ed)? guitar\b/i] },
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
  if (/\bsitar\b/i.test(prompt)) return 'sitar';
  if (/\belectric guitar\b/i.test(prompt)) return 'electric_guitar';
  if (/\bacoustic guitar\b/i.test(prompt) || (/\bfingerpick(?:ed)? guitar\b/i.test(prompt) && !/\belectric\b/i.test(prompt))) {
    return 'acoustic_guitar';
  }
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

export function userFacingPromptForInstrumentIntent(prompt: string): string {
  const current = extractCurrentUserRequest(prompt);
  const cut = current.search(/\n(?:STUDIO LIBRARY|HISTORY \(already applied)\b/i);
  return (cut >= 0 ? current.slice(0, cut) : current).trim();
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
  if (instrument === 'sitar') {
    if (lowered.includes('lofi') || lowered.includes('lo-fi') || lowered.includes('dusty')) return 'soft sparse lofi sitar';
    if (lowered.includes('punjabi') || lowered.includes('desi')) return 'rhythmic punjabi hip-hop sitar';
    if (lowered.includes('dark') || lowered.includes('trap')) return 'dark sparse trap sitar';
    if (lowered.includes('catchy') || lowered.includes('melodic')) return 'catchy melodic rap sitar hook';
    return 'smooth sparse modern sitar melody';
  }
  if (instrument === 'bass guitar') return 'supportive bass guitar groove';
  return `${instrument} layer`;
}

function extractInstrumentIntent(prompt: string): InstrumentIntent[] {
  const explicitSection = detectSection(prompt);
  const claimedRanges: Array<{ start: number; end: number }> = [];
  const detected: InstrumentIntent[] = [];
  const replacingWithAcoustic = /\breplace\b/i.test(prompt) && /\bacoustic guitar\b/i.test(prompt);
  const acousticLead = /\b(solo|lead)\b/i.test(prompt) && !/\b(strum|chords?|rhythm|harmony)\b/i.test(prompt);

  for (const spec of INSTRUMENT_SPECS) {
    if (replacingWithAcoustic && spec.trackType === 'piano') {
      continue;
    }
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
      const role = spec.trackType === 'acoustic_guitar'
        ? (acousticLead ? 'melody' as const : 'harmony' as const)
        : spec.role;
      detected.push({
        dominant: true,
        instrument: spec.instrument,
        role,
        sections: explicitSection ? [explicitSection] : ['verse', 'chorus'],
        style: inferInstrumentStyle(prompt, spec.instrument, role),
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
  if (lowered.includes('sitar')) return 'sitar';
  if (lowered.includes('drum') || lowered.includes('beat') || lowered.includes('kick') || lowered.includes('snare')) return 'drums';
  if (lowered.includes('perc') || lowered.includes('shaker') || lowered.includes('rim') || lowered.includes('tamb')) return 'percussion';
  if (lowered.includes('bass guitar') || lowered.includes('bass')) return 'bass';
  if (lowered.includes('electric guitar')) return 'electric_guitar';
  if (lowered.includes('acoustic guitar') || (/\bfingerpick(?:ed)? guitar\b/.test(lowered) && !lowered.includes('electric'))) {
    return 'acoustic_guitar';
  }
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
    if (intent.trackType === 'sitar' || intent.instrument === 'sitar') {
      return track.type === 'sitar' || track.instrumentId === 'sitar' || track.gmProgram === 104;
    }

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
    role: intent.instrument === 'sitar'
      ? 'lead'
      : intent.trackType === 'acoustic_guitar'
        ? (intent.role === 'melody' ? 'lead' : 'harmony')
        : intent.role,
    dominant: true,
    intensity,
    noteDensity: intent.instrument === 'sitar' ? 0.34 : noteDensity,
    registerHint,
    sections: intent.sections,
    texture: 'primary',
    instrumentStyle: intent.style,
    ...(intent.instrument === 'sitar' || intent.trackType === 'sitar' ? { instrumentHint: 'sitar' } : {}),
    ...(intent.trackType === 'acoustic_guitar' || intent.instrument === 'acoustic guitar'
      ? { instrumentHint: 'guitar_acoustic' }
      : {}),
    ...(intent.trackName ? { trackName: intent.trackName } : {}),
    ...(intent.role === 'melody'
      ? { melodyIdea: `${intent.style} with ${intent.instrument} as the primary melodic voice` }
      : intent.trackType === 'bass'
        ? { bassStyle: intent.style }
        : { chordStyle: `${intent.style} with ${intent.instrument} leading the harmony` })
  };
}

function applySitarMelodyHint(parameters: Record<string, unknown>): void {
  const existingPlan = parameters.musicPlan;
  const musicPlan: Record<string, unknown> = existingPlan && typeof existingPlan === 'object'
    ? { ...(existingPlan as Record<string, unknown>) }
    : {};
  const tracks = Array.isArray(musicPlan.tracks)
    ? (musicPlan.tracks as Array<Record<string, unknown>>).map((track) => ({ ...track }))
    : [];
  const melodyIndex = tracks.findIndex((track) => {
    const type = String(track.type ?? '').toLowerCase();
    return type === 'melody' || type === 'lead' || type === 'sitar';
  });
  if (melodyIndex >= 0) {
    tracks[melodyIndex] = { ...tracks[melodyIndex], type: 'melody', instrumentHint: 'sitar' };
  } else {
    tracks.push({
      type: 'melody',
      instrumentHint: 'sitar',
      presence: 'sparse modern sitar motif behind the beat',
      density: 0.32,
    });
  }
  musicPlan.tracks = tracks;
  parameters.musicPlan = musicPlan;
}

function sitarEditAction(prompt: string, project: MusicProject): MusicAction | undefined {
  if (!/\bsitar\b/i.test(prompt)) return undefined;
  const hasSitar = project.tracks.some((track) => track.type === 'sitar' || track.instrumentId === 'sitar' || track.gmProgram === 104);
  if (!hasSitar) return undefined;
  const lowered = prompt.toLowerCase();
  const section = detectSection(prompt);
  if (/\bless busy|sparser|less dense|thin(ner)?\b/.test(lowered)) {
    return {
      type: 'adjust_track',
      parameters: {
        trackType: 'sitar',
        trackName: 'Sitar',
        instrument: 'sitar',
        noteDensity: 0.28,
        ...(section ? { section } : {}),
      },
      reasoning: 'Reduce Sitar density without rewriting other tracks.',
    };
  }
  if (/\bmore catchy|more interesting|more emotional|more hooky\b/.test(lowered)) {
    return {
      type: 'adjust_track',
      parameters: {
        trackType: 'sitar',
        trackName: 'Sitar',
        instrument: 'sitar',
        noteDensity: 0.55,
        intensity: 0.82,
        ...(section ? { section } : {}),
      },
      reasoning: 'Make the Sitar motif more memorable in the requested scope.',
    };
  }
  return undefined;
}

export function enforceInstrumentIntent(prompt: string, currentProject: MusicProject, response: AIResponse): AIResponse {
  const { instruments: instrumentIntent, instrumentMode, allowedInstruments } = extractInstrumentExclusivity(
    userFacingPromptForInstrumentIntent(prompt)
  );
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

  if (createSongAction && instrumentIntent.some((intent) => intent.instrument === 'sitar' || intent.trackType === 'sitar')) {
    applySitarMelodyHint(createSongAction.parameters);
    actions = actions.map((action, index) => index === createSongIndex ? createSongAction! : action);
  }

  const sitarEdit = sitarEditAction(userFacingPromptForInstrumentIntent(prompt), currentProject);
  if (sitarEdit && !actions.some((action) => action.type === 'adjust_track')) {
    actions.push(sitarEdit);
  }

  if (instrumentIntent.length > 0 && !createSongAction) {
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
  const emptyProjectCreateSong =
    currentProject.tracks.length === 0 && isEmptyProjectCreateSongPrompt(prompt);
  return JSON.stringify({
    prompt,
    ...(emptyProjectCreateSong
      ? {
          plannerContract: {
            requiredAction: 'create_song',
            required: 'parameters.musicPlan',
            forbidden: ['add_instrument'],
            reason:
              'Project has 0 tracks. Generate/create beat/song must be one create_song with musicPlan. Genre only changes musicPlan fields.'
          }
        }
      : {}),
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
    case 'generate_instrument':
      return `Generated an isolated ${trackLabel ?? 'instrument'} clip as audio and MIDI${sectionLabel}.`;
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
  currentProject: MusicProject,
  prompt = ''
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

  const expandPlan = shouldExpandCreateSongMusicPlan(prompt, currentProject, actions);

  if (expandPlan) {
    validateAndExpandMusicPlansActions(actions, prompt);
    if (actions.some((action) => action.type === 'create_song')) {
      console.log('[AI Interpreter] Expanded musicPlans for create_song actions (validated).');
    }
  }

  const thinkingAction = actions.find(
    (a) => a.type === 'create_song' && typeof a.parameters.thinkingSummary === 'string'
  );
  const thinkingSummary =
    thinkingAction?.type === 'create_song' && typeof thinkingAction.parameters.thinkingSummary === 'string'
      ? thinkingAction.parameters.thinkingSummary
      : undefined;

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

async function completePlannerTurn(
  provider: AiPlannerProvider,
  model: string,
  messages: AirouterChatMessage[],
  signal?: AbortSignal
): Promise<{ parsed: z.infer<typeof AI_RESPONSE_SCHEMA>; model: string; text: string }> {
  const result = await completeChat({
    provider,
    model,
    maxTokens: INTERPRETER_MAX_TOKENS,
    jsonObject: true,
    messages,
    ...(signal ? { signal } : {})
  });
  const text = result.text.trim();
  if (!text) {
    throw new Error(`${provider} returned an empty response.`);
  }
  return {
    parsed: parseStructuredResponse(text, provider),
    model: result.model || model,
    text
  };
}

function parsedActionsForPlanCheck(parsed: z.infer<typeof AI_RESPONSE_SCHEMA>): MusicAction[] {
  return parsed.actions as MusicAction[];
}

function shouldExpandCreateSongMusicPlan(
  prompt: string,
  currentProject: MusicProject,
  actions: MusicAction[]
): boolean {
  if (!actions.some((action) => action.type === 'create_song') || hasValidCreateSongPlan(actions)) {
    return true;
  }
  return !(currentProject.tracks.length === 0 && isEmptyProjectCreateSongPrompt(prompt));
}

async function trySelectedProvider(
  prompt: string,
  currentProject: MusicProject,
  provider: AiPlannerProvider,
  modelOverride?: string | null,
  signal?: AbortSignal
): Promise<ProviderResult> {
  if (!isAirouterConfigured()) {
    throw new Error(airouterNotConfiguredMessage());
  }

  const model = modelOverride?.trim() || modelForProvider(provider);
  const userContext = buildPromptContext(prompt, currentProject);
  const firstMessages: AirouterChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userContext }
  ];
  const first = await completePlannerTurn(provider, model, firstMessages, signal);
  let parsed = first.parsed;
  let resolvedModel = first.model;

  if (shouldRetryEmptyProjectCreateSongPlan(prompt, currentProject.tracks.length, parsedActionsForPlanCheck(parsed))) {
    console.log('[AI Interpreter] Empty-project generate missing valid create_song musicPlan — retrying once.');
    const retry = await completePlannerTurn(provider, model, [
      ...firstMessages,
      { role: 'assistant', content: first.text },
      { role: 'user', content: EMPTY_PROJECT_CREATE_SONG_RETRY_USER }
    ], signal);
    parsed = retry.parsed;
    resolvedModel = retry.model;
    if (!hasValidCreateSongPlan(parsedActionsForPlanCheck(parsed))) {
      console.warn('[AI Interpreter] Retry still missing a valid create_song musicPlan — fail closed.');
    }
  }

  return {
    response: normalizeParsedResponse(parsed, provider, resolvedModel, currentProject, prompt)
  };
}

export async function interpretPrompt(
  prompt: string,
  currentProject: MusicProject,
  followUp?: FollowUpContext,
  provider: AiPlannerProvider = 'anthropic',
  model?: string | null,
  options?: { requireCloud?: boolean; signal?: AbortSignal }
): Promise<AIResponse> {
  const requireCloud = options?.requireCloud === true;
  if (!isAirouterConfigured()) {
    if (requireCloud) {
      throw new Error(airouterNotConfiguredMessage());
    }
    console.warn('[AI Interpreter] No AIRouter API key — using deterministic fallback composition.');
    return finalizeInterpreterIntent(
      prompt,
      currentProject,
      followUp,
      buildDeterministicFallback(prompt, currentProject)
    );
  }

  try {
    const { response } = await trySelectedProvider(prompt, currentProject, provider, model, options?.signal);
    if (options?.signal?.aborted) {
      throw new AiJobAbortError();
    }
    return finalizeInterpreterIntent(prompt, currentProject, followUp, response);
  } catch (error) {
    if (isAbortError(error) || options?.signal?.aborted) {
      throw isAbortError(error) ? error : new AiJobAbortError();
    }
    if (requireCloud) {
      throw error;
    }
    const message = error instanceof Error ? error.message : 'Unknown error.';
    console.warn(
      `[AI Interpreter] ${provider} failed — using deterministic fallback composition: ${message}`
    );
    return finalizeInterpreterIntent(
      prompt,
      currentProject,
      followUp,
      buildDeterministicFallback(prompt, currentProject)
    );
  }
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
  followUp?: FollowUpContext,
  provider: AiPlannerProvider = 'anthropic',
  model?: string | null
): Promise<InterpretPromptWithTraceResult> {
  if (!isAirouterConfigured()) {
    return {
      ok: false,
      invalidReason: 'no_api_key',
      errors: ['No AI API key found. Set AIROUTER_API_KEY in .env.'],
    };
  }

  try {
    const { response } = await trySelectedProvider(prompt, currentProject, provider, model);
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
    return {
      ok: false,
      invalidReason: 'provider_failed',
      errors: [`${provider} failed: ${error instanceof Error ? error.message : 'Unknown error.'}`],
    };
  }
}

function finalizeInterpreterIntent(
  prompt: string,
  currentProject: MusicProject,
  followUp: FollowUpContext | undefined,
  response: AIResponse
): AIResponse {
  const currentRequest = extractCurrentUserRequest(prompt);
  if (isGenerateInstrumentPrompt(currentRequest)) {
    const coerced = coerceGenerateInstrumentResponse(currentRequest, currentProject, response);
    const { model, ...rest } = response;
    return {
      ...rest,
      ...coerced,
      provider: response.provider,
      ...(model ? { model } : {})
    };
  }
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
  const finalized = cloneAiResponse(afterFollowUp);
  if (shouldExpandCreateSongMusicPlan(currentRequest, currentProject, finalized.actions)) {
    validateAndExpandMusicPlansActions(finalized.actions, currentRequest);
  }
  return finalized;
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
  if (hasStructuredEditAction(response)) {
    return {
      ...response,
      actions: response.actions.filter((action) => action.type !== 'create_song'),
    };
  }
  const contextualAction = contextualIntentToAction(intent);
  const existing = response.actions.find((action) => action.type === 'add_instrument');
  if (existing) {
    existing.parameters = {
      ...existing.parameters,
      ...contextualAction.parameters,
      ...(typeof existing.parameters.trackType === 'string' ? { trackType: existing.parameters.trackType } : {}),
      ...(typeof existing.parameters.section === 'string' ? { section: existing.parameters.section } : {}),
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

function hasStructuredEditAction(response: AIResponse): boolean {
  return response.actions.some((action) => {
    if (action.type !== 'add_instrument' && action.type !== 'adjust_track') {
      return false;
    }
    const trackType = action.parameters.trackType;
    const section = action.parameters.section;
    return typeof trackType === 'string' && trackType.length > 0 && typeof section === 'string' && section.length > 0;
  });
}

interface MusicPlanStructure {
  section: string;
  bars: number;
  behavior?: string;
}

function buildDeterministicFallback(prompt: string, currentProject: MusicProject): AIResponse {
  if (isGenerateInstrumentPrompt(prompt)) {
    const coerced = coerceGenerateInstrumentResponse(prompt, currentProject, {
      actions: [],
      explanation: '',
      changes: [],
      affectedTracks: [],
      affectedBars: []
    });
    return {
      actions: coerced.actions,
      affectedBars: coerced.affectedBars ?? [],
      affectedTracks: coerced.affectedTracks ?? [],
      changes: coerced.changes ?? [],
      explanation: coerced.explanation,
      provider: 'gemini',
      model: 'deterministic-fallback'
    };
  }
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

function getFallbackTracks(genre: string): Array<{ type: string; pattern?: string; density?: number; style?: string; voicing?: string; presence?: string; sync?: string; target?: string; instrumentHint?: string }> {
  const trackSets: Record<string, Array<{ type: string; pattern?: string; density?: number; style?: string; voicing?: string; presence?: string; sync?: string; target?: string; instrumentHint?: string }>> = {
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
    rock: [
      { type: 'drums', pattern: 'driving backbeat with chorus fills', density: 0.78, instrumentHint: 'rockKit' },
      { type: 'bass', style: 'eighth-note emotional rock pulse', sync: 'kick', instrumentHint: 'bass_pick' },
      { type: 'chords', voicing: 'wide rhythm guitar power-chord bed', instrumentHint: 'guitar_electric' },
      { type: 'pads', density: 0.42, instrumentHint: 'pad_warm' },
      { type: 'melody', presence: 'anthemic instrumental hook in chorus', target: 'minor pentatonic chord tones', instrumentHint: 'guitar_chorus' },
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
