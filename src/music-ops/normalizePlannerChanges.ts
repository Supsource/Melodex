import type { MidiNoteEvent } from '../common/types';
import type { MusicalChangeSpec, MusicalEditProposal } from './types';

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function normalizeNote(note: MidiNoteEvent, index: number): MidiNoteEvent {
  return {
    ...note,
    id: typeof note.id === 'string' && note.id.length > 0 ? note.id : `n${index}`,
    pitch: clampInt(note.pitch, 0, 127),
    startTick: Math.max(0, Math.round(note.startTick)),
    durationTicks: Math.max(1, Math.round(note.durationTicks)),
    velocity: clampInt(note.velocity, 1, 127),
    channel: clampInt(note.channel ?? 0, 0, 15)
  };
}

/** Assigns ids and clamps MIDI fields. Does not map natural language to operations. */
export function normalizePlannerChanges(proposal: MusicalEditProposal): MusicalEditProposal {
  const proposalId = proposal.id?.trim() || 'proposal';
  const changes: MusicalChangeSpec[] = proposal.changes.map((change, index) => {
    const operationId = change.operationId?.trim() || `${proposalId}-op-${index + 1}`;
    return {
      ...change,
      operationId,
      ...(typeof change.velocityDelta === 'number' ? { velocityDelta: clampInt(change.velocityDelta, -126, 126) } : {}),
      ...(typeof change.semitones === 'number' ? { semitones: clampInt(change.semitones, -24, 24) } : {}),
      ...(typeof change.durationScale === 'number'
        ? { durationScale: Math.max(0.1, Math.min(4, change.durationScale)) }
        : {}),
      ...(typeof change.timingHumanizeTicks === 'number'
        ? { timingHumanizeTicks: clampInt(change.timingHumanizeTicks, 0, 240) }
        : {}),
      ...(change.notes ? { notes: change.notes.map((note, noteIndex) => normalizeNote(note, noteIndex)) } : {})
    };
  });
  return {
    ...proposal,
    id: proposalId,
    changes
  };
}
