import { describe, it, expect } from 'vitest';
import { HookBrain, generateHooks } from '../src/core-music/hook-brain/HookBrain';
import type { Hook, HookSet } from '../src/core-music/types/hook';

describe('Task 3 — HookBrain Reusable Motif Generator', () => {
  it('generates a HookSet containing Main Hook, Supporting Hook, and Counter Melody', () => {
    const brain = new HookBrain();
    const hooks: HookSet = brain.generateHooks({
      key: 'G Major',
      genre: 'modern pop',
      tempo: 118,
      seed: 42,
    });

    expect(hooks).toBeDefined();
    expect(hooks.mainHook).toBeDefined();
    expect(hooks.supportingHook).toBeDefined();
    expect(hooks.counterMelody).toBeDefined();
    expect(hooks.allHooks.length).toBe(3);

    // Verify Main Hook structure
    expect(hooks.mainHook.id).toBe('main_hook');
    expect(hooks.mainHook.melody.length).toBeGreaterThan(0);
    expect(hooks.mainHook.rhythm.length).toBeGreaterThan(0);
    expect(hooks.mainHook.intervalPattern.length).toBeGreaterThan(0);
    expect(hooks.mainHook.contour).toBeDefined();

    // Verify Supporting Hook structure
    expect(hooks.supportingHook.id).toBe('supporting_hook');
    expect(hooks.supportingHook.melody.length).toBeGreaterThan(0);

    // Verify Counter Melody structure
    expect(hooks.counterMelody.id).toBe('counter_melody');
    expect(hooks.counterMelody.melody.length).toBeGreaterThan(0);
  });

  it('each Hook contains id, melody, contour, rhythm, and intervalPattern objects', () => {
    const hooks = generateHooks({ key: 'C Minor', seed: 999 });

    for (const hook of hooks.allHooks) {
      expect(hook.id).toBeTypeOf('string');
      expect(Array.isArray(hook.melody)).toBe(true);
      expect(Array.isArray(hook.rhythm)).toBe(true);
      expect(Array.isArray(hook.intervalPattern)).toBe(true);
      expect(['ascending', 'descending', 'arch', 'wave', 'jagged']).includes(hook.contour);

      // Verify melody notes inside Hook
      for (const note of hook.melody) {
        expect(note.pitch).toBeGreaterThan(0);
        expect(note.startBeat).toBeGreaterThanOrEqual(0);
        expect(note.duration).toBeGreaterThan(0);
        expect(note.velocity).toBeGreaterThan(0);
      }
    }
  });

  it('never generates an entire song — only reusable musical ideas', () => {
    const hooks = generateHooks({ seed: 123 });
    const jsonStr = JSON.stringify(hooks);

    // HookBrain only outputs hooks, not track/clip arrangement objects
    expect(jsonStr.includes('tracks')).toBe(false);
    expect(jsonStr.includes('clips')).toBe(false);
    expect(jsonStr.includes('totalBars')).toBe(false);
  });
});
