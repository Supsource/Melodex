import { FFmpeg } from '@ffmpeg/ffmpeg';
import ffmpegCoreUrl from '@ffmpeg/core?url';
import ffmpegWasmUrl from '@ffmpeg/core/wasm?url';
import ffmpegWorkerUrl from '@ffmpeg/ffmpeg/worker?url';
import * as Tone from 'tone';

import { defaultInstrumentForTrackType } from '@common/audio';
import { barsToSeconds, barsToTransportTime, getAudibleTracks, sanitizeExportName } from '@common/audioRender';
import { getProjectLength } from '@common/project';
import type {
  ExportProjectResult,
  ExportRendererRequest,
  MusicProject,
  Track
} from '@common/types';
import { hasPlayableContent } from '@common/playback';
import { buildVoiceMap, triggerVoiceAttack, triggerVoiceRelease } from '@/services/audioGraph';

const SAMPLE_RATE = 44_100;
const EXPORT_TAIL_SECONDS = 1.5;

let ffmpegInstance: FFmpeg | null = null;
function requireExporterBridge() {
  const bridge = window.electron?.exporter;

  if (!bridge) {
    throw new Error('Export renderer bridge is unavailable.');
  }

  return bridge;
}

const exporterBridge = requireExporterBridge();

function progressValue(index: number, total: number, offset: number, span: number): number {
  if (total <= 0) {
    return offset + span;
  }

  return offset + (index / total) * span;
}

function activeTracksForExport(project: MusicProject): Track[] {
  return getAudibleTracks(project).map((track) => ({
    ...track,
    instrumentId: track.instrumentId ?? defaultInstrumentForTrackType(track.type)
  }));
}

function encodeWav(audioBuffer: AudioBuffer): Uint8Array {
  const channelCount = Math.max(1, Math.min(2, audioBuffer.numberOfChannels));
  const length = audioBuffer.length;
  const dataSize = length * channelCount * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, audioBuffer.sampleRate, true);
  view.setUint32(28, audioBuffer.sampleRate * channelCount * 2, true);
  view.setUint16(32, channelCount * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: channelCount }, (_, index) => audioBuffer.getChannelData(index));
  let offset = 44;

  for (let sampleIndex = 0; sampleIndex < length; sampleIndex += 1) {
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const sample = channels[channelIndex]?.[sampleIndex] ?? 0;
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

async function encodeMasterWav(
  wavBytes: Uint8Array,
  onProgress: (message: string, progress?: number) => void
): Promise<Uint8Array> {
  const ffmpeg = await getFfmpeg(onProgress);

  await ffmpeg.writeFile('master-input.wav', wavBytes);
  const exitCode = await ffmpeg.exec([
    '-i',
    'master-input.wav',
    '-af',
    'loudnorm=I=-14:TP=-1.0:LRA=11',
    '-codec:a',
    'pcm_s16le',
    'master-output.wav'
  ]);

  if (exitCode !== 0) {
    throw new Error('FFmpeg could not encode the master WAV.');
  }

  const outputWav = await ffmpeg.readFile('master-output.wav');
  await ffmpeg.deleteFile('master-input.wav');
  await ffmpeg.deleteFile('master-output.wav');

  return outputWav as Uint8Array;
}

async function getFfmpeg(onProgress: (message: string, progress?: number) => void): Promise<FFmpeg> {
  if (ffmpegInstance) {
    return ffmpegInstance;
  }

  const ffmpeg = new FFmpeg();
  ffmpeg.on('progress', ({ progress }) => {
    onProgress('Encoding master...', 0.82 + progress * 0.16);
  });

  await ffmpeg.load({
    coreURL: ffmpegCoreUrl,
    wasmURL: ffmpegWasmUrl,
    classWorkerURL: ffmpegWorkerUrl
  });

  ffmpegInstance = ffmpeg;
  return ffmpeg;
}

async function encodeMasterMp3(
  wavBytes: Uint8Array,
  onProgress: (message: string, progress?: number) => void
): Promise<Uint8Array> {
  const ffmpeg = await getFfmpeg(onProgress);

  await ffmpeg.writeFile('master-input.wav', wavBytes);
  const exitCode = await ffmpeg.exec([
    '-i',
    'master-input.wav',
    '-af',
    'loudnorm=I=-14:TP=-1.0:LRA=11',
    '-codec:a',
    'libmp3lame',
    '-q:a',
    '2',
    'master-output.mp3'
  ]);

  if (exitCode !== 0) {
    throw new Error('FFmpeg could not encode the master MP3.');
  }

  const mp3Bytes = await ffmpeg.readFile('master-output.mp3');
  await ffmpeg.deleteFile('master-input.wav');
  await ffmpeg.deleteFile('master-output.mp3');

  return mp3Bytes as Uint8Array;
}

async function renderOfflineBuffer(project: MusicProject, tracks: Track[]): Promise<AudioBuffer> {
  const renderDuration = barsToSeconds(getProjectLength(project), project.bpm) + EXPORT_TAIL_SECONDS;

  const rendered = await Tone.Offline(async () => {
    const transport = Tone.getTransport();
    const voices = await buildVoiceMap(
      project,
      tracks,
      (Tone.getContext().rawContext as AudioContext).destination,
      true
    );

    transport.cancel();
    transport.position = 0;
    transport.bpm.value = project.bpm;

    for (const track of tracks) {
      const voice = voices.get(track.id);

      if (!voice) {
        continue;
      }

      for (const clip of track.midiData?.clips ?? []) {
        for (const noteEvent of clip.notes) {
          transport.schedule((time) => {
            triggerVoiceAttack(voice, noteEvent, project.bpm, time);
          }, barsToTransportTime(noteEvent.time));

          transport.schedule((time) => {
            triggerVoiceRelease(voice, noteEvent, time);
          }, barsToTransportTime(noteEvent.time + noteEvent.duration));
        }
      }
    }

    transport.start(0);
  }, renderDuration, 2, SAMPLE_RATE);

  const audioBuffer = rendered.get();

  if (!audioBuffer) {
    throw new Error('Offline renderer returned an empty audio buffer.');
  }

  return audioBuffer;
}

async function writeBinary(
  jobId: string,
  suggestedName: string,
  data: Uint8Array
): Promise<string> {
  return exporterBridge.writeFile({
    jobId,
    suggestedName,
    data
  });
}

async function runExport(request: ExportRendererRequest): Promise<ExportProjectResult> {
  const { jobId, options, project } = request;

  if (!hasPlayableContent(project)) {
    throw new Error('No clips to export yet. Generate music or add MIDI notes first.');
  }

  const tracks = activeTracksForExport(project).filter((track) =>
    (track.midiData?.clips ?? []).some((clip) => clip.notes.length > 0)
  );

  if (tracks.length === 0) {
    throw new Error('No audible track data is available for export.');
  }

  const files: string[] = [];

  if (options.stems) {
    for (const [index, track] of tracks.entries()) {
      exporterBridge.sendProgress({
        jobId,
        progress: {
          phase: 'rendering_stems',
          message: `Rendering stem ${index + 1}/${tracks.length}: ${track.name}`,
          progress: progressValue(index, tracks.length, 0.08, 0.5)
        }
      });

      const stemBuffer = await renderOfflineBuffer(project, [track]);

      exporterBridge.sendProgress({
        jobId,
        progress: {
          phase: 'writing_files',
          message: `Writing ${track.name} stem...`,
          progress: progressValue(index, tracks.length, 0.2, 0.45)
        }
      });

      const stemPath = await writeBinary(
        jobId,
        `${sanitizeExportName(track.name)}.wav`,
        encodeWav(stemBuffer)
      );
      files.push(stemPath);
    }
  }

  if (options.master) {
    exporterBridge.sendProgress({
      jobId,
      progress: {
        phase: 'rendering_master',
        message: 'Rendering full master mix...',
        progress: 0.7
      }
    });

    const masterBuffer = await renderOfflineBuffer(project, tracks);
    const wavBytes = encodeWav(masterBuffer);

    if (options.masterFormat === 'mp3') {
      const mp3Bytes = await encodeMasterMp3(wavBytes, (message, progress) => {
        exporterBridge.sendProgress({
          jobId,
          progress: {
            phase: 'encoding_mp3',
            message,
            ...(typeof progress === 'number' ? { progress } : {})
          }
        });
      });

      exporterBridge.sendProgress({
        jobId,
        progress: {
          phase: 'writing_files',
          message: 'Writing MP3 master...',
          progress: 0.98
        }
      });

      files.push(await writeBinary(jobId, 'master.mp3', mp3Bytes));
    } else {
      exporterBridge.sendProgress({
        jobId,
        progress: {
          phase: 'normalizing',
          message: 'Normalizing WAV master...',
          progress: 0.94
        }
      });

      const normalizedWavBytes = await encodeMasterWav(wavBytes, (message, progress) => {
        exporterBridge.sendProgress({
          jobId,
          progress: {
            phase: 'encoding_wav',
            message,
            ...(typeof progress === 'number' ? { progress } : {})
          }
        });
      });

      files.push(await writeBinary(jobId, 'master.wav', normalizedWavBytes));
    }
  }

  return {
    success: true,
    files
  };
}

exporterBridge.sendReady();
exporterBridge.onStart((request) => {
  // Future: replace with JUCE native rendering for even higher quality / lower-latency offline export.
  void runExport(request)
    .then((result) => {
      exporterBridge.sendComplete({
        jobId: request.jobId,
        result
      });
    })
    .catch((error: unknown) => {
      exporterBridge.sendError(
        request.jobId,
        error instanceof Error ? error.message : 'Export failed unexpectedly.'
      );
    });
});
