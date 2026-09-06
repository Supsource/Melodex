import { buildInterpreterProjectContext } from '../services/interpreterProjectContext';
import type { MusicProject } from '../common/types';
import { explicitProgression } from './harmonyAtBar';
import { resolvedTrackRole } from './notes';
import type { EditContext, MusicalConstraint } from './types';

export function buildEditContext(
  project: MusicProject,
  options?: {
    selectedTrackIds?: string[];
    selectedClipIds?: string[];
    constraints?: MusicalConstraint[];
  }
): EditContext {
  const snapshot = buildInterpreterProjectContext(project);
  const harmonyProgression = explicitProgression(project);
  return {
    name: snapshot.name,
    bpm: snapshot.bpm,
    key: snapshot.key,
    timeSignature: snapshot.timeSignature,
    durationBars: snapshot.durationBars,
    arrangement: snapshot.arrangement,
    tracks: snapshot.tracks.map((track) => ({
      id: track.id,
      name: track.name,
      type: track.type,
      role: (() => {
        const row = project.tracks.find((candidate) => candidate.id === track.id);
        return track.role || (row ? resolvedTrackRole(row) : track.type);
      })(),
      noteCount: track.noteCount
    })),
    selectedTrackIds: options?.selectedTrackIds ?? [],
    selectedClipIds: options?.selectedClipIds ?? [],
    constraints: options?.constraints ?? [],
    ...(harmonyProgression ? { harmonyProgression } : {})
  };
}

export function formatEditContextForPlanner(context: EditContext): string {
  const sections = context.arrangement
    .map((section) => `  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}`)
    .join('\n');
  const tracks = context.tracks
    .map((track) => `  [${track.id}] ${track.name} type=${track.type} role=${track.role} notes=${track.noteCount}`)
    .join('\n');
  const constraints = context.constraints.length === 0
    ? '  (none)'
    : context.constraints.map((constraint) => `  ${constraint.type}${constraint.barRange ? ` bars ${constraint.barRange.startBar}–${constraint.barRange.endBar - 1}` : ''}`).join('\n');
  const harmony = context.harmonyProgression && context.harmonyProgression.length > 0
    ? `HARMONY: ${context.harmonyProgression.join(' – ')}`
    : undefined;
  return [
    `PROJECT: ${context.name}`,
    `BPM ${context.bpm} | Key ${context.key} | ${context.timeSignature} | ${context.durationBars} bars`,
    ...(harmony ? [harmony] : []),
    'SECTIONS:',
    sections || '  (none)',
    'TRACKS:',
    tracks || '  (none)',
    `SELECTED TRACKS: ${context.selectedTrackIds.join(', ') || '(none)'}`,
    `SELECTED CLIPS: ${context.selectedClipIds.join(', ') || '(none)'}`,
    'HARD CONSTRAINTS (current request only; must not be removed):',
    constraints
  ].join('\n');
}
