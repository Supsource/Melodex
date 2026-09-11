import { describe, expect, it } from 'vitest';

import { createDynamicTrackFxChain } from '../src/renderer/audio/effectsChain';
import type { FxSlotState } from '../src/common/types';
import { connectVoiceInternals, type TrackVoice } from '../src/renderer/services/audioGraph';

type FakeNode = {
  id: string;
  kind: string;
  outs: FakeNode[];
  connect: (dest: FakeNode) => FakeNode;
  disconnect: () => void;
  start: () => void;
  stop: () => void;
  started: boolean;
  stopped: boolean;
  gain: { value: number };
  threshold: { value: number };
  ratio: { value: number };
  attack: { value: number };
  release: { value: number };
  knee: { value: number };
  frequency: { value: number };
  Q: { value: number };
  type: string;
  offset: { value: number };
};

function reachable(from: FakeNode, to: FakeNode, seen = new Set<FakeNode>()): boolean {
  if (from === to) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return from.outs.some((next) => reachable(next, to, seen));
}

function fakeContext(): AudioContext & { oscillators: FakeNode[] } {
  let seq = 0;
  const oscillators: FakeNode[] = [];
  const make = (kind: string): FakeNode => {
    const node: FakeNode = {
      id: `${kind}-${seq++}`,
      kind,
      outs: [],
      connect(dest) {
        if (!node.outs.includes(dest)) node.outs.push(dest);
        return dest;
      },
      disconnect() {
        node.outs = [];
      },
      start() {
        node.started = true;
        node.stopped = false;
      },
      stop() {
        node.stopped = true;
      },
      started: false,
      stopped: false,
      gain: { value: 1 },
      threshold: { value: 0 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
      knee: { value: 0 },
      frequency: { value: 0 },
      Q: { value: 0 },
      type: 'lowpass',
      offset: { value: 0 }
    };
    if (kind === 'osc') {
      oscillators.push(node);
    }
    return node;
  };
  return {
    oscillators,
    createGain: () => make('gain'),
    createDynamicsCompressor: () => make('comp'),
    createBiquadFilter: () => make('filter'),
    createConvolver: () => make('conv'),
    createDelay: () => make('delay'),
    createWaveShaper: () => make('shaper'),
    createOscillator: () => make('osc'),
    createConstantSource: () => make('const'),
    createStereoPanner: () => make('pan'),
    createChannelSplitter: () => make('split'),
    createAnalyser: () => make('analyser')
  } as unknown as AudioContext & { oscillators: FakeNode[] };
}

const compressorSlot: FxSlotState = {
  id: 'c1',
  kind: 'compressor',
  bypass: false,
  params: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 }
};

const chorusSlot: FxSlotState = {
  id: 'ch1',
  kind: 'chorus',
  bypass: false,
  params: { rate: 0.35, depth: 0.003, wet: 0.35 }
};

describe('insert FX chain rebuild', () => {
  it('keeps Mix Brain slots connected after rebuild (live voice wiring)', () => {
    const ctx = fakeContext();
    const chain = createDynamicTrackFxChain(ctx, () => 120, [compressorSlot]);
    const input = chain.input as unknown as FakeNode;
    const output = chain.output as unknown as FakeNode;

    expect(reachable(input, output)).toBe(true);

    chain.rebuild();
    expect(reachable(input, output)).toBe(true);

    const compressorInPath = (function walk(node: FakeNode, seen = new Set<FakeNode>()): boolean {
      if (node.kind === 'comp') return true;
      if (seen.has(node)) return false;
      seen.add(node);
      return node.outs.some((next) => walk(next, seen));
    })(input);
    expect(compressorInPath).toBe(true);
  });

  it('chorus rebuild stops the previous LFO before starting a new one', () => {
    const ctx = fakeContext();
    const chain = createDynamicTrackFxChain(ctx, () => 120, [chorusSlot]);
    chain.rebuild();
    const live = ctx.oscillators.filter((o) => o.started && !o.stopped);
    expect(live).toHaveLength(1);
  });

  it('skips fx rebuild when voice internals are already wired', () => {
    const ctx = fakeContext();
    const fxChain = createDynamicTrackFxChain(ctx, () => 120, [chorusSlot]);
    let rebuilds = 0;
    const original = fxChain.rebuild.bind(fxChain);
    fxChain.rebuild = () => {
      rebuilds += 1;
      original();
    };

    const voice = {
      panNode: ctx.createStereoPanner(),
      voiceGain: ctx.createGain(),
      fxChain,
      meterSplitter: ctx.createChannelSplitter(2),
      meterAnalyserL: ctx.createAnalyser(),
      meterAnalyserR: ctx.createAnalyser(),
      filterNode: ctx.createBiquadFilter(),
      sidechainGain: ctx.createGain()
    } as TrackVoice;

    connectVoiceInternals(voice);
    expect(rebuilds).toBe(1);
    const liveAfterWire = ctx.oscillators.filter((o) => o.started && !o.stopped).length;

    connectVoiceInternals(voice);
    expect(rebuilds).toBe(1);
    expect(ctx.oscillators.filter((o) => o.started && !o.stopped)).toHaveLength(liveAfterWire);
  });
});
