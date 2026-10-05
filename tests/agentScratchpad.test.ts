import { describe, expect, it } from 'vitest';

import {
  applyAgentMemory,
  emptyScratchpad,
  isScratchpadEmpty,
  parseAgentMemoryAction,
  readScratchpadFromUnknown,
  renderScratchpad
} from '../src/common/agentScratchpad';
import { buildProjectSnapshot, DAW_TOOLS } from '../src/common/aiCopilotShared';
import type { MusicProject } from '../src/common/types';
import { PROJECT_VERSION } from '../src/common/types';

function project(meta: Record<string, unknown> = {}): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p',
    name: 'P',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    bpm: 100,
    key: 'C major',
    timeSignature: '4/4',
    arrangement: [],
    tracks: [],
    metadata: meta,
    durationBars: 8
  };
}

describe('parseAgentMemoryAction', () => {
  it('accepts the documented actions and rejects anything else', () => {
    expect(parseAgentMemoryAction('set_goal')).toBe('set_goal');
    expect(parseAgentMemoryAction('log_tried')).toBe('log_tried');
    expect(parseAgentMemoryAction('bogus')).toBeNull();
    expect(parseAgentMemoryAction(42)).toBeNull();
    expect(parseAgentMemoryAction(undefined)).toBeNull();
  });
});

describe('applyAgentMemory', () => {
  const T = '2024-01-01T00:00:00.000Z';

  it('starts empty', () => {
    const s = emptyScratchpad();
    expect(isScratchpadEmpty(s)).toBe(true);
    expect(renderScratchpad(s)).toBe('');
  });

  it('set_goal stores the goal and clips length', () => {
    const long = 'x'.repeat(500);
    const { next, summary } = applyAgentMemory(emptyScratchpad(), 'set_goal', { goal: long }, T);
    expect(next.goal.length).toBeLessThanOrEqual(400);
    expect(summary).toContain('Goal set');
    expect(next.updatedAt).toBe(T);
  });

  it('set_plan accepts an array of strings and caps items', () => {
    const plan = Array.from({ length: 20 }, (_, i) => `step ${i}`);
    const { next } = applyAgentMemory(emptyScratchpad(), 'set_plan', { plan }, T);
    expect(next.plan.length).toBe(12);
    expect(next.plan[0]).toBe('step 0');
  });

  it('log_tried requires a step and appends', () => {
    const r1 = applyAgentMemory(emptyScratchpad(), 'log_tried', {}, T);
    expect(r1.summary).toMatch(/needs/);
    expect(r1.next.tried.length).toBe(0);

    const r2 = applyAgentMemory(r1.next, 'log_tried', { step: 'generate_midi drums', outcome: 'ok 8 bars' }, T);
    expect(r2.next.tried).toEqual([{ step: 'generate_midi drums', outcome: 'ok 8 bars' }]);

    const r3 = applyAgentMemory(r2.next, 'log_tried', { step: 'place_generated_midi' }, T);
    expect(r3.next.tried[1]).toEqual({ step: 'place_generated_midi', outcome: 'ok' });
  });

  it('note appends and set_next overwrites', () => {
    let s = emptyScratchpad();
    s = applyAgentMemory(s, 'note', { text: 'drums already busy' }, T).next;
    s = applyAgentMemory(s, 'set_next', { next: ['listen back', 'maybe thin hats'] }, T).next;
    expect(s.notes).toEqual(['drums already busy']);
    expect(s.next).toEqual(['listen back', 'maybe thin hats']);

    s = applyAgentMemory(s, 'set_next', { next: ['stop'] }, T).next;
    expect(s.next).toEqual(['stop']);
  });

  it('clear resets everything', () => {
    let s = applyAgentMemory(emptyScratchpad(), 'set_goal', { goal: 'make a loop' }, T).next;
    s = applyAgentMemory(s, 'set_plan', { plan: ['a', 'b'] }, T).next;
    s = applyAgentMemory(s, 'clear', {}, T).next;
    expect(isScratchpadEmpty(s)).toBe(true);
  });

  it('show returns the rendered memory as its summary', () => {
    let s = applyAgentMemory(emptyScratchpad(), 'set_goal', { goal: 'add bass' }, T).next;
    s = applyAgentMemory(s, 'set_plan', { plan: ['look at harmony', 'generate bass', 'place'] }, T).next;
    const { summary } = applyAgentMemory(s, 'show', {}, T);
    expect(summary).toContain('AGENT WORKING MEMORY');
    expect(summary).toContain('Goal: add bass');
    expect(summary).toContain('1. look at harmony');
  });
});

describe('renderScratchpad', () => {
  it('is empty-string for an empty scratchpad', () => {
    expect(renderScratchpad(emptyScratchpad())).toBe('');
  });

  it('only shows sections that have content', () => {
    const s = applyAgentMemory(emptyScratchpad(), 'set_goal', { goal: 'g' }).next;
    const out = renderScratchpad(s);
    expect(out).toContain('Goal: g');
    expect(out).not.toContain('Plan:');
    expect(out).not.toContain('Tried so far');
  });
});

describe('readScratchpadFromUnknown', () => {
  it('tolerates missing fields and bad shapes', () => {
    expect(readScratchpadFromUnknown(null)).toEqual(emptyScratchpad());
    expect(readScratchpadFromUnknown('nope')).toEqual(emptyScratchpad());
    const partial = readScratchpadFromUnknown({ goal: 'x', plan: ['a', 2, 'b'], tried: [{ step: 's' }, 'bad'] });
    expect(partial.goal).toBe('x');
    expect(partial.plan).toEqual(['a', 'b']);
    expect(partial.tried).toEqual([{ step: 's', outcome: 'ok' }]);
  });
});

describe('buildProjectSnapshot integration', () => {
  it('omits the scratchpad block when metadata has no scratchpad', () => {
    const snap = buildProjectSnapshot(project({}));
    expect(snap).not.toContain('AGENT WORKING MEMORY');
  });

  it('renders the scratchpad block from metadata', () => {
    const s = applyAgentMemory(emptyScratchpad(), 'set_goal', { goal: 'punchier mix' }).next;
    const s2 = applyAgentMemory(s, 'set_plan', { plan: ['analyze_harmony', 'generate_midi bass'] }).next;
    const snap = buildProjectSnapshot(project({ copilotScratchpad: s2 as unknown as Record<string, unknown> }));
    expect(snap).toContain('AGENT WORKING MEMORY');
    expect(snap).toContain('Goal: punchier mix');
    expect(snap).toContain('1. analyze_harmony');
  });
});

describe('DAW_TOOLS registration', () => {
  it('exposes agent_memory as the first tool', () => {
    const tool = DAW_TOOLS.find((t) => t.name === 'agent_memory');
    expect(tool).toBeDefined();
    expect(tool?.input_schema.required).toEqual(['action']);
    expect(DAW_TOOLS[0]?.name).toBe('agent_memory');
  });
});
