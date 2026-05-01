import type { ArrangementSection, CoreStyle, MusicStyle, TrackType } from '../common/types';
import { applyDensityLimits, pickOne, pickRandom, LAYER_LIMITS } from './instrumentDensity';
import { coreStyleFor } from './generationVariation';
import { createInstrumentPlan, detectInstrumentsFromPrompt, type PlannedInstrument } from './instrumentPlanner';

type GeneratorStyle = MusicStyle;
type GeneratorMood = 'chill' | 'focused' | 'emotional' | 'energetic';

// ---------------------------------------------------------------------------
// Section-level total instrument caps (upperbound safety net)
// ---------------------------------------------------------------------------

export const sectionInstrumentLimits = {
  intro:  6,
  verse:  8,
  chorus: 10,
  bridge: 6,
  outro:  6,
  build:  8,
  break:  4
} as const satisfies Record<ArrangementSection, number>;

// ---------------------------------------------------------------------------
// Style / section harmony pools (max 2 selected per section)
// ---------------------------------------------------------------------------

const HARMONY_POOLS: Record<CoreStyle, Record<ArrangementSection, TrackType[]>> = {
  lofi: {
    intro:  ['piano', 'pads'],
    verse:  ['piano', 'pads'],
    chorus: ['piano', 'strings'],
    bridge: ['pads', 'ambient'],
    outro:  ['piano', 'pads'],
    build:  ['pads', 'bass'],
    break:  ['ambient', 'pads']
  },
  hiphop: {
    intro:  ['piano', 'pads'],
    verse:  ['piano', 'guitar'],
    chorus: ['piano', 'pads'],
    bridge: ['pads', 'guitar'],
    outro:  ['piano', 'pads'],
    build:  ['piano', 'bass'],
    break:  ['ambient', 'pads']
  },
  cinematic: {
    intro:  ['piano', 'strings'],
    verse:  ['piano', 'strings'],
    chorus: ['strings', 'pads'],
    bridge: ['ambient', 'strings'],
    outro:  ['piano', 'strings'],
    build:  ['strings', 'bass'],
    break:  ['ambient', 'strings']
  }
};

// ---------------------------------------------------------------------------
// Melody pools (exactly 1 selected per section, or none)
// ---------------------------------------------------------------------------

const MELODY_POOLS: Record<CoreStyle, Partial<Record<ArrangementSection, TrackType[]>>> = {
  lofi: {
    verse:  [],           // lo-fi verse rarely has a lead
    chorus: ['lead'],
    bridge: []
  },
  hiphop: {
    verse:  ['lead'],
    chorus: ['lead'],
    bridge: []
  },
  cinematic: {
    verse:  ['strings'],
    chorus: ['lead', 'strings'],
    bridge: ['strings']
  }
};

// ---------------------------------------------------------------------------
// Rhythm rules
// ---------------------------------------------------------------------------

function chooseRhythm(
  section: ArrangementSection,
  style: GeneratorStyle,
  mood: GeneratorMood,
  seed: string
): TrackType[] {
  // Bollywood and world styles always include percussion as a core element
  const isRhythmicStyle = style === 'bollywood' || style === 'world';
  
  // For intro/outro in rhythmic styles, include sparse percussion
  if (section === 'intro' || section === 'outro') {
    if (isRhythmicStyle) {
      return ['percussion'];
    }
    return [];
  }

  if (section === 'bridge') {
    // Bridges are sparse — no drums in cinematic emotional contexts
    if (style === 'cinematic' && mood === 'emotional') {
      return isRhythmicStyle ? ['percussion'] : [];
    }
    // Bollywood/world always have percussion in bridge for rhythmic continuity
    if (isRhythmicStyle) {
      return ['percussion'];
    }
    return [];
  }

  const rhythm: TrackType[] = ['drums'];

  // Bollywood/World styles always include percussion
  // Other styles add optional percussion in chorus / energetic moods
  if (isRhythmicStyle || (section === 'chorus' && (mood === 'energetic' || (hashSeed(`${seed}:perc`) % 100) > 60))) {
    rhythm.push('percussion');
  }

  return rhythm;
}

// ---------------------------------------------------------------------------
// Seed helpers (local — mirrors instrumentDensity.ts without import cycle)
// ---------------------------------------------------------------------------

function hashSeed(seed: string): number {
  let hash = 2166136261;

  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Generate a density-controlled instrument list for a single arrangement section.
 *
 * Guarantees:
 *   • Max 2 harmony instruments (piano/pads/strings/guitar/ambient)
 *   • Max 1 melody instrument (lead/strings/synth)
 *   • Drums in verse+ (intro is harmony-only for non-percussion-forward styles)
 *   • Bass from verse onward — intro is a single harmonic bed (pad or piano), no bass
 *   • Redundant harmonic combos (pads+ambient+strings etc.) blocked
 *   • Total count capped by `sectionInstrumentLimits[section]`
 */
export function generateSectionInstrumentation(
  section: ArrangementSection,
  style: GeneratorStyle,
  mood: GeneratorMood,
  seed = `${style}:${mood}:${section}`
): TrackType[] {
  const core = coreStyleFor(style);
  const { maxHarmonyLayers } = LAYER_LIMITS;
  const totalLimit = sectionInstrumentLimits[section];

  // --- 1. Rhythm ----------------------------------------------------------
  const rhythmTracks = chooseRhythm(section, style, mood, seed);

  // --- 2. Harmony (capped at maxHarmonyLayers) ----------------------------
  const harmonyPool = HARMONY_POOLS[core][section];
  /** Intro: one chordal color only — clear “entry” later when bass + kit land. */
  const selectedHarmony =
    section === 'intro'
      ? (() => {
          const one = pickOne(harmonyPool, `${seed}:harmony`);
          return one !== undefined ? [one] : [];
        })()
      : pickRandom(harmonyPool, maxHarmonyLayers, `${seed}:harmony`);

  // --- 3. Melody (exactly 0 or 1) ----------------------------------------
  const melodyPool = MELODY_POOLS[core][section] ?? [];
  const melodyInstrument = melodyPool.length > 0
    ? pickOne(melodyPool, `${seed}:melody`)
    : undefined;

  // --- 4. Optional FX / texture (never stacked) ---------------------------
  let fxInstrument: TrackType | undefined;

  if (section === 'outro') {
    // Ambient texture in quieter sections
    if (style === 'cinematic' || mood === 'emotional') {
      fxInstrument = 'ambient';
    }
  } else if (section === 'bridge') {
    if (style === 'cinematic' || mood === 'emotional') {
      fxInstrument = 'ambient';
    }
  } else if ((hashSeed(`${seed}:fx`) % 100) > 55) {
    fxInstrument = 'fx';
  }

  // --- 5. Assemble proposed list (priority order) -------------------------
  const proposed: TrackType[] = [...rhythmTracks];
  if (section !== 'intro') {
    proposed.push('bass');
  }
  proposed.push(...selectedHarmony);

  if (melodyInstrument) {
    proposed.push(melodyInstrument);
  }

  if (fxInstrument && !proposed.includes(fxInstrument)) {
    proposed.push(fxInstrument);
  }

  // --- 6. Apply density limits (harmony cap, melody cap, redundancy prune) -
  const active = applyDensityLimits(proposed, seed);

  // --- 7. Final total cap -------------------------------------------------
  const result = active.slice(0, totalLimit);

  console.log(`[SectionInstrumentation] Section="${section}" style=${style} mood=${mood}`, {
    harmonyPool,
    selectedHarmony,
    melodyPool,
    melodyInstrument,
    'Active instruments': result
  });

  return result;
}

/**
 * Generate section instrumentation using the dynamic instrument planner.
 * This provides genre-aware, varied instrument selection instead of static pools.
 */
export function generateDynamicSectionInstrumentation(
  section: ArrangementSection,
  style: GeneratorStyle,
  prompt: string = '',
  seed: string = `${style}:${section}`
): TrackType[] {
  const plan = createInstrumentPlan(style, prompt, [section], new Set(), seed);
  const trackTypes = plan.plannedInstruments.map((p) => p.trackType);
  const uniqueTrackTypes = [...new Set(trackTypes)];
  const limited = uniqueTrackTypes.slice(0, sectionInstrumentLimits[section]);
  const densityFiltered = applyDensityLimits(limited, seed);

  console.log(`[SectionInstrumentation-Dynamic] Section="${section}" style=${style}`, {
    planned: uniqueTrackTypes,
    afterDensityFilter: densityFiltered
  });

  return densityFiltered;
}
