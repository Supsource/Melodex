import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PLANNER_SYSTEM_PROMPT, type PlannerProvider, type PlannerRequest, type PlannerResult } from '../src/ai/planner/types';
import { proposalFromPlannerText } from '../src/ai/planner/parse';
import { buildPlannerRequest, CURRENT_REQUEST_PAYLOAD_HEADER, HISTORY_PAYLOAD_HEADER } from '../src/ai/planner/userPayload';
import { mergeProposalConstraints } from '../src/music-ops/pipeline';
import type { EditContext } from '../src/music-ops/types';
import { composeInterpreterUserPrompt } from '../src/services/chatSession';
import { PROJECT_VERSION, type MusicProject } from '../src/common/types';

const RANGE = { startBar: 13, endBar: 17 };
const PROMPT_A = 'Only change bars 13–16. Add a piano arpeggio.';
const PROMPT_B = 'Add a counter melody only in bars 13–16.';
const PROMPT_C = 'Make the piano accompaniment more active in bars 13–16.';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-planner-kinds',
    name: 'Planner kinds',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 96,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 24,
    arrangement: [],
    tracks: [],
    metadata: {}
  };
}

function emptyContext(): EditContext {
  return {
    name: 'Planner kinds',
    bpm: 96,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 24,
    arrangement: [],
    tracks: [],
    selectedTrackIds: [],
    selectedClipIds: [],
    constraints: []
  };
}

function jsonForA(): string {
  return JSON.stringify({
    explanation: 'Add a piano arpeggio to bars 13–16.',
    intent: 'scoped piano accompaniment',
    scope: { barRange: RANGE },
    constraints: [{ type: 'ONLY_CHANGE_BARS', barRange: RANGE }],
    changes: [{
      kind: 'generatePattern',
      targetMode: 'create',
      trackType: 'piano',
      patternType: 'arpeggiated',
      barRange: RANGE
    }]
  });
}

function jsonForB(): string {
  return JSON.stringify({
    explanation: 'Add a counter melody in bars 13–16.',
    intent: 'counter melody',
    scope: {},
    constraints: [],
    changes: [{ kind: 'addCounterMelody', barRange: RANGE }]
  });
}

function jsonForC(): string {
  return JSON.stringify({
    explanation: 'Make the piano accompaniment more active in bars 13–16.',
    intent: 'busier piano accompaniment',
    scope: { barRange: RANGE },
    constraints: [],
    changes: [{
      kind: 'changeDensity',
      density: 'busier',
      trackId: 'tr-piano',
      barRange: RANGE
    }]
  });
}

function mockPlanner(id: PlannerProvider['id'], json: string): PlannerProvider {
  return {
    id,
    label: id,
    defaultModel: 'mock',
    capabilities: { structuredOutput: true },
    isConfigured: () => true,
    async plan(_request: PlannerRequest): Promise<PlannerResult> {
      return proposalFromPlannerText(json);
    }
  };
}

describe('planner system prompt contract', () => {
  it('disambiguates arpeggio, counter melody, and history', () => {
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/piano arpeggio/i);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/generatePattern/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/patternType "arpeggiated"|patternType: "arpeggiated"/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/addCounterMelody is only valid when the current request explicitly asks/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Never infer addCounterMelody/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Never copy mutations/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/HISTORY is context only/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/changes: \[\]/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/targetMode "create"/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Add a piano arpeggio/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/existing Piano/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Identify tracks by id and type/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Acoustic Grand Piano is still type=piano/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/trackId": "<id from TRACKS>"/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Make the Piano more active/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/SECTION OCCUPANCY/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/OPEN-ENDED REQUESTS/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/do something with this project/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/MUST propose a concrete bounded musical edit/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/clearly audible change/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Do not use humanizeTiming as the primary or only fix/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/timingHumanizeTicks must be ≥ 48|timingHumanizeTicks must be >= 48/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/missing foundational role/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/occupancy|OCCUPANCY BY SECTION/i);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/duplicate same-name or same-role overlapping tracks/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/That is not a complete fix by itself/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/emit removeTrack/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Leftover occupied clips in the named section MUST also get a note rewrite/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/generatePattern with targetMode "reuse"/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Do not use changeDensity sparser as the MIDI fix/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/trackType "bass"/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Add a bassline to the chorus/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Replace the chorus bass/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Add a smooth sitar melody/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/trackType": "sitar"/);
    expect(PLANNER_SYSTEM_PROMPT).toMatch(/Never emit trackType "lead" for sitar/);
    expect(PLANNER_SYSTEM_PROMPT).not.toMatch(/drums punchier →/);
    expect(PLANNER_SYSTEM_PROMPT).not.toMatch(/vague \(for example "make this better"\)/);
  });
});

describe('mocked planner kind selection', () => {
  const project = emptyProject();

  it('A: piano arpeggio → generatePattern, no addCounterMelody', async () => {
    const gemini = mockPlanner('gemini', jsonForA());
    const claude = mockPlanner('anthropic', jsonForA());
    const parsed = (await gemini.plan({ prompt: PROMPT_A, context: emptyContext() })).proposal;
    expect((await claude.plan({ prompt: PROMPT_A, context: emptyContext() })).proposal.changes[0]?.kind).toBe('generatePattern');
    expect(parsed.changes.some((change) => change.kind === 'generatePattern')).toBe(true);
    expect(parsed.changes.find((change) => change.kind === 'generatePattern')?.patternType).toBe('arpeggiated');
    expect(parsed.changes.find((change) => change.kind === 'generatePattern')?.targetMode).toBe('create');
    expect(parsed.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    const merged = mergeProposalConstraints(PROMPT_A, project, parsed);
    expect(merged.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    expect(merged.changes.some((change) => change.kind === 'generatePattern')).toBe(true);
  });

  it('B: explicit counter melody → addCounterMelody, no generatePattern', async () => {
    const parsed = (await mockPlanner('gemini', jsonForB()).plan({ prompt: PROMPT_B, context: emptyContext() })).proposal;
    expect(parsed.changes.some((change) => change.kind === 'addCounterMelody')).toBe(true);
    expect(parsed.changes.some((change) => change.kind === 'generatePattern')).toBe(false);
    const merged = mergeProposalConstraints(PROMPT_B, project, parsed);
    expect(merged.changes.some((change) => change.kind === 'addCounterMelody')).toBe(true);
    expect(merged.changes.some((change) => change.kind === 'generatePattern')).toBe(false);
  });

  it('C: more active piano accompaniment → density or pattern, no addCounterMelody', async () => {
    const parsed = (await mockPlanner('gemini', jsonForC()).plan({ prompt: PROMPT_C, context: emptyContext() })).proposal;
    const kinds = parsed.changes.map((change) => change.kind);
    expect(kinds.every((kind) => kind === 'changeDensity' || kind === 'generatePattern')).toBe(true);
    expect(kinds.includes('addCounterMelody')).toBe(false);
    const merged = mergeProposalConstraints(PROMPT_C, project, parsed);
    expect(merged.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
  });

  it('D: history counter melody does not win over current piano arpeggio', async () => {
    const composed = composeInterpreterUserPrompt(PROMPT_A, {
      recentTurns: [
        { role: 'user', content: 'Add a counter melody only in bars 13–16.' },
        { role: 'assistant', content: 'Accepted counter melody' }
      ],
      lastAffectedTracks: ['Counter melody'],
      lastAssistantProposal: 'Added a counter melody',
      lastAppliedDelta: ['Counter melody: +40 notes'],
      lastScopeLabel: 'bars 13–16'
    });
    const parsed = (await mockPlanner('gemini', jsonForA()).plan(buildPlannerRequest(composed, emptyContext()))).proposal;
    expect(parsed.changes.some((change) => change.kind === 'generatePattern')).toBe(true);
    expect(parsed.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    const merged = mergeProposalConstraints(composed, project, parsed);
    expect(merged.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    const onlyBars = merged.constraints.filter((row) => row.type === 'ONLY_CHANGE_BARS');
    expect(onlyBars).toHaveLength(1);
    expect(onlyBars[0]?.barRange).toEqual(RANGE);
  });
});

describe('planner request payload (useAppStore / chatSession shape)', () => {
  it('labels HISTORY as context and CURRENT USER REQUEST as authoritative without USER REQUEST wrapping', async () => {
    const composed = composeInterpreterUserPrompt(PROMPT_A, {
      recentTurns: [
        { role: 'user', content: 'Add a counter melody...' },
        { role: 'assistant', content: 'Accepted:\n• Counter melody' },
        { role: 'user', content: 'Make drums twice as dense in bars 17–24...' },
        { role: 'assistant', content: 'Accepted denser drums' }
      ],
      lastAffectedTracks: ['Drum Lofi'],
      lastAssistantProposal: 'Denser drums in bars 17–24',
      lastAppliedDelta: ['Drum Lofi: +111 notes'],
      lastScopeLabel: 'bars 17–24'
    });
    expect(composed).toContain('Add a counter melody...');
    expect(composed).toContain('Make drums twice as dense in bars 17–24...');
    expect(composed).toContain(PROMPT_A);

    let captured: PlannerRequest | undefined;
    const capturingPlanner: PlannerProvider = {
      id: 'gemini',
      label: 'Gemini',
      defaultModel: 'mock',
      capabilities: { structuredOutput: true },
      isConfigured: () => true,
      async plan(request: PlannerRequest): Promise<PlannerResult> {
        captured = request;
        return proposalFromPlannerText(jsonForA());
      }
    };

    const request = buildPlannerRequest(composed, emptyContext());
    await capturingPlanner.plan(request);

    expect(captured).toBeDefined();
    const payload = captured!.prompt;
    expect(payload).toContain(HISTORY_PAYLOAD_HEADER);
    expect(payload).toMatch(/context only/i);
    expect(payload).toMatch(/already applied/i);
    expect(payload).toContain(CURRENT_REQUEST_PAYLOAD_HEADER);
    expect(payload).toMatch(/authoritative/i);

    expect(payload).not.toMatch(/(^|\n)USER REQUEST:/);

    const historyIndex = payload.indexOf(HISTORY_PAYLOAD_HEADER);
    const currentIndex = payload.indexOf(CURRENT_REQUEST_PAYLOAD_HEADER);
    expect(historyIndex).toBeGreaterThanOrEqual(0);
    expect(currentIndex).toBeGreaterThan(historyIndex);

    const historyBlock = payload.slice(historyIndex, currentIndex);
    const currentBlock = payload.slice(currentIndex);
    expect(historyBlock).toContain('Add a counter melody...');
    expect(historyBlock).toContain('Make drums twice as dense in bars 17–24...');
    expect(currentBlock).toContain(PROMPT_A);
    expect(currentBlock).not.toContain('Make drums twice as dense in bars 17–24...');
  });

  it('parses clarification as a first-class proposal field', () => {
    const parsed = proposalFromPlannerText(JSON.stringify({
      explanation: 'Which tracks should I change?',
      intent: 'clarify',
      scope: {},
      constraints: [],
      changes: [],
      needsClarification: true
    }));
    expect(parsed.proposal.needsClarification).toBe(true);
    expect(parsed.proposal.changes).toHaveLength(0);
    expect(parsed.rawPlannerJson).toEqual(expect.objectContaining({ needsClarification: true }));
  });

  it('providers do not wrap the prompt as USER REQUEST', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/ai/planner/providers');
    for (const file of ['geminiPlanner.ts', 'openaiPlanner.ts', 'anthropicPlanner.ts', 'airouterPlanner.ts']) {
      const text = readFileSync(join(dir, file), 'utf8');
      expect(text).not.toMatch(/USER REQUEST:/);
    }
  });

  it('planner providers are thin AIRouter wrappers and do not call native Gemini/Anthropic APIs', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/ai/planner/providers');
    for (const file of ['geminiPlanner.ts', 'openaiPlanner.ts', 'anthropicPlanner.ts']) {
      const text = readFileSync(join(dir, file), 'utf8');
      expect(text).toMatch(/createAirouterPlanner/);
      expect(text).not.toMatch(/generativelanguage\.googleapis/);
      expect(text).not.toMatch(/@anthropic-ai\/sdk/);
      expect(text).not.toMatch(/api\.openai\.com/);
    }
    const client = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/ai/airouter/client.ts'),
      'utf8'
    );
    expect(client).toMatch(/429/);
    expect(client).toMatch(/503/);
    expect(client).toMatch(/AIROUTER_MAX_ATTEMPTS/);
  });
});
