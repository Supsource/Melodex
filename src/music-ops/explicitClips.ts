import type { ExplicitClipContext } from '../common/musicalContext';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MusicProject } from '../common/types';
import { currentUserRequestText, matchTrackFromPrompt } from './scope';
import type { MusicalChangeKind, MusicalChangeSpec, MusicalEditProposal } from './types';

const LOCAL_CHANGE_KINDS = new Set<MusicalChangeKind>([
  'changeHarmony',
  'changeDensity',
  'changeVelocity',
  'transpose',
  'modifyNotes',
  'addNotes',
  'removeNotes',
  'replaceNotes',
  'generatePattern',
  'humanizeTiming',
  'changeDuration',
  'resizeClip'
]);

const GLOBAL_CHANGE_KINDS = new Set<MusicalChangeKind>([
  'setTempo',
  'setKey',
  'addTrack',
  'removeTrack',
  'modifySection',
  'setInstrumentation',
  'addCounterMelody'
]);

export function isLocalMusicalChangeKind(kind: MusicalChangeKind): boolean {
  return LOCAL_CHANGE_KINDS.has(kind);
}

export function promptIsGlobalCommand(prompt: string): boolean {
  const text = currentUserRequestText(prompt).toLowerCase();
  if (!text) {
    return false;
  }
  if (/\b(tempo|bpm)\b/.test(text)) {
    return true;
  }
  if (/\bchange(?:\s+the)?\s+key\b/.test(text) || /\bset(?:\s+the)?\s+key\b/.test(text) || /\bkey to\b/.test(text)) {
    return true;
  }
  if (/\badd\b/.test(text) && /\b(new\s+)?([a-z]+\s+)?track\b/.test(text)) {
    return true;
  }
  return false;
}

export function liveExplicitClips(
  project: MusicProject,
  clips: readonly ExplicitClipContext[]
): ExplicitClipContext[] {
  const live: ExplicitClipContext[] = [];
  for (const item of clips) {
    const track = project.tracks.find((row) => row.id === item.trackId);
    const clip = track ? getTrackClips(track).find((row) => row.id === item.clipId) : undefined;
    if (!track || !clip) {
      continue;
    }
    const startBar = getClipStartBar(clip);
    const endBar = startBar + Math.max(1, getClipLength(clip));
    live.push({
      clipId: clip.id,
      trackId: track.id,
      trackName: track.name,
      startBar,
      endBar,
      ...(clip.section ? { section: clip.section } : {})
    });
  }
  return live;
}

function boundChangeForClip(change: MusicalChangeSpec, clip: ExplicitClipContext): MusicalChangeSpec {
  const barRange = { startBar: clip.startBar, endBar: clip.endBar };
  if (change.kind === 'generatePattern') {
    return {
      ...change,
      clipId: clip.clipId,
      trackId: clip.trackId,
      barRange,
      targetMode: 'reuse'
    };
  }
  return {
    ...change,
    clipId: clip.clipId,
    trackId: clip.trackId,
    barRange
  };
}

function clipsForChange(change: MusicalChangeSpec, clips: ExplicitClipContext[]): ExplicitClipContext[] {
  if (change.clipId) {
    const named = clips.filter((clip) => clip.clipId === change.clipId);
    if (named.length > 0) {
      return named;
    }
  }
  if (change.trackId) {
    const onTrack = clips.filter((clip) => clip.trackId === change.trackId);
    if (onTrack.length > 0) {
      return onTrack;
    }
  }
  return clips;
}

export function bindProposalToExplicitClips(
  prompt: string,
  proposal: MusicalEditProposal,
  explicitClips: readonly ExplicitClipContext[],
  project: MusicProject
): MusicalEditProposal {
  if (explicitClips.length === 0) {
    return proposal;
  }

  const namedTrack = matchTrackFromPrompt(project, prompt);
  if (namedTrack && !explicitClips.some((clip) => clip.trackId === namedTrack.id)) {
    return proposal;
  }

  const localChanges = proposal.changes.filter((change) => isLocalMusicalChangeKind(change.kind));
  const globalChanges = proposal.changes.filter((change) => GLOBAL_CHANGE_KINDS.has(change.kind));
  if (localChanges.length === 0) {
    return proposal;
  }
  if (promptIsGlobalCommand(prompt) && localChanges.length === 0) {
    return proposal;
  }

  const boundLocal: MusicalChangeSpec[] = [];
  for (const change of localChanges) {
    const targets = clipsForChange(change, [...explicitClips]);
    for (const clip of targets) {
      boundLocal.push(boundChangeForClip(change, clip));
    }
  }

  if (boundLocal.length === 0) {
    return proposal;
  }

  const trackIds = [...new Set(explicitClips.map((clip) => clip.trackId))];
  const clipIds = explicitClips.map((clip) => clip.clipId);
  const constraints = [...(proposal.constraints ?? [])].filter((constraint) => constraint.type !== 'ONLY_CHANGE_CLIPS');
  constraints.push({ type: 'ONLY_CHANGE_CLIPS', clipIds });

  const ranges = explicitClips.map((clip) => ({ startBar: clip.startBar, endBar: clip.endBar }));
  const scope = {
    ...proposal.scope,
    trackIds,
    barRange: {
      startBar: Math.min(...ranges.map((range) => range.startBar)),
      endBar: Math.max(...ranges.map((range) => range.endBar))
    }
  };

  return {
    ...proposal,
    scope,
    constraints,
    changes: [...globalChanges, ...boundLocal]
  };
}
