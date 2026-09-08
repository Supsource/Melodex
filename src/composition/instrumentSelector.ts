/**
 * Curated GM (MuseScore_General.sf3) instrument picks for composition from prompts.
 */

import { instrumentRegistry, type InstrumentId } from '../audio/instruments/instrumentRegistry';
import { preferPaletteInstrumentId } from '../audio/instruments/palette';
import {
  GM_DRUM_CHANNEL_ENTRY,
  getGmMelodicEntry,
  type GmInstrumentEntry,
  type GmInstrumentFamily
} from '../common/instruments';
import type { MusicStyle, TrackType } from '../common/types';
import type { TrackPlan } from '../music/trackOrchestrator';

type InstrumentLayer = TrackPlan['layer'];

function gm(p: number): GmInstrumentEntry {
  const e = getGmMelodicEntry(p);
  if (!e) {
    throw new Error(`Invalid GM program: ${p}`);
  }
  return e;
}

function withPrograms(programs: number[]): GmInstrumentEntry[] {
  return programs.map((n) => gm(n));
}

/** Mood- and tempo-aware curated melodic instruments (no drum row; use `GM_DRUM_CHANNEL_ENTRY` for rhythm tracks). */
export function selectInstrumentsForPrompt(genre: string, mood: string, tempo: number): GmInstrumentEntry[] {
  const g = genre.toLowerCase().trim();
  const m = mood.toLowerCase().trim();
  const fast = tempo >= 118;
  const slow = tempo <= 92;

  if (g.includes('cinematic') || g.includes('orchestral') || g.includes('film')) {
    return withPrograms(
      m.includes('chill') || slow
        ? [40, 42, 48, 52, 56, 57, 47, 60]
        : [41, 43, 48, 49, 52, 56, 61, 47, 62]
    );
  }

  if (g === 'lofi' || g.includes('lo-fi') || g.includes('lofi')) {
    return withPrograms(
      fast ? [0, 4, 34, 49, 89, 73] : [0, 4, 33, 48, 88, 75]
    );
  }

  if (g.includes('hiphop') || g.includes('hip-hop') || g.includes('trap')) {
    return withPrograms([4, 5, 33, 38, 81, 89, 98]);
  }

  if (g === 'edm' || g.includes('house') || g.includes('dance')) {
    return withPrograms([81, 82, 38, 39, 90, 99, 96]);
  }

  if (g === 'jazz' || g.includes('swing')) {
    return withPrograms([0, 2, 32, 4, 66, 56, 65, 11]);
  }

  if (g === 'ambient' || g.includes('drone')) {
    return withPrograms(slow ? [88, 89, 93, 97, 75, 73] : [89, 90, 91, 92, 73, 98]);
  }

  if (g === 'rock') {
    return withPrograms([29, 30, 33, 34, 18, 56, 57, 88]);
  }

  if (g === 'bollywood' || g === 'world' || g.includes('indian')) {
    return withPrograms([104, 73, 24, 32, 110, 48, 91]);
  }

  // Default: balanced pop-friendly stack
  return withPrograms(fast ? [0, 34, 48, 52, 81, 88] : [0, 33, 48, 49, 73, 89]);
}

const TRACK_HINT_CATEGORY: Partial<
  Record<
    TrackType,
    | 'piano'
    | 'bass'
    | 'guitar'
    | 'synth'
    | 'pads'
    | 'strings'
    | 'brass'
    | 'leads'
    | 'plucks'
    | 'ambient'
    | 'fx'
    | 'drums'
    | 'percussion'
  >
> = {
  bass: 'bass',
  sub_bass: 'bass',
  synth_bass: 'bass',
  piano: 'piano',
  electric_piano: 'piano',
  organ: 'piano',
  guitar: 'guitar',
  acoustic_guitar: 'guitar',
  electric_guitar: 'guitar',
  pads: 'pads',
  ambient_pad: 'pads',
  choir_pad: 'pads',
  synth: 'synth',
  strings: 'strings',
  violin: 'strings',
  cello: 'strings',
  lead: 'leads',
  synth_lead: 'leads',
  pluck: 'plucks',
  ambient: 'ambient',
  fx: 'fx',
  riser: 'fx',
  impact: 'fx',
  vocals: 'pads',
  drums: 'drums',
  kick: 'drums',
  snare: 'drums',
  hihat: 'drums',
  clap: 'drums',
  percussion: 'percussion'
};

export function registryInstrumentIdForGmProgram(gmProgram: number, trackType: TrackPlan['type']): InstrumentId {
  const matches = Object.values(instrumentRegistry).filter(
    (def) => def.programNumber === gmProgram && !def.isPercussion
  );

  if (matches.length === 0) {
    return 'synth_poly';
  }

  const hint = TRACK_HINT_CATEGORY[trackType];
  if (hint) {
    const preferred = matches.find((def) => def.category === hint);
    if (preferred) {
      return preferred.id as InstrumentId;
    }
  }

  return matches[0]!.id as InstrumentId;
}

function isDrumLikeType(type: TrackPlan['type']): boolean {
  return ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'].includes(type);
}

function poolByFamilies(curated: GmInstrumentEntry[], families: GmInstrumentFamily[]): GmInstrumentEntry[] {
  const set = new Set(families);
  const found = curated.filter((e) => set.has(e.family));
  return found.length > 0 ? found : curated;
}

function pickFromPool(pool: GmInstrumentEntry[], seed: number): GmInstrumentEntry {
  return pool[seed % pool.length]!;
}

/**
 * Assigns GM catalog programs and MIDI note ranges to orchestrator plans.
 * Rhythm tracks keep kit `instrumentId` from the plan but get drum note bounds from `GM_DRUM_CHANNEL_ENTRY`.
 */
export function applyGmCatalogToTrackPlans(
  plans: TrackPlan[],
  genre: MusicStyle | string,
  mood: string,
  tempo: number
): TrackPlan[] {
  const curated = selectInstrumentsForPrompt(String(genre), mood, tempo);
  const counts: Record<string, number> = {
    rhythm: 0,
    bass: 0,
    harmony: 0,
    melody: 0,
    atmosphere: 0
  };

  return plans.map((plan) => {
    if (plan.layer === 'rhythm' || isDrumLikeType(plan.type)) {
      return {
        ...plan,
        gmProgram: GM_DRUM_CHANNEL_ENTRY.gmProgram,
        midiRange: [GM_DRUM_CHANNEL_ENTRY.minNote, GM_DRUM_CHANNEL_ENTRY.maxNote] as [number, number]
      };
    }

    let pool: GmInstrumentEntry[] = curated;
    const layer = plan.layer as InstrumentLayer;

    switch (layer) {
      case 'bass':
        pool = poolByFamilies(curated, ['Bass']);
        break;
      case 'harmony':
        pool = poolByFamilies(curated, ['Piano', 'Ensemble', 'Synth Pad', 'Guitar', 'Organ', 'Strings']);
        break;
      case 'melody':
        pool = poolByFamilies(curated, [
          'Synth Lead',
          'Brass',
          'Reed',
          'Pipe',
          'Strings',
          'Ethnic',
          'Ensemble'
        ]);
        break;
      case 'atmosphere':
        pool = poolByFamilies(curated, ['Synth Pad', 'Synth Effects', 'Ensemble', 'Sound Effects', 'Ethnic']);
        break;
      default:
        pool = curated;
    }

    const idx = counts[layer] ?? 0;
    counts[layer] = idx + 1;
    const entry = pickFromPool(pool, idx);
    const instrumentId = preferPaletteInstrumentId(registryInstrumentIdForGmProgram(entry.gmProgram, plan.type));

    return {
      ...plan,
      instrumentId,
      gmProgram: entry.gmProgram,
      midiRange: [entry.minNote, entry.maxNote] as [number, number]
    };
  });
}
