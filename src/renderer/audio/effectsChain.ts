// FxKind / FxSlotState canonical definitions now live in `@common/types` so the
// same shape can be persisted inside `MusicProject.tracks[].insertFx`.
// Renderer code keeps using these names via a re-export.
export type { FxKind, FxSlotState } from '@common/types';
import type { FxKind, FxSlotState } from '@common/types';
import { getImpulse, impulseKindFromDecay, preloadImpulseLibrary } from './impulseLibrary';

export interface DynamicTrackFxChain {
  readonly input: GainNode;
  readonly output: GainNode;
  getSlots(): FxSlotState[];
  addEffect(kind: FxKind): void;
  removeSlot(id: string): void;
  setBypass(id: string, bypass: boolean): void;
  setParam(id: string, key: string, value: number): void;
  reorderSlot(fromIndex: number, toIndex: number): void;
  rebuild(): void;
  dispose(): void;
}

const MAX_SLOTS = 8;

function getOrCreateReverbImpulse(context: AudioContext, decaySeconds: number): AudioBuffer {
  preloadImpulseLibrary(context);
  return getImpulse(context, impulseKindFromDecay(decaySeconds), decaySeconds);
}

function makeDistortionCurve(amount: number): Float32Array {
  const n = 1024;
  const curve = new Float32Array(n);
  const k = Math.max(0.001, amount * 50);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

type GetBpm = () => number;

interface InternalSlot extends FxSlotState {
  inGain: GainNode;
  outGain: GainNode;
  disposers: Array<() => void>;
  nodes: AudioNode[];
  /** Reconnect inGain → processors → outGain after a topology disconnect. */
  rewire: () => void;
}

function defaultParams(kind: FxKind): Record<string, number> {
  switch (kind) {
    case 'reverb':
      return { decay: 1.2, wet: 0.22 };
    case 'delay':
      return { timeBeats: 0.375, feedback: 0.28, wet: 0.25 };
    case 'compressor':
      return { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 };
    case 'eq':
      return { lowGain: 0, lowFreq: 120, midGain: 0, midFreq: 1000, midQ: 1, highGain: 0, highFreq: 6000 };
    case 'distortion':
      return { drive: 0.35, tone: 2500 };
    case 'chorus':
      return { rate: 0.35, depth: 0.003, wet: 0.35 };
    case 'transient':
      return { attack: 0.55, sustain: 0.4 };
    default:
      return {};
  }
}

export function createDynamicTrackFxChain(
  context: AudioContext,
  getBpm: GetBpm,
  initialSlots?: FxSlotState[]
): DynamicTrackFxChain {
  const input = context.createGain();
  input.gain.value = 1;
  const output = context.createGain();
  output.gain.value = 1;

  const slots: InternalSlot[] = [];

  function buildSlot(fxKind: FxKind, seed?: Partial<FxSlotState>): InternalSlot {
    const id = seed?.id ?? crypto.randomUUID();
    const bypass = seed?.bypass ?? false;
    const params = { ...defaultParams(fxKind), ...(seed?.params ?? {}) };
    const inGain = context.createGain();
    inGain.gain.value = 1;
    const outGain = context.createGain();
    outGain.gain.value = 1;
    const disposers: Array<() => void> = [];
    const nodes: AudioNode[] = [];

    const slot: InternalSlot = {
      id,
      kind: fxKind,
      bypass,
      params,
      inGain,
      outGain,
      disposers,
      nodes,
      rewire: () => undefined
    };

    const wireKind = (): void => {
      nodes.length = 0;
      disposers.forEach((d) => d());
      disposers.length = 0;

      switch (fxKind) {
        case 'reverb': {
          const conv = context.createConvolver();
          conv.buffer = getOrCreateReverbImpulse(context, params.decay ?? 1.2);
          const wet = context.createGain();
          wet.gain.value = params.wet ?? 0.22;
          const dry = context.createGain();
          dry.gain.value = 1 - (params.wet ?? 0.22);
          inGain.connect(dry);
          inGain.connect(conv);
          conv.connect(wet);
          dry.connect(outGain);
          wet.connect(outGain);
          nodes.push(conv, wet, dry);
          disposers.push(() => {
            conv.disconnect();
            wet.disconnect();
            dry.disconnect();
          });
          break;
        }
        case 'delay': {
          const delay = context.createDelay(2);
          const fb = context.createGain();
          const wet = context.createGain();
          const dry = context.createGain();
          const bpm = Math.max(1, getBpm());
          const beatSec = 60 / bpm;
          delay.delayTime.value = Math.min(1.8, Math.max(0.001, (params.timeBeats ?? 0.375) * beatSec));
          fb.gain.value = params.feedback ?? 0.28;
          wet.gain.value = params.wet ?? 0.25;
          dry.gain.value = 1 - (params.wet ?? 0.25);
          inGain.connect(dry);
          inGain.connect(delay);
          delay.connect(fb);
          fb.connect(delay);
          delay.connect(wet);
          dry.connect(outGain);
          wet.connect(outGain);
          nodes.push(delay, fb, wet, dry);
          disposers.push(() => {
            delay.disconnect();
            fb.disconnect();
            wet.disconnect();
            dry.disconnect();
          });
          break;
        }
        case 'compressor': {
          const c = context.createDynamicsCompressor();
          c.threshold.value = params.threshold ?? -24;
          c.ratio.value = params.ratio ?? 4;
          c.attack.value = params.attack ?? 0.003;
          c.release.value = params.release ?? 0.25;
          inGain.connect(c);
          c.connect(outGain);
          nodes.push(c);
          disposers.push(() => c.disconnect());
          break;
        }
        case 'eq': {
          const low = context.createBiquadFilter();
          low.type = 'lowshelf';
          low.frequency.value = params.lowFreq ?? 120;
          low.gain.value = params.lowGain ?? 0;
          const mid = context.createBiquadFilter();
          mid.type = 'peaking';
          mid.frequency.value = params.midFreq ?? 1000;
          mid.Q.value = params.midQ ?? 1;
          mid.gain.value = params.midGain ?? 0;
          const high = context.createBiquadFilter();
          high.type = 'highshelf';
          high.frequency.value = params.highFreq ?? 6000;
          high.gain.value = params.highGain ?? 0;
          inGain.connect(low);
          low.connect(mid);
          mid.connect(high);
          high.connect(outGain);
          nodes.push(low, mid, high);
          disposers.push(() => {
            low.disconnect();
            mid.disconnect();
            high.disconnect();
          });
          break;
        }
        case 'distortion': {
          const shaper = context.createWaveShaper();
          shaper.curve = makeDistortionCurve(params.drive ?? 0.35) as unknown as Float32Array<ArrayBuffer>;
          shaper.oversample = '2x';
          const tone = context.createBiquadFilter();
          tone.type = 'lowpass';
          tone.frequency.value = params.tone ?? 2500;
          inGain.connect(shaper);
          shaper.connect(tone);
          tone.connect(outGain);
          nodes.push(shaper, tone);
          disposers.push(() => {
            shaper.disconnect();
            tone.disconnect();
          });
          break;
        }
        case 'chorus': {
          const dry = context.createGain();
          dry.gain.value = 1 - (params.wet ?? 0.35);
          const wet = context.createGain();
          wet.gain.value = params.wet ?? 0.35;
          const delay = context.createDelay(0.05);
          const oscGain = context.createGain();
          oscGain.gain.value = params.depth ?? 0.003;
          const osc = context.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = params.rate ?? 0.35;
          const base = context.createConstantSource();
          base.offset.value = 0.018;
          base.start();
          osc.connect(oscGain);
          oscGain.connect(delay.delayTime);
          base.connect(delay.delayTime);
          osc.start();
          inGain.connect(dry);
          inGain.connect(delay);
          delay.connect(wet);
          dry.connect(outGain);
          wet.connect(outGain);
          nodes.push(delay, dry, wet, osc, oscGain, base);
          disposers.push(() => {
            try {
              osc.stop();
            } catch {
              /* noop */
            }
            try {
              base.stop();
            } catch {
              /* noop */
            }
            delay.disconnect();
            dry.disconnect();
            wet.disconnect();
            osc.disconnect();
            oscGain.disconnect();
            base.disconnect();
          });
          break;
        }
        case 'transient': {
          const attackAmt = params.attack ?? 0.55;
          const sustainAmt = params.sustain ?? 0.4;
          const hp = context.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 150;
          const lp = context.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 150;
          const atkComp = context.createDynamicsCompressor();
          atkComp.threshold.value = -18;
          atkComp.knee.value = 8;
          atkComp.ratio.value = 3;
          atkComp.attack.value = 0.008;
          atkComp.release.value = 0.06;
          const susComp = context.createDynamicsCompressor();
          susComp.threshold.value = -22;
          susComp.knee.value = 10;
          susComp.ratio.value = 2.5;
          susComp.attack.value = 0.04;
          susComp.release.value = 0.22;
          const atkGain = context.createGain();
          atkGain.gain.value = 0.45 + attackAmt * 1.2;
          const susGain = context.createGain();
          susGain.gain.value = 0.5 + sustainAmt;
          inGain.connect(hp);
          hp.connect(atkComp);
          atkComp.connect(atkGain);
          atkGain.connect(outGain);
          inGain.connect(lp);
          lp.connect(susComp);
          susComp.connect(susGain);
          susGain.connect(outGain);
          nodes.push(hp, lp, atkComp, susComp, atkGain, susGain);
          disposers.push(() => {
            hp.disconnect();
            lp.disconnect();
            atkComp.disconnect();
            susComp.disconnect();
            atkGain.disconnect();
            susGain.disconnect();
          });
          break;
        }
        default:
          inGain.connect(outGain);
      }
    };

    slot.rewire = wireKind;
    wireKind();

    return slot;
  }

  function patchParams(slot: InternalSlot): void {
    switch (slot.kind) {
      case 'reverb': {
        const conv = slot.nodes[0] as ConvolverNode;
        const wet = slot.nodes[1] as GainNode;
        const dry = slot.nodes[2] as GainNode;
        const decay = slot.params.decay ?? 1.2;
        conv.buffer = getOrCreateReverbImpulse(context, decay);
        const w = slot.params.wet ?? 0.22;
        wet.gain.value = w;
        dry.gain.value = 1 - w;
        break;
      }
      case 'delay': {
        const delay = slot.nodes[0] as DelayNode;
        const fb = slot.nodes[1] as GainNode;
        const wet = slot.nodes[2] as GainNode;
        const dry = slot.nodes[3] as GainNode;
        const bpm = Math.max(1, getBpm());
        const beatSec = 60 / bpm;
        delay.delayTime.value = Math.min(1.8, Math.max(0.001, (slot.params.timeBeats ?? 0.375) * beatSec));
        fb.gain.value = slot.params.feedback ?? 0.28;
        const w = slot.params.wet ?? 0.25;
        wet.gain.value = w;
        dry.gain.value = 1 - w;
        break;
      }
      case 'compressor': {
        const c = slot.nodes[0] as DynamicsCompressorNode;
        c.threshold.value = slot.params.threshold ?? -24;
        c.ratio.value = slot.params.ratio ?? 4;
        c.attack.value = slot.params.attack ?? 0.003;
        c.release.value = slot.params.release ?? 0.25;
        break;
      }
      case 'eq': {
        const [low, mid, high] = slot.nodes as [BiquadFilterNode, BiquadFilterNode, BiquadFilterNode];
        low.frequency.value = slot.params.lowFreq ?? 120;
        low.gain.value = slot.params.lowGain ?? 0;
        mid.frequency.value = slot.params.midFreq ?? 1000;
        mid.Q.value = slot.params.midQ ?? 1;
        mid.gain.value = slot.params.midGain ?? 0;
        high.frequency.value = slot.params.highFreq ?? 6000;
        high.gain.value = slot.params.highGain ?? 0;
        break;
      }
      case 'distortion': {
        const shaper = slot.nodes[0] as WaveShaperNode;
        const tone = slot.nodes[1] as BiquadFilterNode;
        shaper.curve = makeDistortionCurve(slot.params.drive ?? 0.35) as unknown as Float32Array<ArrayBuffer>;
        tone.frequency.value = slot.params.tone ?? 2500;
        break;
      }
      case 'chorus': {
        const dry = slot.nodes[1] as GainNode;
        const wet = slot.nodes[2] as GainNode;
        const osc = slot.nodes[3] as OscillatorNode;
        const oscGain = slot.nodes[4] as GainNode;
        const base = slot.nodes[5] as ConstantSourceNode;
        const w = slot.params.wet ?? 0.35;
        dry.gain.value = 1 - w;
        wet.gain.value = w;
        oscGain.gain.value = slot.params.depth ?? 0.003;
        osc.frequency.value = slot.params.rate ?? 0.35;
        base.offset.value = 0.018;
        break;
      }
      case 'transient': {
        const atkGain = slot.nodes[4] as GainNode;
        const susGain = slot.nodes[5] as GainNode;
        atkGain.gain.value = 0.45 + (slot.params.attack ?? 0.55) * 1.2;
        susGain.gain.value = 0.5 + (slot.params.sustain ?? 0.4);
        break;
      }
      default:
        break;
    }
  }

  function disconnectStructure(): void {
    try {
      input.disconnect();
    } catch {
      /* already disconnected */
    }
    try {
      output.disconnect();
    } catch {
      /* already disconnected */
    }
    for (const s of slots) {
      try {
        s.inGain.disconnect();
      } catch {
        /* already disconnected */
      }
      try {
        s.outGain.disconnect();
      } catch {
        /* already disconnected */
      }
    }
  }

  function rebuild(): void {
    disconnectStructure();
    if (slots.length === 0) {
      input.connect(output);
      return;
    }

    // inGain.disconnect() also severs inGain → processors. Re-wire each slot's
    // internal graph before stitching the series chain, or Mix Brain insert FX
    // become a dead end and the track is silent.
    let tail: AudioNode = input;
    for (const slot of slots) {
      tail.connect(slot.inGain);
      if (slot.bypass) {
        slot.inGain.connect(slot.outGain);
      } else {
        slot.rewire();
      }
      tail = slot.outGain;
    }
    tail.connect(output);
  }

  const api: DynamicTrackFxChain = {
    input,
    output,
    getSlots: () => slots.map((s) => ({ id: s.id, kind: s.kind, bypass: s.bypass, params: { ...s.params } })),
    addEffect(kind) {
      if (slots.length >= MAX_SLOTS) {
        return;
      }
      slots.push(buildSlot(kind));
      rebuild();
    },
    removeSlot(id) {
      const i = slots.findIndex((s) => s.id === id);
      if (i === -1) {
        return;
      }
      const [removed] = slots.splice(i, 1);
      if (!removed) {
        return;
      }
      removed.disposers.forEach((d) => d());
      rebuild();
    },
    setBypass(id, bypass) {
      const s = slots.find((x) => x.id === id);
      if (!s) return;
      s.bypass = bypass;
      rebuild();
    },
    setParam(id, key, value) {
      const s = slots.find((x) => x.id === id);
      if (!s) return;
      s.params[key] = value;
      patchParams(s);
    },
    reorderSlot(fromIndex, toIndex) {
      if (fromIndex === toIndex) return;
      if (fromIndex < 0 || fromIndex >= slots.length || toIndex < 0 || toIndex >= slots.length) {
        return;
      }
      const [item] = slots.splice(fromIndex, 1);
      if (!item) {
        return;
      }
      slots.splice(toIndex, 0, item);
      rebuild();
    },
    rebuild,
    dispose() {
      disconnectStructure();
      for (const s of slots) {
        s.disposers.forEach((d) => d());
      }
      slots.length = 0;
    }
  };

  // Hydrate persisted slots (Phase 1: mixer persistence) before any external
  // consumer calls `rebuild()` from wiring code. If hydration produced any
  // slots, rebuild the topology so `input → [slots] → output` is correct.
  if (initialSlots && initialSlots.length > 0) {
    for (const seed of initialSlots) {
      if (slots.length >= MAX_SLOTS) break;
      slots.push(buildSlot(seed.kind, seed));
    }
    rebuild();
  } else {
    input.connect(output);
  }

  return api;
}

export type EffectsChain = DynamicTrackFxChain;
export const createEffectsChain = createDynamicTrackFxChain;
