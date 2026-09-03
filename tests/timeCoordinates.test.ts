import { describe, expect, it } from 'vitest';

import { formatBbt, formatClockSeconds, musicalBarsToSeconds } from '../src/common/timeCoordinates';

describe('formatBbt', () => {
  it('shows 1-based bar.beat and MIDI ticks per beat', () => {
    expect(formatBbt(0, 4)).toBe('001.1.001');
    expect(formatBbt(1, 4)).toBe('002.1.001');
    expect(formatBbt(0.25, 4)).toBe('001.2.001');
    expect(formatBbt(0.25 + 240 / (4 * 480), 4)).toBe('001.2.241');
  });

  it('advances ticks within a beat instead of 16th steps', () => {
    const a = formatBbt(0.01, 4);
    const b = formatBbt(0.02, 4);
    expect(a.startsWith('001.1.')).toBe(true);
    expect(b.startsWith('001.1.')).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe('song clock', () => {
  it('formats minutes, seconds, and tenths', () => {
    expect(formatClockSeconds(0)).toBe('0:00.0');
    expect(formatClockSeconds(8.41)).toBe('0:08.4');
    expect(formatClockSeconds(75)).toBe('1:15.0');
  });

  it('converts bars at 85 BPM 4/4', () => {
    expect(musicalBarsToSeconds(1, 85, 4)).toBeCloseTo((4 * 60) / 85, 5);
  });
});
