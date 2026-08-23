import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Midi } from '@tonejs/midi';
import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';
import { exportProjectMidi } from '../src/services/midiExportService';

function makeProject(tracks: Track[]): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: 'proj-midi-export',
    name: 'MIDI Export Test',
    createdAt: now,
    updatedAt: now,
    bpm: 120,
    key: 'C minor',
    timeSignature: '4/4',
    arrangement: [{ id: 'sec-1', type: 'verse', startBar: 1, length: 4 }],
    tracks,
    metadata: {}
  };
}

describe('exportProjectMidi', () => {
  it('writes per-track and combined .mid files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-midi-export-'));
    try {
      const track: Track = {
        id: 'track-1',
        name: 'Bass',
        type: 'bass',
        clips: [
          {
            id: 'clip-1',
            trackId: 'track-1',
            section: 'verse',
            startBar: 1,
            lengthBars: 2,
            pattern: 'bass',
            notes: [
              {
                id: 'n1',
                pitch: 36,
                startTick: 0,
                durationTicks: 480,
                velocity: 100,
                channel: 0
              },
              {
                id: 'n2',
                pitch: 43,
                startTick: 480,
                durationTicks: 480,
                velocity: 90,
                channel: 0
              }
            ],
            updatedAt: new Date().toISOString()
          }
        ],
        color: '#58d5ff',
        volume: -4,
        pan: 0,
        muted: false,
        solo: false,
        gmProgram: 33
      };

      const result = await exportProjectMidi(makeProject([track]), dir);
      expect(result.files.length).toBe(2);

      for (const file of result.files) {
        const bytes = await readFile(file);
        const midi = new Midi(bytes);
        expect(midi.tracks.length).toBeGreaterThanOrEqual(1);
        const notes = midi.tracks.flatMap((t) => t.notes);
        expect(notes.length).toBeGreaterThanOrEqual(2);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
