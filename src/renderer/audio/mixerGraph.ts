import { defaultAuxBuses, type AuxBus } from '../../common/mixerSends';
import { getNativeAudioContext } from '../../audio/engine/audioContext';
import { getMasterBus } from './masterBus';
import type { TrackVoice } from '../services/audioGraph';

interface AuxRuntime {
  bus: AuxBus;
  input: GainNode;
  output: GainNode;
  effect: AudioNode;
}

const auxRuntimes = new Map<string, AuxRuntime>();

function buildImpulse(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.2);
    }
  }
  return buffer;
}

export function ensureAuxBuses(buses: AuxBus[] = defaultAuxBuses()): Map<string, AuxRuntime> {
  const context = getNativeAudioContext();
  const master = getMasterBus().input;
  for (const bus of buses) {
    const existing = auxRuntimes.get(bus.id);
    if (existing) {
      existing.output.gain.value = bus.returnLevel;
      continue;
    }
    const input = context.createGain();
    input.gain.value = 1;
    const output = context.createGain();
    output.gain.value = bus.returnLevel;
    if (bus.kind === 'reverb') {
      const conv = context.createConvolver();
      conv.buffer = buildImpulse(context, 1.8);
      input.connect(conv);
      conv.connect(output);
      auxRuntimes.set(bus.id, { bus, input, output, effect: conv });
    } else {
      const delay = context.createDelay(1.5);
      delay.delayTime.value = 0.38;
      const feedback = context.createGain();
      feedback.gain.value = 0.28;
      input.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(output);
      auxRuntimes.set(bus.id, { bus, input, output, effect: delay });
    }
    output.connect(master);
  }
  return auxRuntimes;
}

export function connectTrackSends(voice: TrackVoice, sends: Array<{ busId: string; level: number }> | undefined): void {
  const buses = ensureAuxBuses();
  const context = getNativeAudioContext();
  const map = voice.sendGains ?? new Map();
  voice.sendGains = map;
  for (const [id, gain] of map) {
    try {
      gain.disconnect();
    } catch {
      /* already disconnected */
    }
    map.delete(id);
  }
  for (const send of sends ?? []) {
    const aux = buses.get(send.busId);
    if (!aux) continue;
    const g = context.createGain();
    g.gain.value = Math.max(0, Math.min(1, send.level));
    voice.voiceGain.connect(g);
    g.connect(aux.input);
    map.set(send.busId, g);
  }
}

export function getAuxInput(busId: string): GainNode | undefined {
  return auxRuntimes.get(busId)?.input;
}

export function setSendLevel(voice: TrackVoice, busId: string, level: number): void {
  const node = voice.sendGains?.get(busId);
  if (node) {
    node.gain.value = Math.max(0, Math.min(1, level));
  }
}
