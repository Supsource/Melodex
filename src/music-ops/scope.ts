import type { ArrangementSection, MusicProject, Track } from '../common/types';
import { tracksMatchingRole } from './notes';
import type { BarRange, EditScope, MusicalConstraint } from './types';

export function normalizeArrangementSection(value?: string): ArrangementSection | undefined {
  if (!value) {
    return undefined;
  }
  const token = value.toLowerCase().replace(/[_-]+/g, ' ').replace(/^the\s+/, '').trim();
  if (token === 'intro') return 'intro';
  if (token === 'verse') return 'verse';
  if (token === 'chorus' || token === 'hook' || token === 'drop') return 'chorus';
  if (token === 'bridge') return 'bridge';
  if (token === 'outro') return 'outro';
  if (token === 'build') return 'build';
  if (token === 'break') return 'break';
  return undefined;
}

export function sectionBarRange(project: MusicProject, sectionType?: string, sectionId?: string): BarRange | undefined {
  const wantedId = sectionId?.trim();
  if (wantedId) {
    const byId = project.arrangement.find((entry) => entry.id === wantedId);
    if (byId) {
      return { startBar: byId.startBar, endBar: byId.startBar + byId.length };
    }
  }
  const wantedType = normalizeArrangementSection(sectionType);
  if (!wantedType) {
    return undefined;
  }
  const byType = project.arrangement.find((entry) => entry.type === wantedType);
  if (!byType) {
    return undefined;
  }
  return { startBar: byType.startBar, endBar: byType.startBar + byType.length };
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

function stripMatchedTrackNames(text: string, project: MusicProject): string {
  let next = ` ${text} `;
  const names = project.tracks
    .map((track) => track.name.trim().toLowerCase())
    .filter((name) => name.length >= 3)
    .sort((left, right) => right.length - left.length);
  for (const name of names) {
    if (next.includes(name)) {
      next = next.split(name).join(' ');
    }
  }
  return next.replace(/\s+/g, ' ').trim();
}

export function inferSectionTypeFromPrompt(prompt: string, project?: MusicProject): ArrangementSection | undefined {
  let t = currentUserRequestText(prompt).toLowerCase();
  if (project) {
    t = stripMatchedTrackNames(t, project);
  }
  if (/\bintro\b/.test(t)) return 'intro';
  if (/\bverse\b/.test(t)) return 'verse';
  if (/\bchorus\b|\bhook\b|\bdrop\b/.test(t)) return 'chorus';
  if (/\bbridge\b/.test(t)) return 'bridge';
  if (/\boutro\b/.test(t)) return 'outro';
  if (/\bbuild\b/.test(t)) return 'build';
  if (/\bbreak\b/.test(t)) return 'break';
  return undefined;
}

/** Inclusive end becomes exclusive `endBar`. Omitted `startBar` means keep the host clip start. */
export interface ParsedBarExtent {
  startBar?: number;
  endBar: number;
}

export function parseClipExtentFromPrompt(prompt: string): ParsedBarExtent | undefined {
  const text = currentUserRequestText(prompt).toLowerCase();

  const barsMatches = [...text.matchAll(/\bbars?\s+(\d+)\s*\W+\s*(\d+)\b/gi)];
  const bars = barsMatches[barsMatches.length - 1];
  if (bars) {
    const startBar = Number(bars[1]);
    const lastInclusive = Number(bars[2]);
    if (startBar >= 1 && lastInclusive >= startBar) {
      return { startBar, endBar: lastInclusive + 1 };
    }
  }

  const fromToMatches = [...text.matchAll(/\bfrom\s+(?:bar\s+)?(\d+)\s+(?:to|till|until|through)\s+(?:bar\s+)?(\d+)\b/gi)];
  const fromTo = fromToMatches[fromToMatches.length - 1];
  if (fromTo) {
    const startBar = Number(fromTo[1]);
    const lastInclusive = Number(fromTo[2]);
    if (startBar >= 1 && lastInclusive >= startBar) {
      return { startBar, endBar: lastInclusive + 1 };
    }
  }

  const tillMatches = [
    ...text.matchAll(/\b(?:till|until|through)\s+(?:bar\s+)?(\d+)\b/gi),
    ...text.matchAll(/\bto\s+bar\s+(\d+)\b/gi)
  ];
  const till = tillMatches[tillMatches.length - 1];
  if (till) {
    const lastInclusive = Number(till[1]);
    if (lastInclusive >= 1) {
      return { endBar: lastInclusive + 1 };
    }
  }

  return undefined;
}

export function parseBarRangeFromPrompt(prompt: string): BarRange | undefined {
  const extent = parseClipExtentFromPrompt(prompt);
  if (!extent) {
    return undefined;
  }
  return { startBar: extent.startBar ?? 1, endBar: extent.endBar };
}

export function matchTrackFromPrompt(project: MusicProject, prompt: string): Track | undefined {
  const text = currentUserRequestText(prompt).toLowerCase();
  if (!text) {
    return undefined;
  }
  const scored = project.tracks.map((track) => {
    const name = track.name.trim().toLowerCase();
    let score = 0;
    if (name && text.includes(name)) {
      score = 100;
    } else {
      const tokens = name.split(/\s+/).filter((token) => token.length > 2);
      const hits = tokens.filter((token) => text.includes(token)).length;
      if (tokens.length > 0 && hits === tokens.length) {
        score = 80;
      } else if (hits >= 2) {
        score = 50;
      }
    }
    const typeLabel = track.type.replace(/_/g, ' ');
    if (typeLabel.length > 2 && text.includes(typeLabel)) {
      score += 5;
    }
    return { track, score };
  }).filter((entry) => entry.score >= 50)
    .sort((left, right) => right.score - left.score);
  return scored[0]?.track;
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
      JSON.stringify(candidate.barRange) === JSON.stringify(item.barRange) &&
      JSON.stringify(candidate.clipIds ?? []) === JSON.stringify(item.clipIds ?? [])
    ));
    if (!exists) {
      out.push(item);
    }
  }
  return out;
}
