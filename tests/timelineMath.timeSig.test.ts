import { describe, expect, it } from 'vitest';

import {
  BEATS_PER_BAR,
  projectBeatsPerBar,
  totalTimelineWidth,
  xToBar,
  xToBarPosition
} from '../src/renderer/components/timeline/timelineMath';
import type { MusicProject } from '../src/common/types';

const baseProject = (ts: string): MusicProject =>
  ({
    id: 'p1',
    name: 'T',
    bpm: 120,
    key: 'C',
    timeSignature: ts,
    tracks: [],
    metadata: {},
    durationBars: 16
  }) as MusicProject;

describe('timelineMath time signature', () => {
  it('projectBeatsPerBar parses project', () => {
    expect(projectBeatsPerBar(baseProject('3/4'))).toBe(3);
    expect(projectBeatsPerBar(baseProject('4/4'))).toBe(4);
  });

  it('totalTimelineWidth scales bar width with beats per bar', () => {
    const p3 = baseProject('3/4');
    const p4 = baseProject('4/4');
    const w3 = totalTimelineWidth(p3, 1, 8);
    const w4 = totalTimelineWidth(p4, 1, 8);
    expect(w4 / w3).toBeCloseTo(4 / 3, 5);
  });

  it('xToBar respects beatsPerBar', () => {
    const zoom = 1;
    const xFullBar = 40 * 6; // 6 beats at 3/4 mis-aligned test: one bar = 3 beats * 40px
    const bar = xToBar(xFullBar, zoom, 3);
    expect(bar).toBe(3);
    const xMid = 40 * 5.5;
    const pos = xToBarPosition(xMid, zoom, 3);
    expect(pos).toBeCloseTo(5.5 / 3 + 1, 5);
    expect(xToBar(0, zoom, BEATS_PER_BAR)).toBe(1);
  });
});
