import { describe, expect, it } from 'vitest';

import { compileInstrumentRoles, type MusicPlanCompileInput } from '../src/core-music/bridge/compileMusicPlan';

describe('pad MIDI must not land on an FX track', () => {
  it('binds pads to a pads track even when an FX track is present', () => {
    const plan: MusicPlanCompileInput = {
      tempo: 85,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      structure: [{ section: 'intro', bars: 8 }],
      harmony: { progression: ['Am'], rhythmPattern: 'on-the-beat' },
      tracks: [
        { type: 'drums' },
        { type: 'bass' },
        { type: 'chords' },
        { type: 'pads', instrumentHint: 'tapePad' }
      ]
    };

    const roles = compileInstrumentRoles(plan, [
      { id: 'drums', type: 'drums', name: 'VinylKit' },
      { id: 'bass', type: 'bass', name: 'WarmTapeBass' },
      { id: 'piano', type: 'piano', name: 'Rhodes' },
      { id: 'fx', type: 'fx', name: 'Fx', instrumentId: 'fx_pad' },
      { id: 'pads', type: 'pads', name: 'Pads', instrumentId: 'tapePad' }
    ]);

    const padRole = roles.find((role) => role.role === 'texture');
    expect(padRole?.trackId).toBe('pads');
    expect(roles.find((role) => role.trackId === 'fx')?.role).toBe('fx');
  });

  it('does not assign pad texture to FX when no pads track exists', () => {
    const plan: MusicPlanCompileInput = {
      tempo: 85,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      structure: [{ section: 'intro', bars: 8 }],
      harmony: { progression: ['Am'], rhythmPattern: 'on-the-beat' },
      tracks: [{ type: 'pads', instrumentHint: 'tapePad' }]
    };

    const roles = compileInstrumentRoles(plan, [
      { id: 'fx', type: 'fx', name: 'Fx', instrumentId: 'fx_riser' }
    ]);

    expect(roles.every((role) => role.trackId !== 'fx' || role.role === 'fx')).toBe(true);
    expect(roles.some((role) => role.role === 'texture' && role.trackId === 'fx')).toBe(false);
  });
});
