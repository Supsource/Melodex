import * as Tone from 'tone';

import { defaultInstrumentForTrackType } from '@common/audio';
import {
  barsToSeconds,
  barsToTransportTime,
  barsToTransportTimeWithMeter,
  beatsPerBarFromProject,
  clamp,
  dbToGain
} from '@common/audioRender';
import { getClipLength, getProjectLength } from '@common/project';
import { attackReleaseBarsInClipWindow } from '@common/midiSchedule';
import { clipStart0, filterValidNotes } from '@common/midiViewLayout';
import { getTrackClips } from '@common/tracks';
import type {
  AudioEngineMode,
  AudioInstrumentId,
  AudioPlaybackState,
  MidiClip,
  MusicProject,
  Track
} from '@common/types';
import { getMasterBus } from '../audio/masterBus';
import type { DynamicTrackFxChain } from '../audio/effectsChain';
import { getNativeAudioContext, getToneTransport, resumeNativeAudioContext } from '../../audio/engine/audioContext';
import { instrumentManager } from '../../audio/engine/instrumentManager';
import { transportPositionToBars } from '@common/timeCoordinates';
import { buildVoiceMap, disposeVoice, prepareVoiceInstrument, triggerVoiceAttack, triggerVoiceRelease, wireVoicesToMasterBus, type TrackVoice } from './audioGraph';
import { getDesktopApi } from '../lib/ipc';

function voiceMode(voices: Iterable<TrackVoice>): AudioEngineMode {
  void voices;
  return 'soundfont';
}

class AudioEngine {
  private voices = new Map<string, TrackVoice>();

  private audioPlayers = new Map<string, Tone.Player>();

  private audioBufferCache = new Map<string, AudioBuffer>();

  private trackInstrumentOverrides = new Map<string, AudioInstrumentId>();

  private trackGainMap = new Map<string, number>();

  private scheduledEventIds: number[] = [];

  private playheadInterval: number | null = null;

  private playheadRafId: number | null = null;

  private state: AudioPlaybackState = {
    isReady: false,
    isPlaying: false,
    isInitializing: false,
    isLoadingVoices: false,
    engineMode: 'soundfont',
    currentPlayhead: 0,
    currentTimeSeconds: 0
  };

  private subscribers = new Set<(state: AudioPlaybackState) => void>();

  private readonly transport = getToneTransport();

  private currentProject: MusicProject | null = null;

  /** When set, the transport plays only this clip; length is 0..clip length (bars) from transport 0. */
  private clipPreview: { trackId: string; clipId: string } | null = null;

  private clipPreviewEndBars: number | null = null;

  private loopPlaybackEnabled = false;

  private loopStartBar = 1;

  private loopEndBar = 9;

  private initialized = false;

  private loadToken = 0;

  private masterAnalyserL: AnalyserNode | null = null;

  private masterAnalyserR: AnalyserNode | null = null;

  private clearErrorState(): AudioPlaybackState {
    const { error: _error, ...nextState } = this.state;
    return nextState;
  }

  private resolveTrackInstrument(track: Track): AudioInstrumentId {
    return (
      this.trackInstrumentOverrides.get(track.id) ??
      track.instrumentId ??
      defaultInstrumentForTrackType(track.type)
    );
  }

  private calculateTrackGain(track: Track, project: MusicProject): number {
    if (track.muted) {
      return 0;
    }

    const hasSolo = project.tracks.some((t) => t.solo);
    if (hasSolo && !track.solo) {
      return 0;
    }

    return 1;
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

  private syncPlayhead(project: MusicProject): void {
    this.clearPlayheadInterval();
    const endBar = this.clipPreviewEndBars ?? getProjectLength(project);
    let clipPreviewPublishStride = 0;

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

      const currentTimeSeconds = this.transport.seconds;
      const currentPlayhead = currentTimeSeconds / barsToSeconds(1, project.bpm);

      if (currentPlayhead >= endBar) {
        if (this.clipPreview) {
          void this.finishClipPreviewNaturalEnd();
        } else {
          this.stop();
        }
        return;
      }

      const isClipPreview = Boolean(this.clipPreview);
      if (!isClipPreview || ++clipPreviewPublishStride % 2 === 0) {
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

  private publish(state: AudioPlaybackState): void {
    const { clipPreviewClipId: _dropped, ...base } = state;
    this.state = {
      ...base,
      ...(this.clipPreview ? { clipPreviewClipId: this.clipPreview.clipId } : {})
    };
    this.subscribers.forEach((subscriber) => subscriber(this.state));
  }

  private disposeVoices(): void {
    this.voices.forEach((voice) => {
      disposeVoice(voice);
    });
    this.voices.clear();
  }

  private disposeAudioPlayers(): void {
    this.audioPlayers.forEach((player) => {
      player.dispose();
    });
    this.audioPlayers.clear();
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
    if (!track.source) {
      return;
    }

    console.log('[AudioEngine] Loading audio track:', {
      name: track.name,
      source: track.source,
      clips: track.clips?.length
    });

    const buffer = await this.getAudioBuffer(track.source);
    if (!buffer) {
      console.error('[AudioEngine] Failed to load audio buffer:', track.name, track.source);
      return;
    }

    const toneBuffer = new Tone.ToneAudioBuffer(buffer);
    const player = new Tone.Player(toneBuffer);

    const trackGain = this.calculateTrackGain(track, project);
    const finalGain = trackGain * track.volume;
    console.log('[AudioEngine] Audio track gain:', {
      name: track.name,
      trackVolume: track.volume,
      trackGain,
      finalGain,
      muted: track.muted
    });
    const gainNode = new Tone.Gain(finalGain);
    player.connect(gainNode);
    gainNode.toDestination();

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

  private cancelScheduledEvents(): void {
    for (const eventId of this.scheduledEventIds) {
      this.transport.clear(eventId);
    }

    this.scheduledEventIds = [];
  }

  clear(): void {
    this.loadToken += 1;
    this.clipPreview = null;
    this.clipPreviewEndBars = null;
    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeVoices();
    this.disposeAudioPlayers();
    this.audioBufferCache.clear();
    void instrumentManager.stopAll(true);
    this.clearPlayheadInterval();

    this.publish({
      ...this.clearErrorState(),
      isReady: false,
      isPlaying: false,
      isLoadingVoices: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0,
      engineMode: 'soundfont'
    });
  }

  private async scheduleProject(project: MusicProject, voices: Map<string, TrackVoice>, disposeAndResetVoices: boolean = true): Promise<void> {
    const { useAppStore } = await import('../hooks/useAppStore');
    const live = useAppStore.getState().currentProject;
    if (live && live.id === project.id) {
      project = live;
      this.currentProject = live;
    }

    console.log('[AUDIO] scheduling project, tracks:', project.tracks.length);
    for (const t of project.tracks) {
      const clips = getTrackClips(t);
      console.log(`[AUDIO]   track "${t.name}": ${clips.length} clips`);
      for (const c of clips) {
        console.log(`[AUDIO]     clip "${c.id}": ${c.notes?.length ?? 0} notes`);
      }
    }

    console.log('[AudioEngine] Scheduling notes for project:', project.name, {
      id: project.id,
      tracks: project.tracks.length,
      bpm: project.bpm
    });
    
    const resumePlayback = this.transport.state === 'started';
    const resumeSeconds = this.transport.seconds;

    this.transport.stop();
    this.cancelScheduledEvents();
    
    if (disposeAndResetVoices) {
      this.disposeVoices();
      await instrumentManager.stopAll(true);
    }

    this.transport.bpm.value = project.bpm;
    this.transport.position = 0;
    this.applyTransportLoopInternal(project);

    this.trackGainMap.clear();
    
    let totalNotesScheduled = 0;
    const trackNoteCounts: Record<string, number> = {};

    const audioTracks = project.tracks.filter(
      (track) => track.source && ((track.midiData?.clips?.length ?? 0) > 0 || (track.clips?.length ?? 0) > 0)
    );

    let audioTracksScheduled = 0;
    for (const track of audioTracks) {
      console.log('[AudioEngine] Scheduling audio track:', {
        name: track.name,
        source: track.source,
        clips: track.clips?.length,
        muted: track.muted,
        volume: track.volume
      });
      
      if (this.audioPlayers.has(track.id)) {
        const oldPlayer = this.audioPlayers.get(track.id);
        oldPlayer?.dispose();
      }
      
      await this.loadAudioTrack(track, project);
      audioTracksScheduled++;
    }

    for (const track of project.tracks) {
      if (track.source && ((track.midiData?.clips?.length ?? 0) > 0 || (track.clips?.length ?? 0) > 0)) {
        continue;
      }

      const voice = voices.get(track.id);

      if (!voice) {
        continue;
      }

      const trackGain = this.calculateTrackGain(track, project);
      this.trackGainMap.set(track.id, trackGain);
      this.voices.set(track.id, voice);

      if (trackGain === 0) {
        continue;
      }

      let trackNoteCount = 0;
      for (const clip of getTrackClips(track)) {
        for (const noteEvent of filterValidNotes(clip.notes)) {
          const windowed = attackReleaseBarsInClipWindow(clip, noteEvent);
          if (!windowed) {
            continue;
          }
          const { attackBars, releaseBars } = windowed;
          const attackEventId = this.transport.schedule((time) => {
            triggerVoiceAttack(voice, noteEvent, project.bpm, time, trackGain);
          }, barsToTransportTime(attackBars));

          const releaseEventId = this.transport.schedule((time) => {
            triggerVoiceRelease(voice, noteEvent, time);
          }, barsToTransportTime(releaseBars));

          this.scheduledEventIds.push(attackEventId, releaseEventId);
          totalNotesScheduled++;
          trackNoteCount++;
        }
      }
      
      if (trackNoteCount > 0) {
        trackNoteCounts[track.name] = trackNoteCount;
      }
      const bassLike =
        track.type === 'bass' ||
        track.type === 'sub_bass' ||
        track.type === 'synth_bass' ||
        /\bbass\b/i.test(track.name);
      if (bassLike) {
        const introClips = getTrackClips(track)
          .filter((c) => c.section === 'intro')
          .sort((a, b) => a.startBar - b.startBar);
        const introTiles = introClips.map((c) => {
          const vals = filterValidNotes(c.notes);
          let windowed = 0;
          for (const noteEvent of vals) {
            if (attackReleaseBarsInClipWindow(c, noteEvent)) {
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
    }

    console.log('[AudioEngine] Scheduling summary:', {
      audioTracksScheduled,
      totalNotesScheduled,
      trackNoteCounts
    });

    await Promise.all([...this.voices.values()].map((voice) => prepareVoiceInstrument(voice)));
    await wireVoicesToMasterBus(this.voices);

    const boundedSeconds = Math.min(
      Math.max(0, resumeSeconds),
      Math.max(0, barsToSeconds(getProjectLength(project), project.bpm) - 0.05)
    );
    this.transport.seconds = boundedSeconds;

    if (resumePlayback) {
      this.transport.start();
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
      await Tone.start();
      const context = await resumeNativeAudioContext();

      Tone.Destination.volume.value = 0;
      console.info('[AudioEngine] Audio context initialized', {
        contextState: context.state,
        destinationVolume: Tone.Destination.volume.value
      });

      this.initialized = true;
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
    this.clipPreview = null;
    this.clipPreviewEndBars = null;
    this.loadToken += 1;
    const token = this.loadToken;
    const trackClipCounts = project.tracks.map((track) => ({
      name: track.name,
      clips: track.midiData?.clips.length ?? 0,
      notes: track.midiData?.clips.reduce((total, clip) => total + clip.notes.length, 0) ?? 0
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

      const { useAppStore } = await import('../hooks/useAppStore');
      const live = useAppStore.getState().currentProject;
      if (live && (!this.currentProject || live.id === this.currentProject.id)) {
        this.currentProject = live;
      }

      if (this.clipPreview && this.currentProject) {
        this.clearPlayheadInterval();
        this.clipPreview = null;
        this.clipPreviewEndBars = null;
        this.transport.stop();
        this.cancelScheduledEvents();
        this.disposeAudioPlayers();
        this.disposeVoices();
        await instrumentManager.stopAll(true);
        await this.loadProject(this.currentProject);
      }

      const transportStateBeforePlay = this.transport.state;
      if (transportStateBeforePlay === 'started') {
        return;
      }

      this.transport.stop();
      console.log('[AudioEngine] Stopped transport before play, previous state:', this.transport.state);

      if (!this.currentProject) {
        console.warn('[AudioEngine] No project loaded');
        return;
      }

      const hasMidi = this.voices.size > 0;
      const hasAudio = this.currentProject.tracks.some(
        (t) => t.source && ((t.midiData?.clips?.length ?? 0) > 0 || (t.clips?.length ?? 0) > 0)
      );
      const audioTracksCount = this.currentProject.tracks.filter(
        (t) => t.source && ((t.midiData?.clips?.length ?? 0) > 0 || (t.clips?.length ?? 0) > 0)
      ).length;

      console.log('[AudioEngine] Playback check:', { hasMidi, hasAudio, audioTracksCount });
      
      console.log('[AudioEngine] Track details:');
      for (const track of this.currentProject.tracks) {
        const first = track.midiData?.clips?.[0] ?? track.clips?.[0];
        console.log(`  - ${track.name}: source=${!!track.source}, clips=${track.clips?.length ?? 0}, midiClips=${track.midiData?.clips?.length ?? 0}, muted=${track.muted}, solo=${track.solo}, volume=${track.volume}`);
        if (first) {
          console.log(`    clip[0]: startBar=${first.startBar}, lengthBars=${first.lengthBars}`);
        }
      }
      
      console.log('[AudioEngine] Existing audio players:', [...this.audioPlayers.keys()]);
      console.log('[AudioEngine] Cached audio buffers:', [...this.audioBufferCache.keys()]);

      if (!hasMidi && !hasAudio) {
        console.warn('[AudioEngine] No clips or notes to play');
        return;
      }

      console.info('[AudioEngine] Preparing voices for playback', {
        voiceCount: this.voices.size,
        currentPlayhead: this.getPlayheadBars()
      });

      this.publish({
        ...this.clearErrorState(),
        isLoadingVoices: true
      });

      await Promise.all(
        [...this.voices.values()].map(async (voice) => {
          await prepareVoiceInstrument(voice);
        })
      );
      await wireVoicesToMasterBus(this.voices);

      const context = await resumeNativeAudioContext();

      if (audioTracksCount > 0 && this.currentProject) {
        this.cancelScheduledEvents();
        this.transport.bpm.value = this.currentProject.bpm;
        this.transport.position = 0;
        console.log('[AudioEngine] Set transport BPM to:', this.currentProject.bpm);
        console.log('[AudioEngine] Reset transport position to 0, current position:', this.transport.position);
        console.log('[AudioEngine] Re-scheduling audio tracks for resume');
        
        for (const track of this.currentProject.tracks) {
          if (track.source && ((track.midiData?.clips?.length ?? 0) > 0 || (track.clips?.length ?? 0) > 0)) {
            console.log(`[AudioEngine] Processing audio track: ${track.name}, source: ${track.source}`);
            
            if (this.audioPlayers.has(track.id)) {
              const oldPlayer = this.audioPlayers.get(track.id);
              oldPlayer?.dispose();
              console.log(`[AudioEngine] Disposed old player for: ${track.name}`);
            }
            
            const clip = track.midiData?.clips?.[0] ?? track.clips?.[0];
            if (clip) {
              console.log(`[AudioEngine] Getting audio buffer for: ${track.name}, source: ${track.source}`);
              const buffer = await this.getAudioBuffer(track.source);
              if (buffer) {
                console.log(`[AudioEngine] Buffer loaded for: ${track.name}, duration: ${buffer.duration}s`);
                const toneBuffer = new Tone.ToneAudioBuffer(buffer);
                const player = new Tone.Player(toneBuffer);
                
                console.log(`[AudioEngine] ToneAudioBuffer loaded: ${toneBuffer.loaded}, player loaded: ${player.loaded}`);
                
                const trackGain = this.calculateTrackGain(track, this.currentProject);
                const finalGain = trackGain * track.volume;
                console.log(`[AudioEngine] Gain calculation: trackGain=${trackGain}, trackVolume=${track.volume}, finalGain=${finalGain}`);
                const gainNode = new Tone.Gain(finalGain);
                player.connect(gainNode);
                gainNode.toDestination();

                const startSeconds = barsToSeconds(clip.startBar - 1, this.currentProject.bpm);
                const durationSeconds = barsToSeconds(clip.lengthBars, this.currentProject.bpm);
                const transportTime = barsToTransportTime(clip.startBar);
                
                console.log(`[AudioEngine] Scheduling: startSeconds=${startSeconds}, durationSeconds=${durationSeconds}, transportTime=${transportTime}`);

                const startEventId = this.transport.schedule((time) => {
                  console.log(`[AudioEngine] Scheduled event fired for: ${track.name}, time: ${time}`);
                  player.start(time, startSeconds, durationSeconds);
                }, transportTime);

                this.scheduledEventIds.push(startEventId);
                this.audioPlayers.set(track.id, player);
                console.log('[AudioEngine] Re-scheduled audio track:', track.name);
              } else {
                console.error(`[AudioEngine] Failed to load buffer for: ${track.name}`);
              }
            } else {
              console.error(`[AudioEngine] No clip found for: ${track.name}`);
            }
          }
        }
      } else {
        console.log('[AudioEngine] No audio tracks to reschedule, audioTracksCount:', audioTracksCount);
      }

      console.info('[AudioEngine] Starting transport', {
        contextState: context.state,
        transportSeconds: this.transport.seconds,
        transportPosition: this.transport.position,
        transportBpm: this.transport.bpm.value,
        audioTracks: audioTracksCount
      });

      if (this.transport.state !== 'started') {
        await Tone.start();
        await resumeNativeAudioContext();
        console.info('[AudioEngine] Tone context state:', Tone.context.state);
        this.transport.start();
      }
      this.publish({
        ...this.clearErrorState(),
        isPlaying: true,
        isLoadingVoices: false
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

  pause(): void {
    console.log('[AudioEngine] Pause called, transport state:', this.transport.state);
    
    if (this.transport.state !== 'started') {
      console.log('[AudioEngine] Transport not started, skipping pause');
      return;
    }

    this.clearPlayheadInterval();

    for (const player of this.audioPlayers.values()) {
      try {
        player.stop();
        console.log('[AudioEngine] Stopped audio player');
      } catch (e) {
        console.warn('[AudioEngine] Error stopping player:', e);
      }
    }

    this.transport.pause();
    console.log('[AudioEngine] Transport paused, new state:', this.transport.state);
    void instrumentManager.stopAll(true);
    this.publish({
      ...this.state,
      isPlaying: false
    });
  }

  stop(): void {
    this.clearPlayheadInterval();
    this.transport.stop();
    void instrumentManager.stopAll(true);
    if (this.clipPreview && this.currentProject) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.cancelScheduledEvents();
      this.disposeAudioPlayers();
      this.disposeVoices();
      void this.loadProject(this.currentProject);
    }
    this.publish({
      ...this.state,
      isPlaying: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0
    });
  }

  setBPM(bpm: number): void {
    this.transport.bpm.rampTo(bpm, 0.08);

    if (this.currentProject) {
      this.applyTransportLoopInternal(this.currentProject);
    }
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
    const projectEnd = getProjectLength(project);

    if (this.loopPlaybackEnabled) {
      this.transport.loop = true;
      this.transport.loopStart = barsToTransportTime(this.loopStartBar);
      this.transport.loopEnd = barsToTransportTime(this.loopEndBar);
    } else {
      this.transport.loop = false;
      this.transport.loopStart = barsToTransportTime(0);
      this.transport.loopEnd = barsToTransportTime(projectEnd);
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
    const bpb = beatsPerBarFromProject(project);
    this.transport.position = barsToTransportTimeWithMeter(targetBar, bpb);
    const seconds = barsToSeconds(targetBar, project.bpm);
    this.publish({
      ...this.state,
      currentPlayhead: targetBar,
      currentTimeSeconds: seconds
    });
    if (this.transport.state === 'started') {
      this.syncPlayhead(project);
    }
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
      const linear = clamp(dbToGain(track.volume), 0.05, 1.5);
      const combined = clamp(routeGain * linear, 0.001, 2);
      voice.velocityScale = clamp(routeGain * linear, 0.05, 1.5);
      voice.voiceGain.gain.value = combined;
      if (voice.panNode) {
        voice.panNode.pan.value = clamp(track.pan, -1, 1);
      }
    }
  }

  getPlayheadBars(): number {
    const bpm = this.currentProject?.bpm ?? 120;
    return this.transport.seconds / barsToSeconds(1, bpm);
  }

  dispose(): void {
    this.loadToken += 1;
    this.currentProject = null;
    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeVoices();
    this.disposeAudioPlayers();
    this.audioBufferCache.clear();
    void instrumentManager.stopAll(true);
    this.clearPlayheadInterval();

    this.publish({
      isReady: false,
      isPlaying: false,
      isInitializing: false,
      isLoadingVoices: false,
      engineMode: 'soundfont',
      currentPlayhead: 0,
      currentTimeSeconds: 0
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

    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeAudioPlayers();
    this.disposeVoices();
    await instrumentManager.stopAll(true);

    this.currentProject = project;
    this.transport.bpm.value = project.bpm;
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
    let scheduledAny = false;
    for (const note of filterValidNotes(clip.notes)) {
      const windowed = attackReleaseBarsInClipWindow(clip, note);
      if (!windowed) {
        continue;
      }
      const attackLocal = windowed.attackBars - t0;
      const releaseLocal = Math.min(windowed.releaseBars - t0, clipLenBars);
      if (releaseLocal <= attackLocal + 1e-6) {
        continue;
      }
      const attackEventId = this.transport.schedule(
        (time) => {
          triggerVoiceAttack(voice, note, project.bpm, time, trackGain);
        },
        barsToTransportTime(attackLocal)
      );
      const releaseEventId = this.transport.schedule(
        (time) => {
          triggerVoiceRelease(voice, note, time);
        },
        barsToTransportTime(releaseLocal)
      );
      this.scheduledEventIds.push(attackEventId, releaseEventId);
      scheduledAny = true;
    }
    if (!scheduledAny) {
      this.clipPreview = null;
      this.clipPreviewEndBars = null;
      this.disposeVoices();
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
    this.publish({
      ...this.clearErrorState(),
      isReady: true,
      isPlaying: true,
      isLoadingVoices: false,
      lastLoadedProjectId: project.id,
      engineMode: voiceMode(this.voices.values())
    });
  }

  async resumeClipPreview(): Promise<void> {
    if (!this.clipPreview) {
      return;
    }
    await resumeNativeAudioContext();
    await Promise.all(
      [...this.voices.values()].map(async (voice) => {
        await prepareVoiceInstrument(voice);
      })
    );
    await wireVoicesToMasterBus(this.voices);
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
    this.clearPlayheadInterval();
    this.clipPreview = null;
    this.clipPreviewEndBars = null;
    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeAudioPlayers();
    this.disposeVoices();
    void instrumentManager.stopAll(true);
    if (this.currentProject) {
      try {
        await this.loadProject(this.currentProject);
      } catch {
        // best-effort restore
      }
    }
    this.publish({
      ...this.state,
      isPlaying: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0
    });
  }
}

export const audioEngine = new AudioEngine();
