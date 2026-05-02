/**
 * instrumentDensity.ts
 *
 * Controls how many harmonic/melody instruments can play simultaneously.
 * Prevents frequency buildup ("train-honk") by capping layers per category
 * and blocking redundant instrument combinations.
 */

import type { TrackType } from '../common/types';

// ---------------------------------------------------------------------------
// Category definitions
// ---------------------------------------------------------------------------

export const INSTRUMENT_CATEGORIES = {
  /** Chordal / pad instruments — limited to maxHarmonyLayers */
  HARMONY: ['piano', 'pads', 'strings', 'guitar', 'ambient'] as TrackType[],

  /** Single-voice melodic instruments — limited to maxMelodyLayers */
  MELODY: ['lead', 'strings', 'synth'] as TrackType[],

  /** Rhythmic foundation — no stacking limit (drums + optional perc) */
  RHYTHM: ['drums', 'percussion'] as TrackType[],

  /** Low-frequency foundation */
  BASS: ['bass'] as TrackType[],

  /** Atonal/textural colouring — limited to 1 at a time */
  FX: ['fx', 'ambient'] as TrackType[]
} as const;

// ---------------------------------------------------------------------------
// Layer limits
// ---------------------------------------------------------------------------

export const LAYER_LIMITS = {
  maxHarmonyLayers: 2,
  maxMelodyLayers: 1,
  maxFxLayers: 1
} as const;

// ---------------------------------------------------------------------------
// Redundant combination blacklist
// ---------------------------------------------------------------------------

/**
 * Sets of instruments that should never ALL be active simultaneously.
 * If a proposed set contains any of these subsets, the last instrument
 * in the blacklisted subset is dropped.
 */
const REDUNDANT_COMBOS: TrackType[][] = [
  ['pads', 'ambient', 'strings'],
  ['guitar', 'piano', 'pads'],
  ['strings', 'pads', 'ambient']
];

// ---------------------------------------------------------------------------
// Deterministic seed-based helpers
// ---------------------------------------------------------------------------

function hashSeed(seed: string): number {
  let hash = 2166136261;

  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

/**
 * Pick `count` items from `pool` using a deterministic seed.
 * Returns at most `Math.min(count, pool.length)` items.
 */
export function pickRandom<T>(pool: T[], count: number, seed: string): T[] {
  if (pool.length === 0 || count <= 0) {
    return [];
  }

  const shuffled = [...pool];
  const n = Math.min(count, shuffled.length);

  // Fisher-Yates with deterministic seed
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const h = hashSeed(`${seed}:${index}`);
    const swapIndex = h % (index + 1);
    const temp = shuffled[index];
    shuffled[index] = shuffled[swapIndex] as T;
    shuffled[swapIndex] = temp as T;
  }

  return shuffled.slice(0, n);
}

/**
 * Pick exactly one item from `pool` using a deterministic seed.
 */
export function pickOne<T>(pool: T[], seed: string): T | undefined {
  if (pool.length === 0) {
    return undefined;
  }

  return pool[hashSeed(seed) % pool.length];
}

// ---------------------------------------------------------------------------
// Category helpers
// ---------------------------------------------------------------------------

export function isHarmonyInstrument(trackType: TrackType): boolean {
  return INSTRUMENT_CATEGORIES.HARMONY.includes(trackType as never);
}

export function isMelodyInstrument(trackType: TrackType): boolean {
  return INSTRUMENT_CATEGORIES.MELODY.includes(trackType as never);
}

export function isFxInstrument(trackType: TrackType): boolean {
  return INSTRUMENT_CATEGORIES.FX.includes(trackType as never);
}

// ---------------------------------------------------------------------------
// Core density filter
// ---------------------------------------------------------------------------

/**
 * Applies layer limits and redundancy guards to a proposed instrument list.
 *
 * Rules applied in order:
 *   1. Rhythm instruments pass through uncapped (drums + optional perc).
 *   2. Bass always passes through.
 *   3. Harmony instruments are capped to `maxHarmonyLayers`.
 *   4. Melody instruments are capped to `maxMelodyLayers`.
 *   5. FX/texture instruments are capped to `maxFxLayers`.
 *   6. Redundant combinations are pruned last.
 *
 * @param proposed - Ordered list of instruments to consider (priority order).
 * @param seed     - Deterministic seed for tie-breaking within categories.
 * @returns        - Filtered, density-capped instrument list.
 */
export function applyDensityLimits(proposed: TrackType[], seed: string): TrackType[] {
  const { maxHarmonyLayers, maxMelodyLayers, maxFxLayers } = LAYER_LIMITS;

  let harmonyCount = 0;
  let melodyCount = 0;
  let fxCount = 0;

  const result: TrackType[] = [];

  for (const instrument of proposed) {
    const isRhythm = INSTRUMENT_CATEGORIES.RHYTHM.includes(instrument as never);
    const isBass = INSTRUMENT_CATEGORIES.BASS.includes(instrument as never);
    const isHarmony = isHarmonyInstrument(instrument);
    const isMelody = isMelodyInstrument(instrument);
    const isFx = isFxInstrument(instrument) && !isHarmony; // ambient can be harmony OR fx

    if (isRhythm || isBass) {
      if (!result.includes(instrument)) {
        result.push(instrument);
      }
      continue;
    }

    if (isHarmony) {
      if (harmonyCount < maxHarmonyLayers && !result.includes(instrument)) {
        result.push(instrument);
        harmonyCount += 1;
      }
      continue;
    }

    if (isMelody) {
      if (melodyCount < maxMelodyLayers && !result.includes(instrument)) {
        result.push(instrument);
        melodyCount += 1;
      }
      continue;
    }

    if (isFx) {
      if (fxCount < maxFxLayers && !result.includes(instrument)) {
        result.push(instrument);
        fxCount += 1;
      }
      continue;
    }

    // Uncategorised instruments (e.g. 'other', 'vocals') pass through
    if (!result.includes(instrument)) {
      result.push(instrument);
    }
  }

  return pruneRedundantCombos(result, seed);
}

// ---------------------------------------------------------------------------
// Redundancy pruning
// ---------------------------------------------------------------------------

/**
 * Remove instruments that form blacklisted harmonic combinations.
 * When a banned combo is detected the last instrument in that combo
 * (lowest priority) is dropped.
 */
function pruneRedundantCombos(instruments: TrackType[], _seed: string): TrackType[] {
  const active = [...instruments];

  for (const combo of REDUNDANT_COMBOS) {
    const presentIndices = combo
      .map((inst) => active.indexOf(inst))
      .filter((index) => index !== -1);

    if (presentIndices.length === combo.length) {
      // All members of the redundant combo are present — drop the last one
      const dropIndex = Math.max(...presentIndices);
      active.splice(dropIndex, 1);
    }
  }

  return active;
}

// ---------------------------------------------------------------------------
// Section-aware instrument selection
// ---------------------------------------------------------------------------

export type ArrangementSection = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro';

/**
 * Recommended instrumentation palette per section.
 * Each harmony slot selects from a curated pool rather than the full list.
 */
const SECTION_HARMONY_POOLS: Record<ArrangementSection, TrackType[]> = {
  intro: ['piano', 'pads'],
  verse: ['piano', 'guitar'],
  chorus: ['strings', 'pads'],
  bridge: ['ambient', 'pads'],
  outro: ['piano', 'strings']
};

const SECTION_MELODY_POOLS: Record<ArrangementSection, TrackType[]> = {
  intro: [],
  verse: ['lead'],
  chorus: ['lead', 'strings'],
  bridge: ['strings'],
  outro: []
};

/**
 * Build a density-controlled instrument list for a section.
 *
 * This is the primary public API consumed by `sectionInstrumentation.ts`.
 * It:
 *   1. Selects rhythm/bass as required by the section.
 *   2. Picks up to `maxHarmonyLayers` from the section harmony pool.
 *   3. Picks up to `maxMelodyLayers` from the section melody pool.
 *   4. Applies `applyDensityLimits` as the final safety pass.
 *
 * @param section      - Which arrangement section is being built.
 * @param seed         - Deterministic seed for instrument selection.
 * @param includeRhythm - Whether to include drums/rhythm in this section.
 * @param extraInstruments - Additional instruments to merge (mood bias etc).
 */
export function buildDensityControlledInstrumentation(
  section: ArrangementSection,
  seed: string,
  includeRhythm: boolean,
  extraInstruments: TrackType[] = []
): TrackType[] {
  const { maxHarmonyLayers, maxMelodyLayers } = LAYER_LIMITS;

  const harmonyPool = SECTION_HARMONY_POOLS[section];
  const melodyPool = SECTION_MELODY_POOLS[section];

  const selectedHarmony = pickRandom(harmonyPool, maxHarmonyLayers, `${seed}:harmony`);
  const melodyInstrument = pickOne(melodyPool, `${seed}:melody`);

  const proposed: TrackType[] = [];

  // Rhythm first (highest priority)
  if (includeRhythm) {
    proposed.push('drums');
  }

  if (section !== 'intro') {
    proposed.push('bass');
  }
  proposed.push(...selectedHarmony);

  if (melodyInstrument) {
    proposed.push(melodyInstrument);
  }

  // Merge extra instruments but let the density filter trim them
  for (const extra of extraInstruments) {
    if (!proposed.includes(extra)) {
      proposed.push(extra);
    }
  }

  const active = applyDensityLimits(proposed, seed);

  console.log(`[InstrumentDensity] Section="${section}" Active instruments:`, active);

  return active;
}
