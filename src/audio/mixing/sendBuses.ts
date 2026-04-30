import { getNativeAudioContext } from '../engine/audioContext';
import { getMasterBus } from '../../renderer/audio/masterBus';

export interface SendBusesConfig {
  reverbWet?: number;
  reverbDecay?: number;
  delayWet?: number;
  delayFeedback?: number;
  delayTimeSeconds?: number;
}

export interface SendBuses {
  reverbInput: GainNode;
  delayInput: GainNode;
  reverbReturn: GainNode;
  delayReturn: GainNode;
  applyConfig(config: SendBusesConfig): void;
  dispose(): void;
}

const DEFAULT_SEND_CONFIG: Required<SendBusesConfig> = {
  reverbWet: 0.18,
  reverbDecay: 1.8,
  delayWet: 0.1,
  delayFeedback: 0.28,
  delayTimeSeconds: 0.375
};

let sendBusesInstance: SendBuses | null = null;
const reverbImpulseCache = new Map<number, AudioBuffer>();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function createImpulseResponse(context: AudioContext, decaySeconds: number): AudioBuffer {
  const sampleRate = context.sampleRate;
  const length = Math.max(2, Math.round(decaySeconds * sampleRate));
  const buffer = context.createBuffer(2, length, sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let prev = 0;
    for (let i = 0; i < length; i += 1) {
      const envelope = Math.pow(1 - i / length, 1.8);
      const noise = Math.random() * 2 - 1;
      prev = (prev + 0.04 * noise) / 1.04;
      data[i] = prev * envelope;
    }
  }
  return buffer;
}

function getOrCreateImpulse(context: AudioContext, decaySeconds: number): AudioBuffer {
  const key = Math.round(decaySeconds * 100);
  const cached = reverbImpulseCache.get(key);
  if (cached) {
    return cached;
  }
  const impulse = createImpulseResponse(context, decaySeconds);
  reverbImpulseCache.set(key, impulse);
  return impulse;
}

export function createSendBuses(context?: AudioContext): SendBuses {
  const audioContext = context ?? getNativeAudioContext();
  const masterBus = getMasterBus(audioContext);

  const reverbInput = audioContext.createGain();
  const reverbConvolver = audioContext.createConvolver();
  const reverbReturn = audioContext.createGain();

  const delayInput = audioContext.createGain();
  const delayNode = audioContext.createDelay(2);
  const delayFeedback = audioContext.createGain();
  const delayReturn = audioContext.createGain();

  reverbInput.connect(reverbConvolver);
  reverbConvolver.connect(reverbReturn);
  reverbReturn.connect(masterBus.input);

  delayInput.connect(delayNode);
  delayNode.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayNode.connect(delayReturn);
  delayReturn.connect(masterBus.input);

  const applyConfig = (config: SendBusesConfig) => {
    const merged = { ...DEFAULT_SEND_CONFIG, ...config };
    reverbConvolver.buffer = getOrCreateImpulse(audioContext, clamp(merged.reverbDecay, 0.2, 8));
    reverbReturn.gain.value = clamp(merged.reverbWet, 0, 1);
    delayNode.delayTime.value = clamp(merged.delayTimeSeconds, 0.02, 1.5);
    delayFeedback.gain.value = clamp(merged.delayFeedback, 0, 0.95);
    delayReturn.gain.value = clamp(merged.delayWet, 0, 1);
  };

  applyConfig(DEFAULT_SEND_CONFIG);

  const dispose = () => {
    reverbInput.disconnect();
    reverbConvolver.disconnect();
    reverbReturn.disconnect();
    delayInput.disconnect();
    delayNode.disconnect();
    delayFeedback.disconnect();
    delayReturn.disconnect();
  };

  return {
    reverbInput,
    delayInput,
    reverbReturn,
    delayReturn,
    applyConfig,
    dispose
  };
}

export function getSendBuses(context?: AudioContext): SendBuses {
  if (!sendBusesInstance) {
    sendBusesInstance = createSendBuses(context);
  }
  return sendBusesInstance;
}

export function disposeSendBuses(): void {
  if (sendBusesInstance) {
    sendBusesInstance.dispose();
    sendBusesInstance = null;
  }
}
