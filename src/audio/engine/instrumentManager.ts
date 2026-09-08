import { GM_DRUM_CHANNEL_ENTRY, resolveSf3MelodicProgram } from '@common/instruments';
import type { TrackType } from '@common/types';
import {
  getInstrumentDefinition,
  type InstrumentCategory,
  type InstrumentId
} from '../instruments/instrumentRegistry';
import { getPaletteDefinition, preferPaletteInstrumentId } from '../instruments/palette';
import {
  createIndianInstrument,
  isIndianInstrument,
  type SynthesizedInstrument
} from '../instruments/indianInstruments';
import {
  createElectronicInstrument,
  isElectronicInstrument
} from '../instruments/electronicInstruments';
import {
  getNativeAudioContext,
  isOfflineAudioContext,
  type AnyWorkletCapableContext
} from './audioContext';
import { soundfontEngine, type SoundfontEngineInstrument } from './soundfontEngine';
import { sfzEngine, type SfzEngineInstrument } from './sfzEngine';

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
  fx: { programNumber: 96 },
  drums: { programNumber: 0, isPercussion: true },
  percussion: { programNumber: 0, isPercussion: true }
};

export interface ManagedInstrument extends SoundfontEngineInstrument {
  instrumentId: InstrumentId;
  category: InstrumentCategory;
}

export interface SfzManagedInstrument extends SfzEngineInstrument {
  kind: 'sfz';
  instrumentId: InstrumentId;
  category: InstrumentCategory;
  programNumber: number;
}

export interface SynthesizedVoice extends ManagedInstrument {
  kind: 'synthesized';
  synth: SynthesizedInstrument;
  channel: number;
  programNumber: number;
  isPercussion: boolean;
}

export interface InstrumentRequest {
  channel?: number;
  trackType?: TrackType;
  /** When set (melodic), overrides registry program for soundfont program change. */
  gmProgram?: number;
}

const loadedInstruments = new WeakMap<
  BaseAudioContext,
  Map<string, Promise<ManagedInstrument | SynthesizedVoice | SfzManagedInstrument>>
>();

function instrumentCacheForContext(
  context: BaseAudioContext
): Map<string, Promise<ManagedInstrument | SynthesizedVoice | SfzManagedInstrument>> {
  const cached = loadedInstruments.get(context);

  if (cached) {
    return cached;
  }

  const nextCache = new Map<string, Promise<ManagedInstrument | SynthesizedVoice | SfzManagedInstrument>>();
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

function resolveInstrumentCategory(
  instrumentId: string,
  trackType?: TrackType
): {
  category: InstrumentCategory;
  programNumber: number;
  isPercussion: boolean;
} {
  const definition = getInstrumentDefinition(instrumentId);

  if (definition) {
    return {
      category: definition.category,
      programNumber: definition.programNumber,
      isPercussion: definition.isPercussion ?? false
    };
  }

  const category = inferCategoryFromInstrumentId(instrumentId) ?? fallbackCategoryForTrackType(trackType);
  const fallback = CATEGORY_PROGRAMS[category];

  return {
    category,
    programNumber: fallback.programNumber,
    isPercussion: fallback.isPercussion ?? false
  };
}

class FallbackSynthWrapper implements SynthesizedInstrument {
  private output: GainNode;
  private active = new Map<number, Array<{ oscillator: OscillatorNode; oscillator2?: OscillatorNode; gain: GainNode; filter?: BiquadFilterNode }>>();

  constructor(
    private readonly context: BaseAudioContext,
    private readonly category: InstrumentCategory,
    private readonly isPercussion: boolean
  ) {
    this.output = context.createGain();
    this.output.gain.value = isPercussion || category === 'drums' || category === 'percussion' ? 1.0 : 0.85;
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

    const osc = this.context.createOscillator();
    const osc2 = this.context.createOscillator();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();

    const isBass = this.category === 'bass';
    const isPiano = this.category === 'piano' || this.category === 'plucks';
    const isPad = this.category === 'pads' || this.category === 'ambient' || this.category === 'strings';

    osc.type = isBass ? 'sawtooth' : isPiano ? 'triangle' : isPad ? 'sine' : 'triangle';
    osc2.type = isBass ? 'square' : isPad ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, startAt);
    osc2.frequency.setValueAtTime(freq * 1.002, startAt); // slight detune for warmth

    filter.type = 'lowpass';
    const filterFreq = isBass ? 1200 : isPiano ? 4500 : isPad ? 2800 : 3600;
    filter.frequency.setValueAtTime(filterFreq * (0.5 + v * 0.5), startAt);
    filter.Q.value = isBass ? 1.2 : isPad ? 0.3 : 0.7;
    // Filter envelope for expressiveness
    filter.frequency.exponentialRampToValueAtTime(filterFreq * 0.4, startAt + (isPad ? 2.0 : 0.5));

    // ADSR envelope — much more musical
    const attackTime = isPad ? 0.15 : isPiano ? 0.008 : isBass ? 0.01 : 0.02;
    const decayTime = isPad ? 0.5 : isPiano ? 0.3 : isBass ? 0.15 : 0.2;
    const sustainLevel = isPad ? v * 0.6 : isPiano ? v * 0.35 : isBass ? v * 0.55 : v * 0.45;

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
    const releaseTime = isPad ? 0.8 : this.category === 'piano' || this.category === 'plucks' ? 0.25 : 0.15;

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
  context?: BaseAudioContext
): SynthesizedVoice {
  console.info(`[InstrumentManager] Creating fallback synth for category: ${category}, isPercussion: ${isPercussion}`);

  const synthContext = context ?? getNativeAudioContext();
  const synth = new FallbackSynthWrapper(synthContext, category, isPercussion);

  const resolved = resolveInstrumentCategory(instrumentId);
  const voice: SynthesizedVoice = {
    kind: 'synthesized',
    instrumentId: instrumentId as InstrumentId,
    category,
    channel,
    programNumber: resolved.programNumber,
    isPercussion,
    synth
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
  ): Promise<ManagedInstrument | SynthesizedVoice | SfzManagedInstrument> {
    const context = contextOverride ?? getNativeAudioContext();
    const isOffline = isOfflineAudioContext(context);
    const cache = instrumentCacheForContext(context);
    const channel = request?.channel ?? 0;
    const cacheKey = `${channel}:${instrumentId}:${request?.trackType ?? 'track'}:${request?.gmProgram ?? 'x'}`;

    const cached = cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const resolved = resolveInstrumentCategory(instrumentId, request?.trackType);
    const palette = getPaletteDefinition(instrumentId) ?? getPaletteDefinition(preferPaletteInstrumentId(instrumentId));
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
    
    if (isIndianInstrument(normalizedId)) {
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
          synth
        };
        this.synthesizedVoices.set(cacheKey, voice);
        cache.set(cacheKey, Promise.resolve(voice));
        return voice;
      }
    }

    if (isElectronicInstrument(normalizedId)) {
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
          synth
        };
        this.synthesizedVoices.set(cacheKey, voice);
        cache.set(cacheKey, Promise.resolve(voice));
        return voice;
      }
    }

    if (palette?.sfzId && useSoundfont) {
      const sfzId = palette.sfzId;
      const contextForSfz = (isOffline && 'audioWorklet' in context
        ? (context as AnyWorkletCapableContext)
        : undefined);
      const nextSfz = sfzEngine
        .getInstrument(sfzId, {
          channel,
          isPercussion: resolved.isPercussion,
          ...(contextForSfz ? { context: contextForSfz } : {})
        })
        .then((instrument): SfzManagedInstrument => ({
          ...instrument,
          kind: 'sfz',
          instrumentId,
          category: resolved.category,
          programNumber: resolved.programNumber
        }))
        .catch((error) => {
          console.warn(`[InstrumentManager] SFZ failed for "${instrumentId}", falling back to SoundFont`, {
            instrumentId,
            sfzId,
            error: error?.message
          });
          return null;
        });

      const wrapped = nextSfz.then((sfzVoice) => {
        if (sfzVoice) {
          return sfzVoice;
        }
        return this.loadSoundfontInstrument(instrumentId, resolved, request, context, channel, isOffline);
      });
      cache.set(cacheKey, wrapped);
      return wrapped;
    }

    const nextInstrument = this.loadSoundfontInstrument(instrumentId, resolved, request, context, channel, isOffline);
    cache.set(cacheKey, nextInstrument);
    return nextInstrument;
  }

  private loadSoundfontInstrument(
    instrumentId: InstrumentId,
    resolved: { category: InstrumentCategory; programNumber: number; isPercussion: boolean },
    request: InstrumentRequest | undefined,
    context: BaseAudioContext,
    channel: number,
    isOffline: boolean
  ): Promise<ManagedInstrument | SynthesizedVoice> {
    const soundfontProgramNumber = resolved.isPercussion
      ? GM_DRUM_CHANNEL_ENTRY.gmProgram
      : resolveSf3MelodicProgram(request?.gmProgram ?? resolved.programNumber);

    console.info(`[InstrumentManager] Resolving instrument "${instrumentId}" → SOUNDFONT`, {
      instrumentId,
      channel,
      trackType: request?.trackType,
      category: resolved.category,
      programNumber: soundfontProgramNumber,
      isPercussion: resolved.isPercussion
    });

    return (
      isOffline && 'audioWorklet' in context
        ? soundfontEngine.getInstrumentForContext(soundfontProgramNumber, context as AnyWorkletCapableContext, {
            channel,
            isPercussion: resolved.isPercussion
          })
        : soundfontEngine.getInstrument(soundfontProgramNumber, {
            channel,
            isPercussion: resolved.isPercussion
          })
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
        return createFallbackSynth(resolved.category, channel, resolved.isPercussion, instrumentId, context);
      });
  }

  releaseInstrument(_instrumentId: InstrumentId, _request?: InstrumentRequest): void {
    // SoundFont programs stay cached for fast reuse.
  }

  private getCacheKey(instrumentId: InstrumentId, request?: InstrumentRequest): string {
    const channel = request?.channel ?? 0;
    return `${channel}:${instrumentId}:${request?.trackType ?? 'track'}:${request?.gmProgram ?? 'x'}`;
  }

  private disposeSynthesized(cacheKey: string): void {
    const voice = this.synthesizedVoices.get(cacheKey);
    if (voice) {
      voice.synth.dispose();
      this.synthesizedVoices.delete(cacheKey);
    }
  }

  async noteOn(
    instrument: ManagedInstrument | SynthesizedVoice | SfzManagedInstrument,
    midiNote: number,
    velocity: number,
    time: number
  ): Promise<void> {
    if ('kind' in instrument && instrument.kind === 'synthesized') {
      instrument.synth.noteOn(midiNote, velocity, time);
      return;
    }
    if ('kind' in instrument && instrument.kind === 'sfz') {
      await sfzEngine.noteOn(instrument, midiNote, velocity, time);
      return;
    }
    await soundfontEngine.noteOn(instrument, midiNote, velocity, time);
  }

  async noteOff(
    instrument: ManagedInstrument | SynthesizedVoice | SfzManagedInstrument,
    midiNote: number,
    time: number
  ): Promise<void> {
    if ('kind' in instrument && instrument.kind === 'synthesized') {
      instrument.synth.noteOff(midiNote, time);
      return;
    }
    if ('kind' in instrument && instrument.kind === 'sfz') {
      await sfzEngine.noteOff(instrument, midiNote, time);
      return;
    }
    await soundfontEngine.noteOff(instrument, midiNote, time);
  }

  async stopAll(force = true): Promise<void> {
    console.warn('[InstrumentManager] stopAll()', { force });
    await Promise.all([soundfontEngine.stopAll(force), sfzEngine.stopAll()]);
  }
}

export const instrumentManager = new InstrumentManager();
