import type { AnyWorkletCapableContext } from './audioContext';

export function requireSoundfontInstrumentContext(
  instrument: { context?: AnyWorkletCapableContext }
): AnyWorkletCapableContext {
  if (!instrument.context) {
    throw new Error('SoundFont instrument is not bound to an AudioContext.');
  }
  return instrument.context;
}
