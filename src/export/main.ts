import { defaultInstrumentForTrackType } from '@common/audio';
import { barsToSeconds, clamp, dbToGain, exportStemFileBase, getAudibleTracks, transportTimeToSeconds } from '@common/audioRender';
import { resolveClipNotes } from '@common/patterns';
import {
  DEFAULT_MASTER_TARGET_LUFS,
  loudnormStereoMixArgs,
  parseLoudnormInputIntegrated,
  resolveMasterTargetLufs
} from '@common/exportLufs';
import { buildRenderSchedule, getProjectContentDurationSeconds } from '@common/renderSchedule';
import { getTrackClips } from '@common/tracks';
import { PACKAGED_EXPORT_WAV_ONLY } from '@common/desktopRelease';
import type { ExportProjectOptions, ExportProjectResult, ExportRendererRequest, ExportRunFffmpegRequest, MusicProject, Track } from '@common/types';
import { hasPlayableContent, trackHasExportableMixContent } from '@common/playback';
import {
  buildVoiceMap,
  scaleVoiceNoteVelocity,
  triggerVoiceAttack,
  triggerVoiceRelease,
  voiceReleaseEventTime
} from '@/services/audioGraph';
import { resolveSoundfontPatch } from '../audio/engine/instrumentManager';
import {
  loadSoundBankBytes,
  midiVelocity,
  MIN_SCHEDULE_AHEAD_SECONDS
} from '../audio/engine/soundfontEngine';
import { soundfontExportRendererId } from '../audio/engine/soundBanks';
import {
  bankOffsetForId,
  EXPORT_SOUNDFONT_SAMPLE_RATE,
  isExportSynthFallbackAllowed,
  formatExportErrorDetail,
  renderSoundfontChannelBuffers,
  soundfontExportError
} from '../audio/engine/soundfontOfflineRender';
import { createMasterBus, applyProjectMasterReference } from '@/audio/masterBus';
import { buildAuxBusesInContext, connectTrackSendsInContext } from '@/audio/mixerGraph';
import { createDynamicTrackFxChain } from '@/audio/effectsChain';
import { defaultAuxBuses } from '@common/mixerSends';

function exportCanUseFfmpeg(options: ExportProjectOptions): boolean {
  return options.ffmpegAvailable === true;
}

const SAMPLE_RATE = EXPORT_SOUNDFONT_SAMPLE_RATE;
const EXPORT_TAIL_SECONDS = 1.5;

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
    getTrackClips(track).some(
      (clip) => !clip.muted && clip.kind !== 'audio' && resolveClipNotes(clip, project).length > 0
    )
  );
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/** Place `kind: 'audio'` clips on the offline mix at their timeline position. */
async function scheduleAudioClips(
  offlineCtx: OfflineAudioContext,
  project: MusicProject,
  tracks: Track[],
  destination: AudioNode
): Promise<number> {
  let scheduled = 0;

  for (const track of tracks) {
    const clips = getTrackClips(track).filter(
      (clip) => clip.kind === 'audio' && Boolean(clip.audioSource) && !clip.muted
    );
    if (clips.length === 0) {
      continue;
    }

    const trackGain = offlineCtx.createGain();
    trackGain.gain.value = clamp(dbToGain(track.volume), 0, 4);
    const panner = offlineCtx.createStereoPanner();
    panner.pan.value = clamp(track.pan, -1, 1);
    trackGain.connect(panner);
    panner.connect(destination);

    for (const clip of clips) {
      const bytes = await window.electron?.audio.readAudioFile(clip.audioSource!);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error(`Could not read audio for "${track.name}".`);
      }
      const decoded = await offlineCtx.decodeAudioData(toArrayBuffer(bytes));
      const source = offlineCtx.createBufferSource();
      source.buffer = decoded;
      const clipGain = offlineCtx.createGain();
      clipGain.gain.value = clip.gainDb != null ? dbToGain(clip.gainDb) : 1;
      source.connect(clipGain);
      clipGain.connect(trackGain);

      const startSec = barsToSeconds(Math.max(0, clip.startBar - 1), project.bpm);
      const offsetSec = Math.max(0, clip.audioOffsetSec ?? 0);
      const durationSec =
        clip.audioDurationSec != null && clip.audioDurationSec > 0
          ? clip.audioDurationSec
          : barsToSeconds(Math.max(clip.lengthBars, clip.length ?? 0), project.bpm);
      source.start(startSec, offsetSec, durationSec);
      scheduled += 1;
    }
  }

  return scheduled;
}

function siblingExportPath(absPath: string, fileName: string): string {
  const sep = absPath.includes('\\') ? '\\' : '/';
  const dirEnd = Math.max(absPath.lastIndexOf('/'), absPath.lastIndexOf('\\'));
  const dir = dirEnd >= 0 ? absPath.slice(0, dirEnd) : absPath;
  return `${dir}${sep}${fileName}`;
}

function startOfflineRendering(
  offlineCtx: OfflineAudioContext,
  timeoutMs: number
): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(
        new Error(
          `OfflineAudioContext.startRendering timed out after ${timeoutMs}ms (frames=${offlineCtx.length})`
        )
      );
    }, timeoutMs);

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
}

async function renderOfflineBufferManualFallback(
  project: MusicProject,
  tracks: Track[]
): Promise<AudioBuffer> {
  const renderDuration = getProjectContentDurationSeconds(project) + EXPORT_TAIL_SECONDS;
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

  const debugSchedule = buildRenderSchedule(project);
  const debugTrackIds = new Set(tracks.map((track) => track.id));
  for (const event of debugSchedule.notes) {
    if (!debugTrackIds.has(event.trackId)) continue;
    const track = tracks.find((row) => row.id === event.trackId);
    const trackGain = trackGains.get(event.trackId);
    if (!track || !trackGain) continue;
    const fxIn = (trackGain as unknown as { __fxIn?: AudioNode }).__fxIn;
    const outNode: AudioNode = fxIn ?? trackGain;
    const attackSec = event.attackSeconds;
    const releaseSec = event.releaseSeconds;
    const note = event.note;
    const freq = 440 * Math.pow(2, (note.pitch - 69) / 12);
    const vel = Math.max(0.02, Math.min(1, note.velocity / 127));
    const isDrum = isDrumTrack(track);
    const midi = note.pitch;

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
  const renderDuration = getProjectContentDurationSeconds(project) + EXPORT_TAIL_SECONDS;
  const frameCount = Math.ceil(renderDuration * SAMPLE_RATE);
  const mixTimeoutMs = Math.max(60_000, Math.ceil(renderDuration * 2000) + 20_000);

  console.info('[Export] renderOfflineBuffer start', {
    trackCount: tracks.length,
    trackNames: tracks.map((t) => t.name),
    bpm: project.bpm,
    renderDuration,
    frameCount,
    contentEndBar0: buildRenderSchedule(project).contentEndBar0
  });

  if (isExportSynthFallbackAllowed()) {
    console.warn('[Export] Debug synth fallback enabled via __MELODEX_EXPORT_ALLOW_SYNTH_FALLBACK');
    return await renderOfflineBufferManualFallback(project, tracks);
  }

  try {
    const offlineCtx = new OfflineAudioContext(2, frameCount, SAMPLE_RATE);
    console.info('[Export] native OfflineAudioContext created', {
      sampleRate: offlineCtx.sampleRate,
      length: offlineCtx.length
    });

    const voices = await buildVoiceMap(project, tracks, offlineCtx.destination, true, offlineCtx);
    const exportMaster = createMasterBus(offlineCtx);
    applyProjectMasterReference(exportMaster, offlineCtx, project);
    const exportAuxes = buildAuxBusesInContext(
      offlineCtx,
      project.auxBuses ?? defaultAuxBuses(),
      exportMaster.input
    );

    const soundfontTracks: Track[] = [];
    const schedule = buildRenderSchedule(project);
    const trackIds = new Set(tracks.map((track) => track.id));

    for (const track of tracks) {
      if (!tracksWithMidi([track], project).length) {
        continue;
      }
      const voice = voices.get(track.id);
      if (!voice) {
        continue;
      }
      // MIDI tracks always render through the SoundFont host. neural:/sampled:/synth:
      // tags are live playback selectors; live neural drums currently play MIDI, and
      // Tone/sample nodes cannot connect onto native OfflineAudioContext.
      soundfontTracks.push(track);

      voice.voiceGain.disconnect();
      voice.voiceGain.connect(exportMaster.input);
      connectTrackSendsInContext(offlineCtx, voice, track.sends, exportAuxes);
    }

    if (soundfontTracks.length > 0) {
      const channelConfigs = [];
      const configuredChannels = new Set<number>();
      for (const track of soundfontTracks) {
        const voice = voices.get(track.id);
        if (!voice) {
          continue;
        }
        const exportRendererId = soundfontExportRendererId(voice.rendererId ?? track.rendererId);
        const patch = resolveSoundfontPatch(voice.instrumentId, {
          channel: voice.channel,
          trackType: voice.trackType,
          ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {}),
          ...(exportRendererId ? { rendererId: exportRendererId } : {})
        });
        channelConfigs.push({
          channel: voice.channel,
          programNumber: patch.programNumber,
          isPercussion: patch.isPercussion,
          bankOffset: bankOffsetForId(patch.soundBankId)
        });
        configuredChannels.add(voice.channel);
      }

      const notes = [];
      for (const event of schedule.notes) {
        if (!trackIds.has(event.trackId)) {
          continue;
        }
        const voice = voices.get(event.trackId);
        if (!voice || !soundfontTracks.some((track) => track.id === event.trackId)) {
          continue;
        }
        const linear = scaleVoiceNoteVelocity(event.note, voice.velocityScale, 1);
        if (linear <= 0) {
          continue;
        }
        notes.push({
          channel: voice.channel,
          midiNote: event.note.pitch,
          velocity: midiVelocity(Math.max(0.05, linear)),
          attackSeconds: Math.max(
            MIN_SCHEDULE_AHEAD_SECONDS,
            transportTimeToSeconds(event.transportAttack, project.bpm)
          ),
          releaseSeconds: Math.max(
            MIN_SCHEDULE_AHEAD_SECONDS,
            voiceReleaseEventTime(
              event.note,
              transportTimeToSeconds(event.transportRelease, project.bpm)
            )
          )
        });
      }

      console.info('[Export] rendering SoundFont host', {
        soundfontTracks: soundfontTracks.length,
        channels: configuredChannels.size,
        notes: notes.length
      });

      const channelBuffers = await renderSoundfontChannelBuffers({
        totalFrames: frameCount,
        sampleRate: SAMPLE_RATE,
        channels: channelConfigs,
        notes,
        loadBankBytes: loadSoundBankBytes
      });

      for (const track of soundfontTracks) {
        const voice = voices.get(track.id);
        if (!voice?.panNode) {
          throw soundfontExportError(`track "${track.name}" is missing mixer pan node.`);
        }
        const pair = channelBuffers[voice.channel];
        if (!pair?.[0] || !pair[1]) {
          throw soundfontExportError(`missing stereo buffer for MIDI channel ${voice.channel}.`);
        }
        const audioBuffer = offlineCtx.createBuffer(2, frameCount, SAMPLE_RATE);
        audioBuffer.getChannelData(0).set(pair[0]);
        audioBuffer.getChannelData(1).set(pair[1]);
        const source = offlineCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(voice.panNode);
        source.start(0);
      }
    }

    const scheduledAudioClips = await scheduleAudioClips(
      offlineCtx,
      project,
      tracks,
      exportMaster.input
    );
    if (soundfontTracks.length === 0 && scheduledAudioClips === 0) {
      throw new Error('No audible track data is available for export.');
    }

    for (const event of schedule.notes) {
      if (!trackIds.has(event.trackId)) {
        continue;
      }
      const voice = voices.get(event.trackId);
      if (!voice || voice.kind !== 'synthesized') {
        continue;
      }
      const attack = Math.max(
        MIN_SCHEDULE_AHEAD_SECONDS,
        transportTimeToSeconds(event.transportAttack, project.bpm)
      );
      const release = Math.max(
        MIN_SCHEDULE_AHEAD_SECONDS,
        transportTimeToSeconds(event.transportRelease, project.bpm)
      );
      triggerVoiceAttack(voice, event.note, project.bpm, attack);
      triggerVoiceRelease(voice, event.note, release);
    }

    const renderedBuffer = await startOfflineRendering(offlineCtx, mixTimeoutMs);
    console.info('[Export] native startRendering done', {
      length: renderedBuffer.length,
      duration: renderedBuffer.duration
    });
    return renderedBuffer;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Export cannot reproduce playback instruments:')) {
      throw error;
    }
    throw soundfontExportError(formatExportErrorDetail(error));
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

async function runExport(request: ExportRendererRequest): Promise<ExportProjectResult> {
  const { jobId, options, project } = request;

  if (!hasPlayableContent(project)) {
    throw new Error('No clips to export yet. Generate music or add MIDI notes first.');
  }

  const audible = activeTracksForExport(project);
  const mixTracks = audible.filter((track) => trackHasExportableMixContent(track, project));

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
          if (!exportCanUseFfmpeg(options)) {
            throw new Error(PACKAGED_EXPORT_WAV_ONLY);
          }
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

    if (!exportCanUseFfmpeg(options)) {
      exporterBridge.sendProgress({
        jobId,
        progress: {
          phase: 'writing_files',
          message: 'Writing stereo mix (WAV 24-bit)…',
          progress: 0.82
        }
      });
      const mixPath = await writeBinary(jobId, `${masterBase}.wav`, wavBytes);
      files.push(mixPath);
      exporterBridge.sendProgress({
        jobId,
        progress: {
          phase: 'writing_files',
          message: 'Wrote stereo mix (WAV)',
          progress: 0.96
        }
      });
    } else {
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
      const targetLufs = resolveMasterTargetLufs(options.masterTargetLufs);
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
