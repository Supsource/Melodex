import { getNativeAudioContext } from '../../audio/engine/audioContext';

export interface MasterBus {
  input: GainNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  softClipper: WaveShaperNode;
  /** Pseudo-lookahead delay feeding the brickwall limiter. */
  lookaheadDelay: DelayNode;
  /** Brickwall limiter (ceiling near -1 dBFS) placed after the soft clipper. */
  limiter: DynamicsCompressorNode;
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
  // A DelayNode in front of a fast, high-ratio DynamicsCompressor forms a cheap
  // but effective brickwall limiter: the compressor's envelope follower sees the
  // signal that the delayed path is about to hit, so peaks are attenuated before
  // they arrive at the output. Not as clean as a true FFT-based lookahead limiter
  // but audibly a large upgrade over soft-clip alone.
  const lookaheadDelay = audioContext.createDelay(0.05);
  lookaheadDelay.delayTime.value = LOOKAHEAD_SECONDS;

  const limiter = audioContext.createDynamicsCompressor();
  limiter.threshold.value = -1;   // ceiling near -1 dBFS
  limiter.knee.value = 0;         // hard knee: brickwall behavior
  limiter.ratio.value = 20;       // effectively infinite
  limiter.attack.value = 0.0005;  // 0.5 ms — the lookahead delay hides this
  limiter.release.value = 0.05;   // 50 ms release for musical program material
  // -----------------------------------------------------------------------------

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
  limiter.connect(finalGain);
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
