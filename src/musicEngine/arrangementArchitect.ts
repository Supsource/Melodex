import type { GenreDNA, ExtendedSection } from './genreDNA';
import { deterministicUnit, deterministicBoolean } from './grooveHumanizer';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TransitionType = 'fill' | 'riser' | 'break' | 'silence' | 'impact' | 'build-up';

export interface SectionEnergyTensionArc {
  bar: number;
  energy: number;
  tension: number;
  density: number;
}

export interface SectionArrangementPlan {
  section: ExtendedSection;
  barStart: number;
  barLength: number;
  energyTarget: number;
  tensionTarget: number;
  densityTarget: number;
  energyArc: SectionEnergyTensionArc[];
  transitionIn: TransitionType | null;
  transitionOut: TransitionType | null;
  entranceRoles: string[];
  exitRoles: string[];
}

export interface TransitionPlan {
  fromSection: string;
  toSection: string;
  bar: number;
  transitionType: TransitionType;
  durationBars: number;
}

export interface ArrangementBlueprint {
  sections: SectionArrangementPlan[];
  transitions: TransitionPlan[];
  totalBars: number;
  genre: string;
  primaryMoment: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SECTION_ENERGY_BASE: Record<string, number> = {
  intro: 0.2,
  verse: 0.55,
  preChorus: 0.75,
  chorus: 1.0,
  bridge: 0.55,
  outro: 0.15,
  build: 0.6,
  break: 0.2,
  drop: 1.0,
  interlude: 0.3,
};

const SECTION_TENSION_BASE: Record<string, number> = {
  intro: 0.2,
  verse: 0.4,
  preChorus: 0.7,
  chorus: 0.35,
  bridge: 0.6,
  outro: 0.1,
  build: 0.85,
  break: 0.05,
  drop: 0.2,
  interlude: 0.2,
};

const SECTION_DENSITY_BASE: Record<string, number> = {
  intro: 0.2,
  verse: 0.5,
  preChorus: 0.7,
  chorus: 0.9,
  bridge: 0.45,
  outro: 0.15,
  build: 0.55,
  break: 0.1,
  drop: 0.95,
  interlude: 0.25,
};

const SECTION_ORDER_TEMPLATES: Record<string, Array<{ section: ExtendedSection; repeat: number }>> = {
  pop: [
    { section: 'intro', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'preChorus', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'preChorus', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'bridge', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
  // EDM/four-on-the-floor
  edm: [
    { section: 'intro', repeat: 1 },
    { section: 'build', repeat: 1 },
    { section: 'drop', repeat: 1 },
    { section: 'break', repeat: 1 },
    { section: 'build', repeat: 1 },
    { section: 'drop', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
  // Lofi / hip hop
  loop: [
    { section: 'intro', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'bridge', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
  // Cinematic / orchestral
  cinematic: [
    { section: 'intro', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'preChorus', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'interlude', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'preChorus', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'bridge', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
  // Jazz
  jazz: [
    { section: 'intro', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'bridge', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
  // Ambient
  ambient: [
    { section: 'intro', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
  // Bollywood / world
  bollywood: [
    { section: 'intro', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'preChorus', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'interlude', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'preChorus', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'bridge', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
  // Rock
  rock: [
    { section: 'intro', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'verse', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'bridge', repeat: 1 },
    { section: 'chorus', repeat: 1 },
    { section: 'outro', repeat: 1 },
  ],
};

const DEFAULT_TRANSITION_TYPES: Record<string, TransitionType[]> = {
  'intro→verse': ['fill', 'silence'],
  'intro→build': ['silence', 'riser'],
  'verse→chorus': ['fill', 'riser', 'build-up'],
  'verse→preChorus': ['fill', 'riser'],
  'preChorus→chorus': ['build-up', 'impact'],
  'build→drop': ['impact', 'build-up'],
  'drop→break': ['break', 'silence'],
  'break→build': ['riser', 'build-up'],
  'chorus→verse': ['break', 'silence'],
  'chorus→bridge': ['break', 'silence'],
  'chorus→outro': ['break', 'silence'],
  'bridge→chorus': ['build-up', 'riser', 'impact'],
  'bridge→outro': ['break', 'silence'],
  'chorus→interlude': ['break', 'silence'],
  'interlude→verse': ['riser', 'build-up'],
  'verse→outro': ['break', 'silence'],
};

const ROLE_PHASING: Record<string, { entrance: string[]; exit: string[] }> = {
  intro: { entrance: ['drums', 'bass'], exit: [] },
  verse: { entrance: ['harmony', 'melody'], exit: [] },
  preChorus: { entrance: ['texture'], exit: [] },
  chorus: { entrance: ['lead'], exit: [] },
  bridge: { entrance: ['texture'], exit: ['lead'] },
  build: { entrance: ['fx', 'riser'], exit: [] },
  break: { entrance: ['drums'], exit: ['harmony', 'melody', 'lead'] },
  drop: { entrance: ['lead', 'bass', 'fx'], exit: [] },
  interlude: { entrance: ['texture'], exit: ['lead', 'fx'] },
  outro: { entrance: [], exit: ['lead', 'melody', 'harmony'] },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, v));
}

function buildEnergyArc(
  section: ExtendedSection,
  barLength: number,
  energyTarget: number,
  tensionTarget: number,
  seed: string
): SectionEnergyTensionArc[] {
  const arc: SectionEnergyTensionArc[] = [];
  for (let bar = 0; bar < barLength; bar++) {
    const phase = bar / Math.max(1, barLength - 1);

    // Energy curve shape depends on section
    let energy: number;
    if (section === 'build' || section === 'preChorus') {
      energy = energyTarget * (0.3 + 0.7 * phase);
    } else if (section === 'drop' || section === 'chorus') {
      energy = energyTarget * (0.9 + 0.1 * (1 - phase));
    } else if (section === 'bridge') {
      energy = energyTarget * (0.6 + 0.4 * Math.sin(phase * Math.PI));
    } else if (section === 'intro') {
      energy = energyTarget * (0.4 + 0.6 * phase);
    } else if (section === 'outro') {
      energy = energyTarget * (1.0 - 0.8 * phase);
    } else if (section === 'break') {
      energy = energyTarget * (1.0 - 0.5 * phase);
    } else {
      energy = energyTarget * (0.7 + 0.3 * phase);
    }

    // Tension: highest at end of build/preChorus/bridge, lowest at drop/chorus/break
    let tension: number;
    if (section === 'build' || section === 'preChorus') {
      tension = tensionTarget * (0.3 + 0.7 * phase);
    } else if (section === 'drop' || section === 'chorus') {
      tension = tensionTarget * (1.0 - 0.6 * phase);
    } else if (section === 'bridge') {
      tension = tensionTarget * (0.5 + 0.5 * phase);
    } else {
      tension = tensionTarget * (0.5 + 0.5 * phase);
    }

    // Density: follows energy but with slight lag
    const baseDensity = SECTION_DENSITY_BASE[section] ?? 0.5;
    let density: number;
    if (section === 'build' || section === 'preChorus') {
      density = baseDensity * (0.3 + 0.7 * phase);
    } else if (section === 'drop' || section === 'chorus') {
      density = baseDensity;
    } else {
      density = baseDensity * (0.6 + 0.4 * phase);
    }

    arc.push({
      bar,
      energy: clamp(energy + deterministicUnit(`${seed}:energy:${bar}`) * 0.05),
      tension: clamp(tension + deterministicUnit(`${seed}:tension:${bar}`) * 0.06),
      density: clamp(density + deterministicUnit(`${seed}:density:${bar}`) * 0.05),
    });
  }
  return arc;
}

function selectTransitionType(
  fromSection: ExtendedSection,
  toSection: ExtendedSection,
  seed: string
): TransitionType {
  const key = `${fromSection}→${toSection}`;
  const options = DEFAULT_TRANSITION_TYPES[key];
  if (!options || options.length === 0) return 'fill';

  const idx = Math.floor(deterministicUnit(`${seed}:trans:${key}`) * options.length);
  return options[idx] ?? 'fill';
}

function getTemplateForGenre(genreId: string): string {
  const map: Record<string, string> = {
    lofi: 'loop',
    hiphop: 'loop',
    cinematic: 'cinematic',
    edm: 'edm',
    jazz: 'jazz',
    ambient: 'ambient',
    bollywood: 'bollywood',
    rock: 'rock',
    punjabi: 'bollywood',
    world: 'cinematic',
  };
  return map[genreId] ?? 'pop';
}

// ---------------------------------------------------------------------------
// Main factory
// ---------------------------------------------------------------------------

export function buildArrangementBlueprint(
  genreDNA: GenreDNA,
  seed: string,
  totalBarsOverride?: number
): ArrangementBlueprint {
  const genreArrangement = genreDNA.arrangement;
  const templateName = getTemplateForGenre(genreDNA.id);
  const template = SECTION_ORDER_TEMPLATES[templateName] ?? SECTION_ORDER_TEMPLATES.pop!;

  // Determine bar lengths for each section from genre DNA
  const sections: SectionArrangementPlan[] = [];
  const transitions: TransitionPlan[] = [];
  let barStart = 0;

  for (let i = 0; i < template.length; i++) {
    const { section, repeat } = template[i]!;

    // Find matching genre DNA section definition
    const dnaSection = genreArrangement.sections.find((s) => s.section === section);
    if (!dnaSection && section !== 'interlude') {
      // Use defaults if not in genre DNA
      const minBars = section === 'intro' ? 4 : section === 'outro' ? 4 : 8;
      const maxBars = section === 'intro' ? 8 : section === 'outro' ? 8 : 16;

      for (let r = 0; r < repeat; r++) {
        const barLength = minBars + Math.floor(deterministicUnit(`${seed}:bars:${section}:${i}:${r}`) * (maxBars - minBars));

        const energyTarget = SECTION_ENERGY_BASE[section] ?? 0.5;
        const tensionTarget = SECTION_TENSION_BASE[section] ?? 0.3;

        const entranceRoles = ROLE_PHASING[section]?.entrance ?? [];
        const exitRoles = ROLE_PHASING[section]?.exit ?? [];

        const energyArc = buildEnergyArc(section, barLength, energyTarget, tensionTarget, `${seed}:${section}:${i}:${r}`);

        const transitionType = selectTransitionType(section, template[i + 1]?.section ?? 'outro', `${seed}:${i}`);

        sections.push({
          section,
          barStart,
          barLength,
          energyTarget,
          tensionTarget,
          densityTarget: SECTION_DENSITY_BASE[section] ?? 0.5,
          energyArc,
          transitionIn: i > 0 ? selectTransitionType(template[i - 1]?.section ?? 'intro', section, `${seed}:prev:${i}`) : null,
          transitionOut: transitionType,
          entranceRoles,
          exitRoles,
        });

        barStart += barLength;
      }
      continue;
    }

    const dna = dnaSection ?? genreArrangement.sections[0]!;

    for (let r = 0; r < repeat; r++) {
      const minBars = dna.minBars;
      const maxBars = dna.maxBars;
      const barLength = minBars + Math.floor(deterministicUnit(`${seed}:bars:${section}:${i}:${r}`) * (maxBars - minBars));

      const energyTarget = dna.energyTarget;
      const tensionTarget = dna.tensionTarget;
      const densityTarget = dna.densityTarget;
      const energyArc = buildEnergyArc(section, barLength, energyTarget, tensionTarget, `${seed}:arc:${section}:${i}:${r}`);

      const nextSection = template[i + 1]?.section ?? 'outro';
      const prevSection = template[i - 1]?.section ?? 'intro';

      // Get transition type from genre DNA if available
      const transKey = `${section}→${nextSection}`;
      let transitionType: TransitionType = 'fill';
      if (genreArrangement.transitionTypes[transKey]) {
        const options = genreArrangement.transitionTypes[transKey]!;
        const idx = Math.floor(deterministicUnit(`${seed}:trans:${i}:${r}`) * options.length);
        transitionType = options[idx] ?? 'fill';
      }

      const entranceRoles = ROLE_PHASING[section]?.entrance ?? [];
      const exitRoles = ROLE_PHASING[section]?.exit ?? [];

      sections.push({
        section,
        barStart,
        barLength,
        energyTarget,
        tensionTarget,
        densityTarget,
        energyArc,
        transitionIn: i > 0 ? selectTransitionType(prevSection, section, `${seed}:prev:${i}:${r}`) : null,
        transitionOut: transitionType,
        entranceRoles,
        exitRoles,
      });

      barStart += barLength;
    }
  }

  // Build transition plans between sections
  for (let i = 0; i < sections.length - 1; i++) {
    const from = sections[i]!;
    const to = sections[i + 1]!;
    const transitionBar = from.barStart + from.barLength - 1;

    transitions.push({
      fromSection: from.section,
      toSection: to.section,
      bar: transitionBar,
      transitionType: selectTransitionType(from.section, to.section, `${seed}:transPlan:${i}`),
      durationBars: 1,
    });
  }

  // Determine the primary moment (highest energy section, typically first chorus or drop)
  let primaryMoment = 0;
  let maxEnergy = 0;
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i]!;
    if (s.energyTarget > maxEnergy && (s.section === 'chorus' || s.section === 'drop')) {
      maxEnergy = s.energyTarget;
      primaryMoment = s.barStart;
    }
  }

  // Scale to totalBarsOverride if provided
  if (totalBarsOverride && totalBarsOverride > 0 && barStart > 0) {
    const scale = totalBarsOverride / barStart;
    let newBarStart = 0;
    for (const s of sections) {
      s.barStart = newBarStart;
      s.barLength = Math.max(2, Math.round(s.barLength * scale));
      // Rebuild energy arc with new bar length
      s.energyArc = buildEnergyArc(s.section, s.barLength, s.energyTarget, s.tensionTarget, `${seed}:rescale:${s.section}`);
      newBarStart += s.barLength;
    }
    barStart = newBarStart;
  }

  return {
    sections,
    transitions,
    totalBars: barStart,
    genre: genreDNA.id,
    primaryMoment,
  };
}

// ---------------------------------------------------------------------------
// Section query utilities
// ---------------------------------------------------------------------------

export function getSectionAtBar(blueprint: ArrangementBlueprint, bar: number): SectionArrangementPlan | null {
  for (const section of blueprint.sections) {
    if (bar >= section.barStart && bar < section.barStart + section.barLength) {
      return section;
    }
  }
  return null;
}

export function getEnergyAtBar(blueprint: ArrangementBlueprint, bar: number): number {
  const section = getSectionAtBar(blueprint, bar);
  if (!section) return 0.5;
  const localBar = bar - section.barStart;
  const point = section.energyArc[localBar];
  return point?.energy ?? section.energyTarget;
}

export function getTensionAtBar(blueprint: ArrangementBlueprint, bar: number): number {
  const section = getSectionAtBar(blueprint, bar);
  if (!section) return 0.3;
  const localBar = bar - section.barStart;
  const point = section.energyArc[localBar];
  return point?.tension ?? section.tensionTarget;
}

export function getDensityAtBar(blueprint: ArrangementBlueprint, bar: number): number {
  const section = getSectionAtBar(blueprint, bar);
  if (!section) return 0.5;
  const localBar = bar - section.barStart;
  const point = section.energyArc[localBar];
  return point?.density ?? section.densityTarget;
}

// ---------------------------------------------------------------------------
// Section role phasing
// ---------------------------------------------------------------------------

export function getRolesForSection(
  blueprint: ArrangementBlueprint,
  sectionIndex: number
): { active: string[]; entries: string[]; exits: string[] } {
  const section = blueprint.sections[sectionIndex];
  if (!section) return { active: [], entries: [], exits: [] };

  // Accumulate active roles from all previous sections (roles persist once introduced)
  const allActive = new Set<string>();
  for (let i = 0; i <= sectionIndex; i++) {
    const s = blueprint.sections[i]!;
    const entranceRoles = ROLE_PHASING[s.section]?.entrance ?? [];
    for (const role of entranceRoles) {
      allActive.add(role);
    }
    const exitRoles = ROLE_PHASING[s.section]?.exit ?? [];
    for (const role of exitRoles) {
      allActive.delete(role);
    }
  }

  return {
    active: [...allActive],
    entries: ROLE_PHASING[section.section]?.entrance ?? [],
    exits: ROLE_PHASING[section.section]?.exit ?? [],
  };
}
