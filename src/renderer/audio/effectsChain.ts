export type FxKind = 'reverb' | 'delay' | 'compressor' | 'eq' | 'distortion' | 'chorus' | 'saturation';

export interface FxSlotState {
  id: string;
  kind: FxKind;
  bypass: boolean;
  params: Record<string, number>;
}

export interface DynamicTrackFxChain {
  readonly input: GainNode;
  readonly output: GainNode;
  getSlots(): FxSlotState[];
  addEffect(kind: FxKind): void;
  addEffectWithParams(kind: FxKind, params: Record<string, number>): void;
  removeSlot(id: string): void;
  setBypass(id: string, bypass: boolean): void;
  setParam(id: string, key: string, value: number): void;
  reorderSlot(fromIndex: number, toIndex: number): void;
  rebuild(): void;
  dispose(): void;
}

const MAX_SLOTS = 8;

function generateReverbImpulse(context: AudioContext, decaySeconds: number): AudioBuffer {
  const sampleRate = context.sampleRate;
  const length = Math.ceil(decaySeconds * sampleRate);
  const buffer = context.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const channelData: Float32Array = buffer.getChannelData(channel);
    let lastOut = 0;

    for (let i = 0; i < length; i++) {
      const n = length - i;
      const exponent = Math.pow(n / length, 2);
      const noise = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * noise) / 1.02;
      channelData[i] = lastOut * exponent * 3.5;
    }
  }

  return buffer;
}

const reverbImpulseCache = new Map<number, AudioBuffer>();

function getOrCreateReverbImpulse(context: AudioContext, decaySeconds: number): AudioBuffer {
  const key = Math.round(decaySeconds * 100);
  const cached = reverbImpulseCache.get(key);
  if (cached) {
    return cached;
  }
  const impulse = generateReverbImpulse(context, decaySeconds);
  reverbImpulseCache.set(key, impulse);
  return impulse;
}

function makeSaturationCurve(drive: number, tone: number): Float32Array {
  const n = 1024;
  const curve = new Float32Array(n);
  const k = 0.4 + drive * 2.2;
  const warmth = tone < 0.5 ? 1.15 : 1.0;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    const y = Math.tanh(x * k) / Math.tanh(k);
    curve[i] = y * warmth * (1 - Math.abs(x) * drive * 0.08);
  }
  return curve;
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
    case 'saturation':
      return { drive: 0.18, tone: 0.45 };
    default:
      return {};
  }
}

export function createDynamicTrackFxChain(context: AudioContext, getBpm: GetBpm): DynamicTrackFxChain {
  const input = context.createGain();
  input.gain.value = 1;
  const output = context.createGain();
  output.gain.value = 1;

  const slots: InternalSlot[] = [];

  function buildSlot(fxKind: FxKind): InternalSlot {
    const id = crypto.randomUUID();
    const bypass = false;
    const params = { ...defaultParams(fxKind) };
    const inGain = context.createGain();
    inGain.gain.value = 1;
    const outGain = context.createGain();
    outGain.gain.value = 1;
    const disposers: Array<() => void> = [];
    const nodes: AudioNode[] = [];

    const slot: InternalSlot = { id, kind: fxKind, bypass, params, inGain, outGain, disposers, nodes };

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
        case 'saturation': {
          const shaper = context.createWaveShaper();
          shaper.oversample = '4x';
          shaper.curve = makeSaturationCurve(params.drive ?? 0.18, params.tone ?? 0.45) as unknown as Float32Array<ArrayBuffer>;
          const tone = context.createBiquadFilter();
          tone.type = 'lowpass';
          tone.frequency.value = 1800 + (params.tone ?? 0.45) * 7000;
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
        default:
          inGain.connect(outGain);
      }
    };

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
      case 'saturation': {
        const shaper = slot.nodes[0] as WaveShaperNode;
        const tone = slot.nodes[1] as BiquadFilterNode;
        shaper.curve = makeSaturationCurve(slot.params.drive ?? 0.18, slot.params.tone ?? 0.45) as unknown as Float32Array<ArrayBuffer>;
        tone.frequency.value = 1800 + (slot.params.tone ?? 0.45) * 7000;
        break;
      }
      default:
        break;
    }
  }

  function disconnectStructure(): void {
    input.disconnect();
    output.disconnect();
    for (const s of slots) {
      s.inGain.disconnect();
      s.outGain.disconnect();
    }
  }

  function rebuild(): void {
    disconnectStructure();
    if (slots.length === 0) {
      input.connect(output);
      return;
    }

    let tail: AudioNode = input;
    for (const slot of slots) {
      if (slot.bypass) {
        tail.connect(slot.inGain);
        slot.inGain.connect(slot.outGain);
      } else {
        tail.connect(slot.inGain);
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
    addEffectWithParams(kind, params) {
      if (slots.length >= MAX_SLOTS) {
        return;
      }
      const slot = buildSlot(kind);
      Object.assign(slot.params, params);
      patchParams(slot);
      slots.push(slot);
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

  input.connect(output);

  return api;
}

export type EffectsChain = DynamicTrackFxChain;
export const createEffectsChain = createDynamicTrackFxChain;
