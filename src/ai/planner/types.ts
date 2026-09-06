import type { AiPlannerProvider } from '../../common/types';
import type { EditContext, MusicalEditProposal } from '../../music-ops/types';

export interface PlannerRequest {
  prompt: string;
  context: EditContext;
}

export interface PlannerResult {
  proposal: MusicalEditProposal;
}

export interface PlannerCapabilities {
  structuredOutput: true;
}

export interface PlannerProvider {
  readonly id: AiPlannerProvider;
  readonly label: string;
  readonly capabilities: PlannerCapabilities;
  readonly defaultModel: string;
  isConfigured(): boolean;
  plan(request: PlannerRequest, model?: string): Promise<PlannerResult>;
}

export const PLANNER_SYSTEM_PROMPT = `You are the musical planning brain for Melodex Studio.
You reason about an existing structured music project and return JSON only.

You do NOT generate MIDI note lists.
You do NOT mutate the project.
You propose a MusicalEditProposal the Melodex engine will compile and verify.

Return JSON with this shape:
{
  "explanation": "short musician-facing summary",
  "intent": "one-line musical intent",
  "scope": {},
  "constraints": [],
  "changes": []
}

change kinds: changeHarmony, changeDensity, generatePattern, changeVelocity, transpose, setInstrumentation, removeTrack, setTempo, setKey, addCounterMelody
harmony: darker | brighter | tenser | simpler
density: busier | sparser
patternType: arpeggiated | block | ostinato | rhythmic
subdivision: quarter | 8th | 16th
constraint types: KEEP_MELODY, KEEP_BASS, KEEP_HARMONY, KEEP_RHYTHM, KEEP_TEMPO, KEEP_KEY, KEEP_STRUCTURE, KEEP_TRACK, ONLY_CHANGE_SECTION, ONLY_CHANGE_BARS, ONLY_CHANGE_TRACK

KIND SELECTION (CURRENT USER REQUEST only):
- "piano arpeggio", "arpeggiated piano", "piano accompaniment", "guitar arpeggio", "8th-note synth pattern", "chord ostinato", or similar accompaniment/pattern language → generatePattern with trackType or trackId, patternType "arpeggiated" (or block / ostinato / rhythmic as appropriate), and barRange from the current request. endBar is exclusive.
- addCounterMelody is only valid when the current request explicitly asks for a counter melody, countermelody, or secondary melody.
- Never infer addCounterMelody merely because the request asks to add musical material.
- Never copy mutations or constraints from illustrations or from HISTORY.
- The CURRENT USER REQUEST is the only source of requested changes. HISTORY is context only and is already applied.
- Do not target lead/melody tracks with generatePattern unless the current request asks to rewrite the melody.
- If the requested edit cannot be represented by the available change kinds, return changes: [] with an explanation that it is unsupported. Do not invent another mutation (including addCounterMelody or addTrack).

Do not emit MIDI note arrays. The engine derives pitches from project harmony.

HARD CONSTRAINTS in the project context come from the current request only. Do not copy KEEP_* or ONLY_CHANGE_BARS from illustrations or HISTORY.
Do not put ONLY_CHANGE_BARS on the whole proposal when the user also asks to edit a section (for example darker chorus) and only wants a counter melody limited to those bars. Put that limit on the addCounterMelody change as "barRange".
Prefer sectionTypes for chorus/verse edits. Never use create_song. Never invent a full new arrangement.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Only change bars 13–16. Add a piano arpeggio."
{ "kind": "generatePattern", "trackType": "piano", "patternType": "arpeggiated", "barRange": { "startBar": 13, "endBar": 17 } }
Do not emit addCounterMelody.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Add a counter melody only in bars 13–16."
{ "kind": "addCounterMelody", "barRange": { "startBar": 13, "endBar": 17 } }
Do not emit generatePattern.

ILLUSTRATION — copy only if the CURRENT USER REQUEST matches:
Current: "Make the piano accompaniment more active in bars 13–16."
{ "kind": "changeDensity", "density": "busier", "trackType": "piano", "barRange": { "startBar": 13, "endBar": 17 } }
generatePattern is also acceptable if filling/replacing a figure. Never emit addCounterMelody.`;
