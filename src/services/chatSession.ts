import type { AIResponse, ChatMessage, MusicAction, MusicProject, Track } from '../common/types';
import { getTrackClips } from '../common/tracks';

export const WELCOME_CHAT_MESSAGE_ID = 'assistant-welcome';

export interface FollowUpTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface FollowUpContext {
  recentTurns: FollowUpTurn[];
  lastAffectedTracks: string[];
  lastAssistantProposal?: string;
  lastAppliedDelta?: string[];
  lastScopeLabel?: string;
}

const CONTENT_TRUNCATE = 220;
const CAPABILITY_HINT_MARKER = 'Here is what I can do from chat';







export function assistantFailureContent(errorMessage: string): string {
  return `${errorMessage}\n\nNothing was changed in your project.`;
}


export function cloneProjectSnapshot<T>(value: T): T {
  return structuredClone(value);
}

export function restoreProjectFromSnapshot<T>(snapshot: T): T {
  return structuredClone(snapshot);
}

export function changedTrackNames(before: MusicProject, after: MusicProject): string[] {
  const previous = new Map(before.tracks.map((track) => [track.id, track]));
  const names: string[] = [];
  for (const track of after.tracks) {
    const prior = previous.get(track.id);
    if (!prior) {
      names.push(track.name);
      continue;
    }
    if (JSON.stringify(serializeTrackForDelta(prior)) !== JSON.stringify(serializeTrackForDelta(track))) {
      names.push(track.name);
    }
  }
  return names;
}

function serializeTrackForDelta(track: Track): unknown {
  return {
    name: track.name,
    volume: track.volume,
    pan: track.pan,
    muted: track.muted,
    intensity: track.midiData?.intensity,
    clips: getTrackClips(track).map((clip) => ({
      id: clip.id,
      sectionId: clip.sectionId,
      notes: clip.notes.map((note) => ({
        id: note.id,
        pitch: note.pitch,
        startTick: note.startTick,
        velocity: note.velocity,
      })),
    })),
  };
}
















