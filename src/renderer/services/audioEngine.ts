import * as Tone from 'tone';

import { defaultInstrumentForTrackType } from '@common/audio';
import { barsToSeconds, barsToTransportTime } from '@common/audioRender';
import { getProjectLength } from '@common/project';
import type { AudioEngineMode, AudioInstrumentId, AudioPlaybackState, MusicProject, Track } from '@common/types';
import { getToneTransport, resumeNativeAudioContext } from '../../audio/engine/audioContext';
import { instrumentManager } from '../../audio/engine/instrumentManager';
import {
  buildVoiceMap,
  disposeVoice,
  prepareVoiceInstrument,
  triggerVoiceAttack,
  triggerVoiceRelease,
  type TrackVoice
} from './audioGraph';

const PLAYHEAD_POLL_INTERVAL_MS = 50;

function voiceMode(voices: Iterable<TrackVoice>): AudioEngineMode {
  void voices;
  return 'soundfont';
}

class AudioEngine {
  private voices = new Map<string, TrackVoice>();

  private trackInstrumentOverrides = new Map<string, AudioInstrumentId>();

  private trackGainMap = new Map<string, number>();

  private scheduledEventIds: number[] = [];

  private playheadInterval: number | null = null;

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

  private initialized = false;

  private loadToken = 0;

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

  private async buildPreferredVoices(project: MusicProject): Promise<Map<string, TrackVoice>> {
    return this.buildTrackVoices(project);
  }

  private clearPlayheadInterval(): void {
    if (this.playheadInterval !== null) {
      window.clearInterval(this.playheadInterval);
      this.playheadInterval = null;
    }
  }

  private syncPlayhead(project: MusicProject): void {
    this.clearPlayheadInterval();
    const projectLength = getProjectLength(project);

    this.playheadInterval = window.setInterval(() => {
      const currentTimeSeconds = this.transport.seconds;
      const currentPlayhead = currentTimeSeconds / barsToSeconds(1, project.bpm);

      if (currentPlayhead >= projectLength) {
        this.stop();
        return;
      }

      this.publish({
        ...this.state,
        currentPlayhead,
        currentTimeSeconds,
        isPlaying: this.transport.state === 'started'
      });
    }, PLAYHEAD_POLL_INTERVAL_MS);
  }

  private publish(state: AudioPlaybackState): void {
    this.state = state;
    this.subscribers.forEach((subscriber) => subscriber(this.state));
  }

  private disposeVoices(): void {
    this.voices.forEach((voice) => {
      disposeVoice(voice);
    });
    this.voices.clear();
  }

  private cancelScheduledEvents(): void {
    for (const eventId of this.scheduledEventIds) {
      this.transport.clear(eventId);
    }

    this.scheduledEventIds = [];
  }

  clear(): void {
    this.loadToken += 1;
    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeVoices();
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

  private scheduleProject(project: MusicProject, voices: Map<string, TrackVoice>, disposeAndResetVoices: boolean = true): void {
    const resumePlayback = this.transport.state === 'started';
    const resumeSeconds = this.transport.seconds;

    this.transport.stop();
    this.cancelScheduledEvents();
    
    if (disposeAndResetVoices) {
      this.disposeVoices();
      void instrumentManager.stopAll(true);
    }

    this.transport.bpm.value = project.bpm;
    this.transport.position = 0;
    this.transport.loop = false;
    this.transport.loopEnd = barsToTransportTime(getProjectLength(project));

    this.trackGainMap.clear();

    for (const track of project.tracks) {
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

      for (const clip of track.midiData?.clips ?? []) {
        for (const noteEvent of clip.notes) {
          const attackEventId = this.transport.schedule((time) => {
            triggerVoiceAttack(voice, noteEvent, project.bpm, time, trackGain);
          }, barsToTransportTime(noteEvent.time));

          const releaseEventId = this.transport.schedule((time) => {
            triggerVoiceRelease(voice, noteEvent, time);
          }, barsToTransportTime(noteEvent.time + noteEvent.duration));

          this.scheduledEventIds.push(attackEventId, releaseEventId);
        }
      }
    }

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

    this.scheduleProject(project, soundfontVoices);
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

      this.scheduleProject(project, voices);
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

      if (this.transport.state === 'started') {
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

      const context = await resumeNativeAudioContext();

      console.info('[AudioEngine] Starting transport', {
        contextState: context.state,
        transportSeconds: this.transport.seconds
      });

      await Tone.start();
      console.info('[AudioEngine] Tone context state:', Tone.context.state);

      this.transport.start();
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
    if (this.transport.state !== 'started') {
      return;
    }

    this.transport.pause();
    void instrumentManager.stopAll(true);
    this.publish({
      ...this.state,
      isPlaying: false
    });
  }

  stop(): void {
    this.transport.stop();
    void instrumentManager.stopAll(true);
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
      this.transport.loopEnd = barsToTransportTime(getProjectLength(this.currentProject));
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
    if (!this.currentProject) {
      return;
    }

    const wasPlaying = this.transport.state === 'started';
    const currentSeconds = this.transport.seconds;

    this.scheduleProject(this.currentProject, this.voices, false);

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
    const targetBar = Math.max(0, Math.min(bar, this.currentProject ? getProjectLength(this.currentProject) : bar));
    this.transport.position = `${Math.floor(targetBar)}:0:0`;
    this.publish({
      ...this.state,
      currentPlayhead: targetBar,
      currentTimeSeconds: barsToSeconds(targetBar, this.currentProject?.bpm ?? 120)
    });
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
}

export const audioEngine = new AudioEngine();
