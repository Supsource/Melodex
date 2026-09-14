import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { Clip, MusicProject, Track } from '../common/types';
import {
  currentUserRequestText,
  matchTrackFromPrompt,
  parseClipExtentFromPrompt
} from './scope';
import type { BarRange, MusicalChangeSpec, MusicalEditProposal } from './types';

const EXTEND_REQUEST = /(?:\bmake\b.{0,80}\blong(?:er)?\b|\blong(?:er)?\s+(?:till|until|through|from|to)\b|\bextend\b.{0,40}\b(?:to|till|until|through)\b|\bstretch\b.{0,40}\b(?:to|till|until|through)\b|\blengthen\b)/i;

export function isClipExtendRequest(prompt: string): boolean {
  return EXTEND_REQUEST.test(currentUserRequestText(prompt));
}

function resolveHostClip(track: Track, range: BarRange): Clip | undefined {
  const clips = [...getTrackClips(track)].sort((left, right) => getClipStartBar(left) - getClipStartBar(right));
  if (clips.length === 0) {
    return undefined;
  }
  const overlapping = clips.find((clip) => {
    const start = getClipStartBar(clip);
    const end = start + getClipLength(clip);
    return start < range.endBar && end > range.startBar;
  });
  if (overlapping) {
    return overlapping;
  }
  return clips.reduce((best, clip) => (
    Math.abs(getClipStartBar(clip) - range.startBar) < Math.abs(getClipStartBar(best) - range.startBar)
      ? clip
      : best
  ));
}

function isReplaceableChange(change: MusicalChangeSpec, trackId: string): boolean {
  if (change.kind !== 'changeDuration' && change.kind !== 'generatePattern' && change.kind !== 'resizeClip') {
    return false;
  }
  return !change.trackId || change.trackId === trackId;
}

/** Turn “make X long till N / from A to B” into resizeClip even if the planner emitted durationScale or generatePattern. */
export function ensureClipResize(
  proposal: MusicalEditProposal,
  project: MusicProject,
  prompt: string
): MusicalEditProposal {
  if (!isClipExtendRequest(prompt)) {
    return proposal;
  }
  const extent = parseClipExtentFromPrompt(prompt);
  if (!extent) {
    return proposal;
  }
  const track = matchTrackFromPrompt(project, prompt)
    ?? (proposal.scope.trackIds?.[0]
      ? project.tracks.find((entry) => entry.id === proposal.scope.trackIds![0])
      : undefined)
    ?? (typeof proposal.changes[0]?.trackId === 'string'
      ? project.tracks.find((entry) => entry.id === proposal.changes[0]!.trackId)
      : undefined);
  if (!track) {
    return proposal;
  }
  const startHint = extent.startBar ?? 1;
  const draftRange: BarRange = { startBar: startHint, endBar: extent.endBar };
  const host = resolveHostClip(track, draftRange);
  if (!host) {
    return proposal;
  }
  const barRange: BarRange = {
    startBar: extent.startBar ?? getClipStartBar(host),
    endBar: extent.endBar
  };
  if (barRange.endBar <= barRange.startBar) {
    return proposal;
  }
  const resize: MusicalChangeSpec = {
    kind: 'resizeClip',
    trackId: track.id,
    clipId: host.id,
    barRange
  };
  const kept = proposal.changes.filter((change) => !isReplaceableChange(change, track.id));
  const { sectionTypes: _sectionTypes, sectionIds: _sectionIds, ...restScope } = proposal.scope;
  const { clarificationQuestion: _question, ...restProposal } = proposal;
  return {
    ...restProposal,
    needsClarification: false,
    scope: {
      ...restScope,
      trackIds: [track.id],
      barRange
    },
    changes: [...kept, resize]
  };
}
