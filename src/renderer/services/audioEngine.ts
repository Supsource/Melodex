import * as Tone from 'tone';

import type { AudioPlaybackState, MidiNoteEvent, MusicProject, Track } from '@common/types';

interface DrumVoices {
  kick: Tone.MembraneSynth;
  snare: Tone.NoiseSynth;
  hat: Tone.MetalSynth;
}

interface TrackVoice {
  synth?: Tone.PolySynth | Tone.MonoSynth | Tone.Synth;
  drums?: DrumVoices;
  gain: Tone.Gain;
  panner: Tone.Panner;
}

function barsToTransportTime(bars: number): string {
  const wholeBars = Math.floor(bars);
  const beatsFloat = (bars - wholeBars) * 4;
  const beats = Math.floor(beatsFloat);
  const sixteenths = Math.round((beatsFloat - beats) * 4);
  return `${wholeBars}:${beats}:${sixteenths}`;
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function createDrumVoices(): DrumVoices {
  return {
    kick: new Tone.MembraneSynth({
      pitchDecay: 0.05,
      octaves: 5,
      envelope: { attack: 0.001, decay: 0.22, sustain: 0.01, release: 0.2 }
    }),
    snare: new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.14, sustain: 0 }
    }),
    hat: new Tone.MetalSynth({
      envelope: { attack: 0.001, decay: 0.05, release: 0.03 },
      harmonicity: 5.1,
      resonance: 3200,
      modulationIndex: 32
    })
  };
}

function createTrackVoice(track: Track): TrackVoice {
  const gain = new Tone.Gain(dbToGain(track.volume)).toDestination();
  const panner = new Tone.Panner(track.pan).connect(gain);

  if (track.type === 'drums') {
    const drums = createDrumVoices();
    drums.kick.connect(panner);
    drums.snare.connect(panner);
    drums.hat.connect(panner);
    return { drums, gain, panner };
  }

  if (track.type === 'bass') {
    const synth = new Tone.MonoSynth({
      oscillator: { type: 'triangle' },
      filter: { Q: 1, type: 'lowpass', rolloff: -24 },
      envelope: { attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.5 }
    }).connect(panner);
    return { synth, gain, panner };
  }

  if (track.type === 'piano' || track.type === 'synth' || track.type === 'strings') {
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: track.type === 'strings' ? 'sawtooth' : 'triangle' },
      envelope: {
        attack: track.type === 'strings' ? 0.12 : 0.03,
        decay: 0.2,
        sustain: 0.6,
        release: track.type === 'strings' ? 1.2 : 0.8
      }
    }).connect(panner);
    return { synth, gain, panner };
  }

  const synth = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: 0.7 }
  }).connect(panner);

  return { synth, gain, panner };
}

class AudioEngine {
  private voices = new Map<string, TrackVoice>();

  private playheadInterval: number | null = null;

  private state: AudioPlaybackState = {
    isReady: false,
    isPlaying: false,
    currentPlayhead: 0
  };

  private subscribers = new Set<(state: AudioPlaybackState) => void>();

  private readonly transport = Tone.getTransport();

  private syncPlayhead(project: MusicProject): void {
    if (this.playheadInterval !== null) {
      window.clearInterval(this.playheadInterval);
    }

    this.playheadInterval = window.setInterval(() => {
      const barDurationSeconds = 240 / project.bpm;
      const currentPlayhead = this.transport.seconds / barDurationSeconds;
      this.publish({
        ...this.state,
        currentPlayhead,
        isPlaying: this.transport.state === 'started'
      });
    }, 60);
  }

  private publish(state: AudioPlaybackState): void {
    this.state = state;
    this.subscribers.forEach((subscriber) => subscriber(this.state));
  }

  subscribe(subscriber: (state: AudioPlaybackState) => void): () => void {
    this.subscribers.add(subscriber);
    subscriber(this.state);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  private triggerDrum(noteEvent: MidiNoteEvent, voices: DrumVoices, time: number): void {
    if (noteEvent.midi <= 36) {
      voices.kick.triggerAttackRelease('C1', barsToTransportTime(noteEvent.duration), time, noteEvent.velocity);
      return;
    }

    if (noteEvent.midi <= 40) {
      voices.snare.triggerAttackRelease(barsToTransportTime(noteEvent.duration), time, noteEvent.velocity);
      return;
    }

    voices.hat.triggerAttackRelease('16n', time, noteEvent.velocity);
  }

  private scheduleTrack(track: Track, hasSolo: boolean): void {
    if (track.muted || (hasSolo && !track.solo)) {
      return;
    }

    const voice = createTrackVoice(track);
    this.voices.set(track.id, voice);

    for (const clip of track.midiData?.clips ?? []) {
      for (const noteEvent of clip.notes) {
        this.transport.schedule((time) => {
          if (voice.drums) {
            this.triggerDrum(noteEvent, voice.drums, time);
            return;
          }

          voice.synth?.triggerAttackRelease(
            noteEvent.pitch,
            barsToTransportTime(noteEvent.duration),
            time,
            noteEvent.velocity
          );
        }, barsToTransportTime(noteEvent.time));
      }
    }
  }

  async loadProjectToAudio(project: MusicProject): Promise<void> {
    await Tone.start();
    this.dispose();

    this.transport.bpm.value = project.bpm;
    this.transport.cancel(0);
    this.transport.position = 0;
    this.transport.loop = true;
    this.transport.loopEnd = barsToTransportTime(project.durationBars);

    const hasSolo = project.tracks.some((track) => track.solo);
    project.tracks.forEach((track) => {
      this.scheduleTrack(track, hasSolo);
    });

    this.syncPlayhead(project);
    this.publish({
      isReady: true,
      isPlaying: false,
      currentPlayhead: 0,
      lastLoadedProjectId: project.id
    });
  }

  async play(): Promise<void> {
    await Tone.start();
    this.transport.start();
    this.publish({
      ...this.state,
      isPlaying: true
    });
  }

  pause(): void {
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
      currentPlayhead: 0
    });
  }

  seek(bar: number): void {
    const target = Math.max(0, bar);
    this.transport.position = `${Math.floor(target)}:0:0`;
    this.publish({
      ...this.state,
      currentPlayhead: target
    });
  }

  dispose(): void {
    this.transport.stop();
    this.transport.cancel(0);

    if (this.playheadInterval !== null) {
      window.clearInterval(this.playheadInterval);
      this.playheadInterval = null;
    }

    this.voices.forEach((voice) => {
      voice.synth?.dispose();
      if (voice.drums) {
        voice.drums.kick.dispose();
        voice.drums.snare.dispose();
        voice.drums.hat.dispose();
      }
      voice.panner.dispose();
      voice.gain.dispose();
    });
    this.voices.clear();

    this.publish({
      ...this.state,
      isReady: false,
      isPlaying: false,
      currentPlayhead: 0
    });
  }
}

export const audioEngine = new AudioEngine();
