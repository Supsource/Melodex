/**
 * chordProgressions.ts
 * 
 * Chord progression library for music generation.
 * Provides 30-50+ progressions per genre for musical diversity.
 * 
 * Usage: pickVariation(chordProgressions[genre], token, 'progression')
 */

export const chordProgressions: Record<string, string[][]> = {

  // ========================================================================
  // LOFI (40 progressions) - Chill, jazzy, melancholic
  // ========================================================================
  lofi: [
    // Classic lofi progressions (existing)
    ["Am7", "Dm7", "G7", "Cmaj7"],
    ["Am9", "Fmaj7", "Cmaj7", "G6"],
    ["Dm7", "G7", "Cmaj7", "Am7"],
    ["Am7", "Cmaj7", "Fmaj7", "G7"],
    ["Em7", "A7", "Dm7", "G7"],
    ["Am7", "G", "F", "E7"],
    ["Cm7", "Fm7", "Bb7", "Ebmaj7"],
    ["Dm7", "G7", "Cmaj7", "Fmaj7"],
    ["Am9", "Fmaj7", "G13", "Em7"],
    ["Cm7", "Abmaj7", "Bb7", "Fm7"],
    ["Em7", "A7", "Dm9", "G13"],
    ["Fmaj7", "E7#9", "Am9", "Dm7"],
    ["Am7", "Dm9", "Gmaj7", "Cmaj9"],
    ["Dm7", "Em7", "Fmaj7", "G7"],
    ["Cm9", "Fm9", "Bbmaj7", "Ebmaj7"],
    ["Am7", "Bm7b5", "E7", "Am7"],
    ["Gmaj7", "Em7", "Am7", "D7"],
    ["Fmaj7", "Dm7", "Gm7", "C7"],
    ["Ebmaj7", "Cm7", "Fm7", "Bb7"],
    ["Dmaj7", "BM7", "Em7", "A7"],
    ["Bbmaj7", "Gm7", "Cm7", "F7"],
    ["Am7", "G7", "Fmaj7", "Em7"],
    // Extended lofi progressions
    ["Am7", "Em7", "Dm7", "G7"],
    ["Dm7", "Cmaj7", "Bbmaj7", "Am7"],
    ["Fmaj7", "G7", "Em7", "Am7"],
    ["Cmaj7", "Am7", "Fmaj7", "G7"],
    ["Em7", "Dm7", "Cmaj7", "Am7"],
    ["Dm7", "Am7", "G7", "Cmaj7"],
    ["Am9", "Em9", "Dm9", "G9"],
    ["Cmaj9", "Am9", "Fmaj9", "G9"],
    ["Dm7", "Bb7", "Ebmaj7", "Am7"],
    ["Am7", "D7", "Gmaj7", "Cmaj7"],
    ["Em7", "B7", "Am7", "D7"],
    ["Fmaj9", "E7", "Am9", "Dm7"],
    ["Dm9", "G9", "Cmaj9", "Fmaj9"],
    ["Am11", "Dm7", "G11", "Cmaj7"],
    ["Cm7", "Fm7", "Bb7", "Ebmaj7"],
    ["Gm7", "C7", "Fmaj7", "Dm7"],
    ["Am7", "G7", "Fmaj7", "Dm7"],
    ["Em7", "Am7", "Dm7", "G7"],
    ["Dm7", "G9", "Cmaj7", "Am7"]
  ],

  // ========================================================================
  // HIPHOP (40 progressions) - Rhythmic, urban, versatile
  // ========================================================================
  hiphop: [
    // Classic hiphop progressions (existing)
    ["Am", "F", "C", "G"],
    ["Em", "C", "G", "D"],
    ["Dm", "Bb", "F", "C"],
    ["Bm", "G", "D", "A"],
    ["Cm", "Ab", "Eb", "Bb"],
    ["Em", "D", "C", "B"],
    ["Am", "G", "F", "E"],
    ["Dm7", "G7", "Cmaj7", "Am7"],
    ["Am7", "Dm7", "Em7", "Fmaj7"],
    ["Cm7", "Fm7", "Gm7", "Ab"],
    ["Em7", "Am7", "Dm7", "G7"],
    ["Gm7", "Cm7", "F7", "Bbmaj7"],
    ["Bm7", "Em7", "Am7", "D7"],
    ["Fm7", "Bbm7", "Eb7", "Abmaj7"],
    ["Am", "C", "G", "D"],
    ["Dm", "F", "C", "G"],
    ["Em", "G", "D", "A"],
    ["Cm", "Eb", "Bb", "F"],
    ["Bm", "D", "A", "E"],
    ["Fm", "Ab", "Eb", "Bb"],
    ["Am", "E", "F", "G"],
    ["Dm", "A", "Bb", "C"],
    // Extended hiphop progressions
    ["Am", "G", "D", "Em"],
    ["Dm", "A", "F", "G"],
    ["Em", "B", "C", "D"],
    ["Cm", "Ab", "G", "Bb"],
    ["Am", "F", "G", "C"],
    ["Dm", "Bb", "C", "F"],
    ["Em", "C", "D", "G"],
    ["Cm", "Eb", "F", "Bb"],
    ["Am7", "G7", "Cmaj7", "Fmaj7"],
    ["Dm7", "C7", "Fmaj7", "G7"],
    ["Em7", "D7", "G7", "A7"],
    ["Bm7", "Am7", "D7", "G7"],
    ["Am", "C", "D", "G"],
    ["Dm", "F", "G", "C"],
    ["Em", "G", "A", "D"],
    ["Cm", "Eb", "F", "Bb"],
    ["F", "G", "Am", "Em"],
    ["G", "Am", "Dm", "Dm"],
    ["Am", "Dm", "G", "Em"]
  ],

  // ========================================================================
  // CINEMATIC (40 progressions) - Epic, emotional, orchestral
  // ========================================================================
  cinematic: [
    // Classic cinematic progressions (existing)
    ["Am", "G", "F", "E"],
    ["Cm", "Ab", "Eb", "Bb"],
    ["Dm", "Bb", "F", "C"],
    ["Em", "C", "G", "D"],
    ["Am", "F", "C", "G"],
    ["Bm", "G", "D", "A"],
    ["Fm", "Db", "Ab", "Eb"],
    ["Dm", "C", "Bb", "A"],
    ["Am", "Fmaj7", "C", "G"],
    ["Cm", "Abmaj7", "Fm", "G"],
    ["Em", "Cmaj7", "Am", "B"],
    ["Dm", "Bbmaj7", "Gm", "A"],
    ["Am", "Em", "F", "G"],
    ["Cm", "Gm", "Ab", "Bb"],
    ["Em", "Bm", "C", "D"],
    ["Dm", "Am", "Bb", "C"],
    ["Am", "G", "Em", "F"],
    ["Cm", "Bb", "Gm", "Ab"],
    ["Fm", "Cm", "Db", "Eb"],
    ["Gm", "Dm", "Eb", "F"],
    ["Am", "Dm", "G", "Cmaj7"],
    ["Bm", "Em", "A", "Dmaj7"],
    // Extended cinematic progressions
    ["Am", "C", "G", "F"],
    ["Cm", "Eb", "Bb", "Ab"],
    ["Dm", "F", "C", "Bb"],
    ["Em", "G", "D", "C"],
    ["Am", "E", "C", "G"],
    ["Dm", "A", "F", "C"],
    ["Em", "B", "G", "D"],
    ["Cm", "G", "Eb", "Bb"],
    ["Am", "Fm", "C", "G"],
    ["Dm", "Gm", "F", "Bb"],
    ["Em", "Am", "G", "D"],
    ["Cm", "Bb", "Ab", "Eb"],
    ["Am", "Em", "Dm", "Am"],
    ["Dm", "Bb", "Ab", "Dm"],
    ["Em", "C", "B", "Em"],
    ["Cm", "Ab", "G", "Cm"],
    ["Am7", "Dm7", "Em7", "Am7"],
    ["Dm7", "Gm7", "Cmaj7", "F"],
    ["Em7", "Am7", "Dm7", "G"],
    ["Cm7", "Fm7", "Bb7", "Eb"]
  ],

  // ========================================================================
  // EDM (35 progressions) - Energetic, uplifting, electronic
  // ========================================================================
  edm: [
    // Basic EDM progressions
    ["Am", "F", "C", "G"],
    ["Dm", "A", "F", "G"],
    ["Em", "C", "G", "D"],
    ["Cm", "Ab", "Eb", "Bb"],
    ["Fm", "Db", "Ab", "Eb"],
    ["Bm", "F#", "D", "A"],
    // Euphoric progressions
    ["Am", "C", "F", "C"],
    ["Dm", "F", "Bb", "F"],
    ["Em", "G", "C", "G"],
    ["Cm", "Eb", "Ab", "Eb"],
    // Build/drop progressions
    ["Am", "Em", "F", "G"],
    ["Dm", "Am", "Bb", "C"],
    ["Em", "Bm", "C", "D"],
    ["Cm", "Ab", "Bb", "Eb"],
    // 80s/synthwave progressions
    ["Am", "E", "F", "G"],
    ["Dm", "A", "Bb", "C"],
    ["Em", "B", "C", "D"],
    ["Cm", "G", "Ab", "Eb"],
    // Trance-style progressions
    ["Am", "F", "G", "Am"],
    ["Dm", "Bb", "C", "Dm"],
    ["Em", "C", "D", "Em"],
    ["Cm", "Ab", "Bb", "Cm"],
    // House progressions
    ["Am7", "Dm7", "G7", "Cmaj7"],
    ["Dm7", "Gm7", "C7", "Fmaj7"],
    ["Em7", "Am7", "D7", "Gmaj7"],
    ["Cm7", "Fm7", "Bb7", "Ebmaj7"],
    // Future bass progressions
    ["Am", "C", "G", "E"],
    ["Dm", "F", "C", "A"],
    ["Em", "G", "D", "B"],
    ["Cm", "Eb", "Bb", "G"],
    // Big room progressions
    ["C", "G", "Am", "Em"],
    ["F", "C", "Dm", "Am"],
    ["G", "D", "Em", "Bm"],
    ["Bb", "F", "Gm", "Dm"],
    ["Ab", "Eb", "Fm", "Cm"]
  ],

  // ========================================================================
  // JAZZ (30 progressions) - Sophisticated, complex harmonies
  // ========================================================================
  jazz: [
    // ii-V-I progressions (jazz standard)
    ["Dm7", "G7", "Cmaj7", "Cmaj7"],
    ["Em7", "A7", "Dm7", "Dm7"],
    ["Am7", "D7", "Gmaj7", "Gmaj7"],
    ["Bm7", "E7", "Amaj7", "Amaj7"],
    // Turnarounds
    ["Dm7", "G7", "Cmaj7", "E7"],
    ["Am7", "D7", "Gmaj7", "C#7"],
    ["Fmaj7", "Em7", "Am7", "D7"],
    ["Bm7", "E7", "Amaj7", "A7"],
    // Modal jazz progressions
    ["Am7", "Dm7", "Gm7", "Cmaj7"],
    ["Dm7", "Gm7", "Cmaj7", "Fmaj7"],
    ["Em7", "Am7", "Dm7", "G7"],
    ["Bm7", "Em7", "Am7", "D7"],
    // Coltrane changes
    ["Cmaj7", "Em7", "Am7", "D7"],
    ["Gmaj7", "Bm7", "E7", "Am7"],
    ["Fmaj7", "Am7", "D7", "Gmaj7"],
    ["Ebmaj7", "Gm7", "C7", "Fmaj7"],
    // Minor jazz progressions
    ["Am7", "D7", "Gmaj7", "Cmaj7"],
    ["Bm7b5", "E7", "Am6", "Am6"],
    ["Dm7b5", "G7", "Cm7", "Fmaj7"],
    ["Em7b5", "A7", "Dm7", "Gmaj7"],
    // Modern jazz progressions
    ["Cmaj9", "Am9", "Dm9", "G9"],
    ["Fmaj9", "Em9", "Am11", "D9"],
    ["Gmaj9", "Fm9", "Bm11", "E9"],
    ["Ebmaj9", "Dm9", "Abmaj9", "Db9"],
    // Ballad progressions
    ["Am7", "B7", "Cmaj7", "Cmaj7"],
    ["Dm7", "E7", "Fmaj7", "Fmaj7"],
    ["Em7", "F#7", "Bmaj7", "Bmaj7"],
    ["Cm7", "D7", "G7", "G7"],
    ["Am7", "Ab7", "Gm7", "G7"]
  ],

  // ========================================================================
  // AMBIENT (25 progressions) - Atmospheric, spacious, evolving
  // ========================================================================
  ambient: [
    // Minimal ambient progressions
    ["Am", "F", "C", "G"],
    ["Dm", "Am", "F", "C"],
    ["Em", "D", "C", "G"],
    ["Cm", "Ab", "Eb", "Bb"],
    // Evolving progressions
    ["Am", "Cmaj7", "F", "Cmaj7"],
    ["Dm", "Fmaj7", "Bb", "Dm"],
    ["Em", "Gmaj7", "C", "Em"],
    ["Cm", "Ebmaj7", "Ab", "Cm"],
    // Drone-like progressions
    ["Am", "Am", "F", "F"],
    ["Dm", "Dm", "A", "A"],
    ["Em", "Em", "B", "B"],
    ["Cm", "Cm", "G", "G"],
    // Textural progressions
    ["Am9", "Dm11", "G13", "Cmaj9"],
    ["Dm9", "Am11", "F13", "Ebmaj9"],
    ["Em9", "Bm11", "A13", "Dmaj9"],
    ["Cm9", "Ab11", "Eb13", "Bbmaj9"],
    // Suspenseful progressions
    ["Am", "Ab", "G", "F"],
    ["Dm", "Db", "C", "Bb"],
    ["Em", "Eb", "D", "C"],
    ["Cm", "B", "Bb", "Ab"],
    // Ethereal progressions
    ["Am7", "E7", "F", "Em"],
    ["Dm7", "A7", "Bb", "Am"],
    ["Em7", "B7", "C", "Bm"],
    ["Cm7", "G7", "Ab", "Gm"],
    ["Am", "E", "F", "G"]
  ],

  // ========================================================================
  // BOLLYWOOD (50 progressions) - Indian film music
  // ========================================================================
  bollywood: [
    // Classic Bollywood progressions (existing)
    ["C", "G", "Am", "F"],
    ["Am", "F", "C", "G"],
    ["Dm", "Bb", "F", "C"],
    ["G", "D", "Em", "C"],
    ["F", "C", "Dm", "Bb"],

    ["Am", "G", "F", "E"],
    ["Dm", "C", "Bb", "A"],
    ["Em", "D", "C", "B"],
    ["Bm", "A", "G", "F#"],
    ["Cm", "Bb", "Ab", "G"],

    ["C", "Am", "F", "G"],
    ["G", "Em", "C", "D"],
    ["D", "Bm", "G", "A"],
    ["A", "F#m", "D", "E"],
    ["F", "Dm", "Bb", "C"],

    ["Am", "Em", "F", "G"],
    ["Dm", "Am", "Bb", "C"],
    ["Em", "Bm", "C", "D"],
    ["Bm", "F#m", "G", "A"],
    ["Cm", "Gm", "Ab", "Bb"],

    ["C", "F", "Am", "G"],
    ["G", "C", "Em", "D"],
    ["D", "G", "Bm", "A"],
    ["A", "D", "F#m", "E"],
    ["F", "Bb", "Dm", "C"],

    ["Am", "C", "G", "F"],
    ["Dm", "F", "C", "Bb"],
    ["Em", "G", "D", "C"],
    ["Bm", "D", "A", "G"],
    ["Cm", "Eb", "Bb", "Ab"],

    ["C", "G", "F", "C"],
    ["G", "D", "C", "G"],
    ["D", "A", "G", "D"],
    ["A", "E", "D", "A"],
    ["F", "C", "Bb", "F"],

    ["Am", "G", "C", "F"],
    ["Dm", "C", "F", "Bb"],
    ["Em", "D", "G", "C"],
    ["Bm", "A", "D", "G"],
    ["Cm", "Bb", "Eb", "Ab"],

    ["C", "Am", "Dm", "G"],
    ["G", "Em", "Am", "D"],
    ["D", "Bm", "Em", "A"],
    ["A", "F#m", "Bm", "E"],
    ["F", "Dm", "Gm", "C"],

    ["Am", "F", "G", "Am"],
    ["Dm", "Bb", "C", "Dm"],
    ["Em", "C", "D", "Em"],
    ["Bm", "G", "A", "Bm"],
    ["Cm", "Ab", "Bb", "Cm"],

    ["C", "F", "G", "C"],
    ["G", "C", "D", "G"],
    ["D", "G", "A", "D"],
    ["A", "D", "E", "A"],
    ["F", "Bb", "C", "F"],

    ["Am", "Dm", "G", "C"],
    ["Em", "Am", "D", "G"],
    ["Bm", "Em", "A", "D"],
    ["F#m", "Bm", "E", "A"],
    ["Gm", "Cm", "F", "Bb"]
  ]

};
