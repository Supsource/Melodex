import { describe, expect, it } from 'vitest';

import {
  MIDI_CHANNEL_PAIRS,
  bindScratchSplitTargets,
  bindSplitTargets,
  collectSplitOutPairs,
  copyMaskedSplitPairs,
  copySplitPairsToOutputs,
  measureOutputFrameLength,
  mixSplitPairsToStereo,
  zeroAvailableOutputChannels
} from '../src/renderer/audio/workletOutputFill.js';
import { armMidiTimeline, sortMidiTimeline } from '../src/renderer/audio/soundfontMidiTimeline.js';

function stereoPair(fill = 1, frames = 8): [Float32Array, Float32Array] {
  return [Float32Array.from({ length: frames }, () => fill), Float32Array.from({ length: frames }, () => fill)];
}

describe('worklet output fill', () => {
  it('zeros every available channel when one stereo pair is missing a side', () => {
    const outputs: Array<[Float32Array, Float32Array] | [Float32Array] | undefined> = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      outputs.push(stereoPair(0.75));
    }
    outputs[5] = [Float32Array.from({ length: 8 }, () => 0.75)];

    const frameLength = zeroAvailableOutputChannels(outputs as unknown as Float32Array[][]);
    expect(frameLength).toBe(8);
    expect(outputs[0]?.[0].every((s) => s === 0)).toBe(true);
    expect(outputs[0]?.[1].every((s) => s === 0)).toBe(true);
    expect(outputs[5]?.[0].every((s) => s === 0)).toBe(true);
    expect(outputs[15]?.[1].every((s) => s === 0)).toBe(true);
  });

  it('copies rendered audio into existing channels and leaves missing ones skipped', () => {
    const outputs: Array<[Float32Array, Float32Array] | [Float32Array] | undefined> = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      outputs.push(stereoPair(1));
    }
    outputs[3] = [Float32Array.from({ length: 8 }, () => 1)];

    const frameLength = zeroAvailableOutputChannels(outputs as unknown as Float32Array[][]);
    const splitPairs: Float32Array[][] = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      splitPairs.push([new Float32Array(8), new Float32Array(8)]);
    }
    const splitOutPairs = collectSplitOutPairs(splitPairs, frameLength);
    splitOutPairs[0][0].fill(0.5);
    splitOutPairs[0][1].fill(-0.25);

    copySplitPairsToOutputs(outputs as unknown as Float32Array[][], splitPairs, frameLength);

    expect(Array.from(outputs[0]![0])).toEqual(Array(8).fill(0.5));
    expect(Array.from(outputs[0]![1])).toEqual(Array(8).fill(-0.25));
    expect(outputs[1]?.[0].every((s) => s === 0)).toBe(true);
    expect(outputs[3]?.[0].every((s) => s === 0)).toBe(true);
  });

  it('renders in-place into complete stereo outputs and still fills when a pair is incomplete', () => {
    const outputs: Array<[Float32Array, Float32Array] | [Float32Array] | undefined> = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      outputs.push(stereoPair(1));
    }
    outputs[4] = [Float32Array.from({ length: 8 }, () => 1)];

    const frameLength = measureOutputFrameLength(outputs as unknown as Float32Array[][]);
    expect(frameLength).toBe(8);

    const splitPairs: Float32Array[][] = [];
    const splitOutPairs: Float32Array[][] = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      splitPairs.push([new Float32Array(8), new Float32Array(8)]);
      splitOutPairs.push([splitPairs[i]![0], splitPairs[i]![1]]);
    }
    const copyMask = new Uint8Array(MIDI_CHANNEL_PAIRS);

    bindSplitTargets(
      outputs as unknown as Float32Array[][],
      splitPairs,
      splitOutPairs,
      copyMask,
      frameLength
    );

    expect(copyMask[0]).toBe(0);
    expect(copyMask[4]).toBe(1);
    expect(outputs[0]?.[0].every((s) => s === 0)).toBe(true);
    expect(outputs[4]?.[0].every((s) => s === 0)).toBe(true);

    splitOutPairs[0][0].fill(0.5);
    splitOutPairs[4][0].fill(1);
    copyMaskedSplitPairs(
      outputs as unknown as Float32Array[][],
      splitOutPairs,
      copyMask,
      frameLength
    );

    expect(outputs[0]?.[0].every((s) => s === 0.5)).toBe(true);
    expect(outputs[4]?.[0].every((s) => s === 1)).toBe(true);
    expect(outputs[1]?.[0].every((s) => s === 0)).toBe(true);
  });

  it('mixes scratch MIDI pairs into a single stereo output when extra pairs are absent', () => {
    const outputs: Float32Array[][] = [stereoPair(0.9)];
    const frameLength = 8;
    const splitPairs: Float32Array[][] = [];
    const splitOutPairs: Float32Array[][] = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      splitPairs.push([new Float32Array(8), new Float32Array(8)]);
      splitOutPairs.push([splitPairs[i]![0], splitPairs[i]![1]]);
    }

    bindScratchSplitTargets(splitPairs, splitOutPairs, frameLength);
    splitOutPairs[0]![0]!.fill(0.5);
    splitOutPairs[0]![1]!.fill(0.25);
    splitOutPairs[3]![0]!.fill(0.5);
    splitOutPairs[3]![1]!.fill(0.25);
    splitOutPairs[7]![0]!.fill(0.9);
    splitOutPairs[7]![1]!.fill(0.9);

    const gains = new Float32Array(MIDI_CHANNEL_PAIRS);
    gains[0] = 1;
    gains[3] = 1;
    const pans = new Float32Array(MIDI_CHANNEL_PAIRS);
    const ducks = new Float32Array(MIDI_CHANNEL_PAIRS);
    ducks.fill(1);

    mixSplitPairsToStereo(outputs[0], splitOutPairs, gains, pans, ducks, frameLength);

    expect(outputs.length).toBe(1);
    expect(Array.from(outputs[0]![0]!)).toEqual(Array(8).fill(1));
    expect(Array.from(outputs[0]![1]!)).toEqual(Array(8).fill(0.5));
  });

  it('skips muted MIDI channels when mixing to stereo', () => {
    const stereo = stereoPair(1);
    const splitPairs: Float32Array[][] = [];
    const splitOutPairs: Float32Array[][] = [];
    for (let i = 0; i < MIDI_CHANNEL_PAIRS; i++) {
      splitPairs.push([new Float32Array(8), new Float32Array(8)]);
      splitOutPairs.push([splitPairs[i]![0], splitPairs[i]![1]]);
    }
    bindScratchSplitTargets(splitPairs, splitOutPairs, 8);
    splitOutPairs[1]![0]!.fill(1);
    splitOutPairs[1]![1]!.fill(1);
    const gains = new Float32Array(MIDI_CHANNEL_PAIRS);
    const pans = new Float32Array(MIDI_CHANNEL_PAIRS);
    const ducks = new Float32Array(MIDI_CHANNEL_PAIRS);
    ducks.fill(1);

    mixSplitPairsToStereo(stereo, splitOutPairs, gains, pans, ducks, 8);

    expect(stereo[0].every((s) => s === 0)).toBe(true);
    expect(stereo[1].every((s) => s === 0)).toBe(true);
  });
});

describe('soundfont MIDI timeline', () => {
  it('retriggers held notes immediately and delays future events onto the audio clock', () => {
    const events = sortMidiTimeline([
      { t: 0, on: 1, ch: 0, midi: 60, vel: 100 },
      { t: 2, on: 0, ch: 0, midi: 60 },
      { t: 4, on: 1, ch: 9, midi: 36, vel: 80 },
      { t: 5, on: 0, ch: 9, midi: 36 }
    ]);
    const { immediate, delayed } = armMidiTimeline(events, 1, 10);
    expect(immediate).toEqual([
      expect.objectContaining({ on: 1, ch: 0, midi: 60, vel: 100 })
    ]);
    expect(delayed.map((event) => event.time)).toEqual([11, 13, 14]);
  });

  it('does not retrigger notes that already released before the playhead', () => {
    const events = sortMidiTimeline([
      { t: 0, on: 1, ch: 0, midi: 60, vel: 90 },
      { t: 0.5, on: 0, ch: 0, midi: 60 },
      { t: 3, on: 1, ch: 0, midi: 64, vel: 70 }
    ]);
    const { immediate, delayed } = armMidiTimeline(events, 1, 0);
    expect(immediate).toEqual([]);
    expect(delayed).toHaveLength(1);
    expect(delayed[0]).toMatchObject({ t: 3, midi: 64, time: 2 });
  });
});
