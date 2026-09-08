import {
  getWorkletAudioContext,
  isNativeAudioContext,
  isOfflineAudioContext,
  peekNativeAudioContext,
  type AnyWorkletCapableContext,
  type WorkletCapableContext
} from './audioContext';
import { dbToGain, parseSfz, type SfzRegion } from './sfzParser';
import { generatePaletteSample } from './sfzSampleFactory';

// @ts-ignore - Virtual module provided by plugin
import bundledSfzWorkletCode from 'bundled-sfz-worklet.js';

const WORKLET_PROCESSOR_NAME = 'melodex-sfz-processor';
const LOAD_TIMEOUT_MS = 20_000;
const MIN_SCHEDULE_AHEAD_SECONDS = 0.001;

let workletBlobUrl: string | null = null;

function getWorkletBlobUrl(): string {
  if (workletBlobUrl) {
    return workletBlobUrl;
  }
  const code: string = bundledSfzWorkletCode as unknown as string;
  if (typeof code !== 'string' || code.length === 0) {
    throw new Error('SFZ worklet bundle is empty — bundled-sfz-worklet.js failed to load.');
  }
  workletBlobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  return workletBlobUrl;
}

export interface SfzEngineInstrument {
  channel: number;
  sfzId: string;
  isPercussion: boolean;
}

interface PendingRequest {
  reject: (reason?: unknown) => void;
  resolve: (value: unknown) => void;
  timeoutId: number;
}

interface SfzRuntime {
  context: AnyWorkletCapableContext;
  node: AudioWorkletNode;
  configuredChannels: Map<number, SfzEngineInstrument>;
  pendingRequests: Map<string, PendingRequest>;
  readyPromise: Promise<void>;
  rejectReady: (reason?: unknown) => void;
  resolveReady: () => void;
}

const runtimeCache = new WeakMap<BaseAudioContext, Promise<SfzRuntime>>();
const loadedWorkletModules = new WeakSet<AnyWorkletCapableContext>();
const instrumentTextCache = new Map<string, Promise<string>>();

function timeoutMessage(operation: string, timeoutMs: number): Error {
  return new Error(`${operation} timed out after ${timeoutMs}ms.`);
}

async function withTimeout<T>(promise: Promise<T>, operation: string, timeoutMs = LOAD_TIMEOUT_MS): Promise<T> {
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

function getAudioContext(): WorkletCapableContext {
  return getWorkletAudioContext();
}

function assertValidAudioWorkletContext(context: BaseAudioContext): asserts context is AnyWorkletCapableContext {
  if (!isNativeAudioContext(context)) {
    throw new Error('Invalid audio context passed to AudioWorkletNode');
  }
  if (!isWorkletCapableContext(context)) {
    throw new Error('SFZ playback requires an AudioContext with audioWorklet support.');
  }
}

async function ensureWorkletModule(context: AnyWorkletCapableContext): Promise<void> {
  if (loadedWorkletModules.has(context)) {
    return;
  }
  await withTimeout(context.audioWorklet.addModule(getWorkletBlobUrl()), 'Loading SFZ AudioWorklet module', 8_000);
  loadedWorkletModules.add(context);
}

function createWorkletNode(context: BaseAudioContext): AudioWorkletNode {
  assertValidAudioWorkletContext(context);
  return new AudioWorkletNode(context, WORKLET_PROCESSOR_NAME, {
    numberOfInputs: 0,
    numberOfOutputs: 16,
    outputChannelCount: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
    processorOptions: { initialTime: context.currentTime }
  });
}

function bindRuntimePort(runtime: SfzRuntime): void {
  runtime.node.port.onmessage = (event: MessageEvent<{ type?: string; requestId?: string; message?: string }>) => {
    const message = event.data;
    if (message.type === 'ready') {
      runtime.resolveReady();
      return;
    }
    if (message.requestId) {
      const pending = runtime.pendingRequests.get(message.requestId);
      if (!pending) {
        return;
      }
      runtime.pendingRequests.delete(message.requestId);
      window.clearTimeout(pending.timeoutId);
      if (message.type === 'error') {
        pending.reject(new Error(message.message ?? 'SFZ worklet error'));
        return;
      }
      pending.resolve(message);
    }
  };
}

function postRequest(
  runtime: SfzRuntime,
  type: string,
  payload: Record<string, unknown>,
  operation: string,
  transfer: Transferable[] = []
): Promise<void> {
  const requestId = crypto.randomUUID();
  return new Promise<void>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      runtime.pendingRequests.delete(requestId);
      reject(timeoutMessage(operation, LOAD_TIMEOUT_MS));
    }, LOAD_TIMEOUT_MS);
    runtime.pendingRequests.set(requestId, { resolve: () => resolve(), reject, timeoutId });
    runtime.node.port.postMessage({ type, requestId, ...payload }, transfer);
  });
}

function postEvent(runtime: SfzRuntime, type: string, payload: Record<string, unknown>): void {
  runtime.node.port.postMessage({ type, ...payload });
}

async function readAssetBytes(relativePath: string): Promise<ArrayBuffer | null> {
  try {
    if (window.electron?.app.readAssetFile) {
      const file = await window.electron.app.readAssetFile(relativePath);
      return file.slice().buffer;
    }
  } catch {
    /* fall through to fetch */
  }
  try {
    const response = await fetch(`/${relativePath}`);
    if (!response.ok) {
      return null;
    }
    return await response.arrayBuffer();
  } catch {
    return null;
  }
}

async function loadSfzText(sfzId: string): Promise<string> {
  const cached = instrumentTextCache.get(sfzId);
  if (cached) {
    return cached;
  }
  const next = (async () => {
    const bytes = await readAssetBytes(`instruments/${sfzId}/instrument.sfz`);
    if (!bytes) {
      throw new Error(`Missing SFZ instrument ${sfzId}`);
    }
    return new TextDecoder().decode(bytes);
  })();
  instrumentTextCache.set(sfzId, next);
  return next;
}

async function decodeOrSynthesize(
  context: BaseAudioContext,
  sfzId: string,
  relativeSample: string,
  region: SfzRegion
): Promise<Float32Array> {
  const samplePath = `instruments/${sfzId}/${relativeSample}`;
  const bytes = await readAssetBytes(samplePath);
  if (bytes) {
    try {
      const buffer = await context.decodeAudioData(bytes.slice(0));
      const channel = buffer.getChannelData(0);
      return new Float32Array(channel);
    } catch {
      /* synthesize */
    }
  }
  return generatePaletteSample({
    sfzId,
    sample: relativeSample,
    midi: region.pitchKeycenter,
    velocity: Math.round((region.lovel + region.hivel) / 2),
    sampleRate: context.sampleRate
  });
}

function scheduledTime(context: BaseAudioContext, time: number): number {
  return Math.max(context.currentTime + MIN_SCHEDULE_AHEAD_SECONDS, time);
}

function midiVelocity(value: number): number {
  return Math.max(1, Math.min(127, Math.round(value * 127)));
}

function runtimeForContext(context: AnyWorkletCapableContext): Promise<SfzRuntime> {
  const cached = runtimeCache.get(context);
  if (cached) {
    return cached;
  }
  const nextRuntime = (async () => {
    if (!isOfflineAudioContext(context) && 'resume' in context && typeof context.resume === 'function' && context.state !== 'running') {
      try {
        await context.resume();
      } catch {
        /* gesture */
      }
    }
    await ensureWorkletModule(context);
    const node = createWorkletNode(context);
    let resolveReady = () => {};
    let rejectReady = (_reason?: unknown) => {};
    const readyPromise = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    const runtime: SfzRuntime = {
      context,
      node,
      configuredChannels: new Map(),
      pendingRequests: new Map(),
      readyPromise,
      rejectReady,
      resolveReady
    };
    bindRuntimePort(runtime);
    runtime.node.port.start();
    await withTimeout(runtime.readyPromise, 'Initializing SFZ AudioWorklet processor');
    return runtime;
  })();
  const guarded = nextRuntime.catch((error) => {
    runtimeCache.delete(context);
    throw error;
  });
  runtimeCache.set(context, guarded);
  return guarded;
}

class SfzEngine {
  private cachedRuntime: SfzRuntime | null = null;

  async getRuntimeForContext(context: AnyWorkletCapableContext): Promise<SfzRuntime> {
    return runtimeForContext(context);
  }

  async getWorkletNodeForContext(context: AnyWorkletCapableContext): Promise<AudioWorkletNode> {
    const rt = await this.getRuntimeForContext(context);
    return rt.node;
  }

  async getWorkletNode(): Promise<AudioWorkletNode> {
    const rt = await runtimeForContext(getAudioContext());
    this.cachedRuntime = rt;
    return rt.node;
  }

  async getInstrument(
    sfzId: string,
    options?: { channel?: number; isPercussion?: boolean; context?: AnyWorkletCapableContext }
  ): Promise<SfzEngineInstrument> {
    const channel = options?.channel ?? 0;
    const isPercussion = options?.isPercussion ?? false;
    const context = options?.context ?? getAudioContext();
    const runtime = await runtimeForContext(context);
    this.cachedRuntime = runtime;
    const configured = runtime.configuredChannels.get(channel);
    if (configured && configured.sfzId === sfzId) {
      return configured;
    }

    const text = await loadSfzText(sfzId);
    const parsed = parseSfz(text);
    const uniqueSamples: string[] = [];
    for (const region of parsed) {
      if (!uniqueSamples.includes(region.sample)) {
        uniqueSamples.push(region.sample);
      }
    }
    const decoded = await Promise.all(
      uniqueSamples.map(async (sample) => {
        const region = parsed.find((r) => r.sample === sample) ?? parsed[0]!;
        return decodeOrSynthesize(runtime.context, sfzId, sample, region);
      })
    );
    const packedRegions = parsed.map((region) => ({
      ...region,
      sampleIndex: uniqueSamples.indexOf(region.sample)
    }));
    const transfers = decoded.map((pcm) => pcm.buffer as ArrayBuffer);
    await postRequest(
      runtime,
      'loadInstrument',
      {
        channel,
        regions: packedRegions,
        samples: decoded.map((pcm) => pcm.buffer),
        sampleRate: runtime.context.sampleRate
      },
      `Loading SFZ ${sfzId}`,
      transfers
    );

    const instrument: SfzEngineInstrument = { channel, sfzId, isPercussion };
    runtime.configuredChannels.set(channel, instrument);
    void dbToGain;
    return instrument;
  }

  async noteOn(instrument: SfzEngineInstrument, midiNote: number, velocity: number, time: number): Promise<void> {
    const runtime = this.cachedRuntime ?? (await runtimeForContext(getAudioContext()));
    this.cachedRuntime = runtime;
    postEvent(runtime, 'noteOn', {
      channel: instrument.channel,
      midiNote,
      velocity: midiVelocity(Math.max(0.15, velocity)),
      time: scheduledTime(runtime.context, time)
    });
  }

  async noteOff(instrument: SfzEngineInstrument, midiNote: number, time: number): Promise<void> {
    const runtime = this.cachedRuntime ?? (await runtimeForContext(getAudioContext()));
    this.cachedRuntime = runtime;
    postEvent(runtime, 'noteOff', {
      channel: instrument.channel,
      midiNote,
      time: scheduledTime(runtime.context, time)
    });
  }

  async stopAll(): Promise<void> {
    const context = peekNativeAudioContext();
    if (!context) {
      return;
    }
    const runtime = runtimeCache.get(context);
    if (!runtime) {
      return;
    }
    const resolved = await runtime;
    postEvent(resolved, 'stopAll', {});
  }
}

export const sfzEngine = new SfzEngine();
