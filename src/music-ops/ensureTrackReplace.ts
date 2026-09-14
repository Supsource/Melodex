import { midiChannelForTrackType } from '../common/clips';
import { tileLibraryNotes, transposeNotesForProject } from '../common/libraryMidiInsert';
import { isDrumishTrackType, type ResolvedMusicalAttachment } from '../common/musicalContext';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MidiNoteEvent, MusicProject, Track } from '../common/types';
import { resolvedTrackRole, tracksMatchingRole } from './notes';
import {
  currentUserRequestText,
  inferSectionTypeFromPrompt,
  matchTrackFromPrompt,
  sectionBarRange
} from './scope';
import type { BarRange, MusicalChangeSpec, MusicalEditProposal } from './types';

const REPLACE_CLIP_REQUEST =
  /\b(instead of|in place of|swap (?:in|out)|use this|replace .{0,40} with this|with this)\b/i;
const DRUM_KIT_SWAP_REQUEST =
  /\b(normal|standard|acoustic|regular|gm|live|real|rock|jazz|house|trap)\b.+\b(drums?|kits?)\b|\b(drums?|kits?)\b.+\b(normal|standard|acoustic|regular|gm|live|real|rock)\b/i;
const KIT_VERB = /\b(change|swap|replace|use|with|instead)\b/i;

export function promptWantsAttachedClipReplace(prompt: string): boolean {
  return REPLACE_CLIP_REQUEST.test(currentUserRequestText(prompt));
}

export function promptWantsDrumKitSwap(prompt: string): boolean {
  const text = currentUserRequestText(prompt);
  return KIT_VERB.test(text) && DRUM_KIT_SWAP_REQUEST.test(text);
}

export function drumKitInstrumentIdFromPrompt(prompt: string): string {
  const text = currentUserRequestText(prompt).toLowerCase();
  if (/\bjazz\b/.test(text)) return 'jazzBrushKit';
  if (/\btrap\b|\b808\b/.test(text)) return 'trapKit';
  if (/\bhouse\b/.test(text)) return 'houseKit';
  if (/\brock\b/.test(text)) return 'rockKit';
  return 'drum_acoustic';
}

function attachmentLooksLikeDrums(item: ResolvedMusicalAttachment | undefined): boolean {
  if (!item) {
    return false;
  }
  if (attachmentLooksLikeGuitar(item)) {
    return false;
  }
  if (/\b(drum|beat|kit|groove|break|percussion)\b/i.test(item.name)) {
    return true;
  }
  if (item.notes.length === 0) {
    return false;
  }
  const drumChannel = item.notes.filter((note) => note.channel === 9).length;
  return drumChannel / item.notes.length >= 0.7;
}

function attachmentLooksLikeGuitar(item: ResolvedMusicalAttachment | undefined): boolean {
  if (!item) {
    return false;
  }
  return /\b(guitar|gallop|strum|fingerpick|acoustic gallop)\b/i.test(item.name);
}

function isGuitarishTrack(track: Track): boolean {
  return /guitar/i.test(track.type) || /guitar/i.test(track.name);
}

function resolveReplaceTrack(
  project: MusicProject,
  prompt: string,
  attachment?: ResolvedMusicalAttachment
): Track | undefined {
  const named = matchTrackFromPrompt(project, prompt);
  if (named) {
    return named;
  }
  if (attachmentLooksLikeDrums(attachment) || /\b(drums?|kits?|beat)\b/i.test(currentUserRequestText(prompt))) {
    return tracksMatchingRole(project, 'drums')[0];
  }
  if (attachmentLooksLikeGuitar(attachment)) {
    return project.tracks.find((track) => isGuitarishTrack(track));
  }
  return undefined;
}

function clipRanges(track: Track, project: MusicProject): BarRange[] {
  const ranges = getTrackClips(track)
    .filter((clip) => clip.kind !== 'audio')
    .map((clip) => {
      const startBar = getClipStartBar(clip);
      return { startBar, endBar: startBar + Math.max(1, getClipLength(clip)) };
    })
    .filter((range) => range.endBar > range.startBar);
  if (ranges.length > 0) {
    return ranges;
  }
  if (project.arrangement.length > 0) {
    const startBar = Math.min(...project.arrangement.map((section) => section.startBar));
    const endBar = Math.max(
      ...project.arrangement.map((section) => section.startBar + Math.max(1, section.length))
    );
    return [{ startBar, endBar }];
  }
  return [{ startBar: 1, endBar: Math.max(2, (project.durationBars ?? 8) + 1) }];
}

function usableMidiNotes(notes: MidiNoteEvent[] | undefined): MidiNoteEvent[] {
  if (!notes || notes.length === 0) {
    return [];
  }
  return notes.filter((note) => (
    Number.isFinite(note.pitch)
    && note.pitch >= 0
    && note.pitch <= 127
    && Number.isFinite(note.startTick)
    && note.startTick >= 0
    && Number.isFinite(note.durationTicks)
    && note.durationTicks >= 1
  ));
}

function changeHasUsableNotes(change: MusicalChangeSpec): boolean {
  return usableMidiNotes(change.notes).length > 0;
}

function attachmentWithUsableNotes(
  attachments: readonly ResolvedMusicalAttachment[]
): ResolvedMusicalAttachment | undefined {
  return attachments.find((item) => usableMidiNotes(item.notes).length > 0);
}

function proposalHasFilledReplaceNotes(proposal: MusicalEditProposal): boolean {
  return proposal.changes.some((change) => change.kind === 'replaceNotes' && changeHasUsableNotes(change));
}

function notesForRange(
  attachment: ResolvedMusicalAttachment,
  track: Track,
  range: BarRange,
  projectKey: string
): MidiNoteEvent[] {
  const source = usableMidiNotes(attachment.notes);
  if (source.length === 0) {
    return [];
  }
  const isDrums = isDrumishTrackType(track.type);
  const lengthBars = Math.max(1, range.endBar - range.startBar);
  const transposed = transposeNotesForProject(source, undefined, projectKey, isDrums);
  const tiled = tileLibraryNotes(transposed, Math.max(1, attachment.bars), lengthBars);
  const channel = midiChannelForTrackType(track.type);
  return tiled.map((note) => (isDrums ? { ...note, channel } : note));
}

function resolveTrackForIncompleteReplace(
  project: MusicProject,
  prompt: string,
  change: MusicalChangeSpec,
  attachment: ResolvedMusicalAttachment
): Track | undefined {
  if (typeof change.trackId === 'string' && change.trackId.trim().length > 0) {
    return project.tracks.find((track) => track.id === change.trackId);
  }
  return resolveReplaceTrack(project, prompt, attachment);
}

function rangeForReplaceChange(
  change: MusicalChangeSpec,
  project: MusicProject,
  prompt: string,
  track: Track
): BarRange | undefined {
  if (change.barRange && change.barRange.endBar > change.barRange.startBar) {
    return change.barRange;
  }
  const namedSection = inferSectionTypeFromPrompt(prompt, project);
  if (namedSection) {
    const section = sectionBarRange(project, namedSection);
    if (section && section.endBar > section.startBar) {
      return section;
    }
  }
  return clipRanges(track, project)[0];
}

function hydrateIncompleteReplaceNotes(
  proposal: MusicalEditProposal,
  project: MusicProject,
  prompt: string,
  attachment: ResolvedMusicalAttachment
): MusicalEditProposal {
  const incomplete = proposal.changes.filter(
    (change) => change.kind === 'replaceNotes' && !changeHasUsableNotes(change)
  );
  if (incomplete.length === 0) {
    return proposal;
  }

  const next = [...proposal.changes];
  const hydratedTracks: Track[] = [];
  for (let index = 0; index < next.length; index += 1) {
    const change = next[index]!;
    if (change.kind !== 'replaceNotes' || changeHasUsableNotes(change)) {
      continue;
    }
    const track = resolveTrackForIncompleteReplace(project, prompt, change, attachment);
    if (!track) {
      continue;
    }
    const range = rangeForReplaceChange(change, project, prompt, track);
    if (!range) {
      continue;
    }
    const notes = notesForRange(attachment, track, range, project.key);
    if (notes.length === 0) {
      continue;
    }
    next[index] = {
      ...change,
      kind: 'replaceNotes',
      trackId: track.id,
      barRange: change.barRange ?? range,
      notes
    };
    if (!hydratedTracks.some((entry) => entry.id === track.id)) {
      hydratedTracks.push(track);
    }
  }

  if (hydratedTracks.length === 0) {
    return proposal;
  }

  const { clarificationQuestion: _question, ...rest } = proposal;
  return {
    ...rest,
    needsClarification: false,
    changes: next.filter((change) => {
      if (change.kind === 'replaceNotes' && changeHasUsableNotes(change)) {
        return true;
      }
      return !hydratedTracks.some((track) => isConflictingReplaceChange(change, track));
    })
  };
}

function isConflictingReplaceChange(change: MusicalChangeSpec, track: Track): boolean {
  const trackId = track.id;
  if (change.kind === 'removeTrack' && change.trackId === trackId) {
    return true;
  }
  if (change.kind === 'addTrack' && (change.trackType === track.type || change.trackId === trackId)) {
    return true;
  }
  if (change.kind === 'generatePattern') {
    if (change.trackId === trackId) {
      return true;
    }
    if (change.targetMode === 'create') {
      if (change.trackType === track.type) {
        return true;
      }
      if (isDrumishTrackType(track.type) && (change.trackType === 'drums' || change.role === 'rhythm')) {
        return true;
      }
      if (isGuitarishTrack(track) && change.trackType && /guitar/i.test(change.trackType)) {
        return true;
      }
    }
  }
  if (change.kind === 'replaceNotes' || change.kind === 'addNotes' || change.kind === 'removeNotes') {
    return true;
  }
  return false;
}

function keepConstraintsForReplacedTrack(track: Track): MusicalEditProposal['constraints'] {
  const role = resolvedTrackRole(track).toLowerCase();
  const constraints: MusicalEditProposal['constraints'] = [
    { type: 'KEEP_TEMPO' },
    { type: 'KEEP_KEY' },
    { type: 'KEEP_STRUCTURE' },
    { type: 'ONLY_CHANGE_TRACK', trackId: track.id }
  ];
  if (role !== 'melody' && role !== 'lead') {
    constraints.push({ type: 'KEEP_MELODY' });
  }
  if (role !== 'bass') {
    constraints.push({ type: 'KEEP_BASS' });
  }
  if (role !== 'harmony' && role !== 'chords' && role !== 'accompaniment' && !isGuitarishTrack(track)) {
    constraints.push({ type: 'KEEP_HARMONY' });
  }
  return constraints;
}

function committedProposal(
  proposal: MusicalEditProposal,
  track: Track,
  changes: MusicalChangeSpec[],
  explanation: string
): MusicalEditProposal {
  const { clarificationQuestion: _question, ...rest } = proposal;
  return {
    ...rest,
    needsClarification: false,
    explanation,
    intent: explanation,
    scope: {
      trackIds: [track.id],
      roles: [resolvedTrackRole(track)]
    },
    constraints: keepConstraintsForReplacedTrack(track),
    changes
  };
}

/**
 * Attached library MIDI + "use this instead of …" must rewrite the existing track.
 * The planner is forbidden from emitting note lists, so it otherwise removeTrack + generatePattern.
 */
export function ensureAttachedClipReplace(
  proposal: MusicalEditProposal,
  project: MusicProject,
  prompt: string,
  attachments: readonly ResolvedMusicalAttachment[] = []
): MusicalEditProposal {
  const attachment = attachmentWithUsableNotes(attachments);
  if (!attachment) {
    return proposal;
  }

  const hydrated = hydrateIncompleteReplaceNotes(proposal, project, prompt, attachment);
  if (hydrated !== proposal) {
    return hydrated;
  }

  if (proposalHasFilledReplaceNotes(proposal) || !promptWantsAttachedClipReplace(prompt)) {
    return proposal;
  }
  if (
    proposal.changes.some((change) => (
      change.kind === 'replaceNotes'
      && typeof change.trackId === 'string'
      && change.trackId.trim().length > 0
    ))
  ) {
    return proposal;
  }

  const track = resolveReplaceTrack(project, prompt, attachment);
  if (!track) {
    return proposal;
  }

  const ranges = clipRanges(track, project);
  const replaceChanges: MusicalChangeSpec[] = ranges
    .map((barRange, index) => ({
      kind: 'replaceNotes' as const,
      trackId: track.id,
      barRange,
      notes: notesForRange(attachment, track, barRange, project.key),
      operationId: `lib-replace-${index + 1}`
    }))
    .filter((change) => (change.notes?.length ?? 0) > 0);

  if (replaceChanges.length === 0) {
    return proposal;
  }

  if (
    isDrumishTrackType(track.type)
    && /dusty|lofi|vinyl/i.test(`${track.name} ${track.instrumentId ?? ''}`)
  ) {
    replaceChanges.push({
      kind: 'setInstrumentation',
      trackId: track.id,
      instrumentId: drumKitInstrumentIdFromPrompt(prompt)
    });
  }

  const kept = proposal.changes.filter((change) => !isConflictingReplaceChange(change, track));
  return committedProposal(
    proposal,
    track,
    [...kept, ...replaceChanges],
    `Replace ${track.name} with ${attachment.name}`
  );
}

/** "Change dusty drums with normal drums" must retarget the kit, not the playhead bar. */
export function ensureDrumKitSwap(
  proposal: MusicalEditProposal,
  project: MusicProject,
  prompt: string
): MusicalEditProposal {
  if (proposalHasFilledReplaceNotes(proposal)) {
    return proposal;
  }
  if (!promptWantsDrumKitSwap(prompt)) {
    return proposal;
  }
  if (proposal.changes.some((change) => change.kind === 'setInstrumentation')) {
    return proposal;
  }
  const track = resolveReplaceTrack(project, prompt) ?? tracksMatchingRole(project, 'drums')[0];
  if (!track || (!isDrumishTrackType(track.type) && resolvedTrackRole(track) !== 'drums')) {
    return proposal;
  }
  const instrumentId = drumKitInstrumentIdFromPrompt(prompt);
  if (track.instrumentId === instrumentId && !track.rendererId?.startsWith('sampled:')) {
    return proposal;
  }
  const kept = proposal.changes.filter((change) => !isConflictingReplaceChange(change, track));
  return committedProposal(
    proposal,
    track,
    [
      ...kept,
      {
        kind: 'setInstrumentation',
        trackId: track.id,
        instrumentId
      }
    ],
    `Switch ${track.name} to ${instrumentId === 'drum_acoustic' ? 'acoustic drums' : instrumentId}`
  );
}
