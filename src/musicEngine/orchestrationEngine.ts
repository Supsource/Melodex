import type { GenreDNA } from './genreDNA';
import { deterministicUnit, deterministicBoolean } from './grooveHumanizer';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type OrchestrationRole = 'rhythm' | 'bass' | 'harmony' | 'melody' | 'texture' | 'fx';

export interface InstrumentSpec {
  id: string;
  role: OrchestrationRole;
  frequencyRange: [number, number];
  priority: number;
  octaveRange: [number, number];
  polyphony: 'mono' | 'poly';
  genreBoost: string[];
}

export interface TrackOrchestrationPlan {
  instrumentId: string;
  role: OrchestrationRole;
  octave: number;
  voiceCount: number;
  frequencyBand: string;
  priority: number;
}

export interface SectionOrchestrationPlan {
  section: string;
  tracks: TrackOrchestrationPlan[];
  density: number;
  energy: number;
}

export interface OrchestrationBlueprint {
  sections: SectionOrchestrationPlan[];
  genre: string;
  totalTracks: number;
  frequencyAllocation: Map<string, Array<{ instrument: string; band: string }>>;
}

// ---------------------------------------------------------------------------
// Instrument library — expanded with frequency spectra
// ---------------------------------------------------------------------------

const INSTRUMENT_SPECS: Record<string, InstrumentSpec> = {
  // Rhythm section
  kick: { id: 'kick', role: 'rhythm', frequencyRange: [30, 120], priority: 0, octaveRange: [1, 3], polyphony: 'mono', genreBoost: ['all'] },
  snare: { id: 'snare', role: 'rhythm', frequencyRange: [100, 300], priority: 0, octaveRange: [2, 4], polyphony: 'mono', genreBoost: ['all'] },
  hihat: { id: 'hihat', role: 'rhythm', frequencyRange: [4000, 16000], priority: 0, octaveRange: [5, 7], polyphony: 'mono', genreBoost: ['all'] },
  clap: { id: 'clap', role: 'rhythm', frequencyRange: [800, 6000], priority: 1, octaveRange: [3, 5], polyphony: 'mono', genreBoost: ['edm', 'hiphop'] },
  percussion: { id: 'percussion', role: 'rhythm', frequencyRange: [200, 4000], priority: 1, octaveRange: [3, 5], polyphony: 'mono', genreBoost: ['lofi', 'bollywood', 'world'] },
  timpani: { id: 'timpani', role: 'rhythm', frequencyRange: [40, 200], priority: 2, octaveRange: [2, 3], polyphony: 'mono', genreBoost: ['cinematic'] },

  // Bass
  bass: { id: 'bass', role: 'bass', frequencyRange: [40, 250], priority: 0, octaveRange: [1, 3], polyphony: 'mono', genreBoost: ['all'] },
  sub_bass: { id: 'sub_bass', role: 'bass', frequencyRange: [20, 80], priority: 1, octaveRange: [1, 2], polyphony: 'mono', genreBoost: ['edm', 'hiphop'] },
  synth_bass: { id: 'synth_bass', role: 'bass', frequencyRange: [40, 400], priority: 1, octaveRange: [2, 4], polyphony: 'mono', genreBoost: ['edm', 'hiphop', 'lofi'] },
  upright_bass: { id: 'upright_bass', role: 'bass', frequencyRange: [40, 200], priority: 2, octaveRange: [1, 3], polyphony: 'mono', genreBoost: ['jazz', 'lofi'] },

  // Harmony
  piano: { id: 'piano', role: 'harmony', frequencyRange: [30, 5000], priority: 0, octaveRange: [2, 6], polyphony: 'poly', genreBoost: ['lofi', 'jazz', 'pop', 'bollywood'] },
  electric_piano: { id: 'electric_piano', role: 'harmony', frequencyRange: [100, 4000], priority: 1, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['lofi', 'jazz', 'hiphop'] },
  organ: { id: 'organ', role: 'harmony', frequencyRange: [30, 4000], priority: 2, octaveRange: [2, 6], polyphony: 'poly', genreBoost: ['jazz', 'rock'] },
  guitar: { id: 'guitar', role: 'harmony', frequencyRange: [80, 6000], priority: 1, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['rock', 'pop', 'folk'] },
  acoustic_guitar: { id: 'acoustic_guitar', role: 'harmony', frequencyRange: [80, 4000], priority: 2, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['folk', 'lofi', 'rock'] },
  electric_guitar: { id: 'electric_guitar', role: 'harmony', frequencyRange: [80, 6000], priority: 1, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['rock', 'blues'] },
  strings: { id: 'strings', role: 'harmony', frequencyRange: [60, 8000], priority: 1, octaveRange: [2, 6], polyphony: 'poly', genreBoost: ['cinematic', 'bollywood', 'pop'] },
  brass: { id: 'brass', role: 'harmony', frequencyRange: [60, 4000], priority: 2, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['cinematic', 'jazz'] },
  synth: { id: 'synth', role: 'harmony', frequencyRange: [30, 8000], priority: 2, octaveRange: [2, 7], polyphony: 'poly', genreBoost: ['edm', 'pop'] },
  pads: { id: 'pads', role: 'harmony', frequencyRange: [100, 4000], priority: 1, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['ambient', 'cinematic', 'lofi', 'edm'] },
  choir_pad: { id: 'choir_pad', role: 'harmony', frequencyRange: [200, 4000], priority: 2, octaveRange: [3, 5], polyphony: 'poly', genreBoost: ['cinematic'] },
  harmomium: { id: 'harmonium', role: 'harmony', frequencyRange: [100, 3000], priority: 2, octaveRange: [3, 5], polyphony: 'poly', genreBoost: ['bollywood', 'world'] },

  // Melody / lead
  lead: { id: 'lead', role: 'melody', frequencyRange: [500, 8000], priority: 0, octaveRange: [4, 7], polyphony: 'mono', genreBoost: ['all'] },
  synth_lead: { id: 'synth_lead', role: 'melody', frequencyRange: [500, 10000], priority: 1, octaveRange: [4, 7], polyphony: 'mono', genreBoost: ['edm', 'pop'] },
  pluck: { id: 'pluck', role: 'melody', frequencyRange: [500, 6000], priority: 1, octaveRange: [4, 6], polyphony: 'mono', genreBoost: ['lofi', 'edm'] },
  violin: { id: 'violin', role: 'melody', frequencyRange: [200, 8000], priority: 1, octaveRange: [3, 6], polyphony: 'mono', genreBoost: ['cinematic', 'bollywood'] },
  cello: { id: 'cello', role: 'melody', frequencyRange: [65, 800], priority: 2, octaveRange: [2, 4], polyphony: 'mono', genreBoost: ['cinematic', 'jazz'] },
  flute: { id: 'flute', role: 'melody', frequencyRange: [250, 4000], priority: 2, octaveRange: [4, 6], polyphony: 'mono', genreBoost: ['cinematic', 'bollywood'] },
  saxophone: { id: 'saxophone', role: 'melody', frequencyRange: [100, 2000], priority: 2, octaveRange: [3, 5], polyphony: 'mono', genreBoost: ['jazz'] },
  trumpet: { id: 'trumpet', role: 'melody', frequencyRange: [160, 2000], priority: 2, octaveRange: [3, 5], polyphony: 'mono', genreBoost: ['jazz', 'cinematic'] },
  bansuri: { id: 'bansuri', role: 'melody', frequencyRange: [300, 4000], priority: 2, octaveRange: [4, 6], polyphony: 'mono', genreBoost: ['bollywood', 'world'] },
  sitar: { id: 'sitar', role: 'melody', frequencyRange: [80, 4000], priority: 2, octaveRange: [3, 5], polyphony: 'mono', genreBoost: ['bollywood', 'world'] },
  shehnai: { id: 'shehnai', role: 'melody', frequencyRange: [400, 4000], priority: 3, octaveRange: [4, 6], polyphony: 'mono', genreBoost: ['bollywood'] },
  electric_guitar_lead: { id: 'electric_guitar_lead', role: 'melody', frequencyRange: [200, 6000], priority: 1, octaveRange: [3, 5], polyphony: 'mono', genreBoost: ['rock'] },

  // Texture
  ambient: { id: 'ambient', role: 'texture', frequencyRange: [100, 8000], priority: 1, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['ambient', 'cinematic', 'lofi'] },
  ambient_pad: { id: 'ambient_pad', role: 'texture', frequencyRange: [100, 4000], priority: 2, octaveRange: [2, 4], polyphony: 'poly', genreBoost: ['ambient', 'cinematic'] },
  tanpura: { id: 'tanpura', role: 'texture', frequencyRange: [80, 2000], priority: 3, octaveRange: [2, 4], polyphony: 'poly', genreBoost: ['bollywood', 'world'] },

  // FX
  fx: { id: 'fx', role: 'fx', frequencyRange: [20, 16000], priority: 1, octaveRange: [3, 7], polyphony: 'poly', genreBoost: ['all'] },
  riser: { id: 'riser', role: 'fx', frequencyRange: [100, 12000], priority: 0, octaveRange: [3, 7], polyphony: 'poly', genreBoost: ['edm', 'cinematic', 'pop'] },
  impact: { id: 'impact', role: 'fx', frequencyRange: [20, 8000], priority: 0, octaveRange: [2, 5], polyphony: 'poly', genreBoost: ['edm', 'cinematic'] },
  reverse_hit: { id: 'reverse_hit', role: 'fx', frequencyRange: [100, 8000], priority: 2, octaveRange: [3, 6], polyphony: 'poly', genreBoost: ['cinematic', 'lofi'] },
  noise: { id: 'noise', role: 'fx', frequencyRange: [20, 16000], priority: 2, octaveRange: [3, 6], polyphony: 'poly', genreBoost: ['edm'] },
};

// Map role to frequency band priority (to avoid collision)
const FREQUENCY_BANDS: Record<string, { min: number; max: number }> = {
  sub: { min: 20, max: 80 },
  low: { min: 80, max: 250 },
  lowMid: { min: 250, max: 500 },
  mid: { min: 500, max: 2000 },
  highMid: { min: 2000, max: 6000 },
  high: { min: 6000, max: 20000 },
};

const BAND_ORDER = ['sub', 'low', 'lowMid', 'mid', 'highMid', 'high'];

function bandForFrequency(freq: number): string {
  for (const band of BAND_ORDER) {
    const range = FREQUENCY_BANDS[band]!;
    if (freq >= range.min && freq <= range.max) return band;
  }
  return 'mid';
}

// ---------------------------------------------------------------------------
// Instrument selection
// ---------------------------------------------------------------------------

export function selectInstrumentsForSection(
  genreDNA: GenreDNA,
  section: string,
  density: number,
  energy: number,
  activeRoles: string[],
  seed: string
): TrackOrchestrationPlan[] {
  const tracks: TrackOrchestrationPlan[] = [];
  const usedBands = new Set<string>();
  const usedInstruments = new Set<string>();

  // Get role pools from genre DNA
  const rolePools = genreDNA.instrumentation.rolePools;
  const layerPriorities = genreDNA.instrumentation.layerPriorities;

  // Calculate track count based on density
  const maxTracks = genreDNA.instrumentation.maxTracks;
  const minTracks = genreDNA.instrumentation.minTracks;
  const trackCount = minTracks + Math.round((maxTracks - minTracks) * density);

  // Order roles by their layer priority
  const orderedRoles = [...activeRoles].sort(
    (a, b) => (layerPriorities[a] ?? 5) - (layerPriorities[b] ?? 5)
  );

  // Distribute tracks across active roles
  const tracksPerRole = Math.max(1, Math.floor(trackCount / Math.max(1, orderedRoles.length)));

  for (const role of orderedRoles) {
    const pool = rolePools[role] ?? [];
    if (pool.length === 0) continue;

    // Filter to available instruments
    let candidates = pool.map((id) => INSTRUMENT_SPECS[id]).filter((spec): spec is InstrumentSpec => spec !== undefined);

    if (candidates.length === 0) {
      // Use generic fallback
      candidates = getFallbackInstruments(role as OrchestrationRole);
    }

    // Prefer genre-boosted instruments
    candidates.sort((a, b) => {
      const aBoost = a.genreBoost.includes(genreDNA.id) ? 1 : 0;
      const bBoost = b.genreBoost.includes(genreDNA.id) ? 1 : 0;
      const aUsed = usedInstruments.has(a.id) ? -1 : 0;
      const bUsed = usedInstruments.has(b.id) ? -1 : 0;
      return (bBoost + bUsed) - (aBoost + aUsed) || a.priority - b.priority;
    });

    // Select instruments, avoiding frequency collisions
    let selectedCount = 0;
    for (const candidate of candidates) {
      if (selectedCount >= tracksPerRole) break;
      if (usedInstruments.has(candidate.id)) continue;

      // Check frequency band collision
      const band = bandForFrequency((candidate.frequencyRange[0] + candidate.frequencyRange[1]) / 2);
      if (usedBands.has(band) && role !== 'rhythm') {
        // Try to add if energy is high enough (layering)
        if (energy < 0.6) continue;
      }

      usedBands.add(band);
      usedInstruments.add(candidate.id);
      selectedCount++;

      const octave = candidate.octaveRange[0] +
        Math.floor(deterministicUnit(`${seed}:oct:${candidate.id}:${section}`) *
          (candidate.octaveRange[1] - candidate.octaveRange[0]));

      tracks.push({
        instrumentId: candidate.id,
        role: role as OrchestrationRole,
        octave,
        voiceCount: candidate.polyphony === 'poly' ? 3 : 1,
        frequencyBand: band,
        priority: candidate.priority,
      });
    }
  }

  return tracks;
}

function getFallbackInstruments(role: OrchestrationRole): InstrumentSpec[] {
  const fallbacks: Record<OrchestrationRole, string[]> = {
    rhythm: ['kick', 'snare', 'hihat'],
    bass: ['bass', 'sub_bass'],
    harmony: ['piano', 'pads'],
    melody: ['lead', 'pluck'],
    texture: ['ambient', 'pads'],
    fx: ['fx', 'riser'],
  };
  const ids = fallbacks[role] ?? ['piano'];
  return ids.map((id) => INSTRUMENT_SPECS[id]).filter((s): s is InstrumentSpec => s !== undefined);
}

// ---------------------------------------------------------------------------
// Full orchestration
// ---------------------------------------------------------------------------

export function buildOrchestrationBlueprint(
  genreDNA: GenreDNA,
  sections: Array<{ section: string; barStart: number; barLength: number; density: number; energy: number; activeRoles: string[] }>,
  seed: string
): OrchestrationBlueprint {
  const sectionPlans: SectionOrchestrationPlan[] = [];
  const frequencyAllocation = new Map<string, Array<{ instrument: string; band: string }>>();

  for (const sec of sections) {
    const tracks = selectInstrumentsForSection(
      genreDNA,
      sec.section,
      sec.density,
      sec.energy,
      sec.activeRoles,
      `${seed}:${sec.section}:${sec.barStart}`
    );

    sectionPlans.push({
      section: sec.section,
      tracks,
      density: sec.density,
      energy: sec.energy,
    });

    frequencyAllocation.set(`${sec.section}:${sec.barStart}`, tracks.map((t) => ({
      instrument: t.instrumentId,
      band: t.frequencyBand,
    })));
  }

  const allTracks = new Set(sectionPlans.flatMap((sp) => sp.tracks.map((t) => t.instrumentId)));

  return {
    sections: sectionPlans,
    genre: genreDNA.id,
    totalTracks: allTracks.size,
    frequencyAllocation,
  };
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

export function getInstrumentSpec(instrumentId: string): InstrumentSpec | undefined {
  return INSTRUMENT_SPECS[instrumentId];
}

export function resolveConflict(
  planA: TrackOrchestrationPlan,
  planB: TrackOrchestrationPlan,
  genre: string
): TrackOrchestrationPlan {
  // Keep the one with higher priority or genre boost
  const specA = INSTRUMENT_SPECS[planA.instrumentId];
  const specB = INSTRUMENT_SPECS[planB.instrumentId];
  const aBoost = specA?.genreBoost.includes(genre) ? 1 : 0;
  const bBoost = specB?.genreBoost.includes(genre) ? 1 : 0;

  if (aBoost !== bBoost) return aBoost > bBoost ? planA : planB;
  return planA.priority <= planB.priority ? planA : planB;
}
