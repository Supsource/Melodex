import { isSitarTrack, promptMentionsSitar } from '../music/generators/sitar';
import type { MusicProject, Track } from '../common/types';
import { inferSectionTypeFromPrompt, parseBarRangeFromPrompt, sectionBarRange, currentUserRequestText } from './scope';
import { tracksMatchingRole } from './notes';
import type { BarRange, MusicalChangeSpec, MusicalEditProposal } from './types';

function findSitarTrack(project: MusicProject): Track | undefined {
  return project.tracks.find((track) => isSitarTrack(track));
}

function arrangementBarRange(project: MusicProject): BarRange | undefined {
  if (project.arrangement.length === 0) {
    const duration = project.durationBars ?? 0;
    return duration > 0 ? { startBar: 1, endBar: duration + 1 } : undefined;
  }
  const startBar = Math.min(...project.arrangement.map((section) => section.startBar));
  const endBar = Math.max(...project.arrangement.map((section) => section.startBar + section.length));
  if (!(endBar > startBar)) {
    return undefined;
  }
  return { startBar, endBar };
}

function barRangeFromProposal(
  proposal: MusicalEditProposal,
  project: MusicProject,
  prompt: string
): BarRange | undefined {
  const parsed = parseBarRangeFromPrompt(prompt);
  if (parsed) {
    return parsed;
  }
  const sectionType = inferSectionTypeFromPrompt(prompt, project);
  if (sectionType) {
    const sectionRange = sectionBarRange(project, sectionType);
    if (sectionRange) {
      return sectionRange;
    }
  }
  const fromChange = proposal.changes.find((change) => change.barRange)?.barRange;
  if (fromChange) {
    return fromChange;
  }
  if (proposal.scope.barRange) {
    return proposal.scope.barRange;
  }
  return arrangementBarRange(project);
}

function sitarCreateChange(barRange: BarRange | undefined): MusicalChangeSpec {
  return {
    kind: 'generatePattern',
    targetMode: 'create',
    trackType: 'sitar',
    trackName: 'Sitar',
    instrumentId: 'sitar',
    patternType: 'ostinato',
    subdivision: '8th',
    ...(barRange ? { barRange } : {}),
  };
}

function sitarReuseChange(trackId: string, barRange: BarRange | undefined, density?: 'busier' | 'sparser'): MusicalChangeSpec {
  return {
    kind: 'generatePattern',
    targetMode: 'reuse',
    trackId,
    trackType: 'sitar',
    trackName: 'Sitar',
    instrumentId: 'sitar',
    patternType: 'ostinato',
    subdivision: density === 'busier' ? '16th' : density === 'sparser' ? 'quarter' : '8th',
    ...(density ? { density } : {}),
    ...(barRange ? { barRange } : {}),
  };
}

function isAddSitarPrompt(text: string): boolean {
  return /\b(add(?:ing)?|put|create|insert)\b/i.test(text);
}

function isRemoveSitarPrompt(text: string): boolean {
  return /\b(remove|delete|mute)\b/i.test(text);
}

function replaceVictimName(text: string): string | undefined {
  const match = text.match(/\breplace\s+(?:the\s+)?([a-z0-9 \-]+?)\s+with\s+sitar\b/i);
  const name = match?.[1]?.trim();
  return name && name.length > 0 ? name : undefined;
}

function densityForSitarPrompt(text: string): 'busier' | 'sparser' | undefined {
  if (/\bless busy|sparser|less dense|thin(ner)?\b/i.test(text)) {
    return 'sparser';
  }
  if (/\bmore catchy|more interesting|more emotional|more hooky|busier|more busy\b/i.test(text)) {
    return 'busier';
  }
  return undefined;
}

function findReplaceVictim(project: MusicProject, name: string): Track | undefined {
  const lowered = name.toLowerCase();
  const exact = project.tracks.find((track) => track.name.trim().toLowerCase() === lowered && !isSitarTrack(track));
  if (exact) {
    return exact;
  }
  if (lowered === 'lead' || lowered === 'melody' || lowered === 'hook') {
    return tracksMatchingRole(project, 'melody').find((track) => !isSitarTrack(track));
  }
  return project.tracks.find((track) => track.name.toLowerCase().includes(lowered) && !isSitarTrack(track));
}

/**
 * Studio planner often maps "sitar melody" → trackType lead. Force instrument identity
 * sitar (role may still be lead) before compile/apply.
 */
export function ensureSitarProposal(
  proposal: MusicalEditProposal,
  project: MusicProject,
  prompt: string
): MusicalEditProposal {
  const text = currentUserRequestText(prompt);
  if (!promptMentionsSitar(text)) {
    return proposal;
  }

  const existing = findSitarTrack(project);
  const barRange = barRangeFromProposal(proposal, project, text);
  const incoming = proposal.changes;
  let changes: MusicalChangeSpec[] = incoming;

  const victimName = replaceVictimName(text);
  if (victimName) {
    const victim = findReplaceVictim(project, victimName);
    const next: MusicalChangeSpec[] = [];
    if (victim) {
      next.push({ kind: 'removeTrack', trackId: victim.id });
    }
    if (existing) {
      next.push(sitarReuseChange(existing.id, barRange));
    } else {
      next.push(sitarCreateChange(barRange));
    }
    changes = next;
  } else if (isRemoveSitarPrompt(text)) {
    if (existing) {
      changes = [{ kind: 'removeTrack', trackId: existing.id }];
    }
  } else if (existing && !isAddSitarPrompt(text)) {
    changes = [sitarReuseChange(existing.id, barRange, densityForSitarPrompt(text))];
  } else if (existing && isAddSitarPrompt(text)) {
    changes = [sitarReuseChange(existing.id, barRange)];
  } else {
    changes = [sitarCreateChange(barRange)];
  }

  const scope = { ...proposal.scope };
  if (existing && changes.some((change) => change.trackId === existing.id)) {
    scope.trackIds = [existing.id];
  } else {
    delete scope.trackIds;
  }
  const sectionType = inferSectionTypeFromPrompt(text, project);
  const sectionRange = sectionType ? sectionBarRange(project, sectionType) : undefined;
  if (sectionType && sectionRange) {
    scope.sectionTypes = [sectionType];
    scope.barRange = sectionRange;
  }

  const constraints = (proposal.constraints ?? []).flatMap((constraint) => {
    if (constraint.type === 'ONLY_CHANGE_TRACK') {
      return existing && constraint.trackId === existing.id ? [constraint] : [];
    }
    if (constraint.type === 'ONLY_CHANGE_SECTION') {
      const range = constraint.barRange
        ?? sectionBarRange(project, constraint.sectionType ?? sectionType, constraint.sectionId)
        ?? sectionRange
        ?? barRange;
      if (!range) {
        return [];
      }
      return [{ type: 'ONLY_CHANGE_BARS' as const, barRange: range }];
    }
    return [constraint];
  });

  console.log('[SitarProposal] rewrite', JSON.stringify({
    prompt: text,
    before: incoming,
    after: changes,
    constraints,
  }));

  return {
    ...proposal,
    scope,
    constraints,
    changes,
  };
}
