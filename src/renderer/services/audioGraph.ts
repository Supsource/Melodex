import Soundfont, { type Player as SoundfontPlayer } from 'soundfont-player';
import * as Tone from 'tone';

import { isSoundfontInstrumentId } from '@common/audio';
import { barsToSeconds, clamp, dbToGain } from '@common/audioRender';
import type { AudioInstrumentId, MidiNoteEvent, MusicProject, Track } from '@common/types';

type ToneSynth = Tone.PolySynth | Tone.MonoSynth | Tone.Synth | Tone.FMSynth | Tone.AMSynth;

export interface DrumVoices {
  kick: Tone.MembraneSynth;
  snare: Tone.NoiseSynth;
  hat: Tone.MetalSynth;
}

export interface PercussionVoices {
  shaker: Tone.MetalSynth;
  rim: Tone.NoiseSynth;
  tambourine: Tone.MetalSynth;
}

export interface OutputChain {
  gainNode: GainNode;
  pannerNode: StereoPannerNode;
}

type AudioNodeContext = BaseAudioContext & {
  createGain: () => GainNode;
  createStereoPanner: () => StereoPannerNode;
};

export interface ToneTrackVoice {
  kind: 'tone';
  instrumentId: AudioInstrumentId;
  synth: ToneSynth;
  output: OutputChain;
}

export interface DrumTrackVoice {
  kind: 'drums';
  instrumentId: AudioInstrumentId;
  drums: DrumVoices;
  output: OutputChain;
}

export interface SoundfontTrackVoice {
  kind: 'soundfont';
  instrumentId: AudioInstrumentId;
  player: SoundfontPlayer;
  output: OutputChain;
}

export interface PercussionTrackVoice {
  kind: 'percussion';
  instrumentId: AudioInstrumentId;
  percussion: PercussionVoices;
  output: OutputChain;
}

export type TrackVoice = ToneTrackVoice | DrumTrackVoice | PercussionTrackVoice | SoundfontTrackVoice;

const SOUND_FONT_FORMAT = 'mp3';
const SOUND_FONT_FAMILY = 'MusyngKite';
const SOUND_FONT_BASE_URL = (import.meta.env.PROD
  ? '/assets/soundfonts'
  : 'https://gleitz.github.io/midi-js-soundfonts').replace(/\/$/, '');

type SoundfontInstrumentId =
  | 'acoustic_grand_piano'
  | 'electric_bass_finger'
  | 'pad_2_warm'
  | 'string_ensemble_1'
  | 'acoustic_guitar_nylon'
  | 'electric_guitar_clean'
  | 'choir_aahs'
  | 'fx_4_atmosphere'
  | 'synth_drum';

export function soundfontUrl(instrumentId: AudioInstrumentId): string {
  return `${SOUND_FONT_BASE_URL}/${SOUND_FONT_FAMILY}/${instrumentId}-${SOUND_FONT_FORMAT}.js`;
}

export function createOutputChain(context: AudioNodeContext, track: Track, destination: AudioNode): OutputChain {
  const pannerNode = context.createStereoPanner();
  const gainNode = context.createGain();

  pannerNode.pan.value = clamp(track.pan, -1, 1);
  gainNode.gain.value = dbToGain(track.volume);
  pannerNode.connect(gainNode);
  gainNode.connect(destination);

  return {
    gainNode,
    pannerNode
  };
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

function createPercussionVoices(): PercussionVoices {
  return {
    shaker: new Tone.MetalSynth({
      harmonicity: 7.5,
      resonance: 1800,
      modulationIndex: 18,
      envelope: { attack: 0.001, decay: 0.08, release: 0.03 }
    }),
    rim: new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 }
    }),
    tambourine: new Tone.MetalSynth({
      harmonicity: 6.1,
      resonance: 2400,
      modulationIndex: 22,
      envelope: { attack: 0.001, decay: 0.12, release: 0.04 }
    })
  };
}

export function createFallbackVoice(track: Track, context: AudioNodeContext, destination: AudioNode): TrackVoice {
  const output = createOutputChain(context, track, destination);
  const instrumentId = track.instrumentId;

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

  if (track.type === 'percussion' || instrumentId === 'fallback_percussion') {
    const percussion = createPercussionVoices();
    percussion.shaker.connect(output.pannerNode);
    percussion.rim.connect(output.pannerNode);
    percussion.tambourine.connect(output.pannerNode);

    return {
      kind: 'percussion',
      instrumentId: 'fallback_percussion',
      percussion,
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

  if (track.type === 'pads' || track.type === 'synth' || instrumentId === 'fallback_pad') {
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

  if (track.type === 'lead' || instrumentId === 'fallback_lead') {
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.01, decay: 0.12, sustain: 0.24, release: 0.45 }
    }).connect(output.pannerNode);

    return {
      kind: 'tone',
      instrumentId: 'fallback_lead',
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

  if (track.type === 'guitar' || instrumentId === 'fallback_guitar') {
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.002, decay: 0.18, sustain: 0.08, release: 0.42 }
    }).connect(output.pannerNode);

    return {
      kind: 'tone',
      instrumentId: 'fallback_guitar',
      synth,
      output
    };
  }

  if (track.type === 'ambient' || instrumentId === 'fallback_ambient') {
    const synth = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 1.2,
      envelope: { attack: 0.45, decay: 0.24, sustain: 0.7, release: 2.6 }
    }).connect(output.pannerNode);

    return {
      kind: 'tone',
      instrumentId: 'fallback_ambient',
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

export async function createSoundfontVoice(
  track: Track,
  context: AudioNodeContext,
  destination: AudioNode
): Promise<TrackVoice | null> {
  const instrumentId = track.instrumentId;

  if (!instrumentId || !isSoundfontInstrumentId(instrumentId)) {
    return null;
  }

  const soundfontId = instrumentId as SoundfontInstrumentId;
  const output = createOutputChain(context, track, destination);

  try {
    const player = await Soundfont.instrument(context as AudioContext, soundfontId, {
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

export function disposeVoice(voice: TrackVoice): void {
  if (voice.kind === 'tone') {
    voice.synth.dispose();
  }

  if (voice.kind === 'drums') {
    voice.drums.kick.dispose();
    voice.drums.snare.dispose();
    voice.drums.hat.dispose();
  }

  if (voice.kind === 'percussion') {
    voice.percussion.shaker.dispose();
    voice.percussion.rim.dispose();
    voice.percussion.tambourine.dispose();
  }

  if (voice.kind === 'soundfont') {
    voice.player.stop();
  }

  voice.output.pannerNode.disconnect();
  voice.output.gainNode.disconnect();
}

function triggerDrum(noteEvent: MidiNoteEvent, drums: DrumVoices, time: number): void {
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

function triggerPercussion(noteEvent: MidiNoteEvent, percussion: PercussionVoices, time: number): void {
  if (noteEvent.midi <= 37) {
    percussion.rim.triggerAttackRelease(0.06, time, clamp(noteEvent.velocity, 0.05, 1));
    return;
  }

  if (noteEvent.midi <= 55) {
    percussion.shaker.triggerAttackRelease('32n', time, clamp(noteEvent.velocity * 0.85, 0.05, 1));
    return;
  }

  percussion.tambourine.triggerAttackRelease('16n', time, clamp(noteEvent.velocity * 0.9, 0.05, 1));
}

export function triggerVoice(voice: TrackVoice, noteEvent: MidiNoteEvent, bpm: number, time: number): void {
  const durationSeconds = Math.max(0.04, barsToSeconds(noteEvent.duration, bpm));
  const velocity = clamp(noteEvent.velocity, 0.05, 1);

  if (voice.kind === 'drums') {
    triggerDrum(noteEvent, voice.drums, time);
    return;
  }

  if (voice.kind === 'percussion') {
    triggerPercussion(noteEvent, voice.percussion, time);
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

export async function buildVoiceMap(
  project: MusicProject,
  tracks: Track[],
  destination: AudioNode,
  preferSoundfonts: boolean
): Promise<Map<string, TrackVoice>> {
  const context = Tone.getContext().rawContext as AudioNodeContext;
  const voices = new Map<string, TrackVoice>();

  for (const track of tracks) {
    let voice: TrackVoice | null = null;

    if (preferSoundfonts) {
      voice = await createSoundfontVoice(track, context, destination);
    }

    if (!voice) {
      voice = createFallbackVoice(track, context, destination);
    }

    voices.set(track.id, voice);
  }

  return voices;
}
