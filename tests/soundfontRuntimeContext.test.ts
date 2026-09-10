import { describe, expect, it } from 'vitest';

import { requireSoundfontInstrumentContext } from '../src/audio/engine/soundfontInstrumentContext';
import type { AnyWorkletCapableContext } from '../src/audio/engine/audioContext';

describe('SoundFont instrument context binding', () => {
  it('throws when an instrument is not bound to a context', () => {
    expect(() =>
      requireSoundfontInstrumentContext({
        channel: 0,
        programNumber: 0,
        isPercussion: false
      } as never)
    ).toThrow(/not bound to an AudioContext/);
  });

  it('returns the stamped context and never substitutes a different one', () => {
    const live = { id: 'live' } as unknown as AnyWorkletCapableContext;
    const offline = { id: 'offline' } as unknown as AnyWorkletCapableContext;
    const instrument = {
      channel: 0,
      programNumber: 0,
      isPercussion: false,
      context: offline
    };
    expect(requireSoundfontInstrumentContext(instrument)).toBe(offline);
    expect(requireSoundfontInstrumentContext(instrument)).not.toBe(live);
  });
});
