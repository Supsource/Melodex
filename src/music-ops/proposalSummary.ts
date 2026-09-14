import type { MusicProject } from '../common/types';
import type { AffectedEditRegions, MusicalConstraint, MusicalEditProposal, MusicalMutation } from './types';

export interface ProposalChangingItem {
  trackId: string;
  trackName: string;
  description: string;
}

export interface ProposalCardSummary {
  title: string;
  explanation?: string;
  changing: ProposalChangingItem[];
  scope: string[];
  keeping: string[];
  clipsAffected: number;
  tracksAffected: number;
}

/** Describes executed ops only. Does not map natural language to operations. */
export function describeExecutedMutation(mutation: MusicalMutation): string | null {
  switch (mutation.type) {
    case 'changeVelocity':
      return mutation.delta >= 0 ? `Velocity +${mutation.delta}` : `Velocity ${mutation.delta}`;
    case 'modifyNotes': {
      const parts: string[] = [];
      if (typeof mutation.timingHumanizeTicks === 'number' && mutation.timingHumanizeTicks > 0) {
        parts.push(`Timing ±${mutation.timingHumanizeTicks} ticks`);
      }
      if (typeof mutation.durationScale === 'number') {
        parts.push(`Duration ×${mutation.durationScale}`);
      }
      if (typeof mutation.velocityDelta === 'number') {
        parts.push(mutation.velocityDelta >= 0 ? `Velocity +${mutation.velocityDelta}` : `Velocity ${mutation.velocityDelta}`);
      }
      if (typeof mutation.semitones === 'number') {
        parts.push(mutation.semitones >= 0 ? `Pitch +${mutation.semitones}` : `Pitch ${mutation.semitones}`);
      }
      return parts.length > 0 ? parts.join(', ') : 'Note changes';
    }
    case 'changeDensity':
      return mutation.mode === 'sparser' ? 'Thinner texture' : 'Busier texture';
    case 'changeHarmony':
      return mutation.intent ? `Harmony ${mutation.intent}` : 'Harmony change';
    case 'transpose':
      return mutation.semitones >= 0 ? `Pitch +${mutation.semitones}` : `Pitch ${mutation.semitones}`;
    case 'addNotes':
    case 'addCounterMelody':
    case 'addTrack':
      return 'Added musical layer';
    case 'generatePattern':
      return mutation.createTrack ? 'Added musical layer' : 'Rewritten figure';
    case 'setInstrumentation':
      return 'Changed instrument';
    case 'removeNotes':
      return 'Thinned material';
    case 'replaceNotes':
      return 'Rewritten notes';
    case 'removeTrack':
      return 'Removed layer';
    case 'setTempo':
      return 'Tempo change';
    case 'setKey':
      return 'Key change';
    case 'resizeClip':
      return `Clip length bars ${mutation.barRange.startBar}–${mutation.barRange.endBar - 1}`;
    default:
      return null;
  }
}

export function buildProposalCardSummary(
  project: MusicProject,
  proposedProject: MusicProject,
  proposal: MusicalEditProposal,
  mutations: MusicalMutation[],
  affected: AffectedEditRegions,
  requestTitle?: string
): ProposalCardSummary {
  const nameFor = (trackId: string): string => {
    return proposedProject.tracks.find((track) => track.id === trackId)?.name
      ?? project.tracks.find((track) => track.id === trackId)?.name
      ?? trackId;
  };

  const byTrack = new Map<string, string[]>();
  for (const mutation of mutations) {
    const description = describeExecutedMutation(mutation);
    if (!description) {
      continue;
    }
    const trackId = 'trackId' in mutation && typeof mutation.trackId === 'string'
      ? mutation.trackId
      : mutation.type === 'addCounterMelody'
        ? (mutation.destTrackId ?? mutation.sourceTrackId)
        : undefined;
    if (!trackId) {
      continue;
    }
    if (
      !affected.trackIds.includes(trackId)
      && mutation.type !== 'addTrack'
      && mutation.type !== 'generatePattern'
      && mutation.type !== 'addCounterMelody'
    ) {
      continue;
    }
    const labels = byTrack.get(trackId) ?? [];
    if (!labels.includes(description)) {
      labels.push(description);
    }
    byTrack.set(trackId, labels);
  }

  for (const trackId of affected.trackIds) {
    if (!byTrack.has(trackId)) {
      byTrack.set(trackId, ['Note changes']);
    }
  }

  const changing: ProposalChangingItem[] = [...byTrack.entries()].map(([trackId, labels]) => ({
    trackId,
    trackName: nameFor(trackId),
    description: labels.join(' · ')
  }));

  const scope: string[] = [];
  for (const type of proposal.scope.sectionTypes ?? []) {
    scope.push(type.charAt(0).toUpperCase() + type.slice(1));
  }
  for (const id of affected.sectionIds) {
    const section = project.arrangement.find((entry) => entry.id === id);
    if (section && !scope.some((label) => label.toLowerCase() === section.type)) {
      scope.push(section.type.charAt(0).toUpperCase() + section.type.slice(1));
    }
  }
  if (affected.barRange) {
    scope.push(`Bars ${affected.barRange.startBar}–${affected.barRange.endBar - 1}`);
  }

  const keeping = proposal.constraints
    .filter((constraint) => constraint.type.startsWith('KEEP_'))
    .map((constraint) => keepLabel(constraint))
    .filter((label, index, all) => all.indexOf(label) === index);

  const scopedTypes = new Set(proposal.scope.sectionTypes ?? []);
  if (scopedTypes.size > 0) {
    for (const section of project.arrangement) {
      if (scopedTypes.has(section.type)) {
        continue;
      }
      const label = section.type.charAt(0).toUpperCase() + section.type.slice(1);
      if (!keeping.includes(label)) {
        keeping.push(label);
      }
    }
  }

  const title = (requestTitle?.trim() || proposal.intent || proposal.explanation).trim();
  const explanation = proposal.explanation.trim();

  return {
    title,
    ...(explanation && explanation !== title ? { explanation } : {}),
    changing,
    scope,
    keeping,
    clipsAffected: affected.clipIds.length,
    tracksAffected: changing.length
  };
}

function keepLabel(constraint: MusicalConstraint): string {
  switch (constraint.type) {
    case 'KEEP_MELODY':
      return 'Lead melody';
    case 'KEEP_BASS':
      return 'Bass';
    case 'KEEP_HARMONY':
      return 'Harmony';
    case 'KEEP_RHYTHM':
      return 'Rhythm';
    case 'KEEP_TEMPO':
      return 'Tempo';
    case 'KEEP_KEY':
      return 'Key';
    case 'KEEP_STRUCTURE':
      return 'Song structure';
    case 'KEEP_TRACK':
      return 'Protected track';
    case 'KEEP_SECTION':
      return 'Protected section';
    case 'KEEP_NOTES':
      return 'Protected notes';
    default:
      return constraint.type;
  }
}
