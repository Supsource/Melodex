import { defaultAuxBuses, type AuxBus } from '../../common/mixerSends';
import { getNativeAudioContext } from '../../audio/engine/audioContext';
import { getMasterBus } from './masterBus';
import { getImpulse, preloadImpulseLibrary } from './impulseLibrary';
import type { TrackVoice } from '../services/audioGraph';

interface AuxRuntime {
  bus: AuxBus;
  input: GainNode;
  output: GainNode;
  effect: AudioNode;
}

const auxRuntimes = new Map<string, AuxRuntime>();

function buildImpulse(context: AudioContext, seconds: number): AudioBuffer {
  preloadImpulseLibrary(context);
  return getImpulse(context, seconds < 1.2 ? 'room' : seconds < 2.2 ? 'hall' : 'hall', seconds);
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
  const wanted = new Set((sends ?? []).map((send) => send.busId));
  for (const [id, gain] of [...map.entries()]) {
    if (wanted.has(id)) {
      continue;
    }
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
    const level = Math.max(0, Math.min(1, send.level));
    const existing = map.get(send.busId);
    if (existing) {
      existing.gain.value = level;
      continue;
    }
    const g = context.createGain();
    g.gain.value = level;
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

// ---------------------------------------------------------------------------
// Phase 1 (export parity): stateless helpers for building an aux-bus network
// in an arbitrary AudioContext (used by the offline export renderer). These
// do NOT touch the module-level `auxRuntimes` map, so they can safely
// construct disposable aux buses in an `OfflineAudioContext` without
// interfering with the live playback graph.
// ---------------------------------------------------------------------------

export interface ContextAuxRuntime {
  bus: AuxBus;
  input: GainNode;
  output: GainNode;
}

/**
 * Build a per-context aux-bus network. Wires each aux's return into
 * `masterInput`. Returns a `busId → runtime` map for the caller to feed
 * per-track send gains into.
 */
export function buildAuxBusesInContext(
  context: BaseAudioContext,
  buses: AuxBus[],
  masterInput: AudioNode
): Map<string, ContextAuxRuntime> {
  const out = new Map<string, ContextAuxRuntime>();
  for (const bus of buses) {
    const input = context.createGain();
    input.gain.value = 1;
    const output = context.createGain();
    output.gain.value = bus.returnLevel;
    if (bus.kind === 'reverb') {
      const conv = context.createConvolver();
      conv.buffer = buildImpulse(context as AudioContext, 1.8);
      input.connect(conv);
      conv.connect(output);
    } else {
      const delay = context.createDelay(1.5);
      delay.delayTime.value = 0.38;
      const feedback = context.createGain();
      feedback.gain.value = 0.28;
      input.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(output);
    }
    output.connect(masterInput);
    out.set(bus.id, { bus, input, output });
  }
  return out;
}

/**
 * Wire a single voice's sends into the given per-context aux map. Stateless
 * variant of `connectTrackSends` used by the export renderer.
 */
export function connectTrackSendsInContext(
  context: BaseAudioContext,
  voice: TrackVoice,
  sends: Array<{ busId: string; level: number }> | undefined,
  auxMap: Map<string, ContextAuxRuntime>
): void {
  if (!sends || sends.length === 0) return;
  for (const send of sends) {
    const aux = auxMap.get(send.busId);
    if (!aux) continue;
    const g = context.createGain();
    g.gain.value = Math.max(0, Math.min(1, send.level));
    voice.voiceGain.connect(g);
    g.connect(aux.input);
  }
}
