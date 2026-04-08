import * as Tone from 'tone';

import { defaultInstrumentForTrackType } from '@common/audio';
import { barsToSeconds, barsToTransportTime } from '@common/audioRender';
import { getProjectLength } from '@common/project';
import type { AudioEngineMode, AudioInstrumentId, AudioPlaybackState, MusicProject, Track } from '@common/types';
import {
  buildVoiceMap,
  createFallbackVoice,
  disposeVoice,
  triggerVoice,
  type TrackVoice
} from './audioGraph';

const PLAYHEAD_POLL_INTERVAL_MS = 50;

function voiceMode(voices: Iterable<TrackVoice>): AudioEngineMode {
  let hasSoundfont = false;
  let hasFallback = false;

  for (const voice of voices) {
    if (voice.kind === 'soundfont') {
      hasSoundfont = true;
    } else {
      hasFallback = true;
    }
  }

  if (hasSoundfont && hasFallback) {
    return 'mixed';
  }

  if (hasSoundfont) {
    return 'soundfont';
  }

  return 'synth';
}

class AudioEngine {
  private voices = new Map<string, TrackVoice>();

  private trackInstrumentOverrides = new Map<string, AudioInstrumentId>();

  private scheduledEventIds: number[] = [];

  private playheadInterval: number | null = null;

  private state: AudioPlaybackState = {
    isReady: false,
    isPlaying: false,
    isInitializing: false,
    isLoadingVoices: false,
    engineMode: 'synth',
    currentPlayhead: 0,
    currentTimeSeconds: 0
  };

  private subscribers = new Set<(state: AudioPlaybackState) => void>();

  private readonly transport = Tone.getTransport();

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

  private async buildPreferredVoices(project: MusicProject): Promise<Map<string, TrackVoice>> {
    const transportDestination = (Tone.getContext().rawContext as AudioContext).destination;
    const tracks = project.tracks.map((track) => ({
      ...track,
      instrumentId: this.resolveTrackInstrument(track)
    }));

    return buildVoiceMap(project, tracks, transportDestination, true);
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
    this.clearPlayheadInterval();

    this.publish({
      ...this.clearErrorState(),
      isReady: false,
      isPlaying: false,
      isLoadingVoices: false,
      currentPlayhead: 0,
      currentTimeSeconds: 0,
      engineMode: 'synth'
    });
  }

  private scheduleProject(project: MusicProject, preferredVoices?: Map<string, TrackVoice>): void {
    const resumePlayback = this.transport.state === 'started';
    const resumeSeconds = this.transport.seconds;

    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeVoices();

    this.transport.bpm.value = project.bpm;
    this.transport.position = 0;
    this.transport.loop = false;
    this.transport.loopEnd = barsToTransportTime(getProjectLength(project));

    const hasSolo = project.tracks.some((track) => track.solo);

    for (const track of project.tracks) {
      if (track.muted || (hasSolo && !track.solo)) {
        continue;
      }

      const voice = preferredVoices?.get(track.id)
        ?? createFallbackVoice(
          {
            ...track,
            instrumentId: this.resolveTrackInstrument(track)
          },
          Tone.getContext().rawContext as AudioContext,
          (Tone.getContext().rawContext as AudioContext).destination
        );

      this.voices.set(track.id, voice);

      for (const clip of track.midiData?.clips ?? []) {
        for (const noteEvent of clip.notes) {
          const eventId = this.transport.schedule((time) => {
            triggerVoice(voice, noteEvent, project.bpm, time);
          }, barsToTransportTime(noteEvent.time));

          this.scheduledEventIds.push(eventId);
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

    this.scheduleProject(project);
    console.log('[AudioEngine] Scheduled note counts', trackClipCounts);

    // Soundfonts are treated as an enhancement layer. Playback is already armed
    // with Tone synths while the higher-quality voices load in parallel.
    void this.promoteSoundfonts(project, token);
  }

  async play(): Promise<void> {
    await this.init();

    if (this.transport.state === 'started') {
      return;
    }

    this.transport.start();
    this.publish({
      ...this.clearErrorState(),
      isPlaying: true
    });
  }

  pause(): void {
    if (this.transport.state !== 'started') {
      return;
    }

    this.transport.pause();
    this.publish({
      ...this.state,
      isPlaying: false
    });
  }

  stop(): void {
    this.transport.stop();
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
    this.clearPlayheadInterval();

    this.publish({
      isReady: false,
      isPlaying: false,
      isInitializing: false,
      isLoadingVoices: false,
      engineMode: 'synth',
      currentPlayhead: 0,
      currentTimeSeconds: 0
    });
  }
}

// When we move from CDN-hosted soundfonts to bundled assets or custom sample packs,
// keep this class as the transport/scheduling layer and swap the per-track voice
// factories. Tone.Sampler or a custom sample rack can slot into the same TrackVoice
// model without changing MusicProject, MIDI clips, or store integration.
export const audioEngine = new AudioEngine();
