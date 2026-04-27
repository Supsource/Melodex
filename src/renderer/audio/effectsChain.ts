import type { TrackType } from '@common/types';
import { getNativeAudioContext } from '../../audio/engine/audioContext';

export interface EffectsChainConfig {
  reverb?: number;
  compression?: number;
}

export interface EffectsChain {
  input: GainNode;
  eq: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  reverb: ConvolverNode;
  output: GainNode;
  masterGain: GainNode;
  dispose(): void;
}

interface EffectsPreset {
  eq: {
    type: BiquadFilterType;
    frequency: number;
    Q: number;
    gain: number;
  };
  compressor: {
    threshold: number;
    ratio: number;
    attack: number;
    release: number;
  };
  reverb: {
    decay: number;
    wet: number;
  };
}

const PRESETS: Record<string, EffectsPreset> = {
  drums: {
    eq: { type: 'highpass', frequency: 80, Q: 0.5, gain: 0 },
    compressor: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 },
    reverb: { decay: 0.5, wet: 0.15 }
  },
  kick: {
    eq: { type: 'lowpass', frequency: 200, Q: 0.7, gain: 0 },
    compressor: { threshold: -20, ratio: 6, attack: 0.001, release: 0.2 },
    reverb: { decay: 0.3, wet: 0.1 }
  },
  snare: {
    eq: { type: 'bandpass', frequency: 2000, Q: 0.5, gain: 0 },
    compressor: { threshold: -18, ratio: 4, attack: 0.002, release: 0.2 },
    reverb: { decay: 0.6, wet: 0.2 }
  },
  hihat: {
    eq: { type: 'highpass', frequency: 6000, Q: 0.3, gain: 0 },
    compressor: { threshold: -24, ratio: 3, attack: 0.001, release: 0.15 },
    reverb: { decay: 0.4, wet: 0.1 }
  },
  percussion: {
    eq: { type: 'bandpass', frequency: 1000, Q: 0.5, gain: 0 },
    compressor: { threshold: -20, ratio: 3, attack: 0.002, release: 0.2 },
    reverb: { decay: 0.5, wet: 0.15 }
  },
  bass: {
    eq: { type: 'lowpass', frequency: 150, Q: 0.7, gain: 0 },
    compressor: { threshold: -18, ratio: 3, attack: 0.005, release: 0.3 },
    reverb: { decay: 0, wet: 0 }
  },
  sub_bass: {
    eq: { type: 'lowpass', frequency: 80, Q: 0.5, gain: 0 },
    compressor: { threshold: -12, ratio: 4, attack: 0.01, release: 0.4 },
    reverb: { decay: 0, wet: 0 }
  },
  synth_bass: {
    eq: { type: 'lowpass', frequency: 200, Q: 0.5, gain: 0 },
    compressor: { threshold: -16, ratio: 3, attack: 0.002, release: 0.25 },
    reverb: { decay: 0, wet: 0 }
  },
  piano: {
    eq: { type: 'highshelf', frequency: 4000, Q: 0.5, gain: 2 },
    compressor: { threshold: -20, ratio: 2, attack: 0.01, release: 0.3 },
    reverb: { decay: 1.5, wet: 0.25 }
  },
  electric_piano: {
    eq: { type: 'highshelf', frequency: 3000, Q: 0.5, gain: 1 },
    compressor: { threshold: -22, ratio: 2, attack: 0.005, release: 0.3 },
    reverb: { decay: 1.2, wet: 0.2 }
  },
  organ: {
    eq: { type: 'highshelf', frequency: 5000, Q: 0.5, gain: 1 },
    compressor: { threshold: -24, ratio: 2, attack: 0.01, release: 0.25 },
    reverb: { decay: 2, wet: 0.2 }
  },
  pads: {
    eq: { type: 'lowpass', frequency: 4000, Q: 0.3, gain: 0 },
    compressor: { threshold: -24, ratio: 2, attack: 0.02, release: 0.4 },
    reverb: { decay: 4, wet: 0.4 }
  },
  ambient_pad: {
    eq: { type: 'lowpass', frequency: 3000, Q: 0.3, gain: 0 },
    compressor: { threshold: -28, ratio: 2, attack: 0.03, release: 0.5 },
    reverb: { decay: 5, wet: 0.5 }
  },
  choir_pad: {
    eq: { type: 'bandpass', frequency: 800, Q: 0.4, gain: 0 },
    compressor: { threshold: -24, ratio: 2, attack: 0.02, release: 0.4 },
    reverb: { decay: 3, wet: 0.35 }
  },
  strings: {
    eq: { type: 'highshelf', frequency: 3000, Q: 0.5, gain: 1 },
    compressor: { threshold: -20, ratio: 2, attack: 0.015, release: 0.35 },
    reverb: { decay: 2.5, wet: 0.35 }
  },
  violin: {
    eq: { type: 'highshelf', frequency: 3500, Q: 0.5, gain: 2 },
    compressor: { threshold: -22, ratio: 2, attack: 0.01, release: 0.3 },
    reverb: { decay: 2, wet: 0.3 }
  },
  cello: {
    eq: { type: 'lowpass', frequency: 800, Q: 0.5, gain: 0 },
    compressor: { threshold: -18, ratio: 2, attack: 0.01, release: 0.35 },
    reverb: { decay: 1.5, wet: 0.25 }
  },
  guitar: {
    eq: { type: 'bandpass', frequency: 600, Q: 0.4, gain: 0 },
    compressor: { threshold: -20, ratio: 3, attack: 0.005, release: 0.2 },
    reverb: { decay: 1, wet: 0.25 }
  },
  acoustic_guitar: {
    eq: { type: 'bandpass', frequency: 500, Q: 0.4, gain: 1 },
    compressor: { threshold: -22, ratio: 3, attack: 0.005, release: 0.25 },
    reverb: { decay: 1.2, wet: 0.25 }
  },
  electric_guitar: {
    eq: { type: 'bandpass', frequency: 700, Q: 0.4, gain: 0 },
    compressor: { threshold: -18, ratio: 3, attack: 0.003, release: 0.2 },
    reverb: { decay: 0.8, wet: 0.2 }
  },
  lead: {
    eq: { type: 'highpass', frequency: 200, Q: 0.4, gain: 0 },
    compressor: { threshold: -18, ratio: 4, attack: 0.002, release: 0.2 },
    reverb: { decay: 0.8, wet: 0.2 }
  },
  synth_lead: {
    eq: { type: 'highpass', frequency: 150, Q: 0.4, gain: 0 },
    compressor: { threshold: -16, ratio: 4, attack: 0.001, release: 0.15 },
    reverb: { decay: 0.6, wet: 0.15 }
  },
  pluck: {
    eq: { type: 'bandpass', frequency: 1000, Q: 0.3, gain: 0 },
    compressor: { threshold: -18, ratio: 4, attack: 0.001, release: 0.15 },
    reverb: { decay: 0.5, wet: 0.15 }
  },
  fx: {
    eq: { type: 'highpass', frequency: 100, Q: 0.3, gain: 0 },
    compressor: { threshold: -24, ratio: 2, attack: 0.02, release: 0.4 },
    reverb: { decay: 3, wet: 0.5 }
  },
  riser: {
    eq: { type: 'lowpass', frequency: 2000, Q: 0.3, gain: 0 },
    compressor: { threshold: -28, ratio: 2, attack: 0.02, release: 0.4 },
    reverb: { decay: 4, wet: 0.6 }
  },
  ambient: {
    eq: { type: 'lowpass', frequency: 2000, Q: 0.3, gain: 0 },
    compressor: { threshold: -30, ratio: 1.5, attack: 0.05, release: 0.5 },
    reverb: { decay: 5, wet: 0.6 }
  },
  vocals: {
    eq: { type: 'bandpass', frequency: 1000, Q: 0.5, gain: 1 },
    compressor: { threshold: -16, ratio: 3, attack: 0.005, release: 0.2 },
    reverb: { decay: 2, wet: 0.3 }
  },
  other: {
    eq: { type: 'lowpass', frequency: 8000, Q: 0.3, gain: 0 },
    compressor: { threshold: -24, ratio: 2, attack: 0.01, release: 0.3 },
    reverb: { decay: 1.5, wet: 0.25 }
  }
};

const DEFAULT_PRESET: EffectsPreset = {
  eq: { type: 'lowpass', frequency: 8000, Q: 0.3, gain: 0 },
  compressor: { threshold: -24, ratio: 2, attack: 0.01, release: 0.3 },
  reverb: { decay: 1.5, wet: 0.25 }
};

function presetForTrackType(trackType: string): EffectsPreset {
  const normalized = trackType.toLowerCase();
  return PRESETS[normalized] ?? DEFAULT_PRESET;
}

function generateImpulseResponse(
  context: AudioContext,
  decaySeconds: number,
  sampleRate: number = 44100
): AudioBuffer {
  const length = Math.max(2, Math.floor(decaySeconds * sampleRate));
  const impulse = context.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const envelope = Math.exp(-3 * i / length);
      data[i] = (Math.random() * 2 - 1) * envelope;
    }
  }

  return impulse;
}

function generateReverbImpulse(
  context: AudioContext,
  decaySeconds: number
): AudioBuffer {
  const sampleRate = context.sampleRate;
  const length = Math.ceil(decaySeconds * sampleRate);
  const buffer = context.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const channelData: Float32Array = buffer.getChannelData(channel);
    let lastOut = 0;

    for (let i = 0; i < length; i++) {
      if (i >= length) break;
      const n = length - i;
      const exponent = Math.pow(n / length, 2);
      const noise = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * noise) / 1.02;
      channelData[i] = lastOut * exponent * 3.5;
    }
  }

  return buffer;
}

let reverbImpulseCache = new Map<number, AudioBuffer>();

function getOrCreateReverbImpulse(context: AudioContext, decaySeconds: number): AudioBuffer {
  const key = Math.round(decaySeconds * 100);

  const cached = reverbImpulseCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  const impulse = generateReverbImpulse(context, decaySeconds);
  reverbImpulseCache.set(key, impulse);
  return impulse;
}

export function createEffectsChain(
  trackType: string,
  context?: AudioContext
): EffectsChain {
  const audioContext = context ?? getNativeAudioContext();
  const preset = presetForTrackType(trackType);

  const inputGain = audioContext.createGain();
  inputGain.gain.value = 1;

  const eq = audioContext.createBiquadFilter();
  eq.type = preset.eq.type;
  eq.frequency.value = preset.eq.frequency;
  eq.Q.value = preset.eq.Q;
  eq.gain.value = preset.eq.gain;

  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = preset.compressor.threshold;
  compressor.ratio.value = preset.compressor.ratio;
  compressor.attack.value = preset.compressor.attack;
  compressor.release.value = preset.compressor.release;

  let reverb: ConvolverNode | null = null;
  let reverbWet: GainNode | null = null;
  let reverbDry: GainNode | null = null;

  if (preset.reverb.decay > 0) {
    reverb = audioContext.createConvolver();
    reverb.buffer = getOrCreateReverbImpulse(audioContext, preset.reverb.decay);

    reverbWet = audioContext.createGain();
    reverbWet.gain.value = preset.reverb.wet;

    reverbDry = audioContext.createGain();
    reverbDry.gain.value = 1 - preset.reverb.wet;
  }

  const outputGain = audioContext.createGain();
  outputGain.gain.value = 1;

  const masterGain = audioContext.createGain();
  masterGain.gain.value = 1;

  inputGain.connect(eq);
  eq.connect(compressor);
  compressor.connect(outputGain);

  if (reverb && reverbWet && reverbDry) {
    outputGain.connect(reverbDry);
    outputGain.connect(reverb);
    reverb.connect(reverbWet);
    reverbWet.connect(masterGain);
  } else {
    outputGain.connect(masterGain);
  }

  const dispose = () => {
    inputGain.disconnect();
    eq.disconnect();
    compressor.disconnect();
    outputGain.disconnect();
    masterGain.disconnect();

    if (reverb) {
      reverb.disconnect();
    }
    if (reverbWet) {
      reverbWet.disconnect();
    }
    if (reverbDry) {
      reverbDry.disconnect();
    }
  };

  return {
    input: inputGain,
    eq,
    compressor,
    reverb: reverb ?? (audioContext.createConvolver() as ConvolverNode),
    output: outputGain,
    masterGain,
    dispose
  };
}

export function getPresetForTrackType(trackType: string): EffectsPreset {
  return presetForTrackType(trackType);
}