import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp', isPackaged: false }
}));

const { generateLyria } = vi.hoisted(() => ({
  generateLyria: vi.fn()
}));

vi.mock('../src/main/services/controlPlaneClient', () => ({
  generateLyriaInstrumentAudio: (...args: unknown[]) => generateLyria(...args)
}));

vi.mock('music-metadata', () => ({
  parseFile: async () => ({ format: { duration: 179.2, sampleRate: 44100 } })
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

import { insertFullArrangementMidi } from '../src/common/generateInstrument';
import { buildArrangementMidi } from '../src/common/fullArrangement';
import { buildLyriaRequest, lyriaSuccessMessage } from '../src/common/generationMode';
import {
  collectArrangementChunks,
  expandedTailChunk,
  partialMidiMessage,
  planTranscriptionChunks,
  stitchArrangementChunks,
  type ChunkInstrumentPart
} from '../src/common/transcriptionChunks';
import { PROJECT_VERSION, type MusicProject } from '../src/common/types';
import { InstrumentGenerationService } from '../src/main/services/instrumentGenerationService';
import type { AudioToMidiProvider } from '../src/main/services/audioToMidiProvider';

const SOURCE_SEC = 179.2;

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
    durationBars: 32,
    tracks: [],
    arrangement: [
      { id: 's1', type: 'intro', startBar: 1, length: 8 },
      { id: 's2', type: 'verse', startBar: 9, length: 8 }
    ],
    metadata: { style: 'lofi' }
  };
}

function part(start: number): ChunkInstrumentPart[] {
  return [{
    instrument: 'electric_piano',
    notes: [{ pitch: 60, start, end: start + 0.4, velocity: 80 }]
  }];
}

function insertStitched(
  stitched: ReturnType<typeof stitchArrangementChunks>,
  bars: number
) {
  const built = buildArrangementMidi({
    parts: stitched.parts,
    bpm: 85,
    bars,
    stitch: {
      removedDuringStitch: stitched.removedNotes,
      instruments: stitched.instruments
    }
  });
  return insertFullArrangementMidi(emptyProject(), {
    parts: built.parts,
    prompt: 'generate a chill lofi beat',
    bars,
    bpm: 85,
    key: 'A Minor',
    startBar: 1,
    applyProjectBpmKey: false,
    generationGroupId: 'midi-1',
    audioFilePath: '/tmp/lyria-hidden.wav',
    alignedDurationSec: SOURCE_SEC
  });
}

describe('MIDI chunk recovery', () => {
  it('inserts complete MIDI when every chunk succeeds', async () => {
    const chunks = planTranscriptionChunks(SOURCE_SEC);
    const calls: string[] = [];
    const collected = await collectArrangementChunks(chunks, async (chunk, attempt, kind) => {
      calls.push(`${chunk.index}:${attempt}:${kind}`);
      return {
        value: { startSec: chunk.startSec, endSec: chunk.endSec, parts: part(2) }
      };
    });
    expect(collected.gaps).toEqual([]);
    expect(calls).toEqual([
      '0:1:original',
      '1:1:original',
      '2:1:original',
      '3:1:original'
    ]);
    const stitched = stitchArrangementChunks(collected.results);
    expect(stitched.parts[0]?.notes).toHaveLength(4);
    const inserted = insertStitched(stitched, 64);
    expect(inserted.committed).toBe(true);
    expect(inserted.project.tracks.some((track) => track.type === 'audio')).toBe(false);
    expect(lyriaSuccessMessage('midi')).toBe('Generated the arrangement and converted it into editable MIDI.');
  });

  it('keeps successful MIDI when the final short chunk stays empty', async () => {
    const chunks = planTranscriptionChunks(SOURCE_SEC);
    const tail = chunks[3]!;
    expect(tail.startSec).toBe(174);
    expect(tail.endSec).toBe(179.2);
    expect(expandedTailChunk(tail)?.startSec).toBe(164.2);
    const calls: string[] = [];
    const collected = await collectArrangementChunks(chunks, async (chunk, attempt, kind) => {
      calls.push(`${chunk.index}:${attempt}:${kind}:${chunk.startSec}`);
      if (chunk.index === 3) {
        return { value: null, skipReason: 'empty' };
      }
      return {
        value: { startSec: chunk.startSec, endSec: chunk.endSec, parts: part(2) }
      };
    });
    expect(calls.filter((call) => call.startsWith('0:') || call.startsWith('1:') || call.startsWith('2:'))).toEqual([
      '0:1:original:0',
      '1:1:original:58',
      '2:1:original:116'
    ]);
    expect(calls.filter((call) => call.startsWith('3:'))).toEqual([
      '3:1:original:174',
      '3:2:original:174',
      '3:1:expanded:164.2'
    ]);
    expect(collected.gaps).toEqual([{ startSec: 174, endSec: 179.2, skipReason: 'empty' }]);
    const stitched = stitchArrangementChunks(collected.results);
    expect(stitched.parts[0]?.notes.map((note) => note.start)).toEqual([2, 60, 118]);
    const message = partialMidiMessage(collected.gaps, SOURCE_SEC);
    expect(message).toBe(
      'Generated editable MIDI for most of the song. The final 5 seconds could not be transcribed. The transcription completed with no notes.'
    );
    expect(message).not.toContain('Generated the arrangement and converted it into editable MIDI.');
    const inserted = insertStitched(stitched, 64);
    expect(inserted.committed).toBe(true);
    expect(inserted.project.tracks).toHaveLength(1);
  });

  it('inserts complete MIDI when the final chunk succeeds on the same-window retry', async () => {
    const chunks = planTranscriptionChunks(SOURCE_SEC);
    const calls: string[] = [];
    const collected = await collectArrangementChunks(chunks, async (chunk, attempt, kind) => {
      calls.push(`${chunk.index}:${kind}`);
      if (chunk.index === 3 && attempt === 1) {
        return { value: null, skipReason: 'empty' };
      }
      return {
        value: { startSec: chunk.startSec, endSec: chunk.endSec, parts: part(3) }
      };
    });
    expect(collected.gaps).toEqual([]);
    expect(calls.filter((call) => call.startsWith('3:'))).toEqual(['3:original', '3:original']);
    expect(calls.some((call) => call.includes('expanded'))).toBe(false);
    const stitched = stitchArrangementChunks(collected.results);
    expect(stitched.parts[0]?.notes).toHaveLength(4);
    expect(insertStitched(stitched, 64).committed).toBe(true);
  });

  it('retries only the failed middle chunk', async () => {
    const chunks = planTranscriptionChunks(120);
    const calls: Array<{ index: number; attempt: number; kind: string }> = [];
    const collected = await collectArrangementChunks(chunks, async (chunk, attempt, kind) => {
      calls.push({ index: chunk.index, attempt, kind });
      if (chunk.index === 1) {
        return { value: null, skipReason: 'upstream' };
      }
      return {
        value: { startSec: chunk.startSec, endSec: chunk.endSec, parts: part(2) }
      };
    });
    expect(calls.filter((call) => call.index === 0)).toEqual([{ index: 0, attempt: 1, kind: 'original' }]);
    expect(calls.filter((call) => call.index === 1)).toEqual([
      { index: 1, attempt: 1, kind: 'original' },
      { index: 1, attempt: 2, kind: 'original' }
    ]);
    expect(calls.filter((call) => call.index === 2)).toEqual([{ index: 2, attempt: 1, kind: 'original' }]);
    expect(calls.some((call) => call.kind === 'expanded')).toBe(false);
    expect(collected.gaps).toEqual([{ startSec: 58, endSec: 117, skipReason: 'upstream' }]);
    expect(partialMidiMessage(collected.gaps, 120)).toContain('0:58–1:57');
    expect(partialMidiMessage(collected.gaps, 120)).toContain('returned an error');
    const stitched = stitchArrangementChunks(collected.results);
    expect(stitched.parts[0]?.notes).toHaveLength(2);
  });

  it('keeps a single copy when a retry succeeds', async () => {
    const chunks = planTranscriptionChunks(SOURCE_SEC).slice(0, 2);
    const collected = await collectArrangementChunks(chunks, async (chunk, attempt) => {
      if (chunk.index === 1 && attempt === 1) {
        return { value: null, skipReason: 'empty' };
      }
      return {
        value: {
          startSec: chunk.startSec,
          endSec: chunk.endSec,
          parts: [{
            instrument: 'electric_bass',
            notes: [{ pitch: 40, start: 1, end: 1.4, velocity: 90 }]
          }]
        }
      };
    });
    expect(collected.results).toHaveLength(2);
    const stitched = stitchArrangementChunks(collected.results);
    expect(stitched.parts[0]?.notes).toHaveLength(2);
    expect(stitched.removedNotes).toBe(0);
    expect(new Set(stitched.parts[0]?.notes.map((note) => note.start)).size).toBe(2);
  });

  it('drops overlap duplicates from the expanded tail retry', async () => {
    const previous = { index: 2, startSec: 116, endSec: 175 };
    const expanded = expandedTailChunk({ index: 3, startSec: 174, endSec: 179.2 })!;
    const stitched = stitchArrangementChunks([
      {
        startSec: previous.startSec,
        endSec: previous.endSec,
        parts: [{
          instrument: 'electric_piano',
          notes: [{ pitch: 64, start: 58.1, end: 58.5, velocity: 70 }]
        }]
      },
      {
        startSec: expanded.startSec,
        endSec: expanded.endSec,
        parts: [{
          instrument: 'electric_piano',
          notes: [{ pitch: 64, start: 174.1 - expanded.startSec, end: 174.5 - expanded.startSec, velocity: 70 }]
        }]
      }
    ]);
    expect(stitched.parts[0]?.notes).toHaveLength(1);
    expect(stitched.removedNotes).toBe(1);
  });

  it('calls Lyria once and leaves the audio modes on the audio path', async () => {
    generateLyria.mockReset();
    generateLyria.mockResolvedValue({
      ok: true,
      data: { audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/mpeg' }
    });
    const transcriber: AudioToMidiProvider = {
      transcribeArrangement: vi.fn(async () => ({
        parts: [{
          instrument: 'electric_piano',
          notes: [{ pitch: 60, start: 1, end: 1.4, velocity: 80 }]
        }],
        midiFailed: false,
        providerId: 'test',
        chunks: [{ startSec: 0, endSec: 179.2 }],
        gaps: [{ startSec: 174, endSec: 179.2, skipReason: 'empty' as const }]
      })),
      transcribeStem: vi.fn()
    };
    const service = new InstrumentGenerationService(() => undefined, transcriber);
    const midi = await service.generate({
      prompt: 'generate a chill lofi beat',
      isolatedPrompt: buildLyriaRequest('generate a chill lofi beat', 'midi').lyriaPrompt,
      instrument: 'piano',
      key: 'A Minor',
      bpm: 85,
      bars: 32,
      monophonic: false,
      generationGroupId: 'g-midi',
      generationMode: 'midi',
      mode: 'arrangement',
      useSourceDuration: true
    });
    expect(generateLyria).toHaveBeenCalledTimes(1);
    expect(transcriber.transcribeArrangement).toHaveBeenCalledTimes(1);
    expect(midi.transcriptionGaps).toEqual([{ startSec: 174, endSec: 179.2, skipReason: 'empty' }]);
    expect(midi.arrangementParts?.[0]?.notes).toHaveLength(1);

    for (const mode of ['wav', 'instrument_only', 'instrument_vocals'] as const) {
      generateLyria.mockClear();
      const prompt = buildLyriaRequest('generate a chill lofi beat', mode);
      const audio = await service.generate({
        prompt: 'generate a chill lofi beat',
        isolatedPrompt: prompt.lyriaPrompt,
        instrument: 'piano',
        key: 'A Minor',
        bpm: 85,
        bars: 32,
        monophonic: false,
        generationGroupId: `g-${mode}`,
        generationMode: mode,
        useSourceDuration: true
      });
      expect(generateLyria).toHaveBeenCalledTimes(1);
      expect(transcriber.transcribeArrangement).toHaveBeenCalledTimes(1);
      expect(audio.notes).toEqual([]);
      expect(audio.arrangementParts).toBeUndefined();
      expect(audio.generationMode).toBe(mode);
    }
    expect(buildLyriaRequest('generate a chill lofi beat', 'wav').lyriaPrompt).toBe('generate a chill lofi beat');
    expect(buildLyriaRequest('generate a chill lofi beat', 'instrument_only').lyriaPrompt).toContain('No vocals');
    expect(buildLyriaRequest('generate a chill lofi beat', 'instrument_vocals').lyriaPrompt).toBe('generate a chill lofi beat');
    expect(lyriaSuccessMessage('wav')).toBe('Generated the audio and added it to the timeline.');
    expect(lyriaSuccessMessage('instrument_only')).toBe('Generated the instrumental.');
    expect(lyriaSuccessMessage('instrument_vocals')).toBe('Generated the song with vocals and instrumentation.');
  });
});
