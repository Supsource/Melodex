import { getNativeAudioContext } from '../../audio/engine/audioContext';

export interface MasterBusConfig {
  lowCutHz?: number;
  presenceHz?: number;
  presenceGainDb?: number;
  glueThresholdDb?: number;
  glueRatio?: number;
  saturationDrive?: number;
  limiterThresholdDb?: number;
  outputGain?: number;
}

export interface MasterBus {
  input: GainNode;
  lowCut: BiquadFilterNode;
  presence: BiquadFilterNode;
  glueCompressor: DynamicsCompressorNode;
  saturator: WaveShaperNode;
  limiter: DynamicsCompressorNode;
  finalGain: GainNode;
  applyConfig(config: MasterBusConfig): void;
  connectFrom(node: AudioNode): AudioNode;
  dispose(): void;
}

function createTapeCurve(samples: number = 1024, drive = 0.12): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(samples) as Float32Array<ArrayBuffer>;
  const k = Math.max(1, Math.min(20, 1 + drive * 40));

  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / Math.tanh(k);
  }

  return curve;
}

const DEFAULT_MASTER_CONFIG: Required<MasterBusConfig> = {
  lowCutHz: 30,
  presenceHz: 6500,
  presenceGainDb: 1.25,
  glueThresholdDb: -10,
  glueRatio: 1.6,
  saturationDrive: 0.1,
  limiterThresholdDb: -1,
  outputGain: 0.85
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createMasterBus(context?: AudioContext): MasterBus {
  const audioContext = context ?? getNativeAudioContext();

  const input = audioContext.createGain();
  input.gain.value = 1;

  const lowCut = audioContext.createBiquadFilter();
  lowCut.type = 'highpass';
  lowCut.frequency.value = DEFAULT_MASTER_CONFIG.lowCutHz;
  lowCut.Q.value = 0.71;

  const presence = audioContext.createBiquadFilter();
  presence.type = 'highshelf';
  presence.frequency.value = DEFAULT_MASTER_CONFIG.presenceHz;
  presence.Q.value = 0.7;
  presence.gain.value = DEFAULT_MASTER_CONFIG.presenceGainDb;

  const glueCompressor = audioContext.createDynamicsCompressor();
  glueCompressor.threshold.value = DEFAULT_MASTER_CONFIG.glueThresholdDb;
  glueCompressor.knee.value = 10;
  glueCompressor.ratio.value = DEFAULT_MASTER_CONFIG.glueRatio;
  glueCompressor.attack.value = 0.02;
  glueCompressor.release.value = 0.28;

  const saturator = audioContext.createWaveShaper();
  saturator.oversample = '4x';
  saturator.curve = createTapeCurve(1024, DEFAULT_MASTER_CONFIG.saturationDrive);

  const limiter = audioContext.createDynamicsCompressor();
  limiter.threshold.value = DEFAULT_MASTER_CONFIG.limiterThresholdDb;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.05;

  const finalGain = audioContext.createGain();
  finalGain.gain.value = DEFAULT_MASTER_CONFIG.outputGain;

  input.connect(lowCut);
  lowCut.connect(presence);
  presence.connect(glueCompressor);
  glueCompressor.connect(saturator);
  saturator.connect(limiter);
  limiter.connect(finalGain);

  const applyConfig = (config: MasterBusConfig) => {
    const merged = {
      ...DEFAULT_MASTER_CONFIG,
      ...config
    };
    lowCut.frequency.value = clamp(merged.lowCutHz, 10, 200);
    presence.frequency.value = clamp(merged.presenceHz, 2000, 12000);
    presence.gain.value = clamp(merged.presenceGainDb, -6, 6);
    glueCompressor.threshold.value = clamp(merged.glueThresholdDb, -30, -3);
    glueCompressor.ratio.value = clamp(merged.glueRatio, 1, 8);
    saturator.curve = createTapeCurve(1024, clamp(merged.saturationDrive, 0, 0.5));
    limiter.threshold.value = clamp(merged.limiterThresholdDb, -6, 0);
    finalGain.gain.value = clamp(merged.outputGain, 0.4, 1.2);
  };

  const connectFrom = (node: AudioNode): AudioNode => {
    node.connect(input);
    return finalGain;
  };

  const dispose = () => {
    input.disconnect();
    lowCut.disconnect();
    presence.disconnect();
    glueCompressor.disconnect();
    saturator.disconnect();
    limiter.disconnect();
    finalGain.disconnect();
  };

  return {
    input,
    lowCut,
    presence,
    glueCompressor,
    saturator,
    limiter,
    finalGain,
    applyConfig,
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