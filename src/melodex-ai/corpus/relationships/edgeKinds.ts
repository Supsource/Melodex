/**
 * Corpus-document relationship kinds (edit / structure graph).
 *
 * Distinct from Knowledge Layer affinities (instrument↔genre, etc.).
 * Adding a kind is a **minor** corpus schema bump.
 */
export enum CorpusEdgeKind {
  /** Clip produced by transforming / regenerating another clip. */
  ClipDerivedFromClip = 'clip_derived_from_clip',
  /** Motif or phrase continuation between clips. */
  ClipContinuesClip = 'clip_continues_clip',
  /** Track doubles / layers another track. */
  TrackDoublesTrack = 'track_doubles_track',
  /** Clip membership in an arrangement region (when not only via regionId). */
  ClipBelongsToRegion = 'clip_belongs_to_region',
}
