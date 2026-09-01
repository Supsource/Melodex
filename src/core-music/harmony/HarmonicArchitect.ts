import type { SongIntent, SectionHarmonyPlan, ChordStep, ChordQuality } from '../types';
import { deterministicPick, deterministicUnit, deterministicInt, deterministicRange } from '../prng';
import { parseChordProgression } from './chordSymbols';

// ---------------------------------------------------------------------------
// Chord qualities with rich extensions
// ---------------------------------------------------------------------------

const CHORD_QUALITIES: Record<string, { intervals: number[]; tension: number }> = {
  'maj':     { intervals: [0, 4, 7], tension: 0.15 },
  'min':     { intervals: [0, 3, 7], tension: 0.20 },
  'dim':     { intervals: [0, 3, 6], tension: 0.75 },
  'aug':     { intervals: [0, 4, 8], tension: 0.65 },
  'sus2':    { intervals: [0, 2, 7], tension: 0.35 },
  'sus4':    { intervals: [0, 5, 7], tension: 0.35 },
  '7':       { intervals: [0, 4, 7, 10], tension: 0.55 },
  'maj7':    { intervals: [0, 4, 7, 11], tension: 0.25 },
  'm7':      { intervals: [0, 3, 7, 10], tension: 0.35 },
  'm7b5':    { intervals: [0, 3, 6, 10], tension: 0.70 },
  'dim7':    { intervals: [0, 3, 6, 9], tension: 0.80 },
  '6':       { intervals: [0, 4, 7, 9], tension: 0.25 },
  'm6':      { intervals: [0, 3, 7, 9], tension: 0.30 },
  '9':       { intervals: [0, 4, 7, 10, 14], tension: 0.60 },
  'maj9':    { intervals: [0, 4, 7, 11, 14], tension: 0.30 },
  'm9':      { intervals: [0, 3, 7, 10, 14], tension: 0.40 },
  'add9':    { intervals: [0, 4, 7, 14], tension: 0.28 },
  'madd9':   { intervals: [0, 3, 7, 14], tension: 0.32 },
  'maj11':   { intervals: [0, 4, 7, 11, 14, 17], tension: 0.45 },
  '11':      { intervals: [0, 4, 7, 10, 14, 17], tension: 0.55 },
  '13':      { intervals: [0, 4, 7, 10, 14, 21], tension: 0.65 },
  '7#9':     { intervals: [0, 4, 7, 10, 15], tension: 0.72 },
  '7b9':     { intervals: [0, 4, 7, 10, 13], tension: 0.75 },
  '7#11':    { intervals: [0, 4, 7, 10, 18], tension: 0.68 },
};

// ---------------------------------------------------------------------------
// Genre-specific harmonic palettes
// ---------------------------------------------------------------------------

interface ProgressionTemplate {
  numerals: string[];
  qualities: (ChordQuality | null)[];
  weight: number;
}

const GENRE_PROGRESSIONS: Record<string, Record<string, ProgressionTemplate[]>> = {
  lofi: {
    intro: [
      { numerals: ['ii', 'V', 'I', 'vi'], qualities: ['m9', 'maj9', 'maj7', 'm7'], weight: 3 },
      { numerals: ['I', 'vi', 'IV', 'V'], qualities: ['maj9', 'm7', 'maj7', null], weight: 2 },
      { numerals: ['IV', 'iii', 'ii', 'I'], qualities: ['maj7', 'm7', 'm9', 'maj9'], weight: 2 },
    ],
    verse: [
      { numerals: ['ii', 'V', 'I', 'vi'], qualities: ['m9', '9', 'maj9', 'm7'], weight: 3 },
      { numerals: ['I', 'vi', 'ii', 'V'], qualities: ['maj9', 'm7', 'm9', '9'], weight: 3 },
      { numerals: ['iii', 'vi', 'ii', 'V'], qualities: ['m7', 'm7', 'm9', '9'], weight: 2 },
      { numerals: ['I', 'IV', 'vi', 'V'], qualities: ['maj7', 'maj7', 'm7', null], weight: 2 },
    ],
    chorus: [
      { numerals: ['I', 'V', 'vi', 'IV'], qualities: ['maj9', null, 'm7', 'maj7'], weight: 3 },
      { numerals: ['IV', 'V', 'iii', 'vi'], qualities: ['maj7', null, 'm7', 'm7'], weight: 2 },
      { numerals: ['I', 'iii', 'IV', 'V'], qualities: ['maj9', 'm7', 'maj7', null], weight: 2 },
    ],
    bridge: [
      { numerals: ['vi', 'IV', 'I', 'V'], qualities: ['m9', 'maj7', 'maj9', null], weight: 2 },
      { numerals: ['ii', 'V', 'iii', 'vi'], qualities: ['m7', '9', 'm7', 'm7'], weight: 2 },
    ],
  },
  hiphop: {
    intro: [
      { numerals: ['i', 'VI', 'III', 'VII'], qualities: ['m7', 'maj7', null, null], weight: 3 },
    ],
    verse: [
      { numerals: ['i', 'VI', 'III', 'VII'], qualities: ['m7', 'maj7', null, null], weight: 3 },
      { numerals: ['i', 'iv', 'VII', 'VI'], qualities: ['m7', 'm7', null, 'maj7'], weight: 2 },
      { numerals: ['i', 'VI', 'iv', 'V'], qualities: ['m7', null, 'm7', null], weight: 2 },
    ],
    chorus: [
      { numerals: ['VI', 'VII', 'i', 'V'], qualities: [null, null, 'm7', null], weight: 3 },
      { numerals: ['i', 'VII', 'VI', 'V'], qualities: ['m7', null, null, null], weight: 2 },
    ],
    bridge: [
      { numerals: ['iv', 'i', 'VI', 'VII'], qualities: ['m7', 'm7', null, null], weight: 2 },
    ],
  },
  cinematic: {
    intro: [
      { numerals: ['I', 'iii', 'vi', 'IV'], qualities: ['maj7', 'm7', 'm7', 'maj7'], weight: 3 },
      { numerals: ['i', 'VI', 'III', 'VII'], qualities: [null, null, null, null], weight: 2 },
    ],
    verse: [
      { numerals: ['vi', 'IV', 'I', 'V'], qualities: ['m7', 'maj7', null, 'sus4'], weight: 3 },
      { numerals: ['i', 'VI', 'III', 'iv'], qualities: [null, null, null, 'm7'], weight: 2 },
    ],
    chorus: [
      { numerals: ['I', 'V', 'vi', 'IV'], qualities: [null, null, null, null], weight: 3 },
      { numerals: ['VI', 'VII', 'i', 'III'], qualities: [null, null, null, null], weight: 2 },
    ],
    bridge: [
      { numerals: ['iv', 'I', 'V', 'vi'], qualities: ['m7', null, 'sus4', 'm7'], weight: 2 },
    ],
    build: [
      { numerals: ['I', 'I', 'IV', 'V'], qualities: ['sus2', null, 'sus4', 'sus4'], weight: 2 },
      { numerals: ['i', 'i', 'VII', 'VII'], qualities: [null, 'sus4', null, 'sus2'], weight: 2 },
    ],
  },
  edm: {
    intro: [
      { numerals: ['I', 'vi', 'IV', 'V'], qualities: [null, 'm7', null, null], weight: 2 },
    ],
    verse: [
      { numerals: ['vi', 'IV', 'I', 'V'], qualities: ['m7', null, null, null], weight: 3 },
    ],
    chorus: [
      { numerals: ['I', 'V', 'vi', 'IV'], qualities: [null, null, null, null], weight: 3 },
      { numerals: ['vi', 'IV', 'I', 'V'], qualities: [null, null, null, null], weight: 2 },
    ],
    build: [
      { numerals: ['IV', 'V', 'IV', 'V'], qualities: [null, 'sus4', null, 'sus4'], weight: 3 },
      { numerals: ['vi', 'vi', 'IV', 'V'], qualities: [null, null, null, null], weight: 2 },
    ],
    drop: [
      { numerals: ['I', 'V', 'vi', 'IV'], qualities: [null, null, null, null], weight: 3 },
    ],
    break: [
      { numerals: ['vi', 'IV', 'I', 'V'], qualities: ['m9', 'add9', 'sus2', null], weight: 2 },
    ],
  },
  jazz: {
    intro: [
      { numerals: ['ii', 'V', 'I', 'vi'], qualities: ['m9', '13', 'maj9', 'm7'], weight: 3 },
    ],
    verse: [
      { numerals: ['ii', 'V', 'I', 'vi'], qualities: ['m9', '13', 'maj9', 'm7'], weight: 3 },
      { numerals: ['I', 'vi', 'ii', 'V'], qualities: ['maj9', 'm9', 'm7', '7#9'], weight: 2 },
      { numerals: ['iii', 'VI', 'ii', 'V'], qualities: ['m7', '7', 'm9', '13'], weight: 2 },
    ],
    chorus: [
      { numerals: ['I', 'IV', 'iii', 'VI'], qualities: ['maj9', 'maj9', 'm7', '7'], weight: 2 },
      { numerals: ['I', 'vi', 'ii', 'V'], qualities: ['6', 'm7', 'm9', '13'], weight: 2 },
    ],
    bridge: [
      { numerals: ['IV', 'iv', 'I', 'vi'], qualities: ['maj7', 'm6', 'maj9', 'm9'], weight: 2 },
      { numerals: ['bVII', 'bVI', 'ii', 'V'], qualities: ['maj7', 'maj7', 'm7b5', '7b9'], weight: 1 },
    ],
  },
  bollywood: {
    intro: [
      { numerals: ['I', 'V', 'vi', 'IV'], qualities: [null, null, null, null], weight: 2 },
    ],
    verse: [
      { numerals: ['I', 'IV', 'V', 'I'], qualities: [null, null, null, null], weight: 3 },
      { numerals: ['i', 'VII', 'VI', 'V'], qualities: [null, null, null, null], weight: 2 },
    ],
    chorus: [
      { numerals: ['IV', 'V', 'I', 'I'], qualities: [null, null, null, null], weight: 3 },
      { numerals: ['VI', 'VII', 'i', 'i'], qualities: [null, null, null, null], weight: 2 },
    ],
    bridge: [
      { numerals: ['vi', 'V', 'IV', 'V'], qualities: [null, null, null, null], weight: 2 },
    ],
  },
  ambient: {
    intro: [
      { numerals: ['I', 'I', 'IV', 'IV'], qualities: ['maj9', 'add9', 'maj9', 'add9'], weight: 3 },
    ],
    verse: [
      { numerals: ['I', 'iii', 'vi', 'IV'], qualities: ['maj9', 'm9', 'm7', 'add9'], weight: 3 },
      { numerals: ['I', 'V', 'vi', 'IV'], qualities: ['add9', 'sus2', 'm9', 'maj9'], weight: 2 },
    ],
    chorus: [
      { numerals: ['IV', 'I', 'V', 'vi'], qualities: ['maj9', 'add9', 'sus4', 'm9'], weight: 2 },
    ],
    bridge: [
      { numerals: ['vi', 'IV', 'I', 'V'], qualities: ['m9', 'add9', 'sus2', 'sus4'], weight: 2 },
    ],
  },
  rock: {
    intro: [
      { numerals: ['I', 'IV', 'V', 'V'], qualities: [null, null, null, null], weight: 2 },
    ],
    verse: [
      { numerals: ['I', 'IV', 'V', 'IV'], qualities: [null, null, null, null], weight: 3 },
      { numerals: ['i', 'VII', 'VI', 'V'], qualities: [null, null, null, null], weight: 2 },
    ],
    chorus: [
      { numerals: ['I', 'V', 'vi', 'IV'], qualities: [null, null, null, null], weight: 3 },
      { numerals: ['IV', 'V', 'I', 'I'], qualities: [null, null, null, null], weight: 2 },
    ],
    bridge: [
      { numerals: ['vi', 'IV', 'I', 'V'], qualities: [null, null, null, null], weight: 2 },
    ],
  },
};

// ---------------------------------------------------------------------------
// Roman numeral resolution
// ---------------------------------------------------------------------------

const ROMAN_TO_INTERVAL: Record<string, number> = {
  'I': 0, 'II': 2, 'III': 4, 'IV': 5, 'V': 7, 'VI': 9, 'VII': 11,
  'i': 0, 'ii': 2, 'iii': 4, 'iv': 5, 'v': 7, 'vi': 9, 'vii': 11,
  'bII': 1, 'bIII': 3, 'bVI': 8, 'bVII': 10,
  'bii': 1, 'biii': 3, 'bvi': 8, 'bvii': 10,
};

function isRomanMinor(rn: string): boolean {
  const cleaned = rn.replace(/^b/, '');
  const first = cleaned[0];
  return first !== undefined && first === first.toLowerCase() && cleaned.length > 0;
}

function romanNumeralToQuality(rn: string, isMinorKey: boolean): ChordQuality {
  if (isRomanMinor(rn)) return 'min';
  return 'maj';
}

function buildChordForRoman(rn: string, tonic: number, isMinor: boolean): { rootMidi: number; quality: ChordQuality } {
  const cleanRn = rn.replace(/^b/, '');
  const hasFlat = rn.startsWith('b');
  const upper = cleanRn.toUpperCase();
  let interval = ROMAN_TO_INTERVAL[hasFlat ? `b${upper}` : upper] ?? ROMAN_TO_INTERVAL[upper] ?? 0;
  if (hasFlat && ROMAN_TO_INTERVAL[`b${upper}`] === undefined) {
    interval = (ROMAN_TO_INTERVAL[upper] ?? 0) - 1;
  }
  const rootMidi = tonic + interval;
  const quality = romanNumeralToQuality(rn, isMinor);
  return { rootMidi, quality };
}

// ---------------------------------------------------------------------------
// Voice leading — smooth chord connections
// ---------------------------------------------------------------------------

function voiceChordWithLeading(
  rootMidi: number,
  quality: ChordQuality,
  octave: number,
  density: number,
  prevVoicing: number[] | null,
  seed: string
): number[] {
  const def = CHORD_QUALITIES[quality];
  if (!def) return [rootMidi + 12 * octave, rootMidi + 12 * octave + 4, rootMidi + 12 * octave + 7];

  const intervals = def.intervals;
  const noteCount = density < 0.35 ? 3 : density < 0.6 ? 4 : Math.min(intervals.length, 5);

  const rawNotes: number[] = [];
  for (let i = 0; i < noteCount; i++) {
    const interval = intervals[i];
    if (interval === undefined) continue;
    rawNotes.push(rootMidi + interval + 12 * octave);
  }

  if (!prevVoicing || prevVoicing.length === 0) return rawNotes;

  // Voice leading: minimize total movement from previous voicing
  const voiced: number[] = [];
  for (const targetPitch of rawNotes) {
    const pc = targetPitch % 12;
    let bestPitch = targetPitch;
    let bestDist = 127;

    for (const prevPitch of prevVoicing) {
      const candidates = [pc + Math.floor(prevPitch / 12) * 12, pc + (Math.floor(prevPitch / 12) - 1) * 12, pc + (Math.floor(prevPitch / 12) + 1) * 12];
      for (const candidate of candidates) {
        if (candidate < 36 || candidate > 96) continue;
        const dist = Math.abs(candidate - prevPitch);
        if (dist < bestDist) {
          bestDist = dist;
          bestPitch = candidate;
        }
      }
    }

    voiced.push(bestPitch);
  }

  return voiced.sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// Harmonic rhythm variation — not always one chord per bar
// ---------------------------------------------------------------------------

function getHarmonicRhythm(sectionType: string, energy: number, barIndex: number, seed: string): number {
  if (sectionType === 'intro' || sectionType === 'outro' || sectionType === 'break') {
    return energy < 0.3 ? 2 : 1; // 1 chord every 2 bars or every bar
  }
  if (sectionType === 'chorus' || sectionType === 'drop') {
    if (energy > 0.8 && deterministicUnit(`${seed}:harmrhythm-${barIndex}`) < 0.3) {
      return 0.5; // 2 chords per bar in high-energy moments
    }
    return 1;
  }
  if (sectionType === 'build') {
    const phase = barIndex / 8;
    return phase > 0.6 ? 0.5 : 1; // Accelerating harmonic rhythm in builds
  }
  return 1;
}

// ---------------------------------------------------------------------------
// Modal interchange — borrowing chords from parallel mode
// ---------------------------------------------------------------------------

function applyModalInterchange(
  quality: ChordQuality,
  rn: string,
  isMinor: boolean,
  tension: number,
  seed: string
): ChordQuality {
  if (tension < 0.5) return quality;
  if (deterministicUnit(`${seed}:modal`) > tension * 0.4) return quality;

  // Borrow from parallel mode
  if (!isMinor && (rn === 'IV' || rn === 'iv')) {
    return deterministicPick(`${seed}:modal-q`, ['min', 'm7'] as ChordQuality[]);
  }
  if (!isMinor && rn === 'I') {
    return deterministicPick(`${seed}:modal-I`, ['maj7', 'add9'] as ChordQuality[]);
  }
  if (isMinor && (rn === 'VII' || rn === 'III')) {
    return deterministicPick(`${seed}:modal-VII`, ['maj7', 'add9'] as ChordQuality[]);
  }
  return quality;
}

// ---------------------------------------------------------------------------
// Build progression for a section
// ---------------------------------------------------------------------------

function selectProgression(genre: string, sectionType: string, seed: string): ProgressionTemplate {
  const genreProgs = GENRE_PROGRESSIONS[genre];
  const sectionProgs = genreProgs?.[sectionType] ?? genreProgs?.verse ?? GENRE_PROGRESSIONS.lofi?.verse;
  if (!sectionProgs || sectionProgs.length === 0) {
    return { numerals: ['I', 'V', 'vi', 'IV'], qualities: [null, null, null, null], weight: 1 };
  }

  const totalWeight = sectionProgs.reduce((sum, p) => sum + p.weight, 0);
  let roll = deterministicUnit(`${seed}:prog-select`) * totalWeight;
  for (const prog of sectionProgs) {
    roll -= prog.weight;
    if (roll <= 0) return prog;
  }
  return sectionProgs[0]!;
}

export function buildProgressionForSection(
  sectionType: string,
  sectionLen: number,
  tonic: number,
  isMinor: boolean,
  energy: number,
  genre: string,
  seed: string
): ChordStep[] {
  const template = selectProgression(genre, sectionType, seed);
  const steps: ChordStep[] = [];
  let prevVoicing: number[] | null = null;
  const density = energy > 0.7 ? 0.8 : energy > 0.4 ? 0.6 : 0.4;

  for (let bar = 0; bar < sectionLen; bar++) {
    const harmonicRhythm = getHarmonicRhythm(sectionType, energy, bar, `${seed}:hr`);

    // Which chord in the progression for this position
    const progressionIndex = Math.floor(bar * harmonicRhythm) % template.numerals.length;
    const rn = template.numerals[progressionIndex % template.numerals.length] ?? 'I';
    const specifiedQuality = template.qualities[progressionIndex % template.qualities.length];

    const { rootMidi, quality: baseQuality } = buildChordForRoman(rn, tonic, isMinor);
    let quality = specifiedQuality ?? baseQuality;

    // Apply modal interchange for harmonic color
    quality = applyModalInterchange(quality, rn, isMinor, energy * 0.6, `${seed}:modal-${bar}`);

    const def = CHORD_QUALITIES[quality];
    const chordTension = def?.tension ?? 0.3;

    const chordNotes = voiceChordWithLeading(rootMidi % 12, quality, 3, density, prevVoicing, `${seed}:voice-${bar}`);
    prevVoicing = chordNotes;

    steps.push({
      bar,
      chord: rn,
      rootMidi: rootMidi % 12 + 48,
      quality,
      chordNotes,
      tension: chordTension,
    });
  }

  return steps;
}

function buildProgressionFromSymbols(
  symbols: string[],
  sectionLen: number,
  energy: number,
  seed: string
): ChordStep[] | null {
  const parsed = parseChordProgression(symbols);
  if (!parsed.ok) return null;

  const steps: ChordStep[] = [];
  let prevVoicing: number[] | null = null;
  const density = energy > 0.7 ? 0.8 : energy > 0.4 ? 0.6 : 0.4;

  for (let bar = 0; bar < sectionLen; bar++) {
    const chord = parsed.parsed[bar % parsed.parsed.length];
    if (!chord) return null;
    const def = CHORD_QUALITIES[chord.quality];
    const chordTension = def?.tension ?? 0.3;
    const chordNotes = voiceChordWithLeading(chord.rootPc, chord.quality, 3, density, prevVoicing, `${seed}:voice-${bar}`);
    prevVoicing = chordNotes;
    steps.push({
      bar,
      chord: chord.symbol,
      rootMidi: chord.rootPc + 48,
      quality: chord.quality,
      chordNotes,
      tension: chordTension,
    });
  }

  return steps;
}

// ---------------------------------------------------------------------------
// Full song harmonic plan
// ---------------------------------------------------------------------------

export function buildFullSongHarmonicPlan(intent: SongIntent, seed: string): SectionHarmonyPlan[] {
  const plans: SectionHarmonyPlan[] = [];
  const explicit = intent.explicitProgression;
  let useExplicit = Boolean(explicit && explicit.length > 0);
  if (useExplicit && explicit) {
    const parsed = parseChordProgression(explicit);
    if (!parsed.ok) {
      useExplicit = false;
      if (!intent.harmonyFallbackReason) {
        intent.harmonyFallbackReason = parsed.reason;
      }
      console.warn('[MusicPlan]', intent.harmonyFallbackReason);
    }
  }

  for (const section of intent.sections) {
    const progression = useExplicit && explicit
      ? buildProgressionFromSymbols(
        explicit,
        section.length,
        section.energy,
        `${seed}:harmony-${section.id}`
      )
      : null;

    const steps = progression ?? buildProgressionForSection(
      section.type,
      section.length,
      intent.tonic,
      intent.isMinor,
      section.energy,
      intent.genre,
      `${seed}:harmony-${section.id}`
    );

    if (useExplicit && !progression) {
      useExplicit = false;
      const reason = 'INVALID_CHORD_PROGRESSION: failed to realize explicit symbols';
      intent.harmonyFallbackReason = intent.harmonyFallbackReason ?? reason;
      console.warn('[MusicPlan]', intent.harmonyFallbackReason);
    }

    const tensionArc = steps.map((step, i) => {
      const phase = section.length > 0 ? i / section.length : 0;
      let tension = step.tension;

      switch (section.dominantRole) {
        case 'build_up':
          tension += (1 - tension) * phase * 0.5;
          break;
        case 'climax':
          tension = tension * (0.7 + 0.3 * Math.sin(phase * Math.PI));
          break;
        case 'release':
          tension *= 1 - phase * 0.5;
          break;
        case 'cooldown':
          tension *= Math.pow(1 - phase, 0.7);
          break;
        case 'transition':
          tension += (1 - tension) * Math.pow(phase, 1.5) * 0.4;
          break;
      }

      return Math.min(1, Math.max(0, tension));
    });

    const densityMap = { low: 'sparse', mid: 'medium', high: 'dense' } as const;
    const level = section.energy > 0.7 ? 'high' : section.energy > 0.4 ? 'mid' : 'low';

    plans.push({
      sectionId: section.id,
      progression: {
        romanNumerals: steps.map(p => p.chord),
        chords: steps,
        key: intent.key,
        tonic: intent.tonic,
        isMinor: intent.isMinor,
      },
      voicingDensity: densityMap[level],
      tensionArc,
    });
  }

  return plans;
}

// ---------------------------------------------------------------------------
// Utility exports
// ---------------------------------------------------------------------------

export function getChordAtBar(plans: SectionHarmonyPlan[], sectionId: string, localBar: number): ChordStep | undefined {
  const plan = plans.find(p => p.sectionId === sectionId);
  if (!plan) return undefined;
  return plan.progression.chords[localBar];
}

export function voiceChord(
  rootMidi: number,
  quality: ChordQuality,
  density: 'sparse' | 'medium' | 'dense',
  octave: number
): number[] {
  const densityMap = { sparse: 0.3, medium: 0.6, dense: 0.9 };
  return voiceChordWithLeading(rootMidi, quality, octave, densityMap[density], null, 'static');
}

export function getSectionTensionAtBar(plans: SectionHarmonyPlan[], sectionId: string, localBar: number): number {
  const plan = plans.find(p => p.sectionId === sectionId);
  if (!plan || !plan.tensionArc[localBar]) return 0.5;
  return plan.tensionArc[localBar];
}
