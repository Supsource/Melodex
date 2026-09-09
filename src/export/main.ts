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
import { clamp, dbToGain } from '@common/audioRender';
import { createMasterBus, applyProjectMasterReference } from '@/audio/masterBus';
import { buildAuxBusesInContext, connectTrackSendsInContext } from '@/audio/mixerGraph';
import { createDynamicTrackFxChain } from '@/audio/effectsChain';
import { defaultAuxBuses } from '@common/mixerSends';
import { isNeuralDrumTrack, startDrumStemSource } from '../services/neuralRender/drumStem';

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

function renderOfflineWithTimeout(
  callback: () => Promise<void> | void,
  duration: number,
  channels: number,
  sampleRate: number,
  timeoutMs: number
): Promise<InstanceType<typeof Tone.Buffer>> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(new Error(`Offline render timed out after ${timeoutMs}ms (duration=${duration.toFixed(2)}s)`));
    }, timeoutMs);

    Tone.Offline(callback as never, duration, channels, sampleRate)
      .then((result) => {
        window.clearTimeout(timeoutId);
        resolve(result as InstanceType<typeof Tone.Buffer>);
      })
      .catch((error) => {
        window.clearTimeout(timeoutId);
        reject(error);
      });
  });
}

async function renderOfflineBufferManualFallback(
  project: MusicProject,
  tracks: Track[]
): Promise<AudioBuffer> {
  const renderDuration = barsToSeconds(getProjectLength(project), project.bpm) + EXPORT_TAIL_SECONDS;
  const frameCount = Math.ceil(renderDuration * SAMPLE_RATE);
  // Timeout must scale with duration – 83s project with 3677162 frames needs ~30-60s to render offline on modest CPU.
  // Previously fixed 20s was too short and caused "Manual OfflineAudioContext.startRendering timed out after 20000ms (frames=3677162)"
  const manualTimeoutMs = Math.max(60_000, Math.ceil(renderDuration * 2000) + 20_000);
  console.info('[Export] manual fallback render start', {
    renderDuration,
    frameCount,
    trackCount: tracks.length,
    manualTimeoutMs
  });
  const offlineCtx = new OfflineAudioContext(2, frameCount, SAMPLE_RATE);
  console.info('[Export] OfflineAudioContext created', {
    sampleRate: offlineCtx.sampleRate,
    length: offlineCtx.length
  });

  // Phase 1 (export parity): fallback synths still hit the same mix path as
  // playback — insert FX, aux sends, then master (limiter / soft-clip).
  const exportMaster = createMasterBus(offlineCtx);
  applyProjectMasterReference(exportMaster, offlineCtx, project);
  const exportAuxes = buildAuxBusesInContext(
    offlineCtx,
    project.auxBuses ?? defaultAuxBuses(),
    exportMaster.input
  );

  const trackGains = new Map<string, GainNode>();
  for (const track of tracks) {
    const gain = offlineCtx.createGain();
    const linear = clamp(dbToGain(track.volume), 0.05, 2.0);
    gain.gain.value = linear;

    const fxChain = createDynamicTrackFxChain(
      offlineCtx as unknown as AudioContext,
      () => project.bpm,
      track.insertFx
    );

    try {
      const panner = offlineCtx.createStereoPanner();
      panner.pan.value = clamp(track.pan, -1, 1);
      panner.connect(fxChain.input);
      fxChain.output.connect(gain);
      gain.connect(exportMaster.input);
      (gain as unknown as { __fxIn?: AudioNode }).__fxIn = panner;
    } catch {
      fxChain.output.connect(gain);
      gain.connect(exportMaster.input);
      (gain as unknown as { __fxIn?: AudioNode }).__fxIn = fxChain.input;
    }

    trackGains.set(track.id, gain);
    connectTrackSendsInContext(
      offlineCtx,
      { voiceGain: gain, sendGains: new Map<string, GainNode>() } as never,
      track.sends,
      exportAuxes
    );
  }
  console.info('[Export] manual track gains created', { count: trackGains.size, auxCount: exportAuxes.size });

  let scheduledNotes = 0;
  const isDrumTrack = (track: Track) =>
    ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion', 'perc'].includes(track.type as string) ||
    (track.instrumentId ?? '').toLowerCase().includes('drum');

  for (const track of tracks) {
    const trackGain = trackGains.get(track.id);
    if (!trackGain) continue;
    const fxIn = (trackGain as unknown as { __fxIn?: AudioNode }).__fxIn;
    const outNode: AudioNode = fxIn ?? trackGain;

    if (isNeuralDrumTrack(track)) {
      startDrumStemSource(offlineCtx, project, track, outNode, 0, 0);
      continue;
    }

    for (const clip of track.midiData?.clips ?? []) {
      const t0 = clipStart0(clip);
      for (const note of resolveClipNotes(clip, project)) {
        const attackBars = t0 + ticksToBars(note.startTick);
        const releaseBars = attackBars + ticksToBars(note.durationTicks);
        const attackSec = barsToSeconds(attackBars, project.bpm);
        const releaseSec = barsToSeconds(releaseBars, project.bpm);
        const durSec = Math.max(0.05, releaseSec - attackSec);
        const freq = 440 * Math.pow(2, (note.pitch - 69) / 12);
        const vel = Math.max(0.02, Math.min(1, note.velocity / 127));
        const isDrum = isDrumTrack(track);
        const midi = note.pitch;

        // Create per-note nodes in offlineCtx – all same context
        if (isDrum) {
          const osc = offlineCtx.createOscillator();
          const gain = offlineCtx.createGain();
          const filter = offlineCtx.createBiquadFilter();
          const isKick = midi <= 37;
          const isSnare = midi === 38 || midi === 40;
          const isHat = midi === 42 || midi === 44 || midi === 46;
          osc.type = isHat ? 'square' : 'sine';
          const startFreq = isKick ? 120 : isSnare ? 180 : Math.max(300, freq);
          osc.frequency.setValueAtTime(startFreq, attackSec);
          const endFreq = isKick ? 48 : isSnare ? 110 : Math.max(180, freq * 0.6);
          osc.frequency.exponentialRampToValueAtTime(endFreq, attackSec + 0.12);
          filter.type = isHat ? 'highpass' : 'lowpass';
          filter.frequency.value = isHat ? 7000 : isSnare ? 1800 : 900;
          gain.gain.setValueAtTime(0.0001, attackSec);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.02, vel), attackSec + 0.004);
          gain.gain.exponentialRampToValueAtTime(0.0001, attackSec + (isHat ? 0.07 : isKick ? 0.28 : 0.16));
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(outNode);
          osc.start(attackSec);
          osc.stop(attackSec + 0.35);
        } else {
          const osc = offlineCtx.createOscillator();
          const osc2 = offlineCtx.createOscillator();
          const gain = offlineCtx.createGain();
          const filter = offlineCtx.createBiquadFilter();
          // Simple category-based timbre
          const isBass = track.type === 'bass' || track.type === 'sub_bass';
          const isPad = track.type === 'pads' || track.type === 'strings' || track.type === 'ambient_pad';
          osc.type = isBass ? 'sawtooth' : isPad ? 'sine' : 'triangle';
          osc2.type = isBass ? 'square' : isPad ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, attackSec);
          osc2.frequency.setValueAtTime(freq * 1.002, attackSec);
          filter.type = 'lowpass';
          const filterFreq = isBass ? 1200 : isPad ? 2800 : 3600;
          filter.frequency.setValueAtTime(filterFreq * (0.5 + vel * 0.5), attackSec);
          filter.frequency.exponentialRampToValueAtTime(filterFreq * 0.4, attackSec + (isPad ? 2.0 : 0.5));
          const attackTime = isPad ? 0.15 : isBass ? 0.01 : 0.02;
          const decayTime = isPad ? 0.5 : 0.15;
          const sustainLevel = isPad ? vel * 0.6 : vel * 0.45;
          gain.gain.setValueAtTime(0.0001, attackSec);
          gain.gain.linearRampToValueAtTime(Math.max(0.02, vel * 0.7), attackSec + attackTime);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.005, sustainLevel), attackSec + attackTime + decayTime);
          gain.gain.exponentialRampToValueAtTime(0.0001, releaseSec + (isPad ? 0.8 : 0.15));
          osc.connect(filter);
          osc2.connect(filter);
          filter.connect(gain);
          gain.connect(outNode);
          osc.start(attackSec);
          osc2.start(attackSec);
          const stopAt = releaseSec + (isPad ? 0.8 : 0.15) + 0.05;
          osc.stop(stopAt);
          osc2.stop(stopAt);
        }
        scheduledNotes += 1;
      }
    }
  }
  console.info('[Export] manual scheduled notes', { scheduledNotes });

  console.info('[Export] starting manual OfflineAudioContext.startRendering', { manualTimeoutMs });
  const renderedBuffer = await new Promise<AudioBuffer>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(new Error(`Manual OfflineAudioContext.startRendering timed out after ${manualTimeoutMs}ms (frames=${frameCount})`));
    }, manualTimeoutMs);
    offlineCtx
      .startRendering()
      .then((buffer) => {
        window.clearTimeout(timeoutId);
        resolve(buffer);
      })
      .catch((error) => {
        window.clearTimeout(timeoutId);
        reject(error);
      });
  });
  console.info('[Export] manual startRendering done', {
    length: renderedBuffer.length,
    duration: renderedBuffer.duration
  });
  return renderedBuffer;
}

async function renderOfflineBuffer(project: MusicProject, tracks: Track[]): Promise<AudioBuffer> {
  const renderDuration = barsToSeconds(getProjectLength(project), project.bpm) + EXPORT_TAIL_SECONDS;
  console.info('[Export] renderOfflineBuffer start', {
    trackCount: tracks.length,
    trackNames: tracks.map((t) => t.name),
    bpm: project.bpm,
    renderDuration,
    projectLengthBars: getProjectLength(project)
  });

  // Check offline worklet support once per render; if not supported, skip worklet entirely.
  const offlineWorkletSupported = supportsOfflineAudioWorklet();
  console.info('[Export] offline worklet support', { offlineWorkletSupported });
  if (!offlineWorkletSupported) {
    console.warn('[Export] OfflineAudioWorklet not supported in this environment — will use fallback synths');
  }

  const OFFLINE_TIMEOUT_MS = Math.max(45_000, Math.ceil(renderDuration * 1500) + 20_000);

  const tryRender = async (useSoundfont: boolean): Promise<AudioBuffer> => {
    console.info('[Export] tryRender start', { useSoundfont, renderDuration });
    const globalScope = window as unknown as { __MELODEX_USE_SOUNDFONT?: boolean };
    const previousFlag = globalScope.__MELODEX_USE_SOUNDFONT;
    if (useSoundfont) {
      delete globalScope.__MELODEX_USE_SOUNDFONT;
    } else {
      globalScope.__MELODEX_USE_SOUNDFONT = false;
    }

    try {
      const rendered = await renderOfflineWithTimeout(
        async () => {
          console.info('[Export] Tone.Offline callback start', { useSoundfont });
          const rawContext = Tone.getContext().rawContext as unknown as BaseAudioContext;
          const destination = (rawContext as unknown as { destination: AudioNode }).destination;
          const transport = Tone.getTransport();
          console.info('[Export] rawContext', {
            type: rawContext.constructor.name,
            sampleRate: (rawContext as unknown as { sampleRate: number }).sampleRate,
            // @ts-ignore
            state: (rawContext as unknown as { state: string }).state,
            currentTime: rawContext.currentTime
          });

          // Build voices in the offline context so all nodes share the same context.
          console.info('[Export] building voice map');
          const voices = await buildVoiceMap(project, tracks, destination, true, rawContext);
          console.info('[Export] voice map built', { voiceCount: voices.size });

          console.info('[Export] preparing instruments');
          await Promise.all([...voices.values()].map((voice) => prepareVoiceInstrument(voice, rawContext)));
          console.info('[Export] instruments prepared', {
            kinds: [...voices.values()].map((v) => `${v.trackType}:${v.kind}`)
          });

          // Phase 1 (export parity): build a per-context master bus AND per-context
          // aux-bus network, then route voices through them. Previously voices
          // connected straight to `destination`, so the exported audio bypassed
          // both the master bus and the aux (reverb / delay) sends entirely —
          // the mixer settings the user heard live were silently missing from
          // the file. Insert-FX chains ride with the voice because they are
          // built inside `createTrackVoice` from `track.insertFx`.
          const exportMaster = createMasterBus(rawContext);
          applyProjectMasterReference(exportMaster, rawContext, project);
          const exportAuxes = buildAuxBusesInContext(
            rawContext,
            project.auxBuses ?? defaultAuxBuses(),
            exportMaster.input
          );
          console.info('[Export] created per-context master + aux buses', {
            auxCount: exportAuxes.size
          });

          console.info('[Export] wiring voices to export master bus');
          await wireVoicesToDestination(voices, exportMaster.input, rawContext);
          // Wire per-track sends into the offline-context aux buses.
          for (const track of tracks) {
            const voice = voices.get(track.id);
            if (!voice) continue;
            connectTrackSendsInContext(rawContext, voice, track.sends, exportAuxes);
          }
          console.info('[Export] voices wired');

          transport.cancel();
          transport.position = 0;
          transport.bpm.value = project.bpm;
          console.info('[Export] transport reset', { bpm: project.bpm });

          let scheduledNotes = 0;
          for (const track of tracks) {
            const voice = voices.get(track.id);

            if (!voice) {
              continue;
            }

            if (isNeuralDrumTrack(track) && voice.panNode) {
              startDrumStemSource(rawContext, project, track, voice.panNode, 0, 0);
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
                scheduledNotes += 1;
              }
            }
          }
          console.info('[Export] scheduled notes', { scheduledNotes });

          transport.start(0);
          console.info('[Export] transport started');
        },
        renderDuration,
        2,
        SAMPLE_RATE,
        OFFLINE_TIMEOUT_MS
      );

      console.info('[Export] Tone.Offline completed', { useSoundfont });
      const audioBuffer = rendered.get();
      console.info('[Export] audioBuffer', {
        hasBuffer: !!audioBuffer,
        length: audioBuffer?.length,
        duration: audioBuffer?.duration,
        numberOfChannels: audioBuffer?.numberOfChannels
      });
      if (!audioBuffer) {
        throw new Error('Offline renderer returned an empty audio buffer.');
      }
      console.info('[Export] tryRender success', { useSoundfont });
      return audioBuffer;
    } catch (error) {
      console.error('[Export] tryRender failed', { useSoundfont, error });
      throw error;
    } finally {
      if (previousFlag === undefined) {
        delete globalScope.__MELODEX_USE_SOUNDFONT;
      } else {
        globalScope.__MELODEX_USE_SOUNDFONT = previousFlag;
      }
    }
  };

  // If offline worklet is not supported, go straight to manual fallback (no Tone.Offline)
  if (!offlineWorkletSupported) {
    console.warn('[Export] Skipping soundfont attempt (unsupported), using manual fallback');
    return await renderOfflineBufferManualFallback(project, tracks);
  }

  const firstAttemptUseSoundfont = true;
  try {
    return await tryRender(firstAttemptUseSoundfont);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Export] first attempt (soundfont/Tone) failed', { message });
    const isWorkletFailure =
      /AudioWorklet|worklet|Initializing AudioWorklet|audio worklet|Could not create the audio worklet|Offline render timed out/i.test(
        message
      );

    if (isWorkletFailure) {
      console.warn('[Export] Soundfont path failed, retrying with manual fallback synths (direct OfflineAudioContext)', {
        error: message
      });
      // Retry with manual fallback which bypasses Tone entirely and uses pure WebAudio
      return await renderOfflineBufferManualFallback(project, tracks);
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
