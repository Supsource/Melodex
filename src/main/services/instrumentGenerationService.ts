import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import * as mm from 'music-metadata';

import {
  GENERATE_INSTRUMENT_SPECS,
  exactBarsDurationSec,
  resolveTranscriptionPlan,
  timedNotesToTranscriptionNotes,
  transcriptionNotesToMidiEvents
} from '../../common/generateInstrument';
import { generationOutput } from '../../common/generationMode';
import { throwIfAborted } from '../../services/aiJob';
import { barsCoveringDuration } from '../../common/transcriptionChunks';
import type {
  GenerateInstrumentRequest,
  GenerateInstrumentResult,
  InstrumentGenerationProgress,
  MidiSkipReason
} from '../../common/types';
import type { AudioToMidiProvider } from './audioToMidiProvider';
import { extensionForMime, projectAudioDir, uniquePath, writeWavCopy } from './audioFiles';
import { generateLyriaInstrumentAudio } from './controlPlaneClient';
import { separateGeneratedSong } from './separateGeneratedSong';

export type InstrumentGenerationProgressListener = (event: InstrumentGenerationProgress) => void;

export class InstrumentGenerationService {
  constructor(
    private readonly onProgress: InstrumentGenerationProgressListener,
    private readonly transcriber: AudioToMidiProvider
  ) {}

  async generate(request: GenerateInstrumentRequest, signal?: AbortSignal): Promise<GenerateInstrumentResult> {
    throwIfAborted(signal);
    if (request.generationMode === 'midi') {
      throw new Error('MIDI mode uses native Melodex generation.');
    }
    const arrangement = request.mode === 'arrangement';
    const spec = arrangement ? undefined : GENERATE_INSTRUMENT_SPECS[request.instrument];
    const beatsPerBar = request.beatsPerBar ?? 4;
    const playbackDurationSec = request.useSourceDuration
      ? 0
      : exactBarsDurationSec(request.bars, request.bpm, beatsPerBar);
    if (request.generationMode === 'stems') {
      console.info('[STEMS] Starting generation');
      console.info('[STEMS] generationMode = stems');
      console.info('[STEMS] Calling Lyria');
    }
    this.emit('preparing_prompt', 'Preparing prompt');

    const isolatedPrompt = request.isolatedPrompt.trim() || request.prompt;
    this.emit(
      'generating_audio',
      request.generationMode === 'stems' ? 'Generating song...' : 'Generating audio'
    );
    const generated = await generateLyriaInstrumentAudio({
      prompt: isolatedPrompt,
      ...(request.generationMode ? { generationMode: request.generationMode } : {}),
      ...(signal ? { signal } : {})
    });
    throwIfAborted(signal);
    if (!generated.ok) {
      console.error('[instrument-generation] failed', {
        stage: 'audio',
        status: generated.status,
        reason: generated.message
      });
      if (request.generationMode === 'stems') {
        console.error('[STEMS] Lyria request failed:', generated.status, generated.message);
      }
      throw new Error(generated.message);
    }
    if (request.generationMode === 'stems') {
      console.info('[STEMS] Lyria completed');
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

    const audioOnly = request.generationMode != null && generationOutput(request.generationMode) === 'audio';
    const audioMeta = {
      filePath: originalPath,
      durationSec: arrangement || audioOnly ? requestedMusicalSec : playbackDurationSec,
      sampleRate: metadata.format.sampleRate ?? 44100,
      originalDurationSec: measured
    };
    if (audioOnly) {
      if (request.generationMode === 'stems') {
        console.info('[STEMS] WAV path =', originalPath);
        console.info('[STEMS] Starting Demucs');
        console.info('[STEMS] Demucs model = htdemucs_6s');
        this.emit('separating_stems', 'Separating stems...');
        throwIfAborted(signal);
        const separated = await separateGeneratedSong({
          sourceWavPath: originalPath,
          outputDir: dir,
          filePrefix: `lyria-stems-${(request.generationGroupId || 'song').slice(0, 8)}`,
          onProgress: () => this.emit('separating_stems', 'Separating stems...')
        });
        const durationSec = separated.durationSec;
        this.emit('creating_track', 'Adding stems to timeline...');
        return {
          audio: {
            ...audioMeta,
            durationSec,
            originalDurationSec: measured
          },
          notes: [],
          midiFailed: false,
          generationGroupId: request.generationGroupId || randomUUID(),
          alignedDurationSec: durationSec,
          arrangementBars: barsCoveringDuration(durationSec, request.bpm, beatsPerBar),
          generationMode: 'stems',
          stems: separated.stems
        };
      }
      const arrangementBars = request.useSourceDuration || request.requestedDurationSec != null
        ? barsCoveringDuration(requestedMusicalSec, request.bpm, beatsPerBar)
        : request.bars;
      this.emit('creating_track', 'Adding audio');
      return {
        audio: audioMeta,
        notes: [],
        midiFailed: false,
        generationGroupId: request.generationGroupId || randomUUID(),
        alignedDurationSec: requestedMusicalSec,
        arrangementBars,
        ...(request.generationMode ? { generationMode: request.generationMode } : {})
      };
    }

    if (arrangement) {
      const transcribeSec = request.useSourceDuration || request.requestedDurationSec != null
        ? requestedMusicalSec
        : Math.min(measured, playbackDurationSec + 0.5);
      const transcribed = await this.transcriber.transcribeArrangement({
        filePath: originalPath,
        sourceDurationSec: measured,
        spanSec: transcribeSec,
        bpm: request.bpm,
        beatsPerBar,
        outputDir: dir,
        fileStem: stem
      }, (message) => this.emit('extracting_midi', message));
      const arrangementBars = request.useSourceDuration || request.requestedDurationSec != null
        ? barsCoveringDuration(requestedMusicalSec, request.bpm, beatsPerBar)
        : request.bars;
      this.emit('creating_track', 'Creating editable track');
      return {
        audio: audioMeta,
        notes: [],
        arrangementParts: transcribed.parts,
        arrangementBars,
        transcriptionChunks: transcribed.chunks,
        midiFailed: transcribed.midiFailed,
        generationGroupId: request.generationGroupId || randomUUID(),
        alignedDurationSec: requestedMusicalSec,
        ...(request.generationMode ? { generationMode: request.generationMode } : {}),
        ...(transcribed.providerId === 'mirelo' ? { transcriptionProvider: 'mirelo' as const } : {}),
        ...(transcribed.fidelity ? { transcriptionFidelity: transcribed.fidelity } : {}),
        ...(transcribed.timingApplied ? { timingApplied: transcribed.timingApplied } : {}),
        ...(transcribed.skipReason ? { midiSkipReason: transcribed.skipReason } : {}),
        ...(transcribed.transcriptionJobId ? { transcriptionJobId: transcribed.transcriptionJobId } : {}),
        ...(transcribed.gaps?.length ? { transcriptionGaps: transcribed.gaps } : {})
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
    let providerId: string | undefined;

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
      try {
        const transcribed = await this.transcriber.transcribeStem({
          filePath: originalPath,
          sourceDurationSec: measured,
          windowSec: plan.windowSec,
          expectedDurationSec: playbackDurationSec,
          bars: request.bars,
          bpm: request.bpm,
          beatsPerBar,
          instrumentHint: request.instrument,
          outputDir: dir,
          fileStem: stem,
          needsSlice: plan.needsSlice
        });
        midiFailed = transcribed.midiFailed;
        midiSkipReason = transcribed.skipReason;
        transcriptionJobId = transcribed.transcriptionJobId;
        timingApplied = transcribed.timingApplied;
        tempoBpm = transcribed.tempoBpm;
        providerId = transcribed.providerId;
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
      ...(providerId === 'mirelo' ? { transcriptionProvider: 'mirelo' as const } : {}),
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
