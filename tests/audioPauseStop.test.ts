import { describe, expect, it, vi } from 'vitest';

import { createFallbackSynthForTests, instrumentManager } from '../src/audio/engine/instrumentManager';
import { createSampledSynthForTests, sampledPalettePlaysMonophonic } from '../src/audio/engine/sampledInstrumentEngine';
import { soundfontEngine } from '../src/audio/engine/soundfontEngine';
import {
  rampTrackVoiceGainsToSilence,
  TRACK_VOICE_SILENCE_GAIN,
  type TrackVoice,
} from '../src/renderer/services/audioGraph';

type FakeOsc = {
  started: boolean;
  stopped: boolean;
  type: string;
  frequency: { setValueAtTime: () => void; exponentialRampToValueAtTime: () => void; value: number };
  connect: () => FakeOsc;
  disconnect: () => void;
  start: () => void;
  stop: () => void;
  onended: (() => void) | null;
};

type FakeSource = FakeOsc & { buffer: unknown; playbackRate: { value: number }; loop: boolean };

function fakeParam(initial = 1) {
  return {
    value: initial,
    cancelScheduledValues() {},
    setValueAtTime(v: number) {
      this.value = v;
    },
    linearRampToValueAtTime(v: number) {
      this.value = v;
    },
    exponentialRampToValueAtTime(v: number) {
      this.value = v;
    },
  };
}

function fakeContext() {
  let seq = 0;
  const oscillators: FakeOsc[] = [];
  const sources: FakeSource[] = [];
  const makeOsc = (): FakeOsc => {
    const node: FakeOsc = {
      started: false,
      stopped: false,
      type: 'sine',
      frequency: {
        value: 440,
        setValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect() {
        return node;
      },
      disconnect() {},
      start() {
        node.started = true;
        node.stopped = false;
      },
      stop() {
        node.stopped = true;
        node.onended?.();
      },
      onended: null,
    };
    oscillators.push(node);
    return node;
  };
  const ctx = {
    currentTime: 0,
    createGain() {
      return {
        id: `gain-${seq++}`,
        gain: fakeParam(1),
        connect() {
          return this;
        },
        disconnect() {},
        context: undefined as unknown as BaseAudioContext,
      };
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: fakeParam(1200),
        Q: fakeParam(1),
        connect() {
          return this;
        },
        disconnect() {},
      };
    },
    createOscillator: makeOsc,
    createBufferSource() {
      const node = makeOsc() as FakeSource;
      node.buffer = null;
      node.playbackRate = { value: 1 };
      node.loop = false;
      sources.push(node);
      return node;
    },
    createBuffer() {
      return {
        duration: 1,
        length: 8,
        numberOfChannels: 1,
        sampleRate: 44100,
        getChannelData: () => new Float32Array(8),
      };
    },
  };
  for (const g of ['createGain'] as const) {
    const orig = ctx[g].bind(ctx);
    ctx[g] = (() => {
      const node = orig();
      node.context = ctx as unknown as BaseAudioContext;
      return node;
    }) as typeof ctx.createGain;
  }
  return { ctx: ctx as unknown as BaseAudioContext, oscillators, sources };
}

describe('pause/stop voice cleanup', () => {
  it('stops fallback pad oscillators on stopAll', () => {
    const { ctx, oscillators } = fakeContext();
    const synth = createFallbackSynthForTests(ctx, 'pads', false);
    synth.noteOn(60, 0.8, 0);
    expect(synth.activeVoiceCount()).toBe(1);
    expect(oscillators.some((o) => o.started && !o.stopped)).toBe(true);
    synth.stopAll();
    expect(synth.activeVoiceCount()).toBe(0);
    expect(oscillators.filter((o) => o.started).every((o) => o.stopped)).toBe(true);
  });

  it('play → pause → play does not stack fallback voices', () => {
    const { ctx } = fakeContext();
    const synth = createFallbackSynthForTests(ctx, 'pads', false);
    synth.noteOn(64, 0.7, 0);
    synth.stopAll();
    synth.noteOn(64, 0.7, 0);
    expect(synth.activeVoiceCount()).toBe(1);
    synth.stopAll();
    synth.noteOn(67, 0.7, 0);
    expect(synth.activeVoiceCount()).toBe(1);
  });

  it('play → stop → play does not stack fallback voices', () => {
    const { ctx } = fakeContext();
    const synth = createFallbackSynthForTests(ctx, 'bass', false);
    synth.noteOn(36, 0.9, 0);
    synth.noteOn(38, 0.9, 0);
    expect(synth.activeVoiceCount()).toBe(2);
    synth.stopAll();
    expect(synth.activeVoiceCount()).toBe(0);
    synth.noteOn(36, 0.9, 0);
    expect(synth.activeVoiceCount()).toBe(1);
  });

  it('chokes the previous electric-bass sample when the next note starts', () => {
    const { ctx, sources } = fakeContext();
    const buffer = (ctx as unknown as AudioContext).createBuffer(1, 8, 44100);
    const bass = createSampledSynthForTests(ctx, buffer, { mono: true });
    bass.noteOn(40, 100, 0);
    bass.noteOn(43, 100, 0.12);
    expect(bass.activeVoiceCount()).toBe(1);
    expect(sources[0]?.stopped).toBe(true);
    expect(sources[1]?.stopped).toBe(false);
    expect(sampledPalettePlaysMonophonic('bass_round')).toBe(true);
    expect(sampledPalettePlaysMonophonic('guitar_electric')).toBe(false);
    expect(sampledPalettePlaysMonophonic('piano_grand_studio')).toBe(false);

    const guitar = createSampledSynthForTests(ctx, buffer);
    guitar.noteOn(64, 100, 0);
    guitar.noteOn(67, 100, 0.12);
    expect(guitar.activeVoiceCount()).toBe(2);
  });

  it('stops sampled looping sources on stopAll', () => {
    const { ctx, sources } = fakeContext();
    const buffer = (ctx as unknown as AudioContext).createBuffer(1, 8, 44100);
    const synth = createSampledSynthForTests(ctx, buffer, { loop: true });
    synth.noteOn(60, 0.8, 0);
    expect(synth.activeVoiceCount()).toBe(1);
    expect(sources.some((s) => s.loop && s.started && !s.stopped)).toBe(true);
    synth.stopAll();
    expect(synth.activeVoiceCount()).toBe(0);
    expect(sources.filter((s) => s.started).every((s) => s.stopped)).toBe(true);
  });

  it('awaits SoundFont stopAll and leaves no synthesized notes', async () => {
    const spy = vi.spyOn(soundfontEngine, 'stopAll').mockResolvedValue(undefined);
    await instrumentManager.stopAll(true);
    expect(spy).toHaveBeenCalledWith(true);
    expect(instrumentManager.synthesizedActiveNoteCount()).toBe(0);
    spy.mockRestore();
  });

  it('ducks per-track voiceGain without touching a master bus', () => {
    const { ctx } = fakeContext();
    const voiceGain = (ctx as unknown as AudioContext).createGain();
    voiceGain.gain.value = 0.8;
    const voice = { voiceGain } as TrackVoice;
    rampTrackVoiceGainsToSilence([voice]);
    expect(voiceGain.gain.value).toBe(TRACK_VOICE_SILENCE_GAIN);
  });
});
