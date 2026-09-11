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
import { DEFAULT_SOUNDBANK_ID, SOUND_BANKS, soundBankById } from './soundBanks';
import { requireSoundfontInstrumentContext } from './soundfontInstrumentContext';

// @ts-ignore - Virtual module provided by plugin
import bundledWorkletCode from 'bundled-worklet.js';
export const MIN_SCHEDULE_AHEAD_SECONDS = 0.001;
/** Live SpessaSynth worklet mixes MIDI channels internally; Chromium sees one stereo bus. */
export const LIVE_SOUNDFONT_WORKLET_OUTPUTS = 1;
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
  soundBankId?: string;
  bankOffset?: number;
  /** AudioContext that owns the worklet this instrument was configured on. */
  context: AnyWorkletCapableContext;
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
  loadedBankIds: Set<string>;
}

const runtimeCache = new WeakMap<BaseAudioContext, Promise<SoundfontRuntime>>();
const resolvedRuntimes = new WeakMap<BaseAudioContext, SoundfontRuntime>();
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
      numberOfOutputs: LIVE_SOUNDFONT_WORKLET_OUTPUTS,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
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

export async function loadSoundBankBytes(relativePath: string, required: boolean): Promise<ArrayBuffer | null> {
  try {
    if (window.electron?.app.readAssetFile) {
      const file = await window.electron.app.readAssetFile(relativePath);
      if (!file?.byteLength) {
        if (required) {
          throw new Error(`SoundFont missing at ${relativePath}`);
        }
        return null;
      }
      console.info('[SoundfontEngine] Loaded SoundFont from filesystem bridge', {
        relativePath,
        bytes: file.byteLength
      });
      return file.slice().buffer;
    }

    const fetchPath = `/${relativePath}`;
    const response = await fetch(fetchPath);
    if (!response.ok) {
      if (required) {
        throw new Error(
          `Unable to load ${relativePath} from ${fetchPath}. Add the soundfont to assets/soundfonts/.`
        );
      }
      return null;
    }
    const soundBankBuffer = await response.arrayBuffer();
    console.info('[SoundfontEngine] Loaded SoundFont via fetch fallback', {
      fetchPath,
      bytes: soundBankBuffer.byteLength
    });
    return soundBankBuffer;
  } catch (error) {
    if (required) throw error;
    console.info('[SoundfontEngine] Optional sound bank skipped', { relativePath, error });
    return null;
  }
}

function peekResolvedRuntime(context: BaseAudioContext): SoundfontRuntime | null {
  return resolvedRuntimes.get(context) ?? null;
}

function scheduledTime(context: BaseAudioContext, time: number): number {
  return Math.max(context.currentTime + MIN_SCHEDULE_AHEAD_SECONDS, time);
}

export interface SoundfontMidiTimelineEvent {
  t: number;
  on: 0 | 1;
  ch: number;
  midi: number;
  vel?: number;
}

function postNoteEvent(
  runtime: SoundfontRuntime,
  type: 'noteOn' | 'noteOff',
  instrument: SoundfontEngineInstrument,
  midiNote: number,
  time: number,
  velocity?: number
): void {
  const eventTime = scheduledTime(runtime.context, time);
  if (type === 'noteOn') {
    postEvent(runtime, 'noteOn', {
      channel: instrument.channel,
      midiNote,
      time: eventTime,
      velocity
    });
    return;
  }
  postEvent(runtime, 'noteOff', {
    channel: instrument.channel,
    midiNote,
    time: eventTime
  });
}

export function midiVelocity(value: number): number {
  return Math.max(1, Math.min(127, Math.round(value * 127)));
}

export const BANK_SELECT_MSB = 0;
export const BANK_SELECT_LSB = 32;

function resolveLoadedBank(runtime: SoundfontRuntime, soundBankId?: string) {
  if (soundBankId && runtime.loadedBankIds.has(soundBankId)) {
    const spec = soundBankById(soundBankId);
    if (spec) return spec;
  }
  return soundBankById(DEFAULT_SOUNDBANK_ID)!;
}

function configureSoundfontChannel(
  runtime: SoundfontRuntime,
  programNumber: number,
  channel: number,
  isPercussion: boolean,
  soundBankId?: string
): SoundfontEngineInstrument {
  const bank = resolveLoadedBank(runtime, soundBankId);
  const configured = runtime.configuredChannels.get(channel);
  if (
    configured &&
    configured.programNumber === programNumber &&
    configured.isPercussion === isPercussion &&
    configured.soundBankId === bank.id
  ) {
    configured.context = runtime.context;
    return configured;
  }

  const time = runtime.context.currentTime;
  postEvent(runtime, 'setDrums', { channel, isPercussion, time });
  if (!isPercussion) {
    postEvent(runtime, 'controllerChange', { channel, controller: BANK_SELECT_MSB, value: bank.bankOffset, time });
    postEvent(runtime, 'controllerChange', { channel, controller: BANK_SELECT_LSB, value: 0, time });
    postEvent(runtime, 'programChange', { channel, programNumber, time });
  }

  const instrument: SoundfontEngineInstrument = {
    channel,
    programNumber,
    isPercussion,
    soundBankId: bank.id,
    bankOffset: bank.bankOffset,
    context: runtime.context
  };
  runtime.configuredChannels.set(channel, instrument);
  console.info('[SoundfontEngine] Instrument configured', {
    instrumentId: `${programNumber}`,
    channel,
    programNumber,
    isPercussion,
    soundBankId: bank.id,
    bankOffset: bank.bankOffset
  });
  return instrument;
}

export function disposeRuntimeForContext(context: BaseAudioContext): void {
  runtimeCache.delete(context);
  resolvedRuntimes.delete(context);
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
      console.info('[SoundfontEngine] Offline worklet stereo mix; ephemeral master bus created.');
    } else {
      const masterBus = getMasterBus(context as unknown as AudioContext);
      void masterBus;
      console.info('[SoundfontEngine] Worklet stereo mix; MIDI channels summed inside process().');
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
      resolveReady,
      loadedBankIds: new Set<string>()
    };

    bindRuntimePort(runtime);
    runtime.node.port.start();

    await withTimeout(runtime.readyPromise, 'Initializing AudioWorklet processor');

    for (const bank of SOUND_BANKS) {
      const required = bank.id === DEFAULT_SOUNDBANK_ID;
      const soundBankBuffer = await loadSoundBankBytes(bank.relativePath, required);
      if (!soundBankBuffer) continue;
      const bytes = soundBankBuffer.byteLength;
      await postRequest(
        runtime,
        'loadSoundBank',
        {
          bankOffset: bank.bankOffset,
          soundBankBuffer,
          soundBankId: bank.id
        },
        `Loading SoundFont ${bank.id}`,
        [soundBankBuffer]
      );
      runtime.loadedBankIds.add(bank.id);
      console.info('[SoundfontEngine] SoundFont loaded', {
        soundBankId: bank.id,
        bankOffset: bank.bankOffset,
        bytes
      });
    }

    if (!runtime.loadedBankIds.has(DEFAULT_SOUNDBANK_ID)) {
      throw new Error(`Required sound bank ${DEFAULT_SOUNDBANK_ID} failed to load.`);
    }

    return runtime;
  })();

  const guardedRuntime = nextRuntime
    .then((runtime) => {
      resolvedRuntimes.set(context, runtime);
      return runtime;
    })
    .catch((error) => {
      runtimeCache.delete(context);
      resolvedRuntimes.delete(context);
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
      soundBankId?: string;
    }
  ): Promise<SoundfontEngineInstrument> {
    const channel = options?.channel ?? 0;
    const isPercussion = options?.isPercussion ?? false;

    try {
      const runtime = await this.getRuntimeForContext(context);
      return configureSoundfontChannel(runtime, programNumber, channel, isPercussion, options?.soundBankId);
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

  async getAvailableBankIds(context?: BaseAudioContext): Promise<string[]> {
    try {
      const runtime = await (context && isWorkletCapableNativeContext(context)
        ? runtimeForContext(context)
        : this.getRuntime());
      return [...runtime.loadedBankIds];
    } catch {
      return [DEFAULT_SOUNDBANK_ID];
    }
  }

  async getInstrument(
    programNumber: number,
    options?: {
      channel?: number;
      isPercussion?: boolean;
      soundBankId?: string;
    }
  ): Promise<SoundfontEngineInstrument> {
    const channel = options?.channel ?? 0;
    const isPercussion = options?.isPercussion ?? false;

    try {
      const runtime = await this.getRuntime();
      return configureSoundfontChannel(runtime, programNumber, channel, isPercussion, options?.soundBankId);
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

  noteOn(
    instrument: SoundfontEngineInstrument,
    midiNote: number,
    velocity: number,
    time: number
  ): Promise<void> {
    const context = requireSoundfontInstrumentContext(instrument);
    const velocityValue = midiVelocity(Math.max(0.05, velocity));
    const ready = peekResolvedRuntime(context);
    if (ready) {
      postNoteEvent(ready, 'noteOn', instrument, midiNote, time, velocityValue);
      return Promise.resolve();
    }
    return runtimeForContext(context).then((runtime) => {
      postNoteEvent(runtime, 'noteOn', instrument, midiNote, time, velocityValue);
    });
  }

  noteOff(
    instrument: SoundfontEngineInstrument,
    midiNote: number,
    time: number
  ): Promise<void> {
    const context = requireSoundfontInstrumentContext(instrument);
    const ready = peekResolvedRuntime(context);
    if (ready) {
      postNoteEvent(ready, 'noteOff', instrument, midiNote, time);
      return Promise.resolve();
    }
    return runtimeForContext(context).then((runtime) => {
      postNoteEvent(runtime, 'noteOff', instrument, midiNote, time);
    });
  }

  async stopAll(force = true, context?: BaseAudioContext): Promise<void> {
    console.warn('[SoundfontEngine] stopAll()', { force });
    const target =
      context && isWorkletCapableNativeContext(context)
        ? context
        : peekNativeAudioContext();

    if (!target) {
      return;
    }

    const runtime = runtimeCache.get(target);

    if (!runtime) {
      return;
    }

    const resolved = await runtime;
    postEvent(resolved, 'stopAll', {
      force
    });
  }

  loadMidiSchedule(events: SoundfontMidiTimelineEvent[]): void {
    const target = peekNativeAudioContext();
    if (!target) {
      return;
    }
    const ready = peekResolvedRuntime(target);
    const payload = { events };
    if (ready) {
      postEvent(ready, 'loadSchedule', payload);
      return;
    }
    const pending = runtimeCache.get(target);
    if (!pending) {
      return;
    }
    void pending.then((runtime) => {
      postEvent(runtime, 'loadSchedule', payload);
    });
  }

  syncTransportClock(transportSeconds: number, audioTime: number): void {
    const target = peekNativeAudioContext();
    if (!target) {
      return;
    }
    const ready = peekResolvedRuntime(target);
    const payload = { transportSeconds, audioTime };
    if (ready) {
      postEvent(ready, 'transportStart', payload);
      return;
    }
    const pending = runtimeCache.get(target);
    if (!pending) {
      return;
    }
    void pending.then((runtime) => {
      postEvent(runtime, 'transportStart', payload);
    });
  }
}

export const soundfontEngine = new SoundfontEngine();
