/**
 * Closed vocabulary of knowledge-graph edge kinds.
 *
 * Adding a new kind is a **minor** schema bump; changing meaning of an
 * existing string value is a **major** bump.
 */
export enum KnowledgeEdgeKind {
  /** Instrument commonly / suitably used in a genre. */
  InstrumentSuitableForGenre = 'instrument_suitable_for_genre',
  /** Instrument can fulfill a musical role. */
  InstrumentSupportsRole = 'instrument_supports_role',
  /** Instrument can perform a playing technique. */
  InstrumentSupportsTechnique = 'instrument_supports_technique',
  /** Genre commonly employs a technique. */
  GenreCommonlyUsesTechnique = 'genre_commonly_uses_technique',
  /** Mood associated with a harmony object (chord type or scale). */
  MoodAssociatedWithHarmony = 'mood_associated_with_harmony',
  /** Genre tends to evoke a mood. */
  GenreEvokesMood = 'genre_evokes_mood',
  /** Role tends to favor a technique. */
  RoleFavorsTechnique = 'role_favors_technique',
  /** Instrument family broadly shares a technique (soft inheritance). */
  InstrumentFamilySharesTechnique = 'instrument_family_shares_technique',
}
