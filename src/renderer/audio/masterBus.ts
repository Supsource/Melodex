import { getNativeAudioContext } from '../../audio/engine/audioContext';
import { getVibeImpulse, preloadVibeLibrary, type VibeKind } from './impulseLibrary';
import { getMasterReference, type VibeIrId } from './masterReferences';
import type { MusicProject } from '../../common/types';

export interface MasterBus {
  input: GainNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  softClipper: WaveShaperNode;
  /** Pseudo-lookahead delay feeding the brickwall limiter. */
  lookaheadDelay: DelayNode;
  /** Brickwall limiter (ceiling near -1 dBFS) placed after the soft clipper. */
  limiter: DynamicsCompressorNode;
  vibeDry: GainNode;
  vibeWet: GainNode;
  vibeConvolver: ConvolverNode;
  vibeSum: GainNode;
  /** True-peak safety clip after vibe (wet+dry can exceed 0 dBFS). */
  ceiling: WaveShaperNode;
  finalGain: GainNode;
  /** Meter tap after the ceiling — what actually hits the DAC / headphones. */
  meterTap: GainNode;
  connectFrom(node: AudioNode): AudioNode;
  dispose(): void;
}

/** Keep the limiter in-graph without adding a 5 ms pre-delay to every sound. */
const LOOKAHEAD_SECONDS = 0;

/** Pass-through in [-1, 1]; only hard-guards samples that already exceeded 0 dBFS. */
function createLinearGuardCurve(samples: number = 256): Float32Array {
  const curve = new Float32Array(samples);
  const last = Math.max(2, samples) - 1;
  for (let i = 0; i <= last; i++) {
    curve[i] = (i * 2) / last - 1;
  }
  return curve as unknown as Float32Array;
}

/** Near-linear, then a short knee into the ceiling. No extra harmonic drive. */
function createSoftClipCurve(samples: number = 2048, ceiling = 0.97): Float32Array {
  const curve = new Float32Array(samples);
  const last = Math.max(2, samples) - 1;
  const cap = Math.max(0.5, Math.min(0.99, ceiling));
  const knee = Math.min(cap * 0.94, 0.92);
  for (let i = 0; i <= last; i++) {
    const x = (i * 2) / last - 1;
    const ax = Math.abs(x);
    const sign = x < 0 ? -1 : 1;
    let y: number;
    if (ax <= knee) {
      y = ax;
    } else {
      const t = (ax - knee) / Math.max(1e-6, 1 - knee);
      y = knee + (cap - knee) * Math.tanh(t);
    }
    curve[i] = sign * Math.min(cap, y);
  }
  return curve as unknown as Float32Array;
}

/**
 * Create a master bus attached to the given context (defaults to the shared
 * native `AudioContext`). Also accepts `OfflineAudioContext` — used by the
 * export renderer so exported audio hits the same limiter/soft-clip topology
 * as live playback.
 */
export function createMasterBus(context?: BaseAudioContext): MasterBus {
  const audioContext = (context ?? getNativeAudioContext()) as AudioContext;

  const input = audioContext.createGain();
  // Summing pad so 6–8 hot tracks never sit on the clipper.
  input.gain.value = 0.5;

  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 8;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.18;

  const makeupGain = audioContext.createGain();
  makeupGain.gain.value = 1.0;

  const softClipper = audioContext.createWaveShaper();
  softClipper.oversample = 'none';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  softClipper.curve = createLinearGuardCurve(256) as any;

  const lookaheadDelay = audioContext.createDelay(0.05);
  lookaheadDelay.delayTime.value = LOOKAHEAD_SECONDS;

  const limiter = audioContext.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 2;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.005;
  limiter.release.value = 0.12;

  const vibeDry = audioContext.createGain();
  vibeDry.gain.value = 1;
  const vibeWet = audioContext.createGain();
  vibeWet.gain.value = 0;
  const vibeConvolver = audioContext.createConvolver();
  const vibeSum = audioContext.createGain();
  vibeSum.gain.value = 1;

  const ceiling = audioContext.createWaveShaper();
  ceiling.oversample = '2x';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  // Safety net only — peaks should already be below this after the limiter.
  ceiling.curve = createSoftClipCurve(2048, 0.97) as any;

  const finalGain = audioContext.createGain();
  finalGain.gain.value = 1.0;

  const meterTap = audioContext.createGain();
  meterTap.gain.value = 1;

  input.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(softClipper);
  softClipper.connect(lookaheadDelay);
  lookaheadDelay.connect(limiter);
  limiter.connect(vibeDry);
  limiter.connect(vibeConvolver);
  vibeConvolver.connect(vibeWet);
  vibeDry.connect(vibeSum);
  vibeWet.connect(vibeSum);
  vibeSum.connect(finalGain);
  // Ceiling last so the master fader cannot drive the DAC into clipping.
  finalGain.connect(ceiling);
  ceiling.connect(audioContext.destination);
  ceiling.connect(meterTap);

  const connectFrom = (node: AudioNode): AudioNode => {
    node.connect(input);
    return finalGain;
  };

  const dispose = () => {
    input.disconnect();
    compressor.disconnect();
    makeupGain.disconnect();
    softClipper.disconnect();
    lookaheadDelay.disconnect();
    limiter.disconnect();
    vibeDry.disconnect();
    vibeWet.disconnect();
    vibeConvolver.disconnect();
    vibeSum.disconnect();
    ceiling.disconnect();
    finalGain.disconnect();
    meterTap.disconnect();
  };

  return {
    input,
    compressor,
    makeupGain,
    softClipper,
    lookaheadDelay,
    limiter,
    vibeDry,
    vibeWet,
    vibeConvolver,
    vibeSum,
    ceiling,
    finalGain,
    meterTap,
    connectFrom,
    dispose
  };
}

let masterBusInstance: MasterBus | null = null;
let masterOutputWired = false;

/** Push live (HMR) buses onto the same headroom so peaks stop slamming the clipper. */
export function applyMasterHeadroom(bus: MasterBus): void {
  bus.input.gain.value = 0.5;
  bus.compressor.threshold.value = -18;
  bus.compressor.knee.value = 8;
  bus.compressor.ratio.value = 4;
  bus.compressor.attack.value = 0.003;
  bus.compressor.release.value = 0.18;
  bus.makeupGain.gain.value = 1.0;
  bus.limiter.threshold.value = -8;
  bus.limiter.knee.value = 2;
  bus.limiter.ratio.value = 20;
  bus.limiter.attack.value = 0.005;
  bus.limiter.release.value = 0.12;
  try {
    bus.softClipper.oversample = 'none';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bus.softClipper.curve = createLinearGuardCurve(256) as any;
    bus.ceiling.oversample = '2x';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bus.ceiling.curve = createSoftClipCurve(2048, 0.97) as any;
  } catch {
    /* curve assignment can throw on a closed context */
  }
}

export function getMasterBus(context?: AudioContext): MasterBus {
  if (!masterBusInstance || !masterBusInstance.ceiling) {
    masterBusInstance?.dispose();
    masterBusInstance = createMasterBus(context);
    applyMasterHeadroom(masterBusInstance);
  }
  return masterBusInstance;
}

export function disposeMasterBus(): void {
  if (masterBusInstance) {
    masterBusInstance.dispose();
    masterBusInstance = null;
  }
  masterOutputWired = false;
}

export function applyMasterVibe(bus: MasterBus, context: BaseAudioContext, vibe: VibeIrId, wet: number): void {
  const amount = Math.max(0, Math.min(0.4, wet));
  if (vibe === 'none' || amount <= 0.001) {
    bus.vibeWet.gain.value = 0;
    bus.vibeDry.gain.value = 1;
    return;
  }
  try {
    const kind = vibe as VibeKind;
    preloadVibeLibrary(context);
    const ir = getVibeImpulse(context, kind);
    if (ir) {
      bus.vibeConvolver.buffer = ir;
      bus.vibeWet.gain.value = amount;
      bus.vibeDry.gain.value = Math.max(0.6, 1 - amount);
      return;
    }
  } catch (err) {
    console.warn('[MasterBus] vibe IR failed; keeping dry master', err);
  }
  bus.vibeWet.gain.value = 0;
  bus.vibeDry.gain.value = 1;
}

export function ensureMasterOutput(bus: MasterBus = getMasterBus()): void {
  // createMasterBus already connects ceiling → destination + meterTap.
  // Disconnect/reconnect while live clicks the DAC and can double-route.
  if (masterOutputWired && (!masterBusInstance || masterBusInstance === bus)) {
    return;
  }
  masterOutputWired = true;
}

export function applyProjectMasterReference(bus: MasterBus, context: BaseAudioContext, project: MusicProject): void {
  const genre =
    (typeof project.metadata?.masterReference === 'string' ? project.metadata.masterReference : undefined) ??
    (typeof project.metadata?.mixBrainGenre === 'string' ? project.metadata.mixBrainGenre : undefined) ??
    (typeof project.metadata?.style === 'string' ? project.metadata.style : 'lofi');
  const ref = getMasterReference(genre);
  const wetOverride =
    typeof project.metadata?.vibeWet === 'number' ? project.metadata.vibeWet : ref.vibeWet;
  applyMasterVibe(bus, context, ref.vibeIr, wetOverride);
}
