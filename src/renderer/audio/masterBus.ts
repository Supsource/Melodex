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
  finalGain: GainNode;
  /** Parallel tap off the soft clipper for metering (not in series with final gain makeup). */
  meterTap: GainNode;
  connectFrom(node: AudioNode): AudioNode;
  dispose(): void;
}

/** ~5 ms pseudo-lookahead. Sufficient for transient peak catching without audible pre-delay. */
const LOOKAHEAD_SECONDS = 0.005;

function createSoftClipCurve(samples: number = 256): Float32Array {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    // Very gentle soft clip: linear below 0.8, smooth saturation above
    if (Math.abs(x) < 0.8) {
      curve[i] = x;
    } else {
      const sign = x > 0 ? 1 : -1;
      curve[i] = sign * (0.8 + 0.2 * Math.tanh((Math.abs(x) - 0.8) * 5));
    }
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
  makeupGain.gain.value = 1.8;

  const softClipper = audioContext.createWaveShaper();
  softClipper.oversample = '4x';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  softClipper.curve = createSoftClipCurve(256) as any;

  // --- Pseudo-lookahead brickwall limiter stage --------------------------------
  const lookaheadDelay = audioContext.createDelay(0.05);
  lookaheadDelay.delayTime.value = LOOKAHEAD_SECONDS;

  const limiter = audioContext.createDynamicsCompressor();
  limiter.threshold.value = -1;   // ceiling near -1 dBFS
  limiter.knee.value = 0;         // hard knee: brickwall behavior
  limiter.ratio.value = 20;       // effectively infinite
  limiter.attack.value = 0.0005;  // 0.5 ms — the lookahead delay hides this
  limiter.release.value = 0.05;   // 50 ms release for musical program material
  // -----------------------------------------------------------------------------

  const vibeDry = audioContext.createGain();
  vibeDry.gain.value = 1;
  const vibeWet = audioContext.createGain();
  vibeWet.gain.value = 0;
  const vibeConvolver = audioContext.createConvolver();
  const vibeSum = audioContext.createGain();
  vibeSum.gain.value = 1;

  const finalGain = audioContext.createGain();
  finalGain.gain.value = 1.0;

  const meterTap = audioContext.createGain();
  meterTap.gain.value = 1;

  input.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(softClipper);
  // Meter tap before the limiter so meters reflect program level, not the ceiling.
  softClipper.connect(meterTap);
  // Main path continues through pseudo-lookahead + brickwall.
  softClipper.connect(lookaheadDelay);
  lookaheadDelay.connect(limiter);
  limiter.connect(vibeDry);
  limiter.connect(vibeConvolver);
  vibeConvolver.connect(vibeWet);
  vibeDry.connect(vibeSum);
  vibeWet.connect(vibeSum);
  vibeSum.connect(finalGain);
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
    finalGain,
    meterTap,
    connectFrom,
    dispose
  };
}

let masterBusInstance: MasterBus | null = null;

export function getMasterBus(context?: AudioContext): MasterBus {
  if (!masterBusInstance) {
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
      bus.vibeDry.gain.value = 1 - amount * 0.35;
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
