import { describe, expect, it } from 'vitest';

import { extractJsonObject, repairPlannerJson } from '../src/music-ops/schema';
import { proposalFromPlannerText } from '../src/ai/planner/parse';

const missingCommaBetweenChanges = `{
  "explanation": "Thin duplicate leads and lift velocity.",
  "intent": "lean and clear",
  "scope": { "sectionTypes": ["verse"] },
  "constraints": [],
  "changes": [
    {
      "kind": "changeDensity",
      "density": "sparser",
      "trackId": "t1"
    }
    {
      "kind": "changeVelocity",
      "velocityDelta": 16,
      "trackId": "t2"
    }
  ]
}`;

describe('planner JSON repair', () => {
  it('parses missing commas between change objects (Gemini line-12 style)', () => {
    expect(() => JSON.parse(missingCommaBetweenChanges)).toThrow(/Expected ',' or ']/);
    const parsed = proposalFromPlannerText(missingCommaBetweenChanges);
    expect(parsed.proposal.changes).toHaveLength(2);
    expect(parsed.proposal.changes[0]?.kind).toBe('changeDensity');
    expect(parsed.proposal.changes[1]?.kind).toBe('changeVelocity');
  });

  it('parses missing commas after array elements (Gemini line-15 style)', () => {
    const raw = `{
  "explanation": "Remove a duplicate sax and thin the intro arp.",
  "intent": "fix intro",
  "scope": { "sectionTypes": ["intro"] },
  "constraints": [],
  "changes": [
    {
      "kind": "removeTrack",
      "trackId": "sax-2"
    }
      {
      "kind": "changeDensity",
      "density": "sparser",
      "trackId": "arp-1"
    }
  ]
}`;
    expect(() => JSON.parse(raw)).toThrow(/Expected ',' or ']/);
    const parsed = proposalFromPlannerText(raw);
    expect(parsed.proposal.changes.map((change) => change.kind)).toEqual(['removeTrack', 'changeDensity']);
  });

  it('parses unquoted keys and string-array missing commas', () => {
    const raw = `{
      explanation: "Fix intro",
      intent: "fix",
      scope: { sectionTypes: ["intro" "verse"] },
      constraints: [],
      changes: [{ kind: "removeTrack", trackId: "t2" }]
    }`;
    const parsed = extractJsonObject(raw) as { scope: { sectionTypes: string[] }; changes: Array<{ kind: string }> };
    expect(parsed.scope.sectionTypes).toEqual(['intro', 'verse']);
    expect(parsed.changes[0]?.kind).toBe('removeTrack');
  });

  it('parses missing commas between properties and trailing commas', () => {
    const raw = `{
      "explanation": "Fix the mess.",
      "intent": "fix"
      "scope": {},
      "constraints": [],
      "changes": [{ "kind": "changeDensity", "density": "sparser", "trackId": "t1", }],
    }`;
    const parsed = extractJsonObject(raw) as { intent: string; changes: unknown[] };
    expect(parsed.intent).toBe('fix');
    expect(parsed.changes).toHaveLength(1);
  });

  it('leaves valid JSON unchanged', () => {
    const valid = '{"explanation":"ok","intent":"ok","scope":{},"constraints":[],"changes":[]}';
    expect(repairPlannerJson(valid)).toBe(valid);
    expect(extractJsonObject(valid)).toEqual({
      explanation: 'ok',
      intent: 'ok',
      scope: {},
      constraints: [],
      changes: []
    });
  });

  it('coerces constraint strings into typed objects', () => {
    const raw = `{
      "explanation": "Turn this into a lofi beat.",
      "intent": "lofi beat",
      "scope": {},
      "constraints": ["KEEP_STRUCTURE", "ONLY_CHANGE_BARS", "NOT_A_CONSTRAINT"],
      "changes": []
    }`;
    const parsed = proposalFromPlannerText(raw);
    expect(parsed.proposal.constraints).toEqual([
      { type: 'KEEP_STRUCTURE' },
      { type: 'ONLY_CHANGE_BARS' }
    ]);
  });

  it('coerces replaceNotes notes from a JSON string instead of failing the union', () => {
    const raw = `{
      "explanation": "Swap jazz guitar for the attached clip.",
      "intent": "replace guitar",
      "scope": {},
      "constraints": [],
      "changes": [
        {
          "kind": "replaceNotes",
          "trackId": "t-gtr",
          "notes": "[{\\"pitch\\":64,\\"startTick\\":0,\\"durationTicks\\":120,\\"velocity\\":90}]"
        }
      ]
    }`;
    const parsed = proposalFromPlannerText(raw);
    expect(parsed.proposal.changes[0]?.kind).toBe('replaceNotes');
    expect(parsed.proposal.changes[0]?.notes).toEqual([
      { pitch: 64, startTick: 0, durationTicks: 120, velocity: 90 }
    ]);
  });

  it('drops non-json notes strings so attached-clip replace can fill them in', () => {
    const raw = `{
      "explanation": "Use the attached gallop.",
      "intent": "replace guitar",
      "scope": {},
      "constraints": [],
      "changes": [
        { "kind": "replaceNotes", "trackId": "t-gtr", "notes": "Ambient Acoustic Gallop notes" }
      ]
    }`;
    const parsed = proposalFromPlannerText(raw);
    expect(parsed.proposal.changes[0]?.kind).toBe('replaceNotes');
    expect(parsed.proposal.changes[0]?.notes).toBeUndefined();
  });

  it('returns a stub proposal instead of throwing on an unknown change kind', () => {
    const raw = `{
      "explanation": "Swap jazz guitar.",
      "intent": "replace guitar",
      "scope": {},
      "constraints": [],
      "changes": [{ "kind": "notARealKind", "trackId": "t-gtr" }]
    }`;
    expect(() => proposalFromPlannerText(raw)).not.toThrow();
    const parsed = proposalFromPlannerText(raw);
    expect(parsed.proposal.changes).toEqual([]);
    expect(parsed.proposal.explanation).toContain('attached');
  });
});
