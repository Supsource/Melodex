import { getTrackClips } from '../common/tracks';
import type {
  ActionType,
  MidiClip,
  MidiNoteEvent,
  MusicAction,
  MusicProject
} from '../common/types';
import { summarizeProjectDelta } from './projectDiffSummary';

/**
 * Ephemeral, session-only memory of the last committed AI operation. Used to
 * resolve conversational references ("make it less repetitive", "give me
 * another variation") without adding a second project state or history stack.
 *
 * This record is not persisted with the project, is not part of the undo
 * timeline, and is cleared on undo/redo so that stale references never leak.
 */
export interface LastAiOperation {
  id: string;
  prompt: string;
  summary: string[];
  affectedTrackIds: string[];
  affectedTrackNames: string[];
  affectedSectionIds: string[];
  affectedSectionTypes: string[];
  affectedClipIds: string[];
  actionTypes: ActionType[];
  createdAt: string;
}

function clipSignature(clip: MidiClip): string {
  const notes: MidiNoteEvent[] = clip.notes ?? [];
  return `${clip.startBar}:${clip.length ?? clip.lengthBars ?? 0}:${notes.length}:${notes
    .map((note) => `${note.pitch}:${note.startTick}:${note.velocity}`)
    .sort()
    .join('|')}`;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

/**
 * Derive an operation record from the real `before → after` MusicProject
 * diff. Never invents ids and never touches the AI planner — the affected
 * sets are exactly what `applyActionsToProject` produced.
 */
export function computeAiOperationRecord(input: {
  before: MusicProject;
  after: MusicProject;
  prompt: string;
  actionTypes?: ActionType[];
}): LastAiOperation {
  const { before, after, prompt } = input;
  const summary = summarizeProjectDelta(before, after);

  const beforeTracks = new Map(before.tracks.map((track) => [track.id, track]));
  const afterTracks = new Map(after.tracks.map((track) => [track.id, track]));

  const affectedTrackIds: string[] = [];
  const affectedTrackNames: string[] = [];
  const affectedClipIds: string[] = [];
  const affectedSectionIds = new Set<string>();
  const affectedSectionTypes = new Set<string>();

  const noteChanged = (
    beforeClip: MidiClip | undefined,
    afterClip: MidiClip
  ): boolean => {
    if (!beforeClip) return true;
    return clipSignature(beforeClip) !== clipSignature(afterClip);
  };

  for (const [id, afterTrack] of afterTracks) {
    const beforeTrack = beforeTracks.get(id);
    if (!beforeTrack) {
      // Added track — mark everything under it as affected.
      affectedTrackIds.push(id);
      affectedTrackNames.push(afterTrack.name);
      for (const clip of getTrackClips(afterTrack)) {
        affectedClipIds.push(clip.id);
        if (clip.sectionId) affectedSectionIds.add(clip.sectionId);
        if (clip.section) affectedSectionTypes.add(clip.section);
      }
      continue;
    }
    const beforeClips = new Map(getTrackClips(beforeTrack).map((clip) => [clip.id, clip]));
    let trackTouched = false;
    for (const clip of getTrackClips(afterTrack)) {
      if (noteChanged(beforeClips.get(clip.id), clip)) {
        trackTouched = true;
        affectedClipIds.push(clip.id);
        if (clip.sectionId) affectedSectionIds.add(clip.sectionId);
        if (clip.section) affectedSectionTypes.add(clip.section);
      }
      beforeClips.delete(clip.id);
    }
    if (beforeClips.size > 0) {
      // Clips removed on this track.
      trackTouched = true;
      for (const removed of beforeClips.values()) {
        affectedClipIds.push(removed.id);
        if (removed.sectionId) affectedSectionIds.add(removed.sectionId);
        if (removed.section) affectedSectionTypes.add(removed.section);
      }
    }
    if (trackTouched) {
      affectedTrackIds.push(id);
      affectedTrackNames.push(afterTrack.name);
    }
  }

  // Removed tracks — record ids too.
  for (const [id, beforeTrack] of beforeTracks) {
    if (afterTracks.has(id)) continue;
    affectedTrackIds.push(id);
    affectedTrackNames.push(beforeTrack.name);
    for (const clip of getTrackClips(beforeTrack)) {
      affectedClipIds.push(clip.id);
      if (clip.sectionId) affectedSectionIds.add(clip.sectionId);
      if (clip.section) affectedSectionTypes.add(clip.section);
    }
  }

  return {
    id: `ai-op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    prompt: prompt.trim(),
    summary,
    affectedTrackIds: unique(affectedTrackIds),
    affectedTrackNames: unique(affectedTrackNames),
    affectedSectionIds: unique([...affectedSectionIds]),
    affectedSectionTypes: unique([...affectedSectionTypes]),
    affectedClipIds: unique(affectedClipIds),
    actionTypes: unique((input.actionTypes ?? []).map(String)) as ActionType[],
    createdAt: new Date().toISOString()
  };
}

/**
 * Compact planner/interpreter prompt block. Threaded through the same
 * `augmentedPromptForLlm` string that both `planMusicalEdit` and
 * `interpretPrompt` already consume — no IPC schema changes.
 */
export function formatRecentOperationForPrompt(record: LastAiOperation | null): string | null {
  if (!record) return null;
  const lines: string[] = [];
  lines.push('RECENT AI OPERATION (context only, already applied to the project; do not repeat it):');
  lines.push(`- previous user request: ${record.prompt || '(none)'}`);
  if (record.actionTypes.length > 0) {
    lines.push(`- action types: ${record.actionTypes.join(', ')}`);
  }
  if (record.affectedTrackNames.length > 0) {
    lines.push(
      `- affected tracks: ${record.affectedTrackNames
        .map((name, index) => {
          const id = record.affectedTrackIds[index];
          return id ? `${name} [${id}]` : name;
        })
        .join(', ')}`
    );
  }
  if (record.affectedSectionTypes.length > 0) {
    lines.push(
      `- affected sections: ${record.affectedSectionTypes
        .map((type, index) => {
          const id = record.affectedSectionIds[index];
          return id ? `${type} [${id}]` : type;
        })
        .join(', ')}`
    );
  }
  if (record.affectedClipIds.length > 0 && record.affectedClipIds.length <= 8) {
    lines.push(`- affected clip ids: ${record.affectedClipIds.join(', ')}`);
  }
  if (record.summary.length > 0) {
    lines.push(`- summary: ${record.summary.slice(0, 4).join(' ')}`);
  }
  return lines.join('\n');
}
