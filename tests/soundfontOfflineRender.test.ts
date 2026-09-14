import { describe, expect, it } from 'vitest';

import { barsToTransportTime, transportTimeToSeconds } from '../src/common/audioRender';
import { barsToTicks } from '../src/common/clips';
import { attackReleaseBarsInClipWindow } from '../src/common/midiSchedule';
import { buildRenderSchedule } from '../src/common/renderSchedule';
import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';
import { assignTrackMidiChannels, GM_DRUM_CHANNEL_ZERO_BASED } from '../src/audio/engine/midiChannels';
import {
  awaitSoundfontProcessorReady,
  eventOffsetInBlock,
  EXPORT_SOUNDFONT_SAMPLE_RATE,
  formatExportErrorDetail,
  isExportSynthFallbackAllowed,
  MIDI_CHANNEL_COUNT,
  renderPendingEvents,
  renderSoundfontChannelBuffers,
  runOfflineProcessLoop,
  soundfontExportError,
  SPESSA_PROCESS_BLOCK_FRAMES,
  type OfflineHostEvent,
  type ProcessSplitHost,
  type SpessaProcessorLike
} from '../src/audio/engine/soundfontOfflineRender';

function recordingHost(midiLog: string[] = []) {
  const processCounts: number[] = [];
  const host: ProcessSplitHost = {
    processSplit(outputs, _fxL, _fxR, startIndex = 0, samples = 0) {
      const count = samples || (outputs[0]?.[0]?.length ?? 0) - startIndex;
      processCounts.push(count);
      for (let channel = 0; channel < outputs.length; channel += 1) {
        const left = outputs[channel]?.[0];
        const right = outputs[channel]?.[1];
        if (!left || !right) continue;
        for (let i = 0; i < count; i += 1) {
          left[startIndex + i] += channel + 1;
          right[startIndex + i] += (channel + 1) * 10;
        }
      }
    }
  };
  return { host, processCounts, midiLog };
}

function stubProcessor(
  overrides: Partial<SpessaProcessorLike> & Pick<SpessaProcessorLike, 'processorInitialized'>
): SpessaProcessorLike {
  return {
    processSplit() {
      /* unused when init fails */
    },
    midiChannels: Array.from({ length: 16 }, () => ({
      setDrums() {
        /* noop */
      }
    })),
    soundBankManager: {
      addSoundBank() {
        /* noop */
      }
    },
    controllerChange() {
      /* noop */
    },
    programChange() {
      /* noop */
    },
    noteOn() {
      /* noop */
    },
    noteOff() {
      /* noop */
    },
    ...overrides
  };
}

describe('transportTimeToSeconds', () => {
  it('inverts barsToTransportTime at 85 BPM 4/4 for 2.5 bars', () => {
    expect(barsToTransportTime(2.5)).toBe('2:2:0');
    const seconds = transportTimeToSeconds('2:2:0', 85);
    expect(seconds).toBeCloseTo((2.5 * 4 * 60) / 85, 10);
    expect(Math.round(seconds * EXPORT_SOUNDFONT_SAMPLE_RATE)).toBe(311294);
  });
});

describe('soundfont offline host loop', () => {
  it('chunks processSplit at <= 128 frames including a remainder block', () => {
    const { host, processCounts } = recordingHost();
    runOfflineProcessLoop(host, [], 200, EXPORT_SOUNDFONT_SAMPLE_RATE);
    expect(processCounts.every((count) => count > 0 && count <= SPESSA_PROCESS_BLOCK_FRAMES)).toBe(true);
    expect(processCounts.reduce((sum, count) => sum + count, 0)).toBe(200);
    expect(processCounts[processCounts.length - 1]).toBe(72);
  });

  it('uses the worklet intra-block rounding formula', () => {
    const sampleRate = EXPORT_SOUNDFONT_SAMPLE_RATE;
    const eventTime = transportTimeToSeconds('2:2:0', 85);
    const absolute = Math.round(eventTime * sampleRate);
    expect(absolute).toBe(311294);
    const blockLength = SPESSA_PROCESS_BLOCK_FRAMES;
    const blockStart = Math.floor(absolute / blockLength) * blockLength;
    expect(blockStart).toBe(2431 * 128);
    const blockStartTime = blockStart / sampleRate;
    const offset = eventOffsetInBlock(eventTime, blockStartTime, sampleRate, blockLength, 0);
    expect(blockStart + offset).toBe(311294);
  });

  it('fires noteOn before noteOff and preserves same-timestamp order', () => {
    const midi: string[] = [];
    const events: OfflineHostEvent[] = [
      { time: 0.002, order: 1, action: () => midi.push('off') },
      { time: 0.001, order: 0, action: () => midi.push('on') },
      { time: 0.003, order: 2, action: () => midi.push('a') },
      { time: 0.003, order: 3, action: () => midi.push('b') }
    ];
    const { host } = recordingHost();
    runOfflineProcessLoop(host, events, 256, EXPORT_SOUNDFONT_SAMPLE_RATE);
    expect(midi).toEqual(['on', 'off', 'a', 'b']);
  });

  it('writes independent stereo accumulators per MIDI channel', () => {
    const { host } = recordingHost();
    const buffers = runOfflineProcessLoop(host, [], 128, EXPORT_SOUNDFONT_SAMPLE_RATE);
    expect(buffers).toHaveLength(MIDI_CHANNEL_COUNT);
    expect(buffers[0]?.[0]?.[0]).toBe(1);
    expect(buffers[0]?.[1]?.[0]).toBe(10);
    expect(buffers[9]?.[0]?.[0]).toBe(10);
    expect(buffers[9]?.[1]?.[0]).toBe(100);
    expect(buffers[15]?.[0]?.[0]).toBe(16);
    expect(buffers[0]?.[0]).not.toBe(buffers[9]?.[0]);
  });

  it('splits a 128-frame block at the event sample like the worklet', () => {
    const processStarts: number[] = [];
    const host: ProcessSplitHost = {
      processSplit(_outputs, _fxL, _fxR, startIndex = 0, samples = 0) {
        processStarts.push(startIndex);
        void samples;
      }
    };
    const sampleRate = 128;
    const eventTime = 40 / sampleRate;
    const events: OfflineHostEvent[] = [{ time: eventTime, order: 0, action: () => undefined }];
    const scratch = Array.from({ length: 16 }, () => [new Float32Array(128), new Float32Array(128)]);
    const fxL = new Float32Array(128);
    const fxR = new Float32Array(128);
    renderPendingEvents(host, [...events], 0, scratch, fxL, fxR, sampleRate);
    expect(processStarts[0]).toBe(0);
    expect(eventOffsetInBlock(eventTime, 0, sampleRate, 128, 0)).toBe(40);
  });
});

describe('SoundFont export fail-loud policy', () => {
  it('does not allow production oscillator fallback by default', () => {
    expect(isExportSynthFallbackAllowed()).toBe(false);
  });

  it('keeps a non-empty export suffix when DOMException.message is blank', () => {
    const blank = new DOMException('', 'InvalidStateError');
    const detail = formatExportErrorDetail(blank);
    expect(detail.length).toBeGreaterThan(0);
    expect(soundfontExportError(detail).message).toMatch(
      /^Export cannot reproduce playback instruments: .+/
    );
    expect(soundfontExportError(detail).message).not.toBe(
      'Export cannot reproduce playback instruments: '
    );
  });


  it('wraps initialization failure in an export reproduce error', async () => {
    await expect(
      awaitSoundfontProcessorReady({
        processorInitialized: Promise.reject(new Error('wasm boom'))
      })
    ).rejects.toThrow(/Export cannot reproduce playback instruments: SoundFont processor failed to initialize/);
  });

  it('throws when the processor fails to initialize', async () => {
    await expect(
      renderSoundfontChannelBuffers({
        totalFrames: 128,
        channels: [],
        notes: [],
        skipBankLoad: true,
        createProcessor: () =>
          stubProcessor({
            processorInitialized: Promise.reject(new Error('init failed'))
          })
      })
    ).rejects.toThrow(/Export cannot reproduce playback instruments/);
  });

  it('throws when the required bank cannot load', async () => {
    await expect(
      renderSoundfontChannelBuffers({
        totalFrames: 128,
        channels: [],
        notes: [],
        createProcessor: () => stubProcessor({ processorInitialized: Promise.resolve(true) }),
        loadBankBytes: async () => null
      })
    ).rejects.toThrow(/Required sound bank/);
  });

  it('formats soundfontExportError consistently', () => {
    expect(soundfontExportError('detail').message).toBe(
      'Export cannot reproduce playback instruments: detail'
    );
  });
});

describe('drum channel mapping', () => {
  it('maps drum tracks to zero-based channel 9', () => {
    const channels = assignTrackMidiChannels([
      { id: 'piano', type: 'piano', instrumentId: 'gm_acoustic_grand_piano' },
      { id: 'drums', type: 'drums', instrumentId: 'drum_kit' },
      { id: 'vinyl', type: 'drums', instrumentId: 'vinylKit' },
      { id: 'bass', type: 'bass', instrumentId: 'gm_acoustic_bass' }
    ]);
    expect(GM_DRUM_CHANNEL_ZERO_BASED).toBe(9);
    expect(channels.get('drums')).toBe(9);
    expect(channels.get('vinyl')).toBe(9);
    expect(channels.get('piano')).toBe(0);
    expect(channels.get('bass')).toBe(1);
  });
});

describe('clip-window release reaches the host via transportRelease', () => {
  it('clamps release at clip end and converts with the live Transport adapter', () => {
    const now = new Date().toISOString();
    const long = {
      id: 'long',
      pitch: 60,
      startTick: barsToTicks(3.5),
      durationTicks: barsToTicks(2),
      velocity: 96,
      channel: 0
    };
    const clip = {
      id: 'c1',
      trackId: 't1',
      startBar: 1,
      lengthBars: 4,
      length: 4,
      section: 'verse' as const,
      pattern: 'x',
      updatedAt: now,
      notes: [long]
    };
    const windowed = attackReleaseBarsInClipWindow(clip, long);
    expect(windowed?.releaseBars).toBe(4);
    const project: MusicProject = {
      version: PROJECT_VERSION,
      id: 'p',
      name: 'clip',
      createdAt: now,
      updatedAt: now,
      bpm: 85,
      key: 'C Major',
      timeSignature: '4/4',
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: [
        {
          id: 't1',
          name: 't1',
          type: 'piano',
          color: '#fff',
          volume: 0,
          pan: 0,
          muted: false,
          solo: false,
          midiData: { clips: [clip] }
        } as Track
      ],
      metadata: {}
    };
    const scheduled = buildRenderSchedule(project).notes[0];
    expect(scheduled?.releaseBars).toBe(4);
    expect(scheduled?.transportRelease).toBe(barsToTransportTime(4));
    expect(transportTimeToSeconds(scheduled!.transportRelease, 85)).toBeCloseTo((4 * 4 * 60) / 85, 10);
  });
});
