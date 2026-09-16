import { describe, expect, it } from 'vitest';

import { getTrackClips } from '../../src/common/tracks';
import type { MusicPlanCompileInput } from '../../src/core-music/bridge/compileMusicPlan';
import { generateSongFromParams } from '../../src/core-music/bridge/generationService';
import { SIMPLE_COMPOSER_SCORE, SIMPLE_FIXTURE_SECTION_ID, composerScoreForSections } from '../../src/core-music/composer/fixture';
import { buildSongIntent } from '../../src/core-music/song-brain/SongBrain';
import { generateSongFromIntent } from '../../src/core-music/generator/SongGenerator';
import type { ComposerScore } from '../../src/core-music/composer/types';

const TICKS_PER_BAR = 480 * 4;

const PLAN: MusicPlanCompileInput = {
  tempo: 82,
  key: 'G minor',
  genre: 'lofi',
  mood: 'emotional',
  structure: [{ section: 'verse', bars: 8 }],
  harmony: {
    progression: ['Gm', 'Eb', 'Cm', 'D'],
    rhythmPattern: 'simple',
  },
  tracks: [
    { type: 'drums' },
    { type: 'bass' },
    { type: 'chords', instrumentHint: 'feltPiano' },
    { type: 'melody' },
  ],
};

function melodyClipNotes(project: ReturnType<typeof generateSongFromParams>['project']) {
  const melody = project.tracks.find((track) => track.type === 'melody' || track.type === 'lead');
  const clip = melody ? getTrackClips(melody)[0] : undefined;
  return clip?.notes ?? [];
}

function startTick(note: { startTick?: number; time?: number }): number {
  if (typeof note.startTick === 'number') return note.startTick;
  if (typeof note.time === 'number') return Math.round(note.time * TICKS_PER_BAR);
  return 0;
}

describe('composer SongGenerator intercept', () => {
  it('keeps algorithmic output unchanged when compositionMode is omitted', () => {
    const a = generateSongFromParams({
      tempo: PLAN.tempo,
      key: PLAN.key,
      genre: PLAN.genre,
      mood: PLAN.mood,
      seed: 7,
      musicPlan: PLAN,
    });
    const b = generateSongFromParams({
      tempo: PLAN.tempo,
      key: PLAN.key,
      genre: PLAN.genre,
      mood: PLAN.mood,
      seed: 7,
      musicPlan: { ...PLAN, composerScore: SIMPLE_COMPOSER_SCORE },
    });
    expect(a.intent.compositionMode).toBeUndefined();
    expect(b.project.metadata.composerCoverage).toBeUndefined();
    expect(melodyClipNotes(a.project).map((note) => `${note.pitch}:${startTick(note)}`).join('|'))
      .toBe(melodyClipNotes(b.project).map((note) => `${note.pitch}:${startTick(note)}`).join('|'));
  });

  it('A/B: fixture MPN vs engines share key/tempo/length/instruments and differ in notes', () => {
    const algorithmic = generateSongFromParams({
      tempo: PLAN.tempo,
      key: PLAN.key,
      genre: PLAN.genre,
      mood: PLAN.mood,
      seed: 11,
      musicPlan: PLAN,
      compositionMode: 'algorithmic',
    });
    const composed = generateSongFromParams({
      tempo: PLAN.tempo,
      key: PLAN.key,
      genre: PLAN.genre,
      mood: PLAN.mood,
      seed: 11,
      musicPlan: { ...PLAN, composerScore: SIMPLE_COMPOSER_SCORE, compositionMode: 'llm_composed' },
    });

    expect(composed.project.bpm).toBe(algorithmic.project.bpm);
    expect(composed.project.key).toBe(algorithmic.project.key);
    expect(composed.intent.totalBars).toBe(algorithmic.intent.totalBars);
    expect(composed.project.tracks.map((track) => track.instrumentId)).toEqual(
      algorithmic.project.tracks.map((track) => track.instrumentId),
    );

    const composedMelody = melodyClipNotes(composed.project);
    const algoMelody = melodyClipNotes(algorithmic.project);
    expect(composedMelody.map((note) => note.pitch)).toEqual([67, 70, 74, 72]);
    expect(composedMelody.map((note) => startTick(note))).toEqual([0, 960, 1920, 2880]);
    expect(composedMelody.every((note) => startTick(note) < 2 * TICKS_PER_BAR)).toBe(true);
    expect(algoMelody.map((note) => `${note.pitch}:${startTick(note)}`).join('|'))
      .not.toBe(composedMelody.map((note) => `${note.pitch}:${startTick(note)}`).join('|'));

    const melodyCoverage = (composed.project.metadata.composerCoverage as Array<{ track: string; source: string }>)
      .find((entry) => entry.track === 'melody');
    expect(melodyCoverage?.source).toBe('composer');
  });

  it('falls back to engines for invalid phrases and does not ship empty tracks', () => {
    const broken: ComposerScore = {
      ...SIMPLE_COMPOSER_SCORE,
      sections: [{
        ...SIMPLE_COMPOSER_SCORE.sections[0]!,
        tracks: {
          ...SIMPLE_COMPOSER_SCORE.sections[0]!.tracks,
          melody: { notation: 'not-a-note', bars: 2 },
        },
      }],
    };
    const result = generateSongFromParams({
      tempo: PLAN.tempo,
      key: PLAN.key,
      genre: PLAN.genre,
      mood: PLAN.mood,
      seed: 3,
      musicPlan: { ...PLAN, composerScore: broken, compositionMode: 'llm_composed' },
    });
    expect(melodyClipNotes(result.project).length).toBeGreaterThan(0);
    expect(result.intent.composerFallbacks?.some((entry) => entry.track === 'melody')).toBe(true);
    expect(result.intent.composerCoverage?.some((entry) => entry.track === 'melody' && entry.source === 'fallback')).toBe(true);
  });

  it('maps verse-0 / chorus-0 / verse-1 / chorus-1 independently', () => {
    const score = composerScoreForSections([
      { id: 'verse-0', name: 'verse', order: 0, melody: 'c4 e4 g4 c5' },
      { id: 'chorus-0', name: 'chorus', order: 1, melody: 'g4 bb4 d5 g5' },
      { id: 'verse-1', name: 'verse', order: 2, melody: 'd4 f4 a4 d5' },
      { id: 'chorus-1', name: 'chorus', order: 3, melody: 'bb4 d5 f5 bb5' },
    ]);
    const intent = buildSongIntent({
      tempo: 90,
      key: 'G minor',
      genre: 'lofi',
      mood: 'emotional',
      seed: 1,
      planSections: [
        { id: 'verse-0', type: 'verse', bars: 8 },
        { id: 'chorus-0', type: 'chorus', bars: 8 },
        { id: 'verse-1', type: 'verse', bars: 8 },
        { id: 'chorus-1', type: 'chorus', bars: 8 },
      ],
      instrumentRoles: [
        {
          trackId: 'melody',
          name: 'Melody',
          type: 'melody',
          gmProgram: 80,
          role: 'melody',
          octave: 4,
          densityMultiplier: 1,
        },
      ],
    });
    intent.compositionMode = 'llm_composed';
    intent.composerScore = score;
    const song = generateSongFromIntent(intent);
    const melodyTrack = song.tracks.find((track) => track.type === 'melody' || track.type === 'lead');
    const pitchesBySection = Object.fromEntries(
      (melodyTrack?.clips ?? []).map((clip) => [clip.sectionId, clip.notes[0]?.pitch]),
    );
    expect(pitchesBySection['verse-0']).toBe(60);
    expect(pitchesBySection['chorus-0']).toBe(67);
    expect(pitchesBySection['verse-1']).toBe(62);
    expect(pitchesBySection['chorus-1']).toBe(70);
  });

  it('fixture 2-bar melody occupies two bars of an 8-bar verse clip', () => {
    const result = generateSongFromParams({
      tempo: PLAN.tempo,
      key: PLAN.key,
      genre: PLAN.genre,
      mood: PLAN.mood,
      seed: 1,
      musicPlan: { ...PLAN, composerScore: SIMPLE_COMPOSER_SCORE, compositionMode: 'llm_composed' },
    });
    const notes = melodyClipNotes(result.project);
    expect(notes).toHaveLength(4);
    expect(Math.max(...notes.map((note) => startTick(note)))).toBeLessThan(2 * TICKS_PER_BAR);
    const verse = result.intent.sections.find((section) => section.id === SIMPLE_FIXTURE_SECTION_ID);
    expect(verse?.length).toBe(8);
  });
});
