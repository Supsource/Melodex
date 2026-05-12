import type { ArrangementSection, CoreStyle, MusicStyle, TrackType } from '../common/types';
import { applyDensityLimits } from './instrumentDensity';
import { coreStyleFor } from './generationVariation';
import { generateSectionInstrumentation } from './sectionInstrumentation';
import { deterministicRange, deterministicUnit } from './grooveHumanizer';

type GeneratorStyle = MusicStyle;
type GeneratorMood = 'chill' | 'focused' | 'emotional' | 'energetic';

export interface ArrangementSectionPlan {
  section: ArrangementSection;
  intensity: number;
  noteDensity: number;
  drumComplexity: number;
  instrumentation: string[];
  /** When present, aligns the profile row to `normalizeArrangement` segments (supports duplicate section types). */
  barStart?: number;
  barLength?: number;
}

export interface ArrangementPlan {
  sections: ArrangementSectionPlan[];
}

const SECTION_ORDER: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro', 'build', 'break'];

const SECTION_WEIGHTS: Record<ArrangementSection, number> = {
  intro: 1,
  verse: 3,
  chorus: 3,
  bridge: 1.5,
  outro: 1.5,
  build: 2,
  break: 1
};

const SECTION_MINIMUMS: Record<ArrangementSection, number> = {
  intro: 2,
  verse: 4,
  chorus: 4,
  bridge: 2,
  outro: 2,
  build: 4,
  break: 4
};

// Base arrangements intentionally stay within density limits:
// max 2 harmony + 1 melody. These are reference profiles only;
// final instrumentation comes from generateSectionInstrumentation().
const BASE_ARRANGEMENTS: Record<CoreStyle, Record<ArrangementSection, Omit<ArrangementSectionPlan, 'section'>>> = {
  lofi: {
    intro:  { intensity: 0.22, noteDensity: 0.2,   drumComplexity: 0,    instrumentation: ['piano', 'pads'] },
    verse:  { intensity: 0.58, noteDensity: 0.48, drumComplexity: 0.42, instrumentation: ['drums', 'bass', 'piano'] },
    chorus: { intensity: 0.94, noteDensity: 0.86, drumComplexity: 0.88, instrumentation: ['drums', 'bass', 'piano', 'pads', 'guitar'] },
    bridge: { intensity: 0.68, noteDensity: 0.52, drumComplexity: 0.32, instrumentation: ['bass', 'pads', 'guitar'] },
    outro:  { intensity: 0.28, noteDensity: 0.18, drumComplexity: 0.06, instrumentation: ['bass', 'piano', 'ambient'] },
    build:  { intensity: 0.8,  noteDensity: 0.65, drumComplexity: 0.7,  instrumentation: ['drums', 'bass', 'pads'] },
    break:  { intensity: 0.4,  noteDensity: 0.3,  drumComplexity: 0.15, instrumentation: ['bass', 'ambient', 'pads'] }
  },
  hiphop: {
    intro:  { intensity: 0.24, noteDensity: 0.2,  drumComplexity: 0,    instrumentation: ['piano', 'pads'] },
    verse:  { intensity: 0.66, noteDensity: 0.52, drumComplexity: 0.58, instrumentation: ['drums', 'bass', 'piano'] },
    chorus: { intensity: 0.98, noteDensity: 0.92, drumComplexity: 0.96, instrumentation: ['drums', 'bass', 'piano', 'pads', 'lead'] },
    bridge: { intensity: 0.72, noteDensity: 0.48, drumComplexity: 0.36, instrumentation: ['bass', 'guitar', 'pad'] },
    outro:  { intensity: 0.32, noteDensity: 0.2,  drumComplexity: 0.1, instrumentation: ['bass', 'piano', 'ambient'] },
    build:  { intensity: 0.85, noteDensity: 0.7,  drumComplexity: 0.8,  instrumentation: ['drums', 'bass', 'piano'] },
    break:  { intensity: 0.35, noteDensity: 0.25, drumComplexity: 0.1,  instrumentation: ['bass', 'ambient'] }
  },
  cinematic: {
    intro:  { intensity: 0.26, noteDensity: 0.2,  drumComplexity: 0,    instrumentation: ['piano', 'strings'] },
    verse:  { intensity: 0.6,  noteDensity: 0.44, drumComplexity: 0.38, instrumentation: ['bass', 'piano', 'strings'] },
    chorus: { intensity: 0.98, noteDensity: 0.88, drumComplexity: 0.86, instrumentation: ['drums', 'bass', 'strings', 'brass', 'choir'] },
    bridge: { intensity: 0.72, noteDensity: 0.4,  drumComplexity: 0.18, instrumentation: ['bass', 'ambient', 'strings', 'pad'] },
    outro:  { intensity: 0.3,  noteDensity: 0.16, drumComplexity: 0.04, instrumentation: ['bass', 'piano', 'strings', 'ambient'] },
    build:  { intensity: 0.88, noteDensity: 0.72, drumComplexity: 0.75, instrumentation: ['drums', 'bass', 'strings'] },
    break:  { intensity: 0.4,  noteDensity: 0.35, drumComplexity: 0.1,  instrumentation: ['strings', 'ambient', 'pad'] }
  }
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Returns numeric biases only. Instrument additions are handled inside
 * generateSectionInstrumentation via density-controlled pools — we no
 * longer accept an open 'additions' list that would bypass layer limits.
 */
function moodBias(mood: GeneratorMood): { intensity: number; density: number; drum: number } {
  if (mood === 'energetic') {
    return { intensity: 0.08, density: 0.08, drum: 0.1 };
  }

  if (mood === 'emotional') {
    return { intensity: 0.04, density: 0.02, drum: -0.06 };
  }

  if (mood === 'focused') {
    return { intensity: 0.02, density: 0.04, drum: 0.02 };
  }

  return { intensity: -0.02, density: -0.02, drum: -0.04 };
}

const GENRE_ARRANGEMENT_TEMPLATES: Record<string, {
  sections: Array<{ section: ArrangementSection; min: number; max: number; weight: number }>;
  energyArc: number[];
  description: string;
}> = {
  lofi: {
    description: 'Chill lo-fi with relaxed pacing',
    sections: [
      { section: 'intro', min: 4, max: 8, weight: 1 },
      { section: 'verse', min: 8, max: 16, weight: 3 },
      { section: 'chorus', min: 8, max: 8, weight: 3 },
      { section: 'bridge', min: 4, max: 8, weight: 1.5 },
      { section: 'outro', min: 4, max: 8, weight: 1 },
    ],
    energyArc: [0.18, 0.52, 1.0, 0.68, 0.22]
  },
  hiphop: {
    description: 'Hip-hop with punchy verse-chorus structure',
    sections: [
      { section: 'intro', min: 4, max: 8, weight: 1 },
      { section: 'verse', min: 8, max: 16, weight: 3 },
      { section: 'chorus', min: 8, max: 8, weight: 3 },
      { section: 'bridge', min: 4, max: 8, weight: 1 },
      { section: 'outro', min: 4, max: 8, weight: 1 },
    ],
    energyArc: [0.24, 0.66, 1.0, 0.72, 0.32]
  },
  cinematic: {
    description: 'Cinematic with slow build and climax',
    sections: [
      { section: 'intro', min: 8, max: 16, weight: 2 },
      { section: 'verse', min: 8, max: 12, weight: 2 },
      { section: 'chorus', min: 8, max: 16, weight: 3 },
      { section: 'bridge', min: 4, max: 8, weight: 1 },
      { section: 'outro', min: 8, max: 12, weight: 2 },
    ],
    energyArc: [0.26, 0.6, 1.0, 0.72, 0.30]
  },
  edm: {
    description: 'EDM with build-drop structure',
    sections: [
      { section: 'intro', min: 8, max: 16, weight: 2 },
      { section: 'build', min: 8, max: 16, weight: 2 },
      { section: 'chorus', min: 8, max: 16, weight: 3 },
      { section: 'break', min: 4, max: 8, weight: 1 },
      { section: 'outro', min: 4, max: 8, weight: 1 },
    ],
    energyArc: [0.3, 0.7, 1.0, 0.4, 0.2]
  },
  jazz: {
    description: 'Jazz with loose section pacing',
    sections: [
      { section: 'intro', min: 4, max: 8, weight: 1 },
      { section: 'verse', min: 12, max: 24, weight: 3 },
      { section: 'chorus', min: 12, max: 24, weight: 3 },
      { section: 'bridge', min: 8, max: 16, weight: 2 },
      { section: 'outro', min: 4, max: 8, weight: 1 },
    ],
    energyArc: [0.2, 0.6, 1.0, 0.7, 0.25]
  },
  bollywood: {
    description: 'Bollywood with dramatic verse-chorus',
    sections: [
      { section: 'intro', min: 4, max: 8, weight: 1 },
      { section: 'verse', min: 8, max: 12, weight: 2 },
      { section: 'chorus', min: 8, max: 16, weight: 3 },
      { section: 'bridge', min: 4, max: 8, weight: 1 },
      { section: 'outro', min: 4, max: 8, weight: 1 },
    ],
    energyArc: [0.22, 0.55, 1.0, 0.65, 0.28]
  },
  rock: {
    description: 'Rock with driving energy',
    sections: [
      { section: 'intro', min: 4, max: 8, weight: 1 },
      { section: 'verse', min: 8, max: 12, weight: 2 },
      { section: 'chorus', min: 8, max: 8, weight: 3 },
      { section: 'bridge', min: 4, max: 8, weight: 1 },
      { section: 'outro', min: 4, max: 8, weight: 1 },
    ],
    energyArc: [0.35, 0.7, 1.0, 0.75, 0.4]
  },
  ambient: {
    description: 'Ambient with slow evolution',
    sections: [
      { section: 'intro', min: 8, max: 16, weight: 2 },
      { section: 'verse', min: 8, max: 16, weight: 2 },
      { section: 'chorus', min: 8, max: 16, weight: 2 },
      { section: 'bridge', min: 8, max: 16, weight: 2 },
      { section: 'outro', min: 8, max: 16, weight: 2 },
    ],
    energyArc: [0.2, 0.5, 0.85, 0.6, 0.25]
  }
};

function getGenreTemplate(style: MusicStyle) {
  const known: Record<string, string> = {
    lofi: 'lofi', hiphop: 'hiphop', cinematic: 'cinematic',
    edm: 'edm', jazz: 'jazz', bollywood: 'bollywood',
    rock: 'rock', ambient: 'ambient', world: 'cinematic',
    punjabi: 'bollywood'
  };
  return GENRE_ARRANGEMENT_TEMPLATES[known[style] ?? 'lofi'] ?? GENRE_ARRANGEMENT_TEMPLATES.lofi!;
}

export function generateSectionLengths(durationBars: number, style?: MusicStyle): Record<ArrangementSection, number> {
  const targetBars = Math.max(14, Math.round(durationBars));
  const template = style ? getGenreTemplate(style) : GENRE_ARRANGEMENT_TEMPLATES.lofi!;
  const lengths = Object.fromEntries(
    template.sections.map((s) => [s.section, s.min])
  ) as Record<ArrangementSection, number>;

  const minimumTotal = template.sections.reduce((t, s) => t + s.min, 0);
  const remainingBars = Math.max(0, targetBars - minimumTotal);
  if (remainingBars === 0) return lengths;

  const weightTotal = template.sections.reduce((t, s) => t + s.weight, 0);
  const exactExtras = template.sections.map((s) => ({
    section: s.section,
    exact: remainingBars * (s.weight / weightTotal),
    max: s.max - s.min
  }));

  let assigned = 0;
  exactExtras.forEach(({ section, exact }) => {
    const wholeBars = Math.min(Math.floor(exact), lengths[section] > 0 ? 100 : 100);
    lengths[section] += wholeBars;
    assigned += wholeBars;
  });

  let leftover = remainingBars - assigned;
  exactExtras
    .sort((a, b) => (b.exact % 1) - (a.exact % 1))
    .forEach(({ section, max }) => {
      if (leftover <= 0) return;
      const canAdd = Math.min(leftover, max - (lengths[section] - template.sections.find(s => s.section === section)!.min));
      lengths[section] += canAdd;
      leftover -= canAdd;
    });

  return lengths;
}

/**
 * Build an ArrangementPlan in **timeline order** (matches `MusicProject.arrangement`).
 * Filters instrumentation down to instruments the AI/user actually created (`allowedTrackTypes`).
 */
export function arrangementPlanFromTimeline(
  timeline: readonly { section: ArrangementSection; barStart: number; barLength: number }[],
  style: GeneratorStyle,
  mood: GeneratorMood,
  genToken: string,
  allowedTrackTypes: TrackType[]
): ArrangementPlan {
  const basePlan = BASE_ARRANGEMENTS[coreStyleFor(style)];
  const bias = moodBias(mood);
  const allow = new Set(allowedTrackTypes.map((t) => String(t)));

  return {
    sections: timeline.map((seg, index) => {
      const profile = basePlan[seg.section];
      const rawPool = generateSectionInstrumentation(
        seg.section,
        style,
        mood,
        `${genToken}:${seg.barStart}:${index}`
      ).filter((t): t is TrackType => typeof t === 'string');
      let instrumentation = rawPool.filter((t) => allow.has(String(t))).map(String);
      if (instrumentation.length === 0) {
        instrumentation = unique(allowedTrackTypes.map(String));
      } else {
        instrumentation = unique(
          applyDensityLimits(
            instrumentation as unknown as TrackType[],
            `${genToken}:${seg.section}:${seg.barStart}`
          ).map(String)
        );
      }

      return {
        section: seg.section,
        barStart: seg.barStart,
        barLength: seg.barLength,
        intensity: clamp(profile.intensity + bias.intensity, 0.2, 1),
        noteDensity: clamp(profile.noteDensity + bias.density, 0.16, 1),
        drumComplexity: clamp(profile.drumComplexity + bias.drum, 0.08, 1),
        instrumentation
      };
    })
  };
}

export { getGenreTemplate };

export function getEnergyArc(style: MusicStyle): number[] {
  return [...(getGenreTemplate(style).energyArc)];
}

export function generateArrangementPlan(
  style: GeneratorStyle,
  mood: GeneratorMood,
  durationBars: number
): ArrangementPlan {
  const basePlan = BASE_ARRANGEMENTS[coreStyleFor(style)];
  const bias = moodBias(mood);
  const shortForm = durationBars <= 16;

  return {
    sections: SECTION_ORDER.map((section) => {
      const profile = basePlan[section];
      const intensityBump = section === 'chorus' ? 0.04 : section === 'outro' ? -0.03 : 0;
      const densityBump = section === 'intro' ? -0.04 : section === 'chorus' ? 0.05 : 0;
      const shortFormReduction = shortForm && section === 'bridge' ? 0.08 : 0;
      // Instrumentation comes fully density-controlled from generateSectionInstrumentation.
      // We run a final applyDensityLimits pass to handle any edge cases from
      // the de-duplication step above.
      const rawInstrumentation = generateSectionInstrumentation(
        section, style, mood,
        `${style}:${mood}:${durationBars}:${section}`
      );
      const instrumentation = unique(
        applyDensityLimits(rawInstrumentation as TrackType[], `${style}:${mood}:${durationBars}:${section}`)
      );

      return {
        section,
        intensity: clamp(profile.intensity + bias.intensity + intensityBump - shortFormReduction, 0.2, 1),
        noteDensity: clamp(profile.noteDensity + bias.density + densityBump - shortFormReduction * 0.5, 0.16, 1),
        drumComplexity: clamp(profile.drumComplexity + bias.drum + (section === 'bridge' ? -0.08 : 0), 0.08, 1),
        instrumentation
      };
    })
  };
}
