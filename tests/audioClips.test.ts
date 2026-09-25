import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => join(tmpdir(), `melodex-test-${name}`)
  }
}));

import { trackHasExportableMixContent } from '../src/common/playback';
import type { Clip } from '../src/common/types';
import {
  createDefaultTrack,
  createNewProject,
  loadProject,
  saveProject
} from '../src/services/projectService';

/** Minimal valid WAV (44-byte header + tiny silence). */
function minimalWavBytes(): Buffer {
  const dataSize = 8;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(44100, 24);
  buffer.writeUInt32LE(44100 * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

describe('audio clip packaging', () => {
  it('saves and reloads per-clip audioSource paths inside the ZIP', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-audio-clips-'));
    const wavA = join(dir, 'kick.wav');
    const wavB = join(dir, 'snare.wav');
    const wavC = join(dir, 'hat.wav');

    try {
      await writeFile(wavA, minimalWavBytes());
      await writeFile(wavB, minimalWavBytes());
      await writeFile(wavC, minimalWavBytes());

      const base = await createNewProject('Audio Clips Test');
      let track = createDefaultTrack('fx');
      track = { ...track, name: 'One-shots', userCreated: true };

      const makeClip = (startBar: number, source: string, name: string): Clip => ({
        id: randomUUID(),
        trackId: track.id,
        section: 'verse',
        startBar,
        lengthBars: 1,
        pattern: 'audio',
        name,
        notes: [],
        kind: 'audio',
        audioSource: source,
        audioOffsetSec: 0,
        audioDurationSec: 0.1,
        updatedAt: new Date().toISOString()
      });

      const clips = [
        makeClip(1, wavA, 'Kick'),
        makeClip(2, wavB, 'Snare'),
        makeClip(3, wavC, 'Hat')
      ];

      track = {
        ...track,
        clips,
        midiData: {
          ...(track.midiData ?? { clips: [], template: 'lofi' }),
          clips
        }
      };

      const project = { ...base, tracks: [track] };
      const outPath = join(dir, 'clips.musicproj');
      await saveProject(project, outPath, { appendHistorySnapshot: false });

      const loaded = await loadProject(outPath);
      const loadedClips = loaded.tracks[0]?.midiData?.clips ?? loaded.tracks[0]?.clips ?? [];
      expect(loadedClips).toHaveLength(3);

      for (const clip of loadedClips) {
        expect(clip.kind).toBe('audio');
        expect(clip.audioSource).toBeTruthy();
        // After load, audioSource is resolved to an absolute extracted path under audio/
        expect(clip.audioSource).toMatch(/audio[/\\]/);
      }

      expect(loadedClips.map((c) => c.name).sort()).toEqual(['Hat', 'Kick', 'Snare']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('treats a generated audio clip as exportable mix content', async () => {
    const base = await createNewProject('Song');
    let track = createDefaultTrack('fx');
    track = { ...track, name: 'Song', type: 'audio', muted: false };
    const clip: Clip = {
      id: randomUUID(),
      trackId: track.id,
      section: 'verse',
      startBar: 1,
      lengthBars: 64,
      pattern: 'lyria-audio',
      name: 'Song',
      notes: [],
      kind: 'audio',
      audioSource: '/tmp/song.wav',
      audioDurationSec: 183,
      updatedAt: new Date().toISOString()
    };
    track = { ...track, clips: [clip], midiData: { clips: [clip], template: 'lofi' } };
    const project = { ...base, tracks: [track] };

    expect(trackHasExportableMixContent(track, project)).toBe(true);

    const silent = {
      ...clip,
      id: randomUUID(),
      audioSource: undefined,
      kind: 'audio' as const
    };
    const emptyTrack = { ...track, clips: [silent], midiData: { clips: [silent], template: 'lofi' as const } };
    expect(trackHasExportableMixContent(emptyTrack, project)).toBe(false);
  });
});
