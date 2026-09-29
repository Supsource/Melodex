import { describe, expect, it } from 'vitest';
import { executeDawTool } from '../src/renderer/services/dawToolExecutor';
import { createProject } from '../src/services/aiPlan';
import { formatMidiGenProgress } from '../src/renderer/lib/midiGenProgress';
import { harness } from './helpers/midiFixture';

describe('timeline focus after place_generated_midi', () => {
  it('reports the real earliest/latest bar of what was placed, not hardcoded bars', async () => {
    const calls: Array<[number, number]> = [];
    const h = harness({ ...createProject({ name: 't' }), bpm: 90 }, { focusTimeline: (a: number, b: number) => calls.push([a, b]) });
    const gen = await executeDawTool('generate_midi', { prompt: 'x', bars: 4 }, h.ctx);
    const id = /candidate: (gen-\w+)/.exec(gen)![1]!;
    await executeDawTool('place_generated_midi', {
      candidateId: id,
      placements: [
        { part: 0, startBar: 21, newTrack: { name: 'Kit', type: 'drum' } },
        { part: 1, startBar: 23, lengthBars: 2, newTrack: { name: 'Bass', type: 'bass' } }
      ]
    }, h.ctx);
    expect(calls).toEqual([[21, 24]]);
  });

  it('does not request focus when placement fails', async () => {
    const calls: unknown[] = [];
    const h = harness({ ...createProject({ name: 't' }), bpm: 90 }, { focusTimeline: () => calls.push(1) });
    await expect(executeDawTool('place_generated_midi', { candidateId: 'nope', placements: [{ part: 0, startBar: 1 }] }, h.ctx)).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe('generation progress labels', () => {
  it('shows only real numbers and honest states', () => {
    expect(formatMidiGenProgress({ phase: 'starting' })).toBe('Starting Text2MIDI…');
    expect(formatMidiGenProgress({ phase: 'running', done: 842, total: 1600 })).toBe('Generating MIDI · 842 / 1600 tokens');
    expect(formatMidiGenProgress({ phase: 'running', done: 0, total: 0 })).toBe('Generating MIDI…');
    expect(formatMidiGenProgress({ phase: 'done' })).toBe('MIDI generated · placing into project…');
    expect(formatMidiGenProgress({ phase: 'failed', error: 'x' })).toBe('MIDI generation failed');
  });
});
