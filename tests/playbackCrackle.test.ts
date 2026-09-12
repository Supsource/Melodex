import { afterEach, describe, expect, it } from 'vitest';

import {
  ENGINE_LATENCY_HINT_SECONDS
} from '../src/audio/engine/audioContext';
import { LIVE_SOUNDFONT_WORKLET_OUTPUTS } from '../src/audio/engine/soundfontEngine';
import { createMasterBus, disposeMasterBus, getMasterBus } from '../src/renderer/audio/masterBus';
import {
  rampTrackVoiceGain,
  shouldRewireVoicesOnPlay,
  shouldScheduleProjectOnPlay,
  TRACK_VOICE_SILENCE_GAIN,
  trackVoiceLinearGainForTrack,
  voiceHeadroomGainForTrack,
  voiceVelocityScaleForTrack,
  type TrackVoice
} from '../src/renderer/services/audioGraph';
import { PLAYHEAD_STORE_PUBLISH_MS, shouldPublishPlayheadToStore } from '../src/renderer/services/playheadClock';

type FakeShaper = {
  oversample: OverSampleType;
  curveAssigns: number;
  curve: Float32Array | null;
  connect: () => FakeShaper;
  disconnect: () => void;
};

function fakeMasterContext(): AudioContext {
  let seq = 0;
  const make = () => {
    const node = {
      id: seq++,
      gain: { value: 1 },
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
      delayTime: { value: 0 },
      buffer: null as AudioBuffer | null,
      connect() {
        return node;
      },
      disconnect() {}
    };
    return node;
  };
  const makeShaper = (): FakeShaper => {
    const node: FakeShaper & { _curve?: Float32Array | null } = {
      oversample: 'none',
      curveAssigns: 0,
      curve: null,
      connect() {
        return node;
      },
      disconnect() {}
    };
    Object.defineProperty(node, 'curve', {
      get() {
        return node._curve ?? null;
      },
      set(value: Float32Array | null) {
        node.curveAssigns += 1;
        node._curve = value;
      }
    });
    return node;
  };
  return {
    destination: make(),
    createGain: make,
    createDynamicsCompressor: make,
    createDelay: () => make(),
    createConvolver: make,
    createWaveShaper: makeShaper
  } as unknown as AudioContext;
}

describe('playback crackle guards', () => {
  afterEach(() => {
    disposeMasterBus();
  });

  it('does not rewire voices on pause-resume or when already wired', () => {
    expect(shouldRewireVoicesOnPlay('paused', false)).toBe(false);
    expect(shouldRewireVoicesOnPlay('paused', true)).toBe(false);
    expect(shouldRewireVoicesOnPlay('stopped', true)).toBe(false);
    expect(shouldRewireVoicesOnPlay('stopped', false)).toBe(true);
    expect(shouldRewireVoicesOnPlay('started', false)).toBe(true);
  });

  it('does not reschedule Tone events when voices are already scheduled', () => {
    expect(shouldScheduleProjectOnPlay('paused', 5, 0)).toBe(false);
    expect(shouldScheduleProjectOnPlay('stopped', 5, 4000)).toBe(false);
    expect(shouldScheduleProjectOnPlay('stopped', 5, 0)).toBe(true);
    expect(shouldScheduleProjectOnPlay('stopped', 0, 4000)).toBe(true);
  });

  it('does not push playhead into React on every animation frame', () => {
    expect(PLAYHEAD_STORE_PUBLISH_MS).toBe(0);
    expect(shouldPublishPlayheadToStore(1000, 0)).toBe(false);
    expect(shouldPublishPlayheadToStore(1000, 32)).toBe(false);
  });

  it('uses a ~50ms engine latency hint', () => {
    expect(ENGINE_LATENCY_HINT_SECONDS).toBeCloseTo(0.05);
  });

  it('collapses the live SoundFont worklet to one stereo output', () => {
    expect(LIVE_SOUNDFONT_WORKLET_OUTPUTS).toBe(1);
  });

  it('2x-oversamples the master ceiling and keeps the linear guard as pass-through', () => {
    const bus = createMasterBus(fakeMasterContext());
    expect(bus.ceiling.oversample).toBe('2x');
    expect(bus.softClipper.oversample).toBe('none');
  });

  it('does not reassign WaveShaper curves on every getMasterBus() call', () => {
    const ctx = fakeMasterContext();
    const bus = getMasterBus(ctx);
    const ceiling = bus.ceiling as unknown as FakeShaper;
    const clipper = bus.softClipper as unknown as FakeShaper;
    const ceilingAssigns = ceiling.curveAssigns;
    const clipperAssigns = clipper.curveAssigns;

    getMasterBus(ctx);
    getMasterBus(ctx);

    expect(ceiling.curveAssigns).toBe(ceilingAssigns);
    expect(clipper.curveAssigns).toBe(clipperAssigns);
  });

  it('ramps track gain back from silence instead of snapping', () => {
    const gain = {
      value: TRACK_VOICE_SILENCE_GAIN,
      cancelScheduledValues() {},
      setValueAtTime(v: number) {
        this.value = v;
      },
      linearRampToValueAtTime(v: number) {
        this.value = v;
      }
    };
    const voice = {
      voiceGain: {
        gain,
        context: { currentTime: 0 }
      }
    } as unknown as TrackVoice;

    rampTrackVoiceGain(voice, 0.72);
    expect(gain.value).toBeCloseTo(0.72);
  });

  it('applies extra headroom to bass and sub-bass voices before they hit the worklet', () => {
    expect(voiceHeadroomGainForTrack({ type: 'bass', name: 'Round Bass', instrumentId: 'bass_round' })).toBeLessThan(1);
    expect(voiceVelocityScaleForTrack({ type: 'bass', name: 'Round Bass', instrumentId: 'bass_round' })).toBeLessThan(1);
    expect(voiceHeadroomGainForTrack({ type: 'bass', name: 'Lo-Fi Sub Bass', instrumentId: 'lofiSubBass' })).toBeLessThan(
      voiceHeadroomGainForTrack({ type: 'bass', name: 'Round Bass', instrumentId: 'bass_round' })
    );
    expect(voiceHeadroomGainForTrack({ type: 'instrument', name: 'Layer', instrumentId: 'lofiSubBass' })).toBeLessThan(0.7);
    expect(voiceHeadroomGainForTrack({ type: 'bass', name: 'Warm Tape Bass', instrumentId: 'warmTapeBass' })).toBeLessThan(0.7);
    expect(voiceHeadroomGainForTrack({ type: 'pads', name: 'Tape Pad', instrumentId: 'tapePad' })).toBe(1);
    expect(voiceVelocityScaleForTrack({ type: 'piano', name: 'Felt Piano', instrumentId: 'feltPiano' })).toBe(1);
  });

  it('keeps sub-bass output headroom when mixer sync recomputes linear gain', () => {
    const gain = trackVoiceLinearGainForTrack({
      type: 'bass',
      name: 'Lo-Fi Sub Bass',
      instrumentId: 'lofiSubBass',
      volume: 0
    });
    expect(gain).toBeCloseTo(0.58);
    expect(gain).toBeLessThan(trackVoiceLinearGainForTrack({
      type: 'piano',
      name: 'Felt Piano',
      instrumentId: 'feltPiano',
      volume: 0
    }));
  });
});
