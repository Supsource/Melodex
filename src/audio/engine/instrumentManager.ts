import { GM_DRUM_CHANNEL_ENTRY, resolveSf3MelodicProgram } from '@common/instruments';
import type { TrackType } from '@common/types';
import {
  getInstrumentDefinition,
  type InstrumentCategory,
  type InstrumentId
} from '../instruments/instrumentRegistry';
import {
  createIndianInstrument,
  isIndianInstrument,
  type SynthesizedInstrument
} from '../instruments/indianInstruments';
import {
  createElectronicInstrument,
  isElectronicInstrument,
} from '../instruments/electronicInstruments';
import {
  getNativeAudioContext,
  isOfflineAudioContext,
  type AnyWorkletCapableContext
} from './audioContext';
import { soundfontEngine, type SoundfontEngineInstrument } from './soundfontEngine';
import { tryCreateSampledInstrument } from './sampledInstrumentEngine';
import { inferSoundBankId, parseRendererId, soundfontExportRendererId } from './soundBanks';
import { LAUNCH_GENERATION_BASELINE } from '../../services/launchGenerationBaseline';
import { resolveSynthPatch, type SynthPatch } from '../instruments/synthPresetPack';

const CATEGORY_PROGRAMS: Record<
  InstrumentCategory,
  {
    programNumber: number;
    isPercussion?: boolean;
  }
> = {
  piano: { programNumber: 0 },
  bass: { programNumber: 32 },
  guitar: { programNumber: 24 },
  synth: { programNumber: 80 },
  pads: { programNumber: 88 },
  strings: { programNumber: 48 },
  brass: { programNumber: 56 },
  leads: { programNumber: 80 },
  plucks: { programNumber: 8 },
  ambient: { programNumber: 88 },
  fx: { programNumber: 89 },
  drums: { programNumber: 0, isPercussion: true },
  percussion: { programNumber: 0, isPercussion: true }
};

export interface ManagedInstrument extends SoundfontEngineInstrument {
  instrumentId: InstrumentId;
  category: InstrumentCategory;
}

export interface SynthesizedVoice extends ManagedInstrument {
  kind: 'synthesized';
  synth: SynthesizedInstrument;
  channel: number;
  programNumber: number;
  isPercussion: boolean;
  /** True when this voice replaced a failed SoundFont/worklet path. */
  soundfontFallback?: boolean;
}

export function isSoundfontFallbackVoice(
  instrument: ManagedInstrument | SynthesizedVoice
): boolean {
  return 'kind' in instrument && instrument.kind === 'synthesized' && Boolean(instrument.soundfontFallback);
}

function isSynthesizedVoice(
  instrument: ManagedInstrument | SynthesizedVoice
): instrument is SynthesizedVoice {
  return 'kind' in instrument && instrument.kind === 'synthesized';
}

export interface SoundfontPatch {
  programNumber: number;
  isPercussion: boolean;
  soundBankId: string;
  category: InstrumentCategory;
}

/**
 * True when a track cannot use the SoundFont export host.
 * Neural/sampled/synth renderer tags are playback selectors; export is MIDI via GM.
 */
export function isExplicitNonSoundfontInstrument(instrumentId: string, rendererId?: string): boolean {
  const renderer = parseRendererId(rendererId);
  if (renderer?.kind === 'sampled' || renderer?.kind === 'synth' || renderer?.kind === 'neural') {
    return false;
  }
  const normalizedId = instrumentId.toLowerCase();
  const isToneFamily = isIndianInstrument(normalizedId) || isElectronicInstrument(normalizedId);
  if (!isToneFamily) {
    return false;
  }
  // Registry GM patches (Rhodes, 808Bass, warmPad, …) export through the SoundFont host.
  if (getInstrumentDefinition(instrumentId) ?? getInstrumentDefinition(normalizedId)) {
    return false;
  }
  return true;
}

function isGmEffectsProgram(program: number): boolean {
  return (program >= 96 && program <= 103) || (program >= 120 && program <= 127);
}

function prefersMusicalPadProgram(instrumentId: string, category: InstrumentCategory): boolean {
  return category === 'pads' || category === 'ambient' || /pad/i.test(instrumentId);
}

export function resolveSoundfontPatch(
  instrumentId: string,
  request?: InstrumentRequest,
  availableBankIds?: Set<string>
): SoundfontPatch {
  const resolved = resolveInstrumentCategory(instrumentId, request?.trackType);
  const exportRendererId = soundfontExportRendererId(request?.rendererId);
  const renderer = parseRendererId(exportRendererId);
  const requestedProgram = request?.gmProgram;
  const ignoreStaleEffectsProgram =
    typeof requestedProgram === 'number' &&
    prefersMusicalPadProgram(instrumentId, resolved.category) &&
    isGmEffectsProgram(requestedProgram) &&
    !isGmEffectsProgram(resolved.programNumber);
  const programNumber =
    renderer?.kind === 'sf3' && typeof renderer.program === 'number'
      ? renderer.program
      : resolved.isPercussion
        ? GM_DRUM_CHANNEL_ENTRY.gmProgram
        : resolveSf3MelodicProgram(
            ignoreStaleEffectsProgram ? resolved.programNumber : (requestedProgram ?? resolved.programNumber)
          );

  const soundBankId = inferSoundBankId({
    ...(exportRendererId ? { rendererId: exportRendererId } : {}),
    ...(request?.trackType ? { trackType: request.trackType } : {}),
    ...(availableBankIds ? { availableBankIds } : {})
  });

  return {
    programNumber,
    isPercussion: resolved.isPercussion,
    soundBankId,
    category: resolved.category
  };
}

export interface InstrumentRequest {
  channel?: number;
  trackType?: TrackType;
  /** When set (melodic), overrides registry program for soundfont program change. */
  gmProgram?: number;
  /** Phase 3: `sf3:<bankId>` / `sf3:<bankId>:<program>` / `sampled:<paletteId>`. */
  rendererId?: string;
}

const loadedInstruments = new WeakMap<BaseAudioContext, Map<string, Promise<ManagedInstrument>>>();

function instrumentCacheForContext(context: BaseAudioContext): Map<string, Promise<ManagedInstrument>> {
  const cached = loadedInstruments.get(context);

  if (cached) {
    return cached;
  }

  const nextCache = new Map<string, Promise<ManagedInstrument>>();
  loadedInstruments.set(context, nextCache);
  return nextCache;
}

function fallbackCategoryForTrackType(trackType?: TrackType): InstrumentCategory {
  switch (trackType) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'clap':
      return 'drums';
    case 'percussion':
      return 'percussion';
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    case 'piano':
    case 'electric_piano':
    case 'organ':
      return 'piano';
    case 'guitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
      return 'guitar';
    case 'strings':
    case 'violin':
    case 'cello':
      return 'strings';
    case 'pads':
    case 'ambient_pad':
    case 'choir_pad':
      return 'pads';
    case 'lead':
    case 'synth_lead':
      return 'leads';
    case 'pluck':
      return 'plucks';
    case 'fx':
    case 'riser':
    case 'impact':
    case 'noise':
      return 'fx';
    case 'ambient':
    case 'vocals':
      return 'ambient';
    case 'synth':
    case 'other':
    default:
      return 'synth';
  }
}

function inferCategoryFromInstrumentId(instrumentId: string): InstrumentCategory | undefined {
  const normalized = instrumentId.toLowerCase();

  if (normalized.includes('drum') || normalized.includes('kick') || normalized.includes('snare')) {
    return 'drums';
  }

  if (
    normalized.includes('percussion') ||
    normalized.includes('tabla') ||
    normalized.includes('conga') ||
    normalized.includes('bongo') ||
    normalized.includes('shaker')
  ) {
    return 'percussion';
  }

  if (normalized.includes('bass')) {
    return 'bass';
  }

  if (
    normalized.includes('piano') ||
    normalized.includes('rhodes') ||
    normalized.includes('keys') ||
    normalized.includes('organ')
  ) {
    return 'piano';
  }

  if (
    normalized.includes('guitar') ||
    normalized.includes('sitar') ||
    normalized.includes('oud') ||
    normalized.includes('balalaika')
  ) {
    return 'guitar';
  }

  if (
    normalized.includes('strings') ||
    normalized.includes('violin') ||
    normalized.includes('cello') ||
    normalized.includes('choir') ||
    normalized.includes('sarangi')
  ) {
    return 'strings';
  }

  if (normalized.includes('brass') || normalized.includes('horn') || normalized.includes('trumpet')) {
    return 'brass';
  }

  if (normalized.includes('pad')) {
    return 'pads';
  }

  if (normalized.includes('lead') || normalized.includes('bell')) {
    return 'leads';
  }

  if (normalized.includes('pluck') || normalized.includes('harp') || normalized.includes('marimba')) {
    return 'plucks';
  }

  if (
    normalized.includes('ambient') ||
    normalized.includes('drone') ||
    normalized.includes('texture') ||
    normalized.includes('wind') ||
    normalized.includes('ocean')
  ) {
    return 'ambient';
  }

  if (
    normalized.includes('fx') ||
    normalized.includes('riser') ||
    normalized.includes('impact') ||
    normalized.includes('noise')
  ) {
    return 'fx';
  }

  return undefined;
}

function trackTypeIsPercussion(trackType?: TrackType): boolean {
  return !!trackType && ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'].includes(trackType);
}

function resolveInstrumentCategory(
  instrumentId: string,
  trackType?: TrackType
): {
  category: InstrumentCategory;
  programNumber: number;
  isPercussion: boolean;
} {
  const definition = getInstrumentDefinition(instrumentId);
  const perc = trackTypeIsPercussion(trackType);

  if (definition) {
    return {
      category: perc ? 'drums' : definition.category,
      programNumber: perc ? 0 : definition.programNumber,
      isPercussion: perc || (definition.isPercussion ?? false)
    };
  }

  const category = perc
    ? 'drums'
    : inferCategoryFromInstrumentId(instrumentId) ?? fallbackCategoryForTrackType(trackType);
  const fallback = CATEGORY_PROGRAMS[category];

  return {
    category,
    programNumber: fallback.programNumber,
    isPercussion: perc || (fallback.isPercussion ?? false)
  };
}

const FALLBACK_MAX_TONAL_VOICES = 10;

function webAudioOscillatorType(oscillator: string): OscillatorType {
  const id = oscillator.toLowerCase();
  if (id.includes('square')) return 'square';
  if (id.includes('saw')) return 'sawtooth';
  if (id.includes('tri')) return 'triangle';
  return 'sine';
}

export class FallbackSynthWrapper implements SynthesizedInstrument {
  private output: GainNode;
  private active = new Map<number, Array<{ oscillator: OscillatorNode; oscillator2?: OscillatorNode; gain: GainNode; filter?: BiquadFilterNode }>>();
  private readonly patch: SynthPatch | undefined;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly category: InstrumentCategory,
    private readonly isPercussion: boolean,
    patch?: SynthPatch
  ) {
    this.patch = patch;
    this.output = context.createGain();
    const patchGain = typeof patch?.gain === 'number' ? Math.max(0.15, Math.min(0.9, patch.gain)) : undefined;
    this.output.gain.value = isPercussion || category === 'drums' || category === 'percussion'
      ? 1.0
      : (patchGain ?? 0.85);
  }

  private fadeStopVoice(
    voice: { oscillator: OscillatorNode; oscillator2?: OscillatorNode; gain: GainNode; filter?: BiquadFilterNode },
    time: number
  ): void {
    const t = Math.max(this.context.currentTime + 0.001, time);
    try {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), t);
      voice.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
      voice.oscillator.stop(t + 0.03);
      voice.oscillator2?.stop(t + 0.03);
    } catch {
      /* already stopped */
    }
  }

  private stealOldestTonalVoices(keep: number, time: number): void {
    while (this.activeVoiceCount() >= keep) {
      let victimKey: number | null = null;
      for (const midi of this.active.keys()) {
        victimKey = midi;
        break;
      }
      if (victimKey == null) {
        break;
      }
      const stack = this.active.get(victimKey);
      if (!stack?.length) {
        this.active.delete(victimKey);
        continue;
      }
      const voice = stack.shift();
      if (voice) {
        this.fadeStopVoice(voice, time);
      }
      if (!stack.length) {
        this.active.delete(victimKey);
      }
    }
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const now = this.context.currentTime;
    const startAt = Math.max(now + 0.002, Number.isFinite(time) ? time : now);
    const v = Math.max(0.02, Math.min(1, velocity));
    const freq = 440 * 2 ** ((midi - 69) / 12);

    if (this.isPercussion || this.category === 'drums' || this.category === 'percussion') {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      const filter = this.context.createBiquadFilter();
      const isKick = midi <= 37;
      const isSnare = midi === 38 || midi === 40;
      const isHat = midi === 42 || midi === 44 || midi === 46;

      osc.type = isHat ? 'square' : 'sine';
      osc.frequency.setValueAtTime(isKick ? 120 : isSnare ? 180 : Math.max(300, freq), startAt);
      osc.frequency.exponentialRampToValueAtTime(isKick ? 48 : isSnare ? 110 : Math.max(180, freq * 0.6), startAt + 0.12);
      filter.type = isHat ? 'highpass' : 'lowpass';
      filter.frequency.value = isHat ? 7000 : isSnare ? 1800 : 900;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.02, v), startAt + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + (isHat ? 0.07 : isKick ? 0.28 : 0.16));

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.output);
      osc.start(startAt);
      osc.stop(startAt + 0.35);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      return;
    }

    this.stealOldestTonalVoices(FALLBACK_MAX_TONAL_VOICES, startAt);

    const osc = this.context.createOscillator();
    const osc2 = this.context.createOscillator();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();

    const isBass = this.category === 'bass';
    const isPiano = this.category === 'piano' || this.category === 'plucks';
    const isPad = this.category === 'pads' || this.category === 'ambient' || this.category === 'strings';
    const oscType = this.patch
      ? webAudioOscillatorType(this.patch.oscillator)
      : (isBass ? 'triangle' : isPiano ? 'triangle' : isPad ? 'sine' : 'triangle');

    osc.type = oscType;
    osc2.type = isBass || oscType === 'sine' ? 'sine' : isPad ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, startAt);
    osc2.frequency.setValueAtTime(freq * 1.002, startAt); // slight detune for warmth

    filter.type = this.patch?.filterType === 'highpass' ? 'highpass' : 'lowpass';
    const filterFreq = this.patch?.filterFreq
      ?? (isBass ? 280 : isPiano ? 4500 : isPad ? 900 : 3600);
    filter.frequency.setValueAtTime(filterFreq * (this.patch ? 1 : (0.5 + v * 0.5)), startAt);
    filter.Q.value = this.patch?.filterQ ?? (isBass ? 1.2 : isPad ? 0.3 : 0.7);
    filter.frequency.exponentialRampToValueAtTime(filterFreq * (this.patch ? 0.85 : 0.4), startAt + (isPad ? 2.0 : 0.5));

    const attackTime = this.patch?.attack ?? (isPad ? 0.15 : isPiano ? 0.008 : isBass ? 0.01 : 0.02);
    const decayTime = this.patch?.decay ?? (isPad ? 0.5 : isPiano ? 0.3 : isBass ? 0.15 : 0.2);
    const sustainLevel = (this.patch?.sustain ?? (isPad ? 0.6 : isPiano ? 0.35 : isBass ? 0.55 : 0.45)) * v;

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(Math.max(0.02, v * 0.7), startAt + attackTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.005, sustainLevel), startAt + attackTime + decayTime);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    osc.start(startAt);
    osc2.start(startAt);

    const voices = this.active.get(midi) ?? [];
    voices.push({ oscillator: osc, gain, filter, oscillator2: osc2 });
    this.active.set(midi, voices);
  }

  noteOff(midi: number, time: number): void {
    const voices = this.active.get(midi);
    if (!voices?.length) {
      return;
    }
    const releaseAt = Math.max(this.context.currentTime + 0.002, Number.isFinite(time) ? time : this.context.currentTime);
    const isPad = this.category === 'pads' || this.category === 'ambient' || this.category === 'strings';
    const releaseTime = this.patch?.release ?? (isPad ? 0.8 : this.category === 'piano' || this.category === 'plucks' ? 0.25 : 0.15);

    for (const voice of voices) {
      voice.gain.gain.cancelScheduledValues(releaseAt);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), releaseAt);
      voice.gain.gain.exponentialRampToValueAtTime(0.0001, releaseAt + releaseTime);
      voice.oscillator.stop(releaseAt + releaseTime + 0.05);
      voice.oscillator2?.stop(releaseAt + releaseTime + 0.05);
      voice.oscillator.onended = () => {
        voice.oscillator.disconnect();
        voice.oscillator2?.disconnect();
        voice.filter?.disconnect();
        voice.gain.disconnect();
      };
    }
    this.active.delete(midi);
  }

  activeVoiceCount(): number {
    let n = 0;
    for (const voices of this.active.values()) n += voices.length;
    return n;
  }

  /** Immediate halt — used by pause/stop. Pad release envelopes must not keep sounding. */
  stopAll(): void {
    const now = this.context.currentTime;
    const fade = 0.012;
    for (const voices of this.active.values()) {
      for (const voice of voices) {
        try {
          voice.gain.gain.cancelScheduledValues(now);
          voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now);
          voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + fade);
          voice.oscillator.stop(now + fade + 0.01);
          voice.oscillator2?.stop(now + fade + 0.01);
        } catch {
          /* already stopped */
        }
      }
    }
    this.active.clear();
  }

  dispose(): void {
    for (const [midi] of this.active) {
      this.noteOff(midi, this.context.currentTime);
    }
    this.active.clear();
    this.output.disconnect();
  }

  connectMixerOutput(dest: AudioNode): void {
    this.output.disconnect();
    this.output.connect(dest);
  }
}

function createFallbackSynth(
  category: InstrumentCategory,
  channel: number,
  isPercussion: boolean,
  instrumentId: string,
  context?: BaseAudioContext,
  patch?: SynthPatch
): SynthesizedVoice {
  console.info(`[InstrumentManager] Creating fallback synth for category: ${category}, isPercussion: ${isPercussion}`);

  const synthContext = context ?? getNativeAudioContext();
  const synth = new FallbackSynthWrapper(synthContext, category, isPercussion, patch);

  const resolved = resolveInstrumentCategory(instrumentId);
  const voice: SynthesizedVoice = {
    kind: 'synthesized',
    instrumentId: instrumentId as InstrumentId,
    category,
    channel,
    programNumber: resolved.programNumber,
    isPercussion,
    synth,
    context: synthContext as AnyWorkletCapableContext,
    soundfontFallback: true
  };

  console.info(`[InstrumentManager] Fallback synth created`, { instrumentId, category, channel });
  return voice;
}

class InstrumentManager {
  private synthesizedVoices = new Map<string, SynthesizedVoice>();

  async getInstrument(
    instrumentId: InstrumentId,
    request?: InstrumentRequest,
    contextOverride?: BaseAudioContext
  ): Promise<ManagedInstrument | SynthesizedVoice> {
    const context = contextOverride ?? getNativeAudioContext();
    const isOffline = isOfflineAudioContext(context);
    const cache = instrumentCacheForContext(context);
    const channel = request?.channel ?? 0;
    const cacheKey = `${channel}:${instrumentId}:${request?.trackType ?? 'track'}:${request?.gmProgram ?? 'x'}:${request?.rendererId ?? 'auto'}`;

    const cached = cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const resolved = resolveInstrumentCategory(instrumentId, request?.trackType);

    const renderer = parseRendererId(request?.rendererId);
    const sampledPalette = renderer?.kind === 'sampled' ? renderer.paletteId : undefined;
    const sampled =
      renderer?.kind === 'sf3'
        ? null
        : renderer?.kind === 'sampled' && sampledPalette
          ? await tryCreateSampledInstrument(instrumentId, context, sampledPalette)
          : !LAUNCH_GENERATION_BASELINE
            ? await tryCreateSampledInstrument(instrumentId, context)
            : null;
    if (sampled) {
      const voice: SynthesizedVoice = {
        kind: 'synthesized',
        instrumentId,
        category: resolved.category,
        channel,
        programNumber: resolved.programNumber,
        isPercussion: resolved.isPercussion,
        context: context as AnyWorkletCapableContext,
        synth: sampled
      };
      this.synthesizedVoices.set(cacheKey, voice);
      cache.set(cacheKey, Promise.resolve(voice));
      console.info('[InstrumentManager] Using sampled palette instrument', { instrumentId });
      return voice;
    }

    if (renderer?.kind === 'synth') {
      const patchId = renderer.paletteId || instrumentId;
      if (!isOffline) {
        const synth = createElectronicInstrument(patchId) ?? createElectronicInstrument(instrumentId);
        if (synth) {
          const voice: SynthesizedVoice = {
            kind: 'synthesized',
            instrumentId,
            category: resolved.category,
            channel,
            programNumber: resolved.programNumber,
            isPercussion: resolved.isPercussion,
            context: context as AnyWorkletCapableContext,
            synth
          };
          this.synthesizedVoices.set(cacheKey, voice);
          cache.set(cacheKey, Promise.resolve(voice));
          console.info('[InstrumentManager] Using electronic synth renderer', { instrumentId, patchId });
          return voice;
        }
      }
      const patch = resolveSynthPatch(patchId) ?? resolveSynthPatch(instrumentId) ?? undefined;
      const fallback = createFallbackSynth(
        resolved.category,
        channel,
        resolved.isPercussion,
        instrumentId,
        context,
        patch
      );
      this.synthesizedVoices.set(cacheKey, fallback);
      cache.set(cacheKey, Promise.resolve(fallback));
      console.info('[InstrumentManager] Using WebAudio synth fallback for renderer', { instrumentId, patchId, isOffline });
      return fallback;
    }

    const useSoundfont = (window as { __MELODEX_USE_SOUNDFONT?: boolean }).__MELODEX_USE_SOUNDFONT !== false;

    if (!useSoundfont) {
      const synthVoice = createFallbackSynth(resolved.category, channel, resolved.isPercussion, instrumentId, context);
      this.synthesizedVoices.set(cacheKey, synthVoice);
      cache.set(cacheKey, Promise.resolve(synthVoice));
      return synthVoice;
    }

    // In offline export, if the offline context does not support AudioWorklet, fall back immediately.
    if (isOffline && !('audioWorklet' in context)) {
      console.warn('[InstrumentManager] Offline context without AudioWorklet — using fallback synth', {
        instrumentId,
        channel
      });
      const synthVoice = createFallbackSynth(resolved.category, channel, resolved.isPercussion, instrumentId, context);
      this.synthesizedVoices.set(cacheKey, synthVoice);
      cache.set(cacheKey, Promise.resolve(synthVoice));
      return synthVoice;
    }

    const normalizedId = instrumentId.toLowerCase();

    // Native OfflineAudioContext cannot connect Tone nodes (cross-context DOMException).
    if (!LAUNCH_GENERATION_BASELINE && !isOffline && isIndianInstrument(normalizedId)) {
      console.info(`[InstrumentManager] Resolving instrument "${instrumentId}" → INDIAN SYNTH (explicit)`, {
        instrumentId,
        normalizedId,
        channel,
        trackType: request?.trackType
      });
      const synth = createIndianInstrument(normalizedId);
      if (synth) {
        const resolved = resolveInstrumentCategory(instrumentId, request?.trackType);
        const voice: SynthesizedVoice = {
          kind: 'synthesized',
          instrumentId,
          category: resolved.category,
          channel,
          programNumber: resolved.programNumber,
          isPercussion: resolved.isPercussion,
          context: context as AnyWorkletCapableContext,
          synth
        };
        this.synthesizedVoices.set(cacheKey, voice);
        cache.set(cacheKey, Promise.resolve(voice));
        return voice;
      }
    }

    if (
      !LAUNCH_GENERATION_BASELINE
      && !isOffline
      && isElectronicInstrument(normalizedId)
      && isExplicitNonSoundfontInstrument(instrumentId, request?.rendererId)
    ) {
      console.info(`[InstrumentManager] Resolving instrument "${instrumentId}" → ELECTRONIC SYNTH (explicit)`, {
        instrumentId,
        normalizedId,
        channel,
        trackType: request?.trackType
      });
      const synth = createElectronicInstrument(normalizedId);
      if (synth) {
        const resolved = resolveInstrumentCategory(instrumentId, request?.trackType);
        const voice: SynthesizedVoice = {
          kind: 'synthesized',
          instrumentId,
          category: resolved.category,
          channel,
          programNumber: resolved.programNumber,
          isPercussion: resolved.isPercussion,
          context: context as AnyWorkletCapableContext,
          synth
        };
        this.synthesizedVoices.set(cacheKey, voice);
        cache.set(cacheKey, Promise.resolve(voice));
        return voice;
      }
    }

    let availableBanks: Set<string> | undefined;
    try {
      availableBanks = new Set(await soundfontEngine.getAvailableBankIds(context));
    } catch {
      availableBanks = undefined;
    }
    const patch = resolveSoundfontPatch(instrumentId, request, availableBanks);
    const soundfontProgramNumber = patch.programNumber;
    const soundBankId = patch.soundBankId;

    if (resolved.isPercussion && resolved.programNumber !== GM_DRUM_CHANNEL_ENTRY.gmProgram) {
      if (import.meta.env?.DEV) {
        console.warn('[InstrumentManager] Percussion registry programNumber != GM drum entry; using GM channel kit', {
          instrumentId,
          registryProgram: resolved.programNumber,
          gmDrumProgram: GM_DRUM_CHANNEL_ENTRY.gmProgram
        });
      }
    }

    console.info(`[InstrumentManager] Resolving instrument "${instrumentId}" → SOUNDFONT`, {
      instrumentId,
      channel,
      trackType: request?.trackType,
      category: resolved.category,
      programNumber: soundfontProgramNumber,
      registryProgramNumber: resolved.programNumber,
      isPercussion: resolved.isPercussion,
      soundBankId
    });

    const sfOptions = {
      channel,
      isPercussion: resolved.isPercussion,
      ...(soundBankId ? { soundBankId } : {})
    };

    const nextInstrument = (isOffline && 'audioWorklet' in context
      ? soundfontEngine.getInstrumentForContext(soundfontProgramNumber, context as AnyWorkletCapableContext, sfOptions)
      : soundfontEngine.getInstrument(soundfontProgramNumber, sfOptions)
    )
      .then((instrument) => ({
        ...instrument,
        instrumentId,
        category: resolved.category
      }))
      .catch((error) => {
        console.warn(`[InstrumentManager] SoundFont failed for "${instrumentId}", falling back to Web Audio synth`, {
          instrumentId,
          category: resolved.category,
          isPercussion: resolved.isPercussion,
          error: error?.message
        });
        const fallback = createFallbackSynth(resolved.category, channel, resolved.isPercussion, instrumentId, context);
        this.synthesizedVoices.set(cacheKey, fallback);
        return fallback;
      });

    cache.set(cacheKey, nextInstrument);
    return nextInstrument;
  }

  releaseInstrument(_instrumentId: InstrumentId, _request?: InstrumentRequest): void {
    // SoundFont programs stay cached for fast reuse.
  }

  private getCacheKey(instrumentId: InstrumentId, request?: InstrumentRequest): string {
    const channel = request?.channel ?? 0;
    return `${channel}:${instrumentId}:${request?.trackType ?? 'track'}:${request?.gmProgram ?? 'x'}:${request?.rendererId ?? 'auto'}`;
  }

  private disposeSynthesized(cacheKey: string): void {
    const voice = this.synthesizedVoices.get(cacheKey);
    if (voice) {
      voice.synth.dispose();
      this.synthesizedVoices.delete(cacheKey);
    }
  }

  async noteOn(
    instrument: ManagedInstrument | SynthesizedVoice,
    midiNote: number,
    velocity: number,
    time: number
  ): Promise<void> {
    if ('kind' in instrument && instrument.kind === 'synthesized') {
      instrument.synth.noteOn(midiNote, velocity, time);
      return;
    }
    await soundfontEngine.noteOn(instrument, midiNote, velocity, time);
  }

  async noteOff(instrument: ManagedInstrument | SynthesizedVoice, midiNote: number, time: number): Promise<void> {
    if ('kind' in instrument && instrument.kind === 'synthesized') {
      instrument.synth.noteOff(midiNote, time);
      return;
    }
    await soundfontEngine.noteOff(instrument, midiNote, time);
  }

  synthesizedVoiceCount(): number {
    return this.synthesizedVoices.size;
  }

  synthesizedActiveNoteCount(): number {
    let n = 0;
    for (const voice of this.synthesizedVoices.values()) {
      const synth = voice.synth as { activeVoiceCount?: () => number };
      if (typeof synth.activeVoiceCount === 'function') {
        n += synth.activeVoiceCount();
      }
    }
    return n;
  }

  private stopSynthesizedVoice(voice: SynthesizedVoice, now: number, seen: Set<SynthesizedInstrument>): void {
    const synth = voice.synth;
    if (seen.has(synth)) return;
    seen.add(synth);
    if (typeof synth.stopAll === 'function') {
      synth.stopAll();
      return;
    }
    for (let midi = 0; midi < 128; midi += 1) {
      try {
        synth.noteOff(midi, now);
      } catch {
        /* synth may not track this pitch */
      }
    }
  }

  async stopAll(force = true): Promise<void> {
    const before = {
      synthesizedVoiceCount: this.synthesizedVoiceCount(),
      synthesizedActiveNotes: this.synthesizedActiveNoteCount(),
      force
    };
    console.warn('[InstrumentManager] stopAll() before', before);
    await soundfontEngine.stopAll(force);
    let now = 0;
    let ctx: BaseAudioContext | null = null;
    try {
      ctx = getNativeAudioContext();
      now = ctx?.currentTime ?? 0;
    } catch {
      ctx = null;
    }
    const seen = new Set<SynthesizedInstrument>();
    for (const voice of this.synthesizedVoices.values()) {
      this.stopSynthesizedVoice(voice, now, seen);
    }
    if (ctx) {
      const cache = loadedInstruments.get(ctx);
      if (cache) {
        for (const pending of cache.values()) {
          try {
            const inst = await pending;
            if (isSynthesizedVoice(inst)) {
              this.stopSynthesizedVoice(inst, now, seen);
            }
          } catch {
            /* instrument failed to resolve */
          }
        }
      }
    }
    console.warn('[InstrumentManager] stopAll() after', {
      synthesizedVoiceCount: this.synthesizedVoiceCount(),
      synthesizedActiveNotes: this.synthesizedActiveNoteCount()
    });
  }
}

export const instrumentManager = new InstrumentManager();

export function createFallbackSynthForTests(
  context: BaseAudioContext,
  category: InstrumentCategory = 'pads',
  isPercussion = false
): FallbackSynthWrapper {
  return new FallbackSynthWrapper(context, category, isPercussion);
}
