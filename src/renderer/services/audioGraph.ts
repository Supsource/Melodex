import { defaultInstrumentForTrackType } from '@common/audio';
import {
  buildTrackInstrumentDebug,
  getTrackInstrumentResolutionForPlayback,
  resolveUserEngineOverride,
  type TrackInstrumentDebug
} from '../../audio/instrumentResolution';
import type { InstrumentId } from '../../audio/instruments/instrumentRegistry';
import { instrumentManager, type SynthesizedVoice } from '../../audio/engine/instrumentManager';
import { soundfontEngine } from '../../audio/engine/soundfontEngine';
import { clamp, dbToGain } from '@common/audioRender';
import { createEffectsChain, type EffectsChain } from '../audio/effectsChain';
import { getNativeAudioContext } from '../../audio/engine/audioContext';
import { getMasterBus } from '../audio/masterBus';
import { getSendBuses } from '../../audio/mixing/sendBuses';
import { recipeForStyle } from '../../audio/mixing/genreMixPresets';
import type {
  AudioInstrumentId,
  MidiNoteEvent,
  MusicStyle,
  MusicProject,
  Track,
  TrackType
} from '@common/types';

const DRUM_CHANNEL = 9;
const MELODIC_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15] as const;

export interface TrackVoice {
  kind: 'soundfont' | 'synthesized';
  /** Resolved engine id used for `instrumentManager` / playback. */
  instrumentId: AudioInstrumentId;
  /** Original `track.instrumentId` (AI or stored intent); not mutated by override resolution. */
  requestedInstrumentId?: string;
  /** Same as `instrumentId`; set explicitly for debug overlays. */
  resolvedInstrumentId: InstrumentId;
  /** Per-track resolution outcome for debug UI. */
  instrumentDebug: TrackInstrumentDebug;
  trackType: TrackType;
  channel: number;
  pan: number;
  velocityScale: number;
  trackId: string;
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
  audioContext: AudioContext,
  options?: { engineOverrideId?: string }
): TrackVoice {
  const panNode = audioContext.createStereoPanner();
  panNode.pan.value = clamp(track.pan, -1, 1);

  const voiceGain = audioContext.createGain();
  voiceGain.gain.value = clamp(dbToGain(track.volume), 0.05, 1.5);

  const requestedInstrumentId = track.instrumentId;
  let resolved: InstrumentId;
  let usedFallback: boolean;

  if (options?.engineOverrideId != null) {
    const o = resolveUserEngineOverride(options.engineOverrideId, track.id, track.role);
    resolved = o.resolvedInstrumentId;
    usedFallback = o.usedFallback;
  } else if (!track.instrumentId?.length) {
    resolved = defaultInstrumentForTrackType(track.type);
    usedFallback = false;
  } else {
    const r = getTrackInstrumentResolutionForPlayback(track.instrumentId, track.role);
    resolved = r.resolvedInstrumentId;
    usedFallback = r.usedFallback;
  }

  const instrumentDebug = buildTrackInstrumentDebug(
    requestedInstrumentId,
    resolved,
    track.role,
    usedFallback
  );

  return {
    kind: 'soundfont',
    instrumentId: resolved,
    ...((requestedInstrumentId != null && requestedInstrumentId.length > 0) ? { requestedInstrumentId } : {}),
    resolvedInstrumentId: resolved,
    instrumentDebug,
    trackType: track.type,
    trackId: track.id,
    channel,
    pan: clamp(track.pan, -1, 1),
    velocityScale: clamp(dbToGain(track.volume), 0.05, 1.5),
    panNode,
    voiceGain
  };
}

export function connectVoiceToEffects(voice: TrackVoice): void {
  if (!voice.panNode || !voice.voiceGain) {
    return;
  }

  if (voice.effectsChain) {
    voice.panNode.connect(voice.effectsChain.input);
    voice.effectsChain.output.connect(voice.voiceGain);
    return;
  }

  voice.panNode.connect(voice.voiceGain);
}

export function getVoiceOutput(voice: TrackVoice): AudioNode {
  return voice.voiceGain ?? (voice.panNode as AudioNode);
}

/** Data for a debug overlay: requested vs resolved, role, and whether role fallback was used. */
export function getTrackVoiceInstrumentDebug(voice: TrackVoice): TrackInstrumentDebug {
  return voice.instrumentDebug;
}

function ensureVoiceInstrument(voice: TrackVoice) {
  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(voice.instrumentId, {
      channel: voice.channel,
      trackType: voice.trackType
    });
  }

  return voice.instrumentPromise;
}

export async function prepareVoiceInstrument(voice: TrackVoice): Promise<void> {
  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(voice.instrumentId, {
      channel: voice.channel,
      trackType: voice.trackType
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

  instrumentManager.releaseInstrument(voice.resolvedInstrumentId, {
    channel: voice.channel,
    trackType: voice.trackType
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

export type BuildVoiceMapOptions = {
  /** Per-track user UI engine id; validated as direct engine id, never re-mapped through AI registry. */
  engineOverrideByTrackId?: ReadonlyMap<string, string> | Map<string, string>;
};

export async function buildVoiceMap(
  project: MusicProject,
  tracks: Track[],
  _destination?: AudioNode,
  _preferSoundfonts?: boolean,
  options?: BuildVoiceMapOptions
): Promise<Map<string, TrackVoice>> {
  const audioContext = getNativeAudioContext();
  const masterBus = getMasterBus(audioContext);
  const sendBuses = getSendBuses(audioContext);
  const mixRecipe = recipeForStyle((project.metadata.style as MusicStyle | undefined));
  masterBus.applyConfig(mixRecipe.master);
  sendBuses.applyConfig(mixRecipe.sends);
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

    const o = options?.engineOverrideByTrackId?.get(track.id);
    const voice = createTrackVoice(
      track,
      channel,
      audioContext,
      o != null && o.length > 0 ? { engineOverrideId: o } : undefined
    );
    voice.effectsChain = createEffectsChain(track.type, audioContext);
    connectVoiceToEffects(voice);

    if (voice.kind === 'soundfont') {
      const sourceNode = await soundfontEngine.getTrackOutputNode(
        track.id,
        voice.channel,
        track.type,
        track.effects,
        project.metadata.style as MusicStyle | undefined
      );
      sourceNode.connect(voice.panNode!);
      voice.voiceGain.connect(masterBus.input);
    } else {
      voice.voiceGain.connect(masterBus.input);
    }
    voices.set(track.id, voice);
  }

  return voices;
}
