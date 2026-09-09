import { describe, expect, it } from 'vitest';

import { createDynamicTrackFxChain } from '../src/renderer/audio/effectsChain';
import type { FxSlotState } from '../src/common/types';

type FakeNode = {
  id: string;
  kind: string;
  outs: FakeNode[];
  connect: (dest: FakeNode) => FakeNode;
  disconnect: () => void;
  gain: { value: number };
  threshold: { value: number };
  ratio: { value: number };
  attack: { value: number };
  release: { value: number };
  knee: { value: number };
  frequency: { value: number };
  Q: { value: number };
  type: string;
};

function reachable(from: FakeNode, to: FakeNode, seen = new Set<FakeNode>()): boolean {
  if (from === to) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return from.outs.some((next) => reachable(next, to, seen));
}

function fakeContext(): AudioContext {
  let seq = 0;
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
      gain: { value: 1 },
      threshold: { value: 0 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
      knee: { value: 0 },
      frequency: { value: 0 },
      Q: { value: 0 },
      type: 'lowpass'
    };
    return node;
  };
  return {
    createGain: () => make('gain'),
    createDynamicsCompressor: () => make('comp'),
    createBiquadFilter: () => make('filter'),
    createConvolver: () => make('conv'),
    createDelay: () => make('delay'),
    createWaveShaper: () => make('shaper'),
    createOscillator: () => make('osc'),
    createConstantSource: () => make('const')
  } as unknown as AudioContext;
}

const compressorSlot: FxSlotState = {
  id: 'c1',
  kind: 'compressor',
  bypass: false,
  params: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 }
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
});
