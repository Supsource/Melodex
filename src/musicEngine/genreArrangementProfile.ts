import type { ArrangementSection, TrackContinuityTier } from '../common/types';

export interface SectionArrangementRule {
  activeRoles: string[];
  density: number;
  introduceRoles?: string[];
}

export interface GenreArrangementProfile {
  intro: SectionArrangementRule;
  verse: SectionArrangementRule;
  chorus: SectionArrangementRule;
  bridge?: SectionArrangementRule;
  outro?: SectionArrangementRule;
}

export const LOFI_ARRANGEMENT: GenreArrangementProfile = {
  intro: {
    activeRoles: ['foundation'],
    density: 0.2
  },
  verse: {
    activeRoles: ['foundation', 'rhythm'],
    density: 0.5
  },
  chorus: {
    activeRoles: ['foundation', 'rhythm', 'lead'],
    density: 0.7
  },
  bridge: {
    activeRoles: ['foundation', 'rhythm'],
    density: 0.45
  },
  outro: {
    activeRoles: ['foundation'],
    density: 0.25
  }
};

export const PUNJABI_ARRANGEMENT: GenreArrangementProfile = {
  intro: {
    activeRoles: ['rhythm'],
    density: 0.4
  },
  verse: {
    activeRoles: ['rhythm', 'foundation'],
    density: 0.8,
    introduceRoles: ['foundation']
  },
  chorus: {
    activeRoles: ['rhythm', 'foundation', 'lead'],
    density: 1.0,
    introduceRoles: ['lead']
  },
  bridge: {
    activeRoles: ['rhythm', 'foundation'],
    density: 0.75
  },
  outro: {
    activeRoles: ['rhythm', 'foundation'],
    density: 0.5
  }
};

export function getGenreArrangement(genreId: string): GenreArrangementProfile {
  switch (genreId) {
    case 'punjabi':
      return PUNJABI_ARRANGEMENT;
    case 'lofi':
    default:
      return LOFI_ARRANGEMENT;
  }
}

export function resolveSectionRule(profile: GenreArrangementProfile, section: ArrangementSection): SectionArrangementRule {
  switch (section) {
    case 'intro':
      return profile.intro;
    case 'verse':
      return profile.verse;
    case 'chorus':
      return profile.chorus;
    case 'bridge':
      return profile.bridge ?? profile.verse;
    case 'outro':
      return profile.outro ?? profile.verse;
    case 'build':
      return profile.chorus;
    case 'break':
      return profile.bridge ?? profile.verse;
    default:
      return profile.verse;
  }
}

export function isTierActiveInGenreSection(
  profile: GenreArrangementProfile,
  section: ArrangementSection,
  tier: TrackContinuityTier
): boolean {
  const rule = resolveSectionRule(profile, section);
  return rule.activeRoles.includes(tier);
}
