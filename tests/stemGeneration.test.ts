import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp', isPackaged: false }
}));

const { generateLyria, separateGeneratedSong } = vi.hoisted(() => ({
  generateLyria: vi.fn(),
  separateGeneratedSong: vi.fn()
}));

vi.mock('../src/main/services/controlPlaneClient', () => ({
  generateLyriaInstrumentAudio: (...args: unknown[]) => generateLyria(...args)
}));

vi.mock('../src/main/services/separateGeneratedSong', () => ({
  separateGeneratedSong: (...args: unknown[]) => separateGeneratedSong(...args)
}));

vi.mock('music-metadata', () => ({
  parseFile: async () => ({ format: { duration: 150, sampleRate: 44100 } })
}));

vi.mock('../src/main/services/audioFiles', () => ({
  extensionForMime: () => '.mp3',
  projectAudioDir: async () => '/tmp/melodex-test',
  uniquePath: (_dir: string, name: string) => `/tmp/melodex-test/${name}`,
  writeWavCopy: async () => undefined,
  writeTranscriptionSlice: async () => undefined
}));

vi.mock('node:fs/promises', () => ({
  mkdir: async () => undefined,
  writeFile: async () => undefined,
  unlink: async () => undefined,
  readFile: async () => Buffer.alloc(0)
}));

import { insertGeneratedStemTracks } from '../src/common/generateInstrument';
import { PROJECT_VERSION, type GeneratedStemSet, type MusicProject } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { InstrumentGenerationService } from '../src/main/services/instrumentGenerationService';
import type { AudioToMidiProvider } from '../src/main/services/audioToMidiProvider';

const DURATION = 152.4;

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-empty',
    name: 'Untitled',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 16,
    tracks: [],
    arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
    metadata: { style: 'pop' }
  };
}

function stems(duration = DURATION): GeneratedStemSet {
  const file = (name: string) => ({ filePath: `/tmp/melodex-test/${name}.wav`, durationSec: duration });
  return {
    drums: file('drums'),
    bass: file('bass'),
    piano: file('piano'),
    guitar: file('guitar'),
    other: file('other'),
    vocals: file('vocals')
  };
}

describe('stem generation', () => {
  it('inserts six aligned audio tracks and keeps the mix only in metadata', () => {
    const source = emptyProject();
    const inserted = insertGeneratedStemTracks(source, {
      prompt: 'a short song',
      bars: 54,
      bpm: 85,
      key: 'A Minor',
      startBar: 1,
      applyProjectBpmKey: false,
      generationGroupId: 'stem-1',
      sourceWavPath: '/tmp/melodex-test/lyria-mix.wav',
      stems: stems()
    });
    expect(inserted.committed).toBe(true);
    expect(inserted.trackIds).toHaveLength(6);
    expect(inserted.project.tracks.map((track) => track.name)).toEqual([
      'Drums',
      'Bass',
      'Piano',
      'Guitar',
      'Other',
      'Vocals'
    ]);
    expect(inserted.project.tracks.map((track) => track.type)).toEqual([
      'drums',
      'bass',
      'piano',
      'guitar',
      'other',
      'vocals'
    ]);
    for (const track of inserted.project.tracks) {
      const clip = getTrackClips(track)[0];
      expect(clip?.kind).toBe('audio');
      expect(clip?.startBar).toBe(1);
      expect(clip?.audioOffsetSec).toBe(0);
      expect(clip?.audioDurationSec).toBe(DURATION);
      expect(clip?.notes).toEqual([]);
      expect(clip?.generationRole).toBe('lyria_stem');
    }
    expect(inserted.project.tracks.some((track) => track.name === 'Song')).toBe(false);
    const meta = inserted.project.metadata.instrumentGenerations as Array<{ audioAssetPath?: string }>;
    expect(meta[0]?.audioAssetPath).toBe('/tmp/melodex-test/lyria-mix.wav');
    expect(source.tracks).toHaveLength(0);
  });

  it('does not commit when any stem is missing', () => {
    const source = emptyProject();
    const broken = stems();
    broken.guitar = { filePath: '', durationSec: DURATION };
    const inserted = insertGeneratedStemTracks(source, {
      prompt: 'a short song',
      bars: 54,
      bpm: 85,
      key: 'A Minor',
      startBar: 1,
      applyProjectBpmKey: false,
      generationGroupId: 'stem-2',
      sourceWavPath: '/tmp/melodex-test/lyria-mix.wav',
      stems: broken
    });
    expect(inserted.committed).toBe(false);
    expect(inserted.project).toBe(source);
    expect(inserted.trackIds).toEqual([]);
  });

  it('calls Lyria once and Demucs once for stems, and not Demucs for wav', async () => {
    generateLyria.mockReset();
    separateGeneratedSong.mockReset();
    generateLyria.mockResolvedValue({
      ok: true,
      data: { audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/mpeg' }
    });
    separateGeneratedSong.mockResolvedValue({ durationSec: DURATION, stems: stems() });
    const transcriber: AudioToMidiProvider = {
      transcribeArrangement: vi.fn(),
      transcribeStem: vi.fn()
    };
    const service = new InstrumentGenerationService(() => undefined, transcriber);
    const separated = await service.generate({
      prompt: 'a short song',
      isolatedPrompt: 'a short song',
      instrument: 'piano',
      key: 'A Minor',
      bpm: 90,
      bars: 0,
      monophonic: false,
      generationGroupId: 'g-stems',
      generationMode: 'stems',
      useSourceDuration: true
    });
    expect(generateLyria).toHaveBeenCalledTimes(1);
    expect(separateGeneratedSong).toHaveBeenCalledTimes(1);
    expect(transcriber.transcribeArrangement).not.toHaveBeenCalled();
    expect(separated.generationMode).toBe('stems');
    expect(separated.audio.filePath).toContain('lyria-');
    expect(separated.stems?.vocals.durationSec).toBe(DURATION);
    expect(separated.alignedDurationSec).toBe(DURATION);

    generateLyria.mockClear();
    separateGeneratedSong.mockClear();
    await service.generate({
      prompt: 'a short song',
      isolatedPrompt: 'a short song',
      instrument: 'piano',
      key: 'A Minor',
      bpm: 90,
      bars: 0,
      monophonic: false,
      generationGroupId: 'g-wav',
      generationMode: 'wav',
      useSourceDuration: true
    });
    expect(generateLyria).toHaveBeenCalledTimes(1);
    expect(separateGeneratedSong).not.toHaveBeenCalled();
  });

  it('fails the stems generation when separation fails', async () => {
    generateLyria.mockReset();
    separateGeneratedSong.mockReset();
    generateLyria.mockResolvedValue({
      ok: true,
      data: { audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/mpeg' }
    });
    separateGeneratedSong.mockRejectedValue(new Error('missing guitar'));
    const service = new InstrumentGenerationService(() => undefined, {
      transcribeArrangement: vi.fn(),
      transcribeStem: vi.fn()
    });
    await expect(service.generate({
      prompt: 'a short song',
      isolatedPrompt: 'a short song',
      instrument: 'piano',
      key: 'A Minor',
      bpm: 90,
      bars: 0,
      monophonic: false,
      generationGroupId: 'g-fail',
      generationMode: 'stems',
      useSourceDuration: true
    })).rejects.toThrow(/guitar/);
  });
});
