import { describe, expect, it } from 'vitest';

import {
  normalizeInstrumentActionParameters,
  resolveTrackReferenceFromParameters,
} from '../src/musicEngine/trackReference';

describe('trackReference', () => {
  it('flattens object instrument parameters into canonical fields', () => {
    const normalized = normalizeInstrumentActionParameters({
      instrument: {
        type: 'bass',
        style: 'groovy',
        sync: 'kick',
        instrumentHint: 'lofiSubBass',
      },
      section: 'verse',
    });

    expect(normalized.trackType).toBe('bass');
    expect(normalized.trackName).toBe('LofiSubBass');
    expect(normalized.instrumentHint).toBe('lofiSubBass');
    expect(normalized.style).toBe('groovy');
    expect(normalized.sync).toBe('kick');
  });

  it('resolves string trackType directly', () => {
    const resolved = resolveTrackReferenceFromParameters({ trackType: 'drums' });
    expect(resolved.trackType).toBe('drums');
    expect(resolved.displayName).toBe('Drums');
  });

  it('keeps sitar identity when the prompt says sitar hook', () => {
    const resolved = resolveTrackReferenceFromParameters({ trackName: 'sitar hook' });
    expect(resolved.trackType).toBe('sitar');
    expect(resolved.instrumentHint).toBe('sitar');
    expect(resolved.displayName?.toLowerCase()).toContain('sitar');
  });

  it('resolves sitar melody and add-sitar prompts before generic lead/melody/hook', () => {
    for (const source of ['sitar', 'sitar melody', 'sitar hook', 'add a smooth sitar melody']) {
      const resolved = resolveTrackReferenceFromParameters({ trackName: source });
      expect(resolved.trackType).toBe('sitar');
      expect(resolved.instrumentHint).toBe('sitar');
      expect(resolved.displayName).toBe('Sitar');
    }
  });
});
