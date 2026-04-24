import { findSectionAtBar, normalizeArrangement } from './project';
import { defaultClipEnergyFromSection } from './timelineRoles';
import type { TimelineValidationIssue } from './timelineValidation';
import { getTrackClips } from './tracks';
import type { MusicProject, Section } from './types';

const DRUMISH = new Set([
  'drums',
  'kick',
  'snare',
  'hihat',
  'clap',
  'percussion'
]);

function friendlyFromIssue(issue: TimelineValidationIssue): string {
  if (issue.code === 'multiple_bass') {
    return 'Bass and sub bass are stepping on each other in one section — try muting one or simplifying the part.';
  }
  if (issue.code === 'same_role_overlap') {
    return 'Two parts in the same role overlap here — consider nudging one in time or thinning the arrangement.';
  }
  return '';
}

function averageSectionEnergy(project: MusicProject, section: Section): number {
  let sum = 0;
  let n = 0;
  for (const track of project.tracks) {
    for (const clip of getTrackClips(track)) {
      const sec = findSectionAtBar(project, clip.startBar);
      if (sec?.id !== section.id) {
        continue;
      }
      const e = typeof clip.energy === 'number' ? clip.energy : defaultClipEnergyFromSection(clip.section);
      sum += e;
      n += 1;
    }
  }
  return n > 0 ? sum / n : defaultClipEnergyFromSection(section.type);
}

function introHasRhythm(project: MusicProject, intro: Section): boolean {
  const end = intro.startBar + intro.length;
  for (const track of project.tracks) {
    if (!DRUMISH.has(track.type)) {
      continue;
    }
    for (const clip of getTrackClips(track)) {
      const clipEnd = clip.startBar + clip.lengthBars;
      if (clipEnd > intro.startBar && clip.startBar < end && clip.notes.length > 0) {
        return true;
      }
    }
  }
  return false;
}

export function buildTimelineSuggestions(
  project: MusicProject,
  validationIssues: TimelineValidationIssue[]
): string[] {
  const suggestions: string[] = [];
  const seen = new Set<string>();

  const add = (line: string) => {
    if (line && !seen.has(line)) {
      seen.add(line);
      suggestions.push(line);
    }
  };

  for (const issue of validationIssues) {
    const line = friendlyFromIssue(issue);
    if (line) {
      add(line);
    }
  }

  const sections = normalizeArrangement(project);
  const intro = sections.find((s) => s.type === 'intro');
  const verse = sections.find((s) => s.type === 'verse');
  const chorus = sections.find((s) => s.type === 'chorus');

  if (intro && !introHasRhythm(project, intro)) {
    add('Intro has almost no rhythmic foundation — a light hat or shaker could anchor the entrance.');
  }

  if (verse && chorus) {
    const ev = averageSectionEnergy(project, verse);
    const ec = averageSectionEnergy(project, chorus);
    if (Math.abs(ec - ev) < 0.08) {
      add('Chorus energy is close to the verse — try lifting drums or harmony in the chorus for more lift.');
    }
  }

  return suggestions;
}
