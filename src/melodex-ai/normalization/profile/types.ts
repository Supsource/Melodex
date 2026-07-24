/**
 * Built-in normalization profiles.
 *
 * Profiles select which rules run and which documented defaults apply.
 * They must never invent notes, chords, or other musical content.
 *
 * Dataset-specific profiles use the {@link CUSTOM_PROFILE_PREFIX} namespace.
 */
export enum NormalizationProfileId {
  /** Deterministic, aggressive defaults for training corpora. */
  Training = 'training',
  /** Minimal, stable shaping for model input at serve time. */
  Inference = 'inference',
  /** Preserve author intent; light canonicalization for AI editors. */
  Editing = 'editing',
}

export const CUSTOM_PROFILE_PREFIX = 'dataset.' as const;

export type NormalizationProfileIdValue =
  | NormalizationProfileId
  | `${typeof CUSTOM_PROFILE_PREFIX}${string}`;

/**
 * Profile descriptor (no runtime behavior).
 * Documents which rule ids a profile is expected to enable.
 */
export interface NormalizationProfile {
  id: NormalizationProfileIdValue;
  description: string;
  /** Core / custom rule ids enabled under this profile. */
  ruleIds: readonly string[];
  /**
   * Documented defaults this profile may apply (metadata only).
   * Rules must refuse to invent notes, harmony, or clips.
   */
  allowedDefaults?: readonly NormalizationDefaultKind[];
}

/**
 * Categories of documented defaults a profile may fill.
 * Explicitly excludes musical content invention.
 */
export type NormalizationDefaultKind =
  | 'metadata.moodIds'
  | 'metadata.genreIds'
  | 'metadata.tags'
  | 'timeline.defaultBpm'
  | 'track.order'
  | 'clip.order'
  | 'note.sort'
  | 'section.canonicalName'
  | 'id.canonicalForm';
