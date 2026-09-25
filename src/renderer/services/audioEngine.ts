import * as Tone from 'tone';

import { defaultInstrumentForTrackType } from '@common/audio';
import {
  barsToSeconds,
  barsToTransportTime,
  barsToTransportTimeWithMeter,
  beatsPerBarFromProject,
  audioClipPlaybackGain,
  clamp,
  dbToGain,
  transportTimeToSeconds
} from '@common/audioRender';
import { getClipLength, getProjectContentEndBar0, getProjectLength } from '@common/project';
import { attackReleaseBarsInClipWindow } from '@common/midiSchedule';
import { clipStart0, filterValidNotes } from '@common/midiViewLayout';
import { uniquifyNoteIds } from '@common/clips';
import { getTrackClips } from '@common/tracks';
import { resolveClipNotes } from '@common/patterns';
import { isFileAudioSource, isLegacyStemAudioTrack, trackHasAudioClips } from '@common/playback';
import { buildRenderSchedule } from '@common/renderSchedule';
import { shouldPublishPlayheadToStore } from './playheadClock';
import {
  barsFromTransportSeconds,
  captureLiveSeekAnchor,
  captureTransportClockAnchor,
  transportSecondsFromAnchor,
  type TransportClockAnchor,
} from './transportClockAnchor';
import type {
  AudioEngineMode,
  AudioInstrumentId,
  AudioPlaybackState,
  MidiClip,
  MidiNoteEvent,
  MusicProject,
  Track
} from '@common/types';
import { PROJECT_VERSION } from '@common/types';
import { isInstrumentId } from '../../audio/instruments/instrumentRegistry';
import { getMasterBus, applyProjectMasterReference, ensureMasterOutput } from '../audio/masterBus';
import type { DynamicTrackFxChain } from '../audio/effectsChain';
import { getNativeAudioContext, getToneTransport, resumeNativeAudioContext, peekNativeAudioContext } from '../../audio/engine/audioContext';
import { instrumentManager } from '../../audio/engine/instrumentManager';
import { midiVelocity, soundfontEngine, type SoundfontMidiTimelineEvent } from '../../audio/engine/soundfontEngine';
import { transportPositionToBars } from '@common/timeCoordinates';
import { applySidechainDuck, buildVoiceMap, disposeVoice, peekResolvedInstrument, prepareVoiceInstrument, rampTrackVoiceGain, rampTrackVoiceGainsToSilence, scaleVoiceNoteVelocity, setTrackVoiceGainAtTime, setTrackVoicePan, shouldRewireVoicesOnPlay, shouldScheduleProjectOnPlay, TRACK_VOICE_SILENCE_GAIN, trackVoiceLinearGainForTrack, triggerVoiceAttack, triggerVoiceRelease, voiceReleaseEventTime, voiceVelocityScaleForTrack, wireVoicesToMasterBus, type TrackVoice } from './audioGraph';
import { connectTrackSends } from '../audio/mixerGraph';
import { sampleAutomationLane, ticksToSeconds, volumeUnitToGain, filterUnitToHz } from '../../common/automation';
import { PPQ } from '@common/types';
import { getDesktopApi } from '../lib/ipc';
import { startDrumStemSource } from '../../services/neuralRender/drumStem';

const LIBRARY_PREVIEW_TRACK_ID = '__library_preview__';
const LIBRARY_PREVIEW_CLIP_ID = 'library-preview';

function voiceMode(voices: Iterable<TrackVoice>): AudioEngineMode {
  void voices;
  return 'soundfont';
}

function appendSoundfontTimelineEvents(
  events: SoundfontMidiTimelineEvent[],
  voice: TrackVoice,
  note: MidiNoteEvent,
  attackSeconds: number,
  releaseSeconds: number,
  trackGain: number
): boolean {
  if (voice.kind !== 'soundfont') {
    return false;
  }
  const velocity = scaleVoiceNoteVelocity(note, voice.velocityScale, trackGain);
  if (velocity <= 0) {
    return false;
  }
  events.push({
    t: Math.max(0, attackSeconds),
    on: 1,
    ch: voice.channel,
    midi: note.pitch,
    vel: midiVelocity(Math.max(0.05, velocity))
  });
  events.push({
    t: Math.max(0, voiceReleaseEventTime(note, releaseSeconds)),
    on: 0,
    ch: voice.channel,
    midi: note.pitch
  });
  return true;
}

class AudioEngine {
  private voices = new Map<string, TrackVoice>();

  /** True while pause/stop has ducked per-track voiceGain. Restored on play, not via master mute. */
  private playbackSilenced = false;

  /** Arrangement voices are already connected to the master bus; pause-resume must not rebuild FX. */
  private voiceGraphWired = false;

  private audioPlayers = new Map<string, Tone.Player>();

  /** Linear gain nodes for file-backed clips, keyed like `audioPlayers`. */
  private audioOutputGains = new Map<string, { node: Tone.Gain; clipGainDb?: number }>();

  private neuralBufferSources: AudioBufferSourceNode[] = [];

  private audioBufferCache = new Map<string, AudioBuffer>();

  private trackInstrumentOverrides = new Map<string, AudioInstrumentId>();

  private trackGainMap = new Map<string, number>();

  private scheduledEventIds: number[] = [];

  private soundfontNoteCount = 0;

  private playheadInterval: number | null = null;

  private playheadRafId: number | null = null;

  private contentEndEventId: number | null = null;
  private playheadPublishAt = 0;

  private lastClockAnchor: TransportClockAnchor | null = null;

  /** Blocks the Transport `start` listener while seek pause/start so it cannot recapture a stale getter. */
  private ignoreTransportClockCapture = false;

  private state: AudioPlaybackState = {
    isReady: false,
    isPlaying: false,
    isInitializing: false,
    isLoadingVoices: false,
    engineMode: 'soundfont',
    currentPlayhead: 0,
    currentTimeSeconds: 0,
    playbackMode: 'arrangement'
  };

  private subscribers = new Set<(state: AudioPlaybackState) => void>();

  private readonly transport = getToneTransport();

  private currentProject: MusicProject | null = null;

  private proposalPreviewActive = false;

  private arrangementProject: MusicProject | null = null;

  private startingProposalPlayback = false;

  /** When set, the transport plays only this clip; length is 0..clip length (bars) from transport 0. */
  private clipPreview: { trackId: string; clipId: string } | null = null;

  private clipPreviewEndBars: number | null = null;

  /** Reused SoundFont voice for MIDI library audition — never stored in `voices`. */
  private libraryPreviewVoice: TrackVoice | null = null;

  private libraryPreviewInstrumentId: string | null = null;

  private loopPlaybackEnabled = false;

  private loopStartBar = 1;

  private loopEndBar = 9;

  private metronomeEnabled = false;
  private metronomeSynth: Tone.Synth | null = null;
  private metronomeEventId: number | null = null;
  private countInEnabled = false;

  private initialized = false;

  private loadToken = 0;

  private transportWatchdogId: number | null = null;

  private scheduledCallbackCounter = 0;

  private masterAnalyserL: AnalyserNode | null = null;

  private masterAnalyserR: AnalyserNode | null = null;

  private clearErrorState(): AudioPlaybackState {
    const { error: _error, ...nextState } = this.state;
    return nextState;
  }

  private resolveTrackInstrument(track: Track): AudioInstrumentId {
    return (
      track.instrumentId ??
      this.trackInstrumentOverrides.get(track.id) ??
      defaultInstrumentForTrackType(track.type)
    );
  }

  private calculateTrackGain(track: Track, project: MusicProject): number {
    const hasSolo = project.tracks.some((t) => t.solo);

    if (track.muted) {
      return 0;
    }

    if (hasSolo && !track.solo) {
      return 0;
    }

    // Volume is in dB — convert to linear gain for the velocity multiplier.
    // The voiceGain node already handles the actual audio-graph attenuation,
    // so this only gates mute/solo. Return 1.0 for active tracks.
    return 1.0;
  }

  private async buildTrackVoices(project: MusicProject): Promise<Map<string, TrackVoice>> {
    const tracks = project.tracks.map((track) => ({
      ...track,
      instrumentId: this.resolveTrackInstrument(track)
    }));

    return buildVoiceMap(project, tracks);
  }

  private async buildSingleTrackVoice(project: MusicProject, track: Track): Promise<TrackVoice | null> {
    const resolved: Track = {
      ...track,
      instrumentId: this.resolveTrackInstrument(track)
    };
    const voices = await buildVoiceMap(project, [resolved]);
    return voices.get(track.id) ?? null;
  }

  private async buildPreferredVoices(project: MusicProject): Promise<Map<string, TrackVoice>> {
    return this.buildTrackVoices(project);
  }

  private clearContentEndEvent(): void {
    if (this.contentEndEventId !== null) {
      this.transport.clear(this.contentEndEventId);
      this.contentEndEventId = null;
    }
  }

  private syncPlayhead(project: MusicProject): void {
    this.clearPlayheadInterval();
    this.clearContentEndEvent();
    const endBar = this.clipPreviewEndBars ?? getProjectContentEndBar0(project);
    // RAF can miss the end when the first frame runs before Tone reports "started".
    // The transport event uses the same content-end coordinate and stops playback there.
    this.contentEndEventId = this.transport.scheduleOnce(() => {
      this.contentEndEventId = null;
      if (this.transport.state !== 'started') {
        return;
      }
      if (this.clipPreview) {
        void this.finishClipPreviewNaturalEnd();
      } else {
        void this.stop();
      }
    }, barsToTransportTime(endBar));
    const tick = () => {
      if (this.transport.state !== 'started') {
        // Clip preview calls syncPlayhead before transport.start(); poll only while the transport
        // is fully stopped (not paused). Polling through pause() would spin RAF forever and can
        // starve the main thread, which breaks AudioWorklet / clip preview output on some builds.
        if (this.clipPreview !== null && this.transport.state !== 'paused') {
          this.playheadRafId = requestAnimationFrame(tick);
        }
        return;
      }

      const currentTimeSeconds = this.playheadClockSeconds();
      const currentPlayhead = this.readPlayheadBars();

      if (currentPlayhead >= endBar) {
        if (this.clipPreview) {
          void this.finishClipPreviewNaturalEnd();
        } else {
          void this.stop();
        }
        return;
      }

      const now = performance.now();
      if (shouldPublishPlayheadToStore(now, this.playheadPublishAt)) {
        this.playheadPublishAt = now;
        this.publish({
          ...this.state,
          currentPlayhead,
          currentTimeSeconds,
          isPlaying: true
        });
      }

      this.playheadRafId = requestAnimationFrame(tick);
    };

    this.playheadRafId = requestAnimationFrame(tick);
  }

  private clearPlayheadInterval(): void {
    if (this.playheadInterval !== null) {
      window.clearInterval(this.playheadInterval);
      this.playheadInterval = null;
    }
    if (this.playheadRafId !== null) {
      cancelAnimationFrame(this.playheadRafId);
      this.playheadRafId = null;
    }
  }

  private startTransportWatchdog(_tag: string): void {
    this.stopTransportWatchdog();
  }

  private stopTransportWatchdog(): void {
    if (this.transportWatchdogId !== null) {
      window.clearInterval(this.transportWatchdogId);
      this.transportWatchdogId = null;
    }
  }

  private logTransportStop(_reason: string): void {
    /* Transport stop is on the audio hot path; logging it glitches playback. */
  }

  private publish(state: AudioPlaybackState): void {
    const { clipPreviewClipId: _dropped, ...base } = state;
    this.state = {
      ...base,
      ...(this.clipPreview ? { clipPreviewClipId: this.clipPreview.clipId } : {})
    };
    this.subscribers.forEach((subscriber) => subscriber(this.state));
  }

  private disposeVoices(): void {
    console.warn('[AudioEngine] disposeVoices()', { count: this.voices.size });
    this.voices.forEach((voice) => {
      disposeVoice(voice);
    });
    this.voices.clear();
    this.playbackSilenced = false;
    this.voiceGraphWired = false;
    this.soundfontNoteCount = 0;
    soundfontEngine.loadMidiSchedule([]);
  }

  private logVoiceLifecycle(phase: string, extra?: Record<string, unknown>): void {
    const ctx = peekNativeAudioContext();
    console.info('[AudioEngine] voice-lifecycle', {
      phase,
      transportState: this.transport.state,
      audioContextState: ctx?.state ?? 'none',
      voicesCount: this.voices.size,
      synthesizedVoiceCount: instrumentManager.synthesizedVoiceCount(),
      synthesizedActiveNotes: instrumentManager.synthesizedActiveNoteCount(),
      scheduledEvents: this.scheduledEventIds.length,
      playbackSilenced: this.playbackSilenced,
      voiceGraphWired: this.voiceGraphWired,
      ...extra
    });
  }

  private silenceTrackVoices(): void {
    this.playbackSilenced = true;
    rampTrackVoiceGainsToSilence(this.voices.values());
  }

  private restoreTrackVoicesFromMixer(): void {
    this.playbackSilenced = false;
    if (this.currentProject) {
      this.syncTrackMixerFromProject(this.currentProject);
    }
  }

  private stopResolvedSynthesizedVoices(): void {
    for (const voice of this.voices.values()) {
      const inst = peekResolvedInstrument(voice);
      if (inst && 'kind' in inst && inst.kind === 'synthesized') {
        const synth = inst.synth as { stopAll?: () => void };
        try {
          synth.stopAll?.();
        } catch {
          /* already stopped */
        }
      }
    }
  }

  private disposeLibraryPreviewVoice(): void {
    if (!this.libraryPreviewVoice) {
      return;
    }
    disposeVoice(this.libraryPreviewVoice);
    this.libraryPreviewVoice = null;
    this.libraryPreviewInstrumentId = null;
  }

  private isLibraryPreview(): boolean {
    return this.clipPreview?.trackId === LIBRARY_PREVIEW_TRACK_ID;
  }

  private async ensureLibraryPreviewVoice(
    previewProject: MusicProject,
    track: Track,
    instrumentId: AudioInstrumentId
  ): Promise<TrackVoice | null> {
    if (this.libraryPreviewVoice && this.libraryPreviewInstrumentId === instrumentId) {
      return this.libraryPreviewVoice;
    }
    this.disposeLibraryPreviewVoice();
    const voice = await this.buildSingleTrackVoice(previewProject, track);
    if (!voice) {
      return null;
    }
    await prepareVoiceInstrument(voice);
    await wireVoicesToMasterBus(new Map([[track.id, voice]]));
    this.libraryPreviewVoice = voice;
    this.libraryPreviewInstrumentId = instrumentId;
    return voice;
  }

  private rememberAudioGain(key: string, node: Tone.Gain, clipGainDb?: number): void {
    const previous = this.audioOutputGains.get(key);
    if (previous && previous.node !== node) {
      previous.node.dispose();
    }
    this.audioOutputGains.set(key, { node, ...(clipGainDb != null ? { clipGainDb } : {}) });
  }

  private applyAudioOutputGains(project: MusicProject): void {
    for (const [key, entry] of this.audioOutputGains) {
      const trackId = key.includes(':') ? key.slice(0, key.indexOf(':')) : key;
      const track = project.tracks.find((item) => item.id === trackId);
      if (!track) {
        continue;
      }
      const trackGain = this.calculateTrackGain(track, project);
      entry.node.gain.value = audioClipPlaybackGain(track.volume, trackGain, entry.clipGainDb);
    }
  }

  private disposeAudioPlayers(): void {
    console.warn('[AudioEngine] disposeAudioPlayers()', { count: this.audioPlayers.size });
    this.audioPlayers.forEach((player) => {
      console.warn('[AudioEngine] player.dispose()');
      player.dispose();
    });
    this.audioPlayers.clear();
    this.audioOutputGains.forEach((entry) => {
      entry.node.dispose();
    });
    this.audioOutputGains.clear();
    this.stopNeuralSources();
  }

  private stopNeuralSources(): void {
    for (const src of this.neuralBufferSources) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      try {
        src.disconnect();
      } catch {
        /* noop */
      }
    }
    this.neuralBufferSources = [];
  }

  private scheduleNeuralDrumStems(
    project: MusicProject,
    offsetSec: number,
    buffers: Map<string, AudioBuffer>
  ): void {
    const ctx = getNativeAudioContext();
    for (const track of project.tracks) {
      const buffer = buffers.get(track.id);
      if (!buffer) continue;
      const voice = this.voices.get(track.id);
      if (!voice?.panNode) continue;
      const dest = voice.panNode;
      const eventId = this.transport.schedule((time) => {
        try {
          const src = startDrumStemSource(ctx, project, track, dest, time, offsetSec, buffer);
          this.neuralBufferSources.push(src);
        } catch (err) {
          console.error('[AudioEngine] neural drum stem failed', track.name, err);
        }
      }, offsetSec);
      this.scheduledEventIds.push(eventId);
    }
  }

  private async getAudioBuffer(path: string): Promise<AudioBuffer | null> {
    if (this.audioBufferCache.has(path)) {
      console.log('[AudioEngine] Using cached audio buffer:', path);
      return this.audioBufferCache.get(path)!;
    }

    const api = getDesktopApi();
    const audioData = await api.audio.readAudioFile(path);
    if (!audioData) {
      console.error('[AudioEngine] Failed to read audio file:', path);
      return null;
    }

    const audioContext = Tone.context.rawContext as AudioContext;
    const arrayBuffer = audioData.buffer.slice(
      audioData.byteOffset,
      audioData.byteOffset + audioData.byteLength
    ) as ArrayBuffer;

    const buffer = await audioContext.decodeAudioData(arrayBuffer);
    this.audioBufferCache.set(path, buffer);
    console.log('[AudioEngine] Cached audio buffer:', path, { bytes: buffer.length });
    return buffer;
  }

  private async loadAudioTrack(track: Track, project: MusicProject): Promise<void> {
    const source = track.source;
    if (!source || !isFileAudioSource(source)) {
      return;
    }

    console.log('[AudioEngine] Loading audio track:', {
      name: track.name,
      source,
      clips: track.clips?.length
    });

    const buffer = await this.getAudioBuffer(source);
    if (!buffer) {
      console.error('[AudioEngine] Failed to load audio buffer:', track.name, track.source);
      return;
    }

    const toneBuffer = new Tone.ToneAudioBuffer(buffer);
    const player = new Tone.Player(toneBuffer);

    const trackGain = this.calculateTrackGain(track, project);
    const volumeGain = dbToGain(track.volume);
    const finalGain = trackGain * volumeGain;
    console.log('[AudioEngine] Audio track gain:', {
      name: track.name,
      trackVolume: track.volume,
      trackGain,
      volumeGain,
      finalGain,
      muted: track.muted
    });
    const gainNode = new Tone.Gain(finalGain);
    this.rememberAudioGain(track.id, gainNode);
    player.connect(gainNode);
    gainNode.connect(getMasterBus().input);

    const clip = track.midiData?.clips?.[0] ?? track.clips?.[0];
    if (clip) {
      const startSeconds = barsToSeconds(clip.startBar - 1, project.bpm);
      const durationSeconds = barsToSeconds(clip.lengthBars, project.bpm);

      console.log(`[AudioEngine] loadAudioTrack scheduling: ${track.name}, startBar=${clip.startBar}, startSeconds=${startSeconds}, duration=${durationSeconds}s`);
      
      const startEventId = this.transport.schedule((time) => {
        console.log(`[AudioEngine] loadAudioTrack event fired: ${track.name} at time ${time}`);
        player.start(time, startSeconds, durationSeconds);
      }, barsToTransportTime(clip.startBar));

      this.scheduledEventIds.push(startEventId);
    } else {
      console.log(`[AudioEngine] loadAudioTrack: no clip found for ${track.name}`);
    }

    this.audioPlayers.set(track.id, player);
    console.log('[AudioEngine] Audio track loaded:', track.name);
  }

  /**
   * Schedule one Tone.Player per `kind === 'audio'` clip on a track.
   * Keys players as `${trackId}:${clipId}` so multiple one-shots coexist.
   */
  private async loadAudioClips(track: Track, project: MusicProject): Promise<void> {
    if (track.muted) {
      return;
    }

    const clips = getTrackClips(track).filter(
      (clip) => clip.kind === 'audio' && Boolean(clip.audioSource) && !clip.muted
    );
    if (clips.length === 0) {
      return;
    }

    const trackGain = this.calculateTrackGain(track, project);
    const volumeGain = dbToGain(track.volume);
    const finalGain = trackGain * volumeGain;

    for (const clip of clips) {
      const source = clip.audioSource!;
      const buffer = await this.getAudioBuffer(source);
      if (!buffer) {
        console.error('[AudioEngine] Failed to load audio clip buffer:', track.name, clip.id, source);
        continue;
      }

      const playerKey = `${track.id}:${clip.id}`;
      const existing = this.audioPlayers.get(playerKey);
      if (existing) {
        existing.dispose();
      }

      const toneBuffer = new Tone.ToneAudioBuffer(buffer);
      const player = new Tone.Player(toneBuffer);
      const clipGain = clip.gainDb != null ? dbToGain(clip.gainDb) : 1;
      const gainNode = new Tone.Gain(finalGain * clipGain);
      this.rememberAudioGain(`${track.id}:${clip.id}`, gainNode, clip.gainDb);
      player.connect(gainNode);
      gainNode.connect(getMasterBus().input);

      const offsetSec = Math.max(0, clip.audioOffsetSec ?? 0);
      const durationSec =
        clip.audioDurationSec != null && clip.audioDurationSec > 0
          ? clip.audioDurationSec
          : barsToSeconds(clip.lengthBars, project.bpm);

      const startEventId = this.transport.schedule((time) => {
        player.start(time, offsetSec, durationSec);
      }, barsToTransportTime(clip.startBar));

      this.scheduledEventIds.push(startEventId);
      this.audioPlayers.set(playerKey, player);
    }
  }

  private healDuplicateNoteIds(project: MusicProject): void {
    for (const track of project.tracks) {
      for (const clip of getTrackClips(track)) {
        if (clip.notes && clip.notes.length > 0) {
          clip.notes = uniquifyNoteIds(clip.notes);
        }
      }
    }
  }

  private cancelScheduledEvents(): void {
    const ids = this.scheduledEventIds;
    this.scheduledEventIds = [];
    for (const eventId of ids) {
      this.transport.clear(eventId);
    }
  }

  clear(): void {
    this.loadToken += 1;
    this.clipPreview = null;
    this.clipPreviewEndBars = null;
    this.proposalPreviewActive = false;
    this.arrangementProject = null;
    this.startingProposalPlayback = false;
    this.logTransportStop('clear');
    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeVoices();
    this.disposeLibraryPreviewVoice();
    this.disposeAudioPlayers();
    this.audioBufferCache.clear();
    console.warn('[AudioEngine] instrumentManager.stopAll(true) from clear');
    void instrumentManager.stopAll(true);
    this.clearPlayheadInterval();
    this.stopTransportWatchdog();

    this.publish({
      ...this.clearErrorState(),
      isReady: false,
      isPlaying: false,
      isLoadingVoices: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0,
      engineMode: 'soundfont',
      playbackMode: 'arrangement'
    });
  }

  private async scheduleProject(project: MusicProject, voices: Map<string, TrackVoice>, disposeAndResetVoices: boolean = true): Promise<void> {
    const { useAppStore } = await import('../hooks/useAppStore');
    const live = useAppStore.getState().currentProject;
    if (live && live.id === project.id) {
      project = live;
      this.currentProject = live;
    }

    // Per-clip console here used to stall the audio thread (thousands of warns).
    
    this.healDuplicateNoteIds(project);

    const resumePlayback = this.transport.state === 'started';
    const resumeSeconds = this.transport.seconds;

    this.logTransportStop('scheduleProject:before-reschedule');
    this.transport.stop();
    this.cancelScheduledEvents();
    this.stopNeuralSources();
    
    if (disposeAndResetVoices) {
      this.disposeVoices();
      console.warn('[AudioEngine] instrumentManager.stopAll(true) from scheduleProject');
      await instrumentManager.stopAll(true);
    }

    this.transport.bpm.value = project.bpm;
    this.transport.timeSignature = beatsPerBarFromProject(project);
    this.transport.position = 0;
    this.applyTransportLoopInternal(project);

    const beatsPerBar = beatsPerBarFromProject(project);
    this.trackGainMap.clear();
    
    let totalNotesScheduled = 0;
    const trackNoteCounts: Record<string, number> = {};

    // Dispose previous audio players before re-scheduling
    this.disposeAudioPlayers();

    // Live playback always uses MIDI instruments. Neural stems stay on export until
    // the stem can start without stealing the transport callback / skipping notes.
    const neuralBuffers = new Map<string, AudioBuffer>();

    let audioTracksScheduled = 0;
    for (const track of project.tracks) {
      if (trackHasAudioClips(track)) {
        console.log('[AudioEngine] Scheduling per-clip audio:', {
          name: track.name,
          clips: getTrackClips(track).filter((c) => c.kind === 'audio').length
        });
        await this.loadAudioClips(track, project);
        audioTracksScheduled++;
        continue;
      }

      if (isLegacyStemAudioTrack(track) && ((track.midiData?.clips?.length ?? 0) > 0 || (track.clips?.length ?? 0) > 0)) {
        console.log('[AudioEngine] Scheduling audio track:', {
          name: track.name,
          source: track.source,
          clips: track.clips?.length,
          muted: track.muted,
          volume: track.volume
        });
        await this.loadAudioTrack(track, project);
        audioTracksScheduled++;
      }
    }

    for (const track of project.tracks) {
      if (trackHasAudioClips(track) || isLegacyStemAudioTrack(track)) {
        continue;
      }

      const voice = voices.get(track.id);

      if (!voice) {
        continue;
      }

      const trackGain = this.calculateTrackGain(track, project);
      this.trackGainMap.set(track.id, trackGain);
      this.voices.set(track.id, voice);
    }

    await Promise.all([...this.voices.values()].map((voice) => prepareVoiceInstrument(voice)));

    const renderSchedule = buildRenderSchedule(project);
    const soundfontEvents: SoundfontMidiTimelineEvent[] = [];
    for (const event of renderSchedule.notes) {
      const voice = this.voices.get(event.trackId) ?? voices.get(event.trackId);
      if (!voice) {
        continue;
      }
      const eventTrackGain = this.trackGainMap.get(event.trackId) ?? 1;
      if (eventTrackGain === 0) {
        continue;
      }
      if (totalNotesScheduled < 3) {
        console.log('[Schedule] computed attackBars', {
          track: event.trackName,
          clip: event.clipId,
          notePitch: event.note.pitch,
          noteTime: event.note.time,
          noteStartTick: event.note.startTick,
          noteDurationTicks: event.note.durationTicks,
          computedAttackBars: event.attackBars,
          computedReleaseBars: event.releaseBars,
          transportAttack: event.transportAttack
        });
      }
      const attackSeconds = transportTimeToSeconds(event.transportAttack, project.bpm);
      const releaseSeconds = transportTimeToSeconds(event.transportRelease, project.bpm);
      if (appendSoundfontTimelineEvents(soundfontEvents, voice, event.note, attackSeconds, releaseSeconds, eventTrackGain)) {
        totalNotesScheduled++;
        trackNoteCounts[event.trackName] = (trackNoteCounts[event.trackName] ?? 0) + 1;
        continue;
      }
      const attackEventId = this.transport.schedule((time) => {
        try {
          triggerVoiceAttack(voice, event.note, project.bpm, time, eventTrackGain);
        } catch (err) {
          console.error('[Schedule] attack failed', err);
        }
      }, event.transportAttack);

      const releaseEventId = this.transport.schedule((time) => {
        try {
          triggerVoiceRelease(voice, event.note, time);
        } catch (err) {
          console.error('[Schedule] release failed', err);
        }
      }, event.transportRelease);

      this.scheduledEventIds.push(attackEventId, releaseEventId);
      totalNotesScheduled++;
      trackNoteCounts[event.trackName] = (trackNoteCounts[event.trackName] ?? 0) + 1;
    }
    this.soundfontNoteCount = soundfontEvents.filter((event) => event.on === 1).length;
    soundfontEngine.loadMidiSchedule(soundfontEvents);

    for (const track of project.tracks) {
      const bassLike =
        track.type === 'bass' ||
        track.type === 'sub_bass' ||
        track.type === 'synth_bass' ||
        /\bbass\b/i.test(track.name);
      if (!bassLike) {
        continue;
      }
      const trackNoteCount = trackNoteCounts[track.name] ?? 0;
      const introClips = getTrackClips(track)
        .filter((c) => c.section === 'intro')
        .sort((a, b) => a.startBar - b.startBar);
      const introTiles = introClips.map((c) => {
        const vals = filterValidNotes(c.notes);
        let windowed = 0;
        for (const noteEvent of vals) {
          if (attackReleaseBarsInClipWindow(c, noteEvent, beatsPerBar)) {
            windowed += 1;
          }
        }
        return {
          id: `${c.id.slice(0, 8)}…`,
          startBar: c.startBar,
          lengthBars: getClipLength(c),
          raw: vals.length,
          windowed
        };
      });
      console.log(
        `[MidiPipeline] audioEngine:scheduled | "${track.name}" (${track.type}) notes=${trackNoteCount}`,
        introTiles.length > 0 ? { introTiles } : {}
      );
    }

    this.scheduleMixerModulation(project, voices);
    console.log('[AudioEngine] Scheduling summary:', {
      audioTracksScheduled,
      totalNotesScheduled,
      trackNoteCounts
    });

    if (totalNotesScheduled === 0 && this.voices.size > 0) {
      console.warn('[AudioEngine] WARNING: No notes scheduled despite having voices — check clip/note data');
    }

    await Promise.all([...this.voices.values()].map((voice) => prepareVoiceInstrument(voice)));
    const skipRewire =
      !disposeAndResetVoices &&
      this.voices.size > 0 &&
      [...this.voices.values()].every((voice) => voice.internalsWired);
    if (!skipRewire) {
      await wireVoicesToMasterBus(this.voices);
      ensureMasterOutput();
      this.voiceGraphWired = true;
    }
    applyProjectMasterReference(getMasterBus(), getNativeAudioContext(), project);
    // Phase 1 (mixer persistence): re-apply per-track sends after voices are wired
    // so `Track.sends` restored from disk actually routes to aux buses on load.
    this.syncTrackMixerFromProject(project);

    const boundedSeconds = Math.min(
      Math.max(0, resumeSeconds),
      Math.max(0, barsToSeconds(getProjectLength(project), project.bpm) - 0.05)
    );
    this.transport.seconds = boundedSeconds;
    this.scheduleNeuralDrumStems(project, boundedSeconds, neuralBuffers);

    if (resumePlayback) {
      this.transport.start();
      this.startTransportWatchdog('scheduleProject-resume');
    }

    this.syncPlayhead(project);
    this.publish({
      ...this.clearErrorState(),
      isReady: true,
      isPlaying: resumePlayback,
      isLoadingVoices: false,
      currentPlayhead: boundedSeconds / barsToSeconds(1, project.bpm),
      currentTimeSeconds: boundedSeconds,
      lastLoadedProjectId: project.id,
      engineMode: voiceMode(this.voices.values())
    });
  }

  private async promoteSoundfonts(project: MusicProject, token: number): Promise<void> {
    const soundfontVoices = await this.buildPreferredVoices(project);
    const audibleTrackCount = project.tracks.filter((track) => !track.muted).length;

    if (token !== this.loadToken) {
      soundfontVoices.forEach((voice) => disposeVoice(voice));
      return;
    }

    if (soundfontVoices.size === 0) {
      this.publish({
        ...this.state,
        isLoadingVoices: false,
        engineMode: 'synth',
        error: 'Failed to load soundfonts — falling back to synths.'
      });
      return;
    }

    await this.scheduleProject(project, soundfontVoices);
    const baseState = soundfontVoices.size < audibleTrackCount
      ? {
          ...this.state,
          error: 'Loaded partial soundfonts — blended with synth fallback.'
        }
      : this.clearErrorState();

    this.publish({
      ...baseState,
      isLoadingVoices: false,
      engineMode: voiceMode(this.voices.values())
    });
  }

  subscribe(subscriber: (state: AudioPlaybackState) => void): () => void {
    this.subscribers.add(subscriber);
    subscriber(this.state);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }

    this.publish({
      ...this.clearErrorState(),
      isInitializing: true,
    });

    try {
      const context = getNativeAudioContext();
      await Tone.start();
      await resumeNativeAudioContext();
      const { preloadImpulseLibrary } = await import('../audio/impulseLibrary');
      preloadImpulseLibrary(context);

      Tone.Destination.volume.value = 0;
      console.info('[AudioEngine] Audio context initialized', {
        contextState: context.state,
        destinationVolume: Tone.Destination.volume.value
      });

      this.initialized = true;
      this.transport.on('start', () => {
        this.captureAndSyncTransportClock();
      });
      this.transport.on('loop', () => {
        this.captureAndSyncTransportClock();
      });
      this.publish({
        ...this.clearErrorState(),
        isInitializing: false
      });
    } catch (error) {
      this.publish({
        ...this.state,
        isInitializing: false,
        error: error instanceof Error ? error.message : 'Unable to initialize audio.'
      });
      throw error;
    }
  }

  async loadProject(project: MusicProject): Promise<void> {
    this.currentProject = project;
    this.trackInstrumentOverrides.clear();
    this.clipPreview = null;
    this.clipPreviewEndBars = null;
    this.loadToken += 1;
    const token = this.loadToken;
    const trackClipCounts = project.tracks.map((track) => ({
      name: track.name,
      clips: track.midiData?.clips?.length ?? 0,
      notes: track.midiData?.clips?.reduce((total, clip) => total + clip.notes.length, 0) ?? 0
    }));

    console.log('[AudioEngine] Loading project', {
      projectId: project.id,
      updatedAt: project.updatedAt,
      midiGenerationTimestamp: project.metadata.midiGenerationTimestamp,
      trackClipCounts
    });

    this.publish({
      ...this.clearErrorState(),
      isLoadingVoices: true,
      lastLoadedProjectId: project.id,
    });

    try {
      const voices = await this.buildTrackVoices(project);

      if (token !== this.loadToken) {
        voices.forEach((voice) => disposeVoice(voice));
        return;
      }

      await this.scheduleProject(project, voices);
      console.log('[AudioEngine] Scheduled note counts', trackClipCounts);
    } catch (error) {
      this.publish({
        ...this.state,
        isLoadingVoices: false,
        engineMode: 'soundfont',
        error: error instanceof Error ? error.message : 'Unable to load project instruments.'
      });
      throw error;
    }
  }

  async play(): Promise<void> {
    try {
      await this.init();

      await Tone.start();
      if (Tone.context.state !== 'running') {
        await resumeNativeAudioContext();
      }

      if (this.proposalPreviewActive && !this.startingProposalPlayback) {
        await this.stopProposalPreview();
      }

      const { useAppStore } = await import('../hooks/useAppStore');
      const live = useAppStore.getState().currentProject;
      if (!this.proposalPreviewActive && live && (!this.currentProject || live.id === this.currentProject.id)) {
        this.currentProject = live;
      }

      // Cancel any active clip preview without tearing down arrangement voices for library audition.
      if (this.clipPreview && this.currentProject) {
        const libraryPreview = this.isLibraryPreview();
        this.clearPlayheadInterval();
        this.clipPreview = null;
        this.clipPreviewEndBars = null;
        this.logTransportStop('play:cancel-clip-preview');
        this.transport.stop();
        this.cancelScheduledEvents();
        if (libraryPreview) {
          void instrumentManager.stopAll(false);
          await this.scheduleProject(this.currentProject, this.voices, false);
        } else {
          this.disposeAudioPlayers();
          this.disposeVoices();
          await instrumentManager.stopAll(true);
          await this.loadProject(this.currentProject);
        }
      }

      // Already playing — nothing to do
      if (this.transport.state === 'started') {
        return;
      }

      if (!this.currentProject) {
        console.warn('[AudioEngine] No project loaded');
        return;
      }

      this.healDuplicateNoteIds(this.currentProject);

      // Paused resume keeps MIDI events already on the transport. Stop→play
      // must also keep them — rescheduling 2k notes warns/clears the audio thread.
      if (shouldScheduleProjectOnPlay(
        this.transport.state,
        this.voices.size,
        this.scheduledEventIds.length + this.soundfontNoteCount
      )) {
        const voices =
          this.voices.size > 0 ? this.voices : await this.buildTrackVoices(this.currentProject);
        await this.scheduleProject(this.currentProject, voices, this.voices.size === 0);
      }

      if (this.voices.size === 0 && this.scheduledEventIds.length === 0 && this.soundfontNoteCount === 0) {
        console.warn('[AudioEngine] No clips or notes to play');
        return;
      }

      const voicesAlreadyWired = this.voices.size > 0 && this.voiceGraphWired;
      if (shouldRewireVoicesOnPlay(this.transport.state, voicesAlreadyWired)) {
        this.publish({
          ...this.clearErrorState(),
          isLoadingVoices: true
        });

        // Ensure voice instruments are ready and wired to master bus
        await Promise.all(
          [...this.voices.values()].map(async (voice) => {
            await prepareVoiceInstrument(voice);
          })
        );
        await wireVoicesToMasterBus(this.voices);
        ensureMasterOutput();
        this.voiceGraphWired = true;
      }
      this.restoreTrackVoicesFromMixer();

      // Ensure audio context is running
      const context = await resumeNativeAudioContext();

      console.info('[AudioEngine] Starting transport', {
        contextState: context.state,
        transportState: this.transport.state,
        transportSeconds: this.transport.seconds,
        transportBpm: this.transport.bpm.value,
        voicesCount: this.voices.size,
        synthesizedVoiceCount: instrumentManager.synthesizedVoiceCount(),
        synthesizedActiveNotes: instrumentManager.synthesizedActiveNoteCount(),
        scheduledEvents: this.scheduledEventIds.length
      });

      if (this.countInEnabled) {
        await this.playCountIn(this.currentProject.bpm);
      }

      // Start transport (events were already scheduled by loadProject → scheduleProject)
      this.transport.start();
      this.startTransportWatchdog('play');
      if (this.metronomeEnabled) this.scheduleMetronome();
      this.syncPlayhead(this.currentProject);

      if ((this.transport.state as string) !== 'started') {
        console.error('[AudioEngine] CRITICAL: Transport failed to start!', {
          transportState: this.transport.state,
          contextState: Tone.context.state
        });
      }

      this.publish({
        ...this.clearErrorState(),
        isPlaying: true,
        isLoadingVoices: false,
        playbackMode: this.proposalPreviewActive ? 'previewing_proposal' : 'arrangement'
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to start playback.';

      console.error('[AudioEngine] Playback failed to start', error);
      this.publish({
        ...this.state,
        isPlaying: false,
        isLoadingVoices: false,
        error: message
      });
      throw error;
    }
  }

  async pause(): Promise<void> {
    this.logVoiceLifecycle('pause:enter');

    if (this.transport.state !== 'started') {
      console.log('[AudioEngine] Transport not started, skipping pause');
      return;
    }

    this.clearPlayheadInterval();
    this.silenceTrackVoices();

    for (const player of this.audioPlayers.values()) {
      try {
        console.warn('[AudioEngine] player.stop() from pause');
        player.stop();
      } catch (e) {
        console.warn('[AudioEngine] Error stopping player:', e);
      }
    }

    this.transport.pause();
    this.stopNeuralSources();
    this.logVoiceLifecycle('pause:before-stopAll');
    await instrumentManager.stopAll(true);
    this.stopResolvedSynthesizedVoices();
    this.stopTransportWatchdog();
    this.logVoiceLifecycle('pause:after-stopAll');
    const pausedBars = this.readPlayheadBars();
    const pausedSeconds = this.playheadClockSeconds();
    this.lastClockAnchor = null;
    this.publish({
      ...this.state,
      isPlaying: false,
      currentPlayhead: pausedBars,
      currentTimeSeconds: pausedSeconds
    });
  }

  async stop(): Promise<void> {
    this.logVoiceLifecycle('stop:enter');
    this.clearPlayheadInterval();
    this.clearContentEndEvent();
    this.unscheduleMetronome();
    this.silenceTrackVoices();
    this.logTransportStop('stop');
    this.transport.stop();
    this.stopNeuralSources();
    this.logVoiceLifecycle('stop:before-stopAll');
    await instrumentManager.stopAll(true);
    this.stopResolvedSynthesizedVoices();
    this.stopTransportWatchdog();
    this.logVoiceLifecycle('stop:after-stopAll');
    if (this.proposalPreviewActive) {
      this.haltProposalPlayback();
      void (async () => {
        const { useAppStore } = await import('../hooks/useAppStore');
        const live = useAppStore.getState().currentProject;
        if (live) {
          await this.loadProject(live);
        }
      })();
      return;
    }
    if (this.clipPreview && this.currentProject) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.cancelScheduledEvents();
      this.disposeAudioPlayers();
      this.disposeVoices();
      void this.loadProject(this.currentProject);
    }
    this.lastClockAnchor = null;
    this.publish({
      ...this.state,
      isPlaying: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0
    });
  }

  isPreviewingProposal(): boolean {
    return this.proposalPreviewActive;
  }

  async playProposalPreview(
    proposed: MusicProject,
    loop?: { startBar: number; endBar: number } | null
  ): Promise<void> {
    await this.init();
    if (!this.proposalPreviewActive) {
      this.arrangementProject = this.currentProject;
    }
    this.clearPlayheadInterval();
    this.unscheduleMetronome();
    this.logTransportStop('playProposalPreview');
    this.transport.stop();
    this.stopNeuralSources();
    void instrumentManager.stopAll(true);
    this.proposalPreviewActive = true;
    await this.loadProject(proposed);
    if (loop) {
      this.applyTransportLoop(true, loop.startBar, loop.endBar);
    }
    this.publish({
      ...this.state,
      playbackMode: 'previewing_proposal'
    });
    this.startingProposalPlayback = true;
    try {
      await this.play();
    } finally {
      this.startingProposalPlayback = false;
    }
  }

  haltProposalPlayback(): void {
    this.proposalPreviewActive = false;
    this.arrangementProject = null;
    this.startingProposalPlayback = false;
    this.clearPlayheadInterval();
    this.unscheduleMetronome();
    this.logTransportStop('haltProposalPlayback');
    this.transport.stop();
    this.stopNeuralSources();
    void instrumentManager.stopAll(true);
    this.stopTransportWatchdog();
    this.publish({
      ...this.state,
      isPlaying: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0,
      playbackMode: 'arrangement'
    });
  }

  async stopProposalPreview(): Promise<void> {
    this.haltProposalPlayback();
    const { useAppStore } = await import('../hooks/useAppStore');
    const live = useAppStore.getState().currentProject;
    if (live) {
      await this.loadProject(live);
    }
  }

  setBPM(bpm: number): void {
    this.transport.bpm.rampTo(bpm, 0.08);

    if (this.currentProject) {
      this.applyTransportLoopInternal(this.currentProject);
    }
  }

  setCountIn(enabled: boolean): void {
    this.countInEnabled = enabled;
  }

  setMetronome(enabled: boolean): void {
    this.metronomeEnabled = enabled;
    if (enabled && !this.metronomeSynth) {
      this.metronomeSynth = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 },
        volume: -12,
      }).toDestination();
    }
    if (enabled && this.state.isPlaying) {
      this.scheduleMetronome();
    } else {
      this.unscheduleMetronome();
    }
  }

  private scheduleMetronome(): void {
    this.unscheduleMetronome();
    if (!this.metronomeSynth || !this.metronomeEnabled) return;

    const synth = this.metronomeSynth;
    this.metronomeEventId = this.transport.scheduleRepeat((time) => {
      const position = this.transport.position;
      const isDownbeat = typeof position === 'string' && position.endsWith(':0:0');
      synth.triggerAttackRelease(isDownbeat ? 'G5' : 'C5', '32n', time);
    }, '4n');
  }

  private unscheduleMetronome(): void {
    if (this.metronomeEventId !== null) {
      this.transport.clear(this.metronomeEventId);
      this.metronomeEventId = null;
    }
  }

  private async playCountIn(bpm: number): Promise<void> {
    const beatDuration = 60 / bpm;
    const beatsPerBar = this.currentProject ? beatsPerBarFromProject(this.currentProject) : 4;
    if (!this.metronomeSynth) {
      this.metronomeSynth = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 },
        volume: -12,
      }).toDestination();
    }
    const synth = this.metronomeSynth;
    const now = Tone.now();
    for (let i = 0; i < beatsPerBar; i++) {
      synth.triggerAttackRelease(i === 0 ? 'G5' : 'C5', '32n', now + i * beatDuration);
    }
    await new Promise((resolve) => setTimeout(resolve, beatsPerBar * beatDuration * 1000));
  }

  setMasterVolume(db: number): void {
    const masterBus = getMasterBus();
    masterBus.finalGain.gain.setTargetAtTime(dbToGain(db), 0, 0.02);
  }

  /**
   * Timeline loop region uses half-open bar indices [startBar, endBar) in the same
   * coordinate system as clip startBar / timeline ruler loop (1-based start, end exclusive).
   */
  applyTransportLoop(enabled: boolean, startBar: number, endBar: number): void {
    this.loopPlaybackEnabled = enabled;
    this.loopStartBar = Math.max(1, startBar);
    this.loopEndBar = Math.max(this.loopStartBar + 1, endBar);

    if (this.currentProject) {
      this.applyTransportLoopInternal(this.currentProject);
    }
  }

  private applyTransportLoopInternal(project: MusicProject): void {
    if (this.loopPlaybackEnabled) {
      this.transport.loop = true;
      this.transport.loopStart = barsToTransportTime(this.loopStartBar);
      this.transport.loopEnd = barsToTransportTime(this.loopEndBar);
    } else {
      this.transport.loop = false;
      this.transport.loopStart = barsToTransportTime(0);
      this.transport.loopEnd = barsToTransportTime(getProjectContentEndBar0(project));
    }
  }

  async updateTrackInstrument(trackId: string, newInstrument: AudioInstrumentId): Promise<void> {
    this.trackInstrumentOverrides.set(trackId, newInstrument);

    if (this.currentProject) {
      await this.loadProject(this.currentProject);
    }
  }

  async toggleTrackMute(_trackId: string): Promise<void> {
    await this.rescheduleWithCurrentState();
  }

  async toggleTrackSolo(_trackId: string): Promise<void> {
    await this.rescheduleWithCurrentState();
  }

  private async rescheduleWithCurrentState(): Promise<void> {
    const { useAppStore } = await import('../hooks/useAppStore');
    const live = useAppStore.getState().currentProject;
    if (live && this.currentProject && live.id === this.currentProject.id) {
      this.currentProject = live;
    }

    if (!this.currentProject) {
      return;
    }

    const wasPlaying = this.transport.state === 'started';
    const currentSeconds = this.transport.seconds;

    await this.scheduleProject(this.currentProject, this.voices, false);

    await Promise.all(
      [...this.voices.values()].map(async (voice) => {
        await prepareVoiceInstrument(voice);
      })
    );

    if (wasPlaying && this.transport.state !== 'started') {
      this.transport.seconds = currentSeconds;
      this.transport.start();
    }
  }

  seek(bar: number): void {
    if (!this.currentProject) {
      return;
    }
    const project = this.currentProject;
    const maxBar = getProjectLength(project);
    const targetBar = clamp(bar, 0, Math.max(0, maxBar));
    const seconds = barsToSeconds(targetBar, project.bpm);
    const wasPlaying = this.transport.state === 'started';

    if (!wasPlaying) {
      const bpb = beatsPerBarFromProject(project);
      this.transport.position = barsToTransportTimeWithMeter(targetBar, bpb);
      this.transport.seconds = seconds;
      this.publish({
        ...this.state,
        currentPlayhead: targetBar,
        currentTimeSeconds: seconds
      });
      return;
    }

    this.stopResolvedSynthesizedVoices();
    for (const player of this.audioPlayers.values()) {
      try {
        player.stop();
      } catch {
        /* already stopped */
      }
    }
    this.stopNeuralSources();

    const audioTime = getNativeAudioContext().currentTime;
    this.ignoreTransportClockCapture = true;
    try {
      this.transport.pause(audioTime);
      this.transport.seconds = seconds;
      this.transport.start(audioTime);
    } finally {
      this.ignoreTransportClockCapture = false;
    }

    this.lastClockAnchor = captureLiveSeekAnchor(seconds, audioTime);
    soundfontEngine.syncTransportClock(
      this.lastClockAnchor.transportSeconds,
      this.lastClockAnchor.audioTime
    );
    this.publish({
      ...this.state,
      currentPlayhead: targetBar,
      currentTimeSeconds: seconds,
      isPlaying: true
    });
    this.syncPlayhead(project);
  }

  /**
   * Rebuild Transport MIDI events from the live project without disposing track voices.
   * Used after piano-roll note edits so pitch/velocity changes take effect without a new AudioContext.
   */
  async rescheduleNotesKeepVoices(): Promise<void> {
    await this.rescheduleWithCurrentState();
  }

  /**
   * Same-context track-instrument note-on (SpessaSynth / fallback on the shared native AudioContext).
   * Does not allocate an AudioContext.
   */
  previewTrackNote(trackId: string, pitch: number, velocity: number): void {
    this.liveNoteOn(trackId, pitch, velocity);
  }

  /**
   * Update per-track gain/pan on live voices (no reschedule). Use when only mixer fields change.
   */
  syncTrackMixerFromProject(project: MusicProject): void {
    for (const track of project.tracks) {
      const voice = this.voices.get(track.id);
      if (!voice) {
        continue;
      }
      const routeGain = this.calculateTrackGain(track, project);
      const linear = trackVoiceLinearGainForTrack(track);
      const target = this.playbackSilenced ? TRACK_VOICE_SILENCE_GAIN : routeGain * linear;
      rampTrackVoiceGain(voice, target);
      voice.velocityScale = voiceVelocityScaleForTrack(track);
      setTrackVoicePan(voice, clamp(track.pan, -1, 1));
      connectTrackSends(voice, track.sends);
    }
    this.applyAudioOutputGains(project);
  }

  liveNoteOn(trackId: string, pitch: number, velocity: number): void {
    const voice = this.voices.get(trackId);
    const project = this.currentProject;
    if (!voice || !project) return;
    const gain = this.calculateTrackGain(project.tracks.find((t) => t.id === trackId)!, project);
    triggerVoiceAttack(
      voice,
      { id: `live${pitch}`, pitch, startTick: 0, durationTicks: PPQ, velocity, channel: 0 },
      project.bpm,
      this.transport.now(),
      gain
    );
  }

  liveNoteOff(trackId: string, pitch: number): void {
    const voice = this.voices.get(trackId);
    if (!voice) return;
    triggerVoiceRelease(
      voice,
      { id: `live${pitch}`, pitch, startTick: 0, durationTicks: 1, velocity: 1, channel: 0 },
      this.transport.now()
    );
  }

  getTransportSeconds(): number {
    return this.transport.seconds;
  }

  private captureAndSyncTransportClock(): void {
    if (this.ignoreTransportClockCapture) {
      return;
    }
    const audioTime = getNativeAudioContext().currentTime;
    const transportSeconds = this.transport.seconds;
    this.lastClockAnchor = captureTransportClockAnchor(transportSeconds, audioTime);
    soundfontEngine.syncTransportClock(
      this.lastClockAnchor.transportSeconds,
      this.lastClockAnchor.audioTime
    );
  }

  private playheadClockSeconds(): number {
    const context = peekNativeAudioContext();
    if (this.lastClockAnchor && context) {
      return transportSecondsFromAnchor(this.lastClockAnchor, context.currentTime);
    }
    return this.transport.seconds;
  }

  private scheduleMixerModulation(project: MusicProject, voices: Map<string, TrackVoice>): void {
    const lengthBars = Math.max(1, getProjectLength(project));
    const endTick = Math.round(lengthBars * 4 * PPQ);
    const step = Math.round(PPQ / 4);
    for (const lane of project.automationLanes ?? []) {
      const voice = voices.get(lane.trackId);
      if (!voice) continue;
      const samples = sampleAutomationLane(lane, 0, endTick, step);
      for (const point of samples) {
        const when = ticksToSeconds(point.tick, project.bpm);
        const id = this.transport.schedule((time) => {
          if (lane.target === 'volume') {
            const track = project.tracks.find((t) => t.id === lane.trackId);
            const base = track ? this.calculateTrackGain(track, project) * trackVoiceLinearGainForTrack(track, 2) : 1;
            setTrackVoiceGainAtTime(voice, base * volumeUnitToGain(point.value) / volumeUnitToGain(0.75), time);
          } else if (lane.target === 'filterCutoff' && voice.filterNode) {
            voice.filterNode.frequency.setValueAtTime(filterUnitToHz(point.value), time);
          } else if (lane.target === 'sendLevel' && lane.sendBusId) {
            const send = voice.sendGains?.get(lane.sendBusId);
            send?.gain.setValueAtTime(Math.max(0, Math.min(1, point.value)), time);
          }
        }, when);
        this.scheduledEventIds.push(id);
      }
    }

    const route = project.sidechain;
    if (!route?.enabled) return;
    const source = project.tracks.find((t) => t.id === route.sourceTrackId);
    const destVoice = voices.get(route.destTrackId);
    if (!source || !destVoice?.sidechainGain) return;
    const hits: { timeSeconds: number }[] = [];
    const sidechainBeatsPerBar = beatsPerBarFromProject(project);
    for (const clip of getTrackClips(source)) {
      for (const note of filterValidNotes(resolveClipNotes(clip, project))) {
        if (note.pitch > 48) continue;
        const windowed = attackReleaseBarsInClipWindow(clip, note, sidechainBeatsPerBar);
        if (!windowed) continue;
        hits.push({ timeSeconds: barsToSeconds(windowed.attackBars, project.bpm) });
      }
    }
    const duck = destVoice.sidechainGain;
    duck.gain.value = 1;
    if (destVoice.sfDuckParam) {
      destVoice.sfDuckParam.value = 1;
    }
    const attackSec = Math.max(0.008, route.attackMs / 1000);
    const releaseSec = Math.max(0.05, route.releaseMs / 1000);
    const ducked = Math.max(0.12, 1 - route.depth);
    for (const hit of hits) {
      const id = this.transport.schedule((time) => {
        applySidechainDuck(duck.gain, time, ducked, attackSec, releaseSec);
        if (destVoice.sfDuckParam) {
          applySidechainDuck(destVoice.sfDuckParam, time, ducked, attackSec, releaseSec);
        }
      }, hit.timeSeconds);
      this.scheduledEventIds.push(id);
    }
  }

  private readPlayheadBars(): number {
    const project = this.currentProject;
    const bpb = project ? beatsPerBarFromProject(project) : 4;
    const bpm = project?.bpm ?? this.transport.bpm.value;
    if (this.lastClockAnchor) {
      return barsFromTransportSeconds(this.playheadClockSeconds(), bpm, bpb);
    }
    const ppq = this.transport.PPQ;
    const ticks = this.transport.ticks;
    if (Number.isFinite(ppq) && ppq > 0 && Number.isFinite(ticks)) {
      return Math.max(0, ticks / (ppq * bpb));
    }
    return barsFromTransportSeconds(this.transport.seconds, bpm, bpb);
  }

  getPlayheadBars(): number {
    if (this.transport.state === 'started') {
      return this.readPlayheadBars();
    }
    return this.state.currentPlayhead;
  }

  dispose(): void {
    this.loadToken += 1;
    this.currentProject = null;
    this.proposalPreviewActive = false;
    this.arrangementProject = null;
    this.startingProposalPlayback = false;
    this.unscheduleMetronome();
    if (this.metronomeSynth) {
      this.metronomeSynth.dispose();
      this.metronomeSynth = null;
    }
    this.logTransportStop('dispose');
    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeVoices();
    this.disposeLibraryPreviewVoice();
    this.disposeAudioPlayers();
    this.audioBufferCache.clear();
    console.warn('[AudioEngine] instrumentManager.stopAll(true) from dispose');
    void instrumentManager.stopAll(true);
    this.clearPlayheadInterval();
    this.stopTransportWatchdog();
    this.lastClockAnchor = null;

    this.publish({
      isReady: false,
      isPlaying: false,
      isInitializing: false,
      isLoadingVoices: false,
      engineMode: 'soundfont',
      currentPlayhead: 0,
      currentTimeSeconds: 0,
      playbackMode: 'arrangement'
    });
  }

  async resumeContext(): Promise<void> {
    await resumeNativeAudioContext();
  }

  isClipPreviewFor(clipId: string): boolean {
    return this.clipPreview?.clipId === clipId;
  }

  canResumeClipPreview(clipId: string): boolean {
    return this.clipPreview?.clipId === clipId && this.transport.state === 'paused';
  }

  /**
   * Plays a single clip on its track’s instrument from transport 0 for clip.lengthBars (ignores the rest of the arrangement).
   */
  async startClipPreview(project: MusicProject, track: Track, clip: MidiClip): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
    this.clearPlayheadInterval();
    this.clipPreview = { trackId: track.id, clipId: clip.id };
    const clipLenBars = getClipLength(clip);
    this.clipPreviewEndBars = Math.max(0.0001, clipLenBars);

    this.logTransportStop('startClipPreview');
    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeAudioPlayers();
    this.disposeVoices();
    console.warn('[AudioEngine] instrumentManager.stopAll(true) from startClipPreview');
    await instrumentManager.stopAll(true);

    this.currentProject = project;
    this.transport.bpm.value = project.bpm;
    this.transport.timeSignature = beatsPerBarFromProject(project);
    this.transport.position = 0;
    this.applyTransportLoopInternal(project);
    this.transport.loop = false;

    const trackGain = this.calculateTrackGain(track, project);
    if (trackGain <= 0) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.publish({
        ...this.state,
        error: 'This track is muted or inactive while another track is soloed.',
        isPlaying: false
      });
      return;
    }

    const voice = await this.buildSingleTrackVoice(project, track);
    if (!voice) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.publish({
        ...this.state,
        error: 'Unable to find voice for this track.',
        isPlaying: false
      });
      return;
    }
    this.voices.set(track.id, voice);
    await prepareVoiceInstrument(voice);
    await wireVoicesToMasterBus(new Map([[track.id, voice]]));

    const t0 = clipStart0(clip);
    const previewBeatsPerBar = beatsPerBarFromProject(project);
    let scheduledAny = false;
    const soundfontEvents: SoundfontMidiTimelineEvent[] = [];
    for (const note of filterValidNotes(resolveClipNotes(clip, project))) {
      const windowed = attackReleaseBarsInClipWindow(clip, note, previewBeatsPerBar);
      if (!windowed) {
        continue;
      }
      const attackLocal = windowed.attackBars - t0;
      const releaseLocal = Math.min(windowed.releaseBars - t0, clipLenBars);
      if (releaseLocal <= attackLocal + 1e-6) {
        continue;
      }
      const attackSeconds = transportTimeToSeconds(barsToTransportTime(attackLocal), project.bpm);
      const releaseSeconds = transportTimeToSeconds(barsToTransportTime(releaseLocal), project.bpm);
      if (appendSoundfontTimelineEvents(soundfontEvents, voice, note, attackSeconds, releaseSeconds, trackGain)) {
        scheduledAny = true;
        continue;
      }
      const attackEventId = this.transport.schedule(
        (time) => {
          try {
            triggerVoiceAttack(voice, note, project.bpm, time, trackGain);
          } catch (err) {
            console.error('SCHEDULE CALLBACK FAILED (clip-preview-attack)', err);
          }
        },
        barsToTransportTime(attackLocal)
      );
      const releaseEventId = this.transport.schedule(
        (time) => {
          try {
            triggerVoiceRelease(voice, note, time);
          } catch (err) {
            console.error('SCHEDULE CALLBACK FAILED (clip-preview-release)', err);
          }
        },
        barsToTransportTime(releaseLocal)
      );
      this.scheduledEventIds.push(attackEventId, releaseEventId);
      scheduledAny = true;
    }
    this.soundfontNoteCount = soundfontEvents.filter((event) => event.on === 1).length;
    soundfontEngine.loadMidiSchedule(soundfontEvents);
    if (!scheduledAny) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.disposeVoices();
      console.warn('[AudioEngine] instrumentManager.stopAll(true) from startClipPreview empty schedule');
      void instrumentManager.stopAll(true);
      this.publish({
        ...this.state,
        error: 'No playable notes in this clip for preview.',
        isPlaying: false
      });
      return;
    }
    if (this.clipPreview) {
      const endEventId = this.transport.schedule(
        () => {
          void this.finishClipPreviewNaturalEnd();
        },
        barsToTransportTime(clipLenBars)
      );
      this.scheduledEventIds.push(endEventId);
    }
    await resumeNativeAudioContext();
    this.syncPlayhead(project);
    this.transport.start();
    this.startTransportWatchdog('clip-preview');
    this.publish({
      ...this.clearErrorState(),
      isReady: true,
      isPlaying: true,
      isLoadingVoices: false,
      lastLoadedProjectId: project.id,
      engineMode: voiceMode(this.voices.values())
    });
  }

  async stopLibraryPreview(): Promise<void> {
    if (!this.isLibraryPreview()) {
      return;
    }
    await this.finishClipPreviewNaturalEnd();
  }

  async previewLibraryClip(input: {
    clipId?: string;
    notes: MidiNoteEvent[];
    instrumentId?: string;
    lengthBars: number;
    bpm?: number;
  }): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
    const bpm = Math.max(1, input.bpm ?? this.currentProject?.bpm ?? 90);
    const lengthBars = Math.max(0.25, input.lengthBars);
    const instrumentId =
      input.instrumentId && isInstrumentId(input.instrumentId) ? input.instrumentId : 'rhodes';
    const now = new Date().toISOString();
    const track: Track = {
      id: LIBRARY_PREVIEW_TRACK_ID,
      name: 'Library Preview',
      type: 'other',
      clips: [],
      instrumentId,
      color: '#888888',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'lofi' }
    };
    const previewClipId = input.clipId?.trim() || LIBRARY_PREVIEW_CLIP_ID;
    const clip: MidiClip = {
      id: previewClipId,
      trackId: track.id,
      startBar: 1,
      lengthBars,
      section: 'verse',
      pattern: 'library-preview',
      notes: input.notes,
      updatedAt: now
    };
    track.midiData = { clips: [clip], template: 'lofi' };
    const previewProject: MusicProject = {
      version: PROJECT_VERSION,
      id: 'library-preview-project',
      name: 'Library Preview',
      createdAt: now,
      updatedAt: now,
      bpm,
      key: this.currentProject?.key ?? 'C Minor',
      timeSignature: this.currentProject?.timeSignature ?? '4/4',
      durationBars: lengthBars,
      arrangement: [],
      tracks: [track],
      metadata: { template: 'default', style: 'lofi' }
    };

    this.clearPlayheadInterval();
    this.clipPreview = { trackId: track.id, clipId: clip.id };
    this.clipPreviewEndBars = lengthBars;
    this.logTransportStop('previewLibraryClip');
    this.transport.stop();
    this.cancelScheduledEvents();
    await instrumentManager.stopAll(false);

    this.transport.bpm.value = bpm;
    this.transport.timeSignature = 4;
    this.transport.position = 0;
    this.transport.loop = false;

    const voice = await this.ensureLibraryPreviewVoice(previewProject, track, instrumentId);
    if (!voice) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.publish({
        ...this.state,
        error: 'Unable to preview this clip.',
        isPlaying: false
      });
      return;
    }

    const t0 = clipStart0(clip);
    let scheduledAny = false;
    const soundfontEvents: SoundfontMidiTimelineEvent[] = [];
    for (const note of filterValidNotes(clip.notes)) {
      const windowed = attackReleaseBarsInClipWindow(clip, note);
      if (!windowed) {
        continue;
      }
      const attackLocal = windowed.attackBars - t0;
      const releaseLocal = Math.min(windowed.releaseBars - t0, lengthBars);
      if (releaseLocal <= attackLocal + 1e-6) {
        continue;
      }
      const attackSeconds = transportTimeToSeconds(barsToTransportTime(attackLocal), bpm);
      const releaseSeconds = transportTimeToSeconds(barsToTransportTime(releaseLocal), bpm);
      if (appendSoundfontTimelineEvents(soundfontEvents, voice, note, attackSeconds, releaseSeconds, 1)) {
        scheduledAny = true;
        continue;
      }
      const attackEventId = this.transport.schedule(
        (time) => {
          try {
            triggerVoiceAttack(voice, note, bpm, time, 1);
          } catch (err) {
            console.error('SCHEDULE CALLBACK FAILED (library-preview-attack)', err);
          }
        },
        barsToTransportTime(attackLocal)
      );
      const releaseEventId = this.transport.schedule(
        (time) => {
          try {
            triggerVoiceRelease(voice, note, time);
          } catch (err) {
            console.error('SCHEDULE CALLBACK FAILED (library-preview-release)', err);
          }
        },
        barsToTransportTime(releaseLocal)
      );
      this.scheduledEventIds.push(attackEventId, releaseEventId);
      scheduledAny = true;
    }
    this.soundfontNoteCount = soundfontEvents.filter((event) => event.on === 1).length;
    soundfontEngine.loadMidiSchedule(soundfontEvents);
    if (!scheduledAny) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.publish({
        ...this.state,
        error: 'No playable notes in this clip for preview.',
        isPlaying: false
      });
      return;
    }
    const endEventId = this.transport.schedule(
      () => {
        void this.finishClipPreviewNaturalEnd();
      },
      barsToTransportTime(lengthBars)
    );
    this.scheduledEventIds.push(endEventId);
    await resumeNativeAudioContext();
    this.syncPlayhead(previewProject);
    this.transport.start();
    this.startTransportWatchdog('library-preview');
    this.publish({
      ...this.clearErrorState(),
      isReady: true,
      isPlaying: true,
      isLoadingVoices: false,
      engineMode: voiceMode(this.voices.values())
    });
  }

  async resumeClipPreview(): Promise<void> {
    if (!this.clipPreview) {
      return;
    }
    await resumeNativeAudioContext();
    if (shouldRewireVoicesOnPlay(this.transport.state, this.voices.size > 0)) {
      await Promise.all(
        [...this.voices.values()].map(async (voice) => {
          await prepareVoiceInstrument(voice);
        })
      );
      await wireVoicesToMasterBus(this.voices);
    }
    await resumeNativeAudioContext();
    this.transport.start();
    this.syncPlayhead(this.currentProject!);
    this.publish({
      ...this.clearErrorState(),
      isPlaying: true
    });
  }

  ensureMasterMeters(): void {
    if (this.masterAnalyserL && this.masterAnalyserR) {
      return;
    }
    const ctx = getNativeAudioContext();
    const bus = getMasterBus();
    const split = ctx.createChannelSplitter(2);
    const l = ctx.createAnalyser();
    const r = ctx.createAnalyser();
    l.fftSize = 256;
    r.fftSize = 256;
    l.smoothingTimeConstant = 0.8;
    r.smoothingTimeConstant = 0.8;
    bus.meterTap.connect(split);
    split.connect(l, 0, 0);
    split.connect(r, 1, 0);
    this.masterAnalyserL = l;
    this.masterAnalyserR = r;
  }

  getTrackMeters(trackId: string): { l: AnalyserNode; r: AnalyserNode } | null {
    const v = this.voices.get(trackId);
    if (!v?.meterAnalyserL || !v?.meterAnalyserR) {
      return null;
    }
    return { l: v.meterAnalyserL, r: v.meterAnalyserR };
  }

  getMasterMeters(): { l: AnalyserNode; r: AnalyserNode } | null {
    this.ensureMasterMeters();
    if (!this.masterAnalyserL || !this.masterAnalyserR) {
      return null;
    }
    return { l: this.masterAnalyserL, r: this.masterAnalyserR };
  }

  getTrackFxChain(trackId: string): DynamicTrackFxChain | null {
    return this.voices.get(trackId)?.fxChain ?? null;
  }

  private async finishClipPreviewNaturalEnd(): Promise<void> {
    if (!this.clipPreview) {
      return;
    }
    const libraryPreview = this.isLibraryPreview();
    this.clearPlayheadInterval();
    this.clipPreview = null;
    this.clipPreviewEndBars = null;
    this.logTransportStop('finishClipPreviewNaturalEnd');
    this.transport.stop();
    this.cancelScheduledEvents();
    this.stopTransportWatchdog();
    if (libraryPreview) {
      void instrumentManager.stopAll(false);
      if (this.currentProject) {
        try {
          this.transport.bpm.value = this.currentProject.bpm;
          this.transport.timeSignature = beatsPerBarFromProject(this.currentProject);
          this.transport.position = 0;
          this.applyTransportLoopInternal(this.currentProject);
          await this.scheduleProject(this.currentProject, this.voices, false);
        } catch {
          // best-effort restore without tearing down voices
        }
      }
    } else {
      this.disposeAudioPlayers();
      this.disposeVoices();
      console.warn('[AudioEngine] instrumentManager.stopAll(true) from finishClipPreviewNaturalEnd');
      void instrumentManager.stopAll(true);
      if (this.currentProject) {
        try {
          await this.loadProject(this.currentProject);
        } catch {
          // best-effort restore
        }
      }
    }
    this.publish({
      ...this.state,
      isPlaying: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0
    });
  }

  async testAudio(): Promise<void> {
    console.log('[AudioEngine] === TEST AUDIO START ===');
    try {
      await Tone.start();
      console.log('[AudioEngine] Tone context state:', Tone.context.state);

      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: {
          attack: 0.02,
          decay: 0.3,
          sustain: 0.4,
          release: 0.5
        }
      }).toDestination();
      synth.volume.value = -5;

      console.log('[AudioEngine] Playing test note C4...');
      synth.triggerAttackRelease('C4', '1n');

      setTimeout(() => {
        synth.dispose();
        console.log('[AudioEngine] Test note finished, synth disposed');
      }, 1500);

      console.log('[AudioEngine] === TEST AUDIO END ===');
    } catch (error) {
      console.error('[AudioEngine] Test audio failed:', error);
    }
  }
}

export const audioEngine = (() => {
  const host = globalThis as typeof globalThis & { __melodexAudioEngine?: AudioEngine };
  try {
    host.__melodexAudioEngine?.dispose();
  } catch {
    /* previous HMR instance may already be torn down */
  }
  const next = new AudioEngine();
  host.__melodexAudioEngine = next;
  return next;
})();

(window as any).testMelodexAudio = () => {
  audioEngine.testAudio().catch(console.error);
};
