/**
 * Sampled palette instruments.
 *
 * When `assets/instruments/<paletteId>/MANIFEST.json` lists downloaded WAVs,
 * this engine plays them instead of the GM soundfont / fallback synth.
 * Missing files → returns null so InstrumentManager can fall through.
 *
 * Phase 3: round-robin regions (same root + velocity band, multiple files)
 * and optional `trigger: "release"` samples on noteOff.
 */

import type { SynthesizedInstrument } from '../instruments/indianInstruments';

export type SampleTrigger = 'attack' | 'release';

export interface PaletteSample {
  file: string;
  rootMidi: number;
  lovel: number;
  hivel: number;
  /** Round-robin index; omitted samples share a pool by root+vel+trigger. */
  seq?: number;
  trigger?: SampleTrigger;
}

export interface PaletteManifest {
  id: string;
  samples: PaletteSample[];
}

const PALETTE_ALIASES: Record<string, string> = {
  piano_grand_studio: 'piano_grand_studio',
  acoustic_grand_piano: 'piano_grand_studio',
  feltpiano: 'piano_grand_studio',
  detunedpiano: 'piano_grand_studio',
  grandpiano: 'piano_grand_studio',
  jazzpiano: 'piano_grand_studio',
  kit_lofi: 'kit_lofi',
  vinylkit: 'kit_lofi',
  dustydrums: 'kit_lofi',
  lofibreakbeat: 'kit_lofi',
  drum_acoustic: 'kit_lofi',
  drumacoustic: 'kit_lofi',
  string_ensemble: 'string_ensemble',
  stringensemble: 'string_ensemble',
  lowstrings: 'string_ensemble',
  highstrings: 'string_ensemble',
  stringstaccato: 'string_ensemble',
  bass_round: 'bass_round',
  electric_bass_finger: 'bass_round',
  uprightbass: 'bass_round',
  rockbass: 'bass_round',
  guitar_acoustic: 'guitar_acoustic',
  guitar_clean: 'guitar_acoustic',
  acoustic_guitar_nylon: 'guitar_acoustic',
  jazzguitar: 'guitar_acoustic',
  hollowbodyguitar: 'guitar_acoustic',
  guitar_electric: 'guitar_electric',
  guitar_muted: 'guitar_acoustic',
  guitarjazz: 'guitar_acoustic',
  guitar_jazz: 'guitar_acoustic',
  lofisubbass: 'bass_round',
  warmtapebass: 'bass_round',
  electric_guitar_clean: 'guitar_electric',
  leadelectricguitar: 'guitar_electric',
  rhythmelectricguitar: 'guitar_electric',
  distortedguitar: 'guitar_electric'
};

interface LoadedRegion {
  buffer: AudioBuffer;
  rootMidi: number;
  lovel: number;
  hivel: number;
  trigger: SampleTrigger;
}

const manifestCache = new Map<string, Promise<PaletteManifest | null>>();
const regionCache = new WeakMap<BaseAudioContext, Map<string, Promise<LoadedRegion[]>>>();

export function paletteIdForInstrument(instrumentId: string): string | null {
  const key = instrumentId.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return PALETTE_ALIASES[key] ?? PALETTE_ALIASES[instrumentId] ?? null;
}

async function loadBytes(relativePath: string): Promise<ArrayBuffer | null> {
  try {
    if (window.electron?.app.readAssetFile) {
      const file = await window.electron.app.readAssetFile(relativePath);
      return file.slice().buffer;
    }
    const res = await fetch(`/${relativePath}`);
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function loadManifest(paletteId: string): Promise<PaletteManifest | null> {
  const cached = manifestCache.get(paletteId);
  if (cached) return cached;
  const task = (async () => {
    const bytes = await loadBytes(`instruments/${paletteId}/MANIFEST.json`);
    if (!bytes) return null;
    try {
      const text = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(text) as PaletteManifest;
      if (!parsed?.samples?.length) return null;
      return parsed;
    } catch {
      return null;
    }
  })();
  manifestCache.set(paletteId, task);
  return task;
}

async function loadRegions(context: BaseAudioContext, paletteId: string): Promise<LoadedRegion[]> {
  let byPalette = regionCache.get(context);
  if (!byPalette) {
    byPalette = new Map();
    regionCache.set(context, byPalette);
  }
  const hit = byPalette.get(paletteId);
  if (hit) return hit;

  const task = (async () => {
    const manifest = await loadManifest(paletteId);
    if (!manifest) return [];
    const regions: LoadedRegion[] = [];
    for (const sample of manifest.samples) {
      const bytes = await loadBytes(`instruments/${paletteId}/samples/${sample.file}`);
      if (!bytes) continue;
      try {
        const buffer = await context.decodeAudioData(bytes.slice(0));
        regions.push({
          buffer,
          rootMidi: sample.rootMidi,
          lovel: sample.lovel,
          hivel: sample.hivel,
          trigger: sample.trigger === 'release' ? 'release' : 'attack'
        });
      } catch {
        /* skip undecodable files */
      }
    }
    return regions;
  })();
  byPalette.set(paletteId, task);
  return task;
}

function regionKey(region: LoadedRegion): string {
  return `${region.trigger}:${region.rootMidi}:${region.lovel}:${region.hivel}`;
}

interface SampledSynthOptions {
  /** Drum one-shots must not be pitch-shifted — GM extras (toms, rides, perc) alias and crackle. */
  oneshot: boolean;
  /**
   * Electric bass samples are full pluck recordings. A new note must choke the
   * previous one or a fast line stacks into a buzz. Other palettes stay polyphonic.
   */
  mono: boolean;
  maxVoices: number;
  outputGain: number;
  /** Test-only: loop sustained (non-oneshot) sources so pause can prove they halt. */
  loopSustained?: boolean;
}

export class SampledSynth implements SynthesizedInstrument {
  private output: GainNode;
  private active = new Map<number, Array<{ source: AudioBufferSourceNode; gain: GainNode }>>();
  private rrCursor = new Map<string, number>();
  private readonly oneshot: boolean;
  private readonly mono: boolean;
  private readonly maxVoices: number;
  private readonly loopSustained: boolean;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly regions: LoadedRegion[],
    options: SampledSynthOptions
  ) {
    this.oneshot = options.oneshot;
    this.mono = options.mono;
    this.maxVoices = Math.max(4, options.maxVoices);
    this.loopSustained = Boolean(options.loopSustained);
    this.output = context.createGain();
    this.output.gain.value = options.outputGain;
  }

  private voiceCount(): number {
    let n = 0;
    for (const voices of this.active.values()) n += voices.length;
    return n;
  }

  private fadeStop(
    voice: { source: AudioBufferSourceNode; gain: GainNode },
    time: number,
    fade = 0.01
  ): void {
    const t = Math.max(this.context.currentTime + 0.001, time);
    try {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), t);
      voice.gain.gain.exponentialRampToValueAtTime(0.0001, t + fade);
      voice.source.stop(t + fade + 0.01);
    } catch {
      /* already stopped */
    }
  }

  private stealVoices(keep: number, time: number): void {
    while (this.voiceCount() > keep) {
      const oldestMidi = this.active.keys().next().value;
      if (oldestMidi === undefined) return;
      const stack = this.active.get(oldestMidi);
      if (!stack?.length) {
        this.active.delete(oldestMidi);
        continue;
      }
      const oldest = stack.shift();
      if (oldest) this.fadeStop(oldest, time, 0.008);
      if (!stack.length) this.active.delete(oldestMidi);
    }
  }

  private pickRegion(midi: number, midiVel: number, trigger: SampleTrigger): LoadedRegion | null {
    const pool = this.regions.filter(
      (region) => region.trigger === trigger && midiVel >= region.lovel && midiVel <= region.hivel
    );
    const search = pool.length > 0 ? pool : this.regions.filter((region) => region.trigger === trigger);
    if (search.length === 0) return null;

    let closest = search[0]!;
    let closestDist = Math.abs(closest.rootMidi - midi);
    for (const region of search) {
      const dist = Math.abs(region.rootMidi - midi);
      if (dist < closestDist) {
        closest = region;
        closestDist = dist;
      }
    }

    const rrPool = search.filter((region) => region.rootMidi === closest.rootMidi);
    if (rrPool.length <= 1) return closest;

    const key = regionKey(closest);
    const index = this.rrCursor.get(key) ?? 0;
    this.rrCursor.set(key, (index + 1) % rrPool.length);
    return rrPool[index % rrPool.length] ?? closest;
  }

  private startRegion(region: LoadedRegion, midi: number, unitVel: number, time: number, attackMs: number): void {
    const startAt = Math.max(this.context.currentTime + 0.002, Number.isFinite(time) ? time : this.context.currentTime);
    if (this.oneshot) {
      const prev = this.active.get(midi);
      if (prev) {
        for (const voice of prev) this.fadeStop(voice, startAt, 0.006);
        this.active.delete(midi);
      }
    } else if (this.mono) {
      for (const [pitch, stack] of this.active) {
        for (const voice of stack) this.fadeStop(voice, startAt, 0.012);
        this.active.delete(pitch);
      }
    }
    this.stealVoices(this.maxVoices - 1, startAt);

    const source = this.context.createBufferSource();
    source.buffer = region.buffer;
    const semitones = midi - region.rootMidi;
    const limited = this.oneshot ? 0 : Math.max(-12, Math.min(12, semitones));
    source.playbackRate.value = Math.pow(2, limited / 12);
    const gain = this.context.createGain();
    const peak = this.oneshot ? Math.min(0.72, unitVel) : unitVel;
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(Math.max(0.02, peak), startAt + Math.max(0.002, attackMs));
    source.connect(gain);
    gain.connect(this.output);
    if (this.loopSustained && !this.oneshot) {
      source.loop = true;
    }
    source.start(startAt);
    const voices = this.active.get(midi) ?? [];
    voices.push({ source, gain });
    this.active.set(midi, voices);
    source.onended = () => {
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        /* already gone */
      }
    };
  }

  noteOn(midi: number, velocity: number, time: number): void {
    const midiVel = Math.max(1, Math.min(127, Math.round(velocity <= 1 ? velocity * 127 : velocity)));
    const unitVel = Math.max(0.05, Math.min(1, midiVel / 127));
    const region = this.pickRegion(midi, midiVel, 'attack');
    if (!region) return;
    this.startRegion(region, midi, unitVel, time, this.oneshot ? 0.003 : 0.006);
  }

  activeVoiceCount(): number {
    return this.voiceCount();
  }

  stopAll(): void {
    const now = this.context.currentTime;
    for (const stack of this.active.values()) {
      for (const voice of stack) {
        this.fadeStop(voice, now, 0.012);
      }
    }
    this.active.clear();
  }

  noteOff(midi: number, time: number): void {
    if (this.oneshot) {
      return;
    }
    const voices = this.active.get(midi);
    if (!voices?.length) return;
    const releaseAt = Math.max(this.context.currentTime + 0.002, Number.isFinite(time) ? time : this.context.currentTime);
    const fade = this.mono ? 0.04 : 0.22;
    for (const voice of voices) {
      try {
        const param = voice.gain.gain;
        if (typeof param.cancelAndHoldAtTime === 'function') {
          param.cancelAndHoldAtTime(releaseAt);
        } else {
          param.cancelScheduledValues(releaseAt);
        }
        param.exponentialRampToValueAtTime(0.0001, releaseAt + fade);
        voice.source.stop(releaseAt + fade + 0.03);
      } catch {
        /* already stopped */
      }
    }
    this.active.delete(midi);
  }

  dispose(): void {
    for (const midi of [...this.active.keys()]) {
      this.noteOff(midi, this.context.currentTime);
    }
    this.active.clear();
    try {
      this.output.disconnect();
    } catch {
      /* noop */
    }
  }

  connectMixerOutput(dest: AudioNode): void {
    this.output.disconnect();
    this.output.connect(dest);
  }
}

export function sampledPalettePlaysMonophonic(paletteId: string): boolean {
  return paletteId === 'bass_round';
}

export function createSampledSynthForTests(
  context: BaseAudioContext,
  buffer: AudioBuffer,
  options?: { oneshot?: boolean; loop?: boolean; mono?: boolean }
): SampledSynth {
  const region: LoadedRegion = {
    buffer,
    rootMidi: 60,
    lovel: 0,
    hivel: 127,
    trigger: 'attack'
  };
  return new SampledSynth(context, [region], {
    oneshot: Boolean(options?.oneshot),
    mono: Boolean(options?.mono),
    maxVoices: 8,
    outputGain: 0.85,
    loopSustained: Boolean(options?.loop)
  });
}

export async function tryCreateSampledInstrument(
  instrumentId: string,
  context: BaseAudioContext,
  paletteOverride?: string
): Promise<SynthesizedInstrument | null> {
  const paletteId = paletteOverride ?? paletteIdForInstrument(instrumentId);
  if (!paletteId) return null;
  const regions = await loadRegions(context, paletteId);
  if (regions.length === 0) return null;
  const oneshot = paletteId.startsWith('kit_') || paletteId.includes('drum');
  const mono = sampledPalettePlaysMonophonic(paletteId);
  return new SampledSynth(context, regions, {
    oneshot,
    mono,
    maxVoices: oneshot ? 10 : 24,
    outputGain: oneshot ? 0.5 : 0.85
  });
}
