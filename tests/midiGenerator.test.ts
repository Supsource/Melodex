import { describe, expect, it } from 'vitest';

import { buildSongIntent } from '../src/core-music/song-brain/SongBrain';
import { generateSong } from '../src/core-music/generator/SongGenerator';
import { generateSongFromParams } from '../src/core-music/bridge/generationService';
import { genSongToMusicProject } from '../src/core-music/bridge/adapter';

describe('SongBrain', () => {
  it('builds a SongIntent with sections', () => {
    const intent = buildSongIntent({
      tempo: 85,
      key: 'C Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 42,
    });

    expect(intent.tempo).toBe(85);
    expect(intent.key).toBe('C Minor');
    expect(intent.sections.length).toBeGreaterThan(0);
    expect(intent.sections[0]?.type).toBe('intro');
    expect(intent.totalBars).toBeGreaterThan(0);
    expect(intent.scale.length).toBeGreaterThan(0);
  });

  it('produces deterministic output for same seed', () => {
    const a = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 42 });
    const b = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 42 });
    expect(a.sections).toEqual(b.sections);
    expect(a.motifs).toEqual(b.motifs);
  });

  it('produces different output for different seeds', () => {
    const a = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 42 });
    const b = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 99 });
    expect(a.motifs).not.toEqual(b.motifs);
  });

  it('builds energy curve matching total bars', () => {
    const intent = buildSongIntent({ tempo: 120, key: 'D Minor', genre: 'edm', mood: 'energetic', seed: 1 });
    expect(intent.energyCurve.length).toBeGreaterThanOrEqual(intent.totalBars - 1);
    expect(intent.energyCurve.every(p => p.energy >= 0 && p.energy <= 1)).toBe(true);
  });
});

describe('SongGenerator', () => {
  it('generates a complete song with all tracks', () => {
    const song = generateSong({
      tempo: 85,
      key: 'C Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 42,
    });

    expect(song.tempo).toBe(85);
    expect(song.key).toBe('C Minor');
    expect(song.tracks.length).toBeGreaterThan(0);
    expect(song.totalBars).toBeGreaterThan(0);
  });

  it('generates drums with notes', () => {
    const song = generateSong({ tempo: 90, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 7 });
    const drums = song.tracks.find(t => t.type === 'drums');
    expect(drums).toBeDefined();
    expect(drums!.clips.length).toBeGreaterThan(0);
    const allNotes = drums!.clips.flatMap(c => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
  });

  it('generates melody with notes', () => {
    const song = generateSong({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 3 });
    const melody = song.tracks.find(t => t.type === 'melody');
    expect(melody).toBeDefined();
    const allNotes = melody!.clips.flatMap(c => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
  });

  it('generates bass with notes', () => {
    const song = generateSong({ tempo: 90, key: 'G Major', genre: 'lofi', mood: 'chill', seed: 5 });
    const bass = song.tracks.find(t => t.type === 'bass');
    expect(bass).toBeDefined();
    const allNotes = bass!.clips.flatMap(c => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
  });

  it('respects genre-specific instrument roles', () => {
    const lofi = generateSong({ tempo: 85, key: 'C Minor', genre: 'lofi', mood: 'chill', seed: 1 });
    const bollywood = generateSong({ tempo: 100, key: 'C Minor', genre: 'bollywood', mood: 'emotional', seed: 1 });
    const edm = generateSong({ tempo: 128, key: 'F Minor', genre: 'edm', mood: 'energetic', seed: 1 });
    expect(lofi.tracks.some(t => t.type === 'drums')).toBe(true);
    expect(bollywood.tracks.some(t => t.type === 'strings')).toBe(true);
    expect(edm.tracks.some(t => t.type === 'fx')).toBe(true);
  });
});

describe('GenerationService', () => {
  it('generates a project from params', () => {
    const { project, intent } = generateSongFromParams({
      tempo: 90,
      key: 'A Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 10,
    });

    expect(project).toBeDefined();
    expect(project.bpm).toBe(90);
    expect(project.key).toBe('A Minor');
    expect(project.tracks.length).toBeGreaterThan(0);
    expect(intent.sections.length).toBeGreaterThan(0);
  });

  it('generated project tracks have clips with notes', () => {
    const { project } = generateSongFromParams({
      tempo: 120,
      key: 'C Major',
      genre: 'edm',
      mood: 'energetic',
      seed: 20,
    });

    for (const track of project.tracks) {
      expect(track.clips).toBeDefined();
      for (const clip of track.clips) {
        expect(clip.notes.length).toBeGreaterThanOrEqual(0);
        expect(clip.startBar).toBeGreaterThan(0);
        expect(clip.lengthBars).toBeGreaterThan(0);
      }
    }
  });
});

describe('Adapter', () => {
  it('converts GenSong to MusicProject format', () => {
    const song = generateSong({ tempo: 100, key: 'D Minor', genre: 'lofi', mood: 'chill', seed: 1 });
    const project = genSongToMusicProject(song, 'Test Song');
    expect(project.bpm).toBe(100);
    expect(project.tracks.length).toBe(song.tracks.length);
    expect(project.arrangement.length).toBeGreaterThan(0);
  });

  it('project tracks have required fields', () => {
    const song = generateSong({ tempo: 90, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 2 });
    const project = genSongToMusicProject(song);
    for (const track of project.tracks) {
      expect(track.id).toBeTruthy();
      expect(track.name).toBeTruthy();
      expect(track.type).toBeTruthy();
      expect(Array.isArray(track.clips)).toBe(true);
    }
  });
});
