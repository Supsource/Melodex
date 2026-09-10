import { describe, expect, it } from 'vitest';

import { barsToTicks, ticksToBars } from '../src/common/clips';
import {
  attackReleaseBarsInClipWindow,
  clipHasTimelineNotes,
  clipLocalPlayheadBar,
  isMidiNoteAudibleInClip,
  shouldScheduleClip
} from '../src/common/midiSchedule';
import { normalizeClip } from '../src/common/project';
import type { MidiClip, MidiNoteEvent } from '../src/common/types';

function note(time: number, duration: number): Pick<MidiNoteEvent, 'time' | 'duration'> {
  return { time, duration };
}

function absoluteTickNote(time: number, duration: number): MidiNoteEvent {
  return {
    id: 'n_abs',
    pitch: 60,
    startTick: barsToTicks(time),
    durationTicks: barsToTicks(duration),
    time,
    duration,
    velocity: 96,
    channel: 0
  };
}

describe('midiSchedule clip window', () => {
  const clip = { startBar: 5, lengthBars: 4 } as const;
  /** Global window [4, 8) bars */
  const t0 = 4;

  it('isMidiNoteAudibleInClip matches half-open clip range', () => {
    expect(isMidiNoteAudibleInClip(clip, note(t0 + 0.5, 0.1))).toBe(true);
    expect(isMidiNoteAudibleInClip(clip, note(t0, 0.1))).toBe(true);
    expect(isMidiNoteAudibleInClip(clip, note(t0 + 4 - 0.002, 0.001))).toBe(true);
    /** UpperExclusive: onset must satisfy time < clipEnd - 1e-4 (= 7.9999) */
    expect(isMidiNoteAudibleInClip(clip, note(7.9999, 0.001))).toBe(false);
    expect(isMidiNoteAudibleInClip(clip, note(t0 - 0.1, 0.1))).toBe(false);
  });

  it('attackReleaseBarsInClipWindow rejects out-of-window onsets', () => {
    expect(attackReleaseBarsInClipWindow(clip, note(0.5, 0.25))).toBe(null);
    expect(attackReleaseBarsInClipWindow(clip, note(t0 + 4, 0.25))).toBe(null);
  });

  it('attackReleaseBarsInClipWindow clamps release at clip end', () => {
    const w = attackReleaseBarsInClipWindow(clip, note(t0 + 3.5, 2));
    expect(w).not.toBeNull();
    expect(w!.attackBars).toBe(t0 + 3.5);
    expect(w!.releaseBars).toBe(t0 + 4);
  });

  it('heals generated notes whose ticks were written as absolute timeline bars', () => {
    const raw = absoluteTickNote(t0 + 0.5, 0.25);

    expect(isMidiNoteAudibleInClip(clip, raw)).toBe(true);

    const w = attackReleaseBarsInClipWindow(clip, raw);
    expect(w).not.toBeNull();
    expect(w!.attackBars).toBe(t0 + 0.5);
    expect(w!.releaseBars).toBe(t0 + 0.75);
  });

  it('returns null when note has no audible length after clamp', () => {
    expect(attackReleaseBarsInClipWindow(clip, note(t0 + 3, 0))).toBeNull();
  });

  it('clipHasTimelineNotes is false when empty or notes fall outside the clip window', () => {
    const empty: MidiClip = {
      id: 'a',
      trackId: 't',
      startBar: 5,
      lengthBars: 4,
      length: 4,
      section: 'verse',
      pattern: 'test',
      notes: [],
      updatedAt: ''
    };
    expect(clipHasTimelineNotes(empty)).toBe(false);

    const misplaced: MidiClip = {
      ...empty,
      id: 'b',
      notes: [
        {
          id: 'n1',
          midi: 60,
          pitch: 'C4',
          time: 0.5,
          duration: 0.25,
          velocity: 0.8
        }
      ]
    };
    expect(clipHasTimelineNotes(misplaced)).toBe(false);

    const ok: MidiClip = {
      ...empty,
      id: 'c',
      notes: [{ ...misplaced.notes[0]!, time: t0 + 0.5 }]
    };
    expect(clipHasTimelineNotes(ok)).toBe(true);
  });

  it('normalizes absolute-tick generated notes back to clip-relative ticks', () => {
    const normalized = normalizeClip(
      {
        id: 'clip_abs',
        trackId: 'track',
        startBar: 5,
        lengthBars: 4,
        length: 4,
        section: 'verse',
        pattern: 'test',
        notes: [absoluteTickNote(t0 + 1.25, 0.5)],
        updatedAt: ''
      },
      { id: 'track', type: 'piano' }
    );

    expect(ticksToBars(normalized.notes[0]!.startTick)).toBe(1.25);
    expect(ticksToBars(normalized.notes[0]!.durationTicks)).toBe(0.5);
  });

  it('keeps edited durationTicks when a stale bar duration is still on the note', () => {
    const startBar = 2;
    const normalized = normalizeClip(
      {
        id: 'clip_stale_dur',
        trackId: 'track',
        startBar,
        lengthBars: 4,
        length: 4,
        section: 'verse',
        pattern: 'test',
        notes: [
          {
            id: 'n_edit',
            pitch: 76,
            startTick: 0,
            durationTicks: barsToTicks(0.25),
            time: 1,
            duration: 2,
            velocity: 96,
            channel: 0
          }
        ],
        updatedAt: ''
      },
      { id: 'track', type: 'piano' }
    );
    expect(ticksToBars(normalized.notes[0]!.durationTicks)).toBe(0.25);
    expect(normalized.notes[0]!.duration).toBe(0.25);
  });

  it('shouldScheduleClip skips muted clips', () => {
    expect(shouldScheduleClip({ muted: true })).toBe(false);
    expect(shouldScheduleClip({ muted: false })).toBe(true);
    expect(shouldScheduleClip({})).toBe(true);
  });

  it('clipLocalPlayheadBar maps arrangement playhead into the clip window', () => {
    const clip = { startBar: 5, lengthBars: 4 };
    expect(clipLocalPlayheadBar(clip, 4.5, true, null, 'c1')).toBeCloseTo(0.5, 5);
    expect(clipLocalPlayheadBar(clip, 2, true, null, 'c1')).toBeNull();
    expect(clipLocalPlayheadBar(clip, 4.5, false, null, 'c1')).toBeNull();
    expect(clipLocalPlayheadBar(clip, 0.25, true, 'c1', 'c1')).toBeCloseTo(0.25, 5);
  });

  it('keeps a 3/4 tick onset inside a 2-bar clip when converting with the project meter', () => {
    const clip = { startBar: 1, lengthBars: 2 } as const;
    const startTick = barsToTicks(5 / 3, 480, 3);
    const note: MidiNoteEvent = {
      id: 'n34',
      pitch: 60,
      startTick,
      durationTicks: 120,
      velocity: 96,
      channel: 0
    };
    expect(isMidiNoteAudibleInClip(clip, note, 3)).toBe(true);
    const windowed = attackReleaseBarsInClipWindow(clip, note, 3);
    expect(windowed).not.toBeNull();
    expect(windowed!.attackBars).toBeCloseTo(5 / 3, 8);
  });

  it('excludes a tick past 2 bars of 3/4 that would still look inside in 4/4', () => {
    const clip = { startBar: 1, lengthBars: 2 } as const;
    const note = { startTick: 3000, durationTicks: 120 };
    expect(isMidiNoteAudibleInClip(clip, note, 3)).toBe(false);
    expect(isMidiNoteAudibleInClip(clip, note, 4)).toBe(true);
  });
});
