import type { ArrangementSection } from '../common/types';
import type { GenreDNA, ExtendedSection } from './genreDNA';
import { getGenreDNA } from './genreDNA';
import { deterministicUnit, deterministicRange, deterministicBoolean } from './grooveHumanizer';
import { pickChordProgression, pickEnergyCurve, type GenerationStyle } from './generationVariation';
import type { GenreConfig } from './genreEngine';
import { buildArrangementBlueprint, type ArrangementBlueprint } from './arrangementArchitect';
import { buildOrchestrationBlueprint, type OrchestrationBlueprint } from './orchestrationEngine';
import { buildFullSongHarmonicPlan, type FullSongHarmonicPlan } from './harmonicArchitect';
import { buildFullMelodyPlan, type FullMelodyPlan } from './melodyArchitect';
import { buildGroovePlan, type GroovePlan } from './grooveEngine';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Mood = 'chill' | 'focused' | 'emotional' | 'energetic';

export interface TensionArc {
  verse: number;
  preChorus: number;
  chorus: number;
  bridge: number;
}

export interface ContourPlan {
  shape: 'ascending' | 'descending' | 'arch' | 'wave' | 'jagged';
  peakBar: number;
  baseOctave: number;
}

export interface MotifDevelopment {
  intervals: number[];
  rhythm: number[];
  contour: ContourPlan;
}

export interface SectionMotifBank {
  intro: MotifDevelopment;
  verse: MotifDevelopment;
  chorus: MotifDevelopment;
  bridge: MotifDevelopment;
  outro: MotifDevelopment;
  build?: MotifDevelopment;
  break?: MotifDevelopment;
}

export interface ArrangementArc {
  sections: ArrangementSection[];
  energyCurve: number[];
  entranceMap: Map<ArrangementSection, number>;
}

export interface GrooveProfile {
  feel: 'lofi' | 'trap' | 'boom-bap' | 'house' | 'cinematic' | 'punjabi';
  swing: number;
  microtimingTemplate: 'lofi-lazy' | 'trap-push' | 'boom-bap-pocket' | 'house-drive' | 'cinematic-rubato' | 'straight';
  ghostNoteDensity: number;
  accentStrength: number;
}

export interface RhythmicDNA {
  subdivision: '8th' | '16th' | 'triplet';
  kickPattern: number[];
  syncopationLevel: number;
  hatVelocityProfile: number[];
}

export interface EmotionalCurve {
  arc: 'neutral' | 'lift' | 'crescendo' | 'wave';
  peakSection: ArrangementSection;
  dynamicRange: number;
}

export interface HarmonicPlan {
  progression: string[];
  progressionBySection: Map<ArrangementSection, string[]>;
  tensionArc: TensionArc;
  voicingStyle: 'smooth' | 'open' | 'cluster';
  useSecondaryDominants: boolean;
  useBorrowedChords: boolean;
}

export interface GenerationContext {
  token: string;
  genre: GenreConfig;
  genreDNA: GenreDNA;
  key: { tonic: string; isMinor: boolean };
  bpm: number;
  mood: Mood;
  harmonicPlan: HarmonicPlan;
  fullHarmonicPlan: FullSongHarmonicPlan;
  arrangementBlueprint: ArrangementBlueprint;
  orchestrationBlueprint: OrchestrationBlueprint;
  melodyPlan: FullMelodyPlan;
  groovePlan: GroovePlan;
  arrangementArc: ArrangementArc;
  motifBank: SectionMotifBank;
  grooveProfile: GrooveProfile;
  rhythmicDNA: RhythmicDNA;
  emotionalCurve: EmotionalCurve;
}

// ---------------------------------------------------------------------------
// Context builder — pure, deterministic, stateless
// ---------------------------------------------------------------------------

export function buildGenerationContext(
  token: string,
  keyString: string,
  bpm: number,
  genre: GenreConfig,
  mood: Mood,
  scale?: { tonic: string; isMinor: boolean },
  baseProgressionOverride?: string[]
): GenerationContext {
  const parsedKey = scale ?? parseKey(keyString);
  const genreDNA = getGenreDNA(genre.id);
  const moodSuffix = mood === 'energetic' ? ':energetic' : mood === 'emotional' ? ':emo' : mood === 'focused' ? ':focused' : '';

  // 1. Chord progression
  const baseProgression = baseProgressionOverride?.length
    ? baseProgressionOverride
    : pickChordProgression(
        parsedKey.tonic,
        parsedKey.isMinor,
        `${token}:prog${moodSuffix}`,
        genre.id as GenerationStyle
      );

  // 2. Arrangement blueprint
  const arrangementBlueprint = buildArrangementBlueprint(genreDNA, `${token}:arr`);

  // 3. Orchestration blueprint
  const sectionPlans = arrangementBlueprint.sections.map((s) => ({
    section: s.section,
    barStart: s.barStart,
    barLength: s.barLength,
    density: s.densityTarget,
    energy: s.energyTarget,
    activeRoles: ['rhythm', 'bass', 'harmony', 'melody', 'texture'],
  }));
  const orchestrationBlueprint = buildOrchestrationBlueprint(genreDNA, sectionPlans, `${token}:orch`);

  // 4. Harmonic plan (full song)
  const sectionPlanForHarmony = arrangementBlueprint.sections.map((s) => ({
    section: s.section,
    barStart: s.barStart,
    barLength: s.barLength,
    energy: s.energyTarget,
    tension: s.tensionTarget,
  }));
  const fullHarmonicPlan = buildFullSongHarmonicPlan(genreDNA, parsedKey, sectionPlanForHarmony, `${token}:harm`);

  // 5. Melody plan
  const sectionPlanForMelody = arrangementBlueprint.sections.map((s) => ({
    section: s.section,
    barStart: s.barStart,
    barLength: s.barLength,
    energy: s.energyTarget,
  }));

  // Flatten chord symbols from first section's harmonic plan
  const firstSectionPlan = fullHarmonicPlan.sections.values().next().value;
  const chordSymbols = firstSectionPlan?.progression ?? baseProgression;
  const chordBarMap: Array<{ chord: string; startBar: number; durationBars: number }> = [];

  for (const sp of sectionPlanForHarmony) {
    const secPlan = fullHarmonicPlan.sections.get(sp.section);
    if (!secPlan) continue;
    const rhythm = secPlan.harmonicRhythm;
    let bar = sp.barStart;
    for (const dur of rhythm.chordHoldBars) {
      const chordIdx = (bar - sp.barStart) % secPlan.progression.length;
      chordBarMap.push({ chord: secPlan.progression[chordIdx] ?? 'C', startBar: bar, durationBars: dur });
      bar += dur;
    }
  }

  const melodyPlan = buildFullMelodyPlan(
    parsedKey,
    genreDNA,
    sectionPlanForMelody,
    chordSymbols,
    chordBarMap,
    `${token}:mel`
  );

  // 6. Groove plan (use first section as default)
  const firstSection = arrangementBlueprint.sections[0];
  const groovePlan = buildGroovePlan(
    genreDNA,
    firstSection?.section ?? 'verse',
    firstSection?.densityTarget ?? 0.5,
    firstSection?.energyTarget ?? 0.5,
    firstSection?.barLength ?? 8,
    `${token}:groove`
  );

  // 7. Legacy compat — arrangement arc
  const energyCurve = pickEnergyCurve(token);
  const allSections: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];
  const arrangementArc: ArrangementArc = {
    sections: allSections,
    energyCurve,
    entranceMap: new Map<ArrangementSection, number>(),
  };

  // 8. Legacy compat — motif bank
  const motifBank = buildMotifBank(token, parsedKey.isMinor, genre, mood);

  // 9. Legacy compat — groove profile
  const grooveProfile = buildGrooveProfile(token, genre, mood);

  // 10. Legacy compat — rhythmic DNA
  const rhythmicDNA = buildRhythmicDNA(token, genre, mood);

  // 11. Legacy compat — emotional curve
  const emotionalCurve = buildEmotionalCurve(token, mood);

  // 12. Legacy compat — harmonic plan
  const tensionArc = buildTensionArc(token, genre);
  const progressionBySection = buildProgressionBySection(
    baseProgression, parsedKey.tonic, parsedKey.isMinor, token, tensionArc, genre
  );

  return {
    token,
    genre,
    genreDNA,
    key: parsedKey,
    bpm,
    mood,
    harmonicPlan: {
      progression: baseProgression,
      progressionBySection,
      tensionArc,
      voicingStyle: genre.chordStyle === 'jazzy' ? 'cluster' : genre.chordStyle === 'folk' ? 'open' : 'smooth',
      useSecondaryDominants: deterministicUnit(`${token}:sec-dom`) > 0.45,
      useBorrowedChords: deterministicUnit(`${token}:borrowed`) > 0.55,
    },
    fullHarmonicPlan,
    arrangementBlueprint,
    orchestrationBlueprint,
    melodyPlan,
    groovePlan,
    arrangementArc,
    motifBank,
    grooveProfile,
    rhythmicDNA,
    emotionalCurve,
  };
}

// ---------------------------------------------------------------------------
// Legacy builders (unchanged from previous implementation)
// ---------------------------------------------------------------------------

function buildProgressionBySection(
  baseProgression: string[],
  tonic: string,
  isMinor: boolean,
  token: string,
  tensionArc: TensionArc,
  genre: GenreConfig
): Map<ArrangementSection, string[]> {
  const map = new Map<ArrangementSection, string[]>();
  const sections: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'build', 'break', 'outro'];

  for (const section of sections) {
    let progression = [...baseProgression];

    if (section === 'intro') {
      const introChord = progression[0] ?? `${tonic}${isMinor ? 'm7' : 'maj7'}`;
      progression = [introChord, introChord];
    } else if (section === 'outro') {
      const outroChord = progression[0] ?? `${tonic}${isMinor ? 'm7' : 'maj7'}`;
      progression = [outroChord, outroChord];
    } else if (section === 'bridge') {
      const bridgeIdx = Math.floor(deterministicUnit(`${token}:bridge-sub`) * 2);
      if (bridgeIdx === 0 && progression.length >= 2) {
        progression = [progression[1] ?? progression[0]!, progression[1] ?? progression[0]!, progression[0]!, progression[0]!];
      } else {
        const sub = progression[1] ?? progression[0]!;
        const dim = isMinor ? `${tonic}m7b5` : `${tonic}dim`;
        progression = [sub, dim, progression[0]!, progression[0]!];
      }
    } else if (section === 'build') {
      const buildSub = progression[1] ?? progression[0]!;
      const dom = isMinor ? `${tonic}m7` : `${tonic}7`;
      progression = [progression[0]!, progression[0]!, buildSub, dom];
    } else if (section === 'break') {
      progression = [progression[0]!];
    }

    map.set(section, progression);
  }

  return map;
}

function buildMotifBank(token: string, isMinor: boolean, genre: GenreConfig, mood: Mood): SectionMotifBank {
  const moodOffset = mood === 'energetic' ? ':high' : mood === 'emotional' ? ':deep' : '';
  const seed = deterministicUnit(`${token}:motif-seed${moodOffset}`);

  const baseIntervals = (() => {
    if (seed < 0.16) return [0, 2, 4, 7];
    if (seed < 0.32) return [0, 3, 5, 7];
    if (seed < 0.48) return [0, 2, 4, 5, 7, 9];
    if (seed < 0.64) return [0, 4, 7, 12];
    if (seed < 0.80) return [0, 2, 5, 7, 10];
    return [0, 2, 3, 5, 7, 8, 10];
  })();

  const rhythm = deterministicUnit(`${token}:motif-rhythm`) < 0.5
    ? [0, 0.5, 1, 1.5]
    : [0, 0.75, 1.25, 2];

  const makeDev = (intervals: number[], rhythm: number[], shape: ContourPlan['shape'], baseOctave: number): MotifDevelopment => ({
    intervals,
    rhythm,
    contour: { shape, peakBar: 2, baseOctave }
  });

  return {
    intro: makeDev([...baseIntervals].slice(0, 3), [0, 1, 2], 'descending', 4),
    verse: makeDev(baseIntervals.map((d) => (d + 7) % 12), rhythm, 'arch', 5),
    chorus: makeDev(
      baseIntervals.map((d) => d + 2),
      [...rhythm, ...rhythm],
      'ascending',
      6
    ),
    bridge: makeDev([...baseIntervals].reverse(), [0, 1, 2, 3], 'descending', 4),
    build: makeDev(baseIntervals.map((d) => d + 5), [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], 'ascending', 6),
    break: makeDev([...baseIntervals].slice(0, 2), [0, 2], 'descending', 4),
    outro: makeDev([...baseIntervals].slice(0, 2), [0, 2], 'descending', 4)
  };
}

function buildGrooveProfile(token: string, genre: GenreConfig, mood: Mood): GrooveProfile {
  const moodSwingShift = mood === 'energetic' ? 0.03 : mood === 'chill' ? 0.04 : 0;
  const feelMap: Record<string, GrooveProfile['feel']> = {
    lofi: 'lofi', hiphop: 'boom-bap', cinematic: 'cinematic',
    edm: 'house', jazz: 'lofi', bollywood: 'punjabi',
    punjabi: 'punjabi', rock: 'boom-bap', ambient: 'cinematic', world: 'cinematic'
  };
  const feel = feelMap[genre.id] ?? 'lofi';
  const microtimingMap: Record<string, GrooveProfile['microtimingTemplate']> = {
    lofi: 'lofi-lazy', trap: 'trap-push', 'boom-bap': 'boom-bap-pocket',
    house: 'house-drive', cinematic: 'cinematic-rubato', punjabi: 'straight'
  };

  return {
    feel,
    swing: deterministicRange(`${token}:groove-swing`, 0.04 + moodSwingShift, 0.16 + moodSwingShift),
    microtimingTemplate: microtimingMap[feel] ?? 'straight',
    ghostNoteDensity: deterministicRange(`${token}:ghost-density`, 0.1, 0.35),
    accentStrength: deterministicRange(`${token}:accent-strength`, 0.55, 0.85)
  };
}

function buildRhythmicDNA(token: string, genre: GenreConfig, mood: Mood): RhythmicDNA {
  const isEnergetic = mood === 'energetic';
  const isChill = mood === 'chill';

  const subdivision = genre.id === 'cinematic' ? '8th'
    : isEnergetic ? '16th' : isChill ? '8th' : '16th';

  const kickPattern = genre.id === 'lofi' ? [0, 2.5]
    : genre.id === 'hiphop' ? [0, 1.5, 2.75]
    : genre.id === 'cinematic' ? [0, 2]
    : [0, 1.5, 2.5, 3.25];

  return {
    subdivision,
    kickPattern,
    syncopationLevel: deterministicRange(`${token}:sync`, 0.25, 0.65),
    hatVelocityProfile: isEnergetic
      ? [0.6, 0.45, 0.58, 0.42]
      : [0.5, 0.35, 0.48, 0.32]
  };
}

function buildEmotionalCurve(token: string, mood: Mood): EmotionalCurve {
  const arc = mood === 'energetic' ? 'crescendo'
    : mood === 'emotional' ? 'wave'
    : mood === 'focused' ? 'lift' : 'neutral';

  return {
    arc,
    peakSection: 'chorus' as ArrangementSection,
    dynamicRange: deterministicRange(`${token}:dr`, 0.25, 0.5)
  };
}

function buildTensionArc(token: string, genre: GenreConfig): TensionArc {
  return {
    verse: deterministicRange(`${token}:tension-verse`, 0.25, 0.45),
    preChorus: deterministicRange(`${token}:tension-pre`, 0.55, 0.75),
    chorus: deterministicRange(`${token}:tension-chorus`, 0.35, 0.6),
    bridge: deterministicRange(`${token}:tension-bridge`, 0.4, 0.7)
  };
}

// ---------------------------------------------------------------------------
// Key parser
// ---------------------------------------------------------------------------

const SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

function parseKey(key: string): { tonic: string; isMinor: boolean } {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonic = SEMITONE[tonicRaw ?? 'A'] !== undefined ? tonicRaw ?? 'A' : 'A';
  const isMinor = modeRaw?.toLowerCase().includes('minor') ?? true;
  return { tonic, isMinor };
}
