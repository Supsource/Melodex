import { describe, expect, it } from 'vitest';

import { soundfontExportRendererId } from '../src/audio/engine/soundBanks';
import {
  isExplicitNonSoundfontInstrument,
  resolveSoundfontPatch
} from '../src/audio/engine/instrumentManager';

describe('export SoundFont vs explicit renderer classification', () => {
  it('routes registry GM instruments such as rhodes through the SoundFont host', () => {
    expect(isExplicitNonSoundfontInstrument('rhodes')).toBe(false);
    const patch = resolveSoundfontPatch('rhodes');
    expect(patch.programNumber).toBe(4);
    expect(patch.isPercussion).toBe(false);
  });

  it('exports vinylKit neural drums as GM percussion, not a neural stem', () => {
    expect(isExplicitNonSoundfontInstrument('vinylKit', 'neural:drums:v1')).toBe(false);
    const patch = resolveSoundfontPatch('vinylKit', { rendererId: 'neural:drums:v1' });
    expect(patch.programNumber).toBe(0);
    expect(patch.isPercussion).toBe(true);
  });

  it('ignores sampled and neural renderer ids for the SoundFont host', () => {
    expect(isExplicitNonSoundfontInstrument('rhodes', 'sampled:kit_lofi')).toBe(false);
    expect(isExplicitNonSoundfontInstrument('rhodes', 'neural:drums')).toBe(false);
    expect(isExplicitNonSoundfontInstrument('drum_acoustic', 'sampled:kit_lofi')).toBe(false);
    expect(soundfontExportRendererId('neural:drums:v1')).toBeUndefined();
    expect(soundfontExportRendererId('sampled:kit_lofi')).toBeUndefined();
    expect(soundfontExportRendererId('synth:analog')).toBeUndefined();
    expect(soundfontExportRendererId('sf3:melodex-general-midi:4')).toBe('sf3:melodex-general-midi:4');
  });

  it('maps a typical generated lofi song to GM SoundFont patches', () => {
    expect(resolveSoundfontPatch('vinylKit').isPercussion).toBe(true);
    expect(resolveSoundfontPatch('warmTapeBass').programNumber).toBe(33);
    expect(resolveSoundfontPatch('rhodes').programNumber).toBe(4);
    expect(resolveSoundfontPatch('lofiSubBass').programNumber).toBe(38);
    expect(resolveSoundfontPatch('stringEnsemble').programNumber).toBe(48);
    for (const id of ['vinylKit', 'warmTapeBass', 'rhodes', 'lofiSubBass', 'stringEnsemble'] as const) {
      expect(isExplicitNonSoundfontInstrument(id)).toBe(false);
    }
  });
});
