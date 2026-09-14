import * as Tone from 'tone';

export type NativeAudioContext = AudioContext | OfflineAudioContext;

export type WorkletCapableContext = AudioContext & {
  audioWorklet: AudioWorklet;
};

export interface AudioClockInfo {
  sampleRate: number;
  /** AudioContext.baseLatency — engine callback / buffer. */
  engineMs: number | null;
  /** AudioContext.outputLatency — hardware + driver + wireless. */
  deviceMs: number | null;
  lookAheadMs: number | null;
}

/** ~50 ms preferred output buffer. Numeric hint beats 'playback' (huge) and 'interactive' (underruns). */
export const ENGINE_LATENCY_HINT_SECONDS = 0.05;
/** How far ahead Tone schedules Transport callbacks. 50 ms was too tight once playhead UI is busy. */
const TONE_LOOKAHEAD_SECONDS = 0.1;
const TONE_UPDATE_INTERVAL_SECONDS = 0.05;
const PREFERRED_SAMPLE_RATE = 48000;

let sharedAudioContext: AudioContext | null = null;

export function isOfflineAudioContext(value: unknown): value is OfflineAudioContext {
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

function applyToneClock(context: AudioContext): void {
  const current = Tone.getContext();
  if (current.rawContext !== context) {
    Tone.setContext(context);
  }
  const tone = Tone.getContext();
  try {
    tone.lookAhead = TONE_LOOKAHEAD_SECONDS;
    if ('updateInterval' in tone) {
      (tone as { updateInterval: number }).updateInterval = TONE_UPDATE_INTERVAL_SECONDS;
    }
  } catch {
    /* Tone clock fields are read-only on some builds */
  }
}

function createAudioContext(): AudioContext {
  if (typeof AudioContext === 'undefined') {
    throw new Error('Web Audio is unavailable in this Electron renderer.');
  }

  try {
    return new AudioContext({
      latencyHint: ENGINE_LATENCY_HINT_SECONDS,
      sampleRate: PREFERRED_SAMPLE_RATE
    });
  } catch {
    return new AudioContext({ latencyHint: ENGINE_LATENCY_HINT_SECONDS });
  }
}

export function getNativeAudioContext(): AudioContext {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    applyToneClock(sharedAudioContext);
    return sharedAudioContext;
  }

  sharedAudioContext = createAudioContext();
  applyToneClock(sharedAudioContext);
  return sharedAudioContext;
}

export function getToneRawAudioContext(): NativeAudioContext | null {
  return unwrapNativeAudioContext(Tone.getContext());
}

export function getOfflineAudioContextIfActive(): OfflineAudioContext | null {
  const raw = getToneRawAudioContext();
  return raw && isOfflineAudioContext(raw) ? raw : null;
}

export function isOfflineRenderingActive(): boolean {
  return getOfflineAudioContextIfActive() !== null;
}

export function getActiveAudioContextForCurrentTone(): NativeAudioContext {
  const offline = getOfflineAudioContextIfActive();
  if (offline) {
    return offline;
  }
  return getNativeAudioContext();
}

export function peekNativeAudioContext(): AudioContext | null {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }

  const toneContext = unwrapNativeAudioContext(Tone.getContext());
  return toneContext instanceof AudioContext ? toneContext : null;
}

export function getAudioClockInfo(ctx?: AudioContext | null): AudioClockInfo | null {
  const context = ctx ?? peekNativeAudioContext();
  if (!context) return null;
  const engineMs = typeof context.baseLatency === 'number' ? context.baseLatency * 1000 : null;
  const deviceMs = typeof context.outputLatency === 'number' ? context.outputLatency * 1000 : null;
  const lookAhead = Tone.getContext()?.lookAhead;
  return {
    sampleRate: context.sampleRate,
    engineMs,
    deviceMs,
    lookAheadMs: typeof lookAhead === 'number' ? lookAhead * 1000 : null
  };
}

export function getWorkletAudioContext(): WorkletCapableContext {
  const context = getNativeAudioContext();

  if (!('audioWorklet' in context)) {
    throw new Error('SoundFont playback requires an AudioContext with audioWorklet support.');
  }

  return context as WorkletCapableContext;
}

export type AnyWorkletCapableContext = NativeAudioContext & {
  audioWorklet: AudioWorklet;
};

export function isWorkletCapableNativeContext(
  context: BaseAudioContext
): context is AnyWorkletCapableContext {
  return 'audioWorklet' in context;
}

export function supportsOfflineAudioWorklet(): boolean {
  if (typeof OfflineAudioContext === 'undefined') {
    return false;
  }
  return 'audioWorklet' in OfflineAudioContext.prototype;
}

export async function resumeNativeAudioContext(): Promise<AudioContext> {
  const context = getNativeAudioContext();

  if (context.state === 'suspended') {
    await context.resume();
  }

  applyToneClock(context);
  return context;
}

export function getToneTransport() {
  applyToneClock(getNativeAudioContext());
  return Tone.getTransport();
}
