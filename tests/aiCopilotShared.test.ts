import { describe, expect, it } from 'vitest';

import { buildProjectSnapshot, COPILOT_TOOL_SYSTEM_PROMPT, DAW_TOOLS, inferScaleFromKey } from '@common/aiCopilotShared';
import type { Clip, MusicProject, Section, Track } from '@common/types';
import { PROJECT_VERSION } from '@common/types';

function minimalProject(overrides: Partial<MusicProject> = {}): MusicProject {
  const arrangement: Section[] = [
    { id: 's1', type: 'intro', startBar: 1, length: 4 },
    { id: 's2', type: 'verse', startBar: 5, length: 8 }
  ];
  return {
    version: PROJECT_VERSION,
    id: 'p1',
    name: 'Test',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    bpm: 90,
    key: 'F minor',
    timeSignature: '4/4',
    arrangement,
    tracks: [],
    metadata: {},
    durationBars: 16,
    ...overrides
  };
}

describe('inferScaleFromKey', () => {
  it('detects minor and major', () => {
    expect(inferScaleFromKey('F minor')).toBe('minor');
    expect(inferScaleFromKey('C Major')).toBe('major');
  });
});

describe('buildProjectSnapshot', () => {
  it('includes BPM, key, inferred scale, bar span, and track summary', () => {
    const clip: Clip = {
      id: 'c1',
      trackId: 't1',
      section: 'verse',
      startBar: 1,
      lengthBars: 4,
      pattern: 'beat',
      notes: [],
      updatedAt: new Date().toISOString()
    };

    const track: Track = {
      id: 't1',
      name: 'Drums',
      type: 'drums',
      clips: [],
      color: '#333',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [clip] }
    };

    const snap = buildProjectSnapshot(
      minimalProject({
        tracks: [track],
        metadata: { scale: 'minor', playheadBar: 2.25 }
      })
    );

    expect(snap).toContain('Test');
    expect(snap).toContain('BPM: 90');
    expect(snap).toContain('F minor');
    expect(snap).toContain('minor');
    expect(snap).toContain('Total bars: 16');
    expect(snap).toContain('Playhead: bar 2.25');
    expect(snap).toContain('[t1]');
    expect(snap).toContain('Drums');
    expect(snap).toContain('1 clips');
    expect(snap).toContain('instrument: default');
  });

  it('marks selected clip ids from extra.selectedClipIds', () => {
    const snap = buildProjectSnapshot(minimalProject(), { selectedClipIds: new Set(['clip-a']) });
    expect(snap).toContain('Selected clips: clip-a');
  });
});

describe('DAW_TOOLS', () => {
  it('includes replaceClipNotes with clipId and trackId', () => {
    expect(DAW_TOOLS.some((tool) => tool.name === 'replaceClipNotes')).toBe(true);
    expect(COPILOT_TOOL_SYSTEM_PROMPT).toContain('clipId and trackId');
    expect(COPILOT_TOOL_SYSTEM_PROMPT).toContain('Never resolve attached project clips by display name');
    expect(COPILOT_TOOL_SYSTEM_PROMPT).toContain('searchLibraryMidi');
  });
});
