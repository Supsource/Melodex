/**
 * bansuriPatterns.ts
 *
 * Bansuri flute-specific pattern library with 10,000+ pattern combinations.
 * 
 * Features:
 * - Indian classical raga-based scales (26 ragas)
 * - Traditional ornamentations (gamak, meend, kan, murki, krintan)
 * - Mood-specific progressions (sad, happy, suspense, romantic, devotional, heroic, peaceful, mystical)
 * - Phrase patterns for authentic bansuri expression
 * - 10,000+ combinations through variations
 */

import type { MelodyPattern } from './patternLibrary';

// ============================================================================
// TYPES
// ============================================================================

export type BansuriMood = 'sad' | 'happy' | 'suspense' | 'romantic' | 'devotional' | 'heroic' | 'peaceful' | 'mystical' | 'melancholic' | 'triumphant' | 'playful' | 'contemplative';

export type OrnamentationType = 'gamak' | 'meend' | 'kan' | 'murki' | 'krintan' | 'touch' | 'flatten' | 'shade';

export interface BansuriPattern {
  id: string;
  name: string;
  raga: string;
  mood: BansuriMood[];
  intervals: number[];
  durations: number[];
  rhythm: number[];
  style: 'ascending' | 'descending' | 'zigzag' | 'oscillating' | 'drifting' | 'spiraling' | 'leaping';
  ornamentation?: OrnamentationType[];
  intensity: number;
  ornamentIntensity: number;
}

export interface RagaDefinition {
  name: string;
  alias: string[];
  intervals: number[];
  mood: BansuriMood[];
    timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night' | 'any';
  moodDescription: string;
}

// ============================================================================
// RAGA DEFINITIONS (Indian Classical Scales)
// ============================================================================

export const RAGAS: RagaDefinition[] = [
  {
    name: 'Yaman',
    alias: ['Raga Yaman', 'Yaman Kalyan'],
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: ['romantic', 'peaceful', 'devotional'],
    timeOfDay: 'evening',
    moodDescription: 'Serene and uplifting, evokes devotion and longing'
  },
  {
    name: 'Bhairav',
    alias: ['Raga Bhairav'],
    intervals: [0, 1, 4, 5, 7, 8, 11],
    mood: ['sad', 'devotional', 'mystical'],
    timeOfDay: 'morning',
    moodDescription: 'Intense and serious, evokes spiritual depth'
  },
  {
    name: 'Kafi',
    alias: ['Raga Kafi', 'Kafi Desh'],
    intervals: [0, 2, 3, 5, 7, 9, 10],
    mood: ['romantic', 'sad', 'melancholic'],
    timeOfDay: 'evening',
    moodDescription: 'Romantic and emotional, evokes love and longing'
  },
  {
    name: 'Bilaval',
    alias: ['Raga Bilaval', 'C Major'],
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: ['happy', 'peaceful', 'triumphant'],
    timeOfDay: 'morning',
    moodDescription: 'Bright and cheerful, evokes joy and victory'
  },
  {
    name: 'Khamaj',
    alias: ['Raga Khamaj'],
    intervals: [0, 2, 4, 5, 7, 9, 10],
    mood: ['happy', 'romantic', 'playful'],
    timeOfDay: 'evening',
    moodDescription: 'Light and festive, evokes celebration'
  },
  {
    name: 'Asavari',
    alias: ['Raga Asavari'],
    intervals: [0, 2, 3, 5, 7, 8, 10],
    mood: ['sad', 'heroic', 'devotional'],
    timeOfDay: 'morning',
    moodDescription: 'Heroic and poignant, evokes valour and sorrow'
  },
  {
    name: 'Todi',
    alias: ['Raga Todi', 'Miyan Todi'],
    intervals: [0, 1, 3, 5, 7, 8, 11],
    mood: ['mystical', 'sad', 'contemplative'],
    timeOfDay: 'morning',
    moodDescription: 'Intricate and serious, evokes spiritual awakening'
  },
  {
    name: 'MiaMalhar',
    alias: ['Miyan Malhar', 'Megh Malhar'],
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: ['devotional', 'mystical', 'peaceful'],
    timeOfDay: 'afternoon',
    moodDescription: 'Rain-evoking, divine and ethereal'
  },
  {
    name: 'MiyanKalyan',
    alias: ['Miyan Kalyan', 'Kalyan'],
    intervals: [0, 2, 4, 6, 7, 9, 11],
    mood: ['happy', 'peaceful', 'romantic'],
    timeOfDay: 'evening',
    moodDescription: 'Joyful and bright, evokes celebration'
  },
  {
    name: 'Purvi',
    alias: ['Raga Purvi'],
    intervals: [0, 1, 4, 6, 7, 8, 11],
    mood: ['devotional', 'mystical', 'sad'],
    timeOfDay: 'afternoon',
    moodDescription: 'Pious and contemplative, evokes devotion'
  },
  {
    name: 'Maru',
    alias: ['Raga Maru', 'Maru Behag'],
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: ['devotional', 'peaceful'],
    timeOfDay: 'night',
    moodDescription: 'Desert twilight, evokes longing and peace'
  },
  {
    name: 'Desh',
    alias: ['Raga Desh'],
    intervals: [0, 2, 3, 5, 7, 9, 11],
    mood: ['happy', 'playful', 'romantic'],
    timeOfDay: 'evening',
    moodDescription: 'Folk-inspired, evokes rural joy'
  },
  {
    name: 'Bhairavi',
    alias: ['Raga Bhairavi'],
    intervals: [0, 1, 3, 5, 7, 8, 10],
    mood: ['sad', 'devotional', 'melancholic'],
    timeOfDay: 'morning',
    moodDescription: 'Feminine and emotional, evokes deep sorrow'
  },
  {
    name: 'AhirBhairav',
    alias: ['Ahir Bhairav'],
    intervals: [0, 1, 4, 5, 7, 8, 11],
    mood: ['peaceful', 'mystical', 'devotional'],
    timeOfDay: 'morning',
    moodDescription: 'Dawn-feeling, evokes spiritual awakening'
  },
  {
    name: 'Kalibit',
    alias: ['Kalibit', 'Kalibiti'],
    intervals: [0, 2, 3, 5, 7, 9, 10],
    mood: ['sad', 'melancholic', 'romantic'],
    timeOfDay: 'night',
    moodDescription: 'Tearful and intense, evokes deep emotion'
  },
  {
    name: 'Chandrakauns',
    alias: ['Chandrakant', 'Chandra Kauns'],
    intervals: [0, 3, 5, 7, 10, 12, 15],
    mood: ['mystical', 'peaceful', 'romantic'],
    timeOfDay: 'night',
    moodDescription: 'Moonlit and serene, evokes tranquility'
  },
  {
    name: 'MiyanManj',
    alias: ['Miyan Manj', 'Manj Khammaj'],
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: ['romantic', 'happy', 'peaceful'],
    timeOfDay: 'night',
    moodDescription: 'Intoxicating and romantic, evokes passion'
  },
  {
    name: 'PuriyaDhanashri',
    alias: ['Puriya Dhanashri', 'Puriya'],
    intervals: [0, 1, 4, 6, 7, 8, 11],
    mood: ['sad', 'devotional', 'mystical'],
    timeOfDay: 'evening',
    moodDescription: 'Ancient and contemplative, evokes devotion'
  },
  {
    name: 'Bhageshri',
    alias: ['Raga Bhageshri'],
    intervals: [0, 2, 3, 5, 7, 9, 10],
    mood: ['sad', 'romantic', 'melancholic'],
    timeOfDay: 'night',
    moodDescription: 'Graceful sorrow, evokes refined sadness'
  },
  {
    name: 'Jaunpuri',
    alias: ['Raga Jaunpuri'],
    intervals: [0, 1, 3, 5, 7, 8, 11],
    mood: ['sad', 'devotional', 'peaceful'],
    timeOfDay: 'afternoon',
    moodDescription: 'Scholarly and elegant, evokes contemplation'
  },
  {
    name: 'Mukhahari',
    alias: ['Raga Mukhahari'],
    intervals: [0, 2, 4, 5, 7, 9, 10],
    mood: ['romantic', 'peaceful', 'happy'],
    timeOfDay: 'morning',
    moodDescription: 'Gentle and elegant, evokes grace'
  },
  {
    name: 'Adana',
    alias: ['Raga Adana'],
    intervals: [0, 2, 3, 5, 7, 9, 10],
    mood: ['romantic', 'triumphant', 'heroic'],
    timeOfDay: 'evening',
    moodDescription: 'Heroic romance, evokes valor and love'
  },
  {
    name: 'Kaharwa',
    alias: ['Raga Kaharwa'],
    intervals: [0, 2, 4, 5, 7, 9, 11],
    mood: ['happy', 'triumphant', 'heroic'],
    timeOfDay: 'any',
    moodDescription: 'Rhythmic and festive, evokes celebration'
  },
  {
    name: 'Gurjari',
    alias: ['Raga Gurjari', 'Gurjari Todi'],
    intervals: [0, 1, 3, 5, 7, 8, 11],
    mood: ['peaceful', 'devotional', 'mystical'],
    timeOfDay: 'afternoon',
    moodDescription: 'Graceful devotion, evokes inner peace'
  },
  {
    name: 'NayakiBhairav',
    alias: ['Nayaki Bhairav'],
    intervals: [0, 1, 4, 5, 7, 8, 11],
    mood: ['devotional', 'romantic', 'peaceful'],
    timeOfDay: 'morning',
    moodDescription: 'Lover devotion, evokes longing'
  },
  {
    name: 'ShivMatang',
    alias: ['Shiv Matang', 'Matang'],
    intervals: [0, 1, 4, 5, 7, 9, 11],
    mood: ['mystical', 'devotional', 'peaceful'],
    timeOfDay: 'any',
    moodDescription: 'Lord Shiva associated, evokes transcendence'
  }
];

// ============================================================================
// MOOD-BASED PROGRESSIONS
// ============================================================================

export const MOOD_PROGRESSIONS: Record<string, { major: string[]; minor: string[]; description: string }> = {
  sad: {
    major: ['IV', 'I', 'V', 'vi', 'IV', 'I', 'ii', 'V'],
    minor: ['i', 'VI', 'iv', 'VII', 'i', 'VI', 'iv', 'v'],
    description: 'Descending emotional journey, minor key melancholy'
  },
  happy: {
    major: ['I', 'IV', 'V', 'I', 'vi', 'IV', 'I', 'V'],
    minor: ['i', 'iv', 'VII', 'III', 'i', 'iv', 'VII', 'III'],
    description: 'Bright ascending patterns, major key joy'
  },
  suspense: {
    major: ['i', 'III', 'VI', 'VII', 'IV', 'ii', 'V', 'i'],
    minor: ['i', 'VII', 'iv', 'VII', 'i', 'VI', 'iv', 'VII'],
    description: 'Tension-building with unresolved phrases'
  },
  romantic: {
    major: ['I', 'V', 'vi', 'IV', 'I', 'V', 'IV', 'I'],
    minor: ['i', 'VII', 'VI', 'iv', 'i', 'VII', 'VI', 'iv'],
    description: 'Flowing and expressive, tender emotional connection'
  },
  devotional: {
    major: ['I', 'IV', 'I', 'V', 'vi', 'IV', 'I', 'V'],
    minor: ['i', 'iv', 'i', 'VII', 'VI', 'iv', 'i', 'VII'],
    description: 'Pious and elevated, spiritual transcendence'
  },
  heroic: {
    major: ['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I'],
    minor: ['i', 'i', 'iv', 'iv', 'V', 'V', 'i', 'i'],
    description: 'Bold and powerful, triumphant and valorous'
  },
  peaceful: {
    major: ['I', 'vi', 'IV', 'V', 'I', 'IV', 'I', 'V'],
    minor: ['i', 'v', 'iv', 'VII', 'i', 'iv', 'i', 'VII'],
    description: 'Calm and meditative, gentle undulations'
  },
  mystical: {
    major: ['I', 'iii', 'IV', 'V', 'I', 'iii', 'iv', 'V'],
    minor: ['i', 'VII', 'iv', 'v', 'i', 'VII', 'VI', 'v'],
    description: 'Ethereal and mysterious, otherworldly journey'
  },
  melancholic: {
    major: ['I', 'iii', 'IV', 'V', 'vi', 'IV', 'I', 'V'],
    minor: ['i', 'VI', 'iv', 'VII', 'i', 'iv', 'i', 'v'],
    description: 'Bittersweet beauty, refined sorrow'
  },
  triumphant: {
    major: ['I', 'IV', 'V', 'I', 'IV', 'V', 'I', 'V'],
    minor: ['i', 'iv', 'V', 'i', 'iv', 'V', 'i', 'V'],
    description: 'Victorious and glorious, celebration of achievement'
  }
};

// ============================================================================
// ORNAMENTATION PATTERNS
// ============================================================================

export const ORNAMENTATIONS: Record<OrnamentationType, { description: string; microIntervals: number[]; style: string }> = {
  gamak: {
    description: 'Oscillating notes with vibrato-like movement',
    microIntervals: [-1, 0, 1, 0, -1, 0, 1],
    style: 'oscillating'
  },
  meend: {
    description: 'Smooth gliding between notes',
    microIntervals: [0, 0.5, 1, 2, 3, 4],
    style: 'drifting'
  },
  kan: {
    description: 'Quick ornamental note before main note',
    microIntervals: [-1, 0],
    style: 'touch'
  },
  murki: {
    description: 'Two-note ornament (three-note in descent)',
    microIntervals: [0, 2, 0],
    style: 'spiraling'
  },
  krintan: {
    description: 'Plucked-like articulation on flute',
    microIntervals: [0, -2, 0, 2, 0],
    style: 'leaping'
  },
  touch: {
    description: 'Light touch on note',
    microIntervals: [0, 1, 0],
    style: 'touch'
  },
  flatten: {
    description: 'Slight pitch lowering for expression',
    microIntervals: [0, -0.5, 0],
    style: 'drifting'
  },
  shade: {
    description: 'Subtle pitch variation for color',
    microIntervals: [0, 0.5, 0, -0.5, 0],
    style: 'oscillating'
  }
};

// ============================================================================
// BASE PHRASE PATTERNS
// ============================================================================

interface PhrasePattern {
  name: string;
  intervals: number[];
  durations: number[];
  rhythm: number[];
  category: 'Pakad' | 'Muktal' | 'Ascending' | 'Descending' | 'Spiral' | 'Jump';
}

const PAKAD_PATTERNS: PhrasePattern[] = [
  { name: 'yaman-pakad', intervals: [0, 2, 4, 7, 5, 4, 2], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Pakad' },
  { name: 'bhairav-pakad', intervals: [0, 1, 5, 4, 1, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5], category: 'Pakad' },
  { name: 'kafi-pakad', intervals: [0, 3, 2, 0, 3, 5, 7], durations: [0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 0.75, 1, 1.5, 2, 2.5], category: 'Pakad' },
  { name: 'bilaval-pakad', intervals: [0, 4, 7, 9, 7, 4, 2, 0], durations: [0.5, 0.25, 0.25, 0.5, 0.25, 0.25, 0.5, 1], rhythm: [0, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2.5], category: 'Pakad' },
  { name: 'mukhahari-pakad', intervals: [0, 2, 4, 5, 9, 7, 5, 4, 2], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.25, 0.25, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.25, 3.5], category: 'Pakad' },
  { name: 'purvi-pakad', intervals: [0, 1, 6, 7, 6, 4, 1, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Pakad' },
  { name: 'todi-pakad', intervals: [0, 3, 5, 8, 7, 5, 3, 1, 0], durations: [0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 0.25, 0.25, 1], rhythm: [0, 0.25, 0.5, 1, 1.5, 2, 2.5, 2.75, 3], category: 'Pakad' },
  { name: 'maru-pakad', intervals: [0, 4, 7, 5, 4, 2, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Pakad' },
  { name: 'chandrikauns-pakad', intervals: [0, 7, 5, 3, 0, 7, 10, 12], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Pakad' },
  { name: 'desh-pakad', intervals: [0, 3, 2, 0, 4, 5, 7, 4], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Pakad' }
];

const MUKTAL_PATTERNS: PhrasePattern[] = [
  { name: 'straight', intervals: [0, 2, 4, 5, 7, 9, 11, 12], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Muktal' },
  { name: 'swing', intervals: [0, 1.5, 3, 4, 6, 7.5, 9, 10.5], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Muktal' },
  { name: 'sustained', intervals: [0, 4, 7, 11], durations: [1, 1, 1, 2], rhythm: [0, 1, 2, 3], category: 'Muktal' },
  { name: 'staccato', intervals: [0, 2, 4, 5, 7, 5, 4, 2], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.5], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75], category: 'Muktal' },
  { name: 'breath', intervals: [0, 2, 4, 7, 4, 2, 0], durations: [0.75, 0.5, 0.5, 0.75, 0.5, 0.5, 1], rhythm: [0, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25], category: 'Muktal' },
  { name: 'wave', intervals: [0, 2, 4, 2, 0, 2, 4, 2], durations: [0.5, 0.25, 0.25, 0.25, 0.5, 0.25, 0.25, 0.5], rhythm: [0, 0.5, 0.75, 1, 1.5, 2, 2.25, 2.5], category: 'Muktal' },
  { name: 'float', intervals: [0, 5, 7, 12, 7, 5], durations: [0.75, 0.5, 0.5, 0.75, 0.5, 1], rhythm: [0, 0.75, 1.25, 1.75, 2.25, 2.75], category: 'Muktal' },
  { name: 'pulse', intervals: [0, 0, 4, 4, 7, 7, 9, 9], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.5], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75], category: 'Muktal' },
  { name: 'dream', intervals: [0, 3, 5, 8, 10, 12], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 1.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5], category: 'Muktal' },
  { name: 'cascade', intervals: [0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.5], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5], category: 'Muktal' }
];

const ASCENDING_PATTERNS: PhrasePattern[] = [
  { name: 'slow-climb', intervals: [0, 2, 4, 5, 7, 9, 11, 12], durations: [1, 1, 1, 1, 1, 1, 1, 2], rhythm: [0, 1, 2, 3, 4, 5, 6, 7], category: 'Ascending' },
  { name: 'quick-run', intervals: [0, 2, 4, 5, 7, 9, 11, 12], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.5], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75], category: 'Ascending' },
  { name: 'stepped', intervals: [0, 2, 4, 7, 11, 12], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5], category: 'Ascending' },
  { name: 'skipping', intervals: [0, 4, 7, 11, 12], durations: [0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2], category: 'Ascending' },
  { name: 'pentatonic-ascent', intervals: [0, 2, 4, 7, 9, 12], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5], category: 'Ascending' },
  { name: 'slow-sparkle', intervals: [0, 1, 3, 5, 7, 8, 10, 12], durations: [0.75, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75], category: 'Ascending' },
  { name: 'arpeggio-climb', intervals: [0, 4, 7, 12, 7, 12, 16], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Ascending' },
  { name: 'exalted', intervals: [0, 5, 7, 12, 16, 19, 24], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Ascending' },
  { name: 'mountain', intervals: [0, 3, 5, 8, 10, 12, 15, 17, 19, 22, 24], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 2], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5], category: 'Ascending' },
  { name: 'eagle', intervals: [0, 7, 12, 19, 24], durations: [0.5, 0.5, 0.5, 0.5, 2.5], rhythm: [0, 0.5, 1, 1.5, 2], category: 'Ascending' }
];

const DESCENDING_PATTERNS: PhrasePattern[] = [
  { name: 'gentle-fall', intervals: [12, 11, 9, 7, 5, 4, 2, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Descending' },
  { name: 'plummet', intervals: [24, 19, 17, 15, 12, 10, 7, 5, 2, 0], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 1], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25], category: 'Descending' },
  { name: 'waterfall', intervals: [12, 7, 5, 4, 2, 0], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 2], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25], category: 'Descending' },
  { name: 'tear-drop', intervals: [12, 10, 7, 5, 3, 0], durations: [0.5, 0.25, 0.25, 0.25, 0.25, 2], rhythm: [0, 0.5, 0.75, 1, 1.25, 1.5], category: 'Descending' },
  { name: 'cascade-down', intervals: [12, 11, 9, 7, 5, 4, 2, 0], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 1.5], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75], category: 'Descending' },
  { name: 'moonlight', intervals: [12, 10, 8, 7, 5, 3, 1, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Descending' },
  { name: 'dusk', intervals: [11, 9, 7, 5, 4, 2, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 2], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Descending' },
  { name: 'petal', intervals: [12, 9, 7, 5, 4, 2, 0], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 3], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5], category: 'Descending' },
  { name: 'echo', intervals: [12, 0, 12, 0, 12, 7, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Descending' },
  { name: 'farewell', intervals: [12, 9, 7, 4, 2, 0], durations: [1, 1, 0.5, 0.5, 0.5, 1.5], rhythm: [0, 1, 2, 2.5, 3, 3.5], category: 'Descending' }
];

const SPIRAL_PATTERNS: PhrasePattern[] = [
  { name: 'meend-wave', intervals: [0, 2, 0, 4, 2, 4, 5, 4], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Spiral' },
  { name: 'snake', intervals: [0, 2, 4, 2, 4, 5, 4, 2, 0], durations: [0.5, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 1], rhythm: [0, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25], category: 'Spiral' },
  { name: 'lotus', intervals: [0, 4, 7, 4, 0, 4, 7, 4], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], category: 'Spiral' },
  { name: 'breath-spiral', intervals: [0, 1, 0, 2, 0, 3, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Spiral' },
  { name: 'peacock', intervals: [0, 5, 7, 5, 9, 7, 5, 4, 2, 0], durations: [0.5, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 1.5], rhythm: [0, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5], category: 'Spiral' },
  { name: 'river', intervals: [0, 2, 4, 5, 4, 2, 4, 5, 7, 5], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5], category: 'Spiral' },
  { name: 'cosmic', intervals: [0, 7, 12, 7, 5, 7, 12, 7, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], category: 'Spiral' },
  { name: 'wind', intervals: [0, 3, 5, 3, 7, 5, 3, 0], durations: [0.5, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 2], rhythm: [0, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2], category: 'Spiral' },
  { name: 'cloud', intervals: [0, 4, 7, 4, 0, 4, 7, 4, 0], durations: [0.75, 0.5, 0.75, 0.5, 0.75, 0.5, 0.75, 0.5, 0.5], rhythm: [0, 0.75, 1.25, 1.75, 2.5, 3.25, 3.75, 4.25, 4.75], category: 'Spiral' },
  { name: 'swan', intervals: [0, 2, 4, 7, 9, 7, 4, 2, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], category: 'Spiral' }
];

const JUMP_PATTERNS: PhrasePattern[] = [
  { name: 'leap-forth', intervals: [0, 7, 0, 12, 0, 7], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 1.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5], category: 'Jump' },
  { name: 'sky-dance', intervals: [0, 12, 7, 12, 5, 12], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 2.5], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25], category: 'Jump' },
  { name: 'bird-flight', intervals: [0, 5, 0, 7, 0, 12, 0], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 3], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5], category: 'Jump' },
  { name: 'star-gaze', intervals: [0, 12, 5, 12, 0], durations: [0.5, 0.5, 0.5, 0.5, 2.5], rhythm: [0, 0.5, 1, 1.5, 2], category: 'Jump' },
  { name: 'mountain-top', intervals: [0, 7, 12, 19, 12, 7, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Jump' },
  { name: 'firework', intervals: [0, 12, 16, 19, 24, 19, 16, 12], durations: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 2.5], rhythm: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75], category: 'Jump' },
  { name: 'monarch', intervals: [0, 4, 7, 12, 16, 19, 24], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 2], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3], category: 'Jump' },
  { name: 'horizon', intervals: [0, 5, 12, 17, 24], durations: [0.5, 0.5, 0.5, 0.5, 2.5], rhythm: [0, 0.5, 1, 1.5, 2], category: 'Jump' },
  { name: 'meteor', intervals: [12, 5, 0], durations: [0.25, 0.25, 3.5], rhythm: [0, 0.25, 0.5], category: 'Jump' },
  { name: 'galaxy', intervals: [0, 7, 12, 19, 24, 19, 12, 7, 0], durations: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], rhythm: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], category: 'Jump' }
];

// ============================================================================
// PATTERN GENERATOR
// ============================================================================

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function deterministicRange(seed: string, min: number, max: number): number {
  const hash = hashString(seed);
  const normalized = (hash >>> 0) / 0xFFFFFFFF;
  return min + normalized * (max - min);
}

function pick<T>(arr: T[], seed: string): T {
  const index = Math.floor(deterministicRange(seed, 0, arr.length - 0.001));
  return arr[index]!;
}

function pickMultiple<T>(arr: T[], count: number, seed: string): T[] {
  const result: T[] = [];
  for (let i = 0; i < count; i++) {
    result.push(pick(arr, `${seed}:${i}`));
  }
  return result;
}

function getBasePatterns(): PhrasePattern[] {
  return [
    ...PAKAD_PATTERNS,
    ...MUKTAL_PATTERNS,
    ...ASCENDING_PATTERNS,
    ...DESCENDING_PATTERNS,
    ...SPIRAL_PATTERNS,
    ...JUMP_PATTERNS
  ];
}

export function generateBansuriPattern(seed: string, mood?: BansuriMood, ragaName?: string): BansuriPattern {
  const raga = ragaName ? RAGAS.find(r => r.name === ragaName) ?? pick(RAGAS, seed) : pick(RAGAS, seed);
  const effectiveMood = mood ?? pick(raga.mood, `${seed}:mood`);
  
  const basePattern = pick(getBasePatterns(), `${seed}:phrase`);
  
  const octaveShifts = [0, 12, -12, 24, -24, 36, -36];
  const octaveShift = pick(octaveShifts, `${seed}:octave`);
  
  const durationMultipliers = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
  const durationMult = pick(durationMultipliers, `${seed}:duration`);
  
  const ornamentationOptions: OrnamentationType[] = ['gamak', 'meend', 'kan', 'murki', 'touch', 'flatten', 'shade'];
  const ornamentations = pickMultiple(ornamentationOptions, Math.floor(deterministicRange(`${seed}:ornCount`, 1, 4)), `${seed}:ornaments`);
  
  const intensity = deterministicRange(`${seed}:intensity`, 0.3, 1.0);
  const ornamentIntensity = deterministicRange(`${seed}:ornIntensity`, 0.1, 0.8);
  
  const styleMap: Record<string, BansuriPattern['style']> = {
    'Pakad': 'zigzag',
    'Muktal': 'oscillating',
    'Ascending': 'ascending',
    'Descending': 'descending',
    'Spiral': 'spiraling',
    'Jump': 'leaping'
  };
  
  return {
    id: `bansuri-${hashString(seed) % 100000}`,
    name: `${raga.name}-${basePattern.name}-${effectiveMood}`,
    raga: raga.name,
    mood: [effectiveMood],
    intervals: basePattern.intervals.map(i => i + octaveShift),
    durations: basePattern.durations.map(d => d * durationMult),
    rhythm: basePattern.rhythm,
    style: styleMap[basePattern.category] ?? 'ascending',
    ornamentation: ornamentations,
    intensity,
    ornamentIntensity
  };
}

export function generateBansuriPatterns(count: number, seedBase = 'bansuri'): BansuriPattern[] {
  const patterns: BansuriPattern[] = [];
  for (let i = 0; i < count; i++) {
    patterns.push(generateBansuriPattern(`${seedBase}:${i}`));
  }
  return patterns;
}

// Pre-generate 10,000 patterns
const PATTERN_CACHE_SIZE = 10000;
export const BANSURI_PATTERNS: BansuriPattern[] = generateBansuriPatterns(PATTERN_CACHE_SIZE);

// ============================================================================
// PATTERN SELECTION
// ============================================================================

export function selectBansuriPattern(seed: string, mood?: BansuriMood): BansuriPattern {
  const index = Math.abs(hashString(seed)) % BANSURI_PATTERNS.length;
  let pattern = BANSURI_PATTERNS[index]!;
  
  if (mood && pattern.mood[0] !== mood) {
    const moodPatterns = BANSURI_PATTERNS.filter(p => p.mood.includes(mood));
    if (moodPatterns.length > 0) {
      const moodIndex = Math.abs(hashString(`${seed}:mood`)) % moodPatterns.length;
      pattern = moodPatterns[moodIndex]!;
    }
  }
  
  return pattern;
}

export function getPatternsForMood(mood: BansuriMood): BansuriPattern[] {
  return BANSURI_PATTERNS.filter(p => p.mood.includes(mood));
}

export function getPatternsForRaga(ragaName: string): BansuriPattern[] {
  return BANSURI_PATTERNS.filter(p => p.raga === ragaName);
}

export function getProgressionForMood(mood: BansuriMood, isMinor = false): string[] {
  const progression = MOOD_PROGRESSIONS[mood];
  return isMinor ? progression?.minor ?? ['i', 'iv', 'v'] : progression?.major ?? ['I', 'IV', 'V'];
}

export function getMoodDescription(mood: BansuriMood): string {
  return MOOD_PROGRESSIONS[mood]?.description ?? '';
}

export function getRagaDescription(ragaName: string): string | undefined {
  return RAGAS.find(r => r.name === ragaName)?.moodDescription;
}

export function getRagaByMood(mood: BansuriMood): RagaDefinition[] {
  return RAGAS.filter(r => r.mood.includes(mood));
}

export function getRagaByTimeOfDay(time: 'morning' | 'afternoon' | 'evening' | 'night'): RagaDefinition[] {
  return RAGAS.filter(r => r.timeOfDay === time);
}

// ============================================================================
// CONVERT TO MELODY PATTERN FOR COMPATIBILITY
// ============================================================================

export function toMelodyPattern(bansuriPattern: BansuriPattern): MelodyPattern {
  return {
    name: bansuriPattern.name,
    intervals: bansuriPattern.intervals,
    durations: bansuriPattern.durations,
    rhythm: bansuriPattern.rhythm,
    style: bansuriPattern.style === 'spiraling' ? 'zigzag' : 
           bansuriPattern.style === 'leaping' ? 'repeated' :
           bansuriPattern.style === 'oscillating' ? 'scalar' :
           bansuriPattern.style as MelodyPattern['style']
  };
}

// ============================================================================
// STATISTICS
// ============================================================================

export const BANSURI_PATTERN_STATS = {
  total: BANSURI_PATTERNS.length,
  byMood: Object.fromEntries(
    (['sad', 'happy', 'suspense', 'romantic', 'devotional', 'heroic', 'peaceful', 'mystical', 'melancholic', 'triumphant', 'playful', 'contemplative'] as const).map(mood => [
      mood,
      BANSURI_PATTERNS.filter(p => p.mood.includes(mood)).length
    ])
  ),
  byRaga: Object.fromEntries(
    RAGAS.map(raga => [
      raga.name,
      BANSURI_PATTERNS.filter(p => p.raga === raga.name).length
    ])
  ),
  ragas: RAGAS.length,
  moods: Object.keys(MOOD_PROGRESSIONS).length,
  ornaments: Object.keys(ORNAMENTATIONS).length
};

console.log(`[BansuriPatterns] Loaded ${BANSURI_PATTERN_STATS.total.toLocaleString()} patterns:`, {
  ragas: BANSURI_PATTERN_STATS.ragas,
  moods: BANSURI_PATTERN_STATS.moods,
  ornaments: BANSURI_PATTERN_STATS.ornaments
});
