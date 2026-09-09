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

/** ~5 ms pseudo-lookahead. Sufficient for transient peak catching without audible pre-delay. */
const LOOKAHEAD_SECONDS = 0.005;

/** Gentle saturation into a hard ceiling so kick transients cannot crack the DAC. */
function createSoftClipCurve(samples: number = 1024, ceiling = 0.89): Float32Array {
  const curve = new Float32Array(samples);
  const last = Math.max(2, samples) - 1;
  for (let i = 0; i <= last; i++) {
    const x = (i * 2) / last - 1;
    const y = Math.tanh(x * 1.35);
    curve[i] = Math.max(-ceiling, Math.min(ceiling, y));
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
  input.gain.value = 1;

  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 10;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.15;

  const makeupGain = audioContext.createGain();
  // Bus compressor already adds density. +5 dB makeup (1.8) slammed the clipper
  // once insert FX started passing signal and made headphone output crack.
  makeupGain.gain.value = 1.15;

  const softClipper = audioContext.createWaveShaper();
  softClipper.oversample = '2x';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  softClipper.curve = createSoftClipCurve(1024, 0.95) as any;

  // --- Pseudo-lookahead brickwall limiter stage --------------------------------
  const lookaheadDelay = audioContext.createDelay(0.05);
  lookaheadDelay.delayTime.value = LOOKAHEAD_SECONDS;

  const limiter = audioContext.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.0005;
  limiter.release.value = 0.08;
  // -----------------------------------------------------------------------------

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
  ceiling.curve = createSoftClipCurve(2048, 0.89) as any;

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
  // Ceiling after vibe: wet+dry + unnormalized IRs can exceed 0 dBFS post-limiter.
  vibeSum.connect(ceiling);
  ceiling.connect(finalGain);
  ceiling.connect(meterTap);
  finalGain.connect(audioContext.destination);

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

export function getMasterBus(context?: AudioContext): MasterBus {
  if (!masterBusInstance || !masterBusInstance.ceiling) {
    masterBusInstance?.dispose();
    masterBusInstance = createMasterBus(context);
  }
  return masterBusInstance;
}

export function disposeMasterBus(): void {
  if (masterBusInstance) {
    masterBusInstance.dispose();
    masterBusInstance = null;
  }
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
  const ctx = getNativeAudioContext();
  try {
    bus.finalGain.disconnect();
  } catch {
    /* not connected */
  }
  bus.finalGain.connect(ctx.destination);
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
