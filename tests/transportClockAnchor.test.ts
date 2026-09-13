import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { armMidiTimeline } from '../src/renderer/audio/soundfontMidiTimeline.js';
import {
  barsFromTransportSeconds,
  captureLiveSeekAnchor,
  captureTransportClockAnchor,
  transportSecondsFromAnchor,
} from '../src/renderer/services/transportClockAnchor';

const engineSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/renderer/services/audioEngine.ts'),
  'utf8',
);

describe('transportClockAnchor', () => {
  it('uses the same stored pair for SoundFont arming and playhead seconds', () => {
    const anchor = captureTransportClockAnchor(10, 100);
    expect(anchor).toEqual({ transportSeconds: 10, audioTime: 100 });
    expect(anchor.audioTime).toBe(100);

    const delayed = armMidiTimeline(
      [{ t: 12, on: 1, ch: 0, midi: 60, vel: 100 }],
      anchor.transportSeconds,
      anchor.audioTime,
    ).delayed;
    expect(delayed).toHaveLength(1);
    expect(delayed[0]?.time).toBe(102);

    const playheadSeconds = transportSecondsFromAnchor(anchor, 101);
    expect(playheadSeconds).toBe(11);
    expect(barsFromTransportSeconds(playheadSeconds, 60, 4)).toBe(11 / 4);
  });

  it('stores the caller-supplied AudioContext currentTime, not Tone.now()', () => {
    const simulatedCurrentTime = 44.25;
    const anchor = captureTransportClockAnchor(3, simulatedCurrentTime);
    expect(anchor.audioTime).toBe(simulatedCurrentTime);
    expect(engineSource.includes('audioTime ?? this.transport.now()')).toBe(false);
    expect(engineSource).toMatch(/getNativeAudioContext\(\)\.currentTime/);
  });

  it('replaces pending delayed notes on a second arm instead of stacking them', () => {
    const events = [{ t: 12, on: 1, ch: 0, midi: 60, vel: 100 }];
    const pending: Array<{ time: number; midi: number }> = [];

    const armReplace = (transportSeconds: number, audioTime: number) => {
      pending.length = 0;
      const { delayed } = armMidiTimeline(events, transportSeconds, audioTime);
      for (const event of delayed) {
        pending.push({ time: event.time, midi: event.midi });
      }
    };

    armReplace(10, 100);
    armReplace(11, 200);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toEqual({ time: 201, midi: 60 });
  });

  it('jumps playhead and SoundFont to the clicked seconds immediately', () => {
    const clickedSeconds = 8;
    const audioTime = 40;
    const anchor = captureLiveSeekAnchor(clickedSeconds, audioTime);
    expect(transportSecondsFromAnchor(anchor, audioTime)).toBe(8);
    expect(transportSecondsFromAnchor(anchor, audioTime + 1)).toBe(9);

    const { delayed } = armMidiTimeline(
      [{ t: 8, on: 1, ch: 0, midi: 60, vel: 100 }],
      anchor.transportSeconds,
      anchor.audioTime,
    );
    expect(delayed).toHaveLength(1);
    expect(delayed[0]?.time).toBe(40);
  });

  it('seek-while-playing uses the click seconds, not Tone.Transport.seconds', () => {
    const seekStart = engineSource.indexOf('seek(bar: number): void {');
    const seekEnd = engineSource.indexOf('\n  async rescheduleNotesKeepVoices');
    expect(seekStart).toBeGreaterThan(-1);
    expect(seekEnd).toBeGreaterThan(seekStart);
    const seek = engineSource.slice(seekStart, seekEnd);
    expect(seek).toContain('captureLiveSeekAnchor(seconds, audioTime)');
    expect(seek).toContain('this.transport.pause(audioTime)');
    expect(seek).toContain('this.transport.start(audioTime)');
    expect(seek).not.toMatch(/captureAndSyncTransportClock\(\)/);
    expect(seek).not.toMatch(/this\.transport\.seconds(?!\s*=)/);
  });

  it('does not re-arm MIDI inside setBPM', () => {
    const setBpm = engineSource.match(/setBPM\(bpm: number\): void \{[\s\S]*?\n  \}/);
    expect(setBpm?.[0]).toBeTruthy();
    expect(setBpm?.[0]).toContain('rampTo');
    expect(setBpm?.[0]).not.toMatch(/captureAndSyncTransportClock|syncTransportClock|syncSoundfontTransportClock/);
  });
});
