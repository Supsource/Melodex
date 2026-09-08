import { describe, expect, it } from 'vitest';

import { midiFileToNoteEvents } from '../src/common/midiFileToNoteEvents';
import { noteEventsToMidiBytes } from '../src/common/midiFileToNoteEvents';
import { generateMidiCoreDrafts } from '../scripts/lib/buildMidiCorePack';

describe('midi-core pack generator', () => {
  it('creates a fixture-sized unique, parseable set', () => {
    const drafts = generateMidiCoreDrafts(12, true);
    expect(drafts.length).toBe(12);
    const ids = new Set(drafts.map((draft) => draft.meta.id));
    expect(ids.size).toBe(12);
    for (const draft of drafts) {
      const parsed = midiFileToNoteEvents(noteEventsToMidiBytes(draft.notes, draft.meta.bpm, draft.meta.name));
      expect(parsed.length).toBeGreaterThan(0);
    }
  });

  it('builds a quality-gated v3 catalog with no filler', () => {
    const drafts = generateMidiCoreDrafts(1600);
    expect(drafts.length).toBeGreaterThanOrEqual(1520);
    expect(drafts.every((draft) => !draft.meta.id.startsWith('fill-'))).toBe(true);
    expect(drafts.every((draft) => draft.meta.sourceFamily)).toBe(true);
  });
});
