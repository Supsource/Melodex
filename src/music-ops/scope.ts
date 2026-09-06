import type { ArrangementSection, MusicProject, Track } from '../common/types';
import { tracksMatchingRole } from './notes';
import type { BarRange, EditScope, MusicalConstraint } from './types';

export function sectionBarRange(project: MusicProject, sectionType?: string, sectionId?: string): BarRange | undefined {
  const section = project.arrangement.find((entry) => (
    (sectionId && entry.id === sectionId) ||
    (sectionType && entry.type === sectionType)
  ));
  if (!section) {
    return undefined;
  }
  return { startBar: section.startBar, endBar: section.startBar + section.length };
}

export function resolveScopeBarRange(project: MusicProject, scope: EditScope): BarRange | undefined {
  if (scope.barRange) {
    return scope.barRange;
  }
  if (scope.sectionIds && scope.sectionIds.length > 0) {
    return mergeRanges(scope.sectionIds.map((id) => sectionBarRange(project, undefined, id)).filter(Boolean) as BarRange[]);
  }
  if (scope.sectionTypes && scope.sectionTypes.length > 0) {
    return mergeRanges(
      scope.sectionTypes
        .map((type) => sectionBarRange(project, type))
        .filter(Boolean) as BarRange[]
    );
  }
  return undefined;
}

function mergeRanges(ranges: BarRange[]): BarRange | undefined {
  if (ranges.length === 0) {
    return undefined;
  }
  return {
    startBar: Math.min(...ranges.map((range) => range.startBar)),
    endBar: Math.max(...ranges.map((range) => range.endBar))
  };
}

export function resolveScopeTracks(project: MusicProject, scope: EditScope): Track[] {
  if (scope.trackIds && scope.trackIds.length > 0) {
    return project.tracks.filter((track) => scope.trackIds!.includes(track.id));
  }
  if (scope.roles && scope.roles.length > 0) {
    const found = scope.roles.flatMap((role) => tracksMatchingRole(project, role));
    const seen = new Set<string>();
    return found.filter((track) => {
      if (seen.has(track.id)) return false;
      seen.add(track.id);
      return true;
    });
  }
  return [...project.tracks];
}

export function currentUserRequestText(prompt: string): string {
  const marker = 'Current user request:\n';
  const index = prompt.lastIndexOf(marker);
  return (index >= 0 ? prompt.slice(index + marker.length) : prompt).trim();
}

export function inferSectionTypeFromPrompt(prompt: string): ArrangementSection | undefined {
  const t = currentUserRequestText(prompt).toLowerCase();
  if (/\bintro\b/.test(t)) return 'intro';
  if (/\bverse\b/.test(t)) return 'verse';
  if (/\bchorus\b|\bhook\b|\bdrop\b/.test(t)) return 'chorus';
  if (/\bbridge\b/.test(t)) return 'bridge';
  if (/\boutro\b/.test(t)) return 'outro';
  if (/\bbuild\b/.test(t)) return 'build';
  if (/\bbreak\b/.test(t)) return 'break';
  return undefined;
}

export function parseBarRangeFromPrompt(prompt: string): BarRange | undefined {
  const text = currentUserRequestText(prompt).toLowerCase();
  const matches = [...text.matchAll(/\bbars?\s+(\d+)\s*\W+\s*(\d+)\b/gi)];
  const match = matches[matches.length - 1];
  if (!match) {
    return undefined;
  }
  const startBar = Number(match[1]);
  const lastInclusive = Number(match[2]);
  if (startBar >= 1 && lastInclusive >= startBar) {
    return { startBar, endBar: lastInclusive + 1 };
  }
  return undefined;
}

export function unionConstraints(base: MusicalConstraint[], extra: MusicalConstraint[]): MusicalConstraint[] {
  const out = [...base];
  for (const item of extra) {
    const exists = out.some((candidate) => (
      candidate.type === item.type &&
      candidate.trackId === item.trackId &&
      candidate.sectionId === item.sectionId &&
      candidate.sectionType === item.sectionType &&
      candidate.role === item.role &&
      JSON.stringify(candidate.barRange) === JSON.stringify(item.barRange)
    ));
    if (!exists) {
      out.push(item);
    }
  }
  return out;
}
