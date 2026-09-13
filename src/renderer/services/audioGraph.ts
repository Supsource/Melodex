import { instrumentManager } from '../../audio/engine/instrumentManager';
import { clamp, dbToGain } from '@common/audioRender';
import { createDynamicTrackFxChain, type DynamicTrackFxChain } from '../audio/effectsChain';
import {
  getNativeAudioContext,
  isOfflineAudioContext,
  type AnyWorkletCapableContext
} from '../../audio/engine/audioContext';
import { getMasterBus } from '../audio/masterBus';
import { soundfontEngine } from '../../audio/engine/soundfontEngine';
import { assignTrackMidiChannels, usesDrumChannel } from '../../audio/engine/midiChannels';
import type {
  AudioInstrumentId,
  MidiNoteEvent,
  MusicProject,
  Track,
  TrackType
} from '@common/types';

export { assignTrackMidiChannels, GM_DRUM_CHANNEL_ZERO_BASED, MELODIC_CHANNELS, usesDrumChannel } from '../../audio/engine/midiChannels';

export interface TrackVoice {
  kind: 'soundfont' | 'synthesized' | 'neural';
  instrumentId: AudioInstrumentId;
  trackType: TrackType;
  channel: number;
  pan: number;
  velocityScale: number;
  gmProgram?: number;
  rendererId?: string;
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
  /** True after pan/FX/gain internals have been connected once. */
  internalsWired?: boolean;
  /** True after this voice is connected from the SoundFont worklet output. */
  workletConnected?: boolean;
  /** Live worklet mix gain for this MIDI channel (SoundFont voices only). */
  sfGainParam?: AudioParam;
  /** Live worklet mix pan for this MIDI channel (SoundFont voices only). */
  sfPanParam?: AudioParam;
  /** Live worklet sidechain duck for this MIDI channel (SoundFont voices only). */
  sfDuckParam?: AudioParam;
}

/** Pause-resume (and already-wired voices) must not rebuild FX or reconnect the worklet. */
export function shouldRewireVoicesOnPlay(transportState: string, voicesAlreadyWired: boolean): boolean {
  if (transportState === 'paused') {
    return false;
  }
  return !voicesAlreadyWired;
}

/** Stop→play must not clear/reschedule thousands of Tone events; that glitches the DAC. */
export function shouldScheduleProjectOnPlay(
  transportState: string,
  voiceCount: number,
  scheduledEventCount: number
): boolean {
  if (transportState === 'paused') {
    return false;
  }
  return !(voiceCount > 0 && scheduledEventCount > 0);
}

let attackCounter = 0;
let releaseCounter = 0;

function isBassLikeVoice(track: Pick<Track, 'type' | 'name' | 'instrumentId'>): boolean {
  const voiceKey = `${track.name} ${track.instrumentId ?? ''}`.toLowerCase();
  return (
    track.type === 'bass' ||
    track.type === 'sub_bass' ||
    track.type === 'synth_bass' ||
    voiceKey.includes('bass') ||
    voiceKey.includes('sub') ||
    voiceKey.includes('808') ||
    voiceKey.includes('reese')
  );
}

function isDeepSubVoice(track: Pick<Track, 'type' | 'name' | 'instrumentId'>): boolean {
  const voiceKey = `${track.name} ${track.instrumentId ?? ''}`.toLowerCase();
  const bassNamed = voiceKey.includes('bass');
  return (
    track.type === 'sub_bass' ||
    track.type === 'synth_bass' ||
    voiceKey.includes('sub') ||
    voiceKey.includes('808') ||
    voiceKey.includes('reese') ||
    voiceKey.includes('distorted') ||
    voiceKey.includes('saw') ||
    voiceKey.includes('future') ||
    (bassNamed && (voiceKey.includes('tape') || voiceKey.includes('lofi') || voiceKey.includes('lo-fi')))
  );
}

export function voiceVelocityScaleForTrack(track: Pick<Track, 'type' | 'name' | 'instrumentId'>): number {
  if (isDeepSubVoice(track)) return 0.68;
  if (isBassLikeVoice(track)) return 0.78;
  return 1.0;
}

export function voiceHeadroomGainForTrack(track: Pick<Track, 'type' | 'name' | 'instrumentId'>): number {
  if (isDeepSubVoice(track)) return 0.58;
  if (isBassLikeVoice(track)) return 0.7;
  return 1.0;
}

export function trackVoiceLinearGainForTrack(
  track: Pick<Track, 'type' | 'name' | 'instrumentId' | 'volume'>,
  maxGain = 1.0
): number {
  return clamp(dbToGain(track.volume) * voiceHeadroomGainForTrack(track), 0.05, maxGain);
}

export function scaleVoiceNoteVelocity(
  noteEvent: MidiNoteEvent,
  velocityScale: number,
  trackGain = 1
): number {
  if (trackGain <= 0) {
    return 0;
  }
  const scaledVelocity = (noteEvent.velocity / 127) * velocityScale * trackGain;
  let velocity = clamp(scaledVelocity, 0.02, 1);
  const articulation = noteEvent.articulation;
  if (articulation === 'accent') velocity = clamp(velocity * 1.18, 0.02, 1);
  if (articulation === 'ghost') velocity = clamp(velocity * 0.5, 0.02, 0.55);
  if (articulation === 'staccato') velocity = clamp(velocity * 0.96, 0.02, 1);
  return velocity;
}

export function voiceReleaseEventTime(noteEvent: MidiNoteEvent, time: number): number {
  return noteEvent.articulation === 'legato' ? time + 0.05 : time;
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
  const trackLinearGain = trackVoiceLinearGainForTrack(track);
  voiceGain.gain.value = trackLinearGain;

  // Phase 1: hydrate persisted insert-FX slots from the project. Legacy projects
  // without `insertFx` create an empty chain (identity input→output).
  const fxChain = createDynamicTrackFxChain(audioContext, getBpm, track.insertFx);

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
    velocityScale: voiceVelocityScaleForTrack(track),
    ...(typeof track.gmProgram === 'number' ? { gmProgram: track.gmProgram } : {}),
    ...(track.rendererId ? { rendererId: track.rendererId } : {}),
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

export function connectVoiceInternals(voice: TrackVoice, options?: { rebuildFx?: boolean }): void {
  if (!voice.panNode || !voice.fxChain || !voice.voiceGain || !voice.meterSplitter) {
    return;
  }

  // Already-wired voices (pause-resume, play after schedule) must not rebuild
  // chorus LFOs or reconnect the live worklet graph.
  if (voice.internalsWired && options?.rebuildFx !== true) {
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
  voice.internalsWired = true;
}

export function getVoiceOutput(voice: TrackVoice): AudioNode {
  return voice.voiceGain;
}

/** Per-track duck used as a pause/stop race guard. Never mute the master bus. */
export const TRACK_VOICE_SILENCE_GAIN = 0.0001;

export function rampTrackVoiceGainsToSilence(
  voices: Iterable<TrackVoice>,
  fadeSec = 0.008
): void {
  for (const voice of voices) {
    rampTrackVoiceGain(voice, TRACK_VOICE_SILENCE_GAIN, fadeSec);
  }
}

function rampAudioParam(param: AudioParam, target: number, fadeSec: number, now: number): void {
  const from = Math.max(TRACK_VOICE_SILENCE_GAIN, Number.isFinite(param.value) ? param.value : target);
  const to = Math.max(TRACK_VOICE_SILENCE_GAIN, target);
  try {
    param.cancelScheduledValues(now);
    param.setValueAtTime(from, now);
    param.linearRampToValueAtTime(to, now + Math.max(0.001, fadeSec));
  } catch {
    param.value = to;
  }
}

export function rampTrackVoiceGain(voice: TrackVoice, target: number, fadeSec = 0.01): void {
  const now = voice.voiceGain.context.currentTime;
  rampAudioParam(voice.voiceGain.gain, target, fadeSec, now);
  if (voice.sfGainParam) {
    rampAudioParam(voice.sfGainParam, target, fadeSec, now);
  }
}

export function setTrackVoiceGainAtTime(voice: TrackVoice, value: number, time: number): void {
  voice.voiceGain.gain.setValueAtTime(value, time);
  voice.sfGainParam?.setValueAtTime(value, time);
}

export function setTrackVoicePan(voice: TrackVoice, pan: number): void {
  if (voice.panNode) {
    voice.panNode.pan.value = pan;
  }
  if (voice.sfPanParam) {
    voice.sfPanParam.value = pan;
  }
}

export function applySidechainDuck(
  param: AudioParam,
  time: number,
  ducked: number,
  attackSec: number,
  releaseSec: number
): void {
  try {
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(time);
    } else {
      param.cancelScheduledValues(time);
      param.setValueAtTime(param.value, time);
    }
  } catch {
    param.cancelScheduledValues(time);
  }
  param.linearRampToValueAtTime(ducked, time + attackSec);
  param.setTargetAtTime(1, time + attackSec, releaseSec / 3);
}

function ensureVoiceInstrument(voice: TrackVoice, context?: BaseAudioContext) {
  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(
      voice.instrumentId,
      {
        channel: voice.channel,
        trackType: voice.trackType,
        ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {}),
        ...(voice.rendererId ? { rendererId: voice.rendererId } : {})
      },
      context
    );
  }

  return voice.instrumentPromise;
}

export function peekResolvedInstrument(voice: TrackVoice) {
  return resolvedInstrumentCache.get(voice);
}

export async function prepareVoiceInstrument(voice: TrackVoice, context?: BaseAudioContext): Promise<void> {
  if (!voice.instrumentPromise) {
    voice.instrumentPromise = instrumentManager.getInstrument(
      voice.instrumentId,
      {
        channel: voice.channel,
        trackType: voice.trackType,
        ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {}),
        ...(voice.rendererId ? { rendererId: voice.rendererId } : {})
      },
      context
    );
  }

  const inst = await voice.instrumentPromise;
  resolvedInstrumentCache.set(voice, inst);
  voice.kind = 'kind' in inst && inst.kind === 'synthesized' ? 'synthesized' : 'soundfont';

  if (voice.kind === 'synthesized' && voice.panNode && 'synth' in inst) {
    inst.synth.connectMixerOutput?.(voice.panNode);
  }
}

export function bindSoundfontMixerParams(worklet: AudioWorkletNode, voice: TrackVoice): void {
  if (voice.channel < 0 || voice.channel >= 16) {
    return;
  }
  const gainParam = worklet.parameters.get(`g${voice.channel}`);
  const panParam = worklet.parameters.get(`p${voice.channel}`);
  const duckParam = worklet.parameters.get(`d${voice.channel}`);
  if (gainParam) {
    voice.sfGainParam = gainParam;
    gainParam.value = voice.voiceGain.gain.value;
  }
  if (panParam) {
    voice.sfPanParam = panParam;
    panParam.value = voice.panNode?.pan.value ?? voice.pan ?? 0;
  }
  if (duckParam) {
    voice.sfDuckParam = duckParam;
    duckParam.value = voice.sidechainGain?.gain.value ?? 1;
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
  bindSoundfontMixerParams(worklet, voice);
  voice.workletConnected = true;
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
  delete voice.sfGainParam;
  delete voice.sfPanParam;
  delete voice.sfDuckParam;

  if (voice.panNode) {
    voice.panNode.disconnect();
  }
  voice.workletConnected = false;
  voice.internalsWired = false;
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
    ...(typeof voice.gmProgram === 'number' ? { gmProgram: voice.gmProgram } : {}),
    ...(voice.rendererId ? { rendererId: voice.rendererId } : {})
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

  const velocity = scaleVoiceNoteVelocity(noteEvent, voice.velocityScale, trackGain);
  if (velocity <= 0) {
    return;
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

  const releaseTime = voiceReleaseEventTime(noteEvent, time);

  const cached = resolvedInstrumentCache.get(voice);
  if (cached) {
    instrumentManager.noteOff(cached, noteEvent.pitch, releaseTime);
    return;
  }

  void ensureVoiceInstrument(voice)
    .then((instrument) => {
      resolvedInstrumentCache.set(voice, instrument);
      return instrumentManager.noteOff(instrument, noteEvent.pitch, releaseTime);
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
  const midiChannels = assignTrackMidiChannels(tracks);

  const getBpm = () => Math.max(1, project.bpm || 120);

  const trackSummary = tracks.map((track) => {
    const channel = midiChannels.get(track.id) ?? 0;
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

  for (const track of tracks) {
    const channel = midiChannels.get(track.id) ?? 0;
    const voice = createTrackVoice(track, channel, audioContext, getBpm);
    connectVoiceInternals(voice);
    voices.set(track.id, voice);
  }

  return voices;
}

/** Mix every voice through voiceGain into dest. SoundFont worklet outs stop at panNode. */
function connectVoiceGainToDestination(voice: TrackVoice, dest: AudioNode): void {
  voice.voiceGain.disconnect();
  voice.voiceGain.connect(dest);
}

export async function wireVoicesToDestination(
  voices: Map<string, TrackVoice>,
  dest: AudioNode,
  contextOverride?: BaseAudioContext
): Promise<void> {
  // For synthesized fallback voices we don't need a worklet. If all voices are synthesized, skip worklet.
  const needsWorklet = [...voices.values()].some((voice) => voice.kind === 'soundfont');
  // If contextOverride is OfflineAudioContext without worklet support, skip worklet wiring.
  const offlineWithoutWorklet =
    contextOverride != null &&
    isOfflineAudioContext(contextOverride) &&
    !('audioWorklet' in contextOverride);

  if (offlineWithoutWorklet) {
    console.info('[AudioGraph] Offline context without AudioWorklet — skipping worklet wiring, using fallback synths');
    for (const voice of voices.values()) {
      connectVoiceInternals(voice);
      connectVoiceGainToDestination(voice, dest);
    }
    return;
  }

  if (!needsWorklet) {
    for (const voice of voices.values()) {
      connectVoiceInternals(voice);
      connectVoiceGainToDestination(voice, dest);
    }
    return;
  }

  // Wire through soundfont worklet when needed, using the same context as voices.
  const worklet =
    contextOverride != null && 'audioWorklet' in contextOverride
      ? await soundfontEngine.getWorkletNodeForContext(contextOverride as AnyWorkletCapableContext)
      : await soundfontEngine.getWorkletNode();

  for (const voice of voices.values()) {
    if (voice.kind === 'soundfont') {
      await connectVoiceFromWorklet(worklet, voice);
      // Worklet channel → pan → FX → voiceGain. The last hop into the master
      // bus was missing, so GM/SoundFont songs scheduled notes with no DAC path.
      connectVoiceGainToDestination(voice, dest);
      continue;
    }
    // Synthesized / neural voices play into panNode; keep insert FX + master wiring.
    connectVoiceInternals(voice);
    connectVoiceGainToDestination(voice, dest);
  }
}

export async function wireVoicesToMasterBus(voices: Map<string, TrackVoice>): Promise<void> {
  await wireVoicesToDestination(voices, getMasterBus().input);
}
