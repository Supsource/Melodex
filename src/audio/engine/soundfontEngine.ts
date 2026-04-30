import {
  getNativeAudioContext,
  peekNativeAudioContext,
  getWorkletAudioContext,
  isNativeAudioContext,
  type WorkletCapableContext
} from './audioContext';
import { getMasterBus } from '../../renderer/audio/masterBus';
import { getSendBuses } from '../mixing/sendBuses';
import { defaultTrackSendForType, recipeForStyle } from '../mixing/genreMixPresets';
import type { MusicStyle, TrackEffectsConfig, TrackType } from '@common/types';

// @ts-ignore - Virtual module provided by plugin
import bundledWorkletCode from 'bundled-worklet.js';

const DEFAULT_SOUNDFONT_PATH = 'soundfonts/MuseScore_General.sf3';
const DEFAULT_SOUNDBANK_ID = 'melodex-general-midi';
const EXTRA_SOUNDBANKS: Array<{ id: string; path: string; offset: number }> = [
  { id: 'generaluser-gs', path: 'soundfonts/GeneralUser-GS.sf2', offset: 128 },
  { id: 'sonatina-symphonic', path: 'soundfonts/Sonatina_Symphonic.sf2', offset: 256 },
  { id: 'indian-percussion', path: 'soundfonts/Indian_Dhol_Tabla_Harmonium.sf2', offset: 384 }
];
const MIN_SCHEDULE_AHEAD_SECONDS = 0.001;
const SOUNDFONT_LOAD_TIMEOUT_MS = 15_000;
const WORKLET_PROCESSOR_NAME = 'melodex-soundfont-processor';
const SOUND_FONT_CHANNEL_COUNT = 16;
const FX_OUTPUT_INDEX = 16;

let workletBlobUrl: string | null = null;

function getWorkletBlobUrl(): string {
  if (workletBlobUrl) {
    return workletBlobUrl;
  }
  // bundledWorkletCode is the bundled string of the worklet
  // @ts-ignore - Virtual module returns string
  const code: string = bundledWorkletCode;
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
  context: WorkletCapableContext;
  node: AudioWorkletNode;
  channelOutputs: Map<number, GainNode>;
  effectsOutput: GainNode;
  configuredChannels: Map<number, SoundfontEngineInstrument>;
  pendingRequests: Map<string, PendingRequest>;
  readyPromise: Promise<void>;
  rejectReady: (reason?: unknown) => void;
  resolveReady: () => void;
}

const runtimeCache = new WeakMap<BaseAudioContext, Promise<SoundfontRuntime>>();
const loadedWorkletModules = new WeakSet<WorkletCapableContext>();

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

function isWorkletCapableContext(context: BaseAudioContext): context is WorkletCapableContext {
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

function assertValidAudioWorkletContext(context: BaseAudioContext): asserts context is WorkletCapableContext {
  if (!isNativeAudioContext(context)) {
    throw new Error('Invalid audio context passed to AudioWorkletNode');
  }

  if (!isWorkletCapableContext(context)) {
    throw new Error('SoundFont playback requires an AudioContext with audioWorklet support.');
  }
}

async function ensureWorkletModule(context: WorkletCapableContext): Promise<void> {
  if (loadedWorkletModules.has(context)) {
    return;
  }

  const blobUrl = getWorkletBlobUrl();
  await context.audioWorklet.addModule(blobUrl);
  loadedWorkletModules.add(context);
  console.info('[SoundfontEngine] Audio worklet module loaded', {
    processorUrl: blobUrl,
    contextState: context.state
  });
}

function createWorkletNode(context: BaseAudioContext): AudioWorkletNode {
  assertValidAudioWorkletContext(context);

  try {
    const node = new AudioWorkletNode(context, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: SOUND_FONT_CHANNEL_COUNT + 1,
      outputChannelCount: Array.from({ length: SOUND_FONT_CHANNEL_COUNT + 1 }, () => 2),
      processorOptions: {
        enableEffects: true,
        splitChannels: true,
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

async function loadSoundfontBytes(path: string): Promise<ArrayBuffer> {
  if (window.electron?.app.readAssetFile) {
    const file = await window.electron.app.readAssetFile(path);
    const soundBankBuffer = file.slice().buffer;
    console.info('[SoundfontEngine] Loaded SoundFont from filesystem bridge', {
      relativePath: path,
      bytes: file.byteLength
    });

    return soundBankBuffer;
  }

  const fetchPath = `/${path}`;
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

function runtimeForContext(context: WorkletCapableContext): Promise<SoundfontRuntime> {
  const cached = runtimeCache.get(context);

  if (cached) {
    return cached;
  }

  const nextRuntime = (async () => {
    console.info('[SoundfontEngine] Initializing runtime', {
      contextState: context.state
    });

    if ('resume' in context && typeof context.resume === 'function' && context.state !== 'running') {
      await context.resume();
    }
    await ensureWorkletModule(context);

    const node = createWorkletNode(context);
    const masterBus = getMasterBus(context);
    const sendBuses = getSendBuses(context);
    const channelOutputs = new Map<number, GainNode>();
    for (let channel = 0; channel < SOUND_FONT_CHANNEL_COUNT; channel += 1) {
      const gain = context.createGain();
      gain.gain.value = 1;
      node.connect(gain, channel, 0);
      channelOutputs.set(channel, gain);
    }

    const effectsOutput = context.createGain();
    effectsOutput.gain.value = 1;
    node.connect(effectsOutput, FX_OUTPUT_INDEX, 0);
    effectsOutput.connect(masterBus.input);
    masterBus.finalGain.connect(context.destination);
    console.info('[SoundfontEngine] Connected worklet to masterBus');

    let resolveReady = () => {};
    let rejectReady = (_reason?: unknown) => {};
    const readyPromise = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });

    const runtime: SoundfontRuntime = {
      context,
      node,
      channelOutputs,
      effectsOutput,
      configuredChannels: new Map<number, SoundfontEngineInstrument>(),
      pendingRequests: new Map<string, PendingRequest>(),
      readyPromise,
      rejectReady,
      resolveReady
    };

    bindRuntimePort(runtime);
    runtime.node.port.start();

    await withTimeout(runtime.readyPromise, 'Initializing AudioWorklet processor');

    const soundBankBuffer = await loadSoundfontBytes(DEFAULT_SOUNDFONT_PATH);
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

    for (const bank of EXTRA_SOUNDBANKS) {
      try {
        const extraBuffer = await loadSoundfontBytes(bank.path);
        await postRequest(
          runtime,
          'loadSoundBank',
          {
            bankOffset: bank.offset,
            soundBankBuffer: extraBuffer,
            soundBankId: bank.id
          },
          `Loading SoundFont ${bank.id}`,
          [extraBuffer]
        );
        console.info('[SoundfontEngine] Optional SoundFont loaded', {
          soundBankId: bank.id,
          path: bank.path,
          offset: bank.offset
        });
      } catch (error) {
        console.warn('[SoundfontEngine] Optional SoundFont missing; continuing with defaults', {
          soundBankId: bank.id,
          path: bank.path,
          error
        });
      }
    }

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

  private trackOutputCache = new WeakMap<BaseAudioContext, Map<string, GainNode>>();

  private async getRuntime(): Promise<SoundfontRuntime> {
    return runtimeForContext(getAudioContext());
  }

  private outputCacheForContext(context: BaseAudioContext): Map<string, GainNode> {
    const cached = this.trackOutputCache.get(context);
    if (cached) {
      return cached;
    }
    const next = new Map<string, GainNode>();
    this.trackOutputCache.set(context, next);
    return next;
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

  async getTrackOutputNode(
    trackId: string,
    channel: number,
    trackType: TrackType,
    effects?: TrackEffectsConfig,
    style?: MusicStyle
  ): Promise<GainNode> {
    const runtime = await this.getRuntime();
    const context = runtime.context;
    const cache = this.outputCacheForContext(context);
    const cacheKey = `${trackId}:${channel}`;
    const existing = cache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const channelOutput = runtime.channelOutputs.get(channel);
    if (!channelOutput) {
      throw new Error(`Missing soundfont channel output for channel ${channel}.`);
    }

    const recipe = recipeForStyle(style);
    const defaults = defaultTrackSendForType(recipe, trackType);
    const sendBuses = getSendBuses(context);

    const dryGain = context.createGain();
    dryGain.gain.value = 1;

    const reverbSend = context.createGain();
    reverbSend.gain.value = Math.max(0, Math.min(1, effects?.reverb ?? defaults.reverb));
    const delaySend = context.createGain();
    delaySend.gain.value = Math.max(0, Math.min(1, effects?.delay ?? defaults.delay));

    channelOutput.connect(dryGain);
    channelOutput.connect(reverbSend);
    channelOutput.connect(delaySend);
    reverbSend.connect(sendBuses.reverbInput);
    delaySend.connect(sendBuses.delayInput);

    cache.set(cacheKey, dryGain);
    return dryGain;
  }

  async noteOn(
    instrument: SoundfontEngineInstrument,
    midiNote: number,
    velocity: number,
    time: number
  ): Promise<void> {
    const runtime = await this.getRuntime();
    const boostedVelocity = Math.max(0.3, velocity);
    const velocityValue = midiVelocity(boostedVelocity);
    const eventTime = scheduledTime(runtime.context, time);

    console.info('[SoundfontEngine] noteOn', {
      channel: instrument.channel,
      programNumber: instrument.programNumber,
      isPercussion: instrument.isPercussion,
      midiNote,
      velocity: velocityValue,
      requestedTime: time,
      scheduledTime: eventTime,
      contextCurrentTime: runtime.context.currentTime,
      contextState: runtime.context.state
    });

    postEvent(runtime, 'noteOn', {
      channel: instrument.channel,
      midiNote,
      time: eventTime,
      velocity: velocityValue
    });
  }

  async noteOff(
    instrument: SoundfontEngineInstrument,
    midiNote: number,
    time: number
  ): Promise<void> {
    const runtime = await this.getRuntime();

    postEvent(runtime, 'noteOff', {
      channel: instrument.channel,
      midiNote,
      time: scheduledTime(runtime.context, time)
    });
  }

  async stopAll(force = true): Promise<void> {
    const context = peekNativeAudioContext();

    if (!context) {
      return;
    }

    const runtime = runtimeCache.get(context);

    if (!runtime) {
      return;
    }

    postEvent(await runtime, 'stopAll', {
      force
    });
  }
}

export const soundfontEngine = new SoundfontEngine();
