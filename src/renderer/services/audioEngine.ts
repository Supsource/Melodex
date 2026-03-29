import Soundfont, { type Player as SoundfontPlayer } from 'soundfont-player';
import * as Tone from 'tone';

import { defaultInstrumentForTrackType, isSoundfontInstrumentId } from '@common/audio';
import type {
  AudioEngineMode,
  AudioInstrumentId,
  AudioPlaybackState,
  MidiNoteEvent,
  MusicProject,
  Track
} from '@common/types';

type ToneSynth = Tone.PolySynth | Tone.MonoSynth | Tone.Synth | Tone.FMSynth | Tone.AMSynth;

interface DrumVoices {
  kick: Tone.MembraneSynth;
  snare: Tone.NoiseSynth;
  hat: Tone.MetalSynth;
}

interface OutputChain {
  gainNode: GainNode;
  pannerNode: StereoPannerNode;
}

interface ToneTrackVoice {
  kind: 'tone';
  instrumentId: AudioInstrumentId;
  synth: ToneSynth;
  output: OutputChain;
}

interface DrumTrackVoice {
  kind: 'drums';
  instrumentId: AudioInstrumentId;
  drums: DrumVoices;
  output: OutputChain;
}

interface SoundfontTrackVoice {
  kind: 'soundfont';
  instrumentId: AudioInstrumentId;
  player: SoundfontPlayer;
  output: OutputChain;
}

type TrackVoice = ToneTrackVoice | DrumTrackVoice | SoundfontTrackVoice;

const SOUND_FONT_FORMAT = 'mp3';
const SOUND_FONT_FAMILY = 'MusyngKite';
const SOUND_FONT_BASE_URL = (import.meta.env.PROD
  ? '/assets/soundfonts'
  : 'https://gleitz.github.io/midi-js-soundfonts').replace(/\/$/, '');
const PLAYHEAD_POLL_INTERVAL_MS = 50;
type SoundfontInstrumentId = Exclude<AudioInstrumentId, `fallback_${string}`>;

function barsToTransportTime(bars: number): string {
  const safeBars = Math.max(0, bars);
  const wholeBars = Math.floor(safeBars);
  const beatsFloat = (safeBars - wholeBars) * 4;
  const beats = Math.floor(beatsFloat);
  const sixteenths = Math.round((beatsFloat - beats) * 4);
  return `${wholeBars}:${beats}:${sixteenths}`;
}

function barsToSeconds(bars: number, bpm: number): number {
  return bars * (240 / Math.max(bpm, 1));
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function soundfontUrl(instrumentId: AudioInstrumentId): string {
  return `${SOUND_FONT_BASE_URL}/${SOUND_FONT_FAMILY}/${instrumentId}-${SOUND_FONT_FORMAT}.js`;
}

function createDrumVoices(): DrumVoices {
  return {
    kick: new Tone.MembraneSynth({
      pitchDecay: 0.045,
      octaves: 6,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.28, sustain: 0.01, release: 0.2 }
    }),
    snare: new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.14, sustain: 0, release: 0.05 }
    }),
    hat: new Tone.MetalSynth({
      harmonicity: 5.1,
      resonance: 2800,
      modulationIndex: 24,
      envelope: { attack: 0.001, decay: 0.04, release: 0.02 }
    })
  };
}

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

  private get rawContext(): AudioContext {
    return Tone.getContext().rawContext as AudioContext;
  }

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

  private createOutputChain(track: Track): OutputChain {
    const pannerNode = this.rawContext.createStereoPanner();
    const gainNode = this.rawContext.createGain();

    pannerNode.pan.value = clamp(track.pan, -1, 1);
    gainNode.gain.value = dbToGain(track.volume);
    pannerNode.connect(gainNode);
    gainNode.connect(this.rawContext.destination);

    return {
      gainNode,
      pannerNode
    };
  }

  private createFallbackVoice(track: Track): TrackVoice {
    const output = this.createOutputChain(track);
    const instrumentId = this.resolveTrackInstrument(track);

    if (track.type === 'drums' || instrumentId === 'fallback_drums') {
      const drums = createDrumVoices();
      drums.kick.connect(output.pannerNode);
      drums.snare.connect(output.pannerNode);
      drums.hat.connect(output.pannerNode);

      return {
        kind: 'drums',
        instrumentId: 'fallback_drums',
        drums,
        output
      };
    }

    if (track.type === 'bass' || instrumentId === 'fallback_bass') {
      const synth = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        filter: { Q: 1, type: 'lowpass', rolloff: -24 },
        envelope: { attack: 0.01, decay: 0.16, sustain: 0.45, release: 0.35 },
        filterEnvelope: {
          attack: 0.005,
          decay: 0.18,
          sustain: 0.25,
          release: 0.35,
          baseFrequency: 70,
          octaves: 2.4
        }
      }).connect(output.pannerNode);

      return {
        kind: 'tone',
        instrumentId: 'fallback_bass',
        synth,
        output
      };
    }

    if (track.type === 'piano' || instrumentId === 'fallback_piano') {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle8' },
        envelope: { attack: 0.01, decay: 0.22, sustain: 0.34, release: 1.1 }
      }).connect(output.pannerNode);

      return {
        kind: 'tone',
        instrumentId: 'fallback_piano',
        synth,
        output
      };
    }

    if (track.type === 'synth' || instrumentId === 'fallback_pad') {
      const synth = new Tone.PolySynth(Tone.AMSynth, {
        harmonicity: 1.5,
        envelope: { attack: 0.28, decay: 0.18, sustain: 0.5, release: 1.6 }
      }).connect(output.pannerNode);

      return {
        kind: 'tone',
        instrumentId: 'fallback_pad',
        synth,
        output
      };
    }

    if (track.type === 'strings' || instrumentId === 'fallback_strings') {
      const synth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 2.3,
        envelope: { attack: 0.18, decay: 0.2, sustain: 0.62, release: 1.8 }
      }).connect(output.pannerNode);

      return {
        kind: 'tone',
        instrumentId: 'fallback_strings',
        synth,
        output
      };
    }

    if (track.type === 'vocals' || instrumentId === 'fallback_vocals') {
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.08, decay: 0.16, sustain: 0.48, release: 1.25 }
      }).connect(output.pannerNode);

      return {
        kind: 'tone',
        instrumentId: 'fallback_vocals',
        synth,
        output
      };
    }

    if (track.type === 'fx' || instrumentId === 'fallback_fx') {
      const synth = new Tone.AMSynth({
        harmonicity: 3.4,
        envelope: { attack: 0.12, decay: 0.22, sustain: 0.22, release: 1.4 }
      }).connect(output.pannerNode);

      return {
        kind: 'tone',
        instrumentId: 'fallback_fx',
        synth,
        output
      };
    }

    const synth = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.02, decay: 0.18, sustain: 0.32, release: 0.9 }
    }).connect(output.pannerNode);

    return {
      kind: 'tone',
      instrumentId: 'fallback_generic',
      synth,
      output
    };
  }

  private async createSoundfontVoice(track: Track): Promise<TrackVoice | null> {
    const instrumentId = this.resolveTrackInstrument(track);

    if (!isSoundfontInstrumentId(instrumentId)) {
      return null;
    }

    const soundfontId = instrumentId as SoundfontInstrumentId;

    const output = this.createOutputChain(track);

    try {
      const player = await Soundfont.instrument(this.rawContext, soundfontId, {
        format: SOUND_FONT_FORMAT,
        soundfont: SOUND_FONT_FAMILY,
        destination: output.pannerNode,
        nameToUrl: (name: string) => soundfontUrl(name as AudioInstrumentId)
      });

      return {
        kind: 'soundfont',
        instrumentId,
        player,
        output
      };
    } catch {
      output.pannerNode.disconnect();
      output.gainNode.disconnect();
      return null;
    }
  }

  private clearPlayheadInterval(): void {
    if (this.playheadInterval !== null) {
      window.clearInterval(this.playheadInterval);
      this.playheadInterval = null;
    }
  }

  private syncPlayhead(project: MusicProject): void {
    this.clearPlayheadInterval();

    this.playheadInterval = window.setInterval(() => {
      const currentTimeSeconds = this.transport.seconds;
      const currentPlayhead = currentTimeSeconds / barsToSeconds(1, project.bpm);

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

  private disposeVoice(voice: TrackVoice): void {
    if (voice.kind === 'tone') {
      voice.synth.dispose();
    }

    if (voice.kind === 'drums') {
      voice.drums.kick.dispose();
      voice.drums.snare.dispose();
      voice.drums.hat.dispose();
    }

    if (voice.kind === 'soundfont') {
      voice.player.stop();
    }

    voice.output.pannerNode.disconnect();
    voice.output.gainNode.disconnect();
  }

  private disposeVoices(): void {
    this.voices.forEach((voice) => {
      this.disposeVoice(voice);
    });
    this.voices.clear();
  }

  private cancelScheduledEvents(): void {
    for (const eventId of this.scheduledEventIds) {
      this.transport.clear(eventId);
    }

    this.scheduledEventIds = [];
  }

  private triggerDrum(noteEvent: MidiNoteEvent, drums: DrumVoices, time: number): void {
    if (noteEvent.midi <= 36) {
      drums.kick.triggerAttackRelease('C1', 0.16, time, clamp(noteEvent.velocity, 0.05, 1));
      return;
    }

    if (noteEvent.midi <= 40) {
      drums.snare.triggerAttackRelease(0.12, time, clamp(noteEvent.velocity, 0.05, 1));
      return;
    }

    drums.hat.triggerAttackRelease('16n', time, clamp(noteEvent.velocity * 0.8, 0.05, 1));
  }

  private triggerVoice(voice: TrackVoice, noteEvent: MidiNoteEvent, bpm: number, time: number): void {
    const durationSeconds = Math.max(0.04, barsToSeconds(noteEvent.duration, bpm));
    const velocity = clamp(noteEvent.velocity, 0.05, 1);

    if (voice.kind === 'drums') {
      this.triggerDrum(noteEvent, voice.drums, time);
      return;
    }

    if (voice.kind === 'soundfont') {
      voice.player.play(noteEvent.pitch, time, {
        gain: velocity,
        duration: durationSeconds,
        release: Math.min(0.45, durationSeconds * 0.4)
      });
      return;
    }

    voice.synth.triggerAttackRelease(noteEvent.pitch, durationSeconds, time, velocity);
  }

  private scheduleProject(project: MusicProject, preferredVoices?: Map<string, TrackVoice>): void {
    const resumePlayback = this.transport.state === 'started';
    const resumeSeconds = this.transport.seconds;

    this.transport.stop();
    this.cancelScheduledEvents();
    this.disposeVoices();

    this.transport.bpm.value = project.bpm;
    this.transport.position = 0;
    this.transport.loop = true;
    this.transport.loopEnd = barsToTransportTime(project.durationBars);

    const hasSolo = project.tracks.some((track) => track.solo);

    for (const track of project.tracks) {
      if (track.muted || (hasSolo && !track.solo)) {
        continue;
      }

      const voice = preferredVoices?.get(track.id) ?? this.createFallbackVoice(track);
      this.voices.set(track.id, voice);

      for (const clip of track.midiData?.clips ?? []) {
        for (const noteEvent of clip.notes) {
          const eventId = this.transport.schedule((time) => {
            this.triggerVoice(voice, noteEvent, project.bpm, time);
          }, barsToTransportTime(noteEvent.time));

          this.scheduledEventIds.push(eventId);
        }
      }
    }

    const boundedSeconds = Math.min(
      Math.max(0, resumeSeconds),
      Math.max(0, barsToSeconds(project.durationBars, project.bpm) - 0.05)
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
    const soundfontVoices = new Map<string, TrackVoice>();

    for (const track of project.tracks) {
      const soundfontVoice = await this.createSoundfontVoice(track);

      if (token !== this.loadToken) {
        soundfontVoice && this.disposeVoice(soundfontVoice);
        return;
      }

      if (soundfontVoice) {
        soundfontVoices.set(track.id, soundfontVoice);
      }
    }

    if (token !== this.loadToken) {
      soundfontVoices.forEach((voice) => this.disposeVoice(voice));
      return;
    }

    if (soundfontVoices.size === 0) {
      this.publish({
        ...this.state,
        isLoadingVoices: false,
        engineMode: 'synth'
      });
      return;
    }

    this.scheduleProject(project, soundfontVoices);
    this.publish({
      ...this.state,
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

    this.publish({
      ...this.clearErrorState(),
      isLoadingVoices: true,
      lastLoadedProjectId: project.id,
    });

    this.scheduleProject(project);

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
      this.transport.loopEnd = barsToTransportTime(this.currentProject.durationBars);
    }
  }

  async updateTrackInstrument(trackId: string, newInstrument: AudioInstrumentId): Promise<void> {
    this.trackInstrumentOverrides.set(trackId, newInstrument);

    if (this.currentProject) {
      await this.loadProject(this.currentProject);
    }
  }

  seek(bar: number): void {
    const targetBar = Math.max(0, bar);
    this.transport.position = `${Math.floor(targetBar)}:0:0`;
    this.publish({
      ...this.state,
      currentPlayhead: targetBar,
      currentTimeSeconds: barsToSeconds(targetBar, this.currentProject?.bpm ?? 120)
    });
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
