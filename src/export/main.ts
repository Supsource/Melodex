import * as Tone from 'tone';

import { defaultInstrumentForTrackType } from '@common/audio';
import { barsToSeconds, barsToTransportTime, exportStemFileBase, getAudibleTracks } from '@common/audioRender';
import { ticksToBars } from '@common/clips';
import { getProjectLength } from '@common/project';
import { clipStart0 } from '@common/midiViewLayout';
import { resolveClipNotes } from '@common/patterns';
import { parseLoudnormInputIntegrated } from '@common/exportLufs';
import type { ExportProjectResult, ExportRendererRequest, ExportRunFffmpegRequest, MusicProject, Track } from '@common/types';
import { hasPlayableContent } from '@common/playback';
import {
  buildVoiceMap,
  prepareVoiceInstrument,
  triggerVoiceAttack,
  triggerVoiceRelease,
  wireVoicesToDestination
} from '@/services/audioGraph';
import { supportsOfflineAudioWorklet } from '../audio/engine/audioContext';

const SAMPLE_RATE = 44_100;
const EXPORT_TAIL_SECONDS = 1.5;
const DEFAULT_MASTER_TARGET_LUFS = -14;

function requireExporterBridge() {
  const bridge = window.electron?.exporter;

  if (!bridge?.writeFile || !bridge.runFfmpegJob) {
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

function floatToInt24(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  const scaled = clamped < 0 ? clamped * 8_388_608 : clamped * 8_388_607;
  return Math.round(Math.max(-8_388_608, Math.min(8_388_607, scaled)));
}

/** Little-endian WAV, 24-bit PCM, stereo capped to 2ch. */
function encodeWav24(audioBuffer: AudioBuffer): Uint8Array {
  const channelCount = Math.max(1, Math.min(2, audioBuffer.numberOfChannels));
  const length = audioBuffer.length;
  const bitsPerSample = 24;
  const blockAlign = channelCount * 3;
  const dataSize = length * blockAlign;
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
  view.setUint32(28, audioBuffer.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: channelCount }, (_, index) => audioBuffer.getChannelData(index));
  let offset = 44;

  for (let sampleIndex = 0; sampleIndex < length; sampleIndex += 1) {
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const sample = channels[channelIndex]?.[sampleIndex] ?? 0;
      const i24 = floatToInt24(sample);

      view.setUint8(offset, i24 & 0xff);
      view.setUint8(offset + 1, (i24 >> 8) & 0xff);
      view.setUint8(offset + 2, (i24 >> 16) & 0xff);
      offset += 3;
    }
  }

  return new Uint8Array(buffer);
}

function activeTracksForExport(project: MusicProject): Track[] {
  return getAudibleTracks(project).map((track) => ({
    ...track,
    instrumentId: track.instrumentId ?? defaultInstrumentForTrackType(track.type)
  }));
}

function tracksWithMidi(tracks: Track[], project: MusicProject): Track[] {
  return tracks.filter((track) =>
    (track.midiData?.clips ?? []).some((clip) => resolveClipNotes(clip, project).length > 0)
  );
}

function siblingExportPath(absPath: string, fileName: string): string {
  const sep = absPath.includes('\\') ? '\\' : '/';
  const dirEnd = Math.max(absPath.lastIndexOf('/'), absPath.lastIndexOf('\\'));
  const dir = dirEnd >= 0 ? absPath.slice(0, dirEnd) : absPath;
  return `${dir}${sep}${fileName}`;
}

async function renderOfflineBuffer(project: MusicProject, tracks: Track[]): Promise<AudioBuffer> {
  const renderDuration = barsToSeconds(getProjectLength(project), project.bpm) + EXPORT_TAIL_SECONDS;

  // Check offline worklet support once per render; if not supported, skip worklet entirely.
  const offlineWorkletSupported = supportsOfflineAudioWorklet();
  if (!offlineWorkletSupported) {
    console.warn('[Export] OfflineAudioWorklet not supported in this environment — will use fallback synths');
  }

  const tryRender = async (useSoundfont: boolean): Promise<AudioBuffer> => {
    const globalScope = window as unknown as { __MELODEX_USE_SOUNDFONT?: boolean };
    const previousFlag = globalScope.__MELODEX_USE_SOUNDFONT;
    if (useSoundfont) {
      delete globalScope.__MELODEX_USE_SOUNDFONT;
    } else {
      globalScope.__MELODEX_USE_SOUNDFONT = false;
    }

    try {
      const rendered = await Tone.Offline(async () => {
        const rawContext = Tone.getContext().rawContext as unknown as BaseAudioContext;
        const destination = (rawContext as unknown as { destination: AudioNode }).destination;
        const transport = Tone.getTransport();

        // Build voices in the offline context so all nodes share the same context.
        const voices = await buildVoiceMap(project, tracks, destination, true, rawContext);

        await Promise.all([...voices.values()].map((voice) => prepareVoiceInstrument(voice, rawContext)));
        await wireVoicesToDestination(voices, destination, rawContext);

        transport.cancel();
        transport.position = 0;
        transport.bpm.value = project.bpm;

        for (const track of tracks) {
          const voice = voices.get(track.id);

          if (!voice) {
            continue;
          }

          for (const clip of track.midiData?.clips ?? []) {
            const t0 = clipStart0(clip);
            for (const noteEvent of resolveClipNotes(clip, project)) {
              const attackBars = t0 + ticksToBars(noteEvent.startTick);
              const releaseBars = attackBars + ticksToBars(noteEvent.durationTicks);
              transport.schedule((time) => {
                triggerVoiceAttack(voice, noteEvent, project.bpm, time);
              }, barsToTransportTime(attackBars));

              transport.schedule((time) => {
                triggerVoiceRelease(voice, noteEvent, time);
              }, barsToTransportTime(releaseBars));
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
    } finally {
      if (previousFlag === undefined) {
        delete globalScope.__MELODEX_USE_SOUNDFONT;
      } else {
        globalScope.__MELODEX_USE_SOUNDFONT = previousFlag;
      }
    }
  };

  // First attempt: soundfont if offline worklet is supported, otherwise skip directly to fallback.
  const firstAttemptUseSoundfont = offlineWorkletSupported;
  try {
    return await tryRender(firstAttemptUseSoundfont);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isWorkletFailure =
      /AudioWorklet|worklet|Initializing AudioWorklet|audio worklet|Could not create the audio worklet/i.test(
        message
      );

    if (isWorkletFailure && firstAttemptUseSoundfont) {
      console.warn('[Export] Worklet initialization failed, retrying export with fallback synths', {
        error: message
      });
      // Retry with fallback synths which do not require AudioWorklet.
      return await tryRender(false);
    }

    throw error;
  }
}

async function writeBinary(jobId: string, suggestedName: string, data: Uint8Array): Promise<string> {
  return exporterBridge.writeFile({
    jobId,
    suggestedName,
    data
  });
}

async function runJobFfmpeg(jobId: string, argv: string[], unlinkAfter?: string[]) {
  const request: ExportRunFffmpegRequest = { jobId, argv };
  if (unlinkAfter && unlinkAfter.length > 0) {
    request.unlinkAfterSuccess = unlinkAfter;
  }
  return exporterBridge.runFfmpegJob(request);
}

/** Stereo mix normalization (EBU-style target). Pass `null` to skip loudnorm and remux/encode only. */
function loudnormStereoMixArgs(
  inputPath: string,
  outputPath: string,
  codec: 'mp3' | 'wav24' | 'flac',
  targetLufs: number | null
): string[] {
  const base =
    targetLufs == null
      ? ['-y', '-i', inputPath, '-ar', '44100']
      : ['-y', '-i', inputPath, '-af', `loudnorm=I=${targetLufs}:LRA=11:TP=-1`, '-ar', '44100'];

  if (codec === 'mp3') {
    return [...base, '-c:a', 'libmp3lame', '-b:a', '320k', outputPath];
  }

  if (codec === 'flac') {
    return [...base, '-c:a', 'flac', outputPath];
  }

  return [...base, '-c:a', 'pcm_s24le', outputPath];
}

async function runExport(request: ExportRendererRequest): Promise<ExportProjectResult> {
  const { jobId, options, project } = request;

  if (!hasPlayableContent(project)) {
    throw new Error('No clips to export yet. Generate music or add MIDI notes first.');
  }

  const audible = activeTracksForExport(project);
  const mixTracks = tracksWithMidi(audible, project);

  if (!options.master && !options.stems) {
    throw new Error('Choose stems, stereo mix, or both.');
  }

  let stemTracks =
    options.stems && mixTracks.length > 0
      ? [...mixTracks].sort((a, b) => a.name.localeCompare(b.name))
      : [];

  const selectedIds = options.selectedTrackIds;
  if (selectedIds?.length) {
    const allow = new Set(selectedIds);
    stemTracks = stemTracks.filter((t) => allow.has(t.id));
  }

  if (options.stems && stemTracks.length === 0) {
    throw new Error('No audible track data is available for stem export.');
  }

  if (options.master && mixTracks.length === 0) {
    throw new Error('No audible track data is available for the stereo mix.');
  }

  const files: string[] = [];
  let masterMeasuredLufs: number | undefined;

  if (options.stems) {
    const totalStems = stemTracks.length;

    for (const [zeroIndex, track] of stemTracks.entries()) {
      exporterBridge.sendProgress({
        jobId,
        progress: {
          phase: 'rendering_stems',
          message: `Rendering stem ${zeroIndex + 1}/${totalStems}: ${track.name}`,
          progress: progressValue(zeroIndex, totalStems, 0.06, 0.42),
          stemTrack: {
            trackId: track.id,
            trackName: track.name,
            index: zeroIndex,
            total: totalStems,
            status: 'rendering'
          }
        }
      });

      const stemBuffer = await renderOfflineBuffer(project, [track]);
      const base = exportStemFileBase(project.name, track.name);
      const fmt = options.stemFormat ?? 'wav24';

      try {
        if (fmt === 'wav24') {
          exporterBridge.sendProgress({
            jobId,
            progress: {
              phase: 'writing_files',
              message: `Writing ${track.name}…`,
              progress: progressValue(zeroIndex, totalStems, 0.52, 0.12),
              stemTrack: {
                trackId: track.id,
                trackName: track.name,
                index: zeroIndex,
                total: totalStems,
                status: 'encoding'
              }
            }
          });

          const stemPath = await writeBinary(jobId, `${base}.wav`, encodeWav24(stemBuffer));
          files.push(stemPath);

          exporterBridge.sendProgress({
            jobId,
            progress: {
              phase: 'writing_files',
              message: `${track.name} done`,
              progress: progressValue(zeroIndex + 1, totalStems, 0.06, 0.58),
              stemTrack: {
                trackId: track.id,
                trackName: track.name,
                index: zeroIndex,
                total: totalStems,
                status: 'done'
              }
            }
          });
        } else {
          const rawName = `${base}-render-${jobId.slice(0, 8)}.wav`;
          const rawPath = await writeBinary(jobId, rawName, encodeWav24(stemBuffer));
          const outExt = fmt === 'mp3' ? 'mp3' : 'flac';
          const outName = `${base}.${outExt}`;
          const outAbs = siblingExportPath(rawPath, outName);

          exporterBridge.sendProgress({
            jobId,
            progress: {
              phase: fmt === 'mp3' ? 'encoding_mp3' : 'encoding_flac',
              message: `Encoding ${track.name} (${outExt.toUpperCase()})…`,
              progress: progressValue(zeroIndex, totalStems, 0.52, 0.1),
              stemTrack: {
                trackId: track.id,
                trackName: track.name,
                index: zeroIndex,
                total: totalStems,
                status: 'encoding'
              }
            }
          });

          const argv =
            fmt === 'mp3'
              ? ['-y', '-i', rawPath, '-c:a', 'libmp3lame', '-b:a', '320k', outAbs]
              : ['-y', '-i', rawPath, '-c:a', 'flac', outAbs];

          const run = await runJobFfmpeg(jobId, argv, [rawPath]);
          if (run.exitCode !== 0) {
            throw new Error(run.stderr.trim().slice(-400) || `FFmpeg failed (${run.exitCode}).`);
          }
          files.push(outAbs);

          exporterBridge.sendProgress({
            jobId,
            progress: {
              phase: 'writing_files',
              message: `${track.name} done`,
              progress: progressValue(zeroIndex + 1, totalStems, 0.06, 0.58),
              stemTrack: {
                trackId: track.id,
                trackName: track.name,
                index: zeroIndex,
                total: totalStems,
                status: 'done'
              }
            }
          });
        }
      } catch (e: unknown) {
        exporterBridge.sendProgress({
          jobId,
          progress: {
            phase: 'writing_files',
            message: `${track.name} failed`,
            stemTrack: {
              trackId: track.id,
              trackName: track.name,
              index: zeroIndex,
              total: totalStems,
              status: 'error'
            }
          }
        });
        throw e instanceof Error ? e : new Error(String(e));
      }
    }
  }

  if (options.master) {
    exporterBridge.sendProgress({
      jobId,
      progress: {
        phase: 'rendering_master',
        message: 'Rendering stereo mix…',
        progress: 0.68
      }
    });

    const masterBuffer = await renderOfflineBuffer(project, mixTracks);
    const wavBytes = encodeWav24(masterBuffer);
    const fmt = options.masterFormat ?? 'wav';
    const masterBase = exportStemFileBase(project.name, 'mix');

    const rawMixName = `mix-render-${jobId.slice(0, 8)}.wav`;
    const rawMixPath = await writeBinary(jobId, rawMixName, wavBytes);

    exporterBridge.sendProgress({
      jobId,
      progress: {
        phase: 'normalizing',
        message: 'Normalizing stereo mix…',
        progress: 0.82
      }
    });

    const outExt = fmt === 'mp3' ? 'mp3' : fmt === 'flac' ? 'flac' : 'wav';
    const suggestedOut = `${masterBase}.${outExt}`;
    const outPathMix = siblingExportPath(rawMixPath, suggestedOut);

    const codec: 'mp3' | 'wav24' | 'flac' = fmt === 'mp3' ? 'mp3' : fmt === 'flac' ? 'flac' : 'wav24';
    const targetLufs =
      options.masterTargetLufs === undefined ? DEFAULT_MASTER_TARGET_LUFS : options.masterTargetLufs;
    const argv = loudnormStereoMixArgs(rawMixPath, outPathMix, codec, targetLufs);
    const run = await runJobFfmpeg(jobId, argv, [rawMixPath]);

    masterMeasuredLufs = parseLoudnormInputIntegrated(run.stderr);

    if (run.exitCode !== 0) {
      throw new Error(run.stderr.trim().slice(-400) || `FFmpeg failed (${run.exitCode}).`);
    }

    files.push(outPathMix);

    exporterBridge.sendProgress({
      jobId,
      progress: {
        phase: 'writing_files',
        message: `Wrote stereo mix (${outExt.toUpperCase()})`,
        progress: 0.96
      }
    });
  }

  return {
    success: true,
    files,
    ...(typeof masterMeasuredLufs === 'number'
      ? {
          masterMeasuredLufs,
          ...(options.masterTargetLufs === null
            ? {}
            : {
                masterTargetLufs:
                  options.masterTargetLufs === undefined
                    ? DEFAULT_MASTER_TARGET_LUFS
                    : options.masterTargetLufs
              })
        }
      : {})
  };
}

exporterBridge.sendReady();

exporterBridge.onStart((req) => {
  void runExport(req)
    .then((result) => {
      exporterBridge.sendComplete({
        jobId: req.jobId,
        result
      });
    })
    .catch((error: unknown) => {
      exporterBridge.sendError(
        req.jobId,
        error instanceof Error ? error.message : 'Export failed unexpectedly.'
      );
    });
});
