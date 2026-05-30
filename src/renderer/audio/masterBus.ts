import { getNativeAudioContext } from '../../audio/engine/audioContext';

export interface MasterBus {
  input: GainNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  softClipper: WaveShaperNode;
  finalGain: GainNode;
  /** Parallel tap off the soft clipper for metering (not in series with final gain makeup). */
  meterTap: GainNode;
  connectFrom(node: AudioNode): AudioNode;
  dispose(): void;
}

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

export function createMasterBus(context?: AudioContext): MasterBus {
  const audioContext = context ?? getNativeAudioContext();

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

  const finalGain = audioContext.createGain();
  finalGain.gain.value = 1.0;

  const meterTap = audioContext.createGain();
  meterTap.gain.value = 1;

  input.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(softClipper);
  softClipper.connect(finalGain);
  softClipper.connect(meterTap);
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
    finalGain.disconnect();
    meterTap.disconnect();
  };

  return {
    input,
    compressor,
    makeupGain,
    softClipper,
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