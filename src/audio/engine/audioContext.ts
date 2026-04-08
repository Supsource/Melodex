import * as Tone from 'tone';

export type NativeAudioContext = AudioContext | OfflineAudioContext;

export type WorkletCapableContext = AudioContext & {
  audioWorklet: AudioWorklet;
};

let sharedAudioContext: AudioContext | null = null;

function isOfflineAudioContext(value: unknown): value is OfflineAudioContext {
  return typeof OfflineAudioContext !== 'undefined' && value instanceof OfflineAudioContext;
}

export function isNativeAudioContext(value: unknown): value is NativeAudioContext {
  return value instanceof AudioContext || isOfflineAudioContext(value);
}

function unwrapNativeAudioContext(value: unknown): NativeAudioContext | null {
  if (isNativeAudioContext(value)) {
    return value;
  }

  if (value && typeof value === 'object' && 'rawContext' in value) {
    return unwrapNativeAudioContext((value as { rawContext?: unknown }).rawContext);
  }

  return null;
}

function syncToneContext(context: AudioContext): void {
  if (Tone.getContext().rawContext !== context) {
    Tone.setContext(context);
  }
}

function createAudioContext(): AudioContext {
  if (typeof AudioContext === 'undefined') {
    throw new Error('Web Audio is unavailable in this Electron renderer.');
  }

  return new AudioContext();
}

export function getNativeAudioContext(): AudioContext {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    syncToneContext(sharedAudioContext);
    return sharedAudioContext;
  }

  const toneContext = unwrapNativeAudioContext(Tone.getContext());
  const nextContext = toneContext instanceof AudioContext ? toneContext : createAudioContext();

  sharedAudioContext = nextContext;
  syncToneContext(nextContext);
  return nextContext;
}

export function peekNativeAudioContext(): AudioContext | null {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }

  const toneContext = unwrapNativeAudioContext(Tone.getContext());
  return toneContext instanceof AudioContext ? toneContext : null;
}

export function getWorkletAudioContext(): WorkletCapableContext {
  const context = getNativeAudioContext();

  if (!('audioWorklet' in context)) {
    throw new Error('SoundFont playback requires an AudioContext with audioWorklet support.');
  }

  return context as WorkletCapableContext;
}

export async function resumeNativeAudioContext(): Promise<AudioContext> {
  const context = getNativeAudioContext();

  if (context.state === 'suspended') {
    await context.resume();
  }

  return context;
}

export function getToneTransport() {
  syncToneContext(getNativeAudioContext());
  return Tone.getTransport();
}
