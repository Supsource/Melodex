/**
 * Branded entity identifiers for the Music Knowledge Layer.
 *
 * Canonical IDs are immutable opaque strings. They MUST NOT be derived from
 * display names at runtime. Prefer dotted hierarchical forms:
 *
 * - `instrument.piano.grand`
 * - `genre.lofi`
 * - `technique.guitar.palm_mute`
 * - `technique.articulation.staccato`
 * - `role.harmony` (see {@link MusicalRole})
 * - `mood.tense`
 * - `chord.maj7`
 * - `scale.dorian`
 * - `interval.P5`
 * - `key.C_major`
 * - `time_signature.4_4`
 *
 * Branding prevents accidental mixing of IDs across entity kinds while
 * remaining plain strings at runtime.
 */

declare const __brand: unique symbol;

type Brand<T, B extends string> = T & { readonly [__brand]: B };

/** Stable instrument identity, e.g. `instrument.piano.grand`. */
export type InstrumentId = Brand<string, 'InstrumentId'>;

/**
 * Stable playing-technique identity, e.g. `technique.guitar.palm_mute`,
 * `technique.articulation.staccato`.
 *
 * Articulations are techniques with category `articulation`—there is no
 * separate ArticulationId type.
 */
export type TechniqueId = Brand<string, 'TechniqueId'>;

/** Stable genre identity, e.g. `genre.lofi`. */
export type GenreId = Brand<string, 'GenreId'>;

/** Stable mood identity, e.g. `mood.tense`. */
export type MoodId = Brand<string, 'MoodId'>;

/** Stable chord-type identity, e.g. `chord.maj7`. */
export type ChordId = Brand<string, 'ChordId'>;

/** Stable scale identity, e.g. `scale.dorian`. */
export type ScaleId = Brand<string, 'ScaleId'>;

/** Stable interval identity, e.g. `interval.P5`. */
export type IntervalId = Brand<string, 'IntervalId'>;

/** Stable key identity, e.g. `key.C_major`. */
export type KeyId = Brand<string, 'KeyId'>;

/** Stable time-signature identity, e.g. `time_signature.4_4`. */
export type TimeSignatureId = Brand<string, 'TimeSignatureId'>;

/**
 * Cast helpers for catalog authors. Values should already be canonical IDs;
 * these helpers do not transform display names into IDs.
 */
export function asInstrumentId(value: string): InstrumentId {
  return value as InstrumentId;
}

export function asTechniqueId(value: string): TechniqueId {
  return value as TechniqueId;
}

export function asGenreId(value: string): GenreId {
  return value as GenreId;
}

export function asMoodId(value: string): MoodId {
  return value as MoodId;
}

export function asChordId(value: string): ChordId {
  return value as ChordId;
}

export function asScaleId(value: string): ScaleId {
  return value as ScaleId;
}

export function asIntervalId(value: string): IntervalId {
  return value as IntervalId;
}

export function asKeyId(value: string): KeyId {
  return value as KeyId;
}

export function asTimeSignatureId(value: string): TimeSignatureId {
  return value as TimeSignatureId;
}
