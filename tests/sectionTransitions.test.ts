import { describe, expect, it } from 'vitest';

import type { MidiNoteEvent, Track } from '../src/common/types';
import {
  applySectionTransitions,
  generateTransition,
  mergeNotesDedup,
  transitionBarFromOutgoingSection
} from '../src/musicEngine/sectionTransitions';

function mkClip(
  overrides: Partial<{ startBar: number; lengthBars: number; notes: MidiNoteEvent[] }> = {}
): Track['clips'][number] {
  const startBar = overrides.startBar ?? 1;
  const lengthBars = overrides.lengthBars ?? 8;
  return {
    id: 'c1',
    trackId: 't-drums',
    section: 'verse',
    startBar,
    lengthBars,
    pattern: 'test',
    notes: overrides.notes ?? [],
    updatedAt: new Date().toISOString()
  };
}

function drumsTrack(withClip: Track['clips'][number]): Track {
  return {
    id: 't-drums',
    name: 'Drums',
    type: 'drums',
    color: '#000',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips: [withClip],
    midiData: { clips: [withClip] }
  };
}

describe('sectionTransitions', () => {
  it('computes transition bar as last bar of outgoing section', () => {
    expect(transitionBarFromOutgoingSection(1, 6)).toBe(6);
    expect(transitionBarFromOutgoingSection(7, 8)).toBe(14);
  });

  it('mergeNotesDedup does not duplicate same pitch/time', () => {
    const existing: MidiNoteEvent[] = [
      { id: 'a', midi: 38, pitch: 'D2', time: 13.75, duration: 0.07, velocity: 0.7 }
    ];
    const incoming: MidiNoteEvent[] = [
      { id: 'b', midi: 38, pitch: 'D2', time: 13.752, duration: 0.06, velocity: 0.8 },
      { id: 'c', midi: 36, pitch: 'C2', time: 13.75, duration: 0.1, velocity: 0.82 }
    ];
    const merged = mergeNotesDedup(existing, incoming);
    expect(merged.filter((n) => n.midi === 38).length).toBe(1);
    expect(merged.some((n) => n.midi === 36)).toBe(true);
  });

  it('generateTransition is deterministic for chorus path', () => {
    const a = generateTransition({
      fromSection: 'verse',
      toSection: 'chorus',
      bar: 14,
      genToken: 'tok-fixed-test',
      beatsPerBar: 4,
      intensity: 0.85
    });
    const b = generateTransition({
      fromSection: 'verse',
      toSection: 'chorus',
      bar: 14,
      genToken: 'tok-fixed-test',
      beatsPerBar: 4,
      intensity: 0.85
    });
    expect(a.id).toBe(b.id);
    expect(a.type).toBe('drum_fill');
    expect(JSON.stringify(a.notes)).toBe(JSON.stringify(b.notes));
    const baseTime = 13;
    expect(a.notes.length).toBeGreaterThan(0);
    for (const n of a.notes) {
      expect(n.time).toBeGreaterThanOrEqual(baseTime);
      expect(n.time).toBeLessThan(baseTime + 1);
    }
  });

  it('applySectionTransitions injects drum fill into overlapping clip', () => {
    const clip = mkClip({ startBar: 7, lengthBars: 8 });
    const track = drumsTrack(clip);

    const { tracks } = applySectionTransitions(
      [track],
      [
        { id: 'intro-1', section: 'intro', barStart: 1, barLength: 6 },
        { id: 'v1', section: 'verse', barStart: 7, barLength: 8 },
        { section: 'chorus', barStart: 15, barLength: 4 }
      ],
      { genToken: 'inject-test', beatsPerBar: 4, skip: false }
    );

    const verseClip = tracks[0]!.midiData!.clips!.find((c) => c.startBar === 7);
    expect(verseClip?.notes.some((n) => n.time >= 13.5 && n.time < 14)).toBe(true);
  });

  it('bridge fill can land before midpoint of transition bar when anchored at downbeat', () => {
    const baseTime = 5;
    let foundEarly = false;
    for (let i = 0; i < 512; i += 1) {
      const t = generateTransition({
        fromSection: 'intro',
        toSection: 'verse',
        bar: 6,
        genToken: `bridge-scan-${i}`,
        beatsPerBar: 4
      });
      if (t.type !== 'drum_fill') continue;
      const minT = Math.min(...t.notes.map((n) => n.time));
      if (minT >= baseTime && minT < baseTime + 0.51) {
        foundEarly = true;
        break;
      }
    }
    expect(foundEarly).toBe(true);
  });

  it('creates synthetic 1-bar clip when drums have no overlap on transition bar', () => {
    const verseOnly = mkClip({ startBar: 7, lengthBars: 8 });
    const track = drumsTrack(verseOnly);

    const { tracks } = applySectionTransitions(
      [track],
      [
        { id: 'sec-intro', section: 'intro', barStart: 1, barLength: 6 },
        { section: 'verse', barStart: 7, barLength: 8 }
      ],
      { genToken: 'synthetic-bridge-token', beatsPerBar: 4, skip: false }
    );

    const clips = tracks[0]!.midiData!.clips ?? [];
    const bridge = clips.find((c) => c.startBar === 6 && c.lengthBars === 1);
    expect(bridge?.notes?.length ?? 0).toBeGreaterThan(0);
    expect(bridge?.pattern?.startsWith('transition:')).toBe(true);
  });
});
