import {
  getNativeAudioContext,
  peekNativeAudioContext,
  getWorkletAudioContext,
  isNativeAudioContext,
  isOfflineAudioContext,
  isWorkletCapableNativeContext,
  type WorkletCapableContext,
  type AnyWorkletCapableContext
} from './audioContext';
import { getMasterBus, createMasterBus } from '../../renderer/audio/masterBus';

// @ts-ignore - Virtual module provided by plugin
import bundledWorkletCode from 'bundled-worklet.js';

const DEFAULT_SOUNDFONT_PATH = 'soundfonts/MuseScore_General.sf3';
const DEFAULT_SOUNDBANK_ID = 'melodex-general-midi';
const MIN_SCHEDULE_AHEAD_SECONDS = 0.001;
const SOUNDFONT_LOAD_TIMEOUT_MS = 15_000;
const WORKLET_PROCESSOR_NAME = 'melodex-soundfont-processor';

let workletBlobUrl: string | null = null;

function getWorkletBlobUrl(): string {
  if (workletBlobUrl) {
    return workletBlobUrl;
  }
  // bundledWorkletCode is the bundled string of the worklet
  // @ts-ignore - Virtual module returns string
  const code: string = bundledWorkletCode;
  if (typeof code !== 'string' || code.length === 0) {
    throw new Error('Worklet bundle is empty — bundled-worklet.js failed to load. Check vite audioWorkletPlugin.');
  }
  const blob = new Blob([code], { type: 'text/javascript' });
  workletBlobUrl = URL.createObjectURL(blob);
  return workletBlobUrl;
}

export interface SoundfontEngineInstrument {
  channel: number;
  programNumber: number;
  isPercussion: boolean;
}

interface PendingRequest {
  reject: (reason?: unknown) => void;
  resolve: (value: unknown) => void;
  timeoutId: number;
}

interface WorkletResponse {
  type: string;
  requestId?: string;
  message?: string;
  phase?: string;
  stack?: string;
}

interface SoundfontRuntime {
  context: AnyWorkletCapableContext;
  node: AudioWorkletNode;
  configuredChannels: Map<number, SoundfontEngineInstrument>;
  pendingRequests: Map<string, PendingRequest>;
  readyPromise: Promise<void>;
  rejectReady: (reason?: unknown) => void;
  resolveReady: () => void;
}

const runtimeCache = new WeakMap<BaseAudioContext, Promise<SoundfontRuntime>>();
const loadedWorkletModules = new WeakSet<AnyWorkletCapableContext>();

function timeoutMessage(operation: string, timeoutMs: number): Error {
  return new Error(`${operation} timed out after ${timeoutMs}ms.`);
}

function toError(error: unknown, fallbackMessage: string): Error {
  if (error instanceof Error) {
    return error;
  }

  if (typeof error === 'string' && error.length > 0) {
    return new Error(error);
  }

  return new Error(fallbackMessage);
}

async function withTimeout<T>(
  promise: Promise<T>,
  operation: string,
  timeoutMs = SOUNDFONT_LOAD_TIMEOUT_MS
): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(timeoutMessage(operation, timeoutMs));
    }, timeoutMs);

    promise
      .then((value) => {
        window.clearTimeout(timeoutId);
        resolve(value);
      })
      .catch((error) => {
        window.clearTimeout(timeoutId);
        reject(error);
      });
  });
}

function isWorkletCapableContext(context: BaseAudioContext): context is AnyWorkletCapableContext {
  return 'audioWorklet' in context;
}

let audioContextLogged = false;

function getAudioContext(): WorkletCapableContext {
  const context = getWorkletAudioContext();

  if (!audioContextLogged) {
    console.info('[SoundfontEngine] AudioContext ready', {
      contextState: context.state,
      sampleRate: context.sampleRate
    });
    audioContextLogged = true;
  }

  return context;
}

function assertValidAudioWorkletContext(context: BaseAudioContext): asserts context is AnyWorkletCapableContext {
  if (!isNativeAudioContext(context)) {
    throw new Error('Invalid audio context passed to AudioWorkletNode');
  }

  if (!isWorkletCapableContext(context)) {
    throw new Error('SoundFont playback requires an AudioContext with audioWorklet support.');
  }
}

async function ensureWorkletModule(context: AnyWorkletCapableContext): Promise<void> {
  if (loadedWorkletModules.has(context)) {
    return;
  }

  const blobUrl = getWorkletBlobUrl();
  const addModulePromise = context.audioWorklet.addModule(blobUrl);
  const timeoutMs = 8_000;
  try {
    await withTimeout(addModulePromise, `Loading AudioWorklet module (${isOfflineAudioContext(context) ? 'Offline' : 'Live'})`, timeoutMs);
  } catch (error) {
    console.error('[SoundfontEngine] audioWorklet.addModule failed/timed out', {
      processorUrl: blobUrl,
      contextState: (context as unknown as { state?: string }).state,
      contextType: isOfflineAudioContext(context) ? 'OfflineAudioContext' : 'AudioContext',
      error
    });
    throw error;
  }
  loadedWorkletModules.add(context);
  console.info('[SoundfontEngine] Audio worklet module loaded', {
    processorUrl: blobUrl,
    contextState: (context as unknown as { state?: string }).state,
    contextType: isOfflineAudioContext(context) ? 'OfflineAudioContext' : 'AudioContext'
  });
}

function createWorkletNode(context: BaseAudioContext): AudioWorkletNode {
  assertValidAudioWorkletContext(context);

  try {
    const node = new AudioWorkletNode(context, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 16,
      outputChannelCount: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
      processorOptions: {
        enableEffects: false,
        initialTime: context.currentTime
      }
    });

    console.info('[SoundfontEngine] AudioWorkletNode created', {
      name: WORKLET_PROCESSOR_NAME,
      numberOfInputs: node.numberOfInputs,
      numberOfOutputs: node.numberOfOutputs,
      contextState: context.state
    });

    return node;
  } catch (error) {
    console.error('[SoundfontEngine] AudioWorkletNode creation failed', {
      name: WORKLET_PROCESSOR_NAME,
      error
    });
    throw new Error(`Could not create the audio worklet: ${toError(error, 'AudioWorkletNode creation failed.').message}`);
  }
}

function bindRuntimePort(runtime: SoundfontRuntime): void {
  runtime.node.port.onmessage = (event: MessageEvent<WorkletResponse>) => {
    const message = event.data;

    if (message.type === 'ready') {
      runtime.resolveReady();
      console.info('[SoundfontEngine] Audio worklet processor ready');
      return;
    }

    if (message.type === 'error') {
      const error = new Error(message.message ?? `Audio worklet error during ${message.phase ?? 'unknown phase'}.`);

      if (message.stack) {
        error.stack = message.stack;
      }

      console.error('[SoundfontEngine] Audio worklet error', message);

      if (message.requestId) {
        const pending = runtime.pendingRequests.get(message.requestId);

        if (pending) {
          runtime.pendingRequests.delete(message.requestId);
          window.clearTimeout(pending.timeoutId);
          pending.reject(error);
          return;
        }
      }

      runtime.rejectReady(error);
      return;
    }

    if (message.requestId) {
      const pending = runtime.pendingRequests.get(message.requestId);

      if (!pending) {
        return;
      }

      runtime.pendingRequests.delete(message.requestId);
      window.clearTimeout(pending.timeoutId);
      pending.resolve(message);
    }
  };
}

function postRequest(
  runtime: SoundfontRuntime,
  type: string,
  payload: Record<string, unknown>,
  operation: string,
  transfer: Transferable[] = []
): Promise<void> {
  const requestId = crypto.randomUUID();

  return new Promise<void>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      runtime.pendingRequests.delete(requestId);
      reject(timeoutMessage(operation, SOUNDFONT_LOAD_TIMEOUT_MS));
    }, SOUNDFONT_LOAD_TIMEOUT_MS);

    runtime.pendingRequests.set(requestId, {
      resolve: () => resolve(),
      reject,
      timeoutId
    });

    runtime.node.port.postMessage(
      {
        type,
        requestId,
        ...payload
      },
      transfer
    );
  });
}

function postEvent(runtime: SoundfontRuntime, type: string, payload: Record<string, unknown>): void {
  runtime.node.port.postMessage({
    type,
    ...payload
  });
}

async function loadSoundfontBytes(): Promise<ArrayBuffer> {
  if (window.electron?.app.readAssetFile) {
    const file = await window.electron.app.readAssetFile(DEFAULT_SOUNDFONT_PATH);
    const soundBankBuffer = file.slice().buffer;
    console.info('[SoundfontEngine] Loaded SoundFont from filesystem bridge', {
      relativePath: DEFAULT_SOUNDFONT_PATH,
      bytes: file.byteLength
    });

    return soundBankBuffer;
  }

  const fetchPath = `/${DEFAULT_SOUNDFONT_PATH}`;
  const response = await fetch(fetchPath);

  if (!response.ok) {
    throw new Error(
      `Unable to load MuseScore_General.sf3 from ${fetchPath}. Add the soundfont to assets/soundfonts/.`
    );
  }

  const soundBankBuffer = await response.arrayBuffer();
  console.info('[SoundfontEngine] Loaded SoundFont via fetch fallback', {
    fetchPath,
    bytes: soundBankBuffer.byteLength
  });
  return soundBankBuffer;
}

function scheduledTime(context: BaseAudioContext, time: number): number {
  return Math.max(context.currentTime + MIN_SCHEDULE_AHEAD_SECONDS, time);
}

function midiVelocity(value: number): number {
  return Math.max(1, Math.min(127, Math.round(value * 127)));
}

export function disposeRuntimeForContext(context: BaseAudioContext): void {
  runtimeCache.delete(context);
  // WeakSet entry remains until GC; WeakSet has no delete for offline path reuse safety
}

function runtimeForContext(context: AnyWorkletCapableContext): Promise<SoundfontRuntime> {
  const cached = runtimeCache.get(context);

  if (cached) {
    return cached;
  }

  const nextRuntime = (async () => {
    const isOffline = isOfflineAudioContext(context);
    console.info('[SoundfontEngine] Initializing runtime', {
      contextState: (context as unknown as { state?: string }).state,
      contextType: isOffline ? 'OfflineAudioContext' : 'AudioContext',
      sampleRate: (context as unknown as { sampleRate?: number }).sampleRate
    });

    // OfflineAudioContext does not need resume() — it starts via startRendering().
    // For live AudioContext, attempt resume if suspended, but don't block offline.
    if (!isOffline && 'resume' in context && typeof context.resume === 'function' && context.state !== 'running') {
      try {
        await context.resume();
        console.info('[SoundfontEngine] AudioContext resumed', {
          contextState: context.state
        });
      } catch (error) {
        console.warn('[SoundfontEngine] AudioContext resume failed (may require user gesture)', {
          contextState: context.state,
          error
        });
      }
    }
    await ensureWorkletModule(context);

    const node = createWorkletNode(context);

    // For offline contexts, use an ephemeral master bus that does not pollute
    // the live singleton. For live contexts keep the shared bus.
    if (isOffline) {
      const offlineBus = createMasterBus(context as unknown as AudioContext);
      void offlineBus;
      console.info('[SoundfontEngine] Offline worklet 16-out; ephemeral master bus created.');
    } else {
      const masterBus = getMasterBus(context as unknown as AudioContext);
      void masterBus;
      console.info('[SoundfontEngine] Worklet 16-out; track strips sum into master bus.');
    }

    let resolveReady = () => {};
    let rejectReady = (_reason?: unknown) => {};
    const readyPromise = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });

    const runtime: SoundfontRuntime = {
      context,
      node,
      configuredChannels: new Map<number, SoundfontEngineInstrument>(),
      pendingRequests: new Map<string, PendingRequest>(),
      readyPromise,
      rejectReady,
      resolveReady
    };

    bindRuntimePort(runtime);
    runtime.node.port.start();

    await withTimeout(runtime.readyPromise, 'Initializing AudioWorklet processor');

    const soundBankBuffer = await loadSoundfontBytes();
    const bytes = soundBankBuffer.byteLength;

    await postRequest(
      runtime,
      'loadSoundBank',
      {
        bankOffset: 0,
        soundBankBuffer,
        soundBankId: DEFAULT_SOUNDBANK_ID
      },
      'Loading SoundFont',
      [soundBankBuffer]
    );

    console.info('[SoundfontEngine] SoundFont loaded', {
      soundBankId: DEFAULT_SOUNDBANK_ID,
      bytes
    });

    return runtime;
  })();

  const guardedRuntime = nextRuntime.catch((error) => {
    runtimeCache.delete(context);
    throw error;
  });

  runtimeCache.set(context, guardedRuntime);
  return guardedRuntime;
}

class SoundfontEngine {
  private loadFailed = false;
  private loadError: string | null = null;

  private async getRuntime(): Promise<SoundfontRuntime> {
    return runtimeForContext(getAudioContext());
  }

  async getRuntimeForContext(context: AnyWorkletCapableContext): Promise<SoundfontRuntime> {
    return runtimeForContext(context);
  }

  async getWorkletNodeForContext(context: AnyWorkletCapableContext): Promise<AudioWorkletNode> {
    const rt = await this.getRuntimeForContext(context);
    return rt.node;
  }

  async getInstrumentForContext(
    programNumber: number,
    context: AnyWorkletCapableContext,
    options?: {
      channel?: number;
      isPercussion?: boolean;
    }
  ): Promise<SoundfontEngineInstrument> {
    const channel = options?.channel ?? 0;
    const isPercussion = options?.isPercussion ?? false;

    try {
      const runtime = await this.getRuntimeForContext(context);
      const configured = runtime.configuredChannels.get(channel);

      if (
        !configured ||
        configured.programNumber !== programNumber ||
        configured.isPercussion !== isPercussion
      ) {
        postEvent(runtime, 'setDrums', {
          channel,
          isPercussion,
          time: runtime.context.currentTime
        });

        if (!isPercussion) {
          postEvent(runtime, 'programChange', {
            channel,
            programNumber,
            time: runtime.context.currentTime
          });
        }

        const instrument = {
          channel,
          programNumber,
          isPercussion
        };

        runtime.configuredChannels.set(channel, instrument);
        console.info('[SoundfontEngine] Instrument configured (offline context)', {
          instrumentId: `${programNumber}`,
          channel,
          programNumber,
          isPercussion
        });
        return instrument;
      }

      console.info('[SoundfontEngine] Instrument cache hit (offline context)', {
        channel,
        programNumber,
        isPercussion
      });
      return configured;
    } catch (error) {
      this.loadFailed = true;
      this.loadError = error instanceof Error ? error.message : String(error);
      console.error('[SoundfontEngine] Failed to get instrument (offline context)', {
        channel,
        programNumber,
        isPercussion,
        error: this.loadError
      });
      throw error;
    }
  }

  async isLoaded(): Promise<boolean> {
    try {
      const runtime = await this.getRuntime();
      return runtime.configuredChannels.size > 0 || !this.loadFailed;
    } catch {
      return false;
    }
  }

  getLoadState(): { loaded: boolean; failed: boolean; error: string | null } {
    return {
      loaded: !this.loadFailed,
      failed: this.loadFailed,
      error: this.loadError
    };
  }

  async getWorkletNode(): Promise<AudioWorkletNode> {
    const rt = await this.getRuntime();
    return rt.node;
  }

  async getInstrument(
    programNumber: number,
    options?: {
      channel?: number;
      isPercussion?: boolean;
    }
  ): Promise<SoundfontEngineInstrument> {
    const channel = options?.channel ?? 0;
    const isPercussion = options?.isPercussion ?? false;

    try {
      const runtime = await this.getRuntime();
      const configured = runtime.configuredChannels.get(channel);

      if (
        !configured ||
        configured.programNumber !== programNumber ||
        configured.isPercussion !== isPercussion
      ) {
        postEvent(runtime, 'setDrums', {
          channel,
          isPercussion,
          time: runtime.context.currentTime
        });

        if (!isPercussion) {
          postEvent(runtime, 'programChange', {
            channel,
            programNumber,
            time: runtime.context.currentTime
          });
        }

        const instrument = {
          channel,
          programNumber,
          isPercussion
        };

        runtime.configuredChannels.set(channel, instrument);
        console.info('[SoundfontEngine] Instrument configured', { 
          instrumentId: `${programNumber}`,
          channel,
          programNumber,
          isPercussion
        });
        return instrument;
      }

      console.info('[SoundfontEngine] Instrument cache hit', {
        channel,
        programNumber,
        isPercussion
      });
      return configured;
    } catch (error) {
      this.loadFailed = true;
      this.loadError = error instanceof Error ? error.message : String(error);
      console.error('[SoundfontEngine] Failed to get instrument', {
        channel,
        programNumber,
        isPercussion,
        error: this.loadError
      });
      throw error;
    }
  }

  async noteOn(
    instrument: SoundfontEngineInstrument,
    midiNote: number,
    velocity: number,
    time: number
  ): Promise<void> {
    const runtime = this.cachedRuntime ?? await this.getRuntime();
    if (!this.cachedRuntime) this.cachedRuntime = runtime;

    const velocityValue = midiVelocity(Math.max(0.15, velocity));
    const eventTime = scheduledTime(runtime.context, time);

    postEvent(runtime, 'noteOn', {
      channel: instrument.channel,
      midiNote,
      time: eventTime,
      velocity: velocityValue
    });
  }

  private cachedRuntime: SoundfontRuntime | null = null;

  async noteOff(
    instrument: SoundfontEngineInstrument,
    midiNote: number,
    time: number
  ): Promise<void> {
    const runtime = this.cachedRuntime ?? await this.getRuntime();
    if (!this.cachedRuntime) this.cachedRuntime = runtime;

    postEvent(runtime, 'noteOff', {
      channel: instrument.channel,
      midiNote,
      time: scheduledTime(runtime.context, time)
    });
  }

  async stopAll(force = true): Promise<void> {
    console.warn('[SoundfontEngine] stopAll()', { force });
    const context = peekNativeAudioContext();

    if (!context) {
      return;
    }

    const runtime = runtimeCache.get(context);

    if (!runtime) {
      return;
    }

    const resolved = await runtime;
    this.cachedRuntime = resolved;
    postEvent(resolved, 'stopAll', {
      force
    });
  }
}

export const soundfontEngine = new SoundfontEngine();
