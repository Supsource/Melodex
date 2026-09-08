import { instrumentManager } from '../../audio/engine/instrumentManager';
import { clamp, dbToGain } from '@common/audioRender';
import { createDynamicTrackFxChain, type DynamicTrackFxChain } from '../audio/effectsChain';
import { getProductionPreset, isFxKind, presetSends } from '../audio/productionPresets';
import {
  getNativeAudioContext,
  isOfflineAudioContext,
  type AnyWorkletCapableContext
} from '../../audio/engine/audioContext';
import { getMasterBus } from '../audio/masterBus';
import { soundfontEngine } from '../../audio/engine/soundfontEngine';
import { sfzEngine } from '../../audio/engine/sfzEngine';
import type {
  AudioInstrumentId,
  MidiNoteEvent,
  MusicProject,
  Track,
  TrackType
} from '@common/types';

const MELODIC_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15] as const;
/** GM / MIDI channel 10 (1-based) → 0-based index 9; percussion bank must stay on this channel for the soundfont worklet. */
const GM_DRUM_CHANNEL_ZERO_BASED = 9;

export interface TrackVoice {
  kind: 'soundfont' | 'synthesized' | 'sfz';
  instrumentId: AudioInstrumentId;
  trackType: TrackType;
  channel: number;
  pan: number;
  velocityScale: number;
  gmProgram?: number;
  panNode?: StereoPannerNode;
  voiceGain: GainNode;
  fxChain: DynamicTrackFxChain;
  /** @deprecated use fxChain */
  effectsChain?: DynamicTrackFxChain;
  instrumentPromise?: ReturnType<typeof instrumentManager.getInstrument>;
  meterAnalyserL?: AnalyserNode;
  meterAnalyserR?: AnalyserNode;
  meterSplitter?: ChannelSplitterNode;
  filterNode?: BiquadFilterNode;
  sidechainGain?: GainNode;
  sendGains?: Map<string, GainNode>;
}

let attackCounter = 0;
let releaseCounter = 0;

function usesDrumChannel(track: Pick<Track, 'type' | 'instrumentId'>): boolean {
  if (['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion', 'perc'].includes(track.type as string)) {
    return true;
  }
  const id = (track.instrumentId ?? '').toLowerCase();
  return (
    id.includes('drum') ||
    id.includes('kit') ||
    id.includes('beat') ||
    id.includes('dholak') ||
    id.includes('tabla') ||
    id.includes('percussion')
  );
}

function createTrackVoice(
  track: Track,
  channel: number,
  audioContext: AudioContext,
  getBpm: () => number
): TrackVoice {
  const panNode = audioContext.createStereoPanner();
  panNode.pan.value = clamp(track.pan, -1, 1);

  const voiceGain = audioContext.createGain();
  const trackLinearGain = clamp(dbToGain(track.volume), 0.05, 2.0);
  voiceGain.gain.value = trackLinearGain;

  const fxChain = createDynamicTrackFxChain(audioContext, getBpm);
  const preset = getProductionPreset(track.instrumentId);
  const inserts = track.insertFx && track.insertFx.length > 0 ? track.insertFx : preset?.inserts;
  if (inserts) {
    for (const insert of inserts) {
      if (isFxKind(insert.kind)) {
        fxChain.addEffectWithParams(insert.kind, insert.params);
      }
    }
  }
  if (preset && (!track.sends || track.sends.length === 0)) {
    track.sends = presetSends(preset);
  }
  if (preset && Math.abs(track.pan) < 0.001) {
    panNode.pan.value = clamp(preset.pan, -1, 1);
  }

  const meterSplitter = audioContext.createChannelSplitter(2);
  const meterAnalyserL = audioContext.createAnalyser();
  const meterAnalyserR = audioContext.createAnalyser();
  meterAnalyserL.fftSize = 256;
  meterAnalyserR.fftSize = 256;
  meterAnalyserL.smoothingTimeConstant = 0.8;
  meterAnalyserR.smoothingTimeConstant = 0.8;

  const filterNode = audioContext.createBiquadFilter();
  filterNode.type = 'lowpass';
  filterNode.frequency.value = 12000;
  filterNode.Q.value = 0.7;

  const sidechainGain = audioContext.createGain();
  sidechainGain.gain.value = 1;

  return {
    kind: 'soundfont',
    instrumentId: track.instrumentId ?? 'synth_poly',
    trackType: track.type,
    channel,
    pan: clamp(track.pan, -1, 1),
    velocityScale: 1.0,
    ...(typeof track.gmProgram === 'number' ? { gmProgram: track.gmProgram } : {}),
    panNode,
    voiceGain,
    fxChain,
    effectsChain: fxChain,
    meterAnalyserL,
    meterAnalyserR,
    meterSplitter,
    filterNode,
    sidechainGain,
    sendGains: new Map()
  };
}

export function connectVoiceInternals(voice: TrackVoice): void {
  if (!voice.panNode || !voice.fxChain || !voice.voiceGain || !voice.meterSplitter) {
    return;
  }

  // Disconnect external wiring only (panNode outputs, voiceGain outputs, meter outputs).
  // Do NOT disconnect fxChain.input/output directly — that destroys the internal
  // input→[effects]→output passthrough inside the effects chain.
  voice.panNode.disconnect();
  voice.voiceGain.disconnect();
  voice.meterSplitter.disconnect();
  voice.meterAnalyserL?.disconnect();
  voice.meterAnalyserR?.disconnect();

  // Rebuild the effects chain's internal wiring (input → [slots] → output).
  // This safely disconnects + reconnects the internal nodes without breaking
  // the chain, and is idempotent when no effect slots are configured.
  voice.fxChain.rebuild();

  const filter = voice.filterNode;
  const duck = voice.sidechainGain;
  if (filter && duck) {
    voice.panNode.connect(voice.fxChain.input);
    voice.fxChain.output.connect(filter);
    filter.connect(duck);
    duck.connect(voice.voiceGain);
    duck.connect(voice.meterSplitter);
  } else {
    voice.panNode.connect(voice.fxChain.input);
    voice.fxChain.output.connect(voice.voiceGain);
    voice.fxChain.output.connect(voice.meterSplitter);
  }
  voice.meterSplitter.connect(voice.meterAnalyserL!, 0);
  voice.meterSplitter.connect(voice.meterAnalyserR!, 1);
}

export function getVoiceOutput(voice: TrackVoice): AudioNode {
  return voice.voiceGain;
}

function ensureVoiceInstrument(voice: TrackVoice, context?: BaseAudioContext) {
  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(
      voice.instrumentId,
      {
        channel: voice.channel,
        trackType: voice.trackType,
        ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {})
      },
      context
    );
  }

  return voice.instrumentPromise;
}

export async function prepareVoiceInstrument(voice: TrackVoice, context?: BaseAudioContext): Promise<void> {
  console.log('[AudioGraph] prepareVoiceInstrument:', {
    instrumentId: voice.instrumentId,
    trackType: voice.trackType,
    channel: voice.channel,
    hasExistingPromise: !!voice.instrumentPromise
  });

  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(
      voice.instrumentId,
      {
        channel: voice.channel,
        trackType: voice.trackType,
        ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {})
      },
      context
    );
  }

  const inst = await voice.instrumentPromise;
  voice.kind =
    'kind' in inst && inst.kind === 'synthesized' ? 'synthesized' : 'kind' in inst && inst.kind === 'sfz' ? 'sfz' : 'soundfont';

  console.log('[AudioGraph] prepareVoiceInstrument ready:', {
    instrumentId: voice.instrumentId,
    kind: voice.kind,
    hasSynth: 'synth' in inst
  });

  if (voice.kind === 'synthesized' && voice.panNode && 'synth' in inst) {
    console.log('[AudioGraph] Connecting synth to mixer output');
    inst.synth.connectMixerOutput?.(voice.panNode);
  }
}

export async function connectVoiceFromWorklet(worklet: AudioWorkletNode, voice: TrackVoice): Promise<void> {
  if (!voice.panNode) {
    return;
  }
  try {
    worklet.disconnect(voice.panNode);
  } catch {
    /* noop */
  }

  if (voice.kind === 'soundfont' && voice.channel >= 0 && voice.channel < 16) {
    worklet.connect(voice.panNode, voice.channel);
  }
  if (voice.kind === 'sfz' && voice.channel >= 0 && voice.channel < 16) {
    worklet.connect(voice.panNode, voice.channel);
  }

  connectVoiceInternals(voice);
}

export function disposeVoice(voice: TrackVoice): void {
  resolvedInstrumentCache.delete(voice);
  console.warn('[AudioGraph] disposeVoice', {
    instrumentId: voice.instrumentId,
    trackType: voice.trackType,
    channel: voice.channel,
    hasPanNode: Boolean(voice.panNode),
    hasFxChain: Boolean(voice.fxChain),
    hasVoiceGain: Boolean(voice.voiceGain)
  });
  // Only try to disconnect from worklet if voice was soundfont-based; synthesized voices never wired to worklet.
  if (voice.kind === 'sfz' && voice.panNode) {
    const pNode = voice.panNode;
    void sfzEngine
      .getWorkletNode()
      .then((node) => {
        try {
          node.disconnect(pNode);
        } catch {
          /* noop */
        }
      })
      .catch(() => {});
  }

  if (voice.kind === 'soundfont' && voice.panNode) {
    const pNode = voice.panNode;
    void soundfontEngine
      .getWorkletNode()
      .then((node) => {
        try {
          node.disconnect(pNode);
        } catch {
          /* noop */
        }
      })
      .catch(() => {});
  }

  if (voice.panNode) {
    voice.panNode.disconnect();
  }
  if (voice.fxChain) {
    voice.fxChain.dispose();
  }
  if (voice.voiceGain) {
    voice.voiceGain.disconnect();
  }
  if (voice.meterSplitter) {
    voice.meterSplitter.disconnect();
  }
  if (voice.meterAnalyserL) {
    voice.meterAnalyserL.disconnect();
  }
  if (voice.meterAnalyserR) {
    voice.meterAnalyserR.disconnect();
  }

  instrumentManager.releaseInstrument(voice.instrumentId, {
    channel: voice.channel,
    trackType: voice.trackType,
    ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {})
  });
}

/** Cached resolved instruments to avoid async overhead on every note trigger */
const resolvedInstrumentCache = new WeakMap<TrackVoice, Awaited<ReturnType<typeof instrumentManager.getInstrument>>>();

export function triggerVoiceAttack(
  voice: TrackVoice,
  noteEvent: MidiNoteEvent,
  _bpm: number,
  time: number,
  trackGain: number = 1
): void {
  attackCounter += 1;

  if (trackGain <= 0) {
    return;
  }

  const scaledVelocity = (noteEvent.velocity / 127) * voice.velocityScale * trackGain;
  const velocity = clamp(scaledVelocity, 0.02, 1);

  if (attackCounter <= 5) {
    console.log('[Voice] attack', {
      n: attackCounter,
      pitch: noteEvent.pitch,
      vel: velocity.toFixed(3),
      kind: voice.kind,
      inst: voice.instrumentId
    });
  }

  const cached = resolvedInstrumentCache.get(voice);
  if (cached) {
    instrumentManager.noteOn(cached, noteEvent.pitch, velocity, time);
    return;
  }

  void ensureVoiceInstrument(voice)
    .then((instrument) => {
      resolvedInstrumentCache.set(voice, instrument);
      return instrumentManager.noteOn(instrument, noteEvent.pitch, velocity, time);
    })
    .catch((error) => {
      console.error(`[Voice] noteOn failed: ${voice.instrumentId} pitch=${noteEvent.pitch}`, error);
    });
}

export function triggerVoiceRelease(voice: TrackVoice, noteEvent: MidiNoteEvent, time: number): void {
  releaseCounter += 1;

  const cached = resolvedInstrumentCache.get(voice);
  if (cached) {
    instrumentManager.noteOff(cached, noteEvent.pitch, time);
    return;
  }

  void ensureVoiceInstrument(voice)
    .then((instrument) => {
      resolvedInstrumentCache.set(voice, instrument);
      return instrumentManager.noteOff(instrument, noteEvent.pitch, time);
    })
    .catch((error) => {
      console.error(`[Voice] noteOff failed: ${voice.instrumentId} pitch=${noteEvent.pitch}`, error);
    });
}

export async function buildVoiceMap(
  project: MusicProject,
  tracks: Track[],
  _destination?: AudioNode,
  _preferSoundfonts?: boolean,
  contextOverride?: BaseAudioContext
): Promise<Map<string, TrackVoice>> {
  const audioContext = (contextOverride as AudioContext | null) ?? getNativeAudioContext();
  const voices = new Map<string, TrackVoice>();
  let melodicChannelIndex = 0;

  const getBpm = () => Math.max(1, project.bpm || 120);

  const trackSummary = tracks.map((track, index) => {
    const melodicChannel = MELODIC_CHANNELS[index % MELODIC_CHANNELS.length] ?? MELODIC_CHANNELS[0];
    const channel = usesDrumChannel(track)
      ? GM_DRUM_CHANNEL_ZERO_BASED
      : melodicChannel;
    return {
      trackId: track.id,
      name: track.name,
      type: track.type,
      instrumentId: track.instrumentId,
      channel,
      isDrumChannel: usesDrumChannel(track)
    };
  });
  console.info('[AudioGraph] Building voice map:', trackSummary);

  melodicChannelIndex = 0;
  for (const track of tracks) {
    const channel = usesDrumChannel(track)
      ? GM_DRUM_CHANNEL_ZERO_BASED
      : MELODIC_CHANNELS[melodicChannelIndex++ % MELODIC_CHANNELS.length] ?? MELODIC_CHANNELS[0];

    const voice = createTrackVoice(track, channel, audioContext, getBpm);
    connectVoiceInternals(voice);
    voices.set(track.id, voice);
  }

  return voices;
}

export async function wireVoicesToDestination(
  voices: Map<string, TrackVoice>,
  dest: AudioNode,
  contextOverride?: BaseAudioContext
): Promise<void> {
  // For synthesized fallback voices we don't need a worklet. If all voices are synthesized, skip worklet.
  const needsWorklet = [...voices.values()].some((voice) => voice.kind !== 'synthesized');
  // If contextOverride is OfflineAudioContext without worklet support, skip worklet wiring.
  const offlineWithoutWorklet =
    contextOverride != null &&
    isOfflineAudioContext(contextOverride) &&
    !('audioWorklet' in contextOverride);

  if (offlineWithoutWorklet) {
    console.info('[AudioGraph] Offline context without AudioWorklet — skipping worklet wiring, using fallback synths');
    for (const voice of voices.values()) {
      voice.voiceGain.disconnect();
      voice.voiceGain.connect(dest);
    }
    return;
  }

  if (!needsWorklet) {
    for (const voice of voices.values()) {
      voice.voiceGain.disconnect();
      voice.voiceGain.connect(dest);
    }
    return;
  }

  // Wire through soundfont / SFZ worklets when needed, using the same context as voices.
  const needsSfz = [...voices.values()].some((voice) => voice.kind === 'sfz');
  const needsSoundfont = [...voices.values()].some((voice) => voice.kind === 'soundfont');

  const soundfontWorklet = needsSoundfont
    ? contextOverride != null && 'audioWorklet' in contextOverride
      ? await soundfontEngine.getWorkletNodeForContext(contextOverride as AnyWorkletCapableContext)
      : await soundfontEngine.getWorkletNode()
    : null;
  const sfzWorklet = needsSfz
    ? contextOverride != null && 'audioWorklet' in contextOverride
      ? await sfzEngine.getWorkletNodeForContext(contextOverride as AnyWorkletCapableContext)
      : await sfzEngine.getWorkletNode()
    : null;

  for (const voice of voices.values()) {
    if (voice.kind === 'soundfont' && soundfontWorklet) {
      await connectVoiceFromWorklet(soundfontWorklet, voice);
    } else if (voice.kind === 'sfz' && sfzWorklet) {
      await connectVoiceFromWorklet(sfzWorklet, voice);
    } else {
      connectVoiceInternals(voice);
    }
    voice.voiceGain.disconnect();
    voice.voiceGain.connect(dest);
  }
}

export async function wireVoicesToMasterBus(voices: Map<string, TrackVoice>): Promise<void> {
  await wireVoicesToDestination(voices, getMasterBus().input);
}
