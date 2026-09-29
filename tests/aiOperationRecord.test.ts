import { describe, expect, it } from 'vitest';

import type { MidiNoteEvent, MusicAction, MusicProject, Track } from '../src/common/types';
import { PROJECT_VERSION } from '../src/common/types';
import {
  computeAiOperationRecord,
  formatRecentOperationForPrompt,
  type LastAiOperation
} from '../src/services/aiOperationRecord';

function note(id: string, pitch: number, startTick: number, velocity = 90): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks: 480, velocity, channel: 0 };
}

function track(
  id: string,
  name: string,
  type: Track['type'],
  clips: Array<{ id: string; sectionId: string; section: 'intro' | 'verse' | 'chorus'; startBar: number; length: number; notes: MidiNoteEvent[] }>
): Track {
  return {
    id,
    name,
    type,
    color: '#888',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: clips.map((clip) => ({
        id: clip.id,
        trackId: id,
        sectionId: clip.sectionId,
        section: clip.section,
        startBar: clip.startBar,
        lengthBars: clip.length,
        length: clip.length,
        pattern: `${id}-${clip.section}`,
        notes: clip.notes,
        updatedAt: '2020-01-01T00:00:00.000Z'
      }))
    }
  };
}

function baseProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj',
    name: 'Fixture',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 92,
    key: 'F# Minor',
    timeSignature: '4/4',
    durationBars: 32,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'sec-verse-1', type: 'verse', startBar: 5, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 13, length: 8 },
      { id: 'sec-verse-2', type: 'verse', startBar: 21, length: 8 }
    ],
    tracks: [
      track('tr-drums', 'Drums', 'drums', [
        { id: 'clip-drums-chorus', sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 8, notes: [note('d1', 36, 0)] }
      ])
    ],
    metadata: {}
  };
}

describe('computeAiOperationRecord', () => {
  it('captures the added bass track ids, sections, and clips', () => {
    const before = baseProject();
    const after = baseProject();
    after.tracks.push(
      track('tr-bass', 'Bass', 'bass', [
        { id: 'clip-bass-verse-1', sectionId: 'sec-verse-1', section: 'verse', startBar: 5, length: 8, notes: [note('b1', 36, 0)] },
        { id: 'clip-bass-chorus', sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 8, notes: [note('b2', 36, 0)] }
      ])
    );

    const record = computeAiOperationRecord({
      before,
      after,
      prompt: 'Add a bassline.',
      actionTypes: ['add_instrument']
    });

    expect(record.prompt).toBe('Add a bassline.');
    expect(record.actionTypes).toEqual(['add_instrument']);
    expect(record.affectedTrackIds).toEqual(['tr-bass']);
    expect(record.affectedTrackNames).toEqual(['Bass']);
    expect(record.affectedSectionIds.sort()).toEqual(['sec-chorus', 'sec-verse-1']);
    expect(record.affectedClipIds.sort()).toEqual(['clip-bass-chorus', 'clip-bass-verse-1']);
    expect(record.summary.some((line) => line.toLowerCase().includes('bass'))).toBe(true);
  });

  it('detects note-level modifications on an existing track without marking untouched tracks', () => {
    const before = baseProject();
    before.tracks.push(
      track('tr-bass', 'Bass', 'bass', [
        { id: 'clip-bass', sectionId: 'sec-verse-2', section: 'verse', startBar: 21, length: 8, notes: [note('b1', 36, 0)] }
      ])
    );
    const after = baseProject();
    after.tracks.push(
      track('tr-bass', 'Bass', 'bass', [
        { id: 'clip-bass', sectionId: 'sec-verse-2', section: 'verse', startBar: 21, length: 8, notes: [note('b1', 38, 0), note('b2', 41, 480)] }
      ])
    );

    const record = computeAiOperationRecord({
      before,
      after,
      prompt: 'Make it less repetitive.',
      actionTypes: ['modify_section']
    });

    expect(record.affectedTrackIds).toEqual(['tr-bass']);
    expect(record.affectedSectionIds).toEqual(['sec-verse-2']);
    expect(record.affectedClipIds).toEqual(['clip-bass']);
    // Drums (unchanged) must not appear.
    expect(record.affectedTrackNames).not.toContain('Drums');
  });

  it('produces an empty affected set when nothing musical changed', () => {
    const before = baseProject();
    const after = baseProject();
    const record = computeAiOperationRecord({ before, after, prompt: 'Noop.' });
    expect(record.affectedTrackIds).toEqual([]);
    expect(record.affectedSectionIds).toEqual([]);
    expect(record.affectedClipIds).toEqual([]);
  });
});

describe('formatRecentOperationForPrompt', () => {
  it('returns null when there is no record', () => {
    expect(formatRecentOperationForPrompt(null)).toBeNull();
  });

  it('lists the affected tracks/sections/clip ids so the LLM can reason about references', () => {
    const record: LastAiOperation = {
      id: 'ai-op-1',
      prompt: 'Add a bassline.',
      summary: ['Added 1 track(s): Bass.'],
      affectedTrackIds: ['tr-bass'],
      affectedTrackNames: ['Bass'],
      affectedSectionIds: ['sec-verse-1', 'sec-chorus'],
      affectedSectionTypes: ['verse', 'chorus'],
      affectedClipIds: ['clip-bass-verse-1', 'clip-bass-chorus'],
      actionTypes: ['add_instrument'],
      createdAt: '2020-01-01T00:00:00.000Z'
    };
    const text = formatRecentOperationForPrompt(record) ?? '';
    expect(text).toContain('RECENT AI OPERATION');
    expect(text).toContain('Add a bassline.');
    expect(text).toContain('Bass [tr-bass]');
    expect(text).toContain('verse [sec-verse-1]');
    expect(text).toContain('clip-bass-verse-1');
    expect(text).toContain('add_instrument');
    expect(text.toLowerCase()).toContain('do not repeat it');
  });
});

