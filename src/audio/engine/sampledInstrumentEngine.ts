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

class SampledSynth implements SynthesizedInstrument {
  private output: GainNode;
  private active = new Map<number, Array<{ source: AudioBufferSourceNode; gain: GainNode }>>();
  private rrCursor = new Map<string, number>();

  constructor(
    private readonly context: BaseAudioContext,
    private readonly regions: LoadedRegion[]
  ) {
    this.output = context.createGain();
    this.output.gain.value = 1;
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
    const source = this.context.createBufferSource();
    source.buffer = region.buffer;
    source.playbackRate.value = Math.pow(2, (midi - region.rootMidi) / 12);
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.02, unitVel), startAt + attackMs);
    source.connect(gain);
    gain.connect(this.output);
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
    this.startRegion(region, midi, unitVel, time, 0.008);
  }

  noteOff(midi: number, time: number): void {
    const voices = this.active.get(midi);
    const releaseAt = Math.max(this.context.currentTime + 0.002, Number.isFinite(time) ? time : this.context.currentTime);
    const releaseRegion = this.pickRegion(midi, 64, 'release');
    if (releaseRegion) {
      this.startRegion(releaseRegion, midi, 0.22, releaseAt, 0.004);
    }
    if (!voices?.length) return;
    for (const voice of voices) {
      voice.gain.gain.cancelScheduledValues(releaseAt);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), releaseAt);
      voice.gain.gain.exponentialRampToValueAtTime(0.0001, releaseAt + (releaseRegion ? 0.08 : 0.18));
      try {
        voice.source.stop(releaseAt + (releaseRegion ? 0.1 : 0.2));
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

export async function tryCreateSampledInstrument(
  instrumentId: string,
  context: BaseAudioContext,
  paletteOverride?: string
): Promise<SynthesizedInstrument | null> {
  const paletteId = paletteOverride ?? paletteIdForInstrument(instrumentId);
  if (!paletteId) return null;
  const regions = await loadRegions(context, paletteId);
  if (regions.length === 0) return null;
  return new SampledSynth(context, regions);
}
