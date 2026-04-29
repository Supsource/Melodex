import { getInstrumentDefinition, isInstrumentId, type InstrumentId } from './instruments/instrumentRegistry';
import type { TrackRole } from '../common/types';

const IS_DEV =
  (typeof import.meta !== 'undefined' && (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV) ===
  true;

/**
 * Truthful AI key → engine id mappings only. No “closest family” or GM equivalence hacks.
 */
export const INSTRUMENT_REGISTRY = {
  dhol: 'percussion_dhol',
  dholak: 'percussion_dholak',
  tumbi: 'pluck_tumbi',
  algoza_flute: 'wind_algoza',
  harmonium: 'reed_harmonium',
  bouncy_bass: 'bass_punjabi'
} as const;

export type InstrumentRegistryKey = keyof typeof INSTRUMENT_REGISTRY;

export function normalizeInstrumentKey(instrument: string): string {
  return instrument.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/**
 * Last-resort engine id when the request is not in {@link INSTRUMENT_REGISTRY} and is not
 * a valid engine id. Always logs once per call.
 */
export function fallbackByRole(role: TrackRole | undefined): InstrumentId {
  const id: InstrumentId =
    role === 'rhythm' || role === 'drums'
      ? 'percussion_basic'
      : role === 'bass'
        ? 'bass_basic'
        : role === 'harmony' || role === 'texture' || role === 'fx'
          ? 'keys_basic'
          : 'lead_basic';

  console.warn('[InstrumentRegistry] Fallback used', { role, id });
  return id;
}

function assertDevResolvedId(id: InstrumentId | undefined | null, context: string): void {
  if (!IS_DEV) return;
  if (!id || !getInstrumentDefinition(id)) {
    throw new Error(`Instrument resolution failed — no engine id (${context})`);
  }
}

/**
 * User UI override: direct engine id only, no registry remap. Logged; invalid id →
 * {@link fallbackByRole}.
 */
export function resolveUserEngineOverride(
  overrideId: string,
  trackId: string,
  role: TrackRole | undefined
): { resolvedInstrumentId: InstrumentId; usedFallback: boolean } {
  const key = normalizeInstrumentKey(overrideId);
  if (!key) {
    console.warn('[InstrumentOverride] Invalid empty override; using role fallback', { trackId, overrideId });
    const id = fallbackByRole(role);
    return { resolvedInstrumentId: id, usedFallback: true };
  }
  if (isInstrumentId(key) && getInstrumentDefinition(key)) {
    console.info('[InstrumentOverride] Using user-selected instrument', { trackId, overrideId: key });
    assertDevResolvedId(key, 'user override');
    return { resolvedInstrumentId: key, usedFallback: false };
  }
  console.warn('[InstrumentOverride] Invalid engine id; using role fallback', { trackId, overrideId: key, role });
  const id = fallbackByRole(role);
  return { resolvedInstrumentId: id, usedFallback: true };
}

export type TrackInstrumentDebug = {
  requestedInstrumentId: string | undefined;
  resolvedInstrumentId: InstrumentId;
  role: TrackRole | undefined;
  usedFallback: boolean;
};

type ResolveCore = {
  resolvedInstrumentId: InstrumentId;
  usedFallback: boolean;
};

function resolveTrackInstrumentCore(
  instrument: string,
  role: TrackRole | undefined
): ResolveCore {
  const key = normalizeInstrumentKey(instrument);
  if (!key) {
    console.warn('[InstrumentRegistry] Missing instrument', { instrument, role });
    const id = fallbackByRole(role);
    return { resolvedInstrumentId: id, usedFallback: true };
  }

  const fromRegistry = INSTRUMENT_REGISTRY[key as InstrumentRegistryKey] as string | undefined;
  if (fromRegistry && isInstrumentId(fromRegistry) && getInstrumentDefinition(fromRegistry)) {
    console.info('[InstrumentRegistry] Resolved', { requested: instrument, resolved: fromRegistry });
    return { resolvedInstrumentId: fromRegistry, usedFallback: false };
  }

  if (isInstrumentId(key) && getInstrumentDefinition(key)) {
    console.info('[InstrumentRegistry] Resolved', { requested: instrument, resolved: key });
    return { resolvedInstrumentId: key, usedFallback: false };
  }

  console.warn('[InstrumentRegistry] Missing instrument', { instrument: key, role });
  const id = fallbackByRole(role);
  return { resolvedInstrumentId: id, usedFallback: true };
}

/**
 * Single source of truth for non-override playback resolution.
 * Registry → pass-through valid engine id → log + role fallback. No closest match.
 */
export function resolveTrackInstrumentIdForPlayback(
  instrument: string | undefined,
  role?: TrackRole
): InstrumentId {
  const s = instrument === undefined ? '' : String(instrument);
  const { resolvedInstrumentId } = resolveTrackInstrumentCore(s, role);
  assertDevResolvedId(resolvedInstrumentId, 'resolveTrackInstrumentIdForPlayback');
  return resolvedInstrumentId;
}

/**
 * Meta for audio graph (non-empty `instrument` string). Empty string uses missing-instrument
 * path; callers that want type defaults should not pass empty.
 */
export function getTrackInstrumentResolutionForPlayback(
  instrument: string,
  role: TrackRole | undefined
): { resolvedInstrumentId: InstrumentId; usedFallback: boolean } {
  return resolveTrackInstrumentCore(instrument, role);
}

export function buildTrackInstrumentDebug(
  requestedInstrumentId: string | undefined,
  resolvedInstrumentId: InstrumentId,
  role: TrackRole | undefined,
  usedFallback: boolean
): TrackInstrumentDebug {
  return { requestedInstrumentId, resolvedInstrumentId, role, usedFallback };
}
