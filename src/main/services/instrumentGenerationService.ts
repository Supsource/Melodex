import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { app } from 'electron';
import * as mm from 'music-metadata';

import {
  GENERATE_INSTRUMENT_SPECS,
  exactBarsDurationSec,
  resolveTranscriptionPlan,
  timedNotesToTranscriptionNotes,
  transcriptionNotesToMidiEvents
} from '../../common/generateInstrument';
import {
  barsCoveringDuration,
  planTranscriptionChunks,
  stitchArrangementChunks,
  transcriptionCoverageSec,
  transcribeChunksWithRetry,
  type ChunkInstrumentPart
} from '../../common/transcriptionChunks';
import type {
  GenerateInstrumentRequest,
  GenerateInstrumentResult,
  InstrumentGenerationProgress,
  MidiSkipReason
} from '../../common/types';
import { runFfmpegArgv } from '../../services/exportFfmpeg';
import { generateLyriaInstrumentAudio } from './controlPlaneClient';
import { MireloAudioToMidiService } from './mireloAudioToMidiService';

export type InstrumentGenerationProgressListener = (event: InstrumentGenerationProgress) => void;

function extensionForMime(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes('wav')) {
    return '.wav';
  }
  if (mime.includes('flac')) {
    return '.flac';
  }
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) {
    return '.m4a';
  }
  if (mime.includes('ogg')) {
    return '.ogg';
  }
  return '.mp3';
}

function uniquePath(dir: string, fileName: string): string {
  const ext = extname(fileName);
  const stem = ext ? fileName.slice(0, fileName.length - ext.length) : fileName;
  let target = join(dir, fileName);
  let counter = 1;
  while (existsSync(target)) {
    target = join(dir, `${stem}_${counter}${ext}`);
    counter += 1;
  }
  return target;
}

async function projectAudioDir(projectFilePath?: string): Promise<string> {
  if (projectFilePath) {
    return join(dirname(projectFilePath), 'assets', 'audio');
  }
  return join(app.getPath('documents'), 'Melodex', 'assets', 'audio');
}

async function writeWavCopy(sourcePath: string, destPath: string): Promise<string> {
  const result = await runFfmpegArgv([
    '-y',
    '-i',
    sourcePath,
    '-ac',
    '2',
    '-ar',
    '44100',
    destPath
  ]);
  if (result.exitCode !== 0 || !existsSync(destPath)) {
    throw new Error('Unable to store generated audio.');
  }
  return destPath;
}

async function writeTranscriptionSlice(
  sourcePath: string,
  destPath: string,
  durationSec: number,
  startSec = 0
): Promise<string> {
  const args = ['-y', '-i', sourcePath];
  if (startSec > 0.001) {
    args.push('-ss', startSec.toFixed(3));
  }
  args.push('-t', durationSec.toFixed(3), '-ac', '2', '-ar', '44100', destPath);
  const result = await runFfmpegArgv(args);
  if (result.exitCode !== 0 || !existsSync(destPath)) {
    throw new Error('Unable to prepare the transcription window.');
  }
  return destPath;
}

export class InstrumentGenerationService {
  constructor(private readonly onProgress: InstrumentGenerationProgressListener) {}

  async generate(request: GenerateInstrumentRequest): Promise<GenerateInstrumentResult> {
    const arrangement = request.mode === 'arrangement';
    const spec = arrangement ? undefined : GENERATE_INSTRUMENT_SPECS[request.instrument];
    const beatsPerBar = request.beatsPerBar ?? 4;
    const playbackDurationSec = request.useSourceDuration
      ? 0
      : exactBarsDurationSec(request.bars, request.bpm, beatsPerBar);
    this.emit('preparing_prompt', 'Preparing prompt');

    const isolatedPrompt = request.isolatedPrompt.trim() || request.prompt;
    this.emit('generating_audio', 'Generating audio');
    const generated = await generateLyriaInstrumentAudio({ prompt: isolatedPrompt });
    if (!generated.ok) {
      console.error('[instrument-generation] failed', { stage: 'audio', reason: generated.message });
      throw new Error(generated.message);
    }
    const audioBase64 = generated.data.audioBase64;
    if (typeof audioBase64 !== 'string' || audioBase64.length === 0) {
      throw new Error('Instrument generation returned no audio.');
    }

    this.emit('downloading_audio', 'Downloading audio');
    const bytes = Buffer.from(audioBase64, 'base64');
    const dir = await projectAudioDir(request.projectFilePath);
    await mkdir(dir, { recursive: true });
    const stem = `lyria-${arrangement ? 'arrangement' : request.instrument}-${request.generationGroupId.slice(0, 8)}`;
    const rawPath = uniquePath(dir, `${stem}${extensionForMime(generated.data.mimeType ?? '')}`);
    await writeFile(rawPath, bytes);
    const originalPath = uniquePath(dir, `${stem}.wav`);
    await writeWavCopy(rawPath, originalPath);
    if (originalPath !== rawPath) {
      await unlink(rawPath).catch(() => undefined);
    }
    console.info('[instrument-generation] audio asset saved', {
      bytes: bytes.length,
      mime: generated.data.mimeType ?? ''
    });
    const metadata = await mm.parseFile(originalPath);
    const measured = metadata.format.duration ?? 0;
    const requestedMusicalSec = request.useSourceDuration
      ? measured
      : Math.min(
        measured,
        typeof request.requestedDurationSec === 'number'
          ? request.requestedDurationSec
          : playbackDurationSec
      );
    if (!request.useSourceDuration && request.requestedDurationSec == null && (
      !Number.isFinite(measured) || measured + 0.08 < playbackDurationSec
    )) {
      console.error('[instrument-generation] failed', { stage: 'audio', reason: 'audio shorter than requested duration' });
      throw new Error('Generated audio is shorter than the requested musical duration.');
    }
    if (!Number.isFinite(measured) || measured <= 0) {
      throw new Error('Generated audio is shorter than the requested musical duration.');
    }

    if (arrangement) {
      const transcribeSec = request.useSourceDuration || request.requestedDurationSec != null
        ? requestedMusicalSec
        : Math.min(measured, playbackDurationSec + 0.5);
      const chunks = planTranscriptionChunks(transcribeSec);
      console.info('[instrument-generation] transcription plan', {
        sourceSec: Number(measured.toFixed(2)),
        spanSec: Number(transcribeSec.toFixed(2)),
        chunks: chunks.length,
        coverageSec: transcriptionCoverageSec(chunks),
        boundaries: chunks.map((chunk) => `${chunk.startSec.toFixed(2)}-${chunk.endSec.toFixed(2)}`).join(',')
      });
      const transcriber = new MireloAudioToMidiService();
      const chunkResults = await transcribeChunksWithRetry(chunks, async (chunk, attempt) => {
        const lengthSec = Math.max(0.1, chunk.endSec - chunk.startSec);
        const needsSlice = chunk.startSec > 0.02 || measured - chunk.endSec > 0.05;
        const slicePath = needsSlice
          ? uniquePath(dir, `${stem}_transcribe_${chunk.index}.wav`)
          : originalPath;
        this.emit('extracting_midi', chunks.length > 1
          ? `Extracting MIDI ${chunk.index + 1} of ${chunks.length}`
          : 'Extracting MIDI');
        console.info('[instrument-generation] transcription started', {
          chunk: chunk.index + 1,
          chunks: chunks.length,
          attempt,
          startSec: chunk.startSec,
          endSec: chunk.endSec,
          instrument: 'arrangement'
        });
        try {
          if (needsSlice) {
            await writeTranscriptionSlice(originalPath, slicePath, lengthSec, chunk.startSec);
          }
          const transcribed = await transcriber.transcribe({
            filePath: slicePath,
            durationMs: Math.max(1, Math.round(lengthSec * 1000)),
            expectedDurationMs: Math.max(1, Math.round(lengthSec * 1000)),
            bars: Math.max(1, request.bars),
            bpm: request.bpm,
            beatsPerBar,
            instrumentHint: '',
            allParts: true
          });
          console.info('[instrument-generation] transcription completed', {
            chunk: chunk.index + 1,
            attempt,
            parts: transcribed.parts?.length ?? 0,
            midiFailed: transcribed.midiFailed,
            skipReason: transcribed.skipReason ?? ''
          });
          if (transcribed.midiFailed || !(transcribed.parts?.length)) {
            return null;
          }
          return {
            startSec: chunk.startSec,
            endSec: chunk.endSec,
            jobId: transcribed.transcriptionJobId,
            parts: transcribed.parts.map((part): ChunkInstrumentPart => ({
              instrument: part.instrument,
              notes: part.notes.map((note) => ({
                pitch: note.pitch,
                start: note.start,
                end: note.end,
                ...(typeof note.velocity === 'number' ? { velocity: note.velocity } : {})
              }))
            }))
          };
        } catch (error) {
          console.error('[instrument-generation] transcription failed', {
            chunk: chunk.index + 1,
            attempt,
            reason: error instanceof Error ? error.message : 'transcription failed'
          });
          return null;
        } finally {
          if (slicePath !== originalPath) {
            await unlink(slicePath).catch(() => undefined);
          }
        }
      });
      const stitched = stitchArrangementChunks(chunkResults);
      const arrangementBars = request.useSourceDuration || request.requestedDurationSec != null
        ? barsCoveringDuration(requestedMusicalSec, request.bpm, beatsPerBar)
        : request.bars;
      this.emit('creating_track', 'Creating editable track');
      return {
        audio: {
          filePath: originalPath,
          durationSec: requestedMusicalSec,
          sampleRate: metadata.format.sampleRate ?? 44100,
          originalDurationSec: measured
        },
        notes: [],
        arrangementParts: stitched,
        arrangementBars,
        transcriptionChunks: chunkResults.map((chunk) => ({
          startSec: chunk.startSec,
          endSec: chunk.endSec
        })),
        midiFailed: stitched.length === 0,
        generationGroupId: request.generationGroupId || randomUUID(),
        alignedDurationSec: requestedMusicalSec,
        transcriptionProvider: 'mirelo',
        ...(stitched.length === 0 ? { midiSkipReason: 'empty' as const } : {}),
        ...(chunkResults.some((chunk) => chunk.jobId)
          ? { transcriptionJobId: chunkResults.map((chunk) => chunk.jobId).filter(Boolean).join(',') }
          : {})
      };
    }

    const plan = resolveTranscriptionPlan({
      measuredSec: measured,
      bars: request.bars,
      bpm: request.bpm,
      beatsPerBar
    });

    let notes: GenerateInstrumentResult['notes'] = [];
    let midiFailed = false;
    let midiSkipReason: MidiSkipReason | undefined;
    let transcriptionJobId: string | undefined;
    let timingApplied: string | undefined;
    let tempoBpm: number | undefined;

    if (plan.skip) {
      midiFailed = true;
      midiSkipReason = 'cap';
    } else {
      this.emit('extracting_midi', 'Extracting MIDI');
      console.info('[instrument-generation] transcription started', {
        windowSec: plan.windowSec,
        measuredSec: measured,
        bars: request.bars,
        bpm: request.bpm,
        instrument: request.instrument
      });
      let slicePath = originalPath;
      if (plan.needsSlice) {
        slicePath = uniquePath(dir, `${stem}_transcribe.wav`);
        await writeTranscriptionSlice(originalPath, slicePath, plan.windowSec);
      }
      try {
        const transcriber = new MireloAudioToMidiService();
        const transcribed = await transcriber.transcribe({
          filePath: slicePath,
          durationMs: Math.max(1, Math.round(Math.min(measured, plan.windowSec) * 1000)),
          expectedDurationMs: Math.max(1, Math.round(playbackDurationSec * 1000)),
          bars: request.bars,
          bpm: request.bpm,
          beatsPerBar,
          instrumentHint: request.instrument
        });
        midiFailed = transcribed.midiFailed;
        midiSkipReason = transcribed.skipReason;
        transcriptionJobId = transcribed.transcriptionJobId;
        timingApplied = transcribed.timingApplied;
        tempoBpm = transcribed.tempoBpm;
        console.info('[instrument-generation] transcription completed', {
          notes: transcribed.notes.length,
          midiFailed: transcribed.midiFailed,
          skipReason: transcribed.skipReason ?? ''
        });
        if (!transcribed.midiFailed && transcribed.notes.length > 0 && spec) {
          notes = transcriptionNotesToMidiEvents(
            timedNotesToTranscriptionNotes(transcribed.notes),
            request.bpm,
            playbackDurationSec,
            {
              monophonic: request.monophonic,
              pitchPick: spec.pitchPick,
              bars: request.bars
            }
          );
          if (notes.length === 0) {
            midiFailed = true;
            midiSkipReason = midiSkipReason ?? 'empty';
          }
        } else {
          midiFailed = true;
          midiSkipReason = midiSkipReason ?? 'empty';
        }
      } catch (error) {
        midiFailed = true;
        midiSkipReason = 'upstream';
        console.error('[instrument-generation] transcription failed', {
          reason: error instanceof Error ? error.message : 'transcription failed'
        });
      } finally {
        if (slicePath !== originalPath) {
          await unlink(slicePath).catch(() => undefined);
        }
      }
    }

    this.emit('creating_track', 'Creating editable track');
    return {
      audio: {
        filePath: originalPath,
        durationSec: playbackDurationSec,
        sampleRate: metadata.format.sampleRate ?? 44100,
        originalDurationSec: measured
      },
      notes,
      midiFailed,
      generationGroupId: request.generationGroupId || randomUUID(),
      alignedDurationSec: playbackDurationSec,
      transcriptionProvider: 'mirelo',
      ...(midiSkipReason ? { midiSkipReason } : {}),
      ...(transcriptionJobId ? { transcriptionJobId } : {}),
      ...(timingApplied ? { timingApplied } : {}),
      ...(typeof tempoBpm === 'number' ? { tempoBpm } : {})
    };
  }

  private emit(stage: InstrumentGenerationProgress['stage'], message: string): void {
    this.onProgress({ stage, message });
  }
}
