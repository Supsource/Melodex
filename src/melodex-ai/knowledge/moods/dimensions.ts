import type { NormalizedAttribute } from '../primitives/ranges';

/**
 * Continuous musical attribute vector for moods.
 *
 * Prefer vector distance / similarity over string equality when comparing moods.
 * All dimensions use the `[0, 1]` contract of {@link NormalizedAttribute}.
 */
export interface MoodAttributeVector {
  /** Activation / drive: low = calm, high = energetic. */
  energy: NormalizedAttribute;
  /** Timbral / harmonic brightness: low = dark, high = bright. */
  brightness: NormalizedAttribute;
  /** Harmonic / narrative tension: low = resolved, high = unresolved. */
  tension: NormalizedAttribute;
  /** Textural density: low = sparse, high = dense. */
  density: NormalizedAttribute;
  /** Affective strength: low = mild, high = intense. */
  emotionalIntensity: NormalizedAttribute;
  /** Sense of forward motion / rhythmic propulsion. */
  movement: NormalizedAttribute;
}

/** Ordered list of mood dimension keys for iteration and embeddings. */
export const MOOD_ATTRIBUTE_KEYS = [
  'energy',
  'brightness',
  'tension',
  'density',
  'emotionalIntensity',
  'movement',
] as const satisfies readonly (keyof MoodAttributeVector)[];

export type MoodAttributeKey = (typeof MOOD_ATTRIBUTE_KEYS)[number];
