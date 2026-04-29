import type { ArrangementSection } from '../common/types';

/**
 * Central Punjabi groove — applied consistently (swing, accents), not per-hit randomness.
 */
export const PUNJABI_GROOVE = {
  swing: 0.12,
  /** Per-beat (quarter) accent multipliers in a 4/4 bar */
  accentPattern: [1, 0.6, 0.8, 0.6] as const
} as const;

export type PunjabiEnergyTier = 'intro' | 'verse' | 'chorus' | 'drop';

/**
 * One shared backbone per bar for every Punjabi instrument — same steps, swing, and accent grid.
 * No per-instrument independent timing.
 */
export interface PunjabiGrooveContext {
  /** Backbone steps in 0..4 (beats within bar) — dhol, bass, tumbi, and melody derive from this */
  baseSteps: readonly number[];
  swing: number;
  accentPattern: readonly [number, number, number, number];
  /** 0..~1, section + position */
  sectionEnergy: number;
  /** How many rhythmic slots to prefer (affects note count) */
  noteDensity: number;
  /** Global velocity scale for the section tier */
  velocityScale: number;
  /** 0..1: how "full" the band is (intro sparse → drop max) */
  participation: number;
  bar: number;
  section: ArrangementSection;
  tier: PunjabiEnergyTier;
}

/**
 * Section density / participation: intro ~40%, verse ~70%, chorus 100% (melody/bass/tumbi note counts).
 * build = pre-drop tension (rhythm still full in generators that don’t strip).
 */
const SECTION_ENERGY: Record<
  ArrangementSection,
  { tier: PunjabiEnergyTier; density: number; velocityScale: number; participation: number }
> = {
  intro: { tier: 'intro', density: 0.4, velocityScale: 0.72, participation: 0.4 },
  break: { tier: 'verse', density: 0.35, velocityScale: 0.66, participation: 0.36 },
  verse: { tier: 'verse', density: 0.7, velocityScale: 0.9, participation: 0.7 },
  build: { tier: 'drop', density: 0.98, velocityScale: 1.06, participation: 1 },
  chorus: { tier: 'chorus', density: 1, velocityScale: 1, participation: 1 },
  bridge: { tier: 'verse', density: 0.58, velocityScale: 0.84, participation: 0.65 },
  outro: { tier: 'intro', density: 0.42, velocityScale: 0.68, participation: 0.45 }
};

/** Selective off-grid pull/push after swing — melody/tumbi push, bass can anticipate. */
export type PunjabiExpressiveRole = 'melody' | 'tumbi' | 'bass' | 'neutral';

export function grooveOffset(stepIndex: number, role: PunjabiExpressiveRole): number {
  if (role === 'melody' || role === 'tumbi') {
    return stepIndex % 2 === 1 ? 0.03 : 0;
  }
  if (role === 'bass') {
    return stepIndex % 3 === 1 ? -0.02 : 0;
  }
  return 0;
}

/** One memorable motif shared by tumbi, melody, and bass (intervals in semitones from chord root). */
export interface PunjabiHookSlot {
  /** Order index in the motif (0..n-1) — maps to groove slots cyclically */
  step: number;
  /** Semitones above current chord root (pentatonic / folk outline) */
  interval: number;
}

export interface PunjabiHook {
  slots: PunjabiHookSlot[];
}

function punjabiHookIdentityHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Central 4–6 note identity for a Punjabi generation (deterministic from `identitySeed`).
 * `scale` selects pentatonic major vs minor flavor; `ctx` reserved for future bar-aware bias.
 */
export function generatePunjabiHook(
  key: { tonic: string; isMinor: boolean },
  scale: 'pentatonic' | 'folk',
  _ctx: PunjabiGrooveContext | null,
  identitySeed: string
): PunjabiHook {
  const pentMinor = [0, 3, 5, 7, 10] as const;
  const pentMajor = [0, 2, 4, 7, 9] as const;
  const folkMinor = [0, 2, 5, 7, 10, 12] as const;
  const pent = scale === 'folk' && key.isMinor ? folkMinor : key.isMinor ? pentMinor : pentMajor;
  const h = punjabiHookIdentityHash(identitySeed);
  const n = 4 + (h % 3);
  const slots: PunjabiHookSlot[] = [];
  for (let i = 0; i < n; i += 1) {
    const pick = (i * 7 + (h >>> ((i * 3) % 24))) % pent.length;
    const interval = pent[pick] ?? 0;
    slots.push({ step: i, interval });
  }
  return { slots };
}

/** Bars 6–7 of each 8-bar cycle: thin arrangement — strip tumbi on even bar, melody on odd. */
export function punjabiContrastMelodicLayer(songBarIndex: number): 'tumbi' | 'melody' | null {
  const m = ((songBarIndex % 8) + 8) % 8;
  if (m !== 6 && m !== 7) {
    return null;
  }
  return songBarIndex % 2 === 0 ? 'tumbi' : 'melody';
}

/** Chorus / drop: extra lift for hook-carrying layers (melodic impact). */
export function punjabiHookCarrierChorusContext(ctx: PunjabiGrooveContext): PunjabiGrooveContext {
  if (ctx.section !== 'chorus') {
    return ctx;
  }
  return {
    ...ctx,
    velocityScale: Math.min(1.38, ctx.velocityScale * 1.2),
    participation: Math.min(1, ctx.participation * 1.04),
    noteDensity: Math.min(1, ctx.noteDensity * 1.06),
    sectionEnergy: Math.min(1.18, ctx.sectionEnergy * 1.06)
  };
}

/** Pre-drop: strip melodic layers (build section) — near-silent for tumbi/melody. */
export function punjabiMelodicPreDropContext(ctx: PunjabiGrooveContext): PunjabiGrooveContext {
  if (ctx.section !== 'build') {
    return ctx;
  }
  return {
    ...ctx,
    participation: 0.05,
    noteDensity: 0.12,
    velocityScale: ctx.velocityScale * 0.55,
    sectionEnergy: ctx.sectionEnergy * 0.5
  };
}

/** Chorus / impact: reintroduce full band with +velocity and density. */
export function punjabiChorusDropImpactContext(ctx: PunjabiGrooveContext): PunjabiGrooveContext {
  if (ctx.section !== 'chorus') {
    return ctx;
  }
  return {
    ...ctx,
    velocityScale: Math.min(1.25, ctx.velocityScale * 1.12),
    participation: Math.min(1, ctx.participation * 1.06),
    noteDensity: Math.min(1, ctx.noteDensity * 1.1),
    sectionEnergy: Math.min(1.15, ctx.sectionEnergy * 1.08)
  };
}

/** Same spring as midiGenerator.swingTime so timing stays in sync across modules. */
export function punjabiSwungStep(step: number, swing: number): number {
  const fractional = step % 1;
  if (
    Math.abs(fractional - 0.5) < 0.001 ||
    Math.abs(fractional - 0.25) < 0.001 ||
    Math.abs(fractional - 0.75) < 0.001
  ) {
    return step + swing * 0.12;
  }
  return step;
}

/**
 * Cohesive loud/soft: strong beats across all layers (dhol, bass, tumbi, melody, pads).
 * Deterministic — not random.
 */
export function punjabiAccentedVelocity(base: number, step: number, ctx: PunjabiGrooveContext): number {
  const q = Math.min(3, Math.max(0, Math.floor(((step % 4) + 4) % 4)));
  const a = ctx.accentPattern[q] ?? 1;
  return base * a * ctx.velocityScale * (0.85 + 0.2 * Math.min(1, ctx.sectionEnergy));
}

/**
 * Dholak ghosts/offbeats derived only from shared `baseSteps` (same backbone as dhol).
 */
export function punjabiDholakLayerFromContext(ctx: PunjabiGrooveContext): { step: number; ghost: boolean }[] {
  return punjabiDholakLayerFromBase(ctx.baseSteps, ctx.section, ctx.bar);
}

function punjabiDholakLayerFromBase(
  baseSteps: readonly number[],
  section: ArrangementSection,
  bar: number
): { step: number; ghost: boolean }[] {
  const out: { step: number; ghost: boolean }[] = [];
  for (const s of baseSteps) {
    out.push({ step: s, ghost: false });
    const off = s + 0.37;
    if (off < 3.9) {
      out.push({ step: off, ghost: true });
    }
  }
  if (section === 'verse' || section === 'chorus' || section === 'build') {
    out.push({ step: 1.25, ghost: true });
    if (bar % 2 === 0) {
      out.push({ step: 2.75, ghost: true });
    }
  }
  return out.sort((a, b) => a.step - b.step);
}

/** 8-beat (one bar) dhol “kick” positions in 0-based beat coordinates 0..4 */
const DHOL_CORE = [0, 0.75, 1.5, 2.25] as const;

const DHOL_CHORUS_VARIANT: number[] = [0, 0.75, 1.5, 2.25, 3];

const DHOL_INTRO: number[] = [0, 1.5];

/**
 * Dhol: strong accents on 1, 1.75, 2.5, 3.25 (→ 0, 0.75, 1.5, 2.25) with section energy.
 */
export function punjabiDholHitSteps(
  section: ArrangementSection,
  bar: number
): number[] {
  if (section === 'intro' || section === 'break') {
    return bar % 2 === 0 ? DHOL_INTRO : [0, 1.25];
  }
  if (section === 'verse') {
    return bar % 2 === 0 ? [...DHOL_CORE] : [0, 0.75, 1.5, 2.5];
  }
  if (section === 'chorus' || section === 'build') {
    return bar % 2 === 0 ? DHOL_CHORUS_VARIANT : [...DHOL_CORE, 3.25];
  }
  if (section === 'bridge' || section === 'outro') {
    return bar % 2 === 0 ? [...DHOL_CORE] : DHOL_CHORUS_VARIANT;
  }
  return [...DHOL_CORE];
}

/**
 * Bar-level groove: one shared backbone, swing/accent, energy tier (intro < verse < chorus ≤ drop).
 * Call once per bar and pass into every Punjabi instrument.
 */
export function buildPunjabiGrooveContext(
  section: ArrangementSection,
  bar: number,
  barLength: number
): PunjabiGrooveContext {
  const prof = SECTION_ENERGY[section] ?? { tier: 'verse' as const, density: 0.6, velocityScale: 0.86, participation: 0.75 };
  const pos = barLength > 0 ? bar / barLength : 0;
  const ramp = 0.88 + pos * 0.2;
  const baseSteps = punjabiDholHitSteps(section, bar);
  return {
    baseSteps,
    swing: PUNJABI_GROOVE.swing,
    accentPattern: PUNJABI_GROOVE.accentPattern,
    sectionEnergy: Math.min(1.12, Math.max(0.22, prof.density * ramp * prof.velocityScale)),
    noteDensity: Math.min(1, prof.density * (0.92 + 0.12 * (1 - pos * 0.3))),
    velocityScale: prof.velocityScale * (0.94 + 0.1 * (1 - pos * 0.2)),
    participation: Math.min(1, prof.participation * (0.92 + 0.16 * pos)),
    bar,
    section,
    tier: prof.tier
  };
}

/**
 * Dholak: supporting off-beats + ghost layer — derived from shared `baseSteps` only.
 */
export function punjabiDholakLayer(
  section: ArrangementSection,
  bar: number
): { step: number; ghost: boolean }[] {
  return punjabiDholakLayerFromBase(punjabiDholHitSteps(section, bar), section, bar);
}

/** Bass / melodic timing lock — same downbeat grid as dhol, simplified in intros */
export function punjabiBassLockSteps(
  section: ArrangementSection,
  bar: number
): number[] {
  if (section === 'intro' || section === 'break') {
    return [0, 2];
  }
  const c = punjabiDholHitSteps(section, bar);
  return c.filter((_, i) => i % 2 === 0);
}

/**
 * Scales 0..1: intro light → drop/chorus full. Not a static table — driven by section + bar.
 */
export function punjabiSectionEnergyScalar(section: ArrangementSection, bar: number, barLength: number): number {
  const pos = barLength > 0 ? bar / barLength : 0;
  let base: number;
  switch (section) {
    case 'intro':
      base = 0.38 + pos * 0.12;
      break;
    case 'verse':
      base = 0.72 + pos * 0.1;
      break;
    case 'build':
      base = 0.86 + pos * 0.08;
      break;
    case 'chorus':
      base = 0.95 + pos * 0.05;
      break;
    case 'bridge':
      base = 0.68;
      break;
    case 'break':
      base = 0.32;
      break;
    case 'outro':
      base = 0.45 - pos * 0.1;
      break;
    default:
      base = 0.7;
  }
  return Math.min(1.1, Math.max(0.25, base));
}

/**
 * Map fractional beat 0..4 to quarter-beat index 0-3 for accent pattern.
 */
export function punjabiAccentMultiplier(beatInBar: number): number {
  const q = Math.min(3, Math.max(0, Math.floor(beatInBar) % 4));
  return PUNJABI_GROOVE.accentPattern[q] ?? 1;
}

/**
 * Slight offbeat push: swing-based delay in beat units (deterministic from step).
 */
export function punjabiOffbeatTimePush(step: number, seedIdx: number): number {
  const inBar = ((step % 4) + 4) % 4;
  const isOff = Math.abs(inBar * 2 - Math.round(inBar * 2) * 0.5) > 0.01;
  const isSixteenth = step % 0.25 > 0.01 && step % 0.25 < 0.24;
  if (isOff || isSixteenth) {
    return PUNJABI_GROOVE.swing * 0.02 * (1 + (seedIdx % 3) * 0.08);
  }
  return 0;
}

export function isPunjabiDholTrackName(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('dhol') && !n.includes('dholak');
}

export function isPunjabiDholakTrackName(name: string, instrumentId?: string): boolean {
  const n = name.toLowerCase();
  const i = (instrumentId ?? '').toLowerCase();
  return n.includes('dholak') || i.includes('dholak') || i === 'percussion_dholak';
}
