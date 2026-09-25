import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import { buildInterpreterProjectContext } from '../services/interpreterProjectContext';
import type { Clip, MusicProject } from '../common/types';
import type { ExplicitClipContext } from '../common/musicalContext';
import { explicitProgression } from './harmonyAtBar';
import { resolvedTrackRole } from './notes';
import type { EditContext, MusicalConstraint } from './types';
import { liveExplicitClips } from './explicitClips';

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clipStatLine(trackName: string, clip: Clip): string {
  const start = getClipStartBar(clip);
  const length = Math.max(1, getClipLength(clip));
  const pitches = clip.notes.map((note) => note.pitch);
  const velocities = clip.notes.map((note) => note.velocity);
  const durations = clip.notes.map((note) => note.durationTicks);
  const meanVel = Math.round(mean(velocities));
  const maxVel = velocities.length > 0 ? Math.max(...velocities) : 0;
  const meanDur = Math.round(mean(durations));
  const lo = pitches.length > 0 ? Math.min(...pitches) : 0;
  const hi = pitches.length > 0 ? Math.max(...pitches) : 0;
  return `  [${clip.id}] ${trackName} bars ${start}–${start + length} notes=${clip.notes.length} pitch=${lo}–${hi} vel≈${meanVel} maxVel=${maxVel} dur≈${meanDur}`;
}

function clipOverlapsSection(clip: Clip, startBar: number, endBar: number): boolean {
  const start = getClipStartBar(clip);
  const end = start + Math.max(1, getClipLength(clip));
  return end > startBar && start < endBar;
}

export function buildEditContext(
  project: MusicProject,
  options?: {
    selectedTrackIds?: string[];
    selectedClipIds?: string[];
    explicitClips?: ExplicitClipContext[];
    focusedSectionId?: string | null;
    playbackLoop?: { startBar: number; endBar: number } | null;
    playheadBar?: number;
    constraints?: MusicalConstraint[];
  }
): EditContext {
  const snapshot = buildInterpreterProjectContext(project);
  const harmonyProgression = explicitProgression(project);
  const selectedClipIds = options?.selectedClipIds ?? [];
  const explicitClips = options?.explicitClips ? liveExplicitClips(project, options.explicitClips) : [];
  const clipSummaries: string[] = [];
  if (selectedClipIds.length > 0) {
    for (const track of project.tracks) {
      for (const clip of getTrackClips(track)) {
        if (!selectedClipIds.includes(clip.id) || clipSummaries.length >= 8) {
          continue;
        }
        clipSummaries.push(clipStatLine(track.name, clip));
      }
    }
  }

  const sectionClipStats: string[] = [];
  for (const section of snapshot.arrangement) {
    const lines: string[] = [];
    for (const track of project.tracks) {
      for (const clip of getTrackClips(track)) {
        if (!clipOverlapsSection(clip, section.startBar, section.endBar) || lines.length >= 12) {
          continue;
        }
        lines.push(clipStatLine(track.name, clip));
      }
    }
    if (lines.length === 0) {
      sectionClipStats.push(`  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}: (empty)`);
      continue;
    }
    sectionClipStats.push(
      `  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}:`,
      ...lines
    );
  }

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
    ...(explicitClips.length > 0 ? { explicitClips } : {}),
    ...(options?.focusedSectionId ? { focusedSectionId: options.focusedSectionId } : {}),
    ...(options?.playbackLoop ? { playbackLoop: options.playbackLoop } : {}),
    ...(typeof options?.playheadBar === 'number' ? { playheadBar: options.playheadBar } : {}),
    constraints: options?.constraints ?? [],
    ...(harmonyProgression ? { harmonyProgression } : {}),
    ...(clipSummaries.length > 0 ? { clipSummaries } : {}),
    occupancyBySection: snapshot.occupancyBySection,
    ...(sectionClipStats.length > 0 ? { sectionClipStats } : {})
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
  const occupancyLines: string[] = [];
  if (context.occupancyBySection) {
    for (const section of context.arrangement) {
      const occupants = context.occupancyBySection[section.id] ?? [];
      occupancyLines.push(`  ${section.type} [${section.id}] bars ${section.startBar}–${section.endBar - 1}:`);
      if (occupants.length === 0) {
        occupancyLines.push('    (no clips)');
        continue;
      }
      for (const occupant of occupants) {
        occupancyLines.push(
          `    [${occupant.trackId}] ${occupant.name} type=${occupant.type} notes=${occupant.noteCount}`
        );
      }
    }
  }
  const explicitClipLines = (context.explicitClips ?? []).map(
    (clip) =>
      `  clipId=${clip.clipId} trackId=${clip.trackId} ${clip.trackName} bars ${clip.startBar}–${clip.endBar - 1}${clip.section ? ` section=${clip.section}` : ''}`
  );
  return [
    `PROJECT: ${context.name}`,
    `BPM ${context.bpm} | Key ${context.key} | ${context.timeSignature} | ${context.durationBars} bars`,
    ...(harmony ? [harmony] : []),
    'SECTIONS:',
    sections || '  (none)',
    'TRACKS:',
    tracks || '  (none)',
    ...(occupancyLines.length > 0 ? ['OCCUPANCY BY SECTION:', ...occupancyLines] : []),
    ...(context.sectionClipStats && context.sectionClipStats.length > 0
      ? ['SECTION CLIP STATS (notes, velocity, duration — inspect these before choosing ops):', ...context.sectionClipStats]
      : []),
    `SELECTED TRACKS: ${context.selectedTrackIds.join(', ') || '(none)'}`,
    `SELECTED CLIPS: ${context.selectedClipIds.join(', ') || '(none)'}`,
    ...(explicitClipLines.length > 0
      ? [
          'EXPLICIT CLIPS (authoritative ids for local musical edits; do not target sibling clips or other tracks):',
          ...explicitClipLines
        ]
      : []),
    `FOCUSED SECTION: ${context.focusedSectionId || '(none)'}`,
    `PLAYBACK LOOP: ${context.playbackLoop ? `bars ${context.playbackLoop.startBar}–${context.playbackLoop.endBar - 1}` : '(none)'}`,
    `PLAYHEAD BAR: ${typeof context.playheadBar === 'number' ? context.playheadBar : '(none)'}`,
    ...(context.clipSummaries && context.clipSummaries.length > 0
      ? ['SELECTED CLIP STATS:', ...context.clipSummaries]
      : []),
    'HARD CONSTRAINTS (current request only; must not be removed):',
    constraints
  ].join('\n');
}
