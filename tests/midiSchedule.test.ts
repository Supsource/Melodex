import { describe, expect, it } from 'vitest';

import {
  attackReleaseBarsInClipWindow,
  clipHasTimelineNotes,
  isMidiNoteAudibleInClip
} from '../src/common/midiSchedule';
import type { MidiClip, MidiNoteEvent } from '../src/common/types';

function note(time: number, duration: number): Pick<MidiNoteEvent, 'time' | 'duration'> {
  return { time, duration };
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
});
