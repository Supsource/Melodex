/**
 * Compatibility shim — delegates to /core-music
 *
 * This file replaces the old 6852-line god file with a thin wrapper
 * around the new layered generation architecture in src/core-music/.
 */

import type { MusicProject, MusicStyle } from '../common/types';
import { generateSongFromParams } from '../core-music/bridge/generationService';

export interface GenerateMidiOptions {
  seed?: number | undefined;
  durationBars?: number | undefined;
  style?: string;
  mood?: string;
  targetTrackIds?: string[];
  userPrompt?: string;
  harmonicStyle?: string;
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  recipe?: unknown;
  generationToken?: string;
  targetSections?: string[];
}

export function generateProjectMidi(
  project: MusicProject,
  options: GenerateMidiOptions = {}
): MusicProject {
  const style: MusicStyle = (project.metadata?.style as MusicStyle) ?? 'lofi';
  const mood = (project.metadata?.mood as string) ?? 'chill';

  const { project: result } = generateSongFromParams({
    tempo: project.bpm,
    key: project.key,
    genre: style,
    mood,
    seed: options.seed,
    durationBars: options.durationBars ?? project.durationBars,
  });

  return {
    ...result,
    arrangement: project.arrangement,
  } as unknown as MusicProject;
}

export function generateSongStructure(
  project: MusicProject,
  style: MusicStyle,
  mood: string,
  options: GenerateMidiOptions = {}
): MusicProject {
  const { project: result } = generateSongFromParams({
    tempo: project.bpm,
    key: project.key,
    genre: style,
    mood,
    seed: options.seed ?? Date.now(),
    durationBars: options.durationBars ?? project.durationBars,
  });

  return {
    ...result,
    arrangement: project.arrangement,
  } as unknown as MusicProject;
}

export function ensureArrangement(_project: MusicProject): void {
  // Arrangement is handled by core-music internally
}

export function generateMidiPatch(_input: unknown): unknown {
  return null;
}

export function applyMidiPatchWithStats(
  _existingNotes: unknown[],
  _patch: unknown,
  _clip?: unknown
): { notes: unknown[]; stats: { added: number; removed: number; velocityChanges: number } } {
  return { notes: _existingNotes, stats: { added: 0, removed: 0, velocityChanges: 0 } };
}
