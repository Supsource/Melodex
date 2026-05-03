import { instrumentManager, type SynthesizedVoice } from '../../audio/engine/instrumentManager';
import { clamp, dbToGain } from '@common/audioRender';
import { createEffectsChain, type EffectsChain } from '../audio/effectsChain';
import { getNativeAudioContext } from '../../audio/engine/audioContext';
import type {
  AudioInstrumentId,
  MidiNoteEvent,
  MusicProject,
  Track,
  TrackType
} from '@common/types';

const DRUM_CHANNEL = 9;
const MELODIC_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15] as const;

export interface TrackVoice {
  kind: 'soundfont' | 'synthesized';
  instrumentId: AudioInstrumentId;
  trackType: TrackType;
  channel: number;
  pan: number;
  velocityScale: number;
  /** GM program from composition catalog; passed through to soundfont program change. */
  gmProgram?: number;
  panNode?: StereoPannerNode;
  voiceGain: GainNode;
  effectsChain?: EffectsChain;
  instrumentPromise?: ReturnType<typeof instrumentManager.getInstrument>;
}

function usesDrumChannel(trackType: TrackType): boolean {
  return ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'].includes(trackType);
}

function createTrackVoice(
  track: Track,
  channel: number,
  audioContext: AudioContext
): TrackVoice {
  const panNode = audioContext.createStereoPanner();
  panNode.pan.value = clamp(track.pan, -1, 1);

  const voiceGain = audioContext.createGain();
  voiceGain.gain.value = clamp(dbToGain(track.volume), 0.05, 1.5);

  return {
    kind: 'soundfont',
    instrumentId: track.instrumentId ?? 'synth_poly',
    trackType: track.type,
    channel,
    pan: clamp(track.pan, -1, 1),
    velocityScale: clamp(dbToGain(track.volume), 0.05, 1.5),
    ...(typeof track.gmProgram === 'number' ? { gmProgram: track.gmProgram } : {}),
    panNode,
    voiceGain
  };
}

export function connectVoiceToEffects(voice: TrackVoice): void {
  if (!voice.panNode || !voice.voiceGain) {
    return;
  }

  voice.panNode.connect(voice.voiceGain);
}

export function getVoiceOutput(voice: TrackVoice): AudioNode {
  return voice.voiceGain ?? (voice.panNode as AudioNode);
}

function ensureVoiceInstrument(voice: TrackVoice) {
  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(voice.instrumentId, {
      channel: voice.channel,
      trackType: voice.trackType,
      ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {})
    });
  }

  return voice.instrumentPromise;
}

export async function prepareVoiceInstrument(voice: TrackVoice): Promise<void> {
  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(voice.instrumentId, {
      channel: voice.channel,
      trackType: voice.trackType,
      ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {})
    });
  }

  await voice.instrumentPromise;
}

export function disposeVoice(voice: TrackVoice): void {
  if (voice.panNode) {
    voice.panNode.disconnect();
  }
  if (voice.voiceGain) {
    voice.voiceGain.disconnect();
  }
  if (voice.effectsChain) {
    voice.effectsChain.dispose();
  }

  instrumentManager.releaseInstrument(voice.instrumentId, {
    channel: voice.channel,
    trackType: voice.trackType,
    ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {})
  });
}

export function triggerVoiceAttack(
  voice: TrackVoice,
  noteEvent: MidiNoteEvent,
  _bpm: number,
  time: number,
  trackGain: number = 1
): void {
  if (trackGain <= 0) {
    return;
  }

  const scaledVelocity = noteEvent.velocity * voice.velocityScale * trackGain;
  const velocity = clamp(scaledVelocity, 0.02, 1);

  void ensureVoiceInstrument(voice)
    .then((instrument) => instrumentManager.noteOn(instrument, noteEvent.midi, velocity, time))
    .catch((error) => {
      console.error(`[AudioGraph] Unable to trigger note on for ${voice.kind}`, {
        instrumentId: voice.instrumentId,
        midi: noteEvent.midi,
        error
      });
    });
}

export function triggerVoiceRelease(voice: TrackVoice, noteEvent: MidiNoteEvent, time: number): void {
  void ensureVoiceInstrument(voice)
    .then((instrument) => instrumentManager.noteOff(instrument, noteEvent.midi, time))
    .catch((error) => {
      console.error(`[AudioGraph] Unable to trigger note off for ${voice.kind}`, {
        instrumentId: voice.instrumentId,
        midi: noteEvent.midi,
        error
      });
    });
}

export async function buildVoiceMap(
  _project: MusicProject,
  tracks: Track[],
  _destination?: AudioNode,
  _preferSoundfonts?: boolean
): Promise<Map<string, TrackVoice>> {
  const audioContext = getNativeAudioContext();
  const voices = new Map<string, TrackVoice>();
  let melodicChannelIndex = 0;

  const trackSummary = tracks.map((track, index) => {
    const melodicChannel = MELODIC_CHANNELS[index % MELODIC_CHANNELS.length] ?? MELODIC_CHANNELS[0];
    const channel = usesDrumChannel(track.type) ? DRUM_CHANNEL : melodicChannel;
    return {
      trackId: track.id,
      name: track.name,
      type: track.type,
      instrumentId: track.instrumentId,
      channel,
      isDrumChannel: usesDrumChannel(track.type)
    };
  });
  console.info('[AudioGraph] Building voice map:', trackSummary);

  melodicChannelIndex = 0;
  for (const track of tracks) {
    const melodicChannel =
      MELODIC_CHANNELS[melodicChannelIndex++ % MELODIC_CHANNELS.length] ?? MELODIC_CHANNELS[0];
    const channel = usesDrumChannel(track.type)
      ? DRUM_CHANNEL
      : melodicChannel;

    const voice = createTrackVoice(track, channel, audioContext);
    voices.set(track.id, voice);
  }

  return voices;
}
