/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import type { Track } from '../src/common/types';

const { toggleTrackMute, toggleTrackSolo, updateTrack } = vi.hoisted(() => ({
  toggleTrackMute: vi.fn(),
  toggleTrackSolo: vi.fn(),
  updateTrack: vi.fn()
}));

vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: (selector: (s: unknown) => unknown) =>
    selector({
      toggleTrackMute,
      toggleTrackSolo,
      updateTrack
    })
}));

import {
  barDurationSecondsAtBpm,
  clampPlaybackLoopRegion,
  clipLeftPx,
  clipWidthPx,
  nearestZoomPreset,
  playheadBarsFromSeconds,
  playheadXPx,
  TIMELINE_ZOOM_LEVELS,
  visibleBarRange
} from '../src/renderer/components/timeline/timelineMath';
import { TrackHeadersLayer } from '../src/renderer/components/timeline/TrackHeadersLayer';
import { visibleTrackClips } from '../src/renderer/components/timeline/visibleTrackClips';
import { shouldHandleArrangementClipShortcuts } from '../src/renderer/lib/arrangementShortcuts';

const baseTrack = (overrides: Partial<Track> = {}): Track => ({
  id: 't1',
  name: 'Keys',
  type: 'piano',
  clips: [],
  color: '#7C3AED',
  volume: -6,
  pan: 0,
  muted: false,
  solo: false,
  ...overrides
});

describe('timeline pixel & beat math', () => {
  it('maps clip bar range to pixels at different zoom and meter', () => {
    const z = 2;
    expect(clipLeftPx(1, z, 4)).toBe(0);
    expect(clipLeftPx(3, z, 4)).toBe(2 * 4 * 40 * z);
    expect(clipWidthPx(2, z, 4)).toBe(2 * 4 * 40 * z);

    expect(clipLeftPx(2, z, 3)).toBe(1 * 3 * 40 * z);
    expect(clipWidthPx(1, z, 3)).toBe(1 * 3 * 40 * z);
  });

  it('positions playhead from 0-based bar offset consistently with clips', () => {
    const z = 1.5;
    const bpb = 4;
    expect(playheadXPx(0, z, bpb)).toBe(0);
    expect(playheadXPx(2, z, bpb)).toBe(2 * bpb * 40 * z);
  });

  it('derives playhead bars from audio seconds and BPM', () => {
    const sec = barDurationSecondsAtBpm(120) * 3.5;
    expect(playheadBarsFromSeconds(sec, 120)).toBeCloseTo(3.5, 5);

    const sec2 = barDurationSecondsAtBpm(140) * 2;
    expect(playheadBarsFromSeconds(sec2, 140)).toBeCloseTo(2, 5);
  });

  it('does not cull the arrangement before the scroller reports a width', () => {
    expect(visibleBarRange(0, 0, 64, 1.5, 4)).toEqual({ startBar: 1, endBar: 64 });
    const measured = visibleBarRange(0, 800, 64, 1.5, 4);
    expect(measured.startBar).toBe(1);
    expect(measured.endBar).toBeGreaterThan(4);
    expect(measured.endBar).toBeLessThanOrEqual(64);
  });

  it('steps zoom between structure and 1/32 presets', () => {
    expect(TIMELINE_ZOOM_LEVELS.length).toBe(8);
    expect(nearestZoomPreset(TIMELINE_ZOOM_LEVELS[0]!, -1)).toBe(TIMELINE_ZOOM_LEVELS[0]);
    expect(nearestZoomPreset(TIMELINE_ZOOM_LEVELS[0]!, 1)).toBe(TIMELINE_ZOOM_LEVELS[1]);
    expect(nearestZoomPreset(TIMELINE_ZOOM_LEVELS[TIMELINE_ZOOM_LEVELS.length - 1]!, 1)).toBe(
      TIMELINE_ZOOM_LEVELS[TIMELINE_ZOOM_LEVELS.length - 1]
    );
  });
});

describe('clampPlaybackLoopRegion', () => {
  it('keeps half-open [start,end) inside project length', () => {
    expect(clampPlaybackLoopRegion(1, 5, 32)).toEqual({ startBar: 1, endBar: 5 });
    expect(clampPlaybackLoopRegion(0, 50, 8)).toEqual({ startBar: 1, endBar: 9 });
    expect(clampPlaybackLoopRegion(5, 5, 20)).toEqual({ startBar: 5, endBar: 6 });
  });
});

describe('TrackHeadersLayer mute/solo', () => {
  beforeEach(() => {
    toggleTrackMute.mockClear();
    toggleTrackSolo.mockClear();
    updateTrack.mockClear();
  });

  it('toggles mute and solo with track id', () => {
    const track = baseTrack({ id: 'tid-mute' });
    render(
      <TrackHeadersLayer
        tracks={[track]}
        startIndex={0}
        scrollY={0}
        selectedTrackId={null}
        onSelectTrack={() => {}}
      />
    );

    fireEvent.click(screen.getByTitle('Mute'));
    expect(toggleTrackMute).toHaveBeenCalledWith('tid-mute');

    fireEvent.click(screen.getByTitle('Solo'));
    expect(toggleTrackSolo).toHaveBeenCalledWith('tid-mute');
  });

  it('maps volume fader 0–100% to dB via updateTrack', () => {
    const track = baseTrack({ id: 'tid-vol' });
    updateTrack.mockImplementation((_id, fn) => {
      Promise.resolve(fn(track));
      return Promise.resolve();
    });

    render(
      <TrackHeadersLayer
        tracks={[track]}
        startIndex={0}
        scrollY={0}
        selectedTrackId={null}
        onSelectTrack={() => {}}
      />
    );

    const slider = screen.getByTitle('Track volume 0–100%');
    fireEvent.change(slider, { target: { value: '100' } });

    expect(updateTrack).toHaveBeenCalled();
    const updater = updateTrack.mock.calls[0]![1] as (t: Track) => Track;
    expect(updater(track).volume).toBeCloseTo(0, 5);

    fireEvent.change(slider, { target: { value: '0' } });
    const updater2 = updateTrack.mock.calls[1]![1] as (t: Track) => Track;
    expect(updater2(track).volume).toBe(-48);
  });
});

describe('visibleTrackClips', () => {
  it('hides empty MIDI and silence placeholder clips', () => {
    const emptyClip = {
      id: 'empty',
      trackId: 't1',
      startBar: 1,
      lengthBars: 4,
      length: 4,
      section: 'intro' as const,
      pattern: 'keys',
      notes: [],
      updatedAt: ''
    };
    const silenceClip = {
      ...emptyClip,
      id: 'sil',
      name: 'dustyDrums silence',
      pattern: 'dustyDrums silence',
      startBar: 5
    };
    const sounding = {
      ...emptyClip,
      id: 'hit',
      startBar: 9,
      notes: [
        {
          id: 'n1',
          pitch: 60,
          startTick: 0,
          durationTicks: 240,
          velocity: 90,
          channel: 0
        }
      ]
    };
    const track = baseTrack({
      midiData: { clips: [emptyClip, silenceClip, sounding] }
    });
    const clips = visibleTrackClips(null, track);
    expect(clips.map((c) => c.id)).toEqual(['hit']);
  });
});

describe('shouldHandleArrangementClipShortcuts', () => {
  it('allows clip shortcuts when focus is not in the editor dock', () => {
    const event = { target: document.body } as unknown as KeyboardEvent;
    expect(shouldHandleArrangementClipShortcuts(event)).toBe(true);
  });

  it('blocks clip shortcuts when the event target is inside the editor dock', () => {
    const dock = document.createElement('div');
    dock.setAttribute('data-editor-dock', 'true');
    const inner = document.createElement('button');
    dock.appendChild(inner);
    document.body.appendChild(dock);
    const event = { target: inner } as unknown as KeyboardEvent;
    expect(shouldHandleArrangementClipShortcuts(event)).toBe(false);
    dock.remove();
  });
});
