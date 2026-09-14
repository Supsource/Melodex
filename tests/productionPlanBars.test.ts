import { describe, expect, it } from 'vitest';

import type { MusicAction } from '../src/common/types';
import {
  buildProductionPlanFromCreateSong,
  ideaBarsFromStructure,
  PRODUCTION_PLAN_MAX_BARS,
} from '../src/melodex-ai/production-plan';
import { generateSongFromParams } from '../src/core-music/bridge/generationService';
import { getTrackClips } from '../src/common/tracks';

const LONG_STRUCTURE = [
  { section: 'intro' as const, bars: 15 },
  { section: 'verse' as const, bars: 19 },
  { section: 'chorus' as const, bars: 19 },
  { section: 'outro' as const, bars: 15 },
];

describe('ideaBarsFromStructure', () => {
  it('clamps a 68-bar structure to MAX_BARS (64), never 16', () => {
    expect(LONG_STRUCTURE.reduce((s, e) => s + e.bars, 0)).toBe(68);
    expect(ideaBarsFromStructure(LONG_STRUCTURE)).toBe(PRODUCTION_PLAN_MAX_BARS);
    expect(ideaBarsFromStructure(LONG_STRUCTURE)).toBe(64);
    expect(ideaBarsFromStructure(LONG_STRUCTURE)).not.toBe(16);
  });

  it('preserves short structures below the cap', () => {
    expect(ideaBarsFromStructure([{ section: 'verse', bars: 8 }])).toBe(8);
    expect(ideaBarsFromStructure([
      { section: 'intro', bars: 4 },
      { section: 'verse', bars: 8 },
      { section: 'chorus', bars: 8 },
    ])).toBe(20);
  });
});

describe('ProductionPlan length', () => {
  it('preserves requested structure entries and sets bars to 64 for a 68-bar plan', () => {
    const action: MusicAction = {
      type: 'create_song',
      parameters: {
        genre: 'lofi',
        mood: 'chill',
        bpm: 85,
        key: 'A minor',
        musicPlan: {
          tempo: 85,
          key: 'A minor',
          genre: 'lofi',
          mood: 'chill',
          durationMinutes: 3.2,
          structure: LONG_STRUCTURE,
          harmony: {
            progression: ['Am7', 'Dm7', 'G7', 'Cmaj7'],
            rhythmPattern: 'on-the-beat',
          },
          tracks: [
            { type: 'drums', density: 0.5 },
            { type: 'bass', style: 'sub' },
            { type: 'chords', voicing: 'jazzy' },
            { type: 'pads' },
          ],
        },
      },
    };

    const plan = buildProductionPlanFromCreateSong(action, 'create a chill lofi beat');
    expect(plan.structure.map((s) => s.bars)).toEqual([15, 19, 19, 15]);
    expect(plan.bars).toBe(64);
    expect(plan.bars).not.toBe(16);
  });
});

describe('rule-composer fallback realization', () => {
  it('emits note-bearing drums, bass, chords, and pads across the MusicPlan length', () => {
    const { project, intent } = generateSongFromParams({
      tempo: 85,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 11,
      musicPlan: {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: LONG_STRUCTURE,
        harmony: {
          progression: ['Am7', 'Dm7', 'G7', 'Cmaj7'],
          rhythmPattern: 'on-the-beat',
        },
        tracks: [
          { type: 'drums' },
          { type: 'bass' },
          { type: 'chords' },
          { type: 'pads' },
        ],
      },
    });

    expect(intent.totalBars).toBeGreaterThanOrEqual(64);
    const byRole = {
      drums: project.tracks.filter((t) => t.type === 'drums' || t.type === 'percussion'),
      bass: project.tracks.filter((t) => t.type === 'bass' || t.type === 'sub_bass' || t.type === 'synth_bass'),
      chords: project.tracks.filter((t) => t.type === 'piano' || t.type === 'electric_piano' || t.role === 'harmony'),
      pads: project.tracks.filter((t) => t.type === 'pads' || t.type === 'ambient' || t.type === 'ambient_pad'),
    };
    for (const [role, tracks] of Object.entries(byRole)) {
      const notes = tracks.flatMap((t) => getTrackClips(t).flatMap((c) => c.notes ?? []));
      expect(notes.length, `${role} must have MIDI notes`).toBeGreaterThan(0);
    }
  });
});
